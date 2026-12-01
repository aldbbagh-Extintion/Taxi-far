/* map-net.ts — خريطة الرحلة الحقيقية (OSM أو Google) والعناوين.
 * بدون أي مكتبة خرائط: مربعات OSM أو صورة Google Static بنفس المنظر، والمسار والدبابيس بنرسمهم إحنا على canvas.
 * Android: الطلبات عبر CapacitorHttp (بيبعث User-Agent خاص بالتطبيق حسب سياسة OSM، وبدون CORS).
 * كل شي بينخزّن: المربعات 7 أيام، صورة كل رحلة، والعناوين بتنحفظ مع الرحلة. */
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import type { SavedTrip, TripAddress } from '../../contracts';
import {
  fitView, googleGeocodeUrl, googleStaticUrl, MapView, nominatimReverseUrl, osmTileUrl,
  parseGoogleGeocode, parseNominatim, tilesFor, toView,
} from '../../core/geo';
import { tripEndpoints } from '../../core/route';
import type { MapSource } from './map-settings';

const UA = 'TaxiMeterJO/1.3 (personal taxi fare meter; Android)';
const TILE_TTL_MS = 7 * 24 * 3600 * 1000;
const native = () => Capacitor.isNativePlatform();

export const PIN_START = '#e0157a';
export const PIN_END = '#6b21a8';

export interface TripMap { dataUrl: string; source: Exclude<MapSource, 'sketch'>; }

/* ---------------- HTTP ---------------- */
async function getBinary(url: string): Promise<string> {
  if (native()) {
    const r = await CapacitorHttp.get({ url, headers: { 'User-Agent': UA }, responseType: 'blob', connectTimeout: 10000, readTimeout: 15000 });
    if (r.status < 200 || r.status >= 300 || typeof r.data !== 'string') throw new Error('HTTP ' + r.status);
    const ct = String(r.headers?.['Content-Type'] ?? r.headers?.['content-type'] ?? 'image/png').split(';')[0];
    if (!ct.startsWith('image/')) throw new Error('not an image: ' + ct);
    return 'data:' + ct + ';base64,' + r.data;
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const blob = await res.blob();
  if (!blob.type.startsWith('image/')) throw new Error('not an image');
  return await new Promise<string>((ok, bad) => {
    const fr = new FileReader();
    fr.onload = () => ok(String(fr.result));
    fr.onerror = () => bad(fr.error);
    fr.readAsDataURL(blob);
  });
}

async function getJson(url: string): Promise<unknown> {
  if (native()) {
    const r = await CapacitorHttp.get({ url, headers: { 'User-Agent': UA, Accept: 'application/json' }, responseType: 'json', connectTimeout: 10000, readTimeout: 15000 });
    if (r.status < 200 || r.status >= 300) throw new Error('HTTP ' + r.status);
    return typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
  }
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

/* ---------------- كاش على الجهاز ---------------- */
async function cacheRead(path: string, maxAgeMs: number | null): Promise<string | null> {
  if (!native()) return memCache.get(path) ?? null;
  try {
    if (maxAgeMs !== null) {
      const st = await Filesystem.stat({ path, directory: Directory.Cache });
      if (Date.now() - Number(st.mtime) > maxAgeMs) return null;
    }
    const f = await Filesystem.readFile({ path, directory: Directory.Cache, encoding: Encoding.UTF8 });
    return typeof f.data === 'string' ? f.data : null;
  } catch {
    return null;
  }
}

async function cacheWrite(path: string, dataUrl: string): Promise<void> {
  if (!native()) { memCache.set(path, dataUrl); return; }
  try {
    await Filesystem.writeFile({ path, data: dataUrl, directory: Directory.Cache, recursive: true, encoding: Encoding.UTF8 });
  } catch { /* الكاش اختياري */ }
}
const memCache = new Map<string, string>();

/* ---------------- صور ---------------- */
function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, bad) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => bad(new Error('image decode failed'));
    im.src = src;
  });
}

async function osmTile(z: number, x: number, y: number): Promise<HTMLImageElement | null> {
  const path = `osm-tiles/${z}-${x}-${y}.txt`;
  let data = await cacheRead(path, TILE_TTL_MS);
  if (!data) {
    try {
      data = await getBinary(osmTileUrl(z, x, y));
      await cacheWrite(path, data);
    } catch {
      data = await cacheRead(path, null); // قديم أحسن من ولا شي
    }
  }
  return data ? loadImage(data).catch(() => null) : null;
}

/* ---------------- الرسم ---------------- */
function drawPin(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, s: number): void {
  const r = 11 * s, stem = 16 * s, cy = y - stem - r;
  ctx.strokeStyle = color; ctx.lineWidth = 3 * s; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, cy + r); ctx.lineTo(x, y); ctx.stroke();
  ctx.beginPath(); ctx.arc(x, cy, r + 4 * s, 0, Math.PI * 2); ctx.fillStyle = color + '33'; ctx.fill();
  ctx.beginPath(); ctx.arc(x, cy, r, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
  ctx.beginPath(); ctx.arc(x, cy, r * 0.45, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
}

function drawRouteOverlay(ctx: CanvasRenderingContext2D, v: MapView, route: [number, number][], s: number): void {
  const xy = route.map(([la, lo]) => toView(v, la, lo).map((n) => n * s) as [number, number]);
  if (xy.length >= 2) {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const [c, w] of [['rgba(255,255,255,.9)', 9], ['#222222', 5]] as const) {
      ctx.strokeStyle = c; ctx.lineWidth = w * s;
      ctx.beginPath(); xy.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
    }
  }
  if (xy.length) {
    drawPin(ctx, xy[xy.length - 1][0], xy[xy.length - 1][1], PIN_END, s);
    drawPin(ctx, xy[0][0], xy[0][1], PIN_START, s);
  }
}

function routeOf(t: SavedTrip): [number, number][] {
  const r = (Array.isArray(t.route) ? t.route : []).filter((p) => isFinite(p[0]) && isFinite(p[1]));
  if (r.length) return r;
  const e = tripEndpoints(t);
  return [e.start, e.end].filter((p): p is NonNullable<typeof p> => !!p).map((p) => [p.lat, p.lon]);
}

const inflight = new Map<string, Promise<TripMap | null>>();

/** صورة خريطة الرحلة (w×h منطقي، مرسومة ×2). null = ما في مسار أو ما في نت/خطأ → الواجهة بترجع للرسم */
export function renderTripMap(t: SavedTrip, source: MapSource, googleKey: string, w = 640, h = 400): Promise<TripMap | null> {
  if (source === 'sketch' || (source === 'google' && !googleKey)) return Promise.resolve(null);
  const id = `trip-maps/${t.id}-${t.route?.length ?? 0}-${source}-${w}x${h}.txt`;
  let p = inflight.get(id);
  if (!p) {
    p = doRender(t, source, googleKey, w, h, id).catch((e) => { console.warn('[map]', e); return null; });
    inflight.set(id, p);
    p.then((r) => { if (!r) inflight.delete(id); });
  }
  return p;
}

async function doRender(t: SavedTrip, source: 'osm' | 'google', key: string, w: number, h: number, cacheId: string): Promise<TripMap | null> {
  const cached = await cacheRead(cacheId, null);
  if (cached) return { dataUrl: cached, source };
  const route = routeOf(t);
  const v = fitView(route, w, h, 56);
  if (!v) return null;
  const S = 2;
  const cv = document.createElement('canvas');
  cv.width = w * S; cv.height = h * S;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = '#eef0ec'; ctx.fillRect(0, 0, cv.width, cv.height);

  if (source === 'google') {
    const im = await loadImage(await getBinary(googleStaticUrl(v, key, 2)));
    ctx.drawImage(im, 0, 0, cv.width, cv.height);
  } else {
    const tiles = tilesFor(v);
    const imgs = await Promise.all(tiles.map((tl) => osmTile(tl.z, tl.x, tl.y)));
    if (imgs.every((i) => !i)) return null; // ولا مربع: غالبًا ما في نت
    ctx.imageSmoothingQuality = 'high';
    tiles.forEach((tl, i) => { const im = imgs[i]; if (im) ctx.drawImage(im, tl.dx * S, tl.dy * S, 256 * S, 256 * S); });
  }
  drawRouteOverlay(ctx, v, route, S);

  if (source === 'osm') {
    const txt = '© OpenStreetMap';
    ctx.font = `500 ${11 * S}px system-ui, sans-serif`;
    ctx.direction = 'ltr'; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
    const tw = ctx.measureText(txt).width;
    ctx.fillStyle = 'rgba(255,255,255,.8)';
    ctx.fillRect(cv.width - tw - 10 * S, cv.height - 18 * S, tw + 10 * S, 18 * S);
    ctx.fillStyle = '#333'; ctx.fillText(txt, cv.width - 5 * S, cv.height - 3 * S);
  }
  const dataUrl = cv.toDataURL('image/jpeg', 0.86);
  await cacheWrite(cacheId, dataUrl);
  return { dataUrl, source };
}

/* ---------------- العناوين ---------------- */
let nominatimNext = 0;
/** Nominatim: طلب واحد بالثانية كحد أقصى */
async function nominatimSlot(): Promise<void> {
  const now = Date.now(), at = Math.max(now, nominatimNext);
  nominatimNext = at + 1100;
  if (at > now) await new Promise((r) => setTimeout(r, at - now));
}

async function reverse(lat: number, lon: number, source: 'osm' | 'google', key: string): Promise<TripAddress | null> {
  try {
    if (source === 'google') return parseGoogleGeocode(await getJson(googleGeocodeUrl(lat, lon, key)));
    await nominatimSlot();
    return parseNominatim(await getJson(nominatimReverseUrl(lat, lon)));
  } catch (e) {
    console.warn('[geocode]', e);
    return null;
  }
}

/** عنوانا البداية والنهاية (بس الناقص منهم). null للي ما زبط */
export async function geocodeTrip(
  t: SavedTrip, source: MapSource, key: string,
): Promise<{ startAddress: TripAddress | null; endAddress: TripAddress | null }> {
  const out = { startAddress: t.startAddress ?? null, endAddress: t.endAddress ?? null };
  if (source === 'sketch' || (source === 'google' && !key)) return out;
  const e = tripEndpoints(t);
  if (!out.startAddress && e.start) out.startAddress = await reverse(e.start.lat, e.start.lon, source, key);
  if (!out.endAddress && e.end) out.endAddress = await reverse(e.end.lat, e.end.lon, source, key);
  return out;
}

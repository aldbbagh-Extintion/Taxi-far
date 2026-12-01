/* geo.ts — حسابات الخريطة (Web Mercator) وتحليل ردود العناوين. بدون DOM ولا شبكة: قابلة للاختبار. */
import type { TripAddress } from '../contracts';

export const TILE = 256;

/** إحداثيات بكسل عالمية عند zoom */
export function worldPx(lat: number, lon: number, z: number): [number, number] {
  const n = TILE * 2 ** z;
  const s = Math.sin((Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI) / 180);
  return [((lon + 180) / 360) * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
}

export function fromWorldPx(x: number, y: number, z: number): [number, number] {
  const n = TILE * 2 ** z;
  const lon = (x / n) * 360 - 180;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
  return [lat, lon];
}

export interface MapView {
  zoom: number;
  /** بكسل عالمي لمركز الصورة */
  cx: number;
  cy: number;
  w: number;
  h: number;
}

/** أكبر zoom (لغاية maxZoom) بيخلي كل النقاط جوّا w×h مع هامش pad */
export function fitView(points: [number, number][], w: number, h: number, pad = 48, maxZoom = 17): MapView | null {
  const pts = points.filter((p) => Array.isArray(p) && isFinite(p[0]) && isFinite(p[1]));
  if (!pts.length) return null;
  for (let z = maxZoom; z >= 2; z--) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [la, lo] of pts) {
      const [x, y] = worldPx(la, lo, z);
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    if (maxX - minX <= w - pad * 2 && maxY - minY <= h - pad * 2 || z === 2) {
      return { zoom: z, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, w, h };
    }
  }
  return null;
}

/** نقطة (lat, lon) → بكسل داخل الصورة */
export function toView(v: MapView, lat: number, lon: number): [number, number] {
  const [x, y] = worldPx(lat, lon, v.zoom);
  return [x - v.cx + v.w / 2, y - v.cy + v.h / 2];
}

/** المربعات (tiles) اللي بتغطي الصورة */
export function tilesFor(v: MapView): { x: number; y: number; z: number; dx: number; dy: number }[] {
  const left = v.cx - v.w / 2, top = v.cy - v.h / 2, n = 2 ** v.zoom;
  const out: { x: number; y: number; z: number; dx: number; dy: number }[] = [];
  for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + v.h) / TILE); ty++) {
    if (ty < 0 || ty >= n) continue;
    for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + v.w) / TILE); tx++) {
      out.push({ x: ((tx % n) + n) % n, y: ty, z: v.zoom, dx: tx * TILE - left, dy: ty * TILE - top });
    }
  }
  return out;
}

export function osmTileUrl(z: number, x: number, y: number): string {
  return `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
}

/** صورة Google Static Maps لنفس المنظر بالضبط (المسار والدبابيس بنرسمهم إحنا فوقها) */
export function googleStaticUrl(v: MapView, key: string, scale = 2): string {
  const [lat, lon] = fromWorldPx(v.cx, v.cy, v.zoom);
  return (
    'https://maps.googleapis.com/maps/api/staticmap?center=' + lat.toFixed(6) + ',' + lon.toFixed(6) +
    '&zoom=' + v.zoom + '&size=' + Math.round(v.w) + 'x' + Math.round(v.h) + '&scale=' + scale +
    '&language=ar&region=JO&key=' + encodeURIComponent(key)
  );
}

export function nominatimReverseUrl(lat: number, lon: number): string {
  return `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=18&addressdetails=1&accept-language=ar`;
}

export function googleGeocodeUrl(lat: number, lon: number, key: string): string {
  return `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lon}&language=ar&key=${encodeURIComponent(key)}`;
}

const join = (parts: (string | undefined | null)[]) =>
  [...new Set(parts.map((p) => (p ?? '').trim()).filter(Boolean))].join('، ');

/** رد Nominatim → عنوان (title: المكان/الشارع، detail: الحي والمدينة) */
export function parseNominatim(j: unknown): TripAddress | null {
  if (!j || typeof j !== 'object') return null;
  const o = j as { name?: string; display_name?: string; address?: Record<string, string> };
  const a = o.address ?? {};
  const road = join([a['road'], a['house_number']]).replace('، ', ' ');
  // اسم المكان (POI) إذا مش هو نفسه اسم الشارع
  const name = (o.name ?? '').trim();
  const poi = name && name !== (a['road'] ?? '').trim() ? name : '';
  const title = poi || road || a['neighbourhood'] || a['suburb'] || '';
  const detail = join([
    poi && road ? road : '',
    a['neighbourhood'] || a['suburb'] || a['quarter'],
    a['city'] || a['town'] || a['village'] || a['county'] || a['state'],
  ]);
  if (!title && !o.display_name) return null;
  return { title: title || (o.display_name ?? '').split(',')[0].trim(), detail, source: 'osm' };
}

/** رد Google Geocoding → عنوان */
export function parseGoogleGeocode(j: unknown): TripAddress | null {
  if (!j || typeof j !== 'object') return null;
  const o = j as { status?: string; results?: { formatted_address?: string; address_components?: { long_name: string; types: string[] }[] }[] };
  if (o.status !== 'OK' || !o.results?.length) return null;
  const r = o.results[0];
  const comp = (t: string) => r.address_components?.find((c) => c.types.includes(t))?.long_name;
  const road = join([comp('route'), comp('street_number')]).replace('، ', ' ');
  const poi = comp('point_of_interest') || comp('establishment') || comp('premise');
  const title = poi || road || (r.formatted_address ?? '').split('،')[0].split(',')[0].trim();
  const detail = join([
    poi && road ? road : '',
    comp('neighborhood') || comp('sublocality') || comp('sublocality_level_1'),
    comp('locality') || comp('administrative_area_level_1'),
  ]);
  return title ? { title, detail, source: 'google' } : null;
}

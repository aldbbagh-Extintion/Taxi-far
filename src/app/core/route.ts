/* نقاط مسار الرحلة (للرسم) */
import type { GpsFix, SavedTrip, TripPoint } from '../contracts';
import { haversineM } from './fare-engine';

export type RoutePoint = [number, number]; // [lat, lon]
export const ROUTE_MIN_STEP_M = 15;
export const ROUTE_MAX_POINTS = 300;

/** يضيف نقطة إذا بعدت أكثر من 15 م عن آخر نقطة. يرجع true إذا انضافت. */
export function appendRoutePoint(route: RoutePoint[], lat: number, lon: number): boolean {
  const last = route[route.length - 1];
  if (last && haversineM({ lat: last[0], lon: last[1] }, { lat, lon }) <= ROUTE_MIN_STEP_M) {
    return false;
  }
  route.push([lat, lon]);
  return true;
}

/** تقليل النقاط لـ max (بيحافظ على أول وآخر نقطة) */
export function downsampleRoute(route: RoutePoint[], max = ROUTE_MAX_POINTS): RoutePoint[] {
  if (route.length <= max) return route.map((p) => [p[0], p[1]]);
  const out: RoutePoint[] = [];
  const step = (route.length - 1) / (max - 1);
  for (let i = 0; i < max; i++) {
    const p = route[Math.round(i * step)];
    out.push([p[0], p[1]]);
  }
  return out;
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** نقطة بداية/نهاية من قراءة GPS (6 خانات عشرية ≈ 11 سم) */
export function pointFromFix(fix: GpsFix): TripPoint {
  return {
    lat: round6(fix.lat),
    lon: round6(fix.lon),
    ts: fix.ts,
    accuracy: typeof fix.accuracy === 'number' && isFinite(fix.accuracy) ? Math.round(fix.accuracy) : null,
  };
}

/** يتحقق من نقطة محفوظة (بيرجّع null إذا مش صالحة) */
export function parseTripPoint(v: unknown): TripPoint | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const lat = o['lat'], lon = o['lon'];
  if (typeof lat !== 'number' || typeof lon !== 'number' || !isFinite(lat) || !isFinite(lon)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const ts = typeof o['ts'] === 'number' && isFinite(o['ts']) ? (o['ts'] as number) : null;
  const acc = typeof o['accuracy'] === 'number' && isFinite(o['accuracy']) ? (o['accuracy'] as number) : null;
  return { lat, lon, ts, accuracy: acc };
}

/** نقطتا البداية والنهاية لرحلة: المحفوظة، أو (رحلات قديمة) أول وآخر نقطة بالمسار */
export function tripEndpoints(t: Pick<SavedTrip, 'route' | 'startPoint' | 'endPoint'>): {
  start: TripPoint | null;
  end: TripPoint | null;
} {
  const r = Array.isArray(t.route) ? t.route : [];
  const fromRoute = (p: RoutePoint | undefined): TripPoint | null =>
    p ? parseTripPoint({ lat: p[0], lon: p[1], ts: null, accuracy: null }) : null;
  return {
    start: parseTripPoint(t.startPoint) ?? fromRoute(r[0]),
    end: parseTripPoint(t.endPoint) ?? fromRoute(r[r.length - 1]),
  };
}

/** رابط فتح النقطة بخرائط Google */
export function mapsUrl(p: Pick<TripPoint, 'lat' | 'lon'>): string {
  return 'https://www.google.com/maps/search/?api=1&query=' + p.lat + ',' + p.lon;
}

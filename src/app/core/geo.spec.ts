import { describe, expect, it } from 'vitest';
import {
  fitView, fromWorldPx, googleStaticUrl, parseGoogleGeocode, parseNominatim, tilesFor, toView, worldPx,
} from './geo';

const AMMAN: [number, number][] = [[31.9902, 35.8627], [32.0012, 35.8915], [32.0151, 35.9302]];

describe('web mercator', () => {
  it('worldPx / fromWorldPx round-trip', () => {
    const [x, y] = worldPx(31.95, 35.91, 15);
    const [lat, lon] = fromWorldPx(x, y, 15);
    expect(lat).toBeCloseTo(31.95, 6);
    expect(lon).toBeCloseTo(35.91, 6);
  });
  it('known tile: (0,0) is the top-left of the world', () => {
    expect(worldPx(85.0511, -180, 0).map(Math.round)).toEqual([0, 0]);
  });
});

describe('fitView', () => {
  it('fits every point inside the image with the padding', () => {
    const v = fitView(AMMAN, 640, 400, 56)!;
    expect(v.zoom).toBeGreaterThanOrEqual(12);
    for (const [la, lo] of AMMAN) {
      const [x, y] = toView(v, la, lo);
      expect(x).toBeGreaterThanOrEqual(56 - 1e-6); expect(x).toBeLessThanOrEqual(640 - 56 + 1e-6);
      expect(y).toBeGreaterThanOrEqual(56 - 1e-6); expect(y).toBeLessThanOrEqual(400 - 56 + 1e-6);
    }
    // zoom+1 ما بيساع
    const z1 = worldPx(AMMAN[0][0], AMMAN[0][1], v.zoom + 1)[0] - worldPx(AMMAN[2][0], AMMAN[2][1], v.zoom + 1)[0];
    const h1 = worldPx(AMMAN[0][0], AMMAN[0][1], v.zoom + 1)[1] - worldPx(AMMAN[2][0], AMMAN[2][1], v.zoom + 1)[1];
    expect(v.zoom === 17 || Math.abs(z1) > 640 - 112 || Math.abs(h1) > 400 - 112).toBe(true);
  });
  it('single point → max zoom, empty → null', () => {
    expect(fitView([[31.9, 35.9]], 640, 400)!.zoom).toBe(17);
    expect(fitView([], 640, 400)).toBeNull();
  });
  it('tiles cover the whole image', () => {
    const v = fitView(AMMAN, 640, 400)!;
    const t = tilesFor(v);
    expect(Math.min(...t.map((x) => x.dx))).toBeLessThanOrEqual(0);
    expect(Math.min(...t.map((x) => x.dy))).toBeLessThanOrEqual(0);
    expect(Math.max(...t.map((x) => x.dx + 256))).toBeGreaterThanOrEqual(640);
    expect(Math.max(...t.map((x) => x.dy + 256))).toBeGreaterThanOrEqual(400);
  });
  it('google static url uses the same center and zoom', () => {
    const v = fitView(AMMAN, 640, 400)!;
    const u = googleStaticUrl(v, 'K&1');
    const [lat, lon] = fromWorldPx(v.cx, v.cy, v.zoom);
    expect(u).toContain('center=' + lat.toFixed(6) + ',' + lon.toFixed(6));
    expect(u).toContain('&zoom=' + v.zoom + '&size=640x400&scale=2');
    expect(u).toContain('key=K%261');
  });
});

describe('geocode parsing', () => {
  it('nominatim: place name as title, road + area as detail', () => {
    const a = parseNominatim({
      name: 'المؤسسة العامة للغذاء والدواء',
      address: { road: 'شارع أحمد القطيشات', house_number: '1', suburb: 'شفا بدران', city: 'عمّان' },
    });
    expect(a).toEqual({ title: 'المؤسسة العامة للغذاء والدواء', detail: 'شارع أحمد القطيشات 1، شفا بدران، عمّان', source: 'osm' });
  });
  it('nominatim: no name → road is the title', () => {
    expect(parseNominatim({ name: '', address: { road: 'عبد الكريم اللوزي', house_number: '16', suburb: 'الجبيهة', city: 'عمّان' } }))
      .toEqual({ title: 'عبد الكريم اللوزي 16', detail: 'الجبيهة، عمّان', source: 'osm' });
    expect(parseNominatim({ error: 'Unable to geocode' })).toBeNull();
    // اسم = اسم الشارع: ما بينعاد بالتفاصيل
    expect(parseNominatim({ name: 'شارع الأردن', address: { road: 'شارع الأردن', suburb: 'شفا بدران', city: 'الجبيهة' } }))
      .toEqual({ title: 'شارع الأردن', detail: 'شفا بدران، الجبيهة', source: 'osm' });
  });
  it('google: route + locality, failure → null', () => {
    const a = parseGoogleGeocode({
      status: 'OK',
      results: [{ formatted_address: 'شارع الجامعة، عمّان', address_components: [
        { long_name: 'شارع الجامعة', types: ['route'] }, { long_name: 'الجبيهة', types: ['sublocality'] },
        { long_name: 'عمّان', types: ['locality'] },
      ] }],
    });
    expect(a).toEqual({ title: 'شارع الجامعة', detail: 'الجبيهة، عمّان', source: 'google' });
    expect(parseGoogleGeocode({ status: 'REQUEST_DENIED', results: [] })).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import type { SavedTrip } from '../contracts';
import { buildReceiptModel, receiptFileName, RECEIPT_ISSUER } from './receipt';

const start = new Date(2026, 10, 30, 16, 5).getTime();
const trip = (over: Partial<SavedTrip> = {}): SavedTrip => ({
  id: String(start), start, end: start + 18 * 60_000, period: 'day', distanceKm: 6.789, durationSec: 1080,
  waitingSec: 95, base: 0.39, distCharge: 1.9, waitCharge: 0.076, fare: 2.366, minApplied: false,
  gapSec: 0, fixes: 400, tariff: 'x', rate: { base: 0.39, perKm: 0.28, waitPer35s: 0.028 },
  meter: null, note: '  اجتماع الوزارة  ', route: [[31.9, 35.9], [31.95, 35.93]], ...over,
});

describe('receipt model', () => {
  it('file name is the trip date and time only', () => {
    expect(receiptFileName(start)).toBe('2026-11-30_16-05.pdf');
  });
  it('carries issuer, totals, points and the raw note text', () => {
    const m = buildReceiptModel(trip());
    expect(m.issuer).toBe(RECEIPT_ISSUER);
    expect(m.total).toBe('2.366');
    expect(m.timeRange).toBe('16:05 – 16:23');
    expect(m.note).toBe('اجتماع الوزارة');
    expect(m.start).toEqual({ lat: 31.9, lon: 35.9, ts: null, accuracy: null });
    expect(m.end?.lat).toBe(31.95);
    expect(m.fare.map((l) => l.label)).toEqual(['فتحة العداد', 'أجرة المسافة', 'أجرة الانتظار', 'الإجمالي']);
    expect(m.stats[3].value).toBe('التاكسي الأصفر');
    expect(m.title).toBe('وصل رحلة · تعرفة نهارية');
  });
  it('adds the minimum-fare line when applied', () => {
    const m = buildReceiptModel(trip({ minApplied: true, fare: 1 }));
    expect(m.fare.map((l) => l.label)).toContain('تطبيق الحد الأدنى للأجرة');
    expect(m.fare[m.fare.length - 1]).toMatchObject({ label: 'الإجمالي', value: '1.000', strong: true });
  });
});

/* receipt.ts — بيانات وصل الرحلة (بدون رسم). الرسم والتصدير في features/shared/receipt-export.ts */
import type { SavedTrip, TripAddress, TripPoint } from '../contracts';
import { jd } from './format';
import { tripEndpoints } from './route';

export const RECEIPT_ISSUER = 'تاكسي الأردن الأصفر';

export interface ReceiptLine { label: string; value: string; strong?: boolean; warn?: boolean; }

export interface ReceiptModel {
  issuer: string;
  title: string;
  dateText: string;        // 2026-11-30
  timeRange: string;       // 16:05 – 16:23
  total: string;           // 1.432
  currency: string;
  route: [number, number][];
  start: TripPoint | null;
  end: TripPoint | null;
  startAddress: TripAddress | null;
  endAddress: TripAddress | null;
  startTime: string;
  endTime: string;
  stats: ReceiptLine[];    // المسافة / المدة / الانتظار / التعرفة
  fare: ReceiptLine[];     // تفاصيل الأجرة + الإجمالي
  note: string;            // نص الملاحظة كما هو (بدون عنوان)
  tripNo: string;
  fileName: string;
}

const pad2 = (n: number) => String(n).padStart(2, '0');
const hhmm = (ms: number) => { const d = new Date(ms); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); };
const ymd = (ms: number) => { const d = new Date(ms); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); };
const mmss = (sec: number) => {
  const v = Math.max(0, Math.round(sec)), h = Math.floor(v / 3600), m = Math.floor((v % 3600) / 60), s = v % 60;
  return (h ? h + ':' : '') + pad2(m) + ':' + pad2(s);
};

/** اسم الملف = تاريخ ووقت بداية الرحلة فقط، مثل 2026-11-30_16-05.pdf */
export function receiptFileName(startMs: number): string {
  return ymd(startMs) + '_' + hhmm(startMs).replace(':', '-') + '.pdf';
}

export function buildReceiptModel(t: SavedTrip): ReceiptModel {
  const { start, end } = tripEndpoints(t);
  const periodTxt = t.period === 'flat' ? '' : t.period === 'day' ? ' · تعرفة نهارية' : ' · تعرفة ليلية';
  const fare: ReceiptLine[] = [
    { label: 'فتحة العداد', value: jd(t.base) },
    { label: 'أجرة المسافة', value: jd(t.distCharge) },
    { label: 'أجرة الانتظار', value: jd(t.waitCharge) },
  ];
  if (t.minApplied) fare.push({ label: 'تطبيق الحد الأدنى للأجرة', value: jd(t.fare), warn: true });
  fare.push({ label: 'الإجمالي', value: jd(t.fare), strong: true });
  return {
    issuer: RECEIPT_ISSUER,
    title: 'وصل رحلة' + periodTxt,
    dateText: ymd(t.start),
    timeRange: hhmm(t.start) + ' – ' + hhmm(t.end),
    total: jd(t.fare),
    currency: 'د.أ',
    route: Array.isArray(t.route) ? t.route : [],
    start,
    end,
    startAddress: t.startAddress ?? null,
    endAddress: t.endAddress ?? null,
    startTime: hhmm(start?.ts ?? t.start),
    endTime: hhmm(end?.ts ?? t.end),
    stats: [
      { label: 'المسافة', value: t.distanceKm.toFixed(2) + ' كم' },
      { label: 'المدة', value: Math.max(0, Math.round(t.durationSec / 60)) + ' دقيقة' },
      { label: 'الانتظار', value: mmss(t.waitingSec) },
      { label: 'التعرفة', value: t.tariffName || 'التاكسي الأصفر' },
    ],
    fare,
    note: (t.note ?? '').trim(),
    tripNo: t.id,
    fileName: receiptFileName(t.start),
  };
}

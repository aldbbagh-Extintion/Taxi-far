/* receipt-export.ts — يرسم وصل الرحلة على canvas (الخط العربي بيتشكّل صح بالمتصفح) ويحوّله PDF.
 * Android: الملف بينكتب بالـ Cache وبيفتح المشاركة، أو بينحفظ بمجلد Documents.
 * المتصفح: تنزيل. */
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { SavedTrip } from '../../contracts';
import { buildReceiptModel, ReceiptLine, ReceiptModel } from '../../core/receipt';

const FONT = "'Noto Kufi Arabic', system-ui, sans-serif";
const W = 1080;
const M = 64;               // الهامش
const INNER = W - M * 2;
const C = {
  bg: '#ffffff', ink: '#181711', ink2: '#5f5d55', ink3: '#8f8c82', line: '#e6e4db',
  yellow: '#f9c806', yellowInk: '#1a1a1a', soft: '#f6f5f0',
  tile: '#dbe6de', grid: 'rgba(255,255,255,.8)', route: '#1f2937', halo: 'rgba(255,255,255,.9)',
  go: '#e0157a', stop: '#6b21a8', warn: '#92400e',
};

const font = (px: number, weight = 400) => `${weight} ${px}px ${FONT}`;

async function ensureFonts(): Promise<void> {
  try {
    await Promise.all([400, 500, 700, 900].map((w) => document.fonts.load(font(32, w), 'وصل 0123')));
  } catch { /* الخط الاحتياطي بيكفي */ }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** يكتب نص (RTL افتراضيًا). align: right = بداية السطر العربي */
function text(
  ctx: CanvasRenderingContext2D, s: string, x: number, y: number,
  o: { px: number; w?: number; color?: string; align?: CanvasTextAlign; ltr?: boolean },
): void {
  ctx.font = font(o.px, o.w ?? 400);
  ctx.fillStyle = o.color ?? C.ink;
  ctx.direction = o.ltr ? 'ltr' : 'rtl';
  ctx.textAlign = o.align ?? 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(s, x, y);
}

/** يلف النص على أسطر بعرض max */
function wrap(ctx: CanvasRenderingContext2D, s: string, px: number, max: number): string[] {
  ctx.font = font(px, 500);
  ctx.direction = 'rtl';
  const out: string[] = [];
  for (const para of s.split(/\r?\n/)) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? line + ' ' + word : word;
      if (line && ctx.measureText(next).width > max) { out.push(line); line = word; } else line = next;
    }
    out.push(line);
  }
  return out;
}

function drawRoute(ctx: CanvasRenderingContext2D, m: ReceiptModel, x: number, y: number, w: number, h: number): void {
  ctx.save();
  roundRect(ctx, x, y, w, h, 28);
  ctx.clip();
  ctx.fillStyle = C.tile;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = C.grid;
  ctx.lineWidth = 2;
  for (let gx = x; gx <= x + w; gx += 60) { ctx.beginPath(); ctx.moveTo(gx, y); ctx.lineTo(gx, y + h); ctx.stroke(); }
  for (let gy = y; gy <= y + h; gy += 60) { ctx.beginPath(); ctx.moveTo(x, gy); ctx.lineTo(x + w, gy); ctx.stroke(); }

  const pts = m.route.filter((p) => Array.isArray(p) && isFinite(p[0]) && isFinite(p[1]));
  if (pts.length < 2) {
    text(ctx, 'لا يوجد مسار', x + w / 2, y + h / 2 + 12, { px: 34, color: C.ink3, align: 'center' });
    ctx.restore();
    return;
  }
  let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
  for (const [la, lo] of pts) {
    minLat = Math.min(minLat, la); maxLat = Math.max(maxLat, la);
    minLon = Math.min(minLon, lo); maxLon = Math.max(maxLon, lo);
  }
  const kx = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
  const rw = (maxLon - minLon) * kx || 1e-9, rh = maxLat - minLat || 1e-9;
  const pad = 56, scale = Math.min((w - pad * 2) / rw, (h - pad * 2) / rh);
  const ox = x + (w - rw * scale) / 2, oy = y + (h - rh * scale) / 2;
  const xy = pts.map(([la, lo]) => [ox + (lo - minLon) * kx * scale, oy + (maxLat - la) * scale] as const);

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const [color, width] of [[C.halo, 18], [C.route, 8]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    xy.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.stroke();
  }
  const pin = (p: readonly [number, number], color: string) => {
    ctx.beginPath(); ctx.arc(p[0], p[1], 16, 0, Math.PI * 2);
    ctx.fillStyle = color; ctx.fill();
    ctx.lineWidth = 6; ctx.strokeStyle = '#fff'; ctx.stroke();
  };
  pin(xy[0], C.go);
  pin(xy[xy.length - 1], C.stop);
  ctx.restore();
}

/** يرسم الوصل ويرجّع الـ canvas (ارتفاع متغيّر حسب المحتوى) */
export async function renderReceipt(trip: SavedTrip, mapImage?: string | null): Promise<HTMLCanvasElement> {
  await ensureFonts();
  const m = buildReceiptModel(trip);
  const scratch = document.createElement('canvas').getContext('2d')!;
  const noteLines = m.note ? wrap(scratch, m.note, 32, INNER - 64) : [];

  const H_HEAD = 230, H_TOTAL = 210, H_MAP = 520, H_PTS = 250, H_STATS = 190;
  const H_FARE = 106 + m.fare.length * 64;
  const H_NOTE = noteLines.length ? 56 + noteLines.length * 52 : 0;
  const H_FOOT = 140;
  const H = H_HEAD + H_TOTAL + H_MAP + 40 + H_PTS + H_STATS + H_FARE + H_NOTE + H_FOOT;

  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);
  const R = W - M; // حافة البداية (يمين)

  /* الرأس */
  ctx.fillStyle = C.yellow;
  ctx.fillRect(0, 0, W, H_HEAD);
  text(ctx, m.issuer, R, 112, { px: 54, w: 900, color: C.yellowInk });
  text(ctx, m.title, R, 172, { px: 32, w: 500, color: C.yellowInk });
  text(ctx, m.dateText, M, 112, { px: 34, w: 700, color: C.yellowInk, align: 'left', ltr: true });
  text(ctx, m.timeRange, M, 172, { px: 30, w: 500, color: C.yellowInk, align: 'left', ltr: true });
  let y = H_HEAD;

  /* الإجمالي */
  text(ctx, 'إجمالي الأجرة', W / 2, y + 70, { px: 32, w: 500, color: C.ink2, align: 'center' });
  text(ctx, m.total + ' ' + m.currency, W / 2, y + 170, { px: 92, w: 900, align: 'center' });
  y += H_TOTAL;

  /* المسار */
  const mapIm = mapImage ? await new Promise<HTMLImageElement | null>((ok) => {
    const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = mapImage;
  }) : null;
  if (mapIm) {
    // صورة الخريطة الحقيقية (cover داخل المستطيل)
    ctx.save(); roundRect(ctx, M, y, INNER, H_MAP, 28); ctx.clip();
    const k = Math.max(INNER / mapIm.width, H_MAP / mapIm.height), dw = mapIm.width * k, dh = mapIm.height * k;
    ctx.drawImage(mapIm, M + (INNER - dw) / 2, y + (H_MAP - dh) / 2, dw, dh);
    ctx.restore();
  } else {
    drawRoute(ctx, m, M, y, INNER, H_MAP);
  }
  y += H_MAP + 40;

  /* نقطة الانطلاق / الوصول */
  const dotX = R - 14;
  const fit = (s: string, px: number, w: number, max: number) => {
    ctx.font = font(px, w); ctx.direction = 'rtl';
    let v = s;
    while (ctx.measureText(v).width > max && v.length > 4) v = v.slice(0, -2) + '…';
    return v;
  };
  const point = (yy: number, color: string, label: string, time: string, p: ReceiptModel['start'], a: ReceiptModel['startAddress']) => {
    ctx.beginPath(); ctx.arc(dotX, yy - 12, 14, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
    text(ctx, fit(a?.title || label, 34, 700, INNER - 200), R - 50, yy, { px: 34, w: 700 });
    text(ctx, time, M, yy, { px: 32, w: 700, align: 'left', ltr: true });
    if (a?.detail) text(ctx, fit(a.detail, 26, 400, INNER - 60), R - 50, yy + 48, { px: 26, color: C.ink3 });
    else if (p) text(ctx, p.lat.toFixed(6) + ', ' + p.lon.toFixed(6), R - 50, yy + 48, { px: 26, color: C.ink3, align: 'right', ltr: true });
  };
  ctx.strokeStyle = C.line; ctx.lineWidth = 4; ctx.setLineDash([10, 10]);
  ctx.beginPath(); ctx.moveTo(dotX, y + 50); ctx.lineTo(dotX, y + 150); ctx.stroke(); ctx.setLineDash([]);
  point(y + 40, C.go, 'نقطة الانطلاق', m.startTime, m.start, m.startAddress);
  point(y + 170, C.stop, 'نقطة الوصول', m.endTime, m.end, m.endAddress);
  y += H_PTS;

  /* أرقام الرحلة: 4 خانات */
  roundRect(ctx, M, y, INNER, H_STATS - 40, 24);
  ctx.fillStyle = C.soft; ctx.fill();
  const cw = INNER / m.stats.length;
  m.stats.forEach((s: ReceiptLine, i: number) => {
    const cx = R - cw * i - cw / 2;
    text(ctx, s.label, cx, y + 56, { px: 26, color: C.ink3, align: 'center' });
    let px = 30;
    ctx.font = font(px, 700);
    while (ctx.measureText(s.value).width > cw - 24 && px > 22) ctx.font = font(--px, 700);
    let v = s.value;
    while (ctx.measureText(v).width > cw - 24 && v.length > 4) v = v.slice(0, -2) + '…';
    text(ctx, v, cx, y + 110, { px, w: 700, align: 'center' });
  });
  y += H_STATS;

  /* تفاصيل الأجرة */
  text(ctx, 'تفاصيل الأجرة', R, y + 40, { px: 34, w: 700 });
  y += 90;
  for (const l of m.fare) {
    if (l.strong) {
      y += 16;
      ctx.strokeStyle = C.line; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(M, y - 48); ctx.lineTo(R, y - 48); ctx.stroke();
    }
    const px = l.strong ? 38 : 30, w = l.strong ? 900 : 500, color = l.warn ? C.warn : C.ink;
    text(ctx, l.label, R, y, { px, w, color: l.strong ? C.ink : l.warn ? C.warn : C.ink2 });
    text(ctx, l.value + ' ' + m.currency, M, y, { px, w, color, align: 'left' });
    y += 64;
  }

  /* نص الملاحظة كما هو */
  if (noteLines.length) {
    y += 8;
    roundRect(ctx, M, y, INNER, noteLines.length * 52 + 36, 20);
    ctx.fillStyle = C.soft; ctx.fill();
    noteLines.forEach((ln, i) => text(ctx, ln, R - 32, y + 60 + i * 52, { px: 32, w: 500 }));
    y += H_NOTE;
  }

  /* التذييل */
  ctx.strokeStyle = C.line; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(M, y + 30); ctx.lineTo(R, y + 30); ctx.stroke();
  text(ctx, 'رقم الرحلة ' + m.tripNo, W / 2, y + 80, { px: 24, color: C.ink3, align: 'center' });
  text(ctx, 'الأجرة محسوبة بعدّاد GPS', W / 2, y + 120, { px: 24, color: C.ink3, align: 'center' });
  return cv;
}

/** PDF بصفحة واحدة بعرض 100 مم وطول حسب المحتوى. يرجّع base64 (بدون prefix) */
async function receiptPdfBase64(trip: SavedTrip, mapImage?: string | null): Promise<string> {
  const cv = await renderReceipt(trip, mapImage);
  const { jsPDF } = await import('jspdf');
  const wMm = 100, hMm = (cv.height / cv.width) * wMm;
  const pdf = new jsPDF({ unit: 'mm', format: [wMm, hMm], orientation: 'portrait', compress: true });
  pdf.addImage(cv.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, wMm, hMm);
  pdf.setProperties({ title: buildReceiptModel(trip).fileName.replace(/\.pdf$/, '') });
  return pdf.output('datauristring').split(',')[1];
}

function download(b64: string, name: string): void {
  const a = document.createElement('a');
  a.href = 'data:application/pdf;base64,' + b64;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

const isCancel = (e: unknown) => /cancel/i.test(String((e as Error)?.message ?? e));

/** مشاركة مباشرة (واتساب، إيميل، Drive…) */
export async function shareReceipt(trip: SavedTrip, mapImage?: string | null): Promise<void> {
  const b64 = await receiptPdfBase64(trip, mapImage);
  const name = buildReceiptModel(trip).fileName;
  if (!Capacitor.isNativePlatform()) { download(b64, name); return; }
  const res = await Filesystem.writeFile({ path: name, data: b64, directory: Directory.Cache });
  try {
    await Share.share({ title: name, files: [res.uri], dialogTitle: 'مشاركة الوصل' });
  } catch (e) {
    if (!isCancel(e)) throw e;
  }
}

/** حفظ PDF بمجلد Documents. يرجّع مكان الحفظ للعرض */
export async function saveReceipt(trip: SavedTrip, mapImage?: string | null): Promise<string> {
  const b64 = await receiptPdfBase64(trip, mapImage);
  const name = buildReceiptModel(trip).fileName;
  if (!Capacitor.isNativePlatform()) { download(b64, name); return 'التنزيلات'; }
  await Filesystem.writeFile({ path: 'TaxiReceipts/' + name, data: b64, directory: Directory.Documents, recursive: true });
  return 'Documents/TaxiReceipts/' + name;
}

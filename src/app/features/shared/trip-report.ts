import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { SavedTrip, TripPoint } from '../../contracts';
import { mapsUrl, tripEndpoints } from '../../core/route';
import { NgTemplateOutlet } from '@angular/common';
import { FareRows } from './fare-rows';
import { fmtDay, fmtTime, jd, km, minutes, mmss, periodName, tariffNameOf } from './format';
import { RouteSketch } from './route-sketch';

/** Read-only post-trip layout (total, trip card with route sketch, breakdown, GPS quality). */
@Component({
  selector: 'app-trip-report',
  imports: [FareRows, RouteSketch, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'closeMap()' },
  template: `
    @let t = trip();
    <section class="card total-card">
      <h2>إجمالي الأجرة</h2>
      <p class="total"><span class="num">{{ jd(t.fare) }}</span><span class="cur">د.أ</span></p>
      <p class="muted">{{ tariffNameOf(t) }} · {{ periodName(t.period) }} · تقدير حسب الـ GPS</p>
    </section>

    <section class="card trip-card">
      <div class="info">
        <p class="muted small"><span class="iso">{{ fmtTime(t.start) }}</span> – <span class="iso">{{ fmtTime(t.end) }}</span></p>
        <p class="day">{{ fmtDay(t.start) }}</p>
        <p class="muted small">
          <span class="num">{{ minutes(t.durationSec) }}</span> دقيقة | <span class="num">{{ km(t.distanceKm) }}</span> كم
        </p>
      </div>
      <button type="button" class="sketch-btn" (click)="openMap()" aria-label="عرض مخطط الرحلة بحجم أكبر">
        <app-route-sketch class="sketch" [route]="t.route" />
        <span class="zoom" aria-hidden="true">⤢</span>
      </button>
    </section>

    @let e = ends();
    @if (e.start || e.end) {
      <section class="card">
        <h3 class="card-title">نقاط الرحلة</h3>
        <ng-container *ngTemplateOutlet="pointsTpl" />
      </section>
    }

    <ng-template #pointsTpl>
      <ul class="pts">
        @for (row of [{ k: 'start', label: 'البداية', p: e.start }, { k: 'end', label: 'النهاية', p: e.end }]; track row.k) {
          @if (row.p; as p) {
            <li>
              <span class="dot" [class]="row.k"></span>
              <span class="lbl">{{ row.label }}</span>
              <span class="coord iso" dir="ltr">{{ coord(p) }}</span>
              @if (p.ts) { <span class="muted small iso">{{ fmtTime(p.ts) }}</span> }
              <a class="map-link" [href]="mapsUrl(p)" target="_blank" rel="noopener">الخريطة</a>
            </li>
          }
        }
      </ul>
    </ng-template>

    @if (mapOpen()) {
      <div class="map-backdrop" (click)="closeMap()"></div>
      <div class="map-dialog" role="dialog" aria-modal="true" aria-label="مخطط الرحلة">
        <div class="map-head">
          <h2>مخطط الرحلة</h2>
          <button type="button" class="close" (click)="closeMap()" aria-label="إغلاق">✕</button>
        </div>
        <app-route-sketch class="big" [route]="t.route" [large]="true" />
        <p class="muted small legend">
          <span class="dot start"></span> البداية &nbsp; <span class="dot end"></span> النهاية ·
          <span class="num">{{ km(t.distanceKm) }}</span> كم
        </p>
        <ng-container *ngTemplateOutlet="pointsTpl" />
      </div>
    }

    <section class="card">
      <h3 class="card-title">تفاصيل الأجرة</h3>
      <app-fare-rows [parts]="t" totalLabel="إجمالي الأجرة" />
    </section>

    @if (quality().length) {
      <div class="alert warn" role="note">
        @for (q of quality(); track q) { <div>{{ q }}</div> }
      </div>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 1.25rem; }
    .total-card { text-align: center; padding: 1.5rem; }
    .total-card h2 { font-size: 1.1rem; font-weight: 500; color: var(--ink-2); }
    .total { margin: .25rem 0 .35rem; display: flex; justify-content: center; align-items: baseline; gap: .5rem; color: var(--total-num); line-height: 1.2; }
    .total .num { font-size: 3rem; font-weight: 900; }
    .total .cur { font-size: 1.75rem; font-weight: 700; }
    .trip-card { display: flex; align-items: center; gap: 1rem; }
    .info { flex: 1; min-width: 0; }
    .day { font-weight: 700; margin: .15rem 0; }
    .small { font-size: .8rem; }
    .sketch-btn { position: relative; flex: none; width: 84px; padding: 0; border: 0; background: none; border-radius: 1rem; cursor: zoom-in; }
    .sketch-btn:focus-visible { outline: 2px solid var(--route-line); outline-offset: 2px; }
    .sketch { width: 100%; }
    .zoom { position: absolute; inset-block-end: 4px; inset-inline-start: 4px; width: 20px; height: 20px; border-radius: 50%;
      display: grid; place-items: center; font-size: 12px; line-height: 1; background: rgb(0 0 0 / .55); color: #fff; }
    .pts { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: .6rem; }
    .pts li { display: flex; align-items: center; flex-wrap: wrap; gap: .4rem .6rem; }
    .lbl { font-weight: 700; min-width: 3.5rem; }
    .coord { font-size: .85rem; font-variant-numeric: tabular-nums; }
    .map-link { margin-inline-start: auto; font-size: .85rem; font-weight: 700; color: var(--route-line); }
    .dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; vertical-align: middle; }
    .dot.start { background: #16a34a; }
    .dot.end { background: #dc2626; }
    .map-backdrop { position: fixed; inset: 0; z-index: 90; background: rgb(0 0 0 / .6); backdrop-filter: blur(2px); }
    .map-dialog {
      position: fixed; z-index: 91; inset-inline: .75rem; top: 50%; transform: translateY(-50%);
      max-width: 560px; max-height: calc(100dvh - 1.5rem); overflow-y: auto; margin-inline: auto;
      background: var(--surface); color: var(--ink); border-radius: 1.5rem; padding: 1rem;
      box-shadow: 0 20px 40px rgb(0 0 0 / .3); display: flex; flex-direction: column; gap: .75rem;
    }
    .map-head { display: flex; align-items: center; justify-content: space-between; }
    .map-head h2 { margin: 0; font-size: 1.1rem; font-weight: 700; }
    .close { border: 0; background: none; color: var(--ink-2); font-size: 1.25rem; width: 2.5rem; height: 2.5rem; border-radius: 50%; cursor: pointer; }
    .big { width: 100%; }
    .legend { margin: 0; text-align: center; }
  `,
})
export class TripReport {
  readonly trip = input.required<SavedTrip>();
  protected readonly mapOpen = signal(false);
  protected readonly ends = computed(() => tripEndpoints(this.trip()));

  protected openMap(): void { this.mapOpen.set(true); }
  protected closeMap(): void { this.mapOpen.set(false); }
  protected coord(p: TripPoint): string { return p.lat.toFixed(6) + ', ' + p.lon.toFixed(6); }
  protected readonly mapsUrl = mapsUrl;

  protected readonly quality = computed(() => {
    const t = this.trip(), q: string[] = [];
    if (t.fixes < 5) q.push('قراءات الـ GPS قليلة جدًا، النتيجة مش موثوقة.');
    if (t.gapSec > 60) q.push('انقطع الـ GPS حوالي ' + mmss(t.gapSec) + ' خلال الرحلة، المسافة الحقيقية غالبًا أطول شوي.');
    return q;
  });

  protected readonly jd = jd;
  protected readonly km = km;
  protected readonly minutes = minutes;
  protected readonly fmtDay = fmtDay;
  protected readonly fmtTime = fmtTime;
  protected readonly periodName = periodName;
  protected readonly tariffNameOf = tariffNameOf;
}

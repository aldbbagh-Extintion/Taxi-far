import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { SavedTrip, TripAddress, TripPoint } from '../../contracts';
import { mapsUrl, tripEndpoints } from '../../core/route';
import { FareRows } from './fare-rows';
import { fmtTime, jd, km, minutes, mmss, periodName, tariffNameOf } from './format';
import { geocodeTrip, PIN_END, PIN_START, renderTripMap, TripMap } from './map-net';
import { MapSettingsService } from './map-settings';
import { RouteSketch } from './route-sketch';

const LOCALE = 'ar-JO-u-nu-latn';
const fmtDateShort = (ms: number) => new Date(ms).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short', year: 'numeric' });

export interface TripAddresses { startAddress: TripAddress | null; endAddress: TripAddress | null; }

interface Stop { k: 'start' | 'end'; color: string; label: string; p: TripPoint | null; a: TripAddress | null; }

/** «تفاصيل الرحلة»: خريطة المسار، الفئة والتاريخ، نقطتا الانطلاق والوصول، صف الدفع (بيفتح التفاصيل). */
@Component({
  selector: 'app-trip-report',
  imports: [FareRows, RouteSketch, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'closeMap()' },
  template: `
    @let t = trip();
    <section class="card ride">
      <button type="button" class="map" (click)="openMap()" aria-label="عرض مخطط الرحلة بحجم أكبر">
        <ng-container *ngTemplateOutlet="mapTpl" />
        <span class="zoom" aria-hidden="true">⤢</span>
      </button>

      <div class="meta">
        <div>
          <p class="cat">{{ tariffNameOf(t) }}</p>
          <p class="done">مكتملة</p>
        </div>
        <div class="when">
          <p class="date">{{ fmtDateShort(t.start) }}</p>
          <p class="time"><span class="iso">{{ fmtTime(t.start) }}</span></p>
        </div>
      </div>

      <ng-container *ngTemplateOutlet="stopsTpl" />
    </section>

    <section class="card pay">
      <button type="button" class="pay-row" (click)="open.set(!open())" [attr.aria-expanded]="open()">
        <svg class="cash" viewBox="0 0 40 28" aria-hidden="true">
          <rect x="6" y="2" width="32" height="20" rx="4" fill="#16a34a" opacity=".45" />
          <rect x="2" y="6" width="32" height="20" rx="4" fill="#16a34a" />
          <circle cx="18" cy="16" r="5" fill="#fff" /><circle cx="18" cy="16" r="2.4" fill="#16a34a" />
        </svg>
        <span class="pay-lbl">نقداً</span>
        <span class="pay-amt"><span class="num">{{ jd(t.fare) }}</span> د.أ</span>
        <svg class="chev" [class.up]="open()" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      @if (open()) {
        <div class="stats">
          <div><span class="muted">المسافة</span><b><span class="num">{{ km(t.distanceKm) }}</span> كم</b></div>
          <div><span class="muted">المدة</span><b><span class="num">{{ minutes(t.durationSec) }}</span> د</b></div>
          <div><span class="muted">الانتظار</span><b class="num">{{ mmss(t.waitingSec) }}</b></div>
          <div><span class="muted">الفترة</span><b>{{ periodName(t.period) }}</b></div>
        </div>
        <app-fare-rows [parts]="t" totalLabel="إجمالي الأجرة" />
        <p class="muted small est">تقدير حسب الـ GPS</p>
      }
    </section>

    @if (quality().length) {
      <div class="alert warn" role="note">
        @for (q of quality(); track q) { <div>{{ q }}</div> }
      </div>
    }

    <ng-template #mapTpl>
      @if (mapImg(); as m) {
        <img [src]="m.dataUrl" alt="مخطط الرحلة على الخريطة" />
      } @else {
        <app-route-sketch class="sk" [route]="t.route" [large]="true" />
      }
    </ng-template>

    <ng-template #stopsTpl>
      <ul class="stops">
        @for (s of stops(); track s.k) {
          <li>
            <svg class="pin" viewBox="0 0 24 32" aria-hidden="true">
              <path d="M12 1a10 10 0 0 0-10 10c0 7 10 20 10 20s10-13 10-20A10 10 0 0 0 12 1z" [attr.fill]="s.color" />
              <circle cx="12" cy="11" r="4" fill="#fff" />
            </svg>
            <div class="stop">
              <p class="detail">
                @if (s.a?.detail) { {{ s.a!.detail }} } @else if (s.p) { <span class="iso" dir="ltr">{{ coord(s.p) }}</span> } @else { — }
                @if (s.p) { <a class="map-link" [href]="mapsUrl(s.p)" target="_blank" rel="noopener">الخريطة</a> }
              </p>
              <p class="title">{{ s.a?.title || s.label }}</p>
            </div>
          </li>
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
        <div class="big"><ng-container *ngTemplateOutlet="mapTpl" /></div>
        <p class="muted small legend"><span class="num">{{ km(t.distanceKm) }}</span> كم · <span class="num">{{ minutes(t.durationSec) }}</span> دقيقة</p>
        <ng-container *ngTemplateOutlet="stopsTpl" />
      </div>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 1.25rem; }
    p { margin: 0; }
    .ride { padding: 0; overflow: hidden; }
    .map { position: relative; display: block; width: 100%; padding: 0; border: 0; background: var(--route-tile); cursor: zoom-in; aspect-ratio: 16 / 10; }
    .map:focus-visible { outline: 2px solid var(--route-line); outline-offset: -2px; }
    .map img, .map .sk { display: block; width: 100%; height: 100%; object-fit: cover; }
    .map .sk { border-radius: 0; aspect-ratio: auto; }
    .zoom { position: absolute; inset-block-end: 8px; inset-inline-start: 8px; width: 28px; height: 28px; border-radius: 50%;
      display: grid; place-items: center; font-size: 15px; line-height: 1; background: rgb(0 0 0 / .55); color: #fff; }
    .meta { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; padding: 1rem 1.1rem .25rem; }
    .cat { font-size: 1.15rem; font-weight: 700; }
    .done { color: var(--go); font-weight: 600; margin-top: .2rem; }
    .when { text-align: end; }
    .date { font-size: 1.05rem; font-weight: 700; }
    .time { color: var(--ink-2); margin-top: .2rem; }
    .stops { list-style: none; margin: 0; padding: .5rem 1.1rem 1rem; display: flex; flex-direction: column; }
    .stops li { display: flex; gap: .9rem; align-items: center; }
    .stops li + li .stop { border-top: 1px solid var(--line); }
    .pin { width: 22px; height: 30px; flex: none; margin-inline: .2rem; }
    .stop { min-width: 0; flex: 1; padding: .7rem 0; }
    .detail { color: var(--ink-3); font-size: .85rem; display: flex; gap: .6rem; align-items: baseline; flex-wrap: wrap; }
    .title { font-size: 1.05rem; font-weight: 600; overflow-wrap: anywhere; }
    .map-link { margin-inline-start: auto; font-size: .8rem; font-weight: 700; color: var(--info); }
    .pay { padding: 0; overflow: hidden; }
    .pay-row { display: flex; align-items: center; gap: .9rem; width: 100%; padding: 1rem 1.1rem; border: 0; background: var(--surface-2); color: var(--ink); font: inherit; cursor: pointer; }
    .cash { width: 36px; height: 26px; flex: none; }
    .pay-lbl { font-size: 1.05rem; font-weight: 500; }
    .pay-amt { margin-inline-start: auto; font-size: 1.1rem; font-weight: 700; white-space: nowrap; }
    .chev { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; transition: transform .15s; }
    .chev.up { transform: rotate(180deg); }
    .stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: .5rem; padding: 1rem 1.1rem .25rem; text-align: center; }
    .stats div { display: flex; flex-direction: column; gap: .15rem; font-size: .8rem; }
    .stats b { font-size: .95rem; }
    .pay app-fare-rows { padding: .75rem 1.1rem 0; }
    .est { padding: .5rem 1.1rem 1rem; }
    .small { font-size: .8rem; }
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
    .big { border-radius: 1rem; overflow: hidden; background: var(--route-tile); }
    .big img { display: block; width: 100%; height: auto; }
    .big .sk { width: 100%; }
    .map-dialog .stops { padding: 0; }
    .legend { text-align: center; }
  `,
})
export class TripReport {
  readonly trip = input.required<SavedTrip>();
  /** صف الدفع مفتوح من البداية؟ */
  readonly expanded = input(false);
  /** بينطلق لما تنجاب عناوين ناقصة (عشان الصفحة تحفظها مع الرحلة) */
  readonly addresses = output<TripAddresses>();

  private readonly maps = inject(MapSettingsService);
  protected readonly open = signal(false);
  protected readonly mapOpen = signal(false);
  protected readonly mapImg = signal<TripMap | null>(null);
  private readonly found = signal<TripAddresses | null>(null);
  private mapFor = '';

  protected readonly stops = computed<Stop[]>(() => {
    const t = this.trip(), e = tripEndpoints(t), f = this.found();
    return [
      { k: 'start', color: PIN_START, label: 'نقطة الانطلاق', p: e.start, a: t.startAddress ?? f?.startAddress ?? null },
      { k: 'end', color: PIN_END, label: 'نقطة الوصول', p: e.end, a: t.endAddress ?? f?.endAddress ?? null },
    ];
  });

  protected readonly quality = computed(() => {
    const t = this.trip(), q: string[] = [];
    if (t.fixes < 5) q.push('قراءات الـ GPS قليلة جدًا، النتيجة مش موثوقة.');
    if (t.gapSec > 60) q.push('انقطع الـ GPS حوالي ' + mmss(t.gapSec) + ' خلال الرحلة، المسافة الحقيقية غالبًا أطول شوي.');
    return q;
  });

  constructor() {
    effect(() => this.open.set(this.expanded()));
    // الخريطة: بتنرسم مرة لكل رحلة/مصدر (ومخزّنة)، وإذا فشلت بيضل الرسم الحالي
    effect((onCleanup) => {
      const t = this.trip(), s = this.maps.settings(), src = this.maps.effective();
      let alive = true;
      onCleanup(() => (alive = false));
      if (t.id !== this.mapFor) { this.mapFor = t.id; untracked(() => this.mapImg.set(null)); }
      renderTripMap(t, src, s.googleKey).then((m) => { if (alive) this.mapImg.set(m); });
    });
    // العناوين الناقصة: مرة لكل رحلة
    effect((onCleanup) => {
      const t = this.trip(), s = this.maps.settings(), src = this.maps.effective();
      let alive = true;
      onCleanup(() => (alive = false));
      untracked(() => this.found.set(null));
      if (src === 'sketch' || (t.startAddress && t.endAddress)) return;
      geocodeTrip(t, src, s.googleKey).then((a) => {
        if (!alive) return;
        this.found.set(a);
        const isNew = (!t.startAddress && a.startAddress) || (!t.endAddress && a.endAddress);
        if (isNew) this.addresses.emit(a);
      });
    });
  }

  protected openMap(): void { this.mapOpen.set(true); }
  protected closeMap(): void { this.mapOpen.set(false); }
  protected coord(p: TripPoint): string { return p.lat.toFixed(5) + ', ' + p.lon.toFixed(5); }

  protected readonly mapsUrl = mapsUrl;
  protected readonly jd = jd;
  protected readonly km = km;
  protected readonly minutes = minutes;
  protected readonly mmss = mmss;
  protected readonly fmtTime = fmtTime;
  protected readonly fmtDateShort = fmtDateShort;
  protected readonly periodName = periodName;
  protected readonly tariffNameOf = tariffNameOf;
}

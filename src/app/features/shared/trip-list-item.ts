import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { SavedTrip } from '../../contracts';
import { fmtTime, jd, tariffNameOf } from './format';
import { TaxiIcon } from './taxi-icon';

/** سطر رحلة مختصر: تاكسي أصفر · «رحلة إلى …» · التعرفة · المبلغ */
@Component({
  selector: 'app-trip-list-item',
  imports: [TaxiIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let t = trip();
    <app-taxi-icon class="car" />
    <span class="txt">
      <span class="ttl">{{ title() }}</span>
      <span class="sub">{{ tariffNameOf(t) }}</span>
      <ng-content />
    </span>
    <span class="amt"><span class="num">{{ jd(amount() ?? t.fare) }}</span> د.أ</span>
  `,
  styles: `
    :host { display: flex; align-items: center; gap: 1rem; min-width: 0; }
    .car { width: 58px; }
    .txt { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: .15rem; }
    .ttl { font-size: 1.05rem; font-weight: 700; line-height: 1.5; overflow-wrap: anywhere; }
    .sub { color: var(--ink-3); font-size: .9rem; }
    .amt { font-weight: 700; font-size: 1.05rem; white-space: nowrap; }
  `,
})
export class TripListItem {
  readonly trip = input.required<SavedTrip>();
  /** المبلغ المعروض (مثلاً قراءة العداد إذا مسجّلة). الافتراضي: التقدير */
  readonly amount = input<number | null | undefined>(null);

  protected readonly title = computed(() => {
    const t = this.trip();
    return t.endAddress?.title ? 'رحلة إلى ' + t.endAddress.title : 'رحلة الساعة ' + fmtTime(t.start);
  });
  protected readonly jd = jd;
  protected readonly tariffNameOf = tariffNameOf;
}

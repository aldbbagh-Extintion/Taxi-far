import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { SavedTrip } from '../../contracts';
import { renderTripMap } from './map-net';
import { MapSettingsService } from './map-settings';
import { saveReceipt, shareReceipt } from './receipt-export';
import { ToastService } from './ui.services';

/** زرّين: مشاركة وصل الرحلة مباشرة، أو حفظه PDF */
@Component({
  selector: 'app-receipt-actions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="receipt">
      <button type="button" class="btn btn-block btn-primary" [disabled]="busy()" (click)="share()">مشاركة الوصل</button>
      <button type="button" class="btn btn-block btn-ghost" [disabled]="busy()" (click)="save()">حفظ الوصل PDF</button>
    </div>
  `,
  styles: `:host { display: block; } .receipt { display: grid; grid-template-columns: 1fr 1fr; gap: .75rem; }`,
})
export class ReceiptActions {
  readonly trip = input.required<SavedTrip>();
  private readonly toast = inject(ToastService);
  private readonly maps = inject(MapSettingsService);

  /** نفس صورة الخريطة المعروضة (من الكاش عادةً)؛ null = الرسم */
  private async mapImage(): Promise<string | null> {
    const m = await renderTripMap(this.trip(), this.maps.effective(), this.maps.settings().googleKey);
    return m?.dataUrl ?? null;
  }
  protected readonly busy = signal(false);

  protected async share(): Promise<void> {
    await this.run(async () => { await shareReceipt(this.trip(), await this.mapImage()); });
  }

  protected async save(): Promise<void> {
    await this.run(async () => {
      try {
        const where = await saveReceipt(this.trip(), await this.mapImage());
        this.toast.show('انحفظ الوصل: ' + where);
      } catch (e) {
        // بعض أجهزة أندرويد بتمنع الكتابة بـ Documents: نفتح المشاركة (فيها «حفظ في الملفات»)
        console.warn('[receipt] save failed, falling back to share', e);
        await shareReceipt(this.trip(), await this.mapImage());
      }
    });
  }

  private async run(op: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      await op();
    } catch (e) {
      console.error('[receipt]', e);
      this.toast.show('ما قدرت أجهّز الوصل.');
    } finally {
      this.busy.set(false);
    }
  }
}

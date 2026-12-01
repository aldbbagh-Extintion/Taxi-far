import { ChangeDetectionStrategy, Component } from '@angular/core';

/** سيارة تاكسي صفراء (رسم جانبي، متجهة لليسار = للأمام بالعربي). */
@Component({
  selector: 'app-taxi-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 72 36" aria-hidden="true">
      <ellipse cx="36" cy="32.5" rx="30" ry="2.2" fill="rgb(0 0 0 / .12)" />
      <rect x="30" y="3" width="13" height="5" rx="1.5" fill="#1a1a1a" />
      <text x="36.5" y="7" text-anchor="middle" font-size="3.6" font-weight="700" fill="#f9c806" font-family="system-ui, sans-serif">TAXI</text>
      <path d="M6 24.5c0-3.2 1.6-5.4 4.6-6.2l8-2.2 6.4-6.2c1-.9 2.2-1.4 3.6-1.4h15.6c1.5 0 2.9.6 3.9 1.7l5.6 6.1 7.2 1.4c3 .6 5.1 3.2 5.1 6.3v3.4c0 1.1-.9 2-2 2H8c-1.1 0-2-.9-2-2z" fill="#f9c806" />
      <path d="M21.5 16.4 27 11.2c.6-.5 1.3-.8 2.1-.8h6.4v6z M38 10.4h6.6c.9 0 1.7.4 2.3 1l4.8 5H38z" fill="#bfe3f2" />
      <path d="M6.5 22.5h4.5 M8 25.5h55" stroke="#1a1a1a" stroke-opacity=".25" stroke-width="1" />
      <rect x="6" y="21.5" width="3.2" height="2.4" rx="1" fill="#fff6c7" />
      <rect x="63.2" y="21.5" width="2.6" height="2.2" rx="1" fill="#e04b3a" />
      <path d="M22 20.5h27" stroke="#1a1a1a" stroke-width="2.2" stroke-dasharray="2.2 2.2" />
      @for (x of [18, 54]; track x) {
        <circle [attr.cx]="x" cy="28.5" r="5.2" fill="#1f2937" />
        <circle [attr.cx]="x" cy="28.5" r="2.3" fill="#d1d5db" />
      }
    </svg>
  `,
  styles: `:host { display: inline-block; width: 64px; flex: none; line-height: 0; } svg { width: 100%; height: auto; }`,
})
export class TaxiIcon {}

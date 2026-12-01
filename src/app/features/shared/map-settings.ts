import { Injectable, signal } from '@angular/core';

/** sketch = الرسم الحالي بدون إنترنت (الافتراضي) */
export type MapSource = 'sketch' | 'osm' | 'google';
export interface MapSettings { source: MapSource; googleKey: string; }

const KEY = 'ui_map_v1';
const DEFAULTS: MapSettings = { source: 'sketch', googleKey: '' };

function load(): MapSettings {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<MapSettings> | null;
    const source: MapSource = o?.source === 'osm' || o?.source === 'google' ? o.source : 'sketch';
    return { source, googleKey: typeof o?.googleKey === 'string' ? o.googleKey.trim() : '' };
  } catch {
    return { ...DEFAULTS };
  }
}

/** مصدر الخريطة والعناوين (يتحفظ على الجهاز) */
@Injectable({ providedIn: 'root' })
export class MapSettingsService {
  private readonly _s = signal<MapSettings>(load());
  readonly settings = this._s.asReadonly();

  set(next: Partial<MapSettings>): void {
    const s = { ...this._s(), ...next };
    s.googleKey = (s.googleKey ?? '').trim();
    this._s.set(s);
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* التخزين محظور: بتضل للجلسة */ }
  }

  /** المصدر الفعّال: Google بدون مفتاح = رسم */
  effective(): MapSource {
    const s = this._s();
    return s.source === 'google' && !s.googleKey ? 'sketch' : s.source;
  }
}

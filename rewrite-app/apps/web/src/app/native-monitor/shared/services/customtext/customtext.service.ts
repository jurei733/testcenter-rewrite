import { Injectable, inject } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { ApplicationSettingsService } from '../../../../application-settings.service';
import { nativeMonitorDefaultTexts } from '../../../native-monitor-default-texts';
import { NativeMonitorSessionService } from '../../../native-session.service';

@Injectable({ providedIn: 'root' })
export class CustomtextService {
  private readonly session = inject(NativeMonitorSessionService);
  private readonly settings = inject(ApplicationSettingsService);

  getCustomText(key: string, defaultValue?: string): string | null {
    const loginTexts = this.session.access()?.customTexts;
    if (loginTexts && Object.hasOwn(loginTexts, key)) return loginTexts[key];

    const globalTexts = this.settings.settings().customTexts;
    if (Object.hasOwn(globalTexts, key)) return globalTexts[key];

    if (defaultValue === undefined && this.session.uiVersion === '19.2') {
      if (key === 'gm_control_unlock') return 'Test entsperren';
      if (key === 'gm_control_unlock_tooltip') return 'Test freigeben';
    }
    return defaultValue ?? (Object.hasOwn(nativeMonitorDefaultTexts, key) ? nativeMonitorDefaultTexts[key] : null);
  }

  getCustomText$(key: string) {
    return new BehaviorSubject(this.getCustomText(key));
  }
}

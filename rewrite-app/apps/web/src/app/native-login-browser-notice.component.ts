import { Component, effect, inject, input } from '@angular/core';
import { MatCard, MatCardContent } from '@angular/material/card';

import { ApplicationSettingsService } from './application-settings.service';
import { BrowserCompatibilityService } from './browser-compatibility.service';
import { NativeMonitorIconComponent as MatIcon } from './native-monitor/native-monitor-icon.component';

// Adapted from IQB Testcenter 19's login. See ORIGINAL-UI-LICENSE.txt.
@Component({
  selector: 'app-native-login-notice-card',
  standalone: true,
  imports: [MatCard, MatCardContent, MatIcon],
  template: `
    <mat-card class="help-box" [class.global-warning]="announce()" [attr.role]="announce() ? 'alert' : null">
      <mat-icon svgIcon="warning" aria-hidden="true" />
      <mat-card-content>{{ message() }}</mat-card-content>
    </mat-card>
  `,
  styles: `
    :host { display: contents; }
    .help-box {
      display: flex;
      flex-direction: row;
      justify-content: start;
      align-items: center;
      padding: 10px 10px 10px 24px;
      border: 1px solid var(--mat-sys-primary);
      border-radius: 10px;
      width: 80%;
      --mat-card-elevated-container-color: var(--mat-sys-surface);
    }
    mat-icon {
      width: 5%;
      height: 100%;
      color: var(--mat-sys-primary);
      flex-shrink: 0;
    }
    .global-warning mat-card-content { min-width: 0; overflow-wrap: anywhere; }
    @media (width < 900px) {
      .global-warning { width: 100%; max-width: 32rem; }
    }
  `
})
export class NativeLoginNoticeCardComponent {
  readonly message = input.required<string>();
  readonly announce = input(false);
}

@Component({
  selector: 'app-native-login-browser-notice',
  standalone: true,
  imports: [NativeLoginNoticeCardComponent],
  // Anonymous entry must not inherit another actor's customized warning text.
  providers: [BrowserCompatibilityService],
  template: `
    @if (browser.originalWarning; as warning) {
      <app-native-login-notice-card [message]="warning.message" />
    }
  `,
  styles: ':host { display: contents; }'
})
export class NativeLoginBrowserNoticeComponent {
  readonly browser = inject(BrowserCompatibilityService);

  constructor() {
    const settings = inject(ApplicationSettingsService);
    effect(() => this.browser.setCustomTexts(settings.settings().customTexts));
  }
}

import { Injectable, effect, inject, untracked } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { ApplicationSettingsService } from '../../../../application-settings.service';
import { NativeMonitorSessionService } from '../../../../native-monitor/native-session.service';
import { customTextDefaults } from '../../objects/customTextDefaults';

type Texts = Readonly<Record<string, string>>;

@Injectable({ providedIn: 'root' })
export class CustomtextService {
  private readonly settings = inject(ApplicationSettingsService);
  private readonly subjects = new Map<string, BehaviorSubject<string | null>>();
  private loginTexts: Texts = { ...inject(NativeMonitorSessionService).access()?.customTexts };
  private bookletTexts: Texts = {};

  constructor() {
    effect(() => {
      const globalTexts = this.settings.settings().customTexts;
      untracked(() => this.publish(globalTexts));
    });
  }

  addCustomTexts(texts: Texts): void {
    this.loginTexts = { ...this.loginTexts, ...texts };
    this.publish(this.settings.settings().customTexts);
  }

  setBookletTexts(texts: Texts): void {
    this.bookletTexts = { ...texts };
    this.publish(this.settings.settings().customTexts);
  }

  restoreDefault(all: boolean): void {
    this.bookletTexts = {};
    if (all) this.loginTexts = {};
    this.publish(this.settings.settings().customTexts);
  }

  getCustomText$(key: string): BehaviorSubject<string | null> {
    const existing = this.subjects.get(key);
    if (existing) return existing;
    const subject = new BehaviorSubject(this.resolve(key, this.settings.settings().customTexts));
    this.subjects.set(key, subject);
    return subject;
  }

  getCustomText(key: string): string {
    return this.resolve(key, this.settings.settings().customTexts) ?? '';
  }

  getCustomTextKeys(): string[] {
    return [...new Set([
      ...Object.keys(customTextDefaults),
      ...Object.keys(this.settings.settings().customTexts),
      ...Object.keys(this.loginTexts),
      ...Object.keys(this.bookletTexts),
      ...this.subjects.keys()
    ])];
  }

  private resolve(key: string, globalTexts: Texts): string | null {
    for (const layer of [this.bookletTexts, this.loginTexts, globalTexts]) {
      if (Object.hasOwn(layer, key)) return layer[key];
      // The IQB form reads Heading, while its settings and XML definitions
      // offer Title. An existing Heading keeps priority in the same scope.
      if (key === 'login_codeInputErrorHeading' && Object.hasOwn(layer, 'login_codeInputErrorTitle')) {
        return layer.login_codeInputErrorTitle;
      }
    }
    return Object.hasOwn(customTextDefaults, key) ? customTextDefaults[key].defaultvalue : null;
  }

  private publish(globalTexts: Texts): void {
    for (const [key, subject] of this.subjects) {
      const next = this.resolve(key, globalTexts);
      if (next !== subject.value) subject.next(next);
    }
  }

  ngOnDestroy(): void {
    for (const subject of this.subjects.values()) {
      subject.next(null);
      subject.complete();
    }
    this.subjects.clear();
  }
}

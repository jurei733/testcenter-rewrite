import { Injectable, computed, inject, signal } from "@angular/core";

import type {
  GetApplicationSettingsResponse,
  UpdateApplicationSettingsRequest,
  UpdateApplicationSettingsResponse
} from "@testcenter-rewrite-app/contracts";
import { productionApiRoutes } from "@testcenter-rewrite-app/contracts/api-routes";
import {
  defaultApplicationSettings,
  type ApplicationAssetSlotName,
  type ApplicationSettings
} from "@testcenter-rewrite-app/domain";

import { RewriteAppApiService } from "./rewrite-app-api.service";

const MAX_TIMER_DELAY_MS = 2_147_000_000;

const defaultApplicationAssetNames: Record<ApplicationAssetSlotName, string> = {
  logo: "IQB-Logo-2025.png",
  loginIllustration: "login-illustration.png",
  codeInputIllustration: "code-input-illustration-kids.png",
  codeInputCompanion: "bird-character.png",
  starterCompanion: "bird-character-cool.png",
  starterCardDone: "bird-character-done.png",
  loadingProgress: "bird-character-cool.png",
  confirmDialog: "bird-character-cool.png"
};

@Injectable({ providedIn: "root" })
export class ApplicationSettingsService {
  private readonly api = inject(RewriteAppApiService);
  private tabSubtitle: { value: string; release: () => void } | undefined;
  private warningExpirationTimer: ReturnType<typeof setTimeout> | null = null;
  private nextRevision = 0;
  private appliedRevision = 0;
  private readonly participantThemeOverride = signal<ApplicationSettings["themeName"] | null>(null);
  // Undefined means no native view owns the theme. Null means an active native
  // view uses global settings, independent of a retained canonical session.
  private readonly nativeThemeOverride = signal<ApplicationSettings["themeName"] | null | undefined>(undefined);
  private participantAssetOverrides: Record<string, string> = {};
  private readonly nativeAssetUrls = signal<Record<string,string>|null>(null);

  setNativeAssetUrls(urls:Record<string,string>):void { this.nativeAssetUrls.set({...urls}); }
  clearNativeAssetUrls():void { this.nativeAssetUrls.set(null); }

  readonly settings = signal<ApplicationSettings>({
    ...defaultApplicationSettings
  });
  readonly effectiveThemeName = computed(() => {
    const native = this.nativeThemeOverride();
    return (native === undefined ? this.participantThemeOverride() : native) ?? this.settings().themeName;
  });
  readonly activeWarningText = signal<string | null>(null);
  readonly loaded = signal(false);
  readonly lastError = signal<string | null>(null);

  async load(): Promise<ApplicationSettings> {
    const revision = ++this.nextRevision;
    try {
      const { payload } = await this.api.send<GetApplicationSettingsResponse>(
        "GET",
        productionApiRoutes.system.getApplicationSettings
      );
      // A newer public read or editor save may already have supplied the current settings.
      if (revision < this.appliedRevision) return this.settings();
      this.lastError.set(null);
      this.apply(payload.applicationSettings, revision);
      return payload.applicationSettings;
    } catch (error) {
      if (revision >= this.appliedRevision) this.lastError.set(this.describeError(error));
      throw error;
    }
  }

  async update(
    sessionToken: string,
    input: UpdateApplicationSettingsRequest
  ): Promise<ApplicationSettings> {
    try {
      const { payload } = await this.api.send<UpdateApplicationSettingsResponse>(
        "PATCH",
        productionApiRoutes.admin.updateApplicationSettings,
        input,
        { Authorization: `Bearer ${sessionToken}` }
      );
      this.lastError.set(null);
      this.apply(payload.applicationSettings);
      return payload.applicationSettings;
    } catch (error) {
      this.lastError.set(this.describeError(error));
      throw error;
    }
  }

  applyParticipantTheme(theme?: string | null): void {
    this.participantThemeOverride.set(this.validTheme(theme));
    this.syncDocumentTheme();
  }

  clearParticipantTheme(): void {
    this.participantThemeOverride.set(null);
    this.syncDocumentTheme();
  }

  setNativeTheme(theme?: unknown): void {
    this.nativeThemeOverride.set(this.validTheme(theme));
    this.syncDocumentTheme();
  }

  clearNativeTheme(): void {
    this.nativeThemeOverride.set(undefined);
    this.syncDocumentTheme();
  }

  private validTheme(theme: unknown): ApplicationSettings["themeName"] | null {
    return theme === "Primar" || theme === "Sekundar" || theme === "Erwachsene" ? theme : null;
  }

  applyParticipantAssets(assetAssignments?: Record<string, string> | null): void {
    this.participantAssetOverrides = { ...(assetAssignments ?? {}) };
  }

  assetUrl(
    slot: ApplicationAssetSlotName,
    fallback = ""
  ): string {
    const nativeUrls=this.nativeAssetUrls();
    if(nativeUrls?.[slot])return nativeUrls[slot];
    const originalName = nativeUrls===null ? (
      this.participantAssetOverrides[slot] ??
      this.settings().assetAssignments[slot]) : undefined;
    if (originalName) {
      return `${productionApiRoutes.system.getApplicationAsset}?originalName=${encodeURIComponent(originalName)}`;
    }
    if (
      slot === "logo" &&
      fallback &&
      fallback !== defaultApplicationSettings.mainLogo
    ) {
      return fallback;
    }
    const themeName = this.effectiveThemeName();
    const assetName =
      themeName === "Sekundar" && slot === "codeInputIllustration"
        ? "code-input-illustration-teens.png"
        : defaultApplicationAssetNames[slot];
    return `assets/images/${assetName}`;
  }

  applicationAssetUrl(originalName: string, version?: string): string {
    const url = `${productionApiRoutes.system.getApplicationAsset}?originalName=${encodeURIComponent(originalName)}`;
    return version ? `${url}&version=${encodeURIComponent(version)}` : url;
  }

  /** Accept an already verified, current-session response from a settings editor. */
  applyServerSettings(settings: ApplicationSettings): void { this.apply(settings); }

  /** The current claim owns the subtitle until released or its optional scope ends. */
  claimTabSubtitle(value: string, scope?: AbortSignal): () => void {
    if (scope?.aborted) return () => {};
    const release = () => {
      scope?.removeEventListener("abort", release);
      if (this.tabSubtitle !== claim) return;
      this.tabSubtitle = undefined;
      this.syncDocumentTitle();
    };
    const claim = { value, release };
    const previous = this.tabSubtitle;
    this.tabSubtitle = claim;
    previous?.release();
    scope?.addEventListener("abort", release, { once: true });
    this.syncDocumentTitle();
    return release;
  }

  private syncDocumentTitle(): void {
    const base = this.settings().appTitle;
    const subtitle = this.tabSubtitle?.value;
    document.title = subtitle ? `${base} | ${subtitle}` : base;
  }

  private apply(settings: ApplicationSettings, revision = ++this.nextRevision): void {
    this.appliedRevision = revision;
    this.settings.set({ ...settings, assetAssignments: settings.assetAssignments ?? {} });
    this.loaded.set(true);
    this.syncDocumentTitle();
    this.syncDocumentTheme();
    this.scheduleWarningExpiration();
  }

  private syncDocumentTheme(): void {
    document.documentElement.dataset["applicationTheme"] =
      this.effectiveThemeName();
  }

  private scheduleWarningExpiration(): void {
    if (this.warningExpirationTimer) {
      clearTimeout(this.warningExpirationTimer);
      this.warningExpirationTimer = null;
    }
    const settings = this.settings();
    const expiresAt = settings.globalWarningExpiresAt
      ? Date.parse(settings.globalWarningExpiresAt)
      : null;
    if (
      !settings.globalWarningText ||
      (expiresAt !== null && (!Number.isFinite(expiresAt) || expiresAt <= Date.now()))
    ) {
      this.activeWarningText.set(null);
      return;
    }
    this.activeWarningText.set(settings.globalWarningText);
    if (expiresAt === null) {
      return;
    }
    this.warningExpirationTimer = setTimeout(
      () => this.scheduleWarningExpiration(),
      Math.min(MAX_TIMER_DELAY_MS, Math.max(1, expiresAt - Date.now()))
    );
  }

  private describeError(error: unknown): string {
    if (this.api.isApiError(error)) {
      return error.message;
    }
    return error instanceof Error ? error.message : "Application settings request failed.";
  }
}

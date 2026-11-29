import { Location } from '@angular/common';
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { PRIMARY_OUTLET, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { firstValueFrom, race, fromEvent, map } from 'rxjs';
import {redactBugReportText, type SaveSystemCheckReportRequest} from '@testcenter-rewrite-app/contracts';
import type { SystemCheckQuestion, SystemCheckReportEntry, SystemCheckSpeedParameters, WorkspaceSystemCheck } from '@testcenter-rewrite-app/domain';
import { NativeMonitorSessionService, NativeMonitorHttpError } from '../native-monitor/native-session.service';
import { ApplicationSettingsService } from '../application-settings.service';
import { OriginalSystemCheckSavedDialogComponent } from '../original-system-check-saved-dialog.component';
import type {NativeNetworkConfig, NativeNetworkSpeed} from './native-system-check-network';
import {NativeSystemCheckInstallationService} from './native-system-check-installation.service';
import {NativeLoginFailureService} from '../native-login-failure.service';
import {
  attachSystemCheckHistoryEntry, claimSystemCheckHistoryEntry, createSystemCheckHandoff, currentSystemCheckEntryKey, discardSystemCheckHistory,
  isSystemCheckHistoryEntry, readSystemCheckHistory, returnToSystemCheckMeasurement, systemCheckEntryState,
  writeSystemCheckHistory
} from './native-system-check-history';

export type NativeSystemCheckBinding = {
  workspaceId: string; name: string; token: string; actor: AbortSignal;
  owner: AbortController; authenticated: boolean;
  draft?: NativeSystemCheckDraft;
  historyRun?: string;
  captureDraft?: () => NativeSystemCheckDraft;
};
export type NativeSystemCheckDraft = {
  answers: Record<string, string | boolean>;
  questionnaireVisited: boolean;
  environmentEntries: SystemCheckReportEntry[];
  environmentReady: boolean;
  networkEntries: SystemCheckReportEntry[];
  networkRating: string;
  networkStatusMessage: string;
  networkDownloadBytesPerSecond: number;
  networkUploadBytesPerSecond: number;
  networkDownloadPoints: [number, number][][];
  networkUploadPoints: [number, number][][];
  unitResponse: string;
  mediaResponseConfirmed: boolean;
  mediaIdentity?: string | null;
  mediaResponseDiscarded?: boolean;
};
type Configuration = {
  name: string; label: string; canSave: boolean; skipNetwork: boolean; hasUnit: boolean;
  questions: SystemCheckQuestion[]; downloadSpeed: WireSpeed; uploadSpeed: WireSpeed;
  customTexts: Record<string, {key: string; value: string}> | {key: string; value: string}[];
};
type WireSpeed = NativeNetworkSpeed;
// Source serializes XML package sizes as strings; its browser uses numeric
// coercion for the requests and charts. Keep that conversion at this boundary.
const speedParameters = (wire: WireSpeed): SystemCheckSpeedParameters => ({
  ...wire, sequenceSizes: Array.isArray(wire.sequenceSizes) ? wire.sequenceSizes.map(Number) : []
});
type Unit = {
  key?: string; label?: string; def: string; player: string; player_id: string;
  mediaPlayer?: {appOrigin: string; url: string; identity: string};
};
export type NativeSystemCheck = WorkspaceSystemCheck & { mediaPlayerUrl?: string; mediaIdentity?: string };

export const isSystemCheckMediaSaveConflict = (error: unknown): boolean =>
  error instanceof NativeMonitorHttpError && (error.status === 404 || error.status === 409);

/** A route owns its native actor, requests, dialogs and delayed navigation. */
@Injectable()
export class NativeSystemCheckContext {
  readonly session = inject(NativeMonitorSessionService);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  readonly mediaDocument = !!document.head.querySelector('meta[name="testcenter-system-check-media"]');
  private readonly dialogs = inject(MatDialog);
  private readonly settings = inject(ApplicationSettingsService);
  private readonly installation=inject(NativeSystemCheckInstallationService);
  private readonly failure=inject(NativeLoginFailureService);
  private readonly parameters = signal<{workspaceId: string; name: string; step: string} | null>(null);
  private readonly view = new AbortController();
  private historySuspended = false;
  private readonly networkConfigs = new WeakMap<NativeSystemCheckBinding, NativeNetworkConfig>();
  readonly bindings = signal<NativeSystemCheckBinding[]>([]);
  readonly requestedStep = signal('w');
  readonly problem = signal('');
  private readonly currentLabel = signal('');
  readonly label = this.currentLabel.asReadonly();
  private readonly savedReportOwner = signal<NativeSystemCheckBinding | null>(null);
  readonly savedReportConfirmationOpen = computed(() => this.savedReportOwner() !== null);
  private releaseTab: (() => void) | undefined;
  private verifyTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    this.presentLabel('');
    window.addEventListener('pagehide', event => {
      const binding = this.bindings()[0];
      if (!binding?.historyRun || !this.current(binding)) return;
      const record = readSystemCheckHistory();
      if (record?.run === binding.historyRun && !record.pending &&
          binding.captureDraft && isSystemCheckHistoryEntry(record.run)) {
        try { writeSystemCheckHistory({...record, draft: binding.captureDraft()}); }
        catch { discardSystemCheckHistory(record.run); }
      }
      this.historySuspended = event.persisted;
    }, {signal: this.view.signal});
    window.addEventListener('pageshow', event => {
      // Cached views hold old answers, an old actor or an old confirmation.
      // Reload the same entry so the normal session and route checks run again.
      if (event.persisted && this.historySuspended) window.location.reload();
    }, {signal: this.view.signal});
    effect(() => {
      const params = this.parameters(), access = this.session.access();
      const pending = this.session.busy() || this.session.restoring();
      untracked(() => {
        if (!params || this.view.signal.aborted) return;
        const current = this.bindings()[0];
        if (current && !this.current(current)) { void this.exit(true); this.retire(); return; }
        if (pending) return;
        if (current?.workspaceId === params.workspaceId && current.name === params.name) {
          this.requestedStep.set(params.step); return;
        }
        this.retire(); this.presentLabel(''); this.problem.set('');
        if (!/^[1-9][0-9]*$/.test(params.workspaceId) || !params.name || /[\/\\\u0000-\u001f\u007f]/.test(params.name)) {
          this.problem.set('Ungültiger Systemcheck.'); return;
        }
        const claim = access?.claims.sysCheck?.find(item => item.workspaceId === params.workspaceId && item.id === params.name);
        if (access && (!claim || access.flags.includes('codeRequired'))) {
          const record = readSystemCheckHistory();
          if (record && (record.token !== access.token || record.checkPath === this.checkPath(params))) {
            discardSystemCheckHistory(record.run);
          }
          this.problem.set('Diese Anmeldung ist für den gewählten Systemcheck nicht berechtigt.'); return;
        }
        const token = access?.token ?? '';
        const record = this.restoreHistory(params, token);
        if (params.step !== 'w' && !record) { void this.exit(true); return; }
        const binding: NativeSystemCheckBinding = {
          workspaceId: params.workspaceId, name: params.name, token,
          draft: record?.draft, historyRun: record?.run,
          authenticated: !!access, actor: this.session.accessSignal, owner: new AbortController()
        };
        binding.actor.addEventListener('abort', () => {
          if (this.bindings()[0] === binding) {
            void this.exit(true);
            this.retire();
          }
        }, {once: true, signal: binding.owner.signal});
        this.requestedStep.set(params.step); this.bindings.set([binding]); this.scheduleVerification(binding);
      });
    });
  }

  configure(workspaceId: string, name: string, step: string) { this.parameters.set({workspaceId, name, step}); }
  private presentLabel(label: string): void {
    this.currentLabel.set(label);
    this.releaseTab = this.claimTab();
  }

  private claimTab(scope?: AbortSignal): () => void {
    const label = this.currentLabel();
    return this.settings.claimTabSubtitle(label ? `Systemcheck ${label}` : 'Systemcheck', scope);
  }

  get directReports():boolean{return this.installation.loginRequired()!==false;}
  current(binding: NativeSystemCheckBinding): boolean {
    return !this.historySuspended && !this.view.signal.aborted && !binding.owner.signal.aborted && !binding.actor.aborted && binding.actor === this.session.accessSignal;
  }
  private path(binding: NativeSystemCheckBinding) {
    return `/workspace/${encodeURIComponent(binding.workspaceId)}/sys-check/${encodeURIComponent(binding.name)}`;
  }
  private retireExpired(binding: NativeSystemCheckBinding, error: unknown): void {
    if (binding.authenticated && this.current(binding) && error instanceof NativeMonitorHttpError && error.status === 410) {
      this.session.clear();
    }
  }
  private async read(binding: NativeSystemCheckBinding, method: string, path: string, body?: unknown) {
    binding.owner.signal.throwIfAborted();
    try {
      const text = await this.session.text(method, path, body, binding.token, false, binding.owner.signal);
      if (!this.current(binding)) throw new DOMException('Systemcheck view retired.', 'AbortError');
      return text;
    } catch (error) { this.retireExpired(binding, error); throw error; }
  }
  private request(binding: NativeSystemCheckBinding, method: string, suffix: string, body?: unknown) {
    return this.read(binding, method, this.path(binding) + suffix, body);
  }
  async load(binding: NativeSystemCheckBinding): Promise<NativeSystemCheck> {
    // Source loads public configuration independently from the application-mode
    // lookup. An unknown mode keeps its private report default; the server
    // still checks every save against the current actor and configuration.
    const config = JSON.parse(await this.request(binding, 'GET', '')) as Configuration;
    if (!this.current(binding)) throw new DOMException('Systemcheck view retired.', 'AbortError');
    // The caption comes from configuration even if the optional Unit is pending.
    this.presentLabel(config.label);
    const unit = config.hasUnit ? JSON.parse(await this.request(binding, 'GET', '/unit-and-player')) as Unit : null;
    const media = unit?.mediaPlayer?.appOrigin === window.location.origin && typeof unit.mediaPlayer.url === 'string'
      ? unit.mediaPlayer : undefined;
    if (media && (typeof media.identity !== 'string' || !/^[a-f0-9]{64}$/u.test(media.identity))) {
      throw new Error('Die Version der Medienkonfiguration konnte nicht geladen werden. Bitte laden Sie den Systemcheck neu.');
    }
    this.networkConfigs.set(binding, config);
    binding.owner.signal.addEventListener('abort', () => this.networkConfigs.delete(binding), {once: true});
    return {
      checkId: config.name, displayLabel: config.label, sourcePackageId: '',
      canSave: config.canSave, skipNetwork: config.skipNetwork,
      ...(media ? {mediaPlayerUrl: media.url, mediaIdentity: media.identity} : {}),
      questions: config.questions, downloadSpeed: speedParameters(config.downloadSpeed), uploadSpeed: speedParameters(config.uploadSpeed),
      customTexts: Object.fromEntries(Object.values(config.customTexts).map(item => [item.key, item.value])),
      // The native Systemcheck response supplies the opaque definition without
      // a Verona definition type. Forwarding a guessed MIME type can make the
      // Player reject an otherwise valid definition.
      unit: unit ? {unitKey: unit.key ?? config.name, displayLabel: unit.label ?? config.label, playerKey: unit.player_id, playerHtml: unit.player,
        unitDefinition: unit.def} : null
    };
  }
  async serverTime(binding: NativeSystemCheckBinding): Promise<{timestamp: number; timezone: string}> {
    return JSON.parse(await this.read(binding, 'GET', '/system/time'));
  }
  network(binding: NativeSystemCheckBinding): NativeNetworkConfig {
    const config = this.networkConfigs.get(binding);
    if (!config || !this.current(binding)) throw new DOMException('Systemcheck view retired.', 'AbortError');
    return config;
  }
  async networkError(binding: NativeSystemCheckBinding, error: Error): Promise<void> {
    const {NativeLoginErrorDialogComponent} = await import('../native-login-error-dialog.component');
    if (!this.current(binding)) return;
    const ref = this.dialogs.open(NativeLoginErrorDialogComponent, {
      panelClass: 'original-native-login-error-dialog', disableClose: true, autoFocus: 'dialog',
      data: {error: {type: 'script', label: `Programmfehler: ${error.name}`, description: redactBugReportText(error.message), details: ''},
        url: redactBugReportText(window.location.href), timestamp: Date.now(), reload: () => {if (this.current(binding)) window.location.reload();}}
    });
    const retire = () => {ref.componentRef?.location.nativeElement.remove(); ref.close();};
    binding.owner.signal.addEventListener('abort', retire, {once: true});
    ref.afterClosed().subscribe(() => binding.owner.signal.removeEventListener('abort', retire));
    if (!this.current(binding)) retire();
  }
  private checkPath(check: Pick<NativeSystemCheckBinding, 'workspaceId' | 'name'>): string {
    return this.location.prepareExternalUrl(`/check/${check.workspaceId}/${encodeURIComponent(check.name)}`);
  }

  private restoreHistory(check: Pick<NativeSystemCheckBinding, 'workspaceId' | 'name'> & {step: string}, token: string) {
    const record = readSystemCheckHistory();
    if (!record) return undefined;
    try {
      if (record.token === token && record.checkPath === this.checkPath(check) && claimSystemCheckHistoryEntry(record)) {
        if (check.step === 'w' || check.step === 'n' || check.step === 'u') {
          record.draft.mediaResponseConfirmed = false;
          if (check.step === 'u') record.measurementEntry = currentSystemCheckEntryKey();
          writeSystemCheckHistory(record);
        }
        return record;
      }
    } catch { discardSystemCheckHistory(record.run); return undefined; }
    if (record.token !== token || check.step === 'w') discardSystemCheckHistory(record.run);
    return undefined;
  }

  async navigate(binding: NativeSystemCheckBinding, step: string, hasMedia: boolean, replace = false): Promise<boolean> {
    if (!this.current(binding)) return false;
    const segments = ['/check', binding.workspaceId, binding.name, step];
    const enteringMedia = step === 'u' && hasMedia && !this.mediaDocument;
    const url = this.router.serializeUrl(this.router.createUrlTree(segments));
    const externalUrl = new URL(this.location.prepareExternalUrl(url), window.location.origin);
    if (!enteringMedia && !this.mediaDocument) {
      return this.router.navigate(segments, {
        replaceUrl: replace, state: binding.historyRun ? systemCheckEntryState(binding.historyRun, externalUrl.pathname) : undefined
      });
    }
    const checkPath = this.checkPath(binding);
    const saved = binding.historyRun ? readSystemCheckHistory() : undefined;
    const measurementEntry = saved?.run === binding.historyRun ? saved?.measurementEntry : undefined;
    if (enteringMedia) {
      externalUrl.pathname = checkPath + '/u';
      if (replace && await returnToSystemCheckMeasurement(measurementEntry, externalUrl.pathname)) return true;
      if (!this.current(binding)) return false;
    }
    const capture = binding.captureDraft;
    if (!capture) return false;
    const run = binding.historyRun ?? crypto.randomUUID();
    try {
      const draft = capture();
      const record = {run, checkPath, token: binding.token, draft, measurementEntry, pending: createSystemCheckHandoff(externalUrl)};
      attachSystemCheckHistoryEntry(record);
      writeSystemCheckHistory(record);
      binding.historyRun = run;
    } catch {
      this.problem.set('Der laufende Systemcheck konnte für den Dokumentwechsel nicht gesichert werden.');
      return false;
    }
    this.problem.set('');
    if (replace) window.location.replace(externalUrl);
    else window.location.assign(externalUrl);
    return true;
  }

  canLeaveFor(url: string): boolean {
    const destination = new URL(this.location.prepareExternalUrl(url), window.location.origin);
    const binding = this.bindings()[0];
    if (binding?.historyRun && !destination.pathname.startsWith(this.checkPath(binding) + '/')) {
      discardSystemCheckHistory(binding.historyRun);
    }
    if (!this.mediaDocument || destination.pathname === window.location.pathname) return true;
    // RouterLinks and redirects must leave the document that owns the policy.
    window.location.assign(destination);
    return false;
  }

  exit(replace = false): Promise<boolean> {
    const run = this.bindings()[0]?.historyRun;
    if (run) discardSystemCheckHistory(run);
    if (this.mediaDocument && replace) {
      window.location.replace(this.location.prepareExternalUrl('/native-start'));
      return Promise.resolve(true);
    }
    return this.router.navigate(['/native-start'], {replaceUrl: replace});
  }

  async save(binding: NativeSystemCheckBinding, body: SaveSystemCheckReportRequest, mediaIdentity?: string): Promise<void> {
    try{await this.request(binding, 'PUT', '/report', mediaIdentity ? {...body, mediaIdentity} : body);}
    catch(error){
      if (mediaIdentity && isSystemCheckMediaSaveConflict(error)) throw error;
      if(this.current(binding)&&error instanceof NativeMonitorHttpError)await this.failure.show(error,binding.owner.signal,
        error.status===403?{label:'Falsches Kennwort',description:'Bitte geben Sie unten das Kennwort ein, das Sie von der Projektleitung erhalten haben!'}:undefined);
      throw error;
    }
    if (binding.historyRun) discardSystemCheckHistory(binding.historyRun);
    if (!this.current(binding)) return;
    const ref = this.dialogs.open(OriginalSystemCheckSavedDialogComponent, {
      panelClass: 'original-system-check-saved-dialog', autoFocus: 'dialog',
      ariaLabelledBy: 'globalConfirmationTitle', ariaDescribedBy: 'globalConfirmationMessage',
      data: {title: 'Bericht gespeichert', message: 'Der Bericht wurde erfolgreich gespeichert. Sie werden nach der Bestätigung weitergeleitet.',
        safeMode: this.settings.effectiveThemeName() === 'Primar'}
    });
    const retire = () => { ref.componentRef?.location.nativeElement.remove(); ref.close(); };
    this.savedReportOwner.set(binding);
    binding.owner.signal.addEventListener('abort', retire, {once: true});
    try {
      await firstValueFrom(race(ref.afterClosed(), fromEvent(binding.owner.signal, 'abort').pipe(map(() => undefined))));
    } finally {
      if (this.savedReportOwner() === binding) this.savedReportOwner.set(null);
      binding.owner.signal.removeEventListener('abort', retire);
      retire();
    }
    if (!this.current(binding)) return;
    await new Promise<void>(resolve => {
      const finish = () => { clearTimeout(timer); binding.owner.signal.removeEventListener('abort', finish); resolve(); };
      const timer = setTimeout(finish, 500);
      binding.owner.signal.addEventListener('abort', finish, {once: true});
    });
    if (this.current(binding)) await this.exit();
  }
  private scheduleVerification(binding: NativeSystemCheckBinding): void {
    if (!binding.authenticated || !this.current(binding)) return;
    this.verifyTimer = setTimeout(async () => {
      this.verifyTimer = undefined;
      try { await this.session.verifyAccess(binding.owner.signal); }
      catch (error) { this.retireExpired(binding, error); /* Transient transport failures retain their existing scope. */ }
      if (this.bindings()[0] === binding) this.scheduleVerification(binding);
    }, 5000);
  }
  private retire() {
    if (this.verifyTimer !== undefined) clearTimeout(this.verifyTimer);
    this.verifyTimer = undefined;
    const bindings = this.bindings(); this.bindings.set([]);
    this.currentLabel.set('');
    this.savedReportOwner.set(null);
    this.releaseTab?.(); this.releaseTab = undefined;
    for (const binding of bindings) binding.owner.abort();
  }
  ngOnDestroy() {
    const binding = this.bindings()[0];
    const target = this.router.currentNavigation()?.finalUrl?.root.children[PRIMARY_OUTLET];
    const path = target?.segments.map(segment => segment.path).join('/');
    if (binding?.authenticated && this.current(binding) &&
        (path === 'native-start' || path === 'native-start/starter' || path === 'native-start/dispatch')) {
      // The signed-in chooser keeps the caption of the check it just left.
      this.claimTab(binding.actor);
    }
    this.view.abort();
    this.retire();
  }
}

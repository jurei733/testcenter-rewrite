import { resolveSystemCheckCustomText, type SystemCheckPresentationTextKey } from "@testcenter-rewrite-app/contracts/system-check-custom-texts";
import { ChangeDetectorRef, Component, ElementRef, effect, inject, signal, untracked } from "@angular/core";
import type { OnDestroy, OnInit } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";

import {
  productionApiRoutes,
  resolveRoutePath,
  type GetSystemCheckAccessResponse,
  type GetSystemCheckResponse,
  type GetSystemCheckReportStatisticsResponse,
  type GetSystemTimeResponse,
  type ListSystemCheckReportsResponse,
  type ListSystemChecksResponse,
  type ListSystemCheckChoicesResponse,
  type DeleteSystemCheckReportsResponse,
  type ImportSystemCheckReportResponse,
  type SaveSystemCheckReportRequest,
  type SaveSystemCheckReportResponse,
  type SystemCheckAccessMode,
  type SystemCheckAuthorizedScope,
  type SystemCheckSpeedTestUploadResponse
} from "@testcenter-rewrite-app/contracts";
import type {
  SystemCheckReport,
  SystemCheckReportEntry,
  SystemCheckReportStatistics,
  SystemCheckSpeedParameters,
  WorkspaceSystemCheck,
  SystemCheckChoice
} from "@testcenter-rewrite-app/domain";

import { downloadBlobFile } from "./download-text-file";
import { ApplicationSettingsService } from "./application-settings.service";
import { RewriteAppApiService } from "./rewrite-app-api.service";
import { RewriteAppOperatorAccessService } from "./rewrite-app-operator-access.service";
import { RewriteAppOpsService } from "./rewrite-app-ops.service";
import { RewriteAppUiStateService } from "./rewrite-app-ui-state.service";
import { RewriteAppViewStateService } from "./rewrite-app-view-state.service";
import { ConfirmationDialogService } from "./confirmation-dialog.service";
import type { SystemCheckSaveReportDialogResult } from "./system-check-save-report-dialog.component";
import type { VeronaPlayerHostComponent } from "./verona-player-host.component";
import { InterfaceModeService } from "./interface-mode.service";
import { OriginalSystemCheckContentComponent } from "./original-system-check-content.component";
import { isSystemCheckMediaSaveConflict, NativeSystemCheckContext, type NativeSystemCheck, type NativeSystemCheckBinding, type NativeSystemCheckDraft } from "./native-system-check/native-system-check-context";
import { runNativeNetwork } from "./native-system-check/native-system-check-network";
import { originalUiVersion } from "./native-participant/original-participant-bookmark";

type SystemCheckStep =
  | "welcome"
  | "network"
  | "unit"
  | "questionnaire"
  | "report";

const nativeStepRoutes: Record<SystemCheckStep, string> = {
  welcome: "w", network: "n", unit: "u", questionnaire: "q", report: "r"
};

type BrowserConnection = {
  downlink?: number;
  effectiveType?: string;
  rtt?: number;
  type?: string;
};

type SystemCheckNetworkRating = "good" | "ok" | "insufficient" | "unstable";

type ThroughputResult = {
  bytesPerSecond: number;
  unstable: boolean;
  repetitions: number;
};

type SystemCheckUnitResponse = {
  dataParts: Record<string, string>;
  responseType: string;
};

const readSystemCheckUnitResponse = (
  value: string
): SystemCheckUnitResponse | null => {
  try {
    const parsed = JSON.parse(value) as {
      kind?: unknown;
      unitState?: {
        dataParts?: unknown;
        unitStateDataType?: unknown;
      };
    };
    if (
      parsed.kind !== "verona_unit_state" ||
      typeof parsed.unitState?.dataParts !== "object" ||
      parsed.unitState.dataParts === null ||
      Array.isArray(parsed.unitState.dataParts)
    ) {
      return null;
    }
    const dataParts = Object.fromEntries(
      Object.entries(parsed.unitState.dataParts).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string"
      )
    );
    return {
      dataParts,
      responseType:
        typeof parsed.unitState.unitStateDataType === "string"
          ? parsed.unitState.unitStateDataType
          : ""
    };
  } catch {
    return null;
  }
};

@Component({
  selector: "app-system-check-view",
  standalone: true,
  imports: [OriginalSystemCheckContentComponent],
  host: {"[class.inline-unit]": "step === 'unit'"},
  styles: [`
    @media (max-width: 720px) {
      :host(.inline-unit), :host(.inline-unit) .system-check-shell {
        display: flex;
        flex-direction: column;
        flex: 1 0 auto;
        min-width: 0;
      }
    }
  `],
  template: `
    <div class="stack system-check-shell original-system-check-shell">
      @if (mediaResponseDiscarded) {
        <section class="status-banner is-error" role="alert" id="systemCheckMediaChanged">
          <span>Die Medienkonfiguration wurde geändert oder entfernt. Die bisherigen Messwerte wurden verworfen.</span>
          @if (mediaReloadRequired) {
            <button type="button" class="secondary" (click)="reloadNativeSystemCheck()">Systemcheck neu laden</button>
          } @else if (systemCheck?.unit && step === "unit") {
            <span>Bitte führen Sie die Prüfung erneut durch.</span>
          }
        </section>
      }

      <app-original-system-check-content [view]="this" />
      @if (errorMessage) {
        <section class="status-banner is-error" role="alert">
          <strong>Systemcheck</strong><span>{{ errorMessage }}</span>
        </section>
      }
    </div>
  `
})
export class SystemCheckViewComponent implements OnInit, OnDestroy {
  readonly interfaceMode = inject(InterfaceModeService);
  readonly native = inject(NativeSystemCheckContext, {optional: true});
  private readonly nativeBinding = this.native?.bindings()[0];
  private readonly nativeLoaded = signal(false);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private environmentReady = false;
  private nativeQuestionnaireVisited = false;
  private mediaResponseController?: AbortController;
  private mediaResponseConfirmed = false;
  mediaResponseDiscarded = false;
  mediaReloadRequired = false;
  mediaResponseError = "";
  get mediaResponsePending(): boolean { return this.mediaResponseController !== undefined; }
  private get requiresMediaResponse(): boolean {
    return Boolean(this.native && this.systemCheck?.mediaPlayerUrl);
  }

  private readonly retireNative = () => {
    this.destroyed = true;
    this.cancelNetworkCheck();
    this.cancelMediaResponse();
    this.pendingReport = undefined;
    this.systemCheck = null; this.answers = {}; this.environmentEntries = []; this.unitResponse = "";
    this.element.nativeElement.replaceChildren();
  };
  get nativeOwner(): AbortSignal | undefined { return this.nativeBinding?.owner.signal; }
  constructor() {
    effect(() => {
      const routeStep = this.native?.requestedStep(), loaded = this.nativeLoaded();
      if (this.native && loaded && routeStep) untracked(() => this.applyNativeStep(routeStep));
    });
  }
  private applyNativeStep(routeStep: string): void {
    const steps: Record<string, SystemCheckStep> = {w: "welcome", n: "network", u: "unit", q: "questionnaire", r: "report"};
    const step = steps[routeStep];
    if (!step || !this.steps.includes(step)) { void this.native?.exit(); return; }
    const needsMeasurement = (this.requiresMediaResponse && !this.mediaResponseConfirmed) ||
      (this.mediaResponseDiscarded && !!this.systemCheck?.unit);
    if (needsMeasurement && (step === "questionnaire" || step === "report")) {
      this.cancelMediaResponse();
      this.setStep("unit", true);
      this.refreshView();
      return;
    }
    if (this.step === step) return;
    if (this.step === "unit") this.cancelMediaResponse();
    if (step === "welcome" || step === "network" || step === "unit") this.mediaResponseConfirmed = false;
    if (step !== "network") this.cancelNetworkCheck();
    this.step = step;
    if (step === "questionnaire") this.nativeQuestionnaireVisited = true;
    if (step === "welcome") {
      // The Original starts a fresh questionnaire on re-entering Welcome.
      this.answers = {};
      this.nativeQuestionnaireVisited = false;
      void this.captureEnvironment();
    }
    this.refreshView();
  }
  private async loadNativeSystemCheck(binding: NativeSystemCheckBinding): Promise<void> {
    binding.owner.signal.addEventListener("abort", this.retireNative, {once: true});
    if (binding.owner.signal.aborted) { this.retireNative(); return; }
    await this.run(async () => {
      const check = await this.native!.load(binding);
      if (!this.native!.current(binding)) return;
      this.systemCheck = check;
      this.reportTitle = `${check.displayLabel} Report`;
      this.answers = Object.fromEntries(check.questions.filter(question => question.type !== "header").map(question => [question.id, ""]));
      this.step = "welcome";
      binding.captureDraft = () => this.captureNativeDraft();
      const draft = binding.draft;
      binding.draft = undefined;
      if (draft) {
        this.networkEntries = draft.networkEntries;
        this.networkRating = draft.networkRating;
        this.networkStatusMessage = draft.networkStatusMessage;
        this.networkDownloadBytesPerSecond = draft.networkDownloadBytesPerSecond;
        this.networkUploadBytesPerSecond = draft.networkUploadBytesPerSecond;
        this.networkDownloadPoints = draft.networkDownloadPoints;
        this.networkUploadPoints = draft.networkUploadPoints;
        const mediaIdentity = check.mediaIdentity ?? null;
        const matchingMediaIdentity = draft.mediaIdentity === mediaIdentity;
        this.unitResponse = matchingMediaIdentity ? draft.unitResponse : "";
        this.mediaResponseConfirmed = matchingMediaIdentity && mediaIdentity !== null && draft.mediaResponseConfirmed === true;
        this.mediaResponseDiscarded = draft.mediaResponseDiscarded === true ||
          (!matchingMediaIdentity && Boolean(draft.mediaIdentity || draft.mediaResponseConfirmed || draft.unitResponse));
        if (this.native!.requestedStep() !== "w") {
          this.answers = draft.answers;
          this.nativeQuestionnaireVisited = draft.questionnaireVisited;
          this.environmentEntries = draft.environmentEntries;
          this.environmentReady = draft.environmentReady === true;
        }
      }
      this.nativeLoaded.set(true);
      if (!this.environmentReady) await this.captureEnvironment();
    });
  }
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly changeDetectorRef = inject(ChangeDetectorRef);
  private readonly api = inject(RewriteAppApiService);
  private readonly applicationSettings = inject(ApplicationSettingsService);
  private readonly operatorAccess = inject(RewriteAppOperatorAccessService);
  private readonly opsService = inject(RewriteAppOpsService);
  private readonly uiState = inject(RewriteAppUiStateService);
  private readonly viewState = inject(RewriteAppViewStateService);
  private readonly confirmation = inject(ConfirmationDialogService);

  tenantKey = this.uiState.workspace.tenantKey;
  workspaceKey = this.uiState.workspace.workspaceKey;
  systemChecks: WorkspaceSystemCheck[] = [];
  systemCheckChoices: SystemCheckChoice[] = [];
  systemCheckChoicesLoaded = false;
  systemCheck: NativeSystemCheck | null = null;
  step: SystemCheckStep = "welcome";
  answers: Record<string, string | boolean> = {};
  environmentEntries: SystemCheckReportEntry[] = [];
  networkEntries: SystemCheckReportEntry[] = [];
  networkRating = "not measured";
  networkStatusMessage = "Measurement has not started.";
  networkBusy = false;
  networkDownloadBytesPerSecond = -1;
  networkUploadBytesPerSecond = -1;
  networkDownloadPoints: [number, number][][] = [];
  networkUploadPoints: [number, number][][] = [];
  private networkController: AbortController | null = null;
  private environmentCaptureGeneration = 0;
  private destroyed = false;
  unitResponse = "";
  reportTitle = "System Check Report";
  private pendingReport?: { check: NativeSystemCheck; payload: SaveSystemCheckReportRequest; exitRequested?: boolean };
  get reportSaveDialogOpen(): boolean { return !!this.pendingReport; }
  systemCheckUsername = "";
  systemCheckPassword = "";
  systemCheckAccessMode: SystemCheckAccessMode = "anonymous_key";
  authorizedSystemCheckScopes: SystemCheckAuthorizedScope[] = [];
  operatorReports: SystemCheckReport[] = [];
  operatorStatistics: SystemCheckReportStatistics[] = [];
  selectedOperatorCheckIds: string[] = [];
  selectedOperatorReport: SystemCheckReport | null = null;
  operatorStatusMessage = "";
  operatorImportFailures: string[] = [];
  busy = false;
  systemCheckAuthenticationBusy = false;
  errorMessage = "";

  async ngOnInit(): Promise<void> {
    if (this.native && this.nativeBinding) { await this.loadNativeSystemCheck(this.nativeBinding); return; }
    this.viewState.setActiveView("system-check");
    this.tenantKey =
      this.route.snapshot.queryParamMap.get("tenantKey")?.trim() || this.tenantKey;
    this.workspaceKey =
      this.route.snapshot.queryParamMap.get("workspaceKey")?.trim() ||
      this.workspaceKey;
    const checkId = this.route.snapshot.queryParamMap.get("checkId")?.trim();
    await this.loadSystemCheckAccess();
    if (this.interfaceMode.mode() === "original" && this.canUseSystemChecks) {
      await this.loadSystemCheckChoices();
      if (checkId && this.canLoad) await this.selectSystemCheck(checkId);
    } else if (this.canLoad) {
      await this.loadSystemChecks(checkId || undefined);
    }
  }

  ngOnDestroy(): void {
    this.nativeBinding?.owner.signal.removeEventListener("abort", this.retireNative);
    this.destroyed = true;
    this.cancelMediaResponse();
    this.cancelNetworkCheck();
  }

  get canLoad(): boolean {
    return Boolean(
      this.canUseSystemChecks &&
      this.tenantKey.trim() &&
      this.workspaceKey.trim()
    );
  }

  get systemCheckLoginRequired(): boolean {
    return this.systemCheckAccessMode === "login_required";
  }

  get canUseSystemChecks(): boolean {
    return this.native ? !!this.nativeBinding && this.native.current(this.nativeBinding) : !this.systemCheckLoginRequired || this.isSystemCheckSession;
  }

  get steps(): SystemCheckStep[] {
    if (!this.systemCheck) {
      return ["welcome"];
    }
    return [
      "welcome",
      ...(this.systemCheck.skipNetwork ? [] : ["network" as const]),
      ...(this.systemCheck.unit ? ["unit" as const] : []),
      ...(this.systemCheck.questions.length > 0 ? ["questionnaire" as const] : []),
      ...(this.systemCheck.canSave ? ["report" as const] : [])
    ];
  }

  get stepIndex(): number {
    return Math.max(0, this.steps.indexOf(this.step));
  }

  get stepNumber(): number {
    return this.stepIndex + 1;
  }

  get stepLabel(): string {
    return this.stepName(this.step);
  }

  get interactiveQuestionCount(): number {
    return this.systemCheck?.questions.filter(question => question.type !== "header")
      .length ?? 0;
  }

  get canContinue(): boolean {
    if (this.step === "network") {
      return this.networkEntries.length > 0 && !this.networkBusy;
    }
    return !this.busy;
  }

  get nextButtonDisabled(): boolean {
    if (this.busy || this.mediaResponsePending || (this.native && !this.environmentReady)) return true;
    if (this.stepIndex >= this.steps.length - 1) return true;
    return this.step === "network" &&
      (this.networkEntries.length === 0 || this.networkBusy);
  }

  get requiredQuestionsAnswered(): boolean {
    return this.unansweredRequiredQuestions.length === 0;
  }

  get unansweredRequiredQuestions() {
    if (this.native && !this.nativeQuestionnaireVisited) return [];
    return (this.systemCheck?.questions ?? []).filter(question => {
      if (!question.required || question.type === "header") return false;
      const value = this.answers[question.id];
      return value === undefined || value === null || value === "" || value === false;
    });
  }

  get reportEntryCount(): number {
    return (
      this.environmentEntries.length +
      this.networkEntries.length +
      this.questionnaireEntries.length
    );
  }

  get questionnaireEntries(): SystemCheckReportEntry[] {
    if (this.native && !this.nativeQuestionnaireVisited) return [];
    return (this.systemCheck?.questions ?? []).flatMap(question => {
      if (question.type === "header") {
        return [];
      }
      const value = this.answers[question.id];
      return [{
        id: question.id,
        type: question.type,
        label: question.prompt,
        value:
          typeof value === "boolean" ? value : String(value ?? ""),
        warning:
          question.required &&
          (value === undefined || value === null || value === "" || value === false)
      }];
    });
  }

  get hasAdminSession(): boolean {
    return !this.native && Boolean(this.uiState.ops.adminSessionToken.trim());
  }

  get isSystemCheckSession(): boolean {
    return this.native ? this.native.directReports : this.operatorAccess.isSystemCheckOnly;
  }

  get signedInUsername(): string {
    return this.native ? this.native.session.access()?.loginName ?? "" : this.uiState.ops.adminUsername.trim();
  }

  get canSignInSystemCheck(): boolean {
    return (
      this.systemCheckUsername.trim() !== "" && this.systemCheckPassword !== ""
    );
  }

  get canSaveReport(): boolean {
    return !this.mediaReloadRequired && this.requiredQuestionsAnswered &&
      (!this.requiresMediaResponse || this.mediaResponseConfirmed);
  }

  async signInSystemCheck(): Promise<void> {
    if (!this.canSignInSystemCheck) return;
    this.systemCheckAuthenticationBusy = true;
    let signedIn = false;
    try {
      await this.run(async () => {
        if (this.hasAdminSession) {
          await this.opsService.signOutAdmin();
        }
        this.uiState.ops.adminUsername = this.systemCheckUsername.trim();
        this.uiState.ops.adminPassword = this.systemCheckPassword;
        await this.opsService.signInAdmin();
        this.systemCheckPassword = "";
        if (!this.isSystemCheckSession) {
          await this.opsService.signOutAdmin();
          throw new Error(
            "This account does not have dedicated system-check access."
          );
        }
        signedIn = true;
      });
      if (!signedIn) return;
      await this.loadSystemCheckAccess();
      const firstScope = this.authorizedSystemCheckScopes[0];
      if (!firstScope) {
        this.errorMessage = "This system-check account has no available workspace scope.";
        return;
      }
      this.tenantKey = firstScope.tenantKey;
      this.workspaceKey = firstScope.workspaceKey;
      if (this.interfaceMode.mode() === "original") await this.loadSystemCheckChoices();
      else await this.loadSystemChecks();
    } finally {
      this.systemCheckAuthenticationBusy = false;
      this.refreshView();
    }
  }

  async signOutSystemCheck(): Promise<void> {
    this.cancelNetworkCheck();
    await this.run(async () => {
      await this.opsService.signOutAdmin();
      this.systemCheckPassword = "";
      this.systemCheck = null;
      this.systemChecks = [];
      this.systemCheckChoices = [];
      this.systemCheckChoicesLoaded = false;
      this.authorizedSystemCheckScopes = [];
    });
    await this.loadSystemCheckAccess();
    if (this.interfaceMode.mode() === "original" && this.canUseSystemChecks) await this.loadSystemCheckChoices();
  }

  async loadSystemCheckChoices(): Promise<void> {
    if (!this.canUseSystemChecks || this.busy) return;
    try {
      await this.run(async () => {
        const { payload } = await this.api.send<ListSystemCheckChoicesResponse>(
          "GET", productionApiRoutes.system.listSystemCheckChoices, undefined,
          this.isSystemCheckSession ? this.adminHeaders : {}
        );
        this.systemCheckChoices = payload.items;
      });
    } finally {
      this.systemCheckChoicesLoaded = true;
      this.refreshView();
    }
  }

  async selectOriginalSystemCheck(choice: SystemCheckChoice): Promise<void> {
    if (this.busy || this.systemCheck || !this.systemCheckChoices.includes(choice)) return;
    this.tenantKey = choice.tenantKey;
    this.workspaceKey = choice.workspaceKey;
    this.uiState.workspace.tenantKey = this.tenantKey;
    this.uiState.workspace.workspaceKey = this.workspaceKey;
    this.viewState.persistShellState();
    await this.selectSystemCheck(choice.checkId);
    if (this.systemCheck) await this.router.navigate([], {
      relativeTo: this.route, queryParamsHandling: "merge",
      queryParams: { tenantKey: choice.tenantKey, workspaceKey: choice.workspaceKey, checkId: choice.checkId }
    });
  }

  async loadSystemCheckAccess(): Promise<void> {
    await this.run(async () => {
      const headers = this.isSystemCheckSession ? this.adminHeaders : undefined;
      const { payload } = await this.api.send<GetSystemCheckAccessResponse>(
        "GET",
        productionApiRoutes.system.getSystemCheckAccess,
        undefined,
        headers ?? {}
      );
      this.systemCheckAccessMode = payload.accessMode;
      this.authorizedSystemCheckScopes = payload.authorizedScopes;
    });
  }

  stepName(step: SystemCheckStep): string {
    return {
      welcome: "Start",
      network: "Network",
      unit: "Player",
      questionnaire: "Questions",
      report: "Report"
    }[step];
  }

  async loadSystemChecks(preferredCheckId?: string): Promise<void> {
    if (!this.canLoad) return;
    let selectedCheckId = "";
    await this.run(async () => {
      this.uiState.workspace.tenantKey = this.tenantKey.trim();
      this.uiState.workspace.workspaceKey = this.workspaceKey.trim();
      this.viewState.persistShellState();
      const { payload } = await this.api.send<ListSystemChecksResponse>(
        "GET",
        this.workspaceRoute(productionApiRoutes.workspace.listSystemChecks)
      );
      this.systemChecks = payload.items;
      const selected = preferredCheckId
        ? payload.items.find(
            item => item.checkId.toUpperCase() === preferredCheckId.toUpperCase()
          )
        : payload.items.length === 1
          ? payload.items[0]
          : undefined;
      selectedCheckId = selected?.checkId ?? "";
    });
    if (selectedCheckId) {
      await this.selectSystemCheck(selectedCheckId);
    }
  }

  async selectSystemCheck(checkId: string): Promise<void> {
    await this.run(async () => {
      this.cancelNetworkCheck();
      const { payload } = await this.api.send<GetSystemCheckResponse>(
        "GET",
        this.workspaceRoute(productionApiRoutes.workspace.getSystemCheck, {
          checkId
        })
      );
      this.systemCheck = payload.systemCheck;
      this.reportTitle = `${payload.systemCheck.displayLabel} Report`;
      this.answers = {};
      this.networkEntries = [];
      this.resetNetworkMeasurements();
      this.networkRating = payload.systemCheck.skipNetwork ? "skipped" : "not measured";
      this.networkStatusMessage = payload.systemCheck.skipNetwork
        ? "Network measurement is skipped by configuration."
        : "Measurement has not started.";
      this.unitResponse = "";
      this.pendingReport = undefined;
      this.operatorReports = [];
      this.step = "welcome";
      await this.captureEnvironment();
    });
  }

  chooseAnother(): void {
    if (this.native) { void this.native.exit(); return; }
    this.cancelNetworkCheck();
    this.systemCheck = null;
    this.step = "welcome";
    this.errorMessage = "";
    if (this.interfaceMode.mode() === "original") void this.router.navigate([], {
      relativeTo: this.route, queryParamsHandling: "merge", queryParams: { checkId: null }
    });
  }

  setStep(step: SystemCheckStep, replace = false): void {
    if (!this.steps.includes(step)) return;
    if (this.native && this.nativeBinding) {
      if (this.step === "unit" && (step === "welcome" || step === "network")) {
        this.cancelMediaResponse();
        this.mediaResponseConfirmed = false;
      }
      void this.native.navigate(this.nativeBinding, nativeStepRoutes[step], this.requiresMediaResponse, replace);
      return;
    }
    if (step !== "network") this.cancelNetworkCheck();
    this.step = step;
  }

  private captureNativeDraft(): NativeSystemCheckDraft {
    return {
      answers: this.answers,
      questionnaireVisited: this.nativeQuestionnaireVisited,
      environmentEntries: this.environmentEntries,
      environmentReady: this.environmentReady,
      networkEntries: this.networkEntries,
      networkRating: this.networkRating,
      networkStatusMessage: this.networkStatusMessage,
      networkDownloadBytesPerSecond: this.networkDownloadBytesPerSecond,
      networkUploadBytesPerSecond: this.networkUploadBytesPerSecond,
      networkDownloadPoints: this.networkDownloadPoints,
      networkUploadPoints: this.networkUploadPoints,
      unitResponse: this.unitResponse,
      mediaResponseConfirmed: this.mediaResponseConfirmed,
      mediaIdentity: this.systemCheck?.mediaIdentity ?? null,
      mediaResponseDiscarded: this.mediaResponseDiscarded
    };
  }

  previousStep(): void {
    const previous = this.steps[this.stepIndex - 1];
    if (previous) this.setStep(previous);
  }

  nextStep(player?: VeronaPlayerHostComponent): void {
    if (!this.canContinue || (this.native && this.nextButtonDisabled)) return;
    const next = this.steps[this.stepIndex + 1];
    if (!next) return;
    if (this.step === "unit" && (this.requiresMediaResponse || player?.canCaptureInlineCheck)) {
      void this.advanceAfterMediaResponse(next, player);
      return;
    }
    if (this.step === "unit") this.mediaResponseDiscarded = false;
    this.setStep(next);
  }

  private async advanceAfterMediaResponse(step: SystemCheckStep, player?: VeronaPlayerHostComponent): Promise<void> {
    const native = this.native, binding = this.nativeBinding;
    if (!native || !binding || !native.current(binding)) return;
    const controller = new AbortController();
    this.mediaResponseController = controller;
    this.mediaResponseError = "";
    try {
      const response = await player?.captureSystemCheckState(controller.signal);
      if (controller.signal.aborted || !native.current(binding)) return;
      if (response) {
        this.unitResponse = response;
        this.mediaResponseConfirmed = true;
        this.mediaResponseDiscarded = false;
        if (await native.navigate(binding, nativeStepRoutes[step], this.requiresMediaResponse).catch(() => false)) return;
        if (controller.signal.aborted || !native.current(binding)) return;
      }
      this.mediaResponseConfirmed = false;
      this.mediaResponseError = "Der Player hat die Übergabe der Messwerte nicht bestätigt. Bitte wählen Sie erneut „Weiter“.";
    } finally {
      if (this.mediaResponseController === controller) {
        this.mediaResponseController = undefined;
        this.refreshView();
      }
    }
  }

  private cancelMediaResponse(): void {
    this.mediaResponseController?.abort();
    this.mediaResponseController = undefined;
    this.mediaResponseError = "";
  }

  async captureEnvironment(): Promise<void> {
    const check = this.systemCheck;
    const generation = ++this.environmentCaptureGeneration;
    this.environmentReady = false;
    const userAgent = navigator.userAgent;
    const { default: UAParser } = await import("ua-parser-js");
    if (this.destroyed || this.systemCheck !== check || this.environmentCaptureGeneration !== generation) return;
    const userAgentInfo = new UAParser(userAgent).getResult();
    const browserTimeZone =
      Intl.DateTimeFormat().resolvedOptions().timeZone || "unknown";
    const clientTime = Date.now();
    const screenWidth = screen.width;
    const screenHeight = screen.height;
    const entries: SystemCheckReportEntry[] = [];
    const appendUserAgentEntry = (
      id: string,
      label: string,
      value: string | undefined
    ): void => {
      if (value) {
        entries.push(this.entry(id, "environment", label, value));
      }
    };
    appendUserAgentEntry(
      "CPU-Architektur",
      "CPU-Architektur",
      userAgentInfo.cpu.architecture
    );
    appendUserAgentEntry(
      "Gerätemodell",
      "Gerätemodell",
      userAgentInfo.device.model
    );
    appendUserAgentEntry(
      "Gerätetyp",
      "Gerätetyp",
      userAgentInfo.device.type
    );
    appendUserAgentEntry(
      "Gerätehersteller",
      "Gerätehersteller",
      userAgentInfo.device.vendor
    );
    appendUserAgentEntry("Browser", "Browser", userAgentInfo.browser.name);
    appendUserAgentEntry(
      "Browserversion",
      "Browserversion",
      userAgentInfo.browser.major
    );
    appendUserAgentEntry(
      "Betriebssystem",
      "Betriebssystem",
      userAgentInfo.os.name
    );
    appendUserAgentEntry(
      "Betriebssystemversion",
      "Betriebssystemversion",
      userAgentInfo.os.version
    );
    entries.push(
      this.entry(
        "screen-resolution",
        "environment",
        "Bildschirmauflösung",
        `${screenWidth} x ${screenHeight}`,
        screenWidth < 800 || screenHeight < 600
      ),
      this.entry(
        "cookieEnabled",
        "environment",
        "Browser-Cookies aktiviert",
        navigator.cookieEnabled
      ),
      this.entry(
        "language",
        "environment",
        "Browsersprache",
        navigator.language
      ),
      this.entry(
        "hardwareConcurrency",
        "environment",
        "CPU-Kerne",
        navigator.hardwareConcurrency
      ),
      this.entry(
        "screen-size",
        "environment",
        "Fenstergröße",
        `${window.innerWidth} x ${window.innerHeight}`
      )
    );
    const pluginNames = Array.from(
      navigator.plugins ?? [],
      plugin => plugin.name
    ).filter(Boolean);
    if (pluginNames.length > 0) {
      entries.push(
        this.entry(
          "browser-plugins",
          "environment",
          "Browser-Plugins",
          pluginNames.join(", ")
        )
      );
    }
    try {
      const payload = this.native && this.nativeBinding
        ? await this.native.serverTime(this.nativeBinding)
        : (await this.api.send<GetSystemTimeResponse>("GET", productionApiRoutes.system.getTime)).payload;
      this.environmentReady = true;
      const timeDifferenceSeconds = Math.round(
        (clientTime - payload.timestamp) / 1000
      );
      entries.push(
        this.entry(
          "time-difference",
          "environment",
          "Zeitabweichung",
          timeDifferenceSeconds.toString(10),
          timeDifferenceSeconds >= 60
        ),
        this.entry(
          "time-zone",
          "environment",
          "Zeitzone",
          browserTimeZone,
          browserTimeZone !== payload.timezone
        )
      );
    } catch {
      entries.push(
        this.entry(
          "time-difference",
          "environment",
          "Zeitabweichung",
          "nicht verfügbar",
          true
        ),
        this.entry(
          "time-zone",
          "environment",
          "Zeitzone",
          browserTimeZone,
          true
        )
      );
    }
    if (this.destroyed || this.systemCheck !== check || this.environmentCaptureGeneration !== generation) return;
    this.environmentEntries = entries.sort((left, right) =>
      left.label > right.label ? 1 : -1
    );
    this.refreshView();
  }

  networkSizes(direction: "download" | "upload"): readonly (number | string)[] {
    if (this.native && this.nativeBinding && this.native.current(this.nativeBinding)) {
      const config = this.native.network(this.nativeBinding);
      const sizes = direction === "download" ? config.downloadSpeed.sequenceSizes : config.uploadSpeed.sequenceSizes;
      return Array.isArray(sizes) ? sizes : [];
    }
    return (direction === "download" ? this.systemCheck?.downloadSpeed : this.systemCheck?.uploadSpeed)?.sequenceSizes ?? [];
  }

  private async runNativeNetworkCheck(): Promise<void> {
    const check = this.systemCheck, binding = this.nativeBinding;
    if (!check || !binding || !this.native || check.skipNetwork || this.networkBusy || this.destroyed) return;
    const controller = new AbortController(); this.networkController = controller;
    const signal = AbortSignal.any([controller.signal, binding.owner.signal]);
    const current = () => !signal.aborted && this.networkController === controller && this.systemCheck === check && !this.destroyed;
    this.resetNetworkMeasurements(); this.networkEntries = []; this.networkBusy = true;
    this.networkRating = "not measured"; this.networkStatusMessage = "Netzwerk-Analyse wird gestartet"; this.errorMessage = "";
    let configurationFailed = false;
    this.refreshView();
    try {
      const navigatorWithConnection = navigator as Navigator & {connection?: BrowserConnection; mozConnection?: BrowserConnection; webkitConnection?: BrowserConnection};
      const connection = navigatorWithConnection.connection || navigatorWithConnection.mozConnection || navigatorWithConnection.webkitConnection;
      const result = await runNativeNetwork(this.native.network(binding), signal, progress => {
        if (!current()) return;
        if (progress.message) this.networkStatusMessage = progress.message;
        if (progress.direction === "download") {
          this.networkDownloadBytesPerSecond = progress.average!;
          this.networkDownloadPoints = [...this.networkDownloadPoints, progress.points!];
        } else if (progress.direction === "upload") {
          this.networkUploadBytesPerSecond = progress.average!;
          this.networkUploadPoints = [...this.networkUploadPoints, progress.points!];
        }
        this.refreshView();
      }, connection, undefined, originalUiVersion());
      if (!current()) return;
      this.networkEntries = result.entries; this.networkRating = result.rating;
      this.networkStatusMessage = "Die folgenden Netzwerkeigenschaften wurden festgestellt:";
    } catch (error) {
      if (!current()) return;
      configurationFailed = true;
      await this.native.networkError(binding, error instanceof Error ? error : new Error(String(error)));
    } finally {
      if (current() && !configurationFailed) {this.networkController = null; this.networkBusy = false;}
      this.refreshView();
    }
  }

  async runNetworkCheck(): Promise<void> {
    if (this.native) {await this.runNativeNetworkCheck(); return;}
    const check = this.systemCheck;
    if (!check || check.skipNetwork || this.networkBusy || this.destroyed) return;
    const controller = new AbortController();
    this.networkController = controller;
    const signal = this.nativeBinding
      ? AbortSignal.any([controller.signal, this.nativeBinding.owner.signal]) : controller.signal;
    this.resetNetworkMeasurements();
    this.networkEntries = [];
    this.networkRating = "not measured";
    this.networkBusy = true;
    this.errorMessage = "";
    this.networkStatusMessage = this.interfaceMode.mode() === "original"
      ? "Netzwerk-Analyse wird gestartet" : "Measuring application latency…";
    this.refreshView();
    try {
      const measurements: number[] = [];
      for (let index = 0; index < (this.native ? 0 : 3); index += 1) {
        const startedAt = performance.now();
        const timeout = window.setTimeout(() => controller.abort(), 10_000);
        try {
          const response = await fetch(`/healthz?systemCheck=${Date.now()}-${index}`, {
            method: "HEAD", cache: "no-store", signal
          });
          signal.throwIfAborted();
          if (!response.ok) throw new Error(`Health request returned HTTP ${response.status}.`);
          measurements.push(performance.now() - startedAt);
        } finally {
          window.clearTimeout(timeout);
        }
      }
      const average = measurements.reduce((sum, value) => sum + value, 0) /
        (measurements.length || 1);
      const download = await this.measureThroughput("download", check.downloadSpeed, signal);
      const upload = await this.measureThroughput("upload", check.uploadSpeed, signal);
      signal.throwIfAborted();
      if (this.networkController !== controller || this.systemCheck !== check || this.destroyed) return;
      const downloadRating = this.rateThroughput(
        download,
        check.downloadSpeed.min,
        check.downloadSpeed.good
      );
      const uploadRating = this.rateThroughput(
        upload,
        check.uploadSpeed.min,
        check.uploadSpeed.good
      );
      this.networkRating = this.overallNetworkRating(
        downloadRating,
        uploadRating
      );
      const navigatorWithConnection = navigator as Navigator & {
        connection?: BrowserConnection;
        mozConnection?: BrowserConnection;
        webkitConnection?: BrowserConnection;
      };
      const connection =
        navigatorWithConnection.connection ||
        navigatorWithConnection.mozConnection ||
        navigatorWithConnection.webkitConnection;
      const networkEntries = [
        this.entry("nw-download", "network", "Downloadgeschwindigkeit", this.humanReadableBitsPerSecond(download.bytesPerSecond)),
        this.entry("nw-download-needed", "network", "Downloadgeschwindigkeit benötigt", this.humanReadableBitsPerSecond(check.downloadSpeed.min)),
        this.entry("nw-download-evaluation", "network", "Downloadbewertung", downloadRating, downloadRating === "insufficient"),
        this.entry("nw-upload", "network", "Uploadgeschwindigkeit", this.humanReadableBitsPerSecond(upload.bytesPerSecond)),
        this.entry("nw-upload-needed", "network", "Uploadgeschwindigkeit benötigt", this.humanReadableBitsPerSecond(check.uploadSpeed.min)),
        this.entry("nw-upload-evaluation", "network", "Uploadbewertung", uploadRating, uploadRating === "insufficient"),
        this.entry("latency", "network", "Anwendungs-Latenz in ms", average.toFixed(1), average >= 400),
        this.entry("nw-overall", "network", "Gesamtbewertung", this.networkRating, this.networkRating === "insufficient")
      ];
      if (connection) {
        if (connection.rtt) {
          networkEntries.push(
            this.entry(
              "bnni-roundtrip",
              "network",
              "RoundTrip in ms",
              connection.rtt.toString()
            )
          );
        }
        if (connection.effectiveType) {
          networkEntries.push(
            this.entry(
              "bnni-effective-network-type",
              "network",
              "Netzwerktyp nach Leistung",
              connection.effectiveType
            )
          );
        }
        if (connection.type) {
          networkEntries.push(
            this.entry(
              "bnni-network-type",
              "network",
              "Netzwerktyp",
              connection.type
            )
          );
        }
        if (connection.downlink) {
          networkEntries.push(
            this.entry(
              "bnni-downlink",
              "network",
              "Downlink MB/s",
              connection.downlink.toString()
            )
          );
        }
      } else {
        networkEntries.push(
          this.entry(
            "bnni-fail",
            "network",
            "Netzwerkprofil des Browsers",
            "nicht verfügbar",
            true
          )
        );
      }
      this.networkEntries = this.native ? networkEntries.filter(entry => entry.id !== "latency") : networkEntries;
      this.networkStatusMessage = this.interfaceMode.mode() === "original"
        ? "Die folgenden Netzwerkeigenschaften wurden festgestellt:"
        : `Measurement complete after ${download.repetitions} download and ${upload.repetitions} upload sequence(s).`;
    } catch (error) {
      if (this.networkController !== controller || this.systemCheck !== check || this.destroyed) return;
      this.networkRating = "unstable";
      this.networkEntries = [
        this.entry("nw-overall", "network", "Gesamtbewertung", "unstable")
      ];
      this.networkStatusMessage = this.interfaceMode.mode() === "original"
        ? "Die folgenden Netzwerkeigenschaften wurden festgestellt:" : "Network measurement failed.";
      this.errorMessage = error instanceof Error ? error.message : String(error);
    } finally {
      if (this.networkController === controller) {
        this.networkController = null;
        this.networkBusy = false;
        this.refreshView();
      }
    }
  }

  customText(key: SystemCheckPresentationTextKey, fallback: string): string {
    const binding = this.nativeBinding;
    const access = binding?.authenticated && this.native?.current(binding)
      ? this.native.session.access()
      : null;
    const sessionCustomTexts = access && access.token === binding?.token ? access.customTexts : undefined;
    return resolveSystemCheckCustomText(
      this.applicationSettings.settings().customTexts,
      this.systemCheck?.customTexts,
      key,
      fallback,
      sessionCustomTexts
    );
  }

  onUnitResponse(response: string): void {
    if (this.destroyed || (this.nativeBinding && !this.native?.current(this.nativeBinding))) return;
    // A queued Verona notification may still arrive while navigation removes the frame.
    if (this.mediaResponseConfirmed) return;
    this.unitResponse = response;
  }

  hasReportResponses(responses: unknown): boolean {
    if (Array.isArray(responses)) {
      return responses.length > 0;
    }
    return responses !== null && responses !== undefined && responses !== "";
  }

  formatReportResponses(responses: unknown): string {
    return JSON.stringify(responses);
  }

  startReportSave(): void {
    if (!this.systemCheck || this.step !== "report" || !this.canSaveReport || this.busy || this.pendingReport) {
      return;
    }
    if (this.isSystemCheckSession) {
      void this.saveReport();
      return;
    }
    // Freeze the displayed answers before Back can change or reset the questionnaire.
    this.pendingReport = { check: this.systemCheck, payload: this.reportPayload() };
  }

  async cancelSystemCheckReport(): Promise<void> {
    if (this.busy) {
      return;
    }
    // A click can reach the report while the save dialog is still fading out.
    // Wait for its decision before dropping the route and the captured answers.
    if (this.native && this.pendingReport) {
      this.pendingReport.exitRequested = true;
      return;
    }
    this.pendingReport = undefined;
    if (this.native) await this.native.exit();
    else await this.router.navigate(["/home"]);
  }

  private takeReportDecision() {
    const pending = this.pendingReport;
    this.pendingReport = undefined;
    if (!pending || pending.check !== this.systemCheck || this.isSystemCheckSession || this.destroyed) return;
    if (this.native && (!this.nativeBinding || !this.native.current(this.nativeBinding))) return;
    if (!pending.exitRequested) globalThis.queueMicrotask(() => {
      globalThis.document
        ?.querySelector<HTMLButtonElement>("#saveSystemCheckReportButton")
        ?.focus();
    });
    return pending;
  }

  closeReportSaveDialog(): void {
    if (this.takeReportDecision()?.exitRequested) void this.cancelSystemCheckReport();
  }

  submitAnonymousReport(result: SystemCheckSaveReportDialogResult): void {
    const pending = this.takeReportDecision();
    if (!pending) return;
    void this.saveReport({ ...pending.payload, title: result.title, keyPhrase: result.key }, pending.exitRequested);
  }

  reloadNativeSystemCheck(): void {
    window.location.reload();
  }

  private async saveReport(confirmed?: SaveSystemCheckReportRequest, exitAfterSave = false): Promise<void> {
    const check = this.systemCheck;
    if (!check || this.mediaReloadRequired || (this.requiresMediaResponse && !this.mediaResponseConfirmed)) return;
    if (!confirmed && this.step !== "report") return;
    if (this.native && this.nativeBinding) {
      const binding = this.nativeBinding;
      if (!this.native.current(binding)) return;
      await this.run(async () => {
        const payload = confirmed ?? this.reportPayload();
        if (this.native!.directReports) delete payload.title;
        try {
          await this.native!.save(binding, payload, check.mediaIdentity, exitAfterSave);
        } catch (error) {
          if (!check.mediaIdentity || !isSystemCheckMediaSaveConflict(error)) throw error;
          if (!this.native!.current(binding)) return;
          this.unitResponse = "";
          this.mediaResponseConfirmed = false;
          this.mediaResponseDiscarded = true;
          this.mediaReloadRequired = true;
        }
      });
      return;
    }
    await this.run(async () => {
      await this.api.send<SaveSystemCheckReportResponse>(
        "POST",
        this.workspaceRoute(productionApiRoutes.workspace.saveSystemCheckReport, {
          checkId: check.checkId
        }),
        confirmed ?? this.reportPayload(),
        this.isSystemCheckSession ? this.adminHeaders : undefined
      );
      await this.confirmation.confirm({
        title: "Bericht gespeichert",
        message:
          "Der Bericht wurde erfolgreich gespeichert. Sie werden nach der Bestätigung weitergeleitet.",
        confirmLabel: "Verstanden",
        showCancel: false,
        presentation: "original-system-check-saved",
        tone: "primary"
      });
      await new Promise(resolve => globalThis.setTimeout(resolve, 500));
      await this.router.navigate(["/home"]);
    });
  }

  async loadOperatorReports(): Promise<void> {
    const check = this.systemCheck;
    if (!check || !this.hasAdminSession) return;
    await this.run(async () => {
      await this.refreshOperatorReports(check);
    });
  }

  async importOperatorReport(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    const check = this.systemCheck;
    if (files.length === 0 || !check || !this.hasAdminSession) {
      input.value = "";
      return;
    }
    if (files.length > 200) {
      this.errorMessage = "Select at most 200 report files per migration batch.";
      input.value = "";
      this.refreshView();
      return;
    }
    await this.run(async () => {
      let importedCount = 0;
      let alreadyImportedCount = 0;
      let selectedReport: SystemCheckReport | null = null;
      const failures: string[] = [];
      for (const file of files) {
        if (!/\.json$/i.test(file.name)) {
          failures.push(`${file.name}: not a JSON report file.`);
          continue;
        }
        try {
          const report = JSON.parse(await file.text()) as unknown;
          const { payload } = await this.api.send<ImportSystemCheckReportResponse>(
            "POST",
            this.workspaceRoute(
              productionApiRoutes.workspace.importSystemCheckReport
            ),
            {
              fileName: file.name,
              ...(file.lastModified > 0
                ? { modifiedAt: new Date(file.lastModified).toISOString() }
                : {}),
              report
            },
            this.adminHeaders
          );
          if (payload.disposition === "imported") {
            importedCount += 1;
          } else {
            alreadyImportedCount += 1;
          }
          if (payload.report.checkId.toUpperCase() === check.checkId.toUpperCase()) {
            selectedReport = payload.report;
          }
        } catch (error) {
          const message = this.api.isApiError(error)
            ? `${error.error}: ${error.message}`
            : error instanceof SyntaxError
              ? "invalid JSON."
              : error instanceof Error
                ? error.message
                : String(error);
          failures.push(`${file.name}: ${message}`);
        }
      }
      await this.refreshOperatorReports(check);
      if (selectedReport) {
        this.selectedOperatorReport = selectedReport;
      }
      this.operatorImportFailures = failures.slice(0, 20);
      this.operatorStatusMessage = `${importedCount} imported, ${alreadyImportedCount} already present, ${failures.length} failed.`;
    });
    input.value = "";
  }

  isOperatorCheckSelected(checkId: string): boolean {
    return this.selectedOperatorCheckIds.includes(checkId);
  }

  toggleOperatorCheckSelection(checkId: string): void {
    this.selectedOperatorCheckIds = this.isOperatorCheckSelected(checkId)
      ? this.selectedOperatorCheckIds.filter(candidate => candidate !== checkId)
      : [...this.selectedOperatorCheckIds, checkId];
  }

  formatBreakdown(items: Array<{ value: string; count: number }>): string {
    return items.map(item => `${item.value}: ${item.count}`).join(", ");
  }

  async deleteOperatorReports(): Promise<void> {
    if (!this.hasAdminSession || this.selectedOperatorCheckIds.length === 0) return;
    const selectedCheckIds = [...this.selectedOperatorCheckIds];
    const workspaceKey = this.workspaceKey.trim();
    const confirmed = await this.confirmation.confirm({
      title: "Delete system-check reports?",
      message: `Delete all reports for ${selectedCheckIds.join(", ")}? This cannot be undone.`,
      confirmLabel: "Delete reports",
      verification: {
        label: "Exact workspace key",
        expectedValue: workspaceKey
      }
    });
    if (!confirmed || !this.hasAdminSession || selectedCheckIds.length === 0) return;
    await this.run(async () => {
      const { payload } = await this.api.send<DeleteSystemCheckReportsResponse>(
        "DELETE",
        this.workspaceRoute(productionApiRoutes.workspace.deleteSystemCheckReports),
        { checkIds: selectedCheckIds, confirmation: workspaceKey },
        this.adminHeaders
      );
      const deletedCount = payload.deletion.deletedCount;
      this.selectedOperatorCheckIds = [];
      this.operatorReports = this.operatorReports.filter(
        report => !payload.deletion.deletedReportIds.includes(report.systemCheckReportId)
      );
      this.operatorStatistics = this.operatorStatistics.filter(
        item => !payload.deletion.checkIds.includes(item.checkId)
      );
      this.selectedOperatorReport = this.operatorReports[0] ?? null;
      this.operatorStatusMessage = `${deletedCount} report(s) deleted.`;
    });
  }

  async exportOperatorReports(): Promise<void> {
    const check = this.systemCheck;
    if (!check || !this.hasAdminSession) return;
    await this.run(async () => {
      const path = `${this.workspaceRoute(
        productionApiRoutes.workspace.exportSystemCheckReportsCsv
      )}?checkId=${encodeURIComponent(check.checkId)}`;
      const download = await this.api.download(path, this.adminHeaders);
      downloadBlobFile({
        filename: download.filename || `${this.workspaceKey}-system-check-reports.csv`,
        blob: download.blob
      });
    });
  }

  async exportOperatorReportsJson(): Promise<void> {
    const check = this.systemCheck;
    if (!check || !this.hasAdminSession) return;
    await this.run(async () => {
      const path = `${this.workspaceRoute(
        productionApiRoutes.workspace.exportSystemCheckReportsJson
      )}?checkId=${encodeURIComponent(check.checkId)}`;
      const download = await this.api.download(path, this.adminHeaders);
      downloadBlobFile({
        filename:
          download.filename || `${this.workspaceKey}-system-check-reports.json`,
        blob: download.blob
      });
    });
  }

  private async measureThroughput(
    direction: "download" | "upload",
    parameters: SystemCheckSpeedParameters,
    signal: AbortSignal
  ): Promise<ThroughputResult> {
    const sequenceSizes = parameters.sequenceSizes.filter(
      size => Number.isSafeInteger(size) && size >= 16 && size <= 64 * 1024 * 1024
    );
    if (sequenceSizes.length === 0) {
      throw new Error(`No supported ${direction} package sizes are configured.`);
    }

    const maxRepetitions = Math.max(
      1,
      Math.min(this.native ? parameters.maxSequenceRepetitions + 1 : parameters.maxSequenceRepetitions || 1, 15)
    );
    const sequenceAverages: number[] = [];
    let unstable = false;

    for (let repetition = 1; repetition <= maxRepetitions; repetition += 1) {
      signal.throwIfAborted();
      const successfulSpeeds: number[] = [];
      const points: [number, number][] = [];
      let errors = 0;
      for (const size of sequenceSizes) {
        signal.throwIfAborted();
        const packageSize = this.interfaceMode.mode() === "original"
          ? this.humanReadableNetworkBytes(size) : `${size}`;
        const suffix = this.interfaceMode.mode() === "original" && direction === "upload" ? ")" : " bytes";
        this.networkStatusMessage = `${direction === "download" ? "Downloadgeschwindigkeit" : "Uploadgeschwindigkeit"} Testrunde ${repetition} - Testgröße: ${packageSize}${suffix}`;
        this.refreshView();
        try {
          const speed = await this.measureSpeedTestPackage(direction, size, repetition, signal);
          signal.throwIfAborted();
          successfulSpeeds.push(speed);
          points.push([size, 1000 * size / speed]);
        } catch {
          signal.throwIfAborted();
          errors += 1;
        }
      }
      if (errors > parameters.maxErrorsPerSequence || successfulSpeeds.length === 0) {
        unstable = true;
        break;
      }

      const sequenceAverage = successfulSpeeds.reduce((sum, speed) => sum + speed, 0) /
        successfulSpeeds.length;
      const previousAverage = sequenceAverages.length > 0
        ? sequenceAverages.reduce((sum, speed) => sum + speed, 0) /
          sequenceAverages.length
        : null;
      sequenceAverages.push(sequenceAverage);
      const runningAverage = sequenceAverages.reduce((sum, value) => sum + value, 0) / sequenceAverages.length;
      if (direction === "download") {
        this.networkDownloadBytesPerSecond = runningAverage;
        this.networkDownloadPoints = [...this.networkDownloadPoints, points];
      } else {
        this.networkUploadBytesPerSecond = runningAverage;
        this.networkUploadPoints = [...this.networkUploadPoints, points];
      }
      this.refreshView();
      const stable =
        sequenceAverages.length >= 3 &&
        previousAverage != null &&
        Math.abs(previousAverage - sequenceAverage) <=
          parameters.maxDevianceBytesPerSecond;
      if (stable) break;
    }

    const bytesPerSecond = sequenceAverages.length > 0
      ? sequenceAverages.reduce((sum, speed) => sum + speed, 0) /
        sequenceAverages.length
      : 0;
    return {
      bytesPerSecond,
      unstable,
      repetitions: sequenceAverages.length
    };
  }

  private async measureSpeedTestPackage(
    direction: "download" | "upload",
    size: number,
    repetition: number,
    signal: AbortSignal
  ): Promise<number> {
    signal.throwIfAborted();
    const controller = new AbortController();
    const abort = (): void => controller.abort();
    signal.addEventListener("abort", abort, { once: true });
    const timeout = window.setTimeout(
      () => controller.abort(),
      direction === "download" ? 45_000 : 10_000
    );
    const startedAt = performance.now();
    try {
      if (direction === "download") {
        const path = resolveRoutePath(
          productionApiRoutes.system.downloadSpeedTestPackage,
          { size: String(size) }
        );
        const response = await fetch(
          this.native ? `${path}&uid=${Date.now()}` : `${path}?round=${repetition}&uid=${Date.now()}`,
          { cache: "no-store", credentials: "omit", redirect: "error", signal: controller.signal }
        );
        if (!response.ok) {
          throw new Error(`Download speed test returned HTTP ${response.status}.`);
        }
        const body = await response.arrayBuffer();
        if (body.byteLength !== size) {
          throw new Error(`Download speed test returned ${body.byteLength} of ${size} bytes.`);
        }
      } else {
        const response = await fetch(
          productionApiRoutes.system.uploadSpeedTestPackage,
          {
            method: "POST",
            headers: { "content-type": "text/plain" },
            body: "a".repeat(size),
            credentials: "omit", redirect: "error",
            cache: "no-store",
            signal: controller.signal
          }
        );
        if (!response.ok) {
          throw new Error(`Upload speed test returned HTTP ${response.status}.`);
        }
        const payload = await response.json() as SystemCheckSpeedTestUploadResponse;
        if (payload.packageReceivedSize !== size) {
          throw new Error(
            `Upload speed test received ${payload.packageReceivedSize} of ${size} bytes.`
          );
        }
      }
      const durationMs = Math.max(performance.now() - startedAt, 0.1);
      signal.throwIfAborted();
      return size / (durationMs / 1000);
    } finally {
      window.clearTimeout(timeout);
      signal.removeEventListener("abort", abort);
    }
  }

  private rateThroughput(
    result: ThroughputResult,
    minimum: number,
    good: number
  ): SystemCheckNetworkRating {
    if (result.unstable) return "unstable";
    if (result.bytesPerSecond < minimum) return "insufficient";
    if (result.bytesPerSecond < good) return "ok";
    return "good";
  }

  private overallNetworkRating(
    download: SystemCheckNetworkRating,
    upload: SystemCheckNetworkRating
  ): SystemCheckNetworkRating {
    const ratings: SystemCheckNetworkRating[] = [download, upload];
    if (ratings.includes("unstable")) return "unstable";
    if (ratings.includes("insufficient")) return "insufficient";
    if (ratings.includes("ok")) return "ok";
    return "good";
  }

  private humanReadableBitsPerSecond(bytesPerSecond: number): string {
    const bitsPerSecond = Math.max(0, bytesPerSecond) * 8;
    const units = ["bit/s", "kbit/s", "Mbit/s", "Gbit/s"];
    let value = bitsPerSecond;
    let unitIndex = 0;
    while (value >= 1000 && unitIndex < units.length - 1) {
      value /= 1000;
      unitIndex += 1;
    }
    return `${value.toFixed(2)} ${units[unitIndex]}`;
  }

  private humanReadableNetworkBytes(bytes: number): string {
    const index = Math.min(4, Math.floor(Math.log(bytes) / Math.log(1000)));
    return `${(bytes / 1000 ** index).toFixed(2)} ${["B", "kB", "MB", "GB", "TB"][index]}`;
  }

  private reportPayload(): SaveSystemCheckReportRequest {
    const parsedResponse = readSystemCheckUnitResponse(this.unitResponse);
    const responseTimestamp = Date.now();
    const responses = Object.entries(parsedResponse?.dataParts ?? {}).map(
      ([id, content]) => ({
        id,
        content,
        ts: responseTimestamp,
        responseType: parsedResponse?.responseType ?? ""
      })
    );
    return {
      title: this.reportTitle,
      responses,
      environment: this.environmentEntries,
      network: this.networkEntries,
      questionnaire: this.questionnaireEntries,
      unit: []
    };
  }

  private async refreshOperatorReports(
    check: WorkspaceSystemCheck
  ): Promise<void> {
    const reportsPath = `${this.workspaceRoute(
      productionApiRoutes.workspace.listSystemCheckReports
    )}?checkId=${encodeURIComponent(check.checkId)}&limit=25`;
    const statisticsPath = this.workspaceRoute(
      productionApiRoutes.workspace.getSystemCheckReportStatistics
    );
    const [reports, statistics] = await Promise.all([
      this.api.send<ListSystemCheckReportsResponse>(
        "GET",
        reportsPath,
        undefined,
        this.adminHeaders
      ),
      this.api.send<GetSystemCheckReportStatisticsResponse>(
        "GET",
        statisticsPath,
        undefined,
        this.adminHeaders
      )
    ]);
    this.operatorReports = reports.payload.items;
    this.operatorStatistics = statistics.payload.items;
    this.selectedOperatorReport = this.operatorReports[0] ?? null;
    this.selectedOperatorCheckIds = this.selectedOperatorCheckIds.filter(checkId =>
      this.operatorStatistics.some(item => item.checkId === checkId)
    );
    this.operatorStatusMessage = `${this.operatorReports.length} recent report(s), ${this.operatorStatistics.length} check(s).`;
  }

  private entry(
    id: string,
    type: string,
    label: string,
    value: string | number | boolean | null,
    warning = false
  ): SystemCheckReportEntry {
    return { id, type, label, value, warning };
  }

  private workspaceRoute(
    route: string,
    extra: Record<string, string> = {}
  ): string {
    return resolveRoutePath(route, {
      tenantKey: this.tenantKey.trim(),
      workspaceKey: this.workspaceKey.trim(),
      ...extra
    });
  }

  private get adminHeaders(): Record<string, string> {
    return { Authorization: `Bearer ${this.uiState.ops.adminSessionToken.trim()}` };
  }

  private async run(action: () => Promise<void>): Promise<void> {
    if (this.busy || this.destroyed) return;
    this.busy = true;
    this.errorMessage = "";
    this.refreshView();
    try {
      await action();
    } catch (error) {
      if (this.destroyed || (this.nativeBinding && !this.native?.current(this.nativeBinding))) return;
      this.errorMessage = this.api.isApiError(error)
        ? error.message
        : error instanceof Error
          ? error.message
          : String(error);
    } finally {
      this.busy = false;
      this.refreshView();
    }
  }

  private resetNetworkMeasurements(): void {
    this.networkDownloadBytesPerSecond = -1;
    this.networkUploadBytesPerSecond = -1;
    this.networkDownloadPoints = [];
    this.networkUploadPoints = [];
  }

  private cancelNetworkCheck(): void {
    const controller = this.networkController;
    if (!controller) return;
    this.networkController = null;
    controller.abort();
    this.networkBusy = false;
    this.networkEntries = [];
    this.networkRating = "not measured";
    this.networkStatusMessage = "Measurement has not started.";
    this.resetNetworkMeasurements();
  }

  private refreshView(): void {
    if (!this.destroyed) this.changeDetectorRef.markForCheck();
  }
}

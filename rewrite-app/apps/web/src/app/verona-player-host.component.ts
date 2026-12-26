import { mergeCapturedVeronaUnitResponse } from "@testcenter-rewrite-app/contracts/participant-response-capture";
import { CommonModule } from "@angular/common";
import { appShellServiceWorkerScript } from "./app-shell-service-worker";
import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  Output,
  ViewChild,
  ViewEncapsulation
} from "@angular/core";
import type {
  AfterViewInit,
  OnChanges,
  OnDestroy,
  SimpleChanges
} from "@angular/core";

import {
  isSupportedVeronaPlayerApiVersion,
  normalizeVeronaStateLogEntries,
  parseVeronaUnitResponse,
  serializeVeronaUnitResponse,
  parseVeronaIncomingNotification,
  prepareVeronaUnitStateForPlayer,
  projectVeronaPageState,
  projectVeronaUnitStateLogs,
  resolveVeronaPlayerApiVersion,
  resolveVeronaNavigationRequest,
  SUPPORTED_VERONA_PLAYER_API_MAJOR_MAX,
  SUPPORTED_VERONA_PLAYER_API_MAJOR_MIN,
  type VeronaNavigationDeniedNotification,
  type VeronaNavigationDeniedReason,
  type VeronaNavigationRequestedNotification,
  type VeronaPageNavigationCommand,
  type VeronaPlayerConfig,
  type VeronaPlayerConfigChangedNotification,
  type VeronaPlayerState,
  type VeronaSharedParameter,
  type VeronaStartCommand
} from "@testcenter-rewrite-app/contracts";
import type { ParticipantResponseFieldTimestamps, ParticipantTestLogEntryInput, TestRun } from "@testcenter-rewrite-app/domain";
import { prepareInlineSystemCheck, prepareNativePlayerHtml } from "./native-participant/native-player-html";
import { OriginalPlayerNavigationComponent } from "./original-player-navigation.component";

const controllerRecoveryStorageKey =
  "testcenter-rewrite:participant-controller-recovery:v1";

export type VeronaResponseChange = {
  testRunId: string;
  unitKey: string;
  response: string;
  unitDataChanged: boolean;
  unitStateChanged: boolean;
  playerStateChanged: boolean;
};

export type VeronaLogChange = {
  testRunId: string;
  unitKey: string;
  entries: ParticipantTestLogEntryInput[];
};

export type VeronaControllerError = {
  testRunId: string;
  unitKey: string;
  message: string;
  title?: string;
  description?: string;
  timestamp?: number;
  details?: string;
};

type RetiredVeronaFrame = {
  sessionId: string;
  testRunId: string;
  unitKey: string;
  latestResponse: string;
  responseTimestamps?: ParticipantResponseFieldTimestamps;
};

@Component({
  selector: "app-verona-player-host",
  standalone: true,
  imports: [CommonModule, OriginalPlayerNavigationComponent],
  // Keep the established global selectors/specificity, but load Player-only
  // styles when a host is actually created, not on home/login/operator entry.
  encapsulation: ViewEncapsulation.None,
  styleUrl: "./verona-player-host.component.css",
  template: `
    <section class="verona-player-shell" [class.original-system-check-player]="originalSystemCheckUi"
      [class.has-system-check-error]="originalSystemCheckUi && !!errorMessage" aria-label="Verona unit player">
      @defer (when originalUi) {
        @if (originalUi && (status === 'running' || status === 'ready')) {
          <app-original-player-navigation
            [unitLabelMode]="unitNavigationLabelMode" [unitControls]="unitNavigationControls"
            [unitTitle]="unitNavigationLabel || unitTitle" [unitNumber]="unitNumber" [unitCount]="unitCount"
            [canPreviousUnit]="canRequestPreviousUnit" [canNextUnit]="canRequestNextUnit"
            [pageLabelMode]="pageNavigationLabelMode" [pageControlsHidden]="pageNavigationControlsHidden"
            [pageLabel]="pages[currentPageIndex]?.label ?? ''" [pageCount]="pages.length"
            [currentPageIndex]="currentPageIndex" [hasPreviousPage]="hasPreviousPage" [hasNextPage]="hasNextPage"
            [showGlobalBackward]="showGlobalBackwardButton" [showGlobalForward]="showGlobalForwardButton"
            (previousUnit)="navigationRequest.emit('previous')" (nextUnit)="navigationRequest.emit('next')"
            (previousPage)="goToRelativePage(-1)" (nextPage)="goToRelativePage(1)"
            (globalBackward)="goGlobalBackward()" (globalForward)="goGlobalForward()" />
        }
      }
      <ng-content select="[original-player-toolbar]" />
      <header>
        <div>
          <span>Verona Player</span>
          <strong id="participantVeronaPlayerKey">{{ playerKey }}</strong>
        </div>
        <div class="verona-player-status">
          <span id="participantVeronaPlayerStatus">{{ status }}</span>
          <small id="participantVeronaPlayerVersion">{{ apiVersionLabel }}</small>
        </div>
      </header>
      <section
        *ngIf="status === 'loading'"
        class="verona-player-loading"
        id="participantVeronaPlayerLoading"
        [attr.data-loading-phase]="loadingPhase"
        role="status"
        aria-live="polite"
      >
        <span id="participantVeronaPlayerLoadingLabel">{{ loadingLabel }}</span>
        <strong id="participantVeronaPlayerLoadingTitle">{{ loadingTitle }}</strong>
        <div
          id="participantVeronaPlayerLoadingProgress"
          class="verona-player-loading-progress"
          [class.is-pending]="loadingPhase === 'pending'"
          [class.is-indeterminate]="loadingPhase === 'unknown'"
          [class.is-complete]="loadingPhase === 'complete'"
          role="progressbar"
          aria-valuemin="0"
          aria-valuemax="100"
          [attr.aria-valuenow]="loadingProgressPercent"
          [attr.aria-valuetext]="loadingStatusLabel"
        >
          <span [style.width.%]="loadingProgressPercent ?? 36"></span>
        </div>
        <p id="participantVeronaPlayerLoadingStatus">{{ loadingStatusLabel }}</p>
      </section>
      <div class="verona-player-content">
        <div #frameHost class="verona-player-frame-host" id="participantVeronaFrameHost"
          [attr.inert]="status === 'running' || status === 'ready' ? null : ''"></div>
        <ng-content select="[original-player-sidebar]" />
      </div>
      <nav
        *ngIf="!originalUi && !originalSystemCheckUi && (showGlobalBackwardButton || showPageNavigation || showGlobalForwardButton)"
        class="verona-player-page-navigation"
        id="participantVeronaPageNavigation"
        aria-label="Test navigation"
      >
        <button
          *ngIf="showGlobalBackwardButton"
          id="participantVeronaGlobalBackwardButton"
          type="button"
          class="secondary verona-player-global-navigation"
          aria-label="Back"
          [disabled]="!canGoPrevious && !hasPreviousPage"
          (click)="goGlobalBackward()"
        >
          ← Back
        </button>
        <ng-container *ngIf="showPageNavigation">
          <span
            id="participantVeronaPageNavigationPrompt"
            class="verona-player-page-navigation-prompt"
          >{{ pageNavigationPrompt }}</span>
          <button
            *ngIf="!pageNavigationControlsHidden"
            id="participantVeronaPreviousPageButton"
            type="button"
            class="ghost"
            aria-label="Previous page"
            [disabled]="currentPageIndex <= 0"
            (click)="goToRelativePage(-1)"
          >
            ←
          </button>
          <div
            *ngIf="showPageNavigationLabel"
            class="verona-player-page-label"
            id="participantVeronaPageLabel"
            aria-live="polite"
          >
            <span *ngIf="pageNavigationLabelMode !== 'list'">{{ pageNavigationLabel }}</span>
            <span
              *ngIf="pageNavigationLabelMode === 'list'"
              class="verona-player-page-list"
              aria-label="Available pages"
            >
              <span
                *ngFor="let page of pages; let pageIndex = index"
                [class.is-current]="pageIndex === currentPageIndex"
                [attr.aria-current]="pageIndex === currentPageIndex ? 'page' : null"
                [attr.title]="page.label"
              >{{ pageIndex + 1 }}</span>
            </span>
          </div>
          <button
            *ngIf="!pageNavigationControlsHidden"
            id="participantVeronaNextPageButton"
            type="button"
            class="ghost"
            aria-label="Next page"
            [disabled]="currentPageIndex < 0 || currentPageIndex >= pages.length - 1"
            (click)="goToRelativePage(1)"
          >
            →
          </button>
        </ng-container>
        <button
          *ngIf="showGlobalForwardButton"
          id="participantVeronaGlobalForwardButton"
          type="button"
          class="secondary verona-player-global-navigation"
          aria-label="Continue"
          [disabled]="!canGoNext && !hasNextPage"
          (click)="goGlobalForward()"
        >
          Continue →
        </button>
      </nav>
      <section
        *ngIf="errorMessage && !originalUi"
        class="verona-player-error"
        id="participantVeronaPlayerError"
        role="alert"
      >
        <strong>{{ errorTitle }}</strong>
        <p id="participantVeronaPlayerErrorText">{{ errorText }}</p>
        <details>
          <summary>Technical details</summary>
          <p id="participantVeronaPlayerErrorDetail">{{ errorMessage }}</p>
        </details>
        <button
          id="participantVeronaReloadPlayerButton"
          type="button"
          class="secondary"
          (click)="reload()"
        >Reload Player</button>
      </section>
      <footer>
        <span id="participantVeronaSaveStatus" aria-live="polite">{{ saveStatusLabel }}</span>
        <button
          *ngIf="saveStatus === 'save_failed' || saveStatus === 'queued_offline'"
          id="participantVeronaRetrySaveButton"
          type="button"
          class="ghost"
          (click)="retrySave.emit()"
        >
          Retry Save
        </button>
      </footer>
    </section>
  `
})
export class VeronaPlayerHostComponent
  implements AfterViewInit, OnChanges, OnDestroy
{
  @ViewChild("frameHost", { static: true })
  private frameHost!: ElementRef<HTMLDivElement>;

  @Input({ required: true }) playerHtml = "";
  @Input({ required: true }) playerKey = "";
  @Input() commandReloadSequence = 0;
  @Input() unitViewPending = false;
  @Input({ required: true }) testRunId = "";
  @Input({ required: true }) unitKey = "";
  @Input({ required: true }) unitTitle = "";
  @Input({ required: true }) unitDefinition = "";
  @Input() unitDefinitionType = "";
  @Input() resourceBasePath = "";
  @Input() savedResponse = "";
  @Input() responseClocks: TestRun["unitResponseFieldTimestamps"];
  @Input() sharedParameters: VeronaSharedParameter[] = [];
  @Input() unitNumber = 1;
  @Input() unitCount = 1;
  @Input() originalUi = false;
  @Input() originalSystemCheckUi = false;
  @Input() systemCheckMediaPlayerUrl = "";
  @Input() systemCheckResponseSnapshot = false;
  @Input() unitNavigationLabelMode: "hidden" | "index" | "label" | "label_short" = "index";
  @Input() unitNavigationLabel = "";
  @Input() unitNavigationControls: "both" | "forward_only" | "hidden" = "both";
  @Input() canRequestPreviousUnit = false;
  @Input() canRequestNextUnit = false;
  @Input() canGoPrevious = false;
  @Input() canGoNext = false;
  @Input() canComplete = false;
  @Input() canNavigateUnits = false;
  @Input() navigationUnits: ReadonlyArray<{
    unitKey: string;
    isLocked: boolean;
  }> = [];
  @Input() backwardDeniedReasons: readonly string[] = [];
  @Input() forwardDeniedReasons: readonly string[] = [];
  @Input() logPolicy: "disabled" | "lean" | "rich" | "debug" = "rich";
  @Input() pagingMode:
    | "separate"
    | "concat-scroll"
    | "concat-scroll-snap"
    | "buttons" = "separate";
  @Input() restoreCurrentPageOnReturn = false;
  @Input() pageNavigationLabelMode: "hidden" | "index" | "label" | "list" =
    "index";
  @Input() pageNavigationControlsHidden = false;
  @Input() pageNavigationPrompt = "Weitere Seiten:";
  @Input() globalBackwardButtonMode:
    | "hidden"
    | "dynamic"
    | "units"
    | "pages" = "hidden";
  @Input() globalForwardButtonMode:
    | "hidden"
    | "dynamic"
    | "units"
    | "pages" = "hidden";
  @Input() saveStatus = "not_saved";
  @Input() loadingLabel = "Please wait";
  @Input() loadingTitle = "Unit is loading";
  @Input() loadingStatus = "Loading progress is not available";
  @Input() loadingPendingStatus = "In queue";
  @Input() loadingCompleteStatus = "Loaded";
  @Input() errorTitle = "Player could not start";
  @Input() errorText =
    "The unit could not be loaded. Reload the player or ask the test supervisor for help.";

  @Output() readonly responseChange = new EventEmitter<string>();
  @Output() readonly viewStateChange = new EventEmitter<void>(true);
  @Output() readonly responseUpdate = new EventEmitter<VeronaResponseChange>();
  @Output() readonly logEntries = new EventEmitter<VeronaLogChange>();
  @Output() readonly testLogEntries =
    new EventEmitter<ParticipantTestLogEntryInput[]>();
  @Output() readonly controllerError =
    new EventEmitter<VeronaControllerError>();
  @Output() readonly navigationRequest = new EventEmitter<string>();
  @Output() readonly retrySave = new EventEmitter<void>();

  status: "loading" | "ready" | "running" | "error" = "loading";
  loadingPhase: "pending" | "unknown" | "complete" = "pending";
  apiVersionLabel = "Waiting for player";
  errorMessage = "";
  systemCheckErrorMessage = "";
  pages: Array<{ id: string; label: string }> = [];
  currentPageIndex = -1;

  private frame: HTMLIFrameElement | null = null;
  private mountGeneration = 0;
  private readyTimeout: ReturnType<typeof setTimeout> | null = null;
  private mountFrameRequest: number | null = null;
  private startPlayerRequest: number | null = null;
  private focusLogTimeout: ReturnType<typeof setTimeout> | null = null;
  private pendingPlayerHasFocus: boolean | undefined;
  private lastFocusLogContent: "HAS" | "HAS_NOT" | null = null;
  private controllerErrorLoggedForFrame = false;
  private controllerRecoveryTestRunId: string | null = null;
  private latestResponse = "";
  private frameResponseTimestamps?: ParticipantResponseFieldTimestamps;
  private frameTestRunId = "";
  private frameUnitKey = "";
  private frameSessionId = "";
  private frameMessageOrigin: string | null = null;
  private inlineCheckSnapshot = false;
  get canCaptureInlineCheck(): boolean {
    return this.inlineCheckSnapshot && this.status === "running";
  }
  private systemCheckStateRequest?: {
    id: string;
    finish: (response: string | null) => void;
  };
  private validateMediaState: typeof import("./system-check-media-notification").isSystemCheckMediaStateNotification | null = null;
  private readonly retiredFrames = new Map<MessageEventSource, RetiredVeronaFrame>();
  private apiVersion: string | null = null;
  private viewReady = false;

  constructor(private readonly changeDetector: ChangeDetectorRef) {}

  get saveStatusLabel(): string {
    switch (this.saveStatus) {
      case "queued_offline":
        return "queued offline";
      case "save_failed":
        return "save failed";
      case "not_saved":
        return "not saved";
      default:
        return this.saveStatus;
    }
  }

  get loadingProgressPercent(): number | null {
    return this.loadingPhase === "complete"
      ? 100
      : this.loadingPhase === "pending"
        ? 0
        : null;
  }

  get loadingStatusLabel(): string {
    switch (this.loadingPhase) {
      case "pending":
        return this.loadingPendingStatus;
      case "complete":
        return `100% ${this.loadingCompleteStatus}`;
      default:
        return this.loadingStatus;
    }
  }

  get pageNavigationLabel(): string {
    const currentPage = this.pages[this.currentPageIndex];
    if (this.pageNavigationLabelMode === "label") {
      return currentPage?.label || currentPage?.id || "Page";
    }
    return this.currentPageIndex >= 0
      ? `Page ${this.currentPageIndex + 1}/${this.pages.length}`
      : `Page –/${this.pages.length}`;
  }

  get showGlobalBackwardButton(): boolean {
    return this.globalBackwardButtonMode !== "hidden";
  }

  get showGlobalForwardButton(): boolean {
    return this.globalForwardButtonMode !== "hidden";
  }

  get showPageNavigation(): boolean {
    return (
      this.pages.length > 0 &&
      (this.showPageNavigationLabel || !this.pageNavigationControlsHidden)
    );
  }

  get showPageNavigationLabel(): boolean {
    return this.pageNavigationLabelMode !== "hidden" && this.pages.length > 0;
  }

  get hasPreviousPage(): boolean {
    return this.currentPageIndex > 0;
  }

  get hasNextPage(): boolean {
    return (
      this.currentPageIndex >= 0 &&
      this.currentPageIndex < this.pages.length - 1
    );
  }

  goGlobalBackward(): void {
    if (
      this.globalBackwardButtonMode === "units" ||
      (this.globalBackwardButtonMode === "dynamic" && !this.hasPreviousPage)
    ) {
      this.navigationRequest.emit("previous");
      return;
    }
    if (this.globalBackwardButtonMode !== "hidden") {
      this.goToRelativePage(-1);
    }
  }

  goGlobalForward(): void {
    if (
      this.globalForwardButtonMode === "units" ||
      (this.globalForwardButtonMode === "dynamic" && !this.hasNextPage)
    ) {
      this.navigationRequest.emit("next");
      return;
    }
    if (this.globalForwardButtonMode !== "hidden") {
      this.goToRelativePage(1);
    }
  }

  ngAfterViewInit(): void {
    this.viewReady = true;
    this.mountPlayer();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.viewReady) {
      return;
    }
    if (changes["responseClocks"] && this.frameTestRunId === this.testRunId && this.frameUnitKey === this.unitKey) {
      this.frameResponseTimestamps = this.readScopedResponseTimestamps();
    }
    if (
      changes["playerHtml"] ||
      changes["systemCheckMediaPlayerUrl"] ||
      changes["playerKey"] ||
      changes["commandReloadSequence"] ||
      changes["unitViewPending"] ||
      changes["testRunId"] ||
      changes["unitKey"] ||
      changes["unitDefinition"] ||
      changes["unitDefinitionType"]
    ) {
      this.mountPlayer();
      return;
    }
    if (
      changes["resourceBasePath"] ||
      changes["sharedParameters"] ||
      changes["unitTitle"] ||
      changes["unitNumber"] ||
      changes["unitCount"] ||
      changes["canGoPrevious"] ||
      changes["canGoNext"] ||
      changes["canComplete"] ||
      changes["logPolicy"] ||
      changes["pagingMode"] ||
      changes["restoreCurrentPageOnReturn"]
    ) {
      this.updatePlayerConfig();
    }
  }

  ngOnDestroy(): void {
    this.systemCheckStateRequest?.finish(null);
    this.clearReadyTimeout();
    this.clearScheduledFrames();
    this.clearFocusLogTimeout();
    this.frame?.remove();
    this.frame = null;
    this.retiredFrames.clear();
  }

  reload(): void {
    this.mountPlayer();
  }

  captureSystemCheckState(signal: AbortSignal): Promise<string | null> {
    const target = this.frame?.contentWindow;
    const origin = this.frameMessageOrigin;
    if (!this.systemCheckResponseSnapshot || !target || (!origin && !this.canCaptureInlineCheck) ||
        this.status !== "running" || this.systemCheckStateRequest || signal.aborted) {
      return Promise.resolve(null);
    }
    return new Promise(resolve => {
      const id = window.crypto.randomUUID();
      const channel = origin ? undefined : new MessageChannel();
      const abort = () => finish(null);
      const timer = setTimeout(abort, 4_000);
      const finish = (response: string | null) => {
        if (this.systemCheckStateRequest?.finish !== finish) return;
        clearTimeout(timer);
        channel?.port1.close();
        signal.removeEventListener("abort", abort);
        this.systemCheckStateRequest = undefined;
        resolve(response);
      };
      this.systemCheckStateRequest = { id, finish };
      signal.addEventListener("abort", abort, { once: true });
      try {
        if (origin) {
          target.postMessage({ type: "tcSystemCheckGetState", sessionId: this.frameSessionId, requestId: id }, origin);
        } else if (channel) {
          channel.port1.onmessage = event => {
            if (event.data && this.systemCheckStateRequest?.finish === finish) this.acceptSystemCheckState(event.data);
          };
          channel.port1.onmessageerror = abort;
          target.postMessage({ type: "tcInlineCheckGetState", sessionId: this.frameSessionId, requestId: id }, "*", [channel.port2]);
        }
      } catch {
        channel?.port2.close();
        abort();
      }
    });
  }

  @HostListener("window:resize")
  onWindowResize(): void {
    if (this.originalSystemCheckUi && this.status === "running" && this.frame) {
      // The Original sets the Systemcheck frame five pixels shorter on resize.
      this.frame.style.height = "calc(100% - 5px)";
    }
  }

  @HostListener("window:message", ["$event"])
  onWindowMessage(event: MessageEvent): void {
    const activeFrame = this.frame?.contentWindow;
    const retiredFrame = event.source
      ? this.retiredFrames.get(event.source)
      : undefined;
    if ((!activeFrame || event.source !== activeFrame) && !retiredFrame) {
      return;
    }
    const messageOrigin = retiredFrame ? null : this.frameMessageOrigin;
    if (messageOrigin && event.origin !== messageOrigin) return;
    if (event.data?.type === "tcSystemCheckState") {
      if (!retiredFrame && messageOrigin) this.acceptSystemCheckState(event.data);
      return;
    }
    const notification = parseVeronaIncomingNotification(event.data);
    if (!notification) {
      return;
    }

    if (retiredFrame) {
      this.handleRetiredFrameNotification(retiredFrame, notification);
      return;
    }

    if (notification.type === "vopReadyNotification") {
      this.handleReady(notification);
      return;
    }
    const notificationSessionId =
      "sessionId" in notification ? notification.sessionId : undefined;
    if (messageOrigin) {
      if (notification.type === "vopStateChangedNotification" &&
        (this.status !== "running" || !this.apiVersion ||
          !this.validateMediaState?.(notification, this.frameSessionId, this.apiVersion))
      ) return;
      if (notificationSessionId !== undefined && notificationSessionId !== this.frameSessionId) return;
    } else if (notificationSessionId && notificationSessionId !== this.frameSessionId) {
      this.fail(
        `Player sent a message for unexpected session '${notificationSessionId}'.`
      );
      return;
    }

    switch (notification.type) {
      case "vopStateChangedNotification":
        this.status = "running";
        const logEntries: ParticipantTestLogEntryInput[] = [];
        if (notification.playerState !== undefined) {
          logEntries.push(
            ...this.updatePageNavigation(notification.playerState)
          );
        }
        if (notification.unitState !== undefined) {
          logEntries.push(...projectVeronaUnitStateLogs(notification.unitState));
        }
        if (Array.isArray(notification.log)) {
          logEntries.push(...normalizeVeronaStateLogEntries(notification.log));
        }
        if (logEntries.length > 0) {
          this.logEntries.emit({
            testRunId: this.frameTestRunId,
            unitKey: this.frameUnitKey,
            entries: logEntries
          });
        }
        if (this.systemCheckResponseSnapshot) {
          const dataParts = notification.unitState?.dataParts;
          if (dataParts && typeof dataParts === "object" && !Array.isArray(dataParts)) {
            // The native Systemcheck replaces its report parts on each snapshot, including an empty one.
            this.latestResponse = serializeVeronaUnitResponse({ unitState: notification.unitState });
          }
        } else {
          this.latestResponse = mergeCapturedVeronaUnitResponse(this.latestResponse, {
            unitState: notification.unitState,
            playerState: notification.playerState,
            captureTimestamp: Date.now(),
            storedFieldTimestamps: this.frameResponseTimestamps
          });
        }
        this.responseChange.emit(this.latestResponse);
        this.responseUpdate.emit({
          testRunId: this.frameTestRunId,
          unitKey: this.frameUnitKey,
          response: this.latestResponse,
          unitDataChanged:
            notification.unitState != null &&
            Object.prototype.hasOwnProperty.call(
              notification.unitState,
              "dataParts"
            ),
          unitStateChanged:
            notification.unitState != null &&
            Object.keys(notification.unitState).some(key => key !== "dataParts"),
          playerStateChanged: notification.playerState !== undefined
        });
        break;
      case "vopUnitNavigationRequestedNotification":
        this.handleNavigationRequest(notification);
        break;
      case "vopWindowFocusChangedNotification":
        this.scheduleFocusLog(notification.hasFocus);
        break;
      case "vopRuntimeErrorNotification":
        this.handleRuntimeError(notification.code, notification.message);
        break;
    }
  }

  private acceptSystemCheckState(message: {
    sessionId?: unknown;
    requestId?: unknown;
    dataParts?: unknown;
    unitStateDataType?: unknown;
  }): void {
    const request = this.systemCheckStateRequest;
    if (!request || message.requestId !== request.id || message.sessionId !== this.frameSessionId) return;
    const { dataParts, unitStateDataType } = message;
    if (!dataParts || typeof dataParts !== "object" || Object.getPrototypeOf(dataParts) !== Object.prototype ||
        typeof unitStateDataType !== "string" ||
        Object.values(dataParts).some(content => typeof content !== "string")) return;
    request.finish(serializeVeronaUnitResponse({ unitState: { dataParts, unitStateDataType } }));
  }

  @HostListener("window:focus")
  onWindowFocus(): void {
    this.scheduleFocusLog(document.hasFocus());
  }

  @HostListener("window:blur")
  onWindowBlur(): void {
    this.scheduleFocusLog(document.hasFocus());
  }

  @HostListener("document:visibilitychange")
  onVisibilityChange(): void {
    this.scheduleFocusLog(!document.hidden && document.hasFocus());
  }

  private mountPlayer(): void {
    this.systemCheckStateRequest?.finish(null);
    this.inlineCheckSnapshot = false;
    this.clearReadyTimeout();
    this.clearScheduledFrames();
    this.clearFocusLogTimeout();
    this.retireCurrentFrame();
    this.frameTestRunId = this.testRunId;
    this.frameUnitKey = this.unitKey;
    this.frameSessionId = this.unitKey;
    this.frameResponseTimestamps = this.readScopedResponseTimestamps();
    this.status = "loading";
    this.loadingPhase = "pending";
    this.apiVersionLabel = "Waiting for player";
    this.apiVersion = null;
    this.errorMessage = "";
    this.systemCheckErrorMessage = "";
    this.controllerErrorLoggedForFrame = false;
    this.pages = [];
    this.currentPageIndex = -1;
    this.latestResponse = parseVeronaUnitResponse(this.savedResponse)
      ? this.savedResponse
      : serializeVeronaUnitResponse({});
    // Retain the host's message listener for reports already queued by the retired frame,
    // but do not start the former Unit while the selected Unit is still loading.
    if (this.unitViewPending) return;
    this.mountFrameRequest = globalThis.window?.requestAnimationFrame(() => {
      this.mountFrameRequest = null;
      this.beginPlayerFrameLoad();
    }) ?? null;
  }

  private beginPlayerFrameLoad(): void {
    if (this.status !== "loading") {
      return;
    }
    // mountPlayer also runs in Angular's input/view lifecycle. Emitting here,
    // in the cancellable frame callback, keeps the parent save/leave state
    // stable throughout its current render and dev-mode verification pass.
    this.persistHostLog({
      key: "PLAYER",
      timeStamp: Date.now(),
      content: "LOADING"
    }, this.savedResponse);
    if (!this.playerHtml.trim() || !this.unitDefinition.trim()) {
      this.fail("The release does not contain both player HTML and a unit definition.");
      return;
    }
    this.loadingPhase = "unknown";
    this.changeDetector.detectChanges();
    this.mountFrameRequest = globalThis.window?.requestAnimationFrame(() => {
      this.mountFrameRequest = null;
      void this.attachPlayerFrame();
    }) ?? null;
  }

  private async attachPlayerFrame(): Promise<void> {
    if (this.status !== "loading") {
      return;
    }
    const generation = this.mountGeneration;
    const mediaUrl = await this.getSystemCheckMediaUrl();
    let validateMediaState: typeof this.validateMediaState = null;
    if (mediaUrl) {
      try {
        validateMediaState = (await import("./system-check-media-notification")).isSystemCheckMediaStateNotification;
      } catch {
        if (generation === this.mountGeneration) this.fail("The Systemcheck media player could not be initialized.");
        return;
      }
    }
    const inline = !mediaUrl && this.systemCheckResponseSnapshot ? await prepareInlineSystemCheck(this.playerHtml) : null;
    const playerHtml = mediaUrl ? "" : inline?.html ?? await prepareNativePlayerHtml(this.playerHtml);
    if (generation !== this.mountGeneration || this.status !== "loading") {
      return;
    }
    const frame = document.createElement("iframe");
    frame.className = "verona-player-frame";
    frame.id = "participantVeronaPlayerFrame";
    frame.title = this.unitTitle || this.unitKey || "Verona unit player";
    frame.setAttribute("referrerpolicy", "no-referrer");
    if (mediaUrl) {
      frame.setAttribute("sandbox", "allow-scripts allow-same-origin");
      frame.setAttribute("allow", `camera ${mediaUrl.origin}; microphone ${mediaUrl.origin}`);
      frame.src = mediaUrl.href;
    } else {
      frame.setAttribute("sandbox", "allow-scripts allow-forms allow-modals allow-downloads allow-popups");
      frame.setAttribute("allow", "clipboard-read; clipboard-write");
      frame.setAttribute("srcdoc", playerHtml);
    }
    frame.addEventListener(
      "load",
      () => {
        if (this.frame === frame && this.status === "loading") {
          this.loadingPhase = "complete";
        }
      },
      { once: true }
    );
    this.frameHost.nativeElement.replaceChildren(frame);
    this.frame = frame;
    this.inlineCheckSnapshot = inline?.inlineCheckSnapshot === true;
    this.frameMessageOrigin = mediaUrl?.origin ?? null;
    this.validateMediaState = validateMediaState;
    if (mediaUrl) this.frameSessionId = crypto.randomUUID();
    this.readyTimeout = setTimeout(() => {
      if (this.status === "loading") {
        this.fail("The player did not send vopReadyNotification within 8 seconds.");
      }
    }, 8_000);
  }

  private async getSystemCheckMediaUrl(): Promise<URL | null> {
    if (
      !this.originalSystemCheckUi || !this.systemCheckMediaPlayerUrl ||
      !window.isSecureContext || window.top !== window || window.location.protocol !== "https:"
    ) return null;
    let url: URL;
    try {
      url = new URL(this.systemCheckMediaPlayerUrl);
    } catch {
      return null;
    }
    if (
      url.protocol !== "https:" || url.hostname === window.location.hostname ||
      url.href !== url.origin + url.pathname || !/^\/[0-9a-f]{64}\.html$/u.test(url.pathname)
    ) return null;
    try {
      const registration = await navigator.serviceWorker?.getRegistration();
      const workerUrl = new URL(appShellServiceWorkerScript, document.baseURI).href;
      // An older shell worker may return a cached App document for an iframe navigation.
      if (registration?.active && registration.active.scriptURL !== workerUrl) return null;
      if (navigator.serviceWorker?.controller && navigator.serviceWorker.controller.scriptURL !== workerUrl) return null;
      return url;
    } catch {
      return null;
    }
  }

  private handleReady(notification: unknown): void {
    if (this.status !== "loading" || this.startPlayerRequest != null) {
      return;
    }
    const apiResolution = resolveVeronaPlayerApiVersion(
      notification,
      this.playerHtml
    );
    const apiVersion = apiResolution.version;
    if (!apiVersion) {
      this.fail(
        "The player ready notification does not declare a Verona API version.",
        {
          description: "Player did not report its Verona version (apiVersion or metadata.specVersion)",
          title: "Unbekannte Verona-Version"
        }
      );
      return;
    }
    if (!isSupportedVeronaPlayerApiVersion(apiVersion)) {
      this.fail(
        `Player uses Verona ${apiVersion}; supported major versions are ${SUPPORTED_VERONA_PLAYER_API_MAJOR_MIN}–${SUPPORTED_VERONA_PLAYER_API_MAJOR_MAX}.`,
        {
          description: `Player uses Verona ${apiVersion}, but this testcenter only support \n              ${SUPPORTED_VERONA_PLAYER_API_MAJOR_MIN} to ${SUPPORTED_VERONA_PLAYER_API_MAJOR_MAX}`,
          title: "Unpassende Verona-Version"
        }
      );
      return;
    }

    this.clearReadyTimeout();
    this.loadingPhase = "complete";
    this.apiVersion = apiVersion;
    this.apiVersionLabel = `API ${apiVersion}`;
    if (apiResolution.correctedLegacyModuleVersion) {
      this.persistHostLog({
        key: "PLAYER",
        timeStamp: Date.now(),
        content: `LEGACY_API_VERSION_CORRECTED ${apiVersion}`
      }, this.savedResponse);
    }
    this.startPlayerRequest = globalThis.window?.requestAnimationFrame(() => {
      this.startPlayerRequest = null;
      this.startPlayer();
    }) ?? null;
  }

  private startPlayer(): void {
    if (this.status !== "loading" || !this.frame?.contentWindow) {
      return;
    }
    this.status = "ready";
    const persistedResponse = parseVeronaUnitResponse(this.savedResponse);
    const command: VeronaStartCommand = {
      type: "vopStartCommand",
      sessionId: this.frameSessionId,
      unitDefinition: this.unitDefinition,
      ...(this.unitDefinitionType
        ? { unitDefinitionType: this.unitDefinitionType }
        : {}),
      unitState: prepareVeronaUnitStateForPlayer(
        persistedResponse?.unitState ?? {},
        this.apiVersion ?? String(SUPPORTED_VERONA_PLAYER_API_MAJOR_MAX),
        persistedResponse?.dataPartValueTypes
      ),
      ...(this.restoreCurrentPageOnReturn && persistedResponse?.playerState
        ? { playerState: persistedResponse.playerState }
        : {}),
      playerConfig: this.originalSystemCheckUi ? { logPolicy: "disabled" } : this.createPlayerConfig()
    };
    this.frame.contentWindow.postMessage(command, this.frameMessageOrigin ?? "*");
    this.status = "running";
    if (this.originalSystemCheckUi) {
      // The player can paint its controls before the next change detection pass
      // releases the loading screen and the inert frame host.
      this.changeDetector.detectChanges();
    }
    this.persistHostLog({
      key: "PLAYER",
      timeStamp: Date.now(),
      content: "RUNNING"
    }, this.savedResponse);
    if (this.hasPendingControllerRecovery()) {
      this.testLogEntries.emit([{
        key: "CONTROLLER",
        timeStamp: Date.now(),
        content: "RUNNING"
      }]);
    }
    this.controllerRecoveryTestRunId = null;
  }

  private handleNavigationRequest(
    notification: VeronaNavigationRequestedNotification
  ): void {
    const request = resolveVeronaNavigationRequest(
      notification,
      this.navigationUnits.map(unit => unit.unitKey)
    );
    if (!request) {
      this.sendNavigationDenied([]);
      return;
    }
    if (request.kind === "absolute") {
      const currentIndex = this.navigationUnits.findIndex(
        unit => unit.unitKey === this.unitKey
      );
      const targetIndex = this.navigationUnits.findIndex(
        unit => unit.unitKey === request.unitKey
      );
      const targetUnit = this.navigationUnits[targetIndex];
      const reasons =
        targetIndex >= 0 && targetIndex < currentIndex
          ? this.backwardDeniedReasons
          : this.forwardDeniedReasons;
      if (
        this.canNavigateUnits &&
        currentIndex >= 0 &&
        targetIndex >= 0 &&
        targetIndex !== currentIndex &&
        targetUnit &&
        !targetUnit.isLocked &&
        reasons.length === 0
      ) {
        this.navigationRequest.emit(`#${request.unitKey}`);
        return;
      }
      this.sendNavigationDenied(reasons);
      return;
    }

    const target = request.target;
    const targetEnabled =
      (target === "previous" && this.canGoPrevious) ||
      (target === "next" && this.canGoNext) ||
      (target === "first" && this.canGoPrevious) ||
      (target === "last" && this.canGoNext) ||
      (target === "end" && this.canComplete);
    if (targetEnabled) {
      this.navigationRequest.emit(target);
      return;
    }
    this.sendNavigationDenied(
      target === "previous" || target === "first"
        ? this.backwardDeniedReasons
        : this.forwardDeniedReasons
    );
  }

  private createPlayerConfig(): VeronaPlayerConfig {
    const persistedResponse = parseVeronaUnitResponse(this.savedResponse);
    const startPage = this.restoreCurrentPageOnReturn
      ? persistedResponse?.playerState?.currentPage
      : undefined;
    const enabledNavigationTargets: VeronaPlayerConfig["enabledNavigationTargets"] =
      [];
    if (this.canGoPrevious) {
      enabledNavigationTargets.push("previous", "first");
    }
    if (this.canGoNext) {
      enabledNavigationTargets.push("next", "last");
    }
    if (this.canComplete) {
      enabledNavigationTargets.push("end");
    }
    return {
      ...(this.resourceBasePath
        ? {
            directDownloadUrl: new URL(
              this.resourceBasePath,
              window.location.origin
            ).toString()
          }
        : {}),
      enabledNavigationTargets,
      logPolicy: this.logPolicy,
      pagingMode: this.pagingMode,
      stateReportPolicy: "eager",
      unitNumber: this.unitNumber,
      unitCount: this.unitCount,
      unitTitle: this.unitTitle,
      unitId: this.unitKey,
      sharedParameters: this.sharedParameters.map(parameter => ({
        key: parameter.key,
        value: parameter.value
      })),
      ...(startPage != null ? { startPage } : {})
    };
  }

  private updatePlayerConfig(): void {
    if (this.originalSystemCheckUi || this.status !== "running" || !this.frame?.contentWindow) {
      return;
    }
    const notification: VeronaPlayerConfigChangedNotification = {
      type: "vopPlayerConfigChangedNotification",
      sessionId: this.frameSessionId,
      playerConfig: this.createPlayerConfig()
    };
    this.frame.contentWindow.postMessage(notification, this.frameMessageOrigin ?? "*");
  }

  goToRelativePage(offset: -1 | 1): void {
    this.goToPage(this.currentPageIndex + offset);
  }

  goToPage(targetIndex: number): void {
    const targetPage = this.pages[targetIndex];
    if (!targetPage || !this.frame?.contentWindow || this.status !== "running") {
      return;
    }
    // Systemcheck uses the page acknowledged by the Player for its controls.
    if (!this.originalSystemCheckUi) {
      this.currentPageIndex = targetIndex;
    }
    const command: VeronaPageNavigationCommand = {
      type: "vopPageNavigationCommand",
      sessionId: this.frameSessionId,
      target: targetPage.id
    };
    this.frame.contentWindow.postMessage(command, this.frameMessageOrigin ?? "*");
  }

  private updatePageNavigation(
    playerState: VeronaPlayerState
  ): ParticipantTestLogEntryInput[] {
    const projection = projectVeronaPageState(playerState);
    this.pages = projection.pages;
    this.currentPageIndex = projection.currentPageIndex;
    if (this.originalSystemCheckUi) this.viewStateChange.emit();
    return projection.logEntries;
  }

  private sendNavigationDenied(reasons: readonly string[]): void {
    if (!this.frame?.contentWindow) {
      return;
    }
    const reason: VeronaNavigationDeniedReason[] = [];
    if (reasons.includes("presentation_incomplete")) {
      reason.push("presentationIncomplete");
    }
    if (reasons.includes("response_incomplete")) {
      reason.push("responsesIncomplete");
    }
    const notification: VeronaNavigationDeniedNotification = {
      type: "vopNavigationDeniedNotification",
      sessionId: this.frameSessionId,
      reason
    };
    this.frame.contentWindow.postMessage(notification, this.frameMessageOrigin ?? "*");
  }

  private handleRuntimeError(codeValue: unknown, messageValue: unknown): void {
    const { code, message, entry } = this.normalizeRuntimeError(
      codeValue,
      messageValue
    );
    this.persistHostLog(entry);
    const diagnostic = [code, message].filter(Boolean).join(": ") ||
      "The player reported a runtime error.";
    this.fail(diagnostic, { description: message, systemCheckMessage: message || diagnostic });
  }

  private persistHostLog(
    entry: ParticipantTestLogEntryInput,
    response = this.latestResponse
  ): void {
    this.logEntries.emit({
      testRunId: this.frameTestRunId,
      unitKey: this.frameUnitKey,
      entries: [entry]
    });
    this.responseUpdate.emit({
      testRunId: this.frameTestRunId,
      unitKey: this.frameUnitKey,
      response,
      unitDataChanged: false,
      unitStateChanged: false,
      playerStateChanged: false
    });
  }

  private retireCurrentFrame(): void {
    const frame = this.frame;
    const source = frame?.contentWindow;
    if (frame && source && this.frameSessionId && !this.frameMessageOrigin) {
      this.retiredFrames.set(source, {
        sessionId: this.frameSessionId,
        testRunId: this.frameTestRunId,
        unitKey: this.frameUnitKey,
        latestResponse: this.latestResponse,
        responseTimestamps: this.frameResponseTimestamps
      });
      globalThis.window?.setTimeout(() => {
        this.retiredFrames.delete(source);
      }, 1_500);
    }
    frame?.remove();
    this.frame = null;
  }

  private readScopedResponseTimestamps(): ParticipantResponseFieldTimestamps | undefined {
    return this.responseClocks && Object.hasOwn(this.responseClocks, this.unitKey)
      ? structuredClone(this.responseClocks[this.unitKey]) : undefined;
  }

  private handleRetiredFrameNotification(
    frame: RetiredVeronaFrame,
    notification: ReturnType<typeof parseVeronaIncomingNotification>
  ): void {
    if (
      notification?.type === "vopRuntimeErrorNotification" &&
      (!notification.sessionId || notification.sessionId === frame.sessionId)
    ) {
      const { entry } = this.normalizeRuntimeError(
        notification.code,
        notification.message
      );
      this.logEntries.emit({
        testRunId: frame.testRunId,
        unitKey: frame.unitKey,
        entries: [entry]
      });
      this.responseUpdate.emit({
        testRunId: frame.testRunId,
        unitKey: frame.unitKey,
        response: frame.latestResponse,
        unitDataChanged: false,
        unitStateChanged: false,
        playerStateChanged: false
      });
      return;
    }
    if (
      !notification ||
      notification.type !== "vopStateChangedNotification" ||
      notification.sessionId !== frame.sessionId
    ) {
      return;
    }
    const logEntries: ParticipantTestLogEntryInput[] = [];
    if (notification.playerState !== undefined) {
      logEntries.push(
        ...projectVeronaPageState(notification.playerState).logEntries
      );
    }
    if (notification.unitState !== undefined) {
      logEntries.push(...projectVeronaUnitStateLogs(notification.unitState));
    }
    if (Array.isArray(notification.log)) {
      logEntries.push(...normalizeVeronaStateLogEntries(notification.log));
    }
    if (logEntries.length > 0) {
      this.logEntries.emit({
        testRunId: frame.testRunId,
        unitKey: frame.unitKey,
        entries: logEntries
      });
    }
    frame.latestResponse = mergeCapturedVeronaUnitResponse(frame.latestResponse, {
      unitState: notification.unitState,
      playerState: notification.playerState,
      captureTimestamp: Date.now(),
      storedFieldTimestamps: frame.responseTimestamps
    });
    this.responseUpdate.emit({
      testRunId: frame.testRunId,
      unitKey: frame.unitKey,
      response: frame.latestResponse,
      unitDataChanged:
        notification.unitState != null &&
        Object.prototype.hasOwnProperty.call(notification.unitState, "dataParts"),
      unitStateChanged:
        notification.unitState != null &&
        Object.keys(notification.unitState).some(key => key !== "dataParts"),
      playerStateChanged: notification.playerState !== undefined
    });
  }

  private normalizeRuntimeError(
    codeValue: unknown,
    messageValue: unknown
  ): {
    code: string;
    message: string;
    entry: ParticipantTestLogEntryInput;
  } {
    const code =
      typeof codeValue === "string" && codeValue.trim()
        ? codeValue.trim().slice(0, 180)
        : "runtime-error";
    const message =
      typeof messageValue === "string"
        ? messageValue.slice(0, 32_768)
        : "";
    return {
      code,
      message,
      entry: {
        key: `Runtime Error: ${typeof codeValue === "string"
          ? codeValue.slice(0, 180)
          : codeValue === undefined ? "undefined" : code}`,
        timeStamp: Date.now(),
        content: message
      }
    };
  }

  private scheduleFocusLog(playerHasFocus?: boolean): void {
    if (this.status !== "running") {
      return;
    }
    if (playerHasFocus !== undefined) {
      this.pendingPlayerHasFocus = playerHasFocus;
    }
    this.clearFocusLogTimeout(false);
    this.focusLogTimeout = setTimeout(() => {
      this.focusLogTimeout = null;
      const hasApplicationFocus =
        this.pendingPlayerHasFocus === true ||
        (!document.hidden && document.hasFocus());
      this.pendingPlayerHasFocus = undefined;
      const content = hasApplicationFocus ? "HAS" : "HAS_NOT";
      if (content === this.lastFocusLogContent) {
        return;
      }
      this.lastFocusLogContent = content;
      this.testLogEntries.emit([{
        key: "FOCUS",
        timeStamp: Date.now(),
        content
      }]);
    }, 500);
  }

  private fail(message: string, {
    description = message,
    title,
    systemCheckMessage = message
  }: { description?: string; title?: string; systemCheckMessage?: string } = {}): void {
    this.systemCheckStateRequest?.finish(null);
    this.clearReadyTimeout();
    this.clearScheduledFrames();
    this.status = "error";
    this.errorMessage = message;
    this.systemCheckErrorMessage = systemCheckMessage;
    if (this.originalSystemCheckUi) this.viewStateChange.emit();
    if (!this.controllerErrorLoggedForFrame) {
      this.controllerErrorLoggedForFrame = true;
      this.controllerRecoveryTestRunId = this.frameTestRunId;
      try {
        globalThis.window?.sessionStorage.setItem(
          controllerRecoveryStorageKey,
          this.frameTestRunId
        );
      } catch {
        // Recovery logging still works for an in-page Player reload.
      }
      this.testLogEntries.emit([{
        key: "CONTROLLER",
        timeStamp: Date.now(),
        content: "ERROR"
      }]);
      this.controllerError.emit({
        testRunId: this.frameTestRunId,
        unitKey: this.frameUnitKey,
        message,
        title,
        description,
        timestamp: Date.now(),
        details: new Error(message).stack
      });
    }
  }

  private hasPendingControllerRecovery(): boolean {
    let persistedTestRunId = "";
    try {
      persistedTestRunId =
        globalThis.window?.sessionStorage.getItem(
          controllerRecoveryStorageKey
        ) ?? "";
      if (persistedTestRunId === this.frameTestRunId) {
        globalThis.window?.sessionStorage.removeItem(
          controllerRecoveryStorageKey
        );
      }
    } catch {
      // Session storage can be unavailable under restrictive browser policies.
    }
    return (
      this.controllerRecoveryTestRunId === this.frameTestRunId ||
      persistedTestRunId === this.frameTestRunId
    );
  }

  private clearReadyTimeout(): void {
    if (this.readyTimeout) {
      clearTimeout(this.readyTimeout);
      this.readyTimeout = null;
    }
  }

  private clearScheduledFrames(): void {
    this.mountGeneration += 1;
    if (this.mountFrameRequest != null) {
      globalThis.window?.cancelAnimationFrame(this.mountFrameRequest);
      this.mountFrameRequest = null;
    }
    if (this.startPlayerRequest != null) {
      globalThis.window?.cancelAnimationFrame(this.startPlayerRequest);
      this.startPlayerRequest = null;
    }
  }

  private clearFocusLogTimeout(clearPendingState = true): void {
    if (this.focusLogTimeout) {
      clearTimeout(this.focusLogTimeout);
      this.focusLogTimeout = null;
    }
    if (clearPendingState) {
      this.pendingPlayerHasFocus = undefined;
    }
  }
}

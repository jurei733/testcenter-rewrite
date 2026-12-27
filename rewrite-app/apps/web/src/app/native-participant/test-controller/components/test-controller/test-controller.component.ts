import {ScrollableLabelDirective} from '../../../scrollable-label.directive';
import {ToastContainerComponent} from '../../../shared/components/toast/toast-container.component';
import {AsyncPipe,NgIf} from '@angular/common';
import {RouterOutlet} from '@angular/router';
import {MatButton,MatIconButton} from '@angular/material/button';
import {MatMenu,MatMenuTrigger} from '@angular/material/menu';
import {MatTooltip} from '@angular/material/tooltip';
import {MatSidenav,MatSidenavContainer,MatSidenavContent} from '@angular/material/sidenav';
import {NativeMonitorIconComponent} from '../../../../native-monitor/native-monitor-icon.component';
import {NativeRunOutletDirective} from '../../../native-run-outlet.directive';
import {UnitMenuComponent} from '../unit-menu/unit-menu.component';
import {NavigationComponent} from '../navigation/navigation.component';
import {DebugPaneComponent} from '../debug-pane/debug-pane.component';
import {LoadingProgressComponent} from '../../../shared/components/loading-progress/loading-progress.component';
import {NATIVE_PRODUCTION} from '../../../native-tokens';
import {NATIVE_RUN_TEST_ID} from '../../../native-tokens';
import {NativeTerminalCompletionService} from '../../../native-terminal-completion.service';
import {NativeHttpClient} from '../../../native-http-client';
import { ActivatedRoute } from '@angular/router';
import {
  afterRenderEffect, Component, ElementRef, ErrorHandler, Inject, inject, type OnDestroy, type OnInit,
  signal, type TemplateRef, ViewChild, viewChild
} from '@angular/core';
import { combineLatest, Observable, Subscription } from 'rxjs';
import {
  debounceTime, distinctUntilChanged, filter, map
} from 'rxjs/operators';
import { NativeOwnedDialog as MatDialog } from '../../../native-owned-overlays';
import { NativeOwnedSnackBar as MatSnackBar } from '../../../native-owned-overlays';
import { HeaderService } from '../../../shared/services/header.service';
import {
  CustomtextService, MainDataService, BackendService as SharedBackendService
} from '../../../shared/shared.module';
import {
  type Command, MaxTimerEvent, type NavControlContext, type NavigationState, type Unit,
  UnitNavigationTarget, type WindowFocusState
} from '../../interfaces/test-controller.interfaces';
import { BackendService } from '../../services/backend.service';
import { TestControllerService } from '../../services/test-controller.service';
import { CommandService } from '../../services/command.service';
import { TestLoaderService } from '../../services/test-loader.service';
import { TimerData } from '../../classes/test-controller.classes';
import { MissingBookletError } from '../../classes/missing-booklet-error.class';
import { ReviewPanelComponent } from '../review-panel/review-panel.component';
import { PageService } from '../../services/page.service';
import { VeronaAPIService } from '../../services/verona-api.service';
import { MessageService } from '../../../shared/services/message.service';
import { CalculatorPeekComponent } from '../calculator-peek/calculator-peek.component';
import { WidgetRuntimeService } from '../../services/widget-runtime.service';
import { ToolbarWidgetService } from '../../services/toolbar-widget.service';

@Component({
  templateUrl: './test-controller.component.html',
  host: {role: 'main'},
  styleUrls: ['./test-controller.component.css'],
  standalone: true,
  imports:[ScrollableLabelDirective,CalculatorPeekComponent,ToastContainerComponent,AsyncPipe,NgIf,RouterOutlet,NativeRunOutletDirective,MatButton,MatIconButton,MatMenu,MatMenuTrigger,MatTooltip,MatSidenav,MatSidenavContainer,MatSidenavContent,NativeMonitorIconComponent,UnitMenuComponent,NavigationComponent,DebugPaneComponent,LoadingProgressComponent,ReviewPanelComponent],
  providers: [WidgetRuntimeService, ToolbarWidgetService]
})
export class TestControllerComponent implements OnInit, OnDestroy {
  private readonly nativeHttp=inject(NativeHttpClient);
  private readonly runErrors = inject(ErrorHandler);
  private readonly terminalCompletions=inject(NativeTerminalCompletionService);
  private readonly ownedTestId=inject(NATIVE_RUN_TEST_ID);
  private initializationTimer:ReturnType<typeof setTimeout>|undefined;
  @ViewChild(ReviewPanelComponent) reviewComponent?: ReviewPanelComponent;
  @ViewChild('reviewTrigger', {read: ElementRef}) private reviewTrigger?: ElementRef<HTMLButtonElement>;
  @ViewChild('fullscreenPrompt', { static: true }) private fullscreenPrompt!: TemplateRef<unknown>;
  protected readonly fullscreenPromptText$ = this.cts.getCustomText$('booklet_requestFullscreen');

  private subscriptions: { [key: string]: Subscription | null } = {
    errorReporting: null,
    testStatus: null,
    routing: null,
    appWindowHasFocus: null,
    appFocus: null,
    command: null,
    maxTimer: null,
    connectionStatus: null
  };

  timerValue: TimerData | null = null;

  debugPane = false;
  sideNavContent: 'unit-menu' | 'review-form' = 'unit-menu';
  protected readonly shortDrawer = signal(false);
  private readonly drawerHost = viewChild.required(MatSidenavContainer, {read: ElementRef});
  private reviewOpening?: ReturnType<MatSidenav['open']>;

  protected openReview(drawer: MatSidenav): void {
    this.sideNavContent = 'review-form';
    // A new panel initializes its own form and list. Reset an existing
    // panel synchronously, before the next unit can receive any input.
    this.reviewComponent?.onOpen();
    this.reviewOpening = drawer.open();
  }

  protected async closeReview(drawer: MatSidenav): Promise<void> {
    // Saving can finish before the first frame of the opening transition.
    // Reversing it then can leave a closed drawer visible and focusable.
    const opening = this.reviewOpening;
    await opening;
    if (opening === this.reviewOpening && this.sideNavContent === 'review-form' && drawer.opened) {
      await drawer.close();
    }
  }

  protected focusReview(drawer: MatSidenav): void {
    // Material normally applies initial focus after the transition, even
    // when the user has already started typing in a different control.
    const trigger = this.reviewTrigger?.nativeElement;
    if (!drawer.opened || !trigger || this.sideNavContent !== 'review-form') return;
    const doc = trigger.ownerDocument;
    if (doc.activeElement === trigger || doc.activeElement === doc.body) {
      this.reviewComponent?.focusInitialField();
    }
  }

  protected restoreReviewFocus(drawer: MatSidenav): void {
    const trigger = this.reviewTrigger?.nativeElement;
    if (drawer.opened || !trigger || this.sideNavContent !== 'review-form') return;
    const doc = trigger.ownerDocument;
    if (doc.activeElement === doc.body || this.reviewComponent?.containsFocus()) {
      trigger.focus({preventScroll: true});
    }
  }

  currentUnit: Unit | null = null;
  toolbarUnitLabel = '';

  unitNavContext: NavControlContext = {
    labelMode: 'INDEX',
    label: '',
    currentIndex: 0,
    maxIndex: 0
  };

  pageNavContext: NavControlContext = {
    labelMode: 'INDEX',
    label: '',
    currentIndex: 0,
    maxIndex: 0
  };

  public isProductionMode=inject(NATIVE_PRODUCTION);
  constructor(public mainDataService: MainDataService,
              public tcs: TestControllerService,
              private bs: BackendService,
              private sharedBs: SharedBackendService,
              private snackBar: MatSnackBar,
              private route: ActivatedRoute,
              private cts: CustomtextService,
              public cmd: CommandService,
              private tls: TestLoaderService,
              public dialog: MatDialog,
              private headerService: HeaderService,
              public pageService: PageService,
              private apiService: VeronaAPIService,
              private messageService: MessageService, public toolbarWidgets: ToolbarWidgetService) {
    // The form fits in the Player area only if its header and action row
    // leave room for the multiline input. Measure that area even while
    // the drawer covers the viewport, so resizing cannot cause a loop.
    afterRenderEffect(onCleanup => {
      const observer = new ResizeObserver(([{contentRect}]) => {
        // On narrow screens Edit wraps both the heading and the extra
        // delete action. Leave room for a five-line field above a notice.
        const minimumHeight = contentRect.width < 480 ? 380 : 300;
        this.shortDrawer.set(contentRect.height < minimumHeight);
      });
      observer.observe(this.drawerHost().nativeElement);
      onCleanup(() => observer.disconnect());
    });
  }

  // Whether there is currently nothing ready to show to the testee yet: either the test itself is
  // still (re)loading, or - once routed to a unit - that unit's own block resources are still
  // loading (see TestControllerService.unitContentReady$). Drives both the shared loading overlay
  // in the template below and hiding the navigation controls (which would otherwise reference
  // not-yet-populated navigation state) until there is something to navigate.
  readonly isLoading$: Observable<boolean> = combineLatest([this.tcs.state$, this.tcs.unitContentReady$]).pipe(
    map(([state, unitContentReady]) => state === 'LOADING' || (state === 'RUNNING' && !unitContentReady))
  );

  private unregisterConnectionLoss?: () => void;

  ngOnInit(): void {
    this.unregisterConnectionLoss = this.nativeHttp.onConnectionLoss(this.canReportConnectionLoss);
    this.initializationTimer=setTimeout(() => {
      if(!this.nativeHttp.isCurrent)return;
      this.mainDataService.clearErrorBuffer();
      this.subscriptions.errorReporting = this.mainDataService.appError$
        .pipe(filter(e => !!e))
        .subscribe(() => this.tcs.errorOut());

      this.subscriptions.testStatus = this.tcs.state$
        .pipe(distinctUntilChanged())
        .subscribe(status => this.tcs.addToTestStateBuffer('CONTROLLER', status));

      this.subscriptions.appWindowHasFocus = this.mainDataService.appWindowHasFocus$
        .subscribe(hasFocus => {
          this.tcs.windowFocusState$.next(hasFocus ? 'HOST' : 'UNKNOWN');
        });

      this.subscriptions.command = this.cmd.command$
        .pipe(
          distinctUntilChanged((command1: Command, command2: Command): boolean => (command1.id === command2.id))
        )
        .subscribe((command: Command) => {
          const completion=command.keyword.toLowerCase()==='terminate'?
            this.terminalCompletions.begin(this.ownedTestId,CommandService.commandToString(command),this.nativeHttp.retainTestJournal()):undefined;
          this.handleCommand(command.keyword, command.arguments,typeof command.id==='string'?command.id:undefined)
            .then(() => {
              if(completion)return completion.complete();
              this.bs.addTestLog(this.tcs.testId, [{
                key: 'command executed',
                timeStamp: Date.now(),
                content: CommandService.commandToString(command)
              }]);
            }).catch(error=>{
              completion?.cancel();
              throw this.nativeHttp.ownError(error&&typeof error==='object'?error:new Error(String(error)));
            });
        });

      this.subscriptions.routing = this.route.params
        .subscribe(async params => {
          if(!this.nativeHttp.isCurrent||params.t!==this.ownedTestId)return;
          this.tcs.testId = params.t;
          try {
            await this.tls.loadTest();
            if(!this.nativeHttp.isCurrent)return;
            // set all visual flags from booklet configs
            this.showGlobalBack = this.deriveGlobalBack();
            this.showGlobalForward = this.deriveGlobalForward();
          } catch (err) {
            if(!this.nativeHttp.isCurrent)return;
            if (err instanceof MissingBookletError) { // this happens when loading was aborted.
              // eslint-disable-next-line no-console
              console.error(err); // don't swallow error entirely for the case, rootTestlet is missing in loading
              return;
            }
            // RxJS does not observe an async subscriber's rejected promise.
            // The run handler also owns parser errors raised after a successful GET.
            this.runErrors.handleError(err);
            return;
          }
          this.startAppFocusLogging();
          this.startConnectionStatusLogging();
          if (this.tcs.booklet?.config.ask_for_fullscreen !== 'OFF') {
            this.requestFullScreen();
          }
        });

      this.subscriptions.maxTimer = this.tcs.timers$
        .subscribe(maxTimerEvent => this.handleTimer(maxTimerEvent));

      if (!this.isProductionMode) {
        this.debugPane = !!localStorage.getItem('tc-debug');
      }

      this.tcs.currentUnitSequenceId$.subscribe(() => {
        this.currentUnit = this.tcs.currentUnit;
        const unitLabel = this.currentUnit?.label || '';
        const unitLabelShort = this.currentUnit?.labelShort || unitLabel;
        this.toolbarUnitLabel = (this.tcs.booklet?.config.toolbar_unit_label === 'LABEL_SHORT') ?
          unitLabelShort :
          unitLabel;

        let navbarUnitLabel = unitLabel;
        if (this.tcs.booklet?.config.navbar_unit_label === 'INDEX') navbarUnitLabel = 'Aufgabe';
        if (this.tcs.booklet?.config.navbar_unit_label === 'LABEL_SHORT') navbarUnitLabel = unitLabelShort;
        this.unitNavContext = {
          labelMode: (this.tcs.booklet?.config.navbar_unit_label === 'INDEX') ? 'INDEX' : 'LABEL',
          readonly: (this.tcs.booklet?.config.navbar_unit_controls_hidden === 'TRUE'),
          label: navbarUnitLabel,
          currentIndex: this.tcs.currentUnitSequenceId - 1,
          maxIndex: Object.keys(this.tcs.units).length
        };

        if (this.tcs.booklet?.config.header_hidden === 'TRUE') {
          this.headerService.isHeaderHidden = true;
        } else {
          switch (this.tcs.booklet?.config.header_content) {
          case 'NONE':
            this.headerService.title = '';
            break;
          case 'BLOCK_LABEL':
            this.headerService.title = this.currentUnit?.parent.label;
            break;
          case 'BOOKLET_LABEL':
            this.headerService.title = this.tcs.booklet?.metadata.label;
            break;
          case 'UNIT_LABEL':
            this.headerService.title = unitLabel;
            break;
          case 'UNIT_LABEL_SHORT':
            this.headerService.title = unitLabelShort;
            break;
          // no default
          }
        }
      });
      this.tcs.navigation$.subscribe((nav: NavigationState) => {
        this.unitNavContext.isBackwardAllowed = nav.directions.backward !== 'no';
        this.unitNavContext.isForwardAllowed = nav.directions.forward !== 'no';
      });
      this.pageService.pagesUpdated.subscribe(() => {
        this.pageNavContext = {
          labelMode: this.tcs.booklet?.config.navbar_page_label || 'INDEX',
          readonly: (this.tcs.booklet?.config.navbar_page_controls_hidden === 'TRUE'),
          label: (this.tcs.booklet?.config.navbar_page_label === 'LABEL') ?
            this.pageService.getCurrentPage()?.label || '' :
            'Teilaufgabe',
          currentIndex: this.pageService.currentPageIndex,
          maxIndex: this.pageService.pages.length,
          isForwardAllowed: !this.pageService.isLastPage(),
          isBackwardAllowed: !this.pageService.isFirstPage()
        };
      });
    });
  }

  private readonly reloadScope = new AbortController();
  private reloading = false;

  async reload(): Promise<void> {
    const channel = this.apiService.channel;
    const player = channel.ownedLease();
    const current = () => this.nativeHttp.isCurrent && !this.reloadScope.signal.aborted
      && this.tcs.testId === this.ownedTestId && channel.ownedLease() === player;
    if (this.reloading || !current()) return;
    this.reloading = true;
    const release = channel.hold();
    try {
      const refresh = this.sharedBs.refreshShell(this.reloadScope.signal);
      const reported = channel.prepareUnitMove();
      if (reported && !await reported) return;
      if (!current()) return;
      // Include responses from the last focused field before the page goes
      // away. A new task, expired session or failed local write cancels this
      // request, so a late reply cannot reload somebody else's test.
      await Promise.all([refresh, this.tcs.closeAllBuffers('reload', 'saved')]);
      if (current() && !this.nativeHttp.hasUnsecuredUnitWrites) window.location.reload();
    } catch (error) {
      if (current()) this.runErrors.handleError(error);
    } finally {
      release();
      this.reloading = false;
    }
  }

  private startAppFocusLogging() {
    if (!this.tcs.testMode.saveResponses) {
      return;
    }
    if (this.subscriptions.appFocus !== null) {
      this.subscriptions.appFocus.unsubscribe();
    }
    this.subscriptions.appFocus = this.tcs.windowFocusState$.pipe(
      debounceTime(500)
    ).subscribe((newState: WindowFocusState) => {
      if (['ERROR', 'TERMINATED'].includes(this.tcs.state$.getValue())) {
        return;
      }
      if (newState === 'UNKNOWN') {
        this.tcs.addToTestStateBuffer('FOCUS', 'HAS_NOT');
      } else {
        this.tcs.addToTestStateBuffer('FOCUS', 'HAS');
      }
    });
  }

  private startConnectionStatusLogging() {
    const status = this.tcs.testMode.receiveRemoteCommands
      ? this.nativeHttp.afterConnectionRecovery(this.cmd.connectionStatus$)
      : this.cmd.connectionStatus$;
    this.subscriptions.connectionStatus = status
      .pipe(
        map(status => status === 'ws-online'),
        distinctUntilChanged()
      )
      .subscribe(isWsConnected => {
        if (this.tcs.terminalSave$) return;
        this.tcs.addToTestStateBuffer('CONNECTION', isWsConnected ? 'WEBSOCKET' : 'POLLING');
      });
  }

  handleCommand(commandName: string, params: string[], commandId?: string): Promise<boolean> {
    switch (commandName.toLowerCase()) {
      case 'debug':
        return this.toggleDebugPane(params);
      case 'pause':
        return this.tcs.pause();
      case 'resume':
        return this.tcs.resume();
      case 'terminate':
        return this.tcs.terminateTest('BOOKLETLOCKEDbyOPERATOR', true, params.indexOf('lock') > -1,
          this.messageService.terminalRuntimeError());
      case 'goto':
        return this.tcs.executeGotoCommand(params,commandId);
      default:
        return Promise.reject();
    }
  }

  private toggleDebugPane(params: string[]): Promise<boolean> {
    this.debugPane = params.length === 0 || params[0].toLowerCase() !== 'off';
    if (this.debugPane) {
      localStorage.setItem('tc-debug', '["main"]');
    } else {
      localStorage.removeItem('tc-debug');
    }
    return Promise.resolve(true);
  }

  private async handleTimer(timer: TimerData): Promise<boolean> {
    switch (timer.type) {
      case MaxTimerEvent.STARTED:
        if (this.tcs.shouldShowConfirmationUI()) {
          this.snackBar.open(this.cts.getCustomText('booklet_msgTimerStarted') + timer.timeLeftMinString, '', {
            duration: 5000,
            panelClass: ['snackbar-time-started']
          });
        }
        this.timerValue = timer;
        this.tcs.timers[timer.id] = timer.timeLeftSeconds / 60;
        this.tcs.addToTestStateBuffer('TESTLETS_TIMELEFT', JSON.stringify(this.tcs.timers));
        return true;
      case MaxTimerEvent.ENDED:
        if (this.tcs.shouldShowConfirmationUI()) {
          this.snackBar.open(this.cts.getCustomText('booklet_msgTimeOver'), '', {
            duration: 5000,
            panelClass: ['snackbar-time-ended']
          });
        }
        this.tcs.timers[timer.id] = 0;
        this.tcs.addToTestStateBuffer('TESTLETS_TIMELEFT', JSON.stringify(this.tcs.timers));
        this.timerValue = null;
        if (this.tcs.testMode.forceTimeRestrictions) {
          const timedTestlet = this.tcs.testlets[timer.id];
          if (timedTestlet) {
            this.tcs.updateSingleLock(timedTestlet, 'time', true);
          }
          // Resolve the destination after the whole timed subtree is locked.
          // The previous unit can be the only accessible one left.
          const {targets} = this.tcs.getNavigationState(this.tcs.currentUnitSequenceId);
          if (targets.next !== null) return this.tcs.setUnitNavigationRequest(UnitNavigationTarget.NEXT, true);
          if (targets.previous !== null) return this.tcs.setUnitNavigationRequest(UnitNavigationTarget.PREVIOUS, true);
          return this.tcs.setUnitNavigationRequest(UnitNavigationTarget.END, true);
        }
        return true;
      case MaxTimerEvent.CANCELLED:
        if (this.tcs.shouldShowConfirmationUI()) {
          this.snackBar.open(this.cts.getCustomText('booklet_msgTimerCancelled'), '', {
            duration: 5000,
            panelClass: ['snackbar-time-canceled']
          });
        }
        this.tcs.timers[timer.id] = 0;
        this.tcs.addToTestStateBuffer('TESTLETS_TIMELEFT', JSON.stringify(this.tcs.timers));
        this.timerValue = null;
        if (this.tcs.testMode.forceTimeRestrictions) {
          const timedTestlet = this.tcs.testlets[timer.id];
          if (timedTestlet) {
            this.tcs.updateSingleLock(timedTestlet, 'time', true);
          }
        }
        return true;
      case MaxTimerEvent.INTERRUPTED:
        this.timerValue = null;
        return true;
      case MaxTimerEvent.STEP: {
        this.timerValue = timer;
        this.tcs.timers[timer.id] = timer.timeLeftSeconds / 60;
        if ((timer.timeLeftSeconds % 15) === 0) {
          this.tcs.addToTestStateBuffer('TESTLETS_TIMELEFT', JSON.stringify(this.tcs.timers), true);
        }
        const displayedMinutes = timer.displayedSeconds / 60;
        if (this.tcs.timerWarningPoints.includes(displayedMinutes) && this.tcs.shouldShowConfirmationUI()) {
          const text = this.cts.getCustomText('booklet_msgSoonTimeOver').replace('%s', displayedMinutes.toString(10));
          this.snackBar.open(text, '', {
            duration: 5000,
            panelClass: ['snackbar-timerWarning']
          });
        }
        return true;
      }
      default:
        return true;
    }
  }

  ngOnDestroy(): void {
    this.reloadScope.abort();
    this.unregisterConnectionLoss?.();
    if(this.initializationTimer!==undefined)clearTimeout(this.initializationTimer);
    Object.keys(this.subscriptions)
      .filter(subscriptionKey => this.subscriptions[subscriptionKey])
      .forEach(subscriptionKey => {
        this.subscriptions[subscriptionKey]?.unsubscribe();
        this.subscriptions[subscriptionKey] = null;
      });
    if (this.mainDataService.isFullScreen) {
      void this.exitFullScreen();
    }
    this.headerService.isHeaderHidden = false;
  }

  private readonly canReportConnectionLoss = (): boolean =>
    this.nativeHttp.isCurrent && this.tcs.testId === this.ownedTestId &&
    this.tcs.testMode.saveResponses && this.cmd.connectionStatus$.getValue() !== 'ws-online';

  private async enterFullScreen(): Promise<string | undefined> {
    if (!this.nativeHttp.isCurrent || this.mainDataService.isFullScreen) {
      return;
    }
    const root = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    const request = typeof root?.requestFullscreen === 'function' ? root.requestFullscreen : root?.webkitRequestFullscreen;
    if (typeof request !== 'function') {
      return 'Vollbild ist in diesem Browser nicht verfügbar. Du kannst im aktuellen Fenster weiterarbeiten.';
    }
    try {
      await request.call(root);
    } catch {
      return 'Vollbild konnte nicht gestartet werden. Du kannst im aktuellen Fenster weiterarbeiten.';
    }
  }

  private async exitFullScreen(): Promise<boolean> {
    const fullscreenDocument = document as Document & { webkitExitFullscreen?: () => Promise<void> | void };
    const exit = document.fullscreenElement && typeof document.exitFullscreen === 'function' ?
      document.exitFullscreen : fullscreenDocument.webkitExitFullscreen;
    if (typeof exit !== 'function') {
      return false;
    }
    try {
      await exit.call(document);
      return true;
    } catch {
      return false;
    }
  }

  private async showFullScreenFeedback(attempt: Promise<string | undefined>): Promise<void> {
    const message = await attempt;
    if (message) this.messageService.showSnackbar(message);
  }

  async toggleFullScreen(): Promise<void> {
    if (!this.nativeHttp.isCurrent) return;
    if (!this.mainDataService.isFullScreen) {
      await this.showFullScreenFeedback(this.enterFullScreen());
    } else if (!await this.exitFullScreen()) {
      this.messageService.showSnackbar('Vollbild konnte nicht beendet werden. Verwende dafür die Vollbildsteuerung des Browsers.');
    }
  }

  private requestFullScreen(): void {
    if (!this.nativeHttp.isCurrent || this.mainDataService.isFullScreen) {
      return;
    }

    const channel = this.apiService.channel;
    const lease = channel.ownedLease();
    let attempt: Promise<string | undefined> | undefined;
    this.messageService.showConfirmDialog({
      title: 'Vollbild',
      contentTemplate: this.fullscreenPrompt,
      confirmText: 'Ja',
      cancelText: 'Nein',
      onConfirm: () => {
        // The browser call needs the activation from the confirm button.
        if (!lease || channel.isCurrent(lease)) attempt ??= this.enterFullScreen();
      }
    }).subscribe((confirmed: boolean) => {
      // Announce the failure after the dialog releases the background live region.
      if (confirmed && attempt) void this.showFullScreenFeedback(attempt);
    });
  }

  gotoNextPage(): void {
    if (this.pageService.isLastPage()) {
      if (this.tcs.shouldShowConfirmationUI()) this.messageService.showSnackbar('Bereits auf der letzten Seite');
      return;
    }
    this.gotoPage(this.pageService.currentPageIndex += 1);
  }

  gotoPreviousPage(): void {
    if (this.pageService.isFirstPage()) {
      if (this.tcs.shouldShowConfirmationUI()) this.messageService.showSnackbar('Bereits auf der ersten Seite');
      return;
    }
    this.gotoPage(this.pageService.currentPageIndex -= 1);
  }

  gotoPage(targetPageIndex: number): void {
    this.pageService.setCurrentPage(targetPageIndex);
    this.apiService.sendPageNav(this.tcs.currentUnit?.alias,
      this.pageService.pages[this.pageService.currentPageIndex].id);
  }

  protected readonly unitNavigationTarget = UnitNavigationTarget;

  protected showGlobalBack = false;
  protected deriveGlobalBack(): boolean {
    const mode = this.tcs.booklet?.config.navbar_backward_button;

    switch (mode) {
      case 'DYNAMIC':
      case 'UNITS':
      case 'PAGES':
        return true;
      case 'HIDDEN':
      case undefined:
      default:
        return false;
    }
  }

  protected showGlobalForward: boolean = false;
  protected deriveGlobalForward(): boolean {
    const mode = this.tcs.booklet?.config.navbar_forward_button;

    switch (mode) {
      case 'DYNAMIC':
      case 'UNITS':
      case 'PAGES':
        return true;
      case 'HIDDEN':
      case undefined:
      default:
        return false;
    }
  }

  protected onNavBack() {
    const mode = this.tcs.booklet?.config?.navbar_backward_button;
    if (mode === 'UNITS' || (mode === 'DYNAMIC' && this.pageService.isFirstPage())) {
      this.tcs.setUnitNavigationRequest(UnitNavigationTarget.PREVIOUS);
    } else {
      this.gotoPreviousPage();
    }
  }

  protected onNavForward() {
    const mode = this.tcs.booklet?.config?.navbar_forward_button;
    if (mode === 'UNITS' || (mode === 'DYNAMIC' && this.pageService.isLastPage())) {
      this.tcs.setUnitNavigationRequest(UnitNavigationTarget.NEXT);
    } else {
      this.gotoNextPage();
    }
  }
}

import type {NativePlayerLease} from '../../../native-player-channel';
import {parseVeronaIncomingNotification, resolveVeronaNavigationRequest} from '@testcenter-rewrite-app/contracts';
import { prepareNativePlayerDocument, type PreparedNativePlayerDocument } from '../../../native-player-html';
import {NATIVE_FILE_SERVER_URL} from '../../../native-tokens';
import { merge, Subscription } from 'rxjs';
import {
  Component, type OnInit, type OnDestroy, ViewChild, ElementRef, Inject
, inject } from '@angular/core';
import { AsyncPipe, NgIf } from '@angular/common';
import {MatCard,MatCardHeader,MatCardTitle,MatCardSubtitle} from '@angular/material/card';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { distinctUntilChanged, map, withLatestFrom } from 'rxjs/operators';
import { CustomtextPipe, CustomtextService, MainDataService } from '../../../shared/shared.module';
import { AppError, type AuthData, type CodeInputType } from '../../../app.interfaces';
import { ThemeService } from '../../../shared/services/theme.service';
import { CodeInputComponent } from '../../../shared/components/code-input/code-input.component';
import { blockInputMode } from '../../../shared/components/code-input/code-keypad';
import { TestControllerService } from '../../services/test-controller.service';
import { BackendService } from '../../services/backend.service';
import { type NavigationState, type Unit, type UnitEntryNavigation, isEqualNavigation } from '../../interfaces/test-controller.interfaces';
import {
  isVeronaNavigationTarget, type SharedParameter,
  type VeronaNavigationDeniedReason,
  type VeronaPlayerConfig,
  VeronaPlayerRuntimeErrorCodes,
  type VeronaUnitState,
  type VopRuntimeErrorNotification,
  type VopStartCommand,
  type VopStateChangedNotification
} from '../../interfaces/verona.interfaces';
import { PageService } from '../../services/page.service';
import { VeronaAPIService } from '../../services/verona-api.service';
import { MessageService } from '../../../shared/services/message.service';
import { WidgetDeliveryService } from '../../services/widget-delivery.service';
import { WidgetRuntimeService } from '../../services/widget-runtime.service';
import type { VopWidgetCall, VopWidgetReturn } from '../../interfaces/widget.interfaces';
import { parseVopWidgetCall } from '../../util/widget-message.util';
import { getWidgetTitle, getWidgetWindowSize } from '../../util/widget-model.util';

@Component({
  templateUrl: './unithost.component.html',
  imports: [
    AsyncPipe,
    MatCard,MatCardHeader,MatCardTitle,MatCardSubtitle,
    CustomtextPipe,
    FormsModule,
    NgIf,
    CodeInputComponent
  ],
  styleUrls: ['./unithost.component.css']
})

export class UnithostComponent implements OnInit, OnDestroy {
  @ViewChild('iframeHost') private iFrameHostElement!: ElementRef;
  private iFrameItemplayer: HTMLIFrameElement | null = null;
  private subscriptions: { [tag: string ]: Subscription } = {};
  private destroyed=false;
  private unitEntry=0;
  private gotoCommandId:string|undefined;
  private changedUnit=false;
  private waitForReopenedTimer = false;
  private replayLoadingOnMount = false;
  private ownsGoto?: () => boolean;
  private refreshTimer?: () => boolean;
  private playerLease:NativePlayerLease|undefined;
  private initialization:ReturnType<typeof setTimeout>|undefined;
  clearCode: string = '';

  private loginInputMode: CodeInputType = 'text-field';
  private loginInputLength: number | undefined;
  codeInputErrorText: string = '';

  private get releaseWord(): string | undefined {
    return this.tcs.currentUnit?.parent.locked?.through.restrictions.codeToEnter?.code;
  }

  get codeInputLength(): number | undefined {
    // The keypad submits on its last slot. IQB booklet TC-2c needs three
    // symbols even though the login is configured for four.
    return this.releaseWord?.length || this.loginInputLength;
  }

  get codeInputMode(): CodeInputType {
    const word = this.releaseWord;
    return word ? blockInputMode(this.loginInputMode, this.loginInputLength, word) : this.loginInputMode;
  }

  private readonly fileServerUrl=inject(NATIVE_FILE_SERVER_URL);
  private readonly router=inject(Router);
  constructor(public tcs: TestControllerService, private mds: MainDataService, private pageService: PageService,
              private apiService: VeronaAPIService,

              public themeService: ThemeService,
              private messageService: MessageService,
              private bs: BackendService, private route: ActivatedRoute,
              private cts: CustomtextService,
              private widgetDelivery: WidgetDeliveryService,
              private widgetRuntime: WidgetRuntimeService) { }

  ngOnInit(): void {
    this.iFrameItemplayer = null;
    this.initialization=setTimeout(() => {
      if(this.destroyed||!this.mds.http.isCurrent)return;
      this.subscriptions.postMessage = this.mds.postMessage$
        .subscribe(messageEvent => {void this.handleIncomingMessage(messageEvent);});
      this.subscriptions.routing = merge(
        this.route.queryParamMap.pipe(map(() => true)),
        this.route.paramMap.pipe(map(() => false))
      ).pipe(
        map(queryReload => ({ snapshot: this.route.snapshot, queryReload })),
        distinctUntilChanged((previous, current) => previous.snapshot === current.snapshot)
      ).subscribe(({ snapshot, queryReload }) => this.open(Number(snapshot.paramMap.get('u')), queryReload));
      this.subscriptions.navigationDenial = this.tcs.navigationDenial$
        .subscribe(navigationDenial => this.handleNavigationDenial(navigationDenial));
      this.subscriptions.conditionsEvaluated = merge(
        this.tcs.navigation$.pipe(distinctUntilChanged(isEqualNavigation)),
        this.tcs.configChanged$.pipe(
          withLatestFrom(this.tcs.navigation$),
          map(([, navigationState]) => navigationState)
        )
      )
        .subscribe(navigationState => this.updatePlayerConfig(navigationState));
    });
    const authData = this.mds.getAuthData();
    this.loginInputMode = authData?.viewSettings.codeInput?.type || 'text-field';
    this.loginInputLength = authData?.viewSettings.codeInput?.length;
  }

  holdPlayer():()=>void{return this.apiService.channel.hold();}

  ngOnDestroy(): void {
    this.destroyed=true;clearTimeout(this.initialization);if(this.playerLease)this.apiService.channel.clear(this.playerLease);this.playerLease=undefined;this.iFrameItemplayer=null;
    Object.values(this.subscriptions).forEach(subscription => subscription.unsubscribe());
  }

  private async handleIncomingMessage(messageEvent: MessageEvent): Promise<void> {
    if (!this.tcs.currentUnit) {
      return;
    }
    const accepted=this.apiService.channel.receive(messageEvent);
    if(!accepted)return;
    const {message:msgData,lease}=accepted;
    const msgType=msgData['type'];

    try { switch (msgType) {
    case 'vopReadyNotification':
      if(this.apiService.channel.beginReady(lease))await this.handleReadyNotification(msgData,lease);
      break;
    case 'vopStateChangedNotification':
      this.handleStateChangedNotification(msgData as VopStateChangedNotification, lease);
      break;
    case 'vopUnitNavigationRequestedNotification':
      this.handleUnitNavigationRequestedNotification(msgData);
      break;
    case 'vopWindowFocusChangedNotification':
      this.handleWindowFocusChangedNotification(msgData);
      break;
    case 'vopRuntimeErrorNotification':
      this.handleRuntimeError(msgData as VopRuntimeErrorNotification);
      break;
    case 'vopWidgetCall':
      this.handleWidgetCall(msgData, lease);
      break;
    default:
      console.log(`processMessagePost ignored message: ${msgType}`);
      break;
    }}catch(error){
      if(!this.destroyed&&this.mds.http.isCurrent&&this.apiService.channel.isCurrent(lease)){
        this.mds.appError=error instanceof AppError?error:new AppError({type:'verona_player_runtime_error',label:'Playerfehler',description:String(error)});
      }
    }
  }

  private async handleReadyNotification(msgData: any,lease:NativePlayerLease): Promise<void> {
    const ownedUnit=this.tcs.currentUnit;
    const playerApiVersion = msgData.apiVersion || msgData.metadata?.specVersion;
    if (typeof playerApiVersion !== 'string') {
      throw new AppError({
        description: 'Player did not report its Verona version (apiVersion or metadata.specVersion)',
        label: 'Unbekannte Verona-Version',
        type: 'verona_player_runtime_error'
      });
    }
    // IQB uses the API major for compatibility. Validate the entire declaration
    // before comparing it, including an optional prerelease and build metadata.
    const match = /^([0-9]{1,3})(?:(?:\.[0-9]+){1,2}(?:-[a-z0-9-]+(?:\.[a-z0-9-]+)*)?(?:\+[a-z0-9-]+(?:\.[a-z0-9-]+)*)?)?$/i
      .exec(playerApiVersion);
    const playerApiVersionMajor = match ? Number(match[1]) : NaN;

    if (
      !Number.isInteger(playerApiVersionMajor) || this.mds.appConfig && (
        playerApiVersionMajor < this.mds.appConfig.veronaPlayerApiVersionMin ||
        playerApiVersionMajor > this.mds.appConfig.veronaPlayerApiVersionMax
      )
    ) {
      throw new AppError({
        description: `Player uses Verona ${playerApiVersion}, but this testcenter only support 
              ${this.mds.appConfig.veronaPlayerApiVersionMin} to ${this.mds.appConfig.veronaPlayerApiVersionMax}`,
        label: 'Unpassende Verona-Version',
        type: 'verona_player_runtime_error'
      });
    }

    if (!this.tcs.currentUnit) {
      throw new Error(`Could not start player, because Unit is missing (${this.tcs.currentUnitSequenceId})!`);
    }

    this.tcs.AddToUnitStateBuffer(
      this.tcs.currentUnit.sequenceId,
      [{ key: 'PLAYER', timeStamp: Date.now(), content: 'RUNNING' }]
    );

    const unitState: VeronaUnitState = {
      dataParts: this.tcs.currentUnit.dataParts
    };

    if (this.tcs.currentUnit.state.PRESENTATION_PROGRESS) {
      unitState.presentationProgress = this.tcs.currentUnit.state.PRESENTATION_PROGRESS;
    }
    if (this.tcs.currentUnit.state.RESPONSE_PROGRESS) {
      unitState.responseProgress = this.tcs.currentUnit.state.RESPONSE_PROGRESS;
    }

    // The operator cannot add a capture until this first Unit write exists.
    // Keep the normal buffer schedule and wait for its receipt before starting.
    const capture = ownedUnit?.nativeAttachmentPending && this.tcs.testMode.saveResponses;
    const navigation = await this.tcs.closeAllBuffers('handleReadyNotification', capture ? 'saved' : 'closed');
    if(this.destroyed||this.tcs.currentUnit!==ownedUnit||!this.apiService.channel.completeReady(lease))return;
    if (capture && ownedUnit && this.iFrameItemplayer) {
      ownedUnit.nativeAttachmentPending = false;
      this.iFrameItemplayer.style.visibility = '';
      this.tcs.unitContentReady$.next(true);
    }

    const msg: VopStartCommand = {
      type: 'vopStartCommand',
      sessionId: this.tcs.currentUnit.alias,
      unitDefinition: this.tcs.currentUnit.definition,
      unitDefinitionType: this.tcs.currentUnit.unitDefinitionType,
      unitState,
      playerConfig: this.getPlayerConfig(navigation, lease)
    };
    this.apiService.postMessageTarget.postMessage(msg, '*');
  }

  private handleWidgetCall(msgData: object, lease: NativePlayerLease): void {
    const player = this.iFrameItemplayer?.contentWindow;
    // Widgets post to the same window, and a replaced player may still be sending.
    if (!player || !this.apiService.channel.isCurrent(lease)) return;
    let call: VopWidgetCall;
    try {
      call = parseVopWidgetCall(msgData);
    } catch (error) {
      console.error('Invalid widget call from the player:', error, msgData);
      return;
    }

    const widget = this.widgetDelivery.findWidget(call.widgetType);
    const title = getWidgetTitle(call.widgetType, widget?.title, this.cts);
    if (!widget) {
      this.widgetRuntime.showUnavailable(title);
      return;
    }
    this.widgetRuntime.open({
      title,
      html: widget.html,
      parameters: call.parameters,
      state: call.state,
      size: getWidgetWindowSize(call.widgetType),
      // the player waits for the result
      losesWorkOnClose: true,
      onReturn: (state, saveState) => {
        if (!saveState || !this.apiService.channel.isCurrent(lease)) return;
        const widgetReturn: VopWidgetReturn = {
          type: 'vopWidgetReturn',
          sessionId: lease.nonce,
          ...(call.callId !== undefined ? { callId: call.callId } : {}),
          ...(state !== undefined ? { state } : {})
        };
        player.postMessage(widgetReturn, '*');
      }
    });
  }

  private handleStateChangedNotification(msg: VopStateChangedNotification, lease: NativePlayerLease): void {
    const unit = this.tcs.getUnit(this.tcs.unitAliasMap[msg.sessionId]);
    const playerState = msg.playerState;

    if (playerState) {
      if (unit.sequenceId === this.tcs.currentUnit?.sequenceId) {
        this.pageService.updateValidPages(playerState.validPages || [], playerState.currentPage);
      }

      if (playerState.sharedParameters) {
        this.tcs.addSharedParameters(playerState.sharedParameters);
      }

      this.tcs.AddToUnitStateBuffer(unit.sequenceId, [
        { key: 'CURRENT_PAGE_NR', timeStamp: Date.now(), content: String(playerState.currentPage) },
        { key: 'CURRENT_PAGE_ID', timeStamp: Date.now(), content: String(this.pageService.currentPageIndex) },
        { key: 'PAGE_COUNT', timeStamp: Date.now(), content: this.pageService.pages.length.toString() }
      ]);

      if (unit === this.tcs.currentUnit && lease === this.playerLease && lease.restoresAuthoredPageIds) {
        const page = this.simplePageId(playerState.currentPage);
        if (page) this.tcs.simplePlayerPages.set(unit, page);
      }
    }

    if (msg.unitState) {
      const timeStamp = Date.now();

      this.tcs.AddToUnitStateBuffer(unit.sequenceId, [
        { key: 'PRESENTATION_PROGRESS', timeStamp, content: msg.unitState.presentationProgress || '' },
        { key: 'RESPONSE_PROGRESS', timeStamp, content: msg.unitState.responseProgress || '' }
      ]);

      if (msg.unitState.dataParts) {
        // in pre-verona4-times it was not entirely clear if the stringification of the dataParts should be made
        // by the player itself ot the host. To maintain backwards-compatibility we check this here.
        Object.keys(msg.unitState.dataParts).forEach(dataPartId => {
          if (!msg.unitState || !msg.unitState.dataParts) return;
          if (typeof msg.unitState.dataParts[dataPartId] !== 'string') {
            msg.unitState.dataParts[dataPartId] = JSON.stringify(msg.unitState.dataParts[dataPartId]);
          }
        });
        this.tcs.AddToUnitStateDataPartsBuffer(
          unit.sequenceId,
          msg.unitState.dataParts,
          msg.unitState.unitStateDataType || ''
        );
      }
    }

    if (msg.log) {
      this.bs.addUnitLog(this.tcs.testId, unit.alias, unit.id, msg.log);
    }
  }

  private handleUnitNavigationRequestedNotification(msgData: unknown): void {
    const notification = parseVeronaIncomingNotification(msgData);
    if (notification?.type !== 'vopUnitNavigationRequestedNotification') return;

    const aliases = this.tcs.unitAliasMap;
    const request = resolveVeronaNavigationRequest(notification, Object.keys(aliases));
    const current = this.tcs.currentUnitSequenceId;
    if (request?.kind === 'relative') {
      const target = this.tcs.getNavigationState(current).targets[request.target];
      if (target && target !== current) {
        void this.tcs.setUnitNavigationRequest(`#${request.target}`);
        return;
      }
    } else if (request?.kind === 'absolute' && Object.hasOwn(aliases, request.unitKey)) {
      const unit = this.tcs.units[aliases[request.unitKey]];
      if (unit && unit.sequenceId !== current && !TestControllerService.unitIsInaccessible(unit)) {
        void this.tcs.setUnitNavigationRequest(String(unit.sequenceId));
        return;
      }
    }
    this.handleNavigationDenial({sourceUnitSequenceId: current, reason: []});
  }

  private handleWindowFocusChangedNotification(msgData: any): void {
    if (msgData.hasFocus) {
      this.tcs.windowFocusState$.next('PLAYER');
    } else if (document.hasFocus()) {
      this.tcs.windowFocusState$.next('HOST');
    } else {
      this.tcs.windowFocusState$.next('UNKNOWN');
    }
  }

  private handleRuntimeError(msg: VopRuntimeErrorNotification): void {
    const unit = (msg.sessionId in this.tcs.unitAliasMap) ?
      this.tcs.getUnit(this.tcs.unitAliasMap[msg.sessionId]) :
      this.tcs.currentUnit;
    if (this.tcs.testMode.saveResponses && unit) {
      this.bs.addUnitLog(
        this.tcs.testId,
        unit.alias,
        unit.id,
        [
          {
            key: `Runtime Error: ${msg.code}`,
            content: msg.message || '',
            timeStamp: Date.now()
          }
        ]
      );
    }
    // possible reactions on runtimeErrors
    const reactions: { [key: string]: (code: string, message: string) => void } = {
      raiseError: (errorCode, errorMessage) => {
        throw new AppError({
          label: 'Fehler beim Abspielen der Aufgabe',
          description: errorMessage,
          type: 'verona_player_runtime_error',
          code: VeronaPlayerRuntimeErrorCodes.indexOf(errorCode)
        });
      }
    };
    const runTimeErrorReactionMap:
    { [code in typeof VeronaPlayerRuntimeErrorCodes[number]]: keyof typeof reactions } = {
      'session-id-missing': 'raiseError',
      'unit-definition-missing': 'raiseError',
      'wrong-session-id': 'raiseError',
      'unit-definition-type-unsupported': 'raiseError',
      'unit-state-type-unsupported': 'raiseError',
      'runtime-error': 'raiseError'
    };
    reactions[runTimeErrorReactionMap[msg.code || 'runtime-error'] || 'raiseError'](msg.code || '', msg.message || '');
  }

  private open(unitSequenceId: number, queryReload: boolean): void {
    if(this.destroyed||!this.mds.http.isCurrent)return;
    if(this.playerLease)this.apiService.channel.clear(this.playerLease);this.playerLease=undefined;
    while (this.iFrameHostElement.nativeElement.hasChildNodes()) {
      this.iFrameHostElement.nativeElement.removeChild(this.iFrameHostElement.nativeElement.lastChild);
    }

    this.pageService.updateValidPages([]);
    const previous=this.tcs.currentUnit;
    this.changedUnit=!!previous&&previous.sequenceId!==unitSequenceId;
    // The first subscription can run after navigation has completed. Router
    // info is scoped to that navigation and never restored from history.
    const navigation=this.router.currentNavigation()??this.router.lastSuccessfulNavigation();
    const entry = navigation?.extras.info as UnitEntryNavigation | undefined;
    const isTarget = entry?.unitSequenceId === unitSequenceId;
    this.gotoCommandId = isTarget ? entry.commandId : undefined;
    const ownsGoto = isTarget ? entry.ownsGoto : undefined;
    this.ownsGoto = ownsGoto;
    this.refreshTimer = isTarget ? entry.refreshTimer : undefined;
    this.waitForReopenedTimer = isTarget && entry.waitForReopenedTimer === true;

    // The legacy query reload can replay an outgoing participant Player before opening its destination.
    const previousCanReplayLoading = this.tcs.currentUnitCanReplayLoading;
    if (queryReload && previous && previousCanReplayLoading &&
        (this.unitEntry === 0 || this.changedUnit) &&
        ownsGoto?.() !== false && this.refreshTimer?.() !== false) {
      this.reportPlayerLoading(previous);
    }
    // Reopening the same Unit on Resume keeps the previous entry's eligibility.
    this.replayLoadingOnMount = !ownsGoto && (!previous || this.changedUnit || previousCanReplayLoading);
    const unitEntry = ++this.unitEntry;
    this.tcs.currentUnitSequenceId = unitSequenceId;

    const unit = this.tcs.currentUnit;
    if (!unit) {
      throw new Error(`No such unit: ${unitSequenceId}`);
    }

    this.mds.appSubTitle$.next(unit.label);

    if (this.subscriptions.loading) {
      this.subscriptions.loading.unsubscribe();
    }

    // For the very first unit of a test, TestLoaderService.resumeTest() already waited for
    // the block/testlet to be loaded before ever
    // navigating here, so this resolves immediately in that case. It's still needed here for
    // later, still-lazy-loading blocks reached during the test, where nothing waited beforehand.
    //
    // Only tell TestControllerComponent this unit isn't ready yet if the wait turns out to be
    // real - i.e. only once we know subscribing didn't resolve it on the spot. subscribe() always
    // calls back synchronously for an already-settled source, so `settledSynchronously` is set
    // before this .subscribe() call itself returns.
    let settledSynchronously = false;
    this.subscriptions.loading = this.tcs.unitBlockResourcesLoaded$(unitSequenceId)
      .subscribe({
        error: err => {
          settledSynchronously = true;
          if (ownsGoto?.() === false) return;
          this.mds.appError = new AppError({
            label: `Unit konnte nicht geladen werden. ${err.info}`,
            description: (err.info) ? err.info : err,
            type: 'network',
            stackedBackdrop: err instanceof AppError && err.stackedBackdrop
          });
        },
        complete: () => {
          settledSynchronously = true;
          if (this.destroyed || this.unitEntry !== unitEntry || !this.mds.http.isCurrent ||
              this.tcs.currentUnit !== unit || ownsGoto?.() === false) return;
          if (isTarget && entry.acceptGoto?.(unit) === false) return;
          this.prepareUnit();
        }
      });
    if (!settledSynchronously) {
      this.tcs.unitContentReady$.next(false);
    }
  }

  private prepareUnit(): void {
    const unit = this.tcs.currentUnit;
    if (!unit) {
      throw new Error('Unit not loaded');
    }
    // This unit's resources finished loading (see open()'s combineLatest above) - reveal it.
    this.tcs.unitContentReady$.next(true);

    this.reportPlayerLoading(unit, this.waitForReopenedTimer);
    void this.runUnit();
  }

  private reportPlayerLoading(unit: Unit, deferAlias = false): void {
    if (!deferAlias) this.tcs.addToTestStateBuffer('CURRENT_UNIT_ID', unit.alias);
    this.tcs.AddToUnitStateBuffer(
      unit.sequenceId,
      [{ key: 'PLAYER', timeStamp: Date.now(), content: 'LOADING' }]
    );
  }

  private async runUnit(): Promise<void> {
    const unit = this.tcs.currentUnit;
    const entry = this.unitEntry;
    const ownsGoto = this.ownsGoto;
    const refreshTimer = this.refreshTimer;
    const ownsEntry = () => !this.destroyed && this.unitEntry === entry && this.mds.http.isCurrent &&
      this.tcs.currentUnit === unit && ownsGoto?.() !== false && refreshTimer?.() !== false;
    if (!unit || !ownsEntry()) return;

    if (unit.parent.locked) {
      if (this.tcs.testMode.showCode) {
        this.messageService.showSnackbar(
          [
            'Das Freigabewort lautet ',
            { emphasized: unit.parent.locked.through.restrictions.codeToEnter?.code ?? '' }
          ],
          'Schließen',
          0
        );
      }
      return;
    }

    const timerId = unit.parent.timerId;
    try{
      if(timerId&&(timerId!==this.tcs.currentTimerId||refreshTimer)&&
        !await this.tcs.startTimer(this.tcs.testlets[timerId],unit,this.changedUnit,ownsEntry,this.gotoCommandId))return;
    }catch(error){
      if(ownsEntry()){
        this.mds.appError=new AppError({label:'Die Testzeit konnte nicht geladen werden.',description:String(error),type:'network'});
      }
      return;
    }
    if(!ownsEntry())return;
    if (this.waitForReopenedTimer) {
      // Reload still treats the old zero balance as a time lock until STARTED journals the new timer.
      this.tcs.addToTestStateBuffer('CURRENT_UNIT_ID', unit.alias);
      this.waitForReopenedTimer = false;
    }
    const player = await prepareNativePlayerDocument(this.tcs.getPlayer(unit.playerFileName), unit.definition);
    if(!ownsEntry())return;
    this.ownsGoto = undefined;
    this.refreshTimer = undefined;
    this.prepareIframe(player);
    // A restored RUNNING state already represents this Player in the journal.
    if (this.playerLease && this.replayLoadingOnMount && unit.state.PLAYER !== 'RUNNING') {
      this.tcs.currentUnitCanReplayLoading = true;
    }
    this.tcs.updateNavigationState();
  }

  private prepareIframe(player: PreparedNativePlayerDocument): void {
    if (!this.tcs.currentUnit) {
      return;
    }
    this.iFrameItemplayer = <HTMLIFrameElement>document.createElement('iframe');
    if (!('srcdoc' in this.iFrameItemplayer)) {
      this.mds.appError = new AppError({
        label: 'Veralteter Browser',
        description: 'Ihr browser is veraltet oder inkompatibel mit dieser Anwendung!',
        type: 'general'
      });
      return;
    }
    if (this.tcs.currentUnit.nativeAttachmentPending && this.tcs.testMode.saveResponses) {
      this.tcs.unitContentReady$.next(false);
      this.iFrameItemplayer.style.visibility = 'hidden';
    }
    this.iFrameItemplayer.setAttribute('class', 'unitHost');
    this.iFrameItemplayer.setAttribute('sandbox','allow-scripts allow-forms allow-modals allow-downloads allow-popups');
    this.iFrameItemplayer.setAttribute('referrerpolicy','no-referrer');
    this.iFrameItemplayer.setAttribute('title',this.tcs.currentUnit.label);
    // Attach the sandboxed document in one step. The channel binds to the
    // connected frame before the browser can deliver its ready message.
    this.iFrameItemplayer.setAttribute('srcdoc', player.html);
    this.iFrameHostElement.nativeElement.appendChild(this.iFrameItemplayer);
    const unit=this.tcs.currentUnit;
    this.playerLease = this.apiService.channel.bind(this.iFrameItemplayer, unit.alias,
      () => !this.destroyed && this.tcs.currentUnit === unit, player);
  }

  private simplePageId(value: string | number | null | undefined): string | undefined {
    const page = String(value ?? '');
    return /^[1-9]\d*$/u.test(page) && Number.isSafeInteger(Number(page)) ? page : undefined;
  }

  private getPlayerConfig(navigationState: NavigationState, lease = this.playerLease): VeronaPlayerConfig {
    if (!this.tcs.currentUnit) throw new Error('Unit not loaded');
    if (!this.tcs.booklet) throw new Error('Booklet not loaded');
    const groupToken = this.mds.getAuthData()?.groupToken;
    const resourceUri = this.mds.appConfig?.fileServiceUri ? this.fileServerUrl : this.bs.backendUrl;
    const playerConfig: VeronaPlayerConfig = {
      enabledNavigationTargets: Object.keys(navigationState.targets)
        .filter(isVeronaNavigationTarget)
        .filter(t => !!navigationState.targets[t])
        .filter(t => navigationState.targets[t] !== this.tcs.currentUnitSequenceId),
      logPolicy: this.tcs.booklet.config.logPolicy,
      pagingMode: this.tcs.booklet.config.pagingMode,
      unitNumber: this.tcs.currentUnitSequenceId,
      unitTitle: this.tcs.currentUnit.label,
      unitId: this.tcs.currentUnit.alias,
      stateReportPolicy: 'eager', // for pre-verona-4-players which does not report by default
      directDownloadUrl: new URL(
        `${resourceUri}file/${groupToken}/ws_${this.tcs.workspaceId}/Resource`,
        window.location.origin
      ).href,
      sharedParameters: this.tcs.sharedParameters
    };
    if (this.tcs.booklet.config.restore_current_page_on_return === 'ON') {
      const { CURRENT_PAGE_NR: reportedPage, CURRENT_PAGE_ID: pageIndex } = this.tcs.currentUnit.state;
      let startPage = pageIndex;
      if (lease === this.playerLease && lease?.restoresAuthoredPageIds) {
        const indexOnlyPage = pageIndex && /^\d+$/u.test(pageIndex) ? this.simplePageId(Number(pageIndex) + 1) : undefined;
        startPage = this.tcs.simplePlayerPages.get(this.tcs.currentUnit) ?? this.simplePageId(reportedPage) ?? indexOnlyPage;
      }
      if (startPage) playerConfig.startPage = startPage;
    }
    return playerConfig;
  }

  private handleNavigationDenial(
    navigationDenial: { sourceUnitSequenceId: number; reason: VeronaNavigationDeniedReason[] }
  ): void {
    if (navigationDenial.sourceUnitSequenceId !== this.tcs.currentUnitSequenceId) {
      return;
    }

    this.apiService.postMessageTarget.postMessage({
      type: 'vopNavigationDeniedNotification',
      sessionId: this.tcs.currentUnit?.alias,
      reason: navigationDenial.reason
    }, '*');
  }

  private updatePlayerConfig(navigationState: NavigationState): void {
    this.apiService.postMessageTarget.postMessage({
      type: 'vopPlayerConfigChangedNotification',
      sessionId: this.tcs.currentUnit?.alias,
      playerConfig: this.getPlayerConfig(navigationState)
    }, '*');
  }

  protected onSubmitCode(code: string) {
    if (!this.tcs.currentUnit?.parent.locked?.through.restrictions?.codeToEnter?.code) {
      throw new Error('Freigabe-Code nicht gefunden.');
    }
    if (this.isValidCode(code)) {
      this.tcs.clearCodeLock(this.tcs.currentUnit.parent.locked.through.id);
      void this.runUnit();
    } else {
      this.codeInputErrorText =
        `Freigabewort '${code}' für '${this.tcs.currentUnit?.parent.locked?.through.label}' stimmt nicht.`;
    }
  }

  private isValidCode(code: string): boolean {
    if (!this.tcs.currentUnit?.parent.locked?.through.restrictions?.codeToEnter?.code) {
      throw new Error('Freigabe-Code nicht gefunden.');
    }
    const requiredCode =
      (this.tcs.currentUnit.parent.locked.through.restrictions.codeToEnter.code);
    return requiredCode.toLowerCase() === code.toLowerCase();
  }
}

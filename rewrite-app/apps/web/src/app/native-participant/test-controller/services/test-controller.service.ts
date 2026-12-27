import {
  bufferWhen, concatMap, expand, filter, ignoreElements, last, map, share, shareReplay, take, takeUntil, takeWhile,
  tap, timeout, withLatestFrom
} from 'rxjs/operators';
import {
  BehaviorSubject, combineLatest, concat, defer, EMPTY, firstValueFrom, forkJoin, from,
  lastValueFrom, merge, Observable, of, Subject,
  Subscription, timer
} from 'rxjs';
import { Injectable, inject } from '@angular/core';
import {NativeHttpClient} from '../../native-http-client';
import { VeronaAPIService } from './verona-api.service';
import {originalUiVersion} from '../../original-participant-bookmark';
import {nativeRunErrorHelp} from '../../native-run-error-help';
import {NATIVE_RUN_TEST_ID} from '../../native-tokens';
import {rememberStarterNotice} from '../../native-starter-notices';
import { PRIMARY_OUTLET, Router } from '@angular/router';
import { NativeOwnedDialog as MatDialog } from '../../native-owned-overlays';
import { CodingSchemeFactory } from '@iqb/responses';
import { originalGotoKeepInheritedTimer } from '@testcenter-rewrite-app/contracts';
import { TimerData } from '../classes/test-controller.classes';
import {
  type Booklet,
  type BufferFlushEvent,
  type BufferFlushEventType,
  bufferTypes,
  isTestlet,
  isUnit,
  type KeyValuePairNumber,
  type KeyValuePairString,
  type LoadingProgress,
  MaxTimerEvent,
  type NavigationDirection, type NavigationDirectionValue,
  type NavigationLeaveRestrictionValue,
  type NavigationState,
  type StateReportEntry,
  type TestControllerState,
  type Testlet,
  type TestletLockType,
  TestletLockTypes,
  type TestStateKey,
  type TestStateUpdate,
  type Unit,
  type UnitEntryNavigation,
  type UnitDataParts,
  UnitNavigationTarget, type UnitStateKey,
  type UnitStateUpdate,
  type WindowFocusState
} from '../interfaces/test-controller.interfaces';
import { BackendService, type NativeTimerClock } from './backend.service';
import {
  BookletConfig,
  CustomtextService,
  MainDataService,
  TestMode
} from '../../shared/shared.module';
import {
  isVeronaProgress, type SharedParameter,
  type VeronaNavigationDeniedReason,
  VeronaProgressIncompleteValues
} from '../interfaces/verona.interfaces';
import { MissingBookletError } from '../classes/missing-booklet-error.class';
import { MessageService } from '../../shared/services/message.service';
import { AppError } from '../../app.interfaces';
import { isIQBVariable } from '../interfaces/iqb.interfaces';
import { TestStateUtil } from '../util/test-state.util';
import { ConditionUtil } from '../util/condition.util';
import { createTicker } from '../util/worker.util';

type LeaveCheckResult =
  // proceed; `notify` is an optional non-blocking FYI toast (test-mode preview of what would have
  // been blocked/warned about in real test mode)
  | { kind: 'allow'; notify?: string }
  // block navigation; either silently, with an FYI toast, or after a blocking info dialog the
  // user just acknowledges (no real choice involved)
  | { kind: 'deny'; notify?: string; infoDialog?: { title: string; content: string } }
  // block unless the user explicitly confirms leaving
  | { kind: 'confirm'; title: string; content: string; onConfirmed: () => string | undefined | Promise<boolean> };

interface PausedTimerDisplay {
  testletKey: string;
  startedAt: string;
  expiresAt?: string;
  displayedSeconds: number;
}

@Injectable({
  providedIn: 'root'
})
export class TestControllerService {
  readonly simplePlayerPages = new WeakMap<Unit, string>();
  private readonly nativePlayer = inject(VeronaAPIService);
  private pendingUnitMove?: symbol;
  private readonly nativeHttp=inject(NativeHttpClient);
  private readonly nativeTestId=inject(NATIVE_RUN_TEST_ID);
  private readonly pausedTimerKey=`testcenter:native-paused-timer:${this.nativeTestId}`;
  private readonly resumedTimerKey=`testcenter:native-resumed-timer:${this.nativeTestId}`;
  private readonly nativeSubscriptions=new Subscription();
  private readonly nativeRetired$=new Subject<void>();
  private readonly nativeCloseTimers=new Set<ReturnType<typeof setTimeout>>();
  private nativeRetired=false;
  private recoveryToast?:{dismiss:()=>void};
  private recoveryToastMode='none';
  private get nativeCurrent(){return !this.nativeRetired&&this.nativeHttp.isCurrent;}
  private readonly retireNative=()=>{
    if(this.nativeRetired)return;
    this.nativeRetired=true;
    this.pendingSaves.clear();
    this.recoveryToast?.dismiss();this.recoveryToast=undefined;
    this.nativeSubscriptions.unsubscribe();
    for(const name of Object.keys(this.subscriptions))this.destroySubscription(name);
    this.timerIntervalSubscription?.unsubscribe();this.timerIntervalSubscription=null;
    for(const timeout of this.nativeCloseTimers)clearTimeout(timeout);this.nativeCloseTimers.clear();
    this.nativeRetired$.next();this.nativeRetired$.complete();
    this.unitDataPartsBuffer$.complete();this.unitStateBuffer$.complete();this.testStateBuffer$.complete();
    this.players={};this.sharedParameters=[];this.booklet=null;this.units={};this.testlets={};this.unitAliasMap={};this.testState={};
  };
  ngOnDestroy(){this.nativeHttp.accessSignal.removeEventListener('abort',this.retireNative);this.retireNative();}
  private owned(start:()=>Subscription):Subscription{
    if(!this.nativeCurrent)return Subscription.EMPTY;
    const subscription=start();this.nativeSubscriptions.add(subscription);return subscription;
  }
  private nextFlushId = 0;
  private readonly pendingSaves = new Set<string>();

  private reportBufferEvent(event: BufferFlushEvent): void {
    if (!this.nativeCurrent) return;
    const key = event.type + ':' + event.id;
    if (event.event === 'closed') this.pendingSaves.add(key);
    else this.pendingSaves.delete(key);
    this.bufferFlushEventsOnClose$.next(event);
  }

  testId = '';
  readonly state$ = new BehaviorSubject<TestControllerState>('INIT');
  private terminalSave?: Subject<void>;
  get terminalSave$() { return this.terminalSave?.asObservable(); }
  workspaceId = '';
  totalLoadingProgress = 0;
  readonly unitContentReady$ = new BehaviorSubject<boolean>(false);
  testMode = new TestMode();

  // TODO hide those behind functions, this will be way easier with ts 5.5
  booklet: Booklet | null = null;
  units: { [sequenceId: number]: Unit } = {};
  testlets: { [testletId: string] : Testlet } = {};
  unitAliasMap: { [unitId: string] : number } = {};

  private _currentUnitSequenceId = -Infinity;
  // Pause can replace the host before the next route can replay the mounted Player's LOADING.
  currentUnitCanReplayLoading = false;
  private pausedResumeUnitSequenceId?: number;
  readonly currentUnitSequenceId$ = new BehaviorSubject<number>(-Infinity);
  configChanged$ = new Subject<void>(); // merely tracked that something changed, not interested in value
  get currentUnitSequenceId(): number {
    return this._currentUnitSequenceId;
  }

  set currentUnitSequenceId(value: number) {
    this.currentUnitCanReplayLoading = false;
    this._currentUnitSequenceId = value;
    this.currentUnitSequenceId$.next(value);
  }

  get currentUnit(): Unit | null {
    return this.units[this.currentUnitSequenceId];
  }

  timers$ = new Subject<TimerData>();
  timers: KeyValuePairNumber = {}; // TODO remove the redundancy with timers$
  currentTimerId = '';
  private pendingTimerEntry?: { unit: Unit; ready: Promise<boolean>; ownsEntry: () => boolean };
  private timerUnitAlias?: string;
  private visibleTimer?: { startedAt: string; expiresAt: string | null; exitPhase?: string; data: TimerData };
  private timerRefreshId = 0;
  private pausedTimers?: PausedTimerDisplay[];
  private timerIntervalSubscription: Subscription | null = null;
  timerWarningPoints: number[] = [];

  readonly windowFocusState$ = new Subject<WindowFocusState>(); // TODO why observable?

  private _navigationDenial$ = new Subject<{ sourceUnitSequenceId: number, reason: VeronaNavigationDeniedReason[] }>();

  get navigationDenial$(): Observable<{ sourceUnitSequenceId: number, reason: VeronaNavigationDeniedReason[] }> {
    return this._navigationDenial$;
  }

  private players: { [filename: string]: string } = {};
  private testState: { [key in TestStateKey]?: string } = {};

  sharedParameters: SharedParameter[] = [];

  navigation$: Subject<NavigationState> = new BehaviorSubject<NavigationState>({
    targets: {
      next: null,
      previous: null,
      first: null,
      last: null,
      end: null
    },
    directions: {
      forward: 'yes',
      backward: 'yes'
    }
  });

  private readonly bufferClosed$ = new Subject<string>();
  private readonly unitDataPartsBuffer$ = new Subject<UnitDataParts>();
  private readonly unitStateBuffer$ = new Subject<UnitStateUpdate>();
  private readonly testStateBuffer$ = new Subject<TestStateUpdate>();
  private readonly bufferFlushEventsOnClose$ = new Subject<BufferFlushEvent>();
  private readonly subscriptions: { [key: string]: Subscription } = {};

  constructor(
    private router: Router,
    private bs: BackendService,
    private ms: MessageService,
    private mds: MainDataService,
    private cts: CustomtextService,
    private messageService: MessageService,
    public confirmDialog: MatDialog
  ) {
    this.nativeHttp.accessSignal.addEventListener('abort',this.retireNative,{once:true});
    if(!this.nativeHttp.isCurrent){this.retireNative();return;}
    this.nativeSubscriptions.add(combineLatest([this.nativeHttp.unitRecoveryPending$,this.nativeHttp.unitStorageUnsecured$]).subscribe(([pending,unsecured])=>{
      const mode=unsecured?'unsecured':pending?'local':'none';
      if(mode!==this.recoveryToastMode||mode==='none'){this.recoveryToast?.dismiss();this.recoveryToast=undefined;this.recoveryToastMode=mode;}
      if(!this.nativeCurrent||mode==='none'||this.recoveryToast)return;
      const text=unsecured?'Die Antwort konnte nicht lokal gesichert werden. Bitte diesen Tab geöffnet lassen.':'Antworten sind lokal gesichert. Die Übertragung steht noch aus.';
      const toast=this.messageService.openSnackbar(text,'Erneut speichern',0);this.recoveryToast=toast;
      this.nativeSubscriptions.add(toast.afterDismissed$.subscribe(()=>{
        if(this.recoveryToast===toast)this.recoveryToast=undefined;if(!this.nativeCurrent)return;
        void this.retryPendingAnswers();
      }));
    }));
    this.setupUnitDataPartsBuffer();
    this.setupUnitStateBuffer();
    this.setupTestStateBuffer();
  }

  async retryPendingAnswers(): Promise<void> {
    if (!this.nativeCurrent) return;
    if (this.nativeHttp.hasUnsecuredUnitWrites || this.nativeHttp.hasPendingTabTestWrites) {
      await this.closeAllBuffers('retry unsecured native response');
    }
    if (this.nativeCurrent) await this.nativeHttp.retryPendingUnits();
  }

  setupUnitDataPartsBuffer(): void {
    this.destroySubscription('unitDataPartsBuffer'); // important when called from unit-test with fakeAsync

    const closingSignal = this.createClosingSignal('unit_responses_buffer_time');

    this.subscriptions.unitDataPartsBuffer = this.owned(() => this.unitDataPartsBuffer$
      .pipe(
        bufferWhen(closingSignal.factory),
        map(TestStateUtil.sortDataParts),
        withLatestFrom(closingSignal.closingId$)
      )
      .subscribe(([buffer, closingId]) => {
        let trackedVariablesChanged = false;
        buffer
          .forEach(changedDataPartsPerUnit => {
            const changed = this.updateVariables(
              this.unitAliasMap[changedDataPartsPerUnit.unitAlias],
              changedDataPartsPerUnit.unitStateDataType,
              changedDataPartsPerUnit.dataParts
            );
            if (changed) trackedVariablesChanged = true;
          });

        try {
          if (trackedVariablesChanged) this.evaluateConditions();
        } finally {
          // A full Test-state journal can reject the derived BOOKLET_STATES.
          // Keep the error visible but still dispatch the captured Unit answer.
          this.dispatchUnitAnswers(buffer, closingId);
        }
      }));
  }

  private dispatchUnitAnswers(buffer: UnitDataParts[], closingId: string): void {
    this.reportBufferEvent({ type: 'unitData', event: 'closed', id: closingId });
    const saved = () => this.reportBufferEvent({ type: 'unitData', event: 'saved', id: closingId });
    if (!this.testMode.saveResponses) {
      saved();
      return;
    }
    this.owned(() => forkJoin(buffer.map(entry => this.bs.updateDataParts(
      this.testId,
      entry.unitAlias,
      this.units[this.unitAliasMap[entry.unitAlias]].id,
      entry.dataParts,
      entry.unitStateDataType
    ))).subscribe({ complete: saved }));
  }

  private createClosingSignal(
    configSetting: keyof BookletConfig
  ): { closingId$: Observable<string>, factory: () => Observable<string> } {
    const closingId$ = new Subject<string>();

    const factory = () => {
      const closer$ = merge(
        timer(Number(this.booklet?.config[configSetting] || 100000)).pipe(map(() => configSetting + ':' + ++this.nextFlushId)),
        this.bufferClosed$
      ).pipe(take(1),share());
      // the calling site 'bufferWhen' doesn't expose what caused the close. Forwarding the closing value
      // into closingId$ lets withLatestFrom(closingId$) in each buffer pipe
      // retrieve which closingId triggered the flush alongside the buffered data.
      this.owned(() => closer$.subscribe(value=>closingId$.next(value)));
      return closer$;
    };
    return { closingId$, factory };
  }

  setupUnitStateBuffer(): void {
    this.destroySubscription('unitStateBuffer');
    const closingSignal = this.createClosingSignal('unit_state_buffer_time');
    this.subscriptions.unitStateBuffer = this.owned(() => this.unitStateBuffer$
      .pipe(
        bufferWhen(closingSignal.factory),
        map(TestStateUtil.sort),
        withLatestFrom(closingSignal.closingId$)
      )
      .subscribe(([buffer, closingId]) => {
        this.reportBufferEvent({ type: 'unitState', event: 'closed', id: closingId });
        if (!this.testMode.saveResponses) {
          this.reportBufferEvent({ type: 'unitState', event: 'saved', id: closingId });
        } else {
          this.owned(() => from(buffer).pipe(
            concatMap(patch => this.bs.patchUnitState(patch, this.units[this.unitAliasMap[patch.unitAlias]].id))
          ).subscribe(
            {
              complete: () => this.reportBufferEvent({ type: 'unitState', event: 'saved', id: closingId })
            }
          ));
        }
      }));
  }

  setupTestStateBuffer(): void {
    this.destroySubscription('testStateBuffer');
    const closingSignal = this.createClosingSignal('test_state_buffer_time');
    this.subscriptions.testStateBuffer = this.owned(() => this.testStateBuffer$
      .pipe(
        bufferWhen(closingSignal.factory),
        map(buffer => ({patches:TestStateUtil.sort(buffer), periodicTimerCheckpoint:buffer.length > 0 &&
          buffer.every(patch => patch.periodicTimerCheckpoint === true)})),
        withLatestFrom(closingSignal.closingId$)
      )
      .subscribe(([{patches, periodicTimerCheckpoint}, closingId]) => {
        this.reportBufferEvent({ type: 'testState', event: 'closed', id: closingId });
        if (!this.testMode.saveResponses) {
          this.reportBufferEvent({ type: 'testState', event: 'saved', id: closingId });
        } else {
          this.owned(() => forkJoin(
            patches
              .filter(patch => !!patch.testId)
              .map(patch => this.bs.patchTestState(patch, periodicTimerCheckpoint))
          ).subscribe({
            complete: () => { this.reportBufferEvent({ type: 'testState', event: 'saved', id: closingId }); }
          }));
        }
      }));
  }

  addToTestStateBuffer(key: TestStateKey, content: string, periodicTimerCheckpoint = false): void {
    if (this.testState[key] === content) return;
    const state=[{ key, content, timeStamp: Date.now() }];
    if(this.testMode.saveResponses)this.nativeHttp.captureTestState(state);
    this.testState[key] = content;
    this.testStateBuffer$.next(<TestStateUpdate>{
      testId: this.testId,
      unitAlias: '',
      state,
      periodicTimerCheckpoint: periodicTimerCheckpoint && key === 'TESTLETS_TIMELEFT'
    });
  }

  destroySubscription(name: string): void {
    this.subscriptions[name]?.unsubscribe();
    delete this.subscriptions[name];
  }

  async closeAllBuffers(reasonType: string, trackEvent: BufferFlushEventType = 'closed'): Promise<NavigationState> {
    if(!this.nativeCurrent)throw this.nativeHttp.ownError(new DOMException('Native run retired','AbortError'));
    const closingSignalId = reasonType + ':' + ++this.nextFlushId;
    const waiting = new Set(bufferTypes.map(type => type + ':' + closingSignalId));
    const closingBufferListener = this.bufferFlushEventsOnClose$
      .pipe(
        filter(event => event.event === trackEvent && waiting.delete(event.type + ':' + event.id) && waiting.size === 0),
        take(1),
        withLatestFrom(this.navigation$),
        map(([_, navigation]) => navigation),
        takeUntil(this.nativeRetired$),
        timeout({first:20000})
      );

    // setTimeout defers by one tick to ensure closingBufferListener is subscribed
    // before the bufferClosed$ signal is emitted, avoiding a race condition.
    const deferredClose = setTimeout(() => {
      this.nativeCloseTimers.delete(deferredClose);
      if (!this.nativeCurrent) return;
      // A periodic flush or the preceding navigation may have taken the last
      // answer. Await its receipt too, without waiting on later user edits.
      if (trackEvent === 'saved') this.pendingSaves.forEach(key => waiting.add(key));
      this.bufferClosed$.next(closingSignalId);
    }, 0);
    this.nativeCloseTimers.add(deferredClose);
    return lastValueFrom(closingBufferListener).catch(error=>{throw this.nativeHttp.ownError(error);});
  }

  reset(): void {
    this.timerRefreshId += 1;
    this.players = {};
    this.sharedParameters = [];

    this.currentUnitSequenceId = -Infinity;
    this.pausedResumeUnitSequenceId = undefined;
    this.pausedTimers = undefined;
    this.unitContentReady$.next(false);

    this.booklet = null;
    this.units = {};
    this.testlets = {};
    this.unitAliasMap = {};

    this.timerWarningPoints = [];
    this.workspaceId = '';

    this.timers = {};
    this.testState = {};

    this.finishTimer();
  }

  AddToUnitStateDataPartsBuffer(unitSequenceId: number, dataParts: KeyValuePairString, unitStateDataType: string): void {
    const unit = this.getUnit(unitSequenceId);

    const changedParts: KeyValuePairString = {};
    Object.keys(dataParts)
      .forEach(dataPartId => {
        if (
          !unit.dataParts[dataPartId] ||
          (unit.dataParts[dataPartId] !== dataParts[dataPartId])
        ) {
          changedParts[dataPartId] = dataParts[dataPartId];
        }
      });
    if (Object.keys(changedParts).length) {
      if(this.testMode.saveResponses)this.nativeHttp.captureUnitResponse(unit.alias,unit.id,changedParts,unitStateDataType);
      Object.assign(unit.dataParts,changedParts);
      this.unitDataPartsBuffer$.next({
        testId: this.testId,
        unitAlias: unit.alias,
        dataParts: changedParts,
        unitStateDataType
      });
    }
    this.updateNavigationState(); // now, not after buffer is closed, because it affects forward/backward, not choice
  }

  AddToUnitStateBuffer(unitSequenceId: number, unitStateUpdate: StateReportEntry<UnitStateKey>[]): void {
    const unit = this.getUnit(unitSequenceId);

    const setUnitState = (stateKey: string, value: string): void => {
      if (stateKey === 'RESPONSE_PROGRESS' && isVeronaProgress(value)) {
        unit.state.RESPONSE_PROGRESS = value;
      }

      if (stateKey === 'PRESENTATION_PROGRESS' && isVeronaProgress(value)) {
        unit.state.PRESENTATION_PROGRESS = value;
      }

      // Compare subsequent reports with the last captured page, not the
      // snapshot loaded from the server at the beginning of this session.
      if (stateKey === 'CURRENT_PAGE_ID' || stateKey === 'CURRENT_PAGE_NR' || stateKey === 'PAGE_COUNT') {
        unit.state[stateKey] = value;
      }
    };

    const changedStates = unitStateUpdate
      .filter(state => !!state.content)
      .filter(changedState => {
        const oldState = unit.state[changedState.key];
        if (oldState) {
          return oldState !== changedState.content;
        }
        return true;
      });
    if(changedStates.length&&this.testMode.saveResponses)this.nativeHttp.captureUnitState(unit.alias,unit.id,changedStates);
    changedStates
      .forEach(changedState => setUnitState(changedState.key, changedState.content));
    if (changedStates.length) {
      this.unitStateBuffer$.next({
        unitAlias: unit.alias,
        testId: this.testId,
        state: changedStates
      });
    }
  }

  addPlayer(fileName: string, player: string): void {
    this.players[fileName] = player;
  }

  hasPlayer(fileName: string): boolean {
    return fileName in this.players;
  }

  getPlayer(fileName: string): string {
    return this.players[fileName];
  }

  clearCodeLock(testletId: string): void {
    const testlet = this.testlets[testletId];
    if (!testlet?.locks.code) return;
    this.updateSingleLock(testlet, 'code', false);
    const unlockedTestlets = Object.values(this.testlets)
      .filter(t => t.restrictions.codeToEnter?.code && !t.locks.code)
      .map(t => t.id);
    this.addToTestStateBuffer('TESTLETS_CLEARED_CODE', JSON.stringify(unlockedTestlets));
  }

  activateTestletLeaveLock(testletId: string): void {
    this.updateSingleLock(this.testlets[testletId], 'afterLeave', true);
    this.writeTestletLeaveLocks();
  }

  private writeTestletLeaveLocks(): void {
    const lockedTestlets = Object.values(this.testlets)
      .filter(t => (t.restrictions.lockAfterLeaving?.scope === 'testlet') && t.locks.afterLeave)
      .map(t => t.id);
    this.addToTestStateBuffer('TESTLETS_LOCKED_AFTER_LEAVE', JSON.stringify(lockedTestlets));
  }

  activateUnitLeaveLock(unitSequenceId: number): void {
    this.units[unitSequenceId].lockedAfterLeaving = true;
    this.writeUnitLeaveLocks();
  }

  private writeUnitLeaveLocks(): void {
    const lockedUnits = Object.values(this.units)
      .filter(u => (u.parent.restrictions.lockAfterLeaving?.scope === 'unit') && u.lockedAfterLeaving)
      .map(u => u.sequenceId);
    this.addToTestStateBuffer('UNITS_LOCKED_AFTER_LEAVE', JSON.stringify(lockedUnits));
  }

  getUnit(unitSequenceId: number): Unit {
    if (!this.booklet) { // when loading process was aborted
      throw new MissingBookletError();
    }
    const unit = this.units[unitSequenceId];

    if (!unit) {
      console.error(`Unit not found: ${unitSequenceId}`);
      throw new AppError({
        label: `Unit not found: ${unitSequenceId}`,
        description: '',
        type: 'script'
      });
    }
    return unit;
  }

  getUnitBlockIds(sequenceId: number): number[] {
    const unit = this.getUnit(sequenceId);
    if (!unit.parent) {
      return [sequenceId];
    }
    const ids: number[] = [];
    const addChildren = (testlet: Testlet): void => {
      testlet.children.forEach(child => {
        if (isUnit(child)) {
          ids.push(child.sequenceId);
        } else {
          addChildren(child);
        }
      });
    };
    addChildren(unit.parent);
    return ids;
  }

  unitBlockResourcesLoaded$(sequenceId: number): Observable<LoadingProgress[]> {
    const resourcesToLoad = this.getUnitBlockIds(sequenceId)
      .flatMap(id => Object.values(this.getUnit(id).loadingProgress));
    return combineLatest(resourcesToLoad);
  }

  restoreTime(testlet: Testlet, timeGivenByGm: number): void {
    if (!testlet.restrictions?.timeMax) return;
    if (typeof this.timers[testlet.id] === 'undefined') return;
    if (this.timers[testlet.id] > 0) return;
    if (this.timers[testlet.id] <= 0) {
      this.timers[testlet.id] = timeGivenByGm;
    }
    this.updateSingleLock(testlet, 'time', false);
  }

  startTimer(testlet: Testlet, unit: Unit, changedUnit: boolean, ownsEntry: () => boolean, gotoCommandId?: string): Promise<boolean> {
    const ready = this.enterTimer(testlet, unit, changedUnit, ownsEntry, gotoCommandId);
    const entry = { unit, ready, ownsEntry };
    this.pendingTimerEntry = entry;
    return ready.finally(() => {
      if (this.pendingTimerEntry === entry) this.pendingTimerEntry = undefined;
    });
  }

  private async enterTimer(testlet: Testlet, unit: Unit, changedUnit: boolean, ownsEntry: () => boolean, gotoCommandId?: string): Promise<boolean> {
    const current=()=>this.nativeCurrent&&this.currentUnit===unit&&ownsEntry();
    const active = this.visibleTimer;
    const saved = active?.data.id === testlet.id
      ? { startedAt: active.startedAt, expiresAt: active.expiresAt, displayedSeconds: active.data.displayedSeconds }
      : this.readPausedTimerDisplays().find(display => display.testletKey === testlet.id);
    const pausedHint=saved&&typeof saved.startedAt==='string'&&saved.startedAt.length<=32&&
      typeof saved.expiresAt==='string'&&saved.expiresAt.length<=32&&
      Number.isSafeInteger(saved.displayedSeconds)&&saved.displayedSeconds>=0
      ?{startedAt:saved.startedAt,expiresAt:saved.expiresAt,displayedSeconds:saved.displayedSeconds}:undefined;
    let clock=await firstValueFrom(this.bs.timer(this.nativeTestId,unit.alias,'enter',{gotoCommandId,pausedDisplay:pausedHint}),{defaultValue:null});
    if(!current()||!clock)return false;
    if(clock.testletKey===testlet.id&&changedUnit&&!this.testMode.forceTimeRestrictions&&
      (clock.status==='expired'||clock.status==='cancelled')){
      clock=await firstValueFrom(this.bs.timer(this.nativeTestId,unit.alias,'reenter',{previousStartedAt:clock.startedAt}),{defaultValue:null});
      if(!current()||!clock)return false;
    }
    if(clock.testletKey!==testlet.id||!Number.isSafeInteger(clock.remainingMilliseconds)||clock.remainingMilliseconds<0){
      throw new Error('Ungültige serverseitige Testzeit.');
    }
    // Resume can also be issued while the authoritative timer is already running.
    // In that case the existing subscription still owns the same deadline.
    const visible = this.visibleTimer;
    if (visible?.data.id === testlet.id && clock.status === 'running' && clock.remainingMilliseconds > 0 &&
        visible.startedAt === clock.startedAt && visible.expiresAt === clock.expiresAt && visible.exitPhase === clock.exitPhase) {
      return true;
    }
    this.finishTimer();
    if(clock.status==='paused'){
      await this.pause();
      return false;
    }
    const pausedDisplay=this.consumePausedTimerDisplay(clock);
    if(clock.status!=='running'||clock.remainingMilliseconds===0){
      if(!this.testMode.forceTimeRestrictions)return true;
      this.timers$.next(new TimerData(0,testlet.id,MaxTimerEvent.ENDED));
      return false;
    }
    const resumedDisplayBudget=clock.displayCeilingSeconds??this.restoreResumedTimerDisplay(clock,pausedDisplay);
    const timeBudget=clock.remainingMilliseconds;
    const deadline=performance.now()+timeBudget;
    const publishTimer=(type:MaxTimerEvent,elapsedTicks=0)=>{
      const remaining=Math.max(0,Math.ceil((deadline-performance.now())/1000));
      const displayBalance=resumedDisplayBudget===undefined?undefined:Math.min(remaining,resumedDisplayBudget-elapsedTicks);
      const data=new TimerData(remaining,testlet.id,type,displayBalance);
      this.visibleTimer={startedAt:clock.startedAt,expiresAt:clock.expiresAt,exitPhase:clock.exitPhase,data};
      this.timers$.next(data);
    };
    this.currentTimerId = testlet.id;
    this.timerUnitAlias=unit.alias;
    publishTimer(MaxTimerEvent.STARTED);

    this.timerIntervalSubscription = this.owned(() => concat(
      createTicker().pipe(
        takeUntil(timer(timeBudget)),
        tap(elapsedTicks => publishTimer(MaxTimerEvent.STEP, elapsedTicks)),
        ignoreElements()
      ),
      this.confirmTimerExpiry(unit.alias, clock)
    ).subscribe({
      next: () => {
        this.finishTimer();
        this.timers$.next(new TimerData(0, testlet.id, MaxTimerEvent.ENDED));
      },
      error: (error: unknown) => {
        this.finishTimer();
        this.mds.appError = error instanceof AppError ? error : new AppError({
          label: 'Die Testzeit konnte nicht geprüft werden.',
          description: String(error),
          type: 'backend'
        });
      }
    }));
    return true;
  }

  private consumePausedTimerDisplay(clock: NativeTimerClock): number | undefined {
    const saved=this.takePausedTimerDisplay(clock.testletKey);
    if(saved?.startedAt===clock.startedAt&&
      Number.isSafeInteger(saved.displayedSeconds)&&saved.displayedSeconds>=0){
      return saved.displayedSeconds;
    }
    return undefined;
  }

  private restoreResumedTimerDisplay(clock:NativeTimerClock,pausedDisplay:number|undefined):number|undefined {
    if(!clock.expiresAt)return pausedDisplay;
    // Keep the displayed balance of a resumed countdown through a document
    // reload. The server deadline still caps the display and owns expiry.
    try {
      const {testletKey,startedAt,expiresAt}=clock;
      if(pausedDisplay!==undefined){
        sessionStorage.setItem(this.resumedTimerKey,JSON.stringify({testletKey,startedAt,expiresAt,displayedSeconds:pausedDisplay}));
        return pausedDisplay;
      }
      const saved=JSON.parse(sessionStorage.getItem(this.resumedTimerKey)??'null') as
        (PausedTimerDisplay & {expiresAt:string}) | null;
      if(saved?.testletKey===testletKey&&saved.startedAt===startedAt&&saved.expiresAt===expiresAt&&
        Number.isSafeInteger(saved.displayedSeconds)&&saved.displayedSeconds>=0){
        return saved.displayedSeconds;
      }
    } catch { /* Countdown presentation still works without browser storage. */ }
    return pausedDisplay;
  }

  private readPausedTimerDisplays(): PausedTimerDisplay[] {
    if(this.pausedTimers)return this.pausedTimers;
    try {
      const stored=JSON.parse(sessionStorage.getItem(this.pausedTimerKey) ?? 'null') as PausedTimerDisplay | PausedTimerDisplay[] | null;
      // Existing sessions stored one display for the paused block.
      this.pausedTimers=(Array.isArray(stored)?stored:stored?[stored]:[]).filter(item=>item&&typeof item.testletKey==='string');
    } catch {
      // The server balance remains available when browser storage is disabled.
    }
    return this.pausedTimers??[];
  }

  private writePausedTimerDisplays(displays: PausedTimerDisplay[]): void {
    this.pausedTimers=displays;
    try {
      if(displays.length)sessionStorage.setItem(this.pausedTimerKey,JSON.stringify(displays.length===1?displays[0]:displays));
      else sessionStorage.removeItem(this.pausedTimerKey);
    } catch {}
  }

  private takePausedTimerDisplay(testletKey: string): PausedTimerDisplay | undefined {
    const displays=this.readPausedTimerDisplays();
    const saved=displays.find(entry=>entry.testletKey===testletKey);
    if(saved)this.writePausedTimerDisplays(displays.filter(entry=>entry.testletKey!==testletKey));
    return saved;
  }

  private confirmTimerExpiry(unitAlias: string, clock: NativeTimerClock): Observable<NativeTimerClock> {
    const read = () => this.bs.timer(this.nativeTestId, unitAlias, 'expire');
    const sameClock = (result: NativeTimerClock) => result.testletKey === clock.testletKey &&
      result.startedAt === clock.startedAt && result.expiresAt === clock.expiresAt;
    return defer(read).pipe(
      expand(result => {
        // Pause, cancellation or a new deadline belongs to the Monitor command path.
        if (!sameClock(result) || result.status !== 'running') return EMPTY;
        if (!Number.isSafeInteger(result.remainingMilliseconds) || result.remainingMilliseconds <= 0) {
          throw new Error('Ungültige serverseitige Restzeit.');
        }
        return timer(result.remainingMilliseconds).pipe(concatMap(read));
      }),
      filter(result => sameClock(result) && result.status === 'expired' && result.remainingMilliseconds === 0),
      take(1)
    );
  }

  private finishTimer() {
    if (this.timerIntervalSubscription !== null) {
      this.timerIntervalSubscription.unsubscribe();
    }
    this.timerIntervalSubscription = null;
    this.currentTimerId = '';
    this.timerUnitAlias=undefined;
    this.visibleTimer=undefined;
  }

  cancelTimer(): void {
    if (this.currentTimerId) {
      this.takePausedTimerDisplay(this.currentTimerId);
      this.timers$.next(new TimerData(0, this.currentTimerId, MaxTimerEvent.CANCELLED));
    }
    this.finishTimer();
  }

  interruptTimer(): void {
    if (this.currentTimerId) {
      this.timers$.next(new TimerData(0, this.currentTimerId, MaxTimerEvent.INTERRUPTED));
    }
    this.finishTimer();
  }

  private prepareTimedBlockExit(action: 'cancel' | 'interrupt'): () => Promise<boolean> {
    const alias = this.timerUnitAlias;
    const timerId = this.currentTimerId;
    const ticker = this.timerIntervalSubscription;
    const expectedExitPhase = this.visibleTimer?.exitPhase;
    // A Monitor command can replace the same block's timer during the dialog or the request.
    const ownsTimer = () => this.nativeCurrent && timerId === this.currentTimerId &&
      ticker === this.timerIntervalSubscription && expectedExitPhase === this.visibleTimer?.exitPhase;

    return async () => {
      if (!ownsTimer()) return false;
      if (alias) {
        const result = await firstValueFrom(this.bs.timer(this.nativeTestId, alias, action, {
          expectedExitPhase
        }), { defaultValue: null });
        if (result?.exitSuperseded || !ownsTimer()) return false;
      }
      if (action === 'cancel') this.cancelTimer();
      else this.interruptTimer();
      return true;
    };
  }

  async terminateTest(
    logEntryKey: string, force: boolean, lockTest: boolean = false, starterFocusInfo?: unknown
  ): Promise<boolean> {
    if (this.state$.getValue() === 'TERMINATED') return true; // sometimes terminateTest get called two times

    const navigationSuccessful = await lastValueFrom(this.canDeactivateUnit('/r/starter', force));
    if (!(navigationSuccessful || force)) return true;

    // IQB 19.2 records LOST on the server when the socket closes. Let the
    // last in-flight CONNECTION write finish before that newer event.
    const saving = originalUiVersion() === '19.2' && this.testMode.saveResponses ? new Subject<void>() : undefined;
    this.terminalSave = saving;
    try {
      this.state$.next((this.state$.getValue() === 'PAUSED') ? 'TERMINATED_PAUSED' : 'TERMINATED');
      await this.closeAllBuffers(`terminateTest:${logEntryKey}`, 'saved');
    } finally {
      if (this.terminalSave === saving) this.terminalSave = undefined;
      saving?.complete();
    }

    if (lockTest) {
      await lastValueFrom(this.bs.lockTest(this.testId, Date.now(), logEntryKey));
    }

    return this.router.navigate(['/r/starter'], {
      state: { force: force },
      ...(starterFocusInfo === undefined ? {} : { info: starterFocusInfo })
    });
  }

  async executeGotoCommand(params: string[], commandId?: string): Promise<boolean> {
    this.state$.next('RUNNING');
    let gotoTarget = '';
    if ((params.length > 1) && (params[0] === 'id')) {
      gotoTarget = (this.unitAliasMap[params[1]]).toString(10);
    } else if (params.length === 1) {
      gotoTarget = params[0];
    }
    if (gotoTarget && gotoTarget !== '0') {
      const entryId = ++this.timerRefreshId;
      const targetUnit = this.units[parseInt(gotoTarget, 10)];
      if (!targetUnit) return this.setUnitNavigationRequest(gotoTarget, true);
      const targetTimerId = targetUnit.parent.timerId;
      const changesTimer = targetTimerId !== this.currentUnit?.parent.timerId;
      const minutes = parseFloat(params[2]?.trim().split(' ').pop() ?? '');
      const keepInheritedTimer = params[3] === originalGotoKeepInheritedTimer;
      const setsMinutes = Number.isFinite(minutes) && minutes > 0;
      const timedTestlet = !keepInheritedTimer && (changesTimer || setsMinutes) &&
        targetTimerId && this.testlets[targetTimerId];
      const waitForReopenedTimer = !!timedTestlet && setsMinutes && this.timers[timedTestlet.id] <= 0;
      const reopensCurrentTimer = !changesTimer && waitForReopenedTimer;
      if (changesTimer) this.cancelTimer();
      if (timedTestlet && (changesTimer || reopensCurrentTimer)) {
        this.restoreTime(timedTestlet, minutes);
      }

      const ownsGoto = () => this.nativeCurrent && this.timerRefreshId === entryId && this.state$.getValue() === 'RUNNING';
      const canEnterGoto = (unit: Unit) => {
        if (unit !== targetUnit || !ownsGoto()) return false;
        const block = unit.parent;
        // Inherited locks have precedence. GOTO can lift only this Unit's
        // leave lock and the code and leave locks of its immediate block.
        return !block.locks.show && !block.locks.time && (!block.locked || block.locked.through === block);
      };
      return this.setUnitNavigationRequest(gotoTarget, true, {
        commandId,
        unitSequenceId: targetUnit.sequenceId,
        ownsGoto,
        waitForReopenedTimer,
        refreshTimer: reopensCurrentTimer ? ownsGoto : undefined,
        canEnterGoto,
        acceptGoto: unit => {
          if (!canEnterGoto(unit) || this.currentUnit !== unit) return false;
          const block = unit.parent;
          const unitWasLocked = unit.lockedAfterLeaving;
          unit.lockedAfterLeaving = false;
          if (block.locks.afterLeave) {
            this.updateSingleLock(block, 'afterLeave', false);
            this.writeTestletLeaveLocks();
          }
          if (unitWasLocked) this.writeUnitLeaveLocks();
          this.clearCodeLock(block.id);
          return true;
        }
      });
    }
    return Promise.reject();
  }

  async setUnitNavigationRequest(navString: string, force = false,
    unitEntry?: UnitEntryNavigation): Promise<boolean> {
    if (!this.booklet) {
      throw new AppError({
        label: 'Kein Booklet gefunden.',
        description: ''
      });
    }
    this.pendingUnitMove = undefined;
    const pendingPlayer = !force && navString !== UnitNavigationTarget.ERROR && navString !== UnitNavigationTarget.PAUSE
      ? this.nativePlayer.channel.prepareUnitMove() : undefined;
    if (pendingPlayer) {
      const move = Symbol();
      this.pendingUnitMove = move;
      const stillOwned = await pendingPlayer;
      if (this.pendingUnitMove !== move) return false;
      this.pendingUnitMove = undefined;
      if (!stillOwned || !this.nativeCurrent) return false;
    }
    let navigation: NavigationState;
    switch (navString) {
    case UnitNavigationTarget.ERROR:
      navigation = await this.closeAllBuffers(`setUnitNavigationRequest(${navString} NEXT`);
      this.showRunError();
      return false;
    case UnitNavigationTarget.PAUSE:
      navigation = await this.closeAllBuffers(`setUnitNavigationRequest(${navString} NEXT`);
      return this.router.navigate([`/native-test/${this.testId}/status`], { skipLocationChange: true, state: { force } });
    case UnitNavigationTarget.NEXT:
      navigation = await this.closeAllBuffers(`setUnitNavigationRequest(${navString} NEXT`);
      return this.router.navigate([`/native-test/${this.testId}/u/${navigation.targets.next}`], { state: { force } });
    case UnitNavigationTarget.PREVIOUS:
      navigation = await this.closeAllBuffers(`setUnitNavigationRequest(${navString} PREVIOUS`);
      return this.router.navigate([`/native-test/${this.testId}/u/${navigation.targets.previous}`], { state: { force } });
    case UnitNavigationTarget.FIRST:
      navigation = await this.closeAllBuffers(`setUnitNavigationRequest(${navString} FIRST`);
      return this.router.navigate([`/native-test/${this.testId}/u/${navigation.targets.first}`], { state: { force } });
    case UnitNavigationTarget.LAST:
      navigation = await this.closeAllBuffers(`setUnitNavigationRequest(${navString} LAST`);
      return this.router.navigate([`/native-test/${this.testId}/u/${navigation.targets.last}`], { state: { force } });
    case UnitNavigationTarget.END:
      // IQB 19.2 sends the player's end request through the regular leave guards.
      if (!force && originalUiVersion() === '19.2') return this.router.navigate(['/r/starter']);
      return this.terminateTest(
        force ? 'BOOKLETLOCKEDforced' : 'BOOKLETLOCKEDbyTESTEE',
        force,
        this.booklet?.config.lock_test_on_termination === 'ON'
      );
    default:
      const targetIsCurrent = this.currentUnitSequenceId.toString(10) === navString;
      let reload = Date.now() >> 11;
      if (unitEntry?.refreshTimer || unitEntry?.ownsGoto) {
        reload = Date.now();
        if (this.router.parseUrl(this.router.url).queryParams['reload'] === String(reload)) reload += 1;
      }
      return this.router.navigate(
        [`/native-test/${this.testId}/u/${navString}`],
        {
          state: { force },
          info: unitEntry,
          queryParams: targetIsCurrent ? { reload } : {}
          //  unit shall be reloaded even if we are there already there
        }
      )
        .then(navOk => {
          if (!navOk && !targetIsCurrent && unitEntry?.ownsGoto?.() !== false) {
            // happens when a goto goes to a unit which does exist, but is not accessible
            if (this.shouldShowConfirmationUI()) {
              this.ms.showSnackbar(`Navigation zu ${navString} nicht erlaubt.`);
            }
          }
          return navOk;
        });
    }
  }

  private showRunError(): void {
    const message = originalUiVersion() === '19.2'
      ? nativeRunErrorHelp(this.mds.getAuthData()?.claims, this.mds.appError?.type === 'session',
        key => this.cts.getCustomText(key))
      : this.cts.getCustomText('booklet_errormessage');
    this.messageService.showErrorDialog(message);
  }

  errorOut(): void {
    if(!this.nativeCurrent||this.state$.getValue()==='ERROR')return;
    this.totalLoadingProgress = 0;
    this.state$.next('ERROR');
    if(this.booklet)void this.setUnitNavigationRequest(UnitNavigationTarget.ERROR);
    // IQB 19.2 also explains a lock encountered before the Booklet loads.
    else if (originalUiVersion() === '19.2' || this.mds.appError?.code !== 423) this.showRunError();
  }

  pause(): Promise<boolean> {
    this.timerRefreshId += 1;
    if(this.visibleTimer){
      const {startedAt,expiresAt,data}=this.visibleTimer;
      const displays=this.readPausedTimerDisplays().filter(entry=>entry.testletKey!==data.id);
      this.writePausedTimerDisplays([...displays,{testletKey:data.id,startedAt,displayedSeconds:data.displayedSeconds,
        ...(expiresAt?{expiresAt}:{})}]);
    }
    this.interruptTimer();
    this.state$.next('PAUSED');
    return this.setUnitNavigationRequest(UnitNavigationTarget.PAUSE, true);
  }

  restorePausedTest(unitSequenceId: number): Promise<boolean> {
    this.pausedResumeUnitSequenceId = this.units[unitSequenceId]?.sequenceId;
    this.state$.next('PAUSED');
    return this.setUnitNavigationRequest(UnitNavigationTarget.PAUSE);
  }

  resume(): Promise<boolean> {
    const unit = this.currentUnit;
    const target = unit?.sequenceId ?? this.pausedResumeUnitSequenceId ??
      this.getNavigationState(-Infinity).targets.next;
    if (target === null) return Promise.resolve(false);
    const refreshId = ++this.timerRefreshId;
    // The server can have paused this timer even if its PAUSE receipt never arrived.
    // A newer command can take control before the old Unit navigation settles.
    const entry: UnitEntryNavigation | undefined = this.currentTimerId && unit?.parent.timerId === this.currentTimerId
      ? { unitSequenceId: target,
        refreshTimer: () => this.timerRefreshId === refreshId && this.state$.getValue() === 'RUNNING' }
      : undefined;
    this.state$.next('RUNNING');
    return this.setUnitNavigationRequest(String(target), true, entry);
  }

  updateSingleLock(testlet: Testlet, key: TestletLockType, value: boolean): void {
    testlet.locks[key] = value;
    this.updateAllLocks();
  }

  updateAllLocks(): void {
    const activatedLockTypes = TestletLockTypes;

    const updateLocks = (testlet: Testlet, parents: Testlet[] = []): void => {
      testlet.locked = [...parents, testlet]
        .flatMap(item => activatedLockTypes.map(lockType => ({ through: item, by: lockType })))
        .find(isLocked => isLocked.through.locks[isLocked.by]) || null;
      testlet.children
        .filter(isTestlet)
        .forEach(child => updateLocks(child, [...parents, testlet]));
    };

    if (!this.booklet) {
      return;
    }

    updateLocks(this.testlets[this.booklet.units.id]);
    this.updateNavigationState();
  }

  updateNavigationState(): void {
    if (!this.currentUnitSequenceId) return;
    this.navigation$.next(this.getNavigationState(this.currentUnitSequenceId));
  }

  getNavigationState(fromUnitSequenceId: number): NavigationState {
    let unit: Unit;
    let first = null;
    // eslint-disable-next-line @typescript-eslint/no-shadow
    let last = null;
    let previous = null;
    let next = null;
    for (let sequenceId = 1; sequenceId <= Object.keys(this.units).length; sequenceId++) {
      unit = this.units[sequenceId];
      if (!TestControllerService.unitIsInaccessible(unit)) {
        last = unit.sequenceId;
        if (sequenceId > fromUnitSequenceId && next === null) {
          next = unit.sequenceId;
        }
        if (first === null) {
          first = unit.sequenceId;
        }
        if (sequenceId < fromUnitSequenceId) {
          previous = unit.sequenceId;
        }
      }
    }
    const end = (this.booklet?.config.allow_player_to_terminate_test === 'ON') ||
    ((this.booklet?.config.allow_player_to_terminate_test === 'LAST_UNIT') && (fromUnitSequenceId === last)) ?
      Infinity :
      null;

    let forward: NavigationDirectionValue = next !== null ? 'yes' : 'no';
    let backward: NavigationDirectionValue = previous !== null ? 'yes' : 'no';
    if (this.currentUnit && this.checkCompleteness(this.currentUnit, 'forward').length) {
      forward = 'markedNo';
    }
    if (this.currentUnit && this.checkCompleteness(this.currentUnit, 'backward').length) {
      backward = 'markedNo';
    }

    return {
      directions: { forward, backward },
      targets: {
        next, previous, first, last, end
      }
    };
  }

  checkCompleteness(unit: Unit, direction: NavigationDirection): VeronaNavigationDeniedReason[] {
    if (unit.parent.locked || unit.lockedAfterLeaving) {
      return [];
    }
    const reasons: VeronaNavigationDeniedReason[] = [];
    const checkOnValue = {
      forward: <NavigationLeaveRestrictionValue[]>['ON', 'ALWAYS'],
      backward: <NavigationLeaveRestrictionValue[]>['ALWAYS']
    };
    const presentationCompleteRequired =
      unit.parent?.restrictions?.denyNavigationOnIncomplete?.presentation ||
      this.booklet?.config.force_presentation_complete ||
      'OFF';
    if (
      (checkOnValue[direction].includes(presentationCompleteRequired)) &&
      (unit.state.PRESENTATION_PROGRESS !== 'complete')
    ) {
      reasons.push('presentationIncomplete');
    }
    const responseCompleteRequired =
      unit.parent?.restrictions?.denyNavigationOnIncomplete?.response ||
      this.booklet?.config.force_response_complete ||
      'OFF';
    if (
      (checkOnValue[direction].includes(responseCompleteRequired)) &&
      unit.state.RESPONSE_PROGRESS &&
      (VeronaProgressIncompleteValues.includes(unit.state.RESPONSE_PROGRESS))
    ) {
      reasons.push('responsesIncomplete');
    }
    return reasons;
  }

  static unitIsInaccessible(unit: Unit): boolean {
    if (unit.lockedAfterLeaving) return true;
    if (!unit.parent.locked) return false;
    if (
      (unit.parent.locked.by === 'code') &&
      (unit.localIndex === 0) &&
      (!unit.parent.locks.show) &&
      (!unit.parent.locks.time) &&
      (!unit.parent.locks.afterLeave)
    ) return false; // allow it to enter the first unit of a code-locked block to enter the code
    return true;
  }

  updateVariables(
    sequenceId: number,
    unitStateDataType: string = this.units[sequenceId].responseType || 'unknown',
    dataParts: KeyValuePairString = this.units[sequenceId].dataParts
  ): boolean {
    const isIqbStandard = unitStateDataType.match(/iqb-standard@(\d+)/);
    const iqbStandardVersion = isIqbStandard ? Number(isIqbStandard[1]) : 0;
    if (
      iqbStandardVersion < (this.mds.appConfig?.iqbStandardResponseTypeMin || NaN) ||
      iqbStandardVersion > (this.mds.appConfig?.iqbStandardResponseTypeMax || NaN)
    ) {
      return false;
    }
    const trackedVariables = Object.keys(this.units[sequenceId].variables);
    if (!trackedVariables.length) {
      return false;
    }

    let somethingChanged = false;
    Object.values(dataParts)
      .forEach(dataPart => {
        // Only response arrays contribute to the branch. Keep the original
        // text for storage, including other Player data in the same report.
        if (!/^\s*\[/.test(dataPart)) return;
        let data: unknown;
        try {
          data = JSON.parse(dataPart);
        } catch {
          return;
        }
        if (!Array.isArray(data)) {
          return;
        }
        data
          .forEach(variable => {
            if (variable === null || !isIQBVariable(variable)) {
              return;
            }
            if (!Object.hasOwn(this.units[sequenceId].variables, variable.id)) {
              // variable is not tracked
              return;
            }

            if (
              this.units[sequenceId].variables[variable.id].status === variable.status &&
              this.units[sequenceId].variables[variable.id].value === variable.value &&
              this.units[sequenceId].variables[variable.id].code === variable.code &&
              this.units[sequenceId].variables[variable.id].score === variable.score
            ) {
              // nothing has actually changed
              return;
            }

            this.units[sequenceId].variables[variable.id] = variable;
            somethingChanged = true;
          });
      });
    if (somethingChanged && this.units[sequenceId].scheme.length) {
      this.codeVariables(sequenceId);
    }

    return somethingChanged;
  }

  private codeVariables(sequenceId: number): void {
    const baseVars = Object.values(this.units[sequenceId].variables)
      .filter(vari => this.units[sequenceId].baseVariableIds.includes(vari.id));
    CodingSchemeFactory.code(baseVars, this.units[sequenceId].scheme)
      .forEach(variable => {
        if (variable.id in this.units[sequenceId].variables) {
          this.units[sequenceId].variables[variable.id] = variable;
        }
      });
  }

  evaluateConditions(): void {
    this.updateStates();
    this.onStateOptionChanged();
  }

  onStateOptionChanged(): void {
    this.updateAllShowLocks();
    this.saveConditionsTestState();
  }

  private updateStates(): void {
    if (!this.booklet?.states) return;
    const getVar =
      (unitAlias: string, variableId: string) => this.units[this.unitAliasMap[unitAlias]].variables[variableId];
    Object.values(this.booklet.states)
      .forEach(state => {
        const firstMatchingOption =
          Object.values(state.options)
            .find(option => {
              option.firstUnsatisfiedCondition =
                option.conditions
                  .findIndex(condition => !ConditionUtil.isSatisfied(condition, getVar));
              return option.firstUnsatisfiedCondition === -1;
            });
        state.current = firstMatchingOption?.id || state.options[Object.keys(state.options).length - 1].id;
      });
  }

  private updateAllShowLocks(): void {
    Object.values(this.testlets)
      .forEach(testlet => {
        if (!testlet.restrictions.show) return;
        const current =
          this.booklet?.states[testlet.restrictions.show.if].override ||
          this.booklet?.states[testlet.restrictions.show.if].current;
        testlet.locks.show = current !== testlet.restrictions.show.is;
      });
    this.updateAllLocks();
  }

  private saveConditionsTestState(): void {
    const bookletStates = Object.values(this.booklet?.states || {})
      .reduce(
        (agg, state) => {
          agg[state.id] = state.override || state.current;
          return agg;
        }, <{ [state: string]: string }>{});
    if (!Object.keys(bookletStates).length) return;
    this.addToTestStateBuffer('BOOKLET_STATES', JSON.stringify(bookletStates));
  }

  private checkAndSolveTimer(currentUnit: Unit, newUnit: Unit | null): Observable<LeaveCheckResult> {
    if (!this.currentTimerId) { // leaving unit is not in a timed block
      return of({ kind: 'allow' });
    }

    if (newUnit && newUnit.parent.timerId && // staying in the same timed block
      (newUnit.parent.timerId === this.currentTimerId)
    ) {
      return of({ kind: 'allow' });
    }

    const leaveWithoutConfirmation = (action: 'cancel' | 'interrupt', notify?: string): Observable<LeaveCheckResult> =>
      defer(this.prepareTimedBlockExit(action)).pipe(
        map(allowed => allowed ? { kind: 'allow', notify } : { kind: 'deny' })
      );

    if (this.testlets[this.currentTimerId].restrictions.timeMax?.leave === 'forbidden') {
      if (!this.testMode.forceTimeRestrictions) {
        return leaveWithoutConfirmation('interrupt', 'Im Testmodus wäre die Navigation vor Ablauf der Zeit nicht möglich.');
      }
      return of({ kind: 'deny', notify: 'Es darf erst weiter geblättert werden, wenn die Zeit abgelaufen ist.' });
    }

    if (this.testlets[this.currentTimerId].restrictions.timeMax?.leave === 'allowed') {
      return leaveWithoutConfirmation('cancel');
    }

    if (!this.testMode.forceTimeRestrictions) {
      return leaveWithoutConfirmation('interrupt',
        'Im normalen Testablauf wird beim Verlassen des zeitbegrenzten Blocks eine Warnung angezeigt.'
      );
    }

    return of({
      kind: 'confirm',
      title: this.cts.getCustomText('booklet_warningLeaveTimerBlockTitle'),
      content: this.cts.getCustomText('booklet_warningLeaveTimerBlockTextPrompt'),
      onConfirmed: this.prepareTimedBlockExit('cancel')
    });
  }

  private checkAndSolveCompleteness(currentUnit: Unit, newUnit: Unit | null): Observable<LeaveCheckResult> {
    const direction = (!newUnit || currentUnit.sequenceId < newUnit.sequenceId) ? 'forward' : 'backward';
    const reasons = this.checkCompleteness(currentUnit, direction);

    // if no testlet has no DenyNavigationOnIncomplete defined
    if (!reasons.length) {
      return of({ kind: 'allow' });
    }

    if (!this.testMode.forceNaviRestrictions) {
      const reasonTexts = {
        presentationIncomplete: 'Es wurde nicht alles gesehen oder abgespielt.',
        responsesIncomplete: 'Es wurde nicht alles bearbeitet.'
      };
      return of({
        kind: 'allow',
        notify: `Im Testmodus dürfte hier nicht ${(direction === 'forward') ? 'weiter' : ' zurück'} geblättert
      werden: ${reasons.map(r => reasonTexts[r]).join(' ')}`
      });
    }

    this._navigationDenial$.next({ sourceUnitSequenceId: currentUnit.sequenceId, reason: reasons });

    return of({
      kind: 'deny',
      infoDialog: {
        title: this.cts.getCustomText('booklet_msgNavigationDeniedTitle'),
        content: reasons
          .map(r => this.cts.getCustomText(`booklet_msgNavigationDeniedText_${r}`))
          .join(' ')
      }
    });
  }

  private checkAndSolveLeaveLocks(currentUnit: Unit, newUnit: Unit | null): Observable<LeaveCheckResult> {
    // no lockAfterLeaving defined for testlet
    if (!currentUnit.parent.restrictions.lockAfterLeaving) {
      return of({ kind: 'allow' });
    }

    const lockScope = currentUnit.parent.restrictions.lockAfterLeaving.scope;
    const leaveLock = (): string | undefined => {
      if (this.testMode.forceNaviRestrictions) {
        if (lockScope === 'testlet') {
          this.activateTestletLeaveLock(currentUnit.parent.id);
        }
        if (lockScope === 'unit') {
          this.activateUnitLeaveLock(currentUnit.sequenceId);
        }
        return undefined;
      }
      return `${lockScope} würde im Testmodus nun gesperrt werden.`;
    };

    if ((lockScope === 'testlet') && (newUnit?.parent.id === currentUnit.parent.id)) {
      return of({ kind: 'allow' });
    }

    if (currentUnit.parent.restrictions.lockAfterLeaving.confirm) {
      return of({
        kind: 'confirm',
        title: this.cts.getCustomText(`booklet_warningLeaveTitle-${lockScope}`),
        content: this.cts.getCustomText(`booklet_warningLeaveTextPrompt-${lockScope}`),
        onConfirmed: () => leaveLock()
      });
    }

    return of({ kind: 'allow', notify: leaveLock() });
  }

  // The only place that calls MessageService for the three checks above - shows whatever they
  // decided (confirm dialog / info dialog / nothing) and resolves the final true/false.
  //
  // `alsoEndsTest` (see willAlsoEndTest) is true when this navigation would, by itself, also end
  // the whole test - not just leave the current unit. TestControllerDeactivateGuard normally asks
  // its own separate "end the test?" question for that; when a 'confirm' result ends up showing a
  // dialog here anyway, we fold that into THIS dialog (one confirm covers both) instead of leaving
  // it to a second, separate one right after
  private resolveLeaveCheckResult(result: LeaveCheckResult, alsoEndsTest: boolean): Observable<boolean> {
    switch (result.kind) {
      case 'allow':
        return of(true);
      case 'deny':
        return result.infoDialog ?
          this.messageService.showInfoDialog(result.infoDialog).pipe(map(() => false)) :
          of(false);
      case 'confirm': {
        const authored = originalUiVersion() === '19.2';
        return this.messageService.showConfirmDialog({
          title: alsoEndsTest ? this.endTestTitle() : result.title,
          content: result.content,
          confirmText: authored ? this.cts.getCustomText('booklet_stayButtonLabel') : 'Hier bleiben',
          cancelText: authored ? this.cts.getCustomText('booklet_warningLeaveCancelButtonLabel') : 'Trotzdem weiter'
        }).pipe(
          concatMap(async cdresult => {
            if (cdresult !== false) {
              return false; // user chose "Hier bleiben" - stay
            }
            const confirmation = await result.onConfirmed();
            if (confirmation === false) {
              return false;
            }
            if (typeof confirmation === 'string' && confirmation) {
              this.ms.showSnackbar(confirmation);
            }
            if (!alsoEndsTest) {
              return true;
            }
            // terminateConfirmedLeave() transitions state$ away from RUNNING/PAUSED before this
            // resolves, so confirmEndTestIfNeeded() (called next, by TestControllerDeactivateGuard)
            // will see that and skip its own dialog/termination.
            await this.terminateConfirmedLeave();
            return true;
          })
        );
      }
      default:
        return of(true);
    }
  }

  private endTestTitle(): string {
    return originalUiVersion() === '19.2' ? this.cts.getCustomText('booklet_warningEndTestTitle') :
      'Sicher, dass du den Test beenden möchtest?';
  }

  canDeactivateUnit(nextStateUrl: string, ignoreRouterState?: boolean): Observable<boolean> {
    if (this.state$.getValue() === 'ERROR') {
      return of(true);
    }

    if (!this.currentUnit) {
      return of(true);
    }

    const currentUnit = this.currentUnit;

    if (this.currentUnit.parent.locked) {
      return of(true);
    }

    const segments = this.router.parseUrl(nextStateUrl).root.children[PRIMARY_OUTLET]?.segments;
    const unitSegment = segments?.[3]?.path;
    const newUnit = segments?.length === 4 &&
      segments[0].path === 'native-test' &&
      segments[1].path === this.nativeTestId &&
      segments[2].path === 'u' &&
      unitSegment && /^\d+$/.test(unitSegment) ?
      this.units[Number(unitSegment)] ?? null :
      null;

    const forceNavigation = ignoreRouterState ?? this.router.getCurrentNavigation()?.extras?.state?.force ?? false;
    if (forceNavigation) {
      this.interruptTimer();
      return of(true);
    }

    // The title and logo can already be visible while the server is starting
    // the timer. A missing currentTimerId during that request is not permission
    // to skip the block's exit rules. Forced operator actions stay immediate.
    const pending = this.pendingTimerEntry;
    if (pending?.unit === currentUnit) {
      return from(pending.ready.catch(() => false)).pipe(
        concatMap(entered => entered && this.nativeCurrent && this.currentUnit === currentUnit && pending.ownsEntry()
          ? this.canDeactivateUnit(nextStateUrl, false)
          : of(false))
      );
    }

    const alsoEndsTest = this.willAlsoEndTest(nextStateUrl);
    const starterNavigation = !this.testMode.saveResponses && segments?.[0]?.path === 'native-start'
      ? this.router.getCurrentNavigation?.()?.id : undefined;

    return from([
      this.checkAndSolveCompleteness.bind(this),
      this.checkAndSolveTimer.bind(this),
      this.checkAndSolveLeaveLocks.bind(this)
    ])
      .pipe(
        concatMap(check => check(currentUnit, newUnit)),
        // show each check's own FYI toast (`result.notify`) as it flows through, in order - not
        // just the last one's, since an earlier check's "allow" can carry a notice even when a
        // later check goes on to decide the final outcome
        tap(result => {
          if (result.kind === 'confirm' || !result.notify) return;
          this.ms.showSnackbar(result.notify);
          if (result.kind === 'allow' && starterNavigation !== undefined && this.nativeCurrent) {
            rememberStarterNotice(this.nativeHttp.ownerScope, starterNavigation, result.notify);
          }
        }),
        takeWhile(result => result.kind === 'allow', true),
        last(),
        concatMap(result => this.resolveLeaveCheckResult(result, alsoEndsTest))
      );
  }

  // Whether navigating to `nextStateUrl` would also end the test - not just leave the current unit.
  willAlsoEndTest(nextStateUrl: string): boolean {
    if (!this.testMode.saveResponses) {
      return false;
    }
    // Only navigation within this immutable native run keeps the test open.
    const segments = this.router.parseUrl(nextStateUrl).root.children[PRIMARY_OUTLET]?.segments;
    if (segments?.[0]?.path === 'native-test' && segments[1]?.path === this.nativeTestId) {
      return false; // still inside the running test, not actually exiting it
    }
    return this.isOngoingForExit();
  }

  private isOngoingForExit(): boolean {
    const status = this.state$.getValue();
    // IQB 19.2 applies the same end-of-test decision to active and paused
    // sessions. Both guards must agree, including for a combined dialog.
    return status === 'RUNNING' || (status === 'PAUSED' &&
      (originalUiVersion() === '19.2' || !this.shouldShowConfirmationUI()));
  }

  // Both UnitDeactivateGuard and TestControllerDeactivateGuard call this - instead of
  // canDeactivateUnit directly - whenever the navigation is leaving a unit page.
  // So without sharing this exact check - and its result - both guards could independently run
  // the checks above and pop their dialogs on top of one another. `shareReplay(1)` makes sure the
  // underlying checks - and any dialog they show - only run once, no matter which guard
  // subscribes first or how many do. Keyed by the current navigation's id (not the URL) so a
  // *later*, unrelated navigation to the same URL always gets a fresh check instead of a stale
  // cached result.
  private pendingUnitDeactivationCheck: { navigationId: number; result$: Observable<boolean> } | null = null;

  getUnitDeactivationCheck(nextStateUrl: string): Observable<boolean> {
    const navigationId = this.router.getCurrentNavigation()?.id ?? -1;
    if (this.nativeHttp.hasUnsecuredUnitWrites) {
      const current = this.currentUnit;
      return this.nativeHttp.waitForActiveUnitWrites().pipe(concatMap(saved =>
        saved && this.nativeCurrent && this.currentUnit === current &&
        (this.router.getCurrentNavigation()?.id ?? -1) === navigationId
          ? this.getUnitDeactivationCheck(nextStateUrl) : of(false)
      ));
    }
    if (!this.pendingUnitDeactivationCheck || this.pendingUnitDeactivationCheck.navigationId !== navigationId) {
      this.pendingUnitDeactivationCheck = {
        navigationId,
        result$: this.canDeactivateUnit(nextStateUrl).pipe(shareReplay(1))
      };
    }
    return this.pendingUnitDeactivationCheck.result$;
  }

  // Terminates the test as a consequence of the user confirming they want to leave/end it.
  private async terminateConfirmedLeave(): Promise<void> {
    const leaveInfo = this.router.getCurrentNavigation()?.extras.info;
    // Termination replaces the guard's pending navigation with its own Starter navigation.
    const starterFocusInfo = leaveInfo && typeof leaveInfo === 'object' && 'starterHomeFocusOwner' in leaveInfo
      ? leaveInfo : undefined;
    await this.closeAllBuffers(`setUnitNavigationRequest(${UnitNavigationTarget.PAUSE} NEXT`);
    await this.terminateTest(
      'BOOKLETLOCKEDbyTESTEE', true, this.booklet?.config.lock_test_on_termination === 'ON', starterFocusInfo
    );
    this.cts.restoreDefault(false);
  }

  async confirmEndTestIfNeeded(): Promise<boolean> {
    if (this.testMode.saveResponses) {
      if (this.isOngoingForExit()) {
        const showConfirmationUI = this.shouldShowConfirmationUI();
        // this whole inner block mimics setUnitNavigationRequest(PAUSE), without manually triggering router.navigate()
        // in order to correctly return a redirect, instead of hacking (router.navigate + return false)
        if (!this.booklet) {
          throw new AppError({
            label: 'Kein Booklet gefunden.',
            description: ''
          });
        }
        // IQB 19.2 allows a silent exit only when the participant can re-enter the test.
        const silentExit = originalUiVersion() === '19.2' && !showConfirmationUI &&
          this.booklet.config.lock_test_on_termination === 'OFF';
        const isLeaveConfirmed = silentExit || await firstValueFrom(
          this.messageService.showConfirmDialog({
            title: this.endTestTitle(),
            content: ''
          })
        );
        if (isLeaveConfirmed !== true) return false;
        await this.terminateConfirmedLeave();
        return true;
      }
    }
    return true;
  }

  shouldShowConfirmationUI(): boolean {
    return !(this.booklet?.config.silent_mode === 'TRUE' &&
           (this.testMode.forceTimeRestrictions || this.testMode.forceNaviRestrictions));
  }

  addSharedParameters(parameters: SharedParameter[]) {
    if (!Array.isArray(parameters) || !parameters.length) return;

    let hasChanged = false;

    parameters.forEach(param => {
      if (typeof param?.key === 'string' && param.key && typeof param.value === 'string' &&
        (param.value !== '' || originalUiVersion() !== '19.0')) {
        hasChanged = this.addSharedParameter(param.key, param.value) || hasChanged;
      }
    });

    if (hasChanged) {
      this.addToTestStateBuffer('SHARED_PARAMETERS', JSON.stringify(this.sharedParameters));
      this.configChanged$.next();
    }
  }

  private addSharedParameter(key: string, value: string): boolean {
    const existingParam = this.sharedParameters.find(p => p.key === key);
    if (existingParam) {
      if (existingParam.value === value) return false;
      existingParam.value = value;
    } else {
      this.sharedParameters.push({key, value});
    }
    return true;
  }
}

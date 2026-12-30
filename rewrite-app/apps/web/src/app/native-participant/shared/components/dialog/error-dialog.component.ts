import { ChangeDetectorRef,Component, inject, type OnInit } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import type { AppError } from '../../../app.interfaces';
import { TestControllerService } from '../../../test-controller/services/test-controller.service';
import { MainDataService } from '../../services/maindata/maindata.service';
import { MAT_DIALOG_DATA, MatDialogActions, MatDialogContent, MatDialogTitle } from '@angular/material/dialog';
import { distinctUntilChanged, Subscription } from 'rxjs';
import { MatExpansionPanel, MatExpansionPanelHeader, MatExpansionPanelTitle } from '@angular/material/expansion';
import UAParser from 'ua-parser-js';
import { MatButton } from '@angular/material/button';
import {NativeMonitorIconComponent as MatIcon} from '../../../../native-monitor/native-monitor-icon.component';
import {originalErrorTimestamp} from '../../../../original-error-timestamp';
import {originalUiVersion} from '../../../original-participant-bookmark';
import {copyBugReportText, downloadBugReportText} from '../../../../bug-report-file';
import {VeronaAPIService} from '../../../test-controller/services/verona-api.service';
import {buildNativeRunBugReport, nativeRunReportUrl, redactRunDiagnostic} from '../../../native-run-bug-report';

const previousErrorLimit = 5;
type DialogError = Pick<AppError, 'type' | 'testMode' | 'label' | 'description' | 'errorId' | 'details' | 'stack'>;
type PreviousError = Pick<DialogError, 'label' | 'description' | 'errorId' | 'details'>;
export interface TerminalRuntimeErrorNotice {
  message: string;
  error: Pick<DialogError, 'type' | 'label' | 'description'>;
  timestamp: string;
  booklet: string;
  mode: string;
}
export interface TerminalRuntimeErrorHandoff {
  runtimeErrorNotice: TerminalRuntimeErrorNotice | undefined;
  runtimeErrorOwner: AbortSignal;
  retireRunDialog: (() => void) | undefined;
}
type TerminalErrorDialogData = {notice: TerminalRuntimeErrorNotice; reload: () => void};

function rememberError(history: PreviousError[], error: DialogError | null): void {
  if (!error) return;
  history.push({
    label: error.label,
    description: error.description.slice(0, 512),
    errorId: error.errorId,
    details: error.details?.slice(0, 1024)
  });
  if (history.length > previousErrorLimit) history.shift();
}

@Component({
  selector: 'app-error',
  imports: [
    AsyncPipe,
    MatDialogTitle,
    MatExpansionPanel,
    MatExpansionPanelHeader,
    MatExpansionPanelTitle,
    MatButton,
    MatIcon,
    MatDialogContent,
    MatDialogActions
  ],
  template: `
    @let unsecured = unsecured$ | async;
    @let pendingState = pendingState$ | async;
    <h2 mat-dialog-title><mat-icon [svgIcon]="'error'"></mat-icon>{{error?.label}}</h2>
    <mat-dialog-content>
      @if (error?.errorId) {
        <p><b>Error-Id:</b> {{error?.errorId}} {{error?.testMode ? '(test-mode: ' + error?.testMode + ')' : ''}}</p>
      }
      @if (unsecured) {
        <p role="alert">
          Die Antwort ist noch nicht sicher gespeichert. Bitte diesen Tab geöffnet lassen.
          Prüfen Sie die Internetverbindung und den freien Speicherplatz.
        </p>
        @if (retryFailed) {
          <p role="status">Die Antwort konnte noch nicht gesichert werden. Versuchen Sie es erneut.</p>
        }
      } @else if (pendingState) {
        <p role="alert">
          Der Testverlauf ist nur in diesem Tab gesichert. Bitte diesen Tab geöffnet lassen,
          bis der Testverlauf übertragen wurde.
        </p>
        @if (retryFailed) {
          <p role="status">Die Übertragung ist noch nicht abgeschlossen. Versuchen Sie es erneut.</p>
        }
      } @else if (errorMessage) {
        <p style="white-space: pre-wrap">
          {{ errorMessage }}
        </p>
      } @else {
        @switch (error?.type) {
          @case ('network') {
            Leider ist ein Verbindungsfehler aufgetreten.
            Prüfen Sie Ihre Internetverbindung, laden Sie die Seite neu und probieren es noch einmal.
          }
          @case ('network_temporally') {
            Leider ist ein (vermutlich vorübergehender) Verbindungsfehler aufgetreten.
            Prüfen Sie Ihre Internetverbindung, laden Sie die Seite neu und probieren es noch einmal.
          }
          @case ('session') {
            Haben Sie sich eventuell auf einem anderen Gerät oder Browserfenster angemeldet?
            Versuchen Sie, sich neu anzumelden.
          }
          @case ('warning') {}
          @default {
            Es ist ein Programmfehler aufgetreten.
            Laden Sie die Seite neu und probieren es noch einmal. Sollte das Problem weiterhin bestehen bleiben,
            melden Sie es dem zuständigen Systemadministrator.
          }
        }
      }
      <mat-expansion-panel>
        <mat-expansion-panel-header>
          <mat-panel-title>
            Fehlerdetails
          </mat-panel-title>
        </mat-expansion-panel-header>
        <h3>Fehlerbericht: {{error?.label}}</h3>
        <p [innerHtml]="error?.description"></p>
        @if (error?.errorId) {
          <p><b>Error-Id:</b> {{error?.errorId}}</p>
        }
        <p><b>Zeitpunkt:</b> {{timestamp}}</p>
        <p><b>Url: </b>{{url}}</p>
        <p><b>Browser: </b>{{browser?.browser?.name}} {{browser?.browser?.version}}</p>
        <p><b>Betriebssystem: </b>{{browser?.os?.name}} {{browser?.os?.version}}</p>
        <p><b>Gerät: </b>{{browser?.device?.type}} {{browser?.device?.vendor}} {{browser?.device?.model}}</p>
        @if (!modern) { <p><b>Booklet: </b>{{bookletName}}</p> }
        <p><b>Login: </b>{{loginName}}</p>
        @if (!modern) { <p><b>Mode: </b>{{modeLabel}}</p> }
        <p>{{error?.details}}</p>

        @if (!modern && errorBuffer.length) {
          <p><b>Weitere Fehler:</b></p>
          <div>
            @for (err of errorBuffer; track $index) {
              <p><b>{{err.label}}: </b>{{err.description}}</p>
              @if (err.errorId) {
                <p><b>Error-Id:</b> {{err.errorId}}</p>
              }
              <p>{{err.details}}</p>
            }
          </div>
        }
        @if (error && !terminal) {
          <button mat-button type="button" aria-controls="native-run-bug-report"
            [attr.aria-expanded]="!!reportText" (click)="toggleReport()">
            {{reportText ? 'Fehlerbericht ausblenden' : 'Fehlerbericht anzeigen'}}
          </button>
          <section id="native-run-bug-report" aria-labelledby="native-run-bug-report-title" [hidden]="!reportText">
            @if (reportText) {
              <h3 id="native-run-bug-report-title">Bereinigter Fehlerbericht</h3>
              <pre tabindex="0" aria-labelledby="native-run-bug-report-title">{{reportText}}</pre>
              <button mat-button type="button" (click)="copyReport()">Kopieren</button>
              <button mat-button type="button" (click)="downloadReport()">Herunterladen</button>
              <p role="status">{{reportStatus}}</p>
            }
          </section>
        }
      </mat-expansion-panel>
    </mat-dialog-content>
    <mat-dialog-actions>
      @if (unsecured || pendingState || saving) {
        <button mat-raised-button type="button" (click)="retryAnswer()" [disabled]="saving">
          {{ saving ? 'Antwort wird gespeichert …' : 'Erneut speichern' }}
        </button>
      } @else {
        <button mat-raised-button (click)="onClose()" data-cy="close">
          Schließen und neu laden
        </button>
      }
    </mat-dialog-actions>
  `,
  styles: `
    .mat-mdc-dialog-actions {
      --mat-dialog-actions-alignment: center;
    }
    h2 mat-icon {
      margin-right: 15px;
      color: #A92319
    }
    .mat-expansion-panel {
      margin-bottom: 10px;
    }
    pre {
      max-height: 14rem;
      overflow: auto;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
  `
})
export class ErrorDialogComponent implements OnInit {
  protected readonly modern = originalUiVersion() === '19.2';
  private readonly detector=inject(ChangeDetectorRef);
  private readonly data = inject<string | TerminalErrorDialogData | null>(MAT_DIALOG_DATA);
  protected readonly terminal = typeof this.data === 'object' && this.data !== null ? this.data : undefined;
  private readonly tcs = this.terminal ? undefined : inject(TestControllerService);
  private readonly mainDataService = this.terminal ? undefined : inject(MainDataService);
  protected readonly unsecured$ = this.mainDataService?.http.unitStorageUnsecured$;
  protected readonly pendingState$ = this.mainDataService?.http.tabTestPending$;
  protected saving = false;
  protected retryFailed = false;
  private readonly lease = this.terminal || this.mainDataService?.appError?.type === 'verona_player_runtime_error' ?
    undefined : inject(VeronaAPIService).channel.ownedLease();
  readonly errorMessage = typeof this.data === 'string' ? this.data : this.terminal?.notice.message ?? '';
  private appErrorSubscription: Subscription | null = null;
  private readonly displayedPlayerErrors = new Set<string>();
  private diagnosticError: DialogError | null = null;
  private diagnosticHistory: PreviousError[] = [];
  private receivedAt = 0;
  private reportId = '';
  protected reportText = '';
  protected reportStatus = '';

  error: DialogError | null = null;
  errorBuffer: PreviousError[] = [];
  loginName: string = '??';
  timestamp = originalErrorTimestamp(-1);
  url: string = '';
  browser: UAParser.IResult | null = null;

  get bookletName(): string {return this.terminal?.notice.booklet ?? (this.tcs?.booklet?.metadata?.label || this.tcs?.booklet?.metadata?.id || '');}
  get modeLabel(): string {return this.terminal?.notice.mode ?? this.tcs?.testMode.modeLabel ?? '';}

  constructor() {
    const authData = this.mainDataService?.getAuthData();
    if (authData) {
      this.loginName = authData.displayName;
    }
  }

  ngOnInit(): void {
    this.browser = new UAParser().getResult();
    if (this.terminal) {
      this.error = this.terminal.notice.error;
      this.timestamp = this.terminal.notice.timestamp;
      this.loginName = '';
      return;
    }
    this.mainDataService!.ownerScope.addEventListener('abort', this.clearReport, {once: true});
    this.lease?.signal.addEventListener('abort', this.clearReport, {once: true});
    this.appErrorSubscription = this.mainDataService!.appError$
      .pipe(distinctUntilChanged())
      .subscribe(err => {
        if (!err || !this.reportIsOwned) {
          this.clearReport();
          this.detector.markForCheck();
          return;
        }
        rememberError(this.diagnosticHistory, this.diagnosticError);
        const errorId = redactRunDiagnostic(err.errorId, 128).replace(/\s+/g, ' ').trim();
        const stack = redactRunDiagnostic(err.stack, 8192);
        this.diagnosticError = {
          type: err.type,
          testMode: err.testMode,
          label: redactRunDiagnostic(err.label, 256).replace(/\s+/g, ' ').trim(),
          description: redactRunDiagnostic(err.description, 4096),
          errorId,
          details: err.details === err.stack ? stack : redactRunDiagnostic(err.details, 4096),
          stack
        };
        this.receivedAt = Date.now();
        this.reportId = errorId || (globalThis.crypto?.randomUUID?.() ?? String(this.receivedAt));
        this.url = nativeRunReportUrl();
        // Source presents each stack and error ID once. The support report
        // still needs the latest notification and its preceding diagnostics.
        const playerErrorKey = (err.stack ?? '') + (err.errorId ?? '');
        if (err.type !== 'verona_player_runtime_error' || !this.displayedPlayerErrors.has(playerErrorKey)) {
          if (err.type === 'verona_player_runtime_error') this.displayedPlayerErrors.add(playerErrorKey);
          rememberError(this.errorBuffer, this.error);
          this.error = this.diagnosticError;
          this.timestamp = originalErrorTimestamp(this.receivedAt);
        }
        if (this.reportText) this.openReport();
        this.detector.markForCheck();
      });
  }

  private get reportIsOwned(): boolean {
    return !!this.mainDataService?.http.isCurrent && !this.lease?.signal.aborted;
  }

  terminalNotice(): TerminalRuntimeErrorNotice | undefined {
    if (!this.reportIsOwned || this.error?.type !== 'verona_player_runtime_error') return undefined;
    // The handoff keeps the visible, redacted notice. Run diagnostics, login,
    // URL, and support report never leave their live Run context.
    const {type, label, description} = this.error;
    return {message:this.errorMessage, error:{type,label,description}, timestamp:this.timestamp,
      booklet:redactRunDiagnostic(this.bookletName,256), mode:redactRunDiagnostic(this.modeLabel,128)};
  }

  private openReport(): void {
    if (!this.reportIsOwned || !this.diagnosticError) return;
    this.reportText = buildNativeRunBugReport(this.diagnosticError, this.reportId, this.receivedAt, this.url,
      this.diagnosticHistory.map(err => `${err.label}: ${err.description}`));
    this.reportStatus = '';
  }

  protected toggleReport(): void {
    if (this.reportText) {
      this.reportText = '';
      this.reportStatus = '';
    } else {
      this.openReport();
    }
  }

  protected async copyReport(): Promise<void> {
    const text = this.reportText;
    if (!this.reportIsOwned || !text) return;
    let status = 'Fehlerbericht kopiert.';
    try {
      await copyBugReportText(text);
    } catch {
      status = 'Der Fehlerbericht konnte nicht kopiert werden. Bitte herunterladen.';
    }
    if (this.reportIsOwned && this.reportText === text) {
      this.reportStatus = status;
      this.detector.markForCheck();
    }
  }

  protected downloadReport(): void {
    if (!this.reportIsOwned || !this.reportText) return;
    downloadBugReportText(this.reportText);
    this.reportStatus = 'Fehlerbericht heruntergeladen.';
  }

  private readonly clearReport = () => {
    this.error = null;
    this.errorBuffer = [];
    this.displayedPlayerErrors.clear();
    this.diagnosticError = null;
    this.diagnosticHistory = [];
    this.reportText = '';
    this.reportStatus = '';
    this.reportId = '';
    this.receivedAt = 0;
    this.url = '';
  };

  private get pendingSave(): boolean {
    const http = this.mainDataService?.http;
    return !!http && (http.hasUnsecuredUnitWrites || http.hasPendingTabTestWrites);
  }

  protected async retryAnswer(): Promise<void> {
    if (this.saving || !this.reportIsOwned || !this.tcs || !this.pendingSave) return;
    this.saving = true;
    this.retryFailed = false;
    try {
      await this.tcs.retryPendingAnswers();
    } finally {
      this.saving = false;
      if (this.reportIsOwned) {
        this.retryFailed = this.pendingSave;
        this.detector.markForCheck();
      }
    }
  }

  protected onClose() {
    if (this.terminal) {
      this.terminal.reload();
      return;
    }
    if (this.saving || this.pendingSave) return;
    const resetAuthData = this.error?.type === 'session';
    this.mainDataService!.reloadPage(resetAuthData);
  }

  ngOnDestroy(): void {
    this.mainDataService?.ownerScope.removeEventListener('abort', this.clearReport);
    this.lease?.signal.removeEventListener('abort', this.clearReport);
    this.appErrorSubscription?.unsubscribe();
    this.clearReport();
    this.loginName = '';
    this.browser = null;
  }
}

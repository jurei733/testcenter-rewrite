import { Injectable, TemplateRef, inject } from '@angular/core';
import { NativeOwnedDialog as MatDialog } from '../../native-owned-overlays';
import { Observable } from 'rxjs';
import { InfoDialogComponent } from '../components/dialog/info-dialog.component';
import { ThemeService } from './theme.service';
import { MainDataService } from './maindata/maindata.service';
import { type ToastContent, ToastService } from './toast.service';
import { ConfirmDialogComponent } from '../components/dialog/confirm-dialog.component';
import { ErrorDialogComponent, type TerminalRuntimeErrorHandoff } from '../components/dialog/error-dialog.component';
import { NativeMonitorSessionService } from '../../../native-monitor/native-session.service';

@Injectable({
  providedIn: 'root'
})
export class MessageService {
  private readonly session = inject(NativeMonitorSessionService);
  private runtimeDialog?: {component?: ErrorDialogComponent; retire?: () => void};
  constructor(private dialog: MatDialog, private toastService: ToastService,
              private mds: MainDataService, private themeService: ThemeService) {}

  /**
   * Shows a toast message. Multiple messages triggered in quick succession are
   * stacked on top of each other instead of replacing one another, and each is
   * dismissed independently after its own `duration`.
   *
   * `text` is either a plain string, or an array mixing plain strings with
   * `{ emphasized: '...' }` markers.
   *
   * Pass `duration <= 0` to show the message indefinitely.
   *
   * Returns an observable that emits once this particular toast has been dismissed.
   */
  showSnackbar(text: ToastContent, actionText: string = 'Schließen', duration: number = 5000): Observable<void> {
    return this.toastService.showSnackbar(text, actionText, duration);
  }

  openSnackbar(text:ToastContent,actionText:string,duration:number){return this.toastService.openSnackbar(text,actionText,duration);}

  showConfirmDialog(dialogData: ConfirmDialogData): Observable<boolean> {
    // Any kind of admin or group-monitor is assumed to be adult and gets
    // the unsafe mode, regardless of the theme.
    const userClaims = this.mds.getAuthData()?.claims;
    const isAdmin: boolean =
      typeof userClaims?.superAdmin !== 'undefined' ||
      userClaims?.workspaceAdmin !== undefined ||
      userClaims?.testGroupMonitor !== undefined;
    const safeMode: boolean = !isAdmin && this.themeService.activeTheme.targetAudience === 'children';
    return this.dialog.open(ConfirmDialogComponent, {
      data: { ...dialogData, safeMode },
      panelClass: 'original-participant-confirmation-dialog',
      autoFocus: 'dialog'
    }).afterClosed();
  }

  showInfoDialog(dialogData: DialogData): Observable<boolean> {
    return this.dialog.open(InfoDialogComponent, {
      data: dialogData,
      panelClass: 'original-participant-confirmation-dialog',
      autoFocus: 'dialog'
    }).afterClosed();
  }

  showErrorDialog(errorMessage?: string): void {
    const panelClass = ['original-participant-error-dialog'];
    if (this.mds.appError?.stackedBackdrop) panelClass.push('original-participant-stacked-error-dialog');
    const runtime = this.mds.appError?.type === 'verona_player_runtime_error';
    const ref = this.dialog.open(ErrorDialogComponent, {
      data: errorMessage,
      panelClass,
      disableClose: true,
      autoFocus: 'dialog'
    }, runtime ? 'run' : 'player');
    this.runtimeDialog = runtime ? ref : undefined;
  }

  terminalRuntimeError(): TerminalRuntimeErrorHandoff | undefined {
    const notice = this.runtimeDialog?.component?.terminalNotice();
    const owner = this.session.accessSignal;
    if (notice && !owner.aborted) return {
      runtimeErrorNotice:notice,runtimeErrorOwner:owner,retireRunDialog:this.runtimeDialog?.retire
    };
  }
}

interface BaseDialogData {
  title: string;
}

// Dialog content can be either a string or a template. Template can be used for formatted content.
export type DialogData =
  (BaseDialogData & { content: string; contentTemplate?: never }) |
  (BaseDialogData & { content?: never; contentTemplate: TemplateRef<unknown> });

export type ConfirmDialogData = DialogData & {
  confirmText? : string;
  cancelText? : string;
  safeMode?: boolean;
  onConfirm?: () => void;
};

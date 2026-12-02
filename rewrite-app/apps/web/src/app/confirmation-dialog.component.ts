import { CommonModule } from "@angular/common";
import {
  Component,
  ElementRef,
  ViewChild,
  inject
} from "@angular/core";
import type { AfterViewChecked, DoCheck, OnDestroy } from "@angular/core";

import { ConfirmationDialogService } from "./confirmation-dialog.service";
import { InterfaceModeService } from "./interface-mode.service";
import { OriginalSystemCheckSavedDialogLauncherComponent } from "./original-system-check-saved-dialog.component";
import { PasswordConfirmationDialogComponent } from "./password-confirmation-dialog.component";
import { OriginalPasswordConfirmationLauncherComponent } from "./original-password-confirmation-launcher.component";

@Component({
  selector: "app-confirmation-dialog",
  standalone: true,
  imports: [CommonModule, OriginalSystemCheckSavedDialogLauncherComponent, PasswordConfirmationDialogComponent, OriginalPasswordConfirmationLauncherComponent],
  template: `
    <ng-container *ngIf="confirmation.dialog() as dialog">
    @if (dialog.passwordSubmit) {
      @for (request of [dialog]; track request.requestId) {
        @if (useOriginalPasswordDialog) {
          @defer (on immediate) { <app-original-password-confirmation-launcher (failed)="fallbackPasswordDialog(request.requestId)" /> }
        } @else {
        @defer (on immediate) { <app-password-confirmation-dialog /> }
        }
      }
    } @else if (useOriginalSavedReportDialog) {
      @for (request of [dialog]; track request.requestId) {
      @defer (when useOriginalSavedReportDialog) {
        <app-original-system-check-saved-dialog-launcher [title]="request.title" [message]="request.message"
          (closed)="resolveOriginalSavedDialog(request.requestId, $event)" />
      }
      }
    } @else {
    <section
      id="globalConfirmationBackdrop"
      class="confirmation-backdrop"
      (keydown)="handleKeydown($event)"
    >
      <article
        id="globalConfirmationDialog"
        class="confirmation-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="globalConfirmationTitle"
        aria-describedby="globalConfirmationMessage"
      >
        @if (dialog.presentation !== "original-delegated-administration" && dialog.presentation !== "original-delegated-administration-batch") {
          <span class="eyebrow">Confirm action</span>
        }
        <h2 id="globalConfirmationTitle">{{ dialog.title }}</h2>
        <p #confirmationMessage id="globalConfirmationMessage"
          [class.batch-message]="dialog.presentation === 'original-delegated-administration-batch'"
          [attr.tabindex]="dialog.presentation === 'original-delegated-administration-batch' ? 0 : null">{{ dialog.message }}</p>
        <label
          *ngIf="dialog.verification as verification"
          class="confirmation-verification"
          for="globalConfirmationVerificationInput"
        >
          <span>{{ verification.label }}</span>
          <input
            #verificationInput
            id="globalConfirmationVerificationInput"
            type="text"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            [value]="verificationValue"
            (input)="updateVerification($event)"
          />
          <small>
            Type <code>{{ verification.expectedValue }}</code> to continue.
          </small>
        </label>
        <div class="actions">
          <button
            *ngIf="dialog.showCancel"
            #cancelButton
            id="globalConfirmationCancelButton"
            class="secondary"
            type="button"
            (click)="confirmation.resolve(false)"
          >{{ dialog.cancelLabel }}</button>
          <button
            #confirmButton
            id="globalConfirmationConfirmButton"
            type="button"
            [class.primary]="dialog.tone === 'primary'"
            [class.danger]="dialog.tone === 'danger'"
            [disabled]="!canConfirm(dialog)"
            (click)="confirmation.resolve(true)"
          >{{ dialog.confirmLabel }}</button>
        </div>
      </article>
    </section>
    }
    </ng-container>
  `,
  styles: `
    .confirmation-backdrop {
      position: fixed;
      z-index: 1100;
      inset: 0;
      display: grid;
      place-items: center;
      padding: 24px;
      background: rgba(20, 35, 38, 0.72);
      backdrop-filter: blur(5px);
    }

    .confirmation-dialog {
      display: grid;
      gap: 18px;
      width: min(100%, 560px);
      padding: clamp(24px, 5vw, 42px);
      border: 1px solid var(--line);
      border-radius: var(--radius-xl);
      background: var(--surface, #fff);
      box-shadow: 0 28px 80px rgba(8, 22, 25, 0.36);
    }

    .confirmation-dialog h2,
    .confirmation-dialog p {
      margin: 0;
    }

    .confirmation-dialog p {
      color: var(--muted);
      line-height: 1.5;
      white-space: pre-line;
    }

    .confirmation-dialog p.batch-message {
      max-block-size: 45dvh;
      overflow: auto;
      overflow-wrap: anywhere;
    }

    .confirmation-verification {
      display: grid;
      gap: 8px;
      font-weight: 700;
    }

    .confirmation-verification input {
      width: 100%;
      box-sizing: border-box;
    }

    .confirmation-verification small {
      color: var(--muted);
      font-weight: 500;
      line-height: 1.4;
    }

    .confirmation-verification code {
      color: var(--text, var(--ink));
      overflow-wrap: anywhere;
    }
  `
})
export class ConfirmationDialogComponent
  implements AfterViewChecked, DoCheck, OnDestroy
{
  readonly confirmation = inject(ConfirmationDialogService);
  private readonly interfaceMode = inject(InterfaceModeService);
  get useOriginalSavedReportDialog(): boolean {
    const dialog = this.confirmation.dialog();
    return this.interfaceMode.mode() === "original" && dialog?.presentation === "original-system-check-saved" && dialog.verification === null;
  }

  resolveOriginalSavedDialog(requestId: number, confirmed: boolean): void {
    if (this.confirmation.dialog()?.requestId === requestId) {
      this.confirmation.resolve(confirmed);
    }
  }

  verificationValue = "";

  @ViewChild("verificationInput")
  private verificationInput?: ElementRef<HTMLInputElement>;

  @ViewChild("confirmationMessage")
  private confirmationMessage?: ElementRef<HTMLElement>;

  @ViewChild("cancelButton")
  private cancelButton?: ElementRef<HTMLButtonElement>;

  @ViewChild("confirmButton")
  private confirmButton?: ElementRef<HTMLButtonElement>;

  private activeRequestId: number | null = null;
  private focusedRequestId: number | null = null;
  private originalPasswordRequestId: number | null = null;
  get useOriginalPasswordDialog(): boolean {
    return this.originalPasswordRequestId !== null
      && this.confirmation.dialog()?.requestId === this.originalPasswordRequestId;
  }
  fallbackPasswordDialog(requestId: number): void {
    if (this.confirmation.dialog()?.requestId === requestId) this.originalPasswordRequestId = null;
  }

  ngDoCheck(): void {
    const requestId = this.confirmation.dialog()?.requestId ?? null;
    if (requestId === this.activeRequestId) {
      return;
    }
    this.activeRequestId = requestId;
    const dialog = this.confirmation.dialog();
    // Pin a renderer for the entire request. Changing interface preference
    // cannot remount a pending controller, erase its busy guard or resubmit it.
    this.originalPasswordRequestId = this.interfaceMode.mode() === "original"
      && dialog?.passwordSubmit && dialog.originalPasswordDialog && !dialog.verification ? requestId : null;
    this.verificationValue = "";
  }

  ngAfterViewChecked(): void {
    if (this.useOriginalSavedReportDialog || this.confirmation.dialog()?.passwordSubmit) { this.focusedRequestId = null; return; }
    const requestId = this.confirmation.dialog()?.requestId ?? null;
    if (requestId === null) {
      this.focusedRequestId = null;
      return;
    }
    if (requestId === this.focusedRequestId) {
      return;
    }
    this.focusedRequestId = requestId;
    if (this.confirmation.dialog()?.verification) {
      this.verificationInput?.nativeElement.focus();
    } else if (!this.confirmation.dialog()?.showCancel) {
      this.confirmButton?.nativeElement.focus();
    } else {
      this.cancelButton?.nativeElement.focus();
    }
  }

  ngOnDestroy(): void {
    this.confirmation.resolve(false);
  }

  handleKeydown(event: KeyboardEvent): void {
    if (event.key === "Escape") {
      event.preventDefault();
      this.confirmation.resolve(false);
      return;
    }
    if (event.key !== "Tab") {
      return;
    }

    const focusableElements = [
      this.confirmation.dialog()?.presentation === "original-delegated-administration-batch"
        ? this.confirmationMessage?.nativeElement : undefined,
      this.verificationInput?.nativeElement,
      this.cancelButton?.nativeElement,
      this.confirmButton?.nativeElement
    ].filter(
      (element): element is HTMLElement =>
        element !== undefined && (!("disabled" in element) || !element.disabled)
    );
    if (focusableElements.length === 0) {
      return;
    }
    const firstElement = focusableElements[0];
    const lastElement = focusableElements.at(-1);
    if (event.shiftKey && globalThis.document.activeElement === firstElement) {
      event.preventDefault();
      lastElement?.focus();
    } else if (
      !event.shiftKey &&
      globalThis.document.activeElement === lastElement
    ) {
      event.preventDefault();
      firstElement?.focus();
    }
  }

  updateVerification(event: Event): void {
    this.verificationValue = (event.target as HTMLInputElement).value;
  }

  canConfirm(dialog: {
    verification: { expectedValue: string } | null;
  }): boolean {
    return (
      dialog.verification === null ||
      this.verificationValue === dialog.verification.expectedValue
    );
  }
}

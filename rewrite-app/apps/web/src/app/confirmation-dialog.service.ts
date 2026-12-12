import { Injectable, signal } from "@angular/core";

export type ConfirmationDialogTone = "primary" | "danger";
type ConfirmationDialogPresentation = "original-system-check-saved" | "original-delegated-administration" |
  "original-delegated-administration-batch";

export type ConfirmationDialogVerification = {
  label: string;
  expectedValue: string;
};

export type OriginalPasswordDialogCopy = {
  title: string;
  message: string;
  confirmLabel: string;
  wrapMessage?: boolean;
};

export type ConfirmationDialogRequest = {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  showCancel?: boolean;
  tone?: ConfirmationDialogTone;
  verification?: ConfirmationDialogVerification;
  presentation?: ConfirmationDialogPresentation;
  // Only closures and dialog-local inputs retain the confirmation secret.
  // null means success; a message keeps the dialog open for a safe retry.
  passwordSubmit?: (password: string) => Promise<string | null>;
  originalPasswordDialog?: OriginalPasswordDialogCopy;
};

export type ActiveConfirmationDialog = {
  requestId: number;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  showCancel: boolean;
  tone: ConfirmationDialogTone;
  verification: ConfirmationDialogVerification | null;
  presentation?: ConfirmationDialogPresentation;
  passwordSubmit?: (password: string) => Promise<string | null>;
  originalPasswordDialog?: OriginalPasswordDialogCopy;
};

@Injectable({ providedIn: "root" })
export class ConfirmationDialogService {
  readonly dialog = signal<ActiveConfirmationDialog | null>(null);

  private requestId = 0;
  private resolver: ((confirmed: boolean) => void) | null = null;
  private returnFocusElement: HTMLElement | null = null;

  confirm(request: ConfirmationDialogRequest): Promise<boolean> {
    this.resolve(false);
    this.returnFocusElement =
      globalThis.document?.activeElement instanceof HTMLElement
        ? globalThis.document.activeElement
        : null;

    return new Promise(resolve => {
      this.resolver = resolve;
      this.dialog.set({
        requestId: ++this.requestId,
        title: request.title,
        message: request.message,
        confirmLabel: request.confirmLabel,
        cancelLabel: request.cancelLabel ?? "Cancel",
        showCancel: request.showCancel ?? true,
        tone: request.tone ?? "danger",
        verification: request.verification ?? null,
        ...(request.presentation ? { presentation: request.presentation } : {}),
        ...(request.passwordSubmit ? { passwordSubmit: request.passwordSubmit } : {}),
        ...(request.originalPasswordDialog ? { originalPasswordDialog: { ...request.originalPasswordDialog } } : {})
      });
    });
  }

  resolve(confirmed: boolean): void {
    const resolve = this.resolver;
    const returnFocusElement = this.returnFocusElement;
    this.resolver = null;
    this.returnFocusElement = null;
    this.dialog.set(null);
    resolve?.(confirmed);
    globalThis.queueMicrotask(() => {
      if (returnFocusElement?.isConnected) {
        returnFocusElement.focus();
      }
    });
  }
}

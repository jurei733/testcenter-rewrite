import { CdkTrapFocus } from "@angular/cdk/a11y";
import { CommonModule } from "@angular/common";
import { Component, ElementRef, afterRenderEffect, inject, viewChild } from "@angular/core";

import { BugReportService } from "./bug-report.service";

@Component({
  selector: "app-bug-report-dialog",
  standalone: true,
  imports: [CommonModule, CdkTrapFocus],
  template: `
    <section
      *ngIf="reports.isOpen()"
      id="bugReportBackdrop"
      class="bug-report-backdrop"
      (keydown)="handleKeydown($event)"
    >
      <article
        id="bugReportDialog"
        class="bug-report-dialog"
        role="dialog"
        aria-modal="true"
        cdkTrapFocus
        cdkTrapFocusAutoCapture
        aria-labelledby="bugReportTitle"
        aria-describedby="bugReportPrivacy"
      >
        <span class="eyebrow">Fehlerbericht</span>
        <h2 id="bugReportTitle">Ein unerwarteter Fehler ist aufgetreten.</h2>
        <p>
          Laden Sie den bereinigten Bericht herunter oder kopieren Sie ihn für
          den Support. Ein erneuter Seitenaufruf behebt möglicherweise das Problem.
        </p>
        <pre id="bugReportText" tabindex="0">{{ reports.reportText() }}</pre>
        <p id="bugReportPrivacy" class="privacy-note">
          Nur der oben sichtbare Inhalt wird übermittelt. Bei direktem Versand
          kann er beim konfigurierten Drittanbieter gespeichert werden.
        </p>
        <p
          *ngIf="reports.status().message"
          id="bugReportStatus"
          class="report-status"
          [class.is-error]="reports.status().kind === 'error'"
          role="status"
        >{{ reports.status().message }}</p>
        <a
          *ngIf="reports.issueUrl() as issueUrl"
          id="bugReportIssueLink"
          [href]="issueUrl"
          target="_blank"
          rel="noopener noreferrer"
        >Gesendeten Bericht öffnen</a>
        <div class="actions">
          <button
            #closeButton
            cdkFocusInitial
            id="bugReportCloseButton"
            class="secondary"
            type="button"
            (click)="reports.close()"
          >Schließen</button>
          <button
            id="bugReportCopyButton"
            class="ghost"
            type="button"
            (click)="reports.copy()"
          >Kopieren</button>
          <button
            id="bugReportDownloadButton"
            class="ghost"
            type="button"
            (click)="reports.download()"
          >Herunterladen</button>
          @if (reports.config().enabled) {
            @for (preview of [reports.reportText()]; track preview) {
              <button
                id="bugReportSubmitButton"
                class="primary"
                type="button"
                [attr.aria-disabled]="reports.delivery() !== 'ready'"
                (pointerdown)="beginPointerConfirmation($event, preview)"
                (pointercancel)="cancelPointerConfirmation($event)"
                (click)="confirmSend($event, preview)"
              >Senden</button>
            }
          }
        </div>
      </article>
    </section>
  `,
  styles: `
    .bug-report-backdrop {
      position: fixed;
      z-index: 1200;
      inset: 0;
      display: grid;
      place-items: center;
      padding: 24px;
      background: rgba(20, 35, 38, 0.76);
      backdrop-filter: blur(5px);
    }

    .bug-report-dialog {
      display: grid;
      gap: 16px;
      width: min(100%, 760px);
      max-height: calc(100vh - 48px);
      overflow: auto;
      padding: clamp(24px, 5vw, 38px);
      border: 1px solid var(--line);
      border-radius: var(--radius-xl);
      background: var(--surface, #fff);
      box-shadow: 0 28px 80px rgba(8, 22, 25, 0.4);
    }

    h2,
    p {
      margin: 0;
    }

    p {
      color: var(--muted);
      line-height: 1.5;
    }

    pre {
      max-height: min(42vh, 420px);
      margin: 0;
      overflow: auto;
      padding: 16px;
      border: 1px solid var(--line);
      border-radius: var(--radius-md);
      background: var(--ink);
      color: #f7faf8;
      font-size: 12px;
      line-height: 1.5;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }

    .privacy-note {
      font-size: 13px;
    }

    .report-status {
      color: var(--secondary);
      font-weight: 700;
    }

    .report-status.is-error {
      color: var(--danger, #9c2e20);
    }

    .actions {
      justify-content: flex-end;
    }

    .actions button[aria-disabled="true"] {
      cursor: not-allowed;
      opacity: 0.65;
      transform: none;
    }
  `
})
export class BugReportDialogComponent {
  readonly reports = inject(BugReportService);

  private readonly closeButton = viewChild<ElementRef<HTMLButtonElement>>("closeButton");
  private renderedPreview?: string;
  private pointerConfirmation?: { preview: string; pointerId: number };

  constructor() {
    afterRenderEffect(() => {
      const preview = this.reports.reportText();
      const closeButton = this.closeButton()?.nativeElement;
      const replaced = this.renderedPreview !== undefined && this.renderedPreview !== preview;
      this.renderedPreview = closeButton ? preview : undefined;
      if (replaced && closeButton) {
        const document = closeButton.ownerDocument;
        if (document.activeElement === document.body) {
          closeButton.focus();
        }
      }
    });
  }

  beginPointerConfirmation(event: PointerEvent, preview: string): void {
    if (event.isPrimary && event.button === 0) {
      this.pointerConfirmation = { preview, pointerId: event.pointerId };
    }
  }

  cancelPointerConfirmation(event: PointerEvent): void {
    if (this.pointerConfirmation?.pointerId === event.pointerId) {
      this.pointerConfirmation = undefined;
    }
  }

  confirmSend(event: MouseEvent, preview: string): void {
    const confirmation = this.pointerConfirmation;
    this.pointerConfirmation = undefined;
    const pointerClick = event instanceof PointerEvent && event.pointerType !== "";
    // Touch may generate a click on the replacement button even when the
    // gesture began on a different preview.
    if (pointerClick) {
      if (confirmation?.preview !== preview || confirmation.pointerId !== event.pointerId) return;
    } else if (event.detail > 0 && confirmation?.preview !== preview) {
      return;
    }
    void this.reports.submit(preview);
  }

  handleKeydown(event: KeyboardEvent): void {
    if (event.key === "Enter" && event.repeat) {
      event.preventDefault();
    } else if (event.key === "Escape") {
      event.preventDefault();
      this.reports.close();
    }
  }
}

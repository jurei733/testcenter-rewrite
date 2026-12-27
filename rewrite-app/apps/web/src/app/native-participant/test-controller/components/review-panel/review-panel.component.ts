import {
  afterRenderEffect, Component, ElementRef, EventEmitter, inject, type OnDestroy, type OnInit, Output, ViewChild
} from '@angular/core';
import { NativeOwnedSnackBar } from '../../../native-owned-overlays';
import { skip, Subscription } from 'rxjs';
import { distinctUntilChanged } from 'rxjs/operators';
import {NativeMonitorIconComponent as MatIcon} from '../../../../native-monitor/native-monitor-icon.component';
import { MatIconButton } from '@angular/material/button';
import { MatToolbar } from '@angular/material/toolbar';
import { MatTooltip } from '@angular/material/tooltip';
import { TestControllerService } from '../../services/test-controller.service';
import { ReviewFormComponent } from './review-form.component';
import { ReviewListComponent } from './review-list.component';
import { type Review } from '../../interfaces/test-controller.interfaces';

@Component({
  selector: 'tc-review-panel',
  imports: [
    ReviewFormComponent,
    ReviewListComponent,
    MatIcon,
    MatIconButton,
    MatToolbar,
    MatTooltip
  ],
  template: `
    <mat-toolbar>
      <h2 data-cy="comment-diag-title">{{ heading }}</h2>
      <div class="toolbar-actions">
        @if (activeView !== 'form') {
          <button data-cy="comment-toolbar-back-to" matIconButton aria-label="Zurück zum Kommentar"
                  matTooltip="Zurück zum Kommentar" matTooltipClass="native-review-toolbar-tooltip" (click)="onBack()">
            <mat-icon svgIcon="edit"></mat-icon>
          </button>
        }
        <button #newCommentButton data-cy="comment-toolbar-new-comment" matIconButton aria-label="Neuer Kommentar"
                matTooltip="Neuer Kommentar" matTooltipClass="native-review-toolbar-tooltip" (click)="onNew()">
          <mat-icon svgIcon="add_circle"></mat-icon>
        </button>
        <button data-cy="comment-toolbar-show-list" matIconButton aria-label="Kommentarübersicht"
                matTooltip="Kommentarübersicht" matTooltipClass="native-review-toolbar-tooltip"
                [disabled]="activeView === 'list'" (click)="onShowList()">
          <mat-icon svgIcon="list_alt"></mat-icon>
        </button>
      </div>
    </mat-toolbar>

    <tc-review-form [hidden]="activeView !== 'form'"
                    (delete)="onDeleteReview()" (close)="close.emit()">
    </tc-review-form>

    <tc-review-list [hidden]="activeView !== 'list'"
                    (editReview)="onEditReview($event)" (close)="close.emit()">
    </tc-review-list>
  `,
  styles: `
    :host {
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      height: 100%;
      width: 700px;
      max-width: 100%;
    }
    .mat-toolbar {
      flex-shrink: 0;
      flex-wrap: wrap;
      height: auto;
      min-height: var(--mat-toolbar-standard-height, 64px);
    }
    .mat-toolbar h2 {
      min-width: 0;
      white-space: normal;
      overflow-wrap: anywhere;
    }
    .toolbar-actions {
      display: flex;
      margin-inline-start: auto;
    }
    @media (max-width: 599px) {
      .mat-toolbar {
        min-height: var(--mat-toolbar-mobile-height, 56px);
      }
    }
  `
})
export class ReviewPanelComponent implements OnInit, OnDestroy {
  @Output() close = new EventEmitter<void>();
  @ViewChild(ReviewFormComponent) formComponent!: ReviewFormComponent;
  @ViewChild(ReviewListComponent) listComponent!: ReviewListComponent;
  @ViewChild('newCommentButton', { read: ElementRef }) private newCommentButton!: ElementRef<HTMLButtonElement>;

  activeView: 'list' | 'form' = 'form';
  heading: string = `Kommentar verfassen`;
  private isUnitDataDirty: boolean = false;
  private unitChangeSubscription: Subscription | null = null;

  constructor(private tcs: TestControllerService, private element: ElementRef<HTMLElement>) {
    const notices = inject(NativeOwnedSnackBar);
    const panel = element.nativeElement;
    // Keep Save and Close above this run's notifications. A timer message
    // can wrap onto several lines and its height changes on rotation.
    afterRenderEffect(onCleanup => {
      const messages = notices.noticePanels();
      const view = panel.ownerDocument.defaultView;
      if (!messages.length || !view) return;
      const fit = () => {
        const bounds = panel.getBoundingClientRect();
        // Use the unscaled overlay pane, including its margins. During the
        // entrance animation the notification itself is still growing.
        let gap = 0;
        for (const message of messages) {
          const box = (message.closest('.cdk-overlay-pane') ?? message).getBoundingClientRect();
          // The end drawer can still be entering from the right.
          if (box.right > view.innerWidth - bounds.width && box.bottom > bounds.top) {
            gap = Math.max(gap, Math.min(bounds.height - 230, bounds.bottom - box.top));
          }
        }
        panel.style.paddingBottom = Math.max(0, Math.ceil(gap)) + 'px';
      };
      fit();
      const observer = new ResizeObserver(fit);
      observer.observe(panel, {box: 'border-box'});
      for (const message of messages) observer.observe(message);
      view.addEventListener('resize', fit);
      onCleanup(() => {
        view.removeEventListener('resize', fit);
        observer.disconnect();
        panel.style.removeProperty('padding-bottom');
      });
    });
  }

  containsFocus(): boolean {
    const panel = this.element.nativeElement;
    return panel.contains(panel.ownerDocument.activeElement);
  }

  focusInitialField(): void {
    if (this.activeView === 'list') this.focusNewCommentButton();
    else this.formComponent.focusReviewer();
  }

  ngOnInit(): void {
    this.unitChangeSubscription = this.tcs.currentUnitSequenceId$
      .pipe(
        distinctUntilChanged(),
        skip(1)
      ).subscribe(() => {
        this.isUnitDataDirty = true;
        this.close.emit();
      });
  }

  ngOnDestroy(): void {
    this.unitChangeSubscription?.unsubscribe();
  }

  onOpen(): void {
    if (this.isUnitDataDirty) {
      this.formComponent.newReview();
      this.listComponent.loadReviews();
      this.isUnitDataDirty = false;
      this.updateHeading();
    }
  }

  protected onShowList() {
    this.focusNewCommentButton();
    // Reset while the form is still visible. Back and Edit share this form.
    this.formComponent.showFirstField();
    this.listComponent.loadReviews();
    this.updateHeading('list');
  }

  protected onBack() {
    this.focusNewCommentButton();
    this.updateHeading('form');
  }

  protected onNew() {
    this.focusNewCommentButton();
    this.formComponent.newReview();
    this.updateHeading('form');
  }

  protected onDeleteReview() {
    this.onShowList();
  }

  protected onEditReview(review: Review) {
    this.focusNewCommentButton();
    this.formComponent.editReview(review);
    this.updateHeading('form');
  }

  private focusNewCommentButton(): void {
    this.newCommentButton.nativeElement.focus({ preventScroll: true });
  }

  private updateHeading(newView?: 'form' | 'list'): void {
    if (newView) { this.activeView = newView; }
    if (this.activeView === 'form') {
      this.heading = `Kommentar ${this.formComponent.isEditMode ? 'bearbeiten' : 'verfassen'}`;
    } else {
      this.heading = 'Kommentarübersicht';
    }
  }

}

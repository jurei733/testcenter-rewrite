import { CommonModule } from "@angular/common";
import { Component, EventEmitter, Input, Output } from "@angular/core";
import type { OnDestroy } from "@angular/core";

import { copyTextToClipboard } from "./copy-text-to-clipboard";

export type RecordCollectionRow = {
  label: string;
  value: string;
  href?: string;
};

export type RecordCollectionAction = {
  label: string;
  payload: Record<string, string>;
};

export type RecordCollectionDensity = "full" | "medium" | "small";

export type RecordCollectionProgressStep = {
  key: string;
  label: string;
  detail?: string;
  compactLabel: string;
  current?: boolean;
  complete?: boolean;
  marked?: boolean;
  selected?: boolean;
  actionLabel?: string;
  actionPayload?: Record<string, string>;
};

export type RecordCollectionProgressPreview = Record<string, string> | null;

export type RecordCollectionItem = {
  headline: string;
  subline: string;
  badges: string[];
  rows: RecordCollectionRow[];
  presentationState?: string;
  surfaceBackground?: string;
  speciesHighlighted?: boolean;
  progressLabel?: string;
  progressSteps?: RecordCollectionProgressStep[];
  selected?: boolean;
  actionLabel?: string;
  actionPayload?: Record<string, string>;
  actions?: RecordCollectionAction[];
};

@Component({
  selector: "app-record-collection",
  standalone: true,
  imports: [CommonModule],
  styles: [`
    @media (max-width: 720px) {
      :host(.participant-unit-matrix) .record-card-actions {
        flex-wrap: wrap;
        gap: 8px;
      }
    }
  `],
  template: `
    <article class="card">
      <h3>{{ title }}</h3>
      <p>{{ subtitle }}</p>

      <div class="record-collection-summary" role="status" aria-live="polite" *ngIf="items.length > 0">
        {{ items.length }} visible record{{ items.length === 1 ? "" : "s" }}
      </div>

      <div class="record-collection-empty" *ngIf="items.length === 0">
        {{ emptyState }}
      </div>

      <div
        class="record-collection-grid"
        [attr.data-density]="density"
        *ngIf="items.length > 0"
      >
        <article
          class="record-card"
          [class.is-selected]="item.selected"
          [class.is-species-highlighted]="item.speciesHighlighted"
          [style.background]="item.surfaceBackground ?? null"
          [attr.data-presentation-state]="item.presentationState ?? null"
          [attr.aria-current]="item.selected ? 'true' : null"
          [attr.aria-label]="item.headline + ': ' + item.subline"
          *ngFor="let item of items; trackBy: trackItem"
        >
          <div class="record-card-header">
            <div>
              <h4>{{ item.headline }}</h4>
              <p>{{ item.subline }}</p>
            </div>
            <div class="record-card-badges" *ngIf="item.badges.length > 0">
              <span *ngFor="let badge of item.badges">{{ badge }}</span>
            </div>
          </div>

          <div class="record-card-selection" *ngIf="item.selected">
            Active selection
          </div>

          <ol
            class="record-card-progress"
            *ngIf="item.progressSteps?.length"
            [attr.aria-label]="item.progressLabel ?? 'Progress'"
          >
            <li
              class="record-card-progress-step"
              *ngFor="let step of item.progressSteps; trackBy: trackProgressStep"
              [class.is-current]="step.current"
              [class.is-complete]="step.complete"
              [class.is-target-marked]="step.marked"
              [class.is-target-selected]="step.selected"
              [class.has-action]="step.actionPayload"
              [attr.data-progress-key]="step.key"
              [attr.aria-current]="step.current ? 'step' : null"
              [attr.aria-label]="step.actionPayload ? null : (step.current ? 'Current Unit: ' : 'Unit: ') + step.label + (step.detail ? ', ' + step.detail : '')"
              [attr.title]="step.detail ? step.detail + ': ' + step.label : step.label"
            >
              <button
                *ngIf="step.actionPayload; else staticProgressStep"
                class="record-card-progress-action"
                type="button"
                [attr.aria-label]="step.actionLabel ?? step.label"
                [attr.aria-pressed]="step.selected ? 'true' : 'false'"
                [attr.data-target-marked]="step.marked ? 'true' : null"
                (mouseenter)="emitProgressPreview(step)"
                (mouseleave)="clearProgressPreview($event)"
                (focus)="emitProgressPreview(step)"
                (blur)="clearProgressPreview($event)"
                (click)="emitProgressAction(item, step)"
              >
                <span class="record-card-progress-detail" *ngIf="step.detail">{{ step.detail }}</span>
                <span class="record-card-progress-marker" aria-hidden="true">{{ step.current ? '●' : step.complete ? '✓' : '○' }}</span>
                <span class="record-card-progress-label">{{ step.label }}</span>
                <span class="record-card-progress-compact" aria-hidden="true">{{ step.compactLabel }}</span>
              </button>
              <ng-template #staticProgressStep>
                <span class="record-card-progress-detail" *ngIf="step.detail">{{ step.detail }}</span>
                <span class="record-card-progress-marker" aria-hidden="true">{{ step.current ? '●' : step.complete ? '✓' : '○' }}</span>
                <span class="record-card-progress-label">{{ step.label }}</span>
                <span class="record-card-progress-compact" aria-hidden="true">{{ step.compactLabel }}</span>
              </ng-template>
            </li>
          </ol>

          <dl class="record-card-rows">
            <div *ngFor="let row of item.rows">
              <dt>{{ row.label }}</dt>
              <dd>
                <a
                  *ngIf="row.href; else plainRowValue"
                  [href]="row.href"
                  [attr.aria-label]="row.label + ': ' + row.value"
                  [attr.title]="row.value"
                  target="_blank"
                  rel="noreferrer"
                >
                  {{ row.value }}
                </a>
                <button
                  *ngIf="row.href"
                  type="button"
                  class="record-card-copy-link"
                  [class.is-copied]="isCopiedRow(row)"
                  [attr.aria-label]="(isCopiedRow(row) ? 'Copied ' : 'Copy ') + row.label + ': ' + row.value"
                  [attr.title]="'Copy ' + row.value"
                  (click)="copyRowValue(row)"
                >
                  {{ isCopiedRow(row) ? "Copied" : "Copy Link" }}
                </button>
                <span
                  *ngIf="isCopiedRow(row)"
                  class="record-card-copy-status"
                  role="status"
                  aria-live="polite"
                >
                  Link copied
                </span>
                <ng-template #plainRowValue>
                  <span
                    class="record-card-row-value"
                    [attr.aria-label]="row.label + ': ' + row.value"
                    [attr.title]="row.value"
                  >
                    {{ row.value }}
                  </span>
                </ng-template>
              </dd>
            </div>
          </dl>

          <div class="record-card-actions" *ngIf="item.actionLabel || item.actions?.length">
            <button
              *ngIf="item.actionLabel"
              type="button"
              class="ghost"
              [attr.aria-description]="item.headline"
              [attr.title]="item.headline"
              (click)="emitAction(item)"
            >
              {{ item.actionLabel }}
            </button>
            <button
              type="button"
              class="ghost"
              [attr.aria-description]="item.headline"
              [attr.title]="item.headline"
              (click)="emitAction(item, action)"
              *ngFor="let action of item.actions"
            >
              {{ action.label }}
            </button>
          </div>
        </article>
      </div>
    </article>
  `
})
export class RecordCollectionComponent implements OnDestroy {
  @Input({ required: true }) title = "";
  @Input({ required: true }) subtitle = "";
  @Input({ required: true }) items: RecordCollectionItem[] = [];
  @Input() emptyState = "No items yet.";
  @Input() density: RecordCollectionDensity = "full";
  @Output() readonly itemAction = new EventEmitter<RecordCollectionItem>();
  @Output() readonly progressActionPreview =
    new EventEmitter<RecordCollectionProgressPreview>();
  private copiedRowKey = "";
  private hasProgressPreview = false;
  private copyResetHandle?: ReturnType<typeof globalThis.setTimeout>;

  ngOnDestroy(): void {
    if (this.hasProgressPreview) {
      this.progressActionPreview.emit(null);
    }
    if (this.copyResetHandle) {
      globalThis.clearTimeout(this.copyResetHandle);
    }
  }

  emitAction(item: RecordCollectionItem, action?: RecordCollectionAction): void {
    if (!action) {
      this.itemAction.emit(item);
      return;
    }

    this.itemAction.emit({
      ...item,
      actionLabel: action.label,
      actionPayload: action.payload
    });
  }

  emitProgressAction(
    item: RecordCollectionItem,
    step: RecordCollectionProgressStep
  ): void {
    if (!step.actionPayload) {
      return;
    }
    this.itemAction.emit({
      ...item,
      actionLabel: step.actionLabel ?? step.label,
      actionPayload: step.actionPayload
    });
  }

  emitProgressPreview(step: RecordCollectionProgressStep): void {
    if (step.actionPayload) {
      this.hasProgressPreview = true;
      this.progressActionPreview.emit(step.actionPayload);
    }
  }

  clearProgressPreview(event: Event): void {
    const target = event.currentTarget;
    if (!(target instanceof HTMLElement)) {
      this.hasProgressPreview = false;
      this.progressActionPreview.emit(null);
      return;
    }
    if (
      (event.type === "mouseleave" && target === globalThis.document?.activeElement) ||
      (event.type === "blur" && target.matches(":hover"))
    ) {
      return;
    }
    this.hasProgressPreview = false;
    this.progressActionPreview.emit(null);
  }

  trackItem(index: number, item: RecordCollectionItem): string {
    return [
      index,
      item.headline,
      item.subline,
      JSON.stringify(item.actionPayload ?? {})
    ].join("\u0000");
  }

  trackProgressStep(
    index: number,
    step: RecordCollectionProgressStep
  ): string {
    return `${index}\u0000${step.key}`;
  }

  async copyRowValue(row: RecordCollectionRow): Promise<void> {
    const rowKey = this.createRowKey(row);
    this.markRowCopied(row);
    if (!(await copyTextToClipboard(row.value)) && this.copiedRowKey === rowKey) {
      this.clearCopiedRow();
    }
  }

  isCopiedRow(row: RecordCollectionRow): boolean {
    return this.copiedRowKey === this.createRowKey(row);
  }

  private markRowCopied(row: RecordCollectionRow): void {
    this.copiedRowKey = this.createRowKey(row);
    if (this.copyResetHandle) {
      globalThis.clearTimeout(this.copyResetHandle);
    }
    this.copyResetHandle = globalThis.setTimeout(() => {
      this.clearCopiedRow();
    }, 2500);
  }

  private clearCopiedRow(): void {
    this.copiedRowKey = "";
    if (this.copyResetHandle) {
      globalThis.clearTimeout(this.copyResetHandle);
      this.copyResetHandle = undefined;
    }
  }

  private createRowKey(row: RecordCollectionRow): string {
    return `${row.label}\u0000${row.value}`;
  }

}

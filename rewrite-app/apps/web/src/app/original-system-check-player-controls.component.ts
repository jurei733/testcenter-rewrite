import { afterRenderEffect, Component, ElementRef, Input, input, viewChild, viewChildren } from "@angular/core";
import { NgIf } from "@angular/common";
import { MatButton } from "@angular/material/button";
import { MatButtonToggle, MatButtonToggleGroup } from "@angular/material/button-toggle";
import { MatTooltip } from "@angular/material/tooltip";
import { MatCard, MatCardContent, MatCardHeader, MatCardTitle } from "@angular/material/card";
import type { VeronaPlayerHostComponent } from "./verona-player-host.component";
import { NativeMonitorIconComponent } from "./native-monitor/native-monitor-icon.component";

// Adapted from IQB Testcenter 19 sys-check/page-nav-bar and unit-check (MIT).
// See assets/ORIGINAL-UI-LICENSE.txt. All page state and navigation remain in
// the existing Verona host, including its source/session validation.
@Component({
  selector: "app-original-system-check-player-controls", standalone: true,
  imports: [NgIf, MatButton, MatButtonToggle, MatButtonToggleGroup, MatTooltip,
    MatCard, MatCardContent, MatCardHeader, MatCardTitle, NativeMonitorIconComponent],
  template: `
    <nav class="pageNav" id="originalSystemCheckPageNavigation" aria-label="Seitennavigation" *ngIf="!view.errorMessage">
      <span>{{ view.pageNavigationPrompt }}&ngsp;</span>
      <button mat-stroked-button data-cy="page-navigation-backward" aria-label="Vorherige Seite"
        [disabled]="!view.hasPreviousPage" (click)="view.goToRelativePage(-1)">
        <i class="material-icons" aria-hidden="true">&lt;</i>
      </button>
      <mat-button-toggle-group #numbers [value]="pageIndex()" [hideSingleSelectionIndicator]="true"
        [class.paged]="view.pages.length > 3" [style.width.px]="view.pages.length > 3 ? view.pages.length * cellWidth : null"
        aria-label="Seite auswählen">
        @for (page of view.pages; track page.id; let index = $index) {
          <mat-button-toggle [matTooltip]="page.label"
            [attr.data-cy]="'page-navigation-' + index" [value]="index" (change)="view.goToPage(index)">{{ index + 1 }}</mat-button-toggle>
        }
      </mat-button-toggle-group>
      <button mat-stroked-button data-cy="page-navigation-forward" aria-label="Nächste Seite"
        [disabled]="!view.hasNextPage" (click)="view.goToRelativePage(1)">
        <i class="material-icons" aria-hidden="true">&gt;</i>
      </button>
    </nav>
    <mat-card appearance="outlined" *ngIf="view.errorMessage" id="originalSystemCheckUnitError" role="alert">
      <mat-card-header><mat-card-title>Fehler!</mat-card-title></mat-card-header>
      <mat-card-content>
        <div class="unit-error">
          <div class="unit-error-message">
            <mat-icon svgIcon="error" />
            <span>Beim Abspielen der Unit ist folgender Laufzeitfehler aufgetreten: {{ view.systemCheckErrorMessage }}</span>
          </div>
        </div>
      </mat-card-content>
    </mat-card>
  `,
  styles: [`
    :host { display:block; }
    .pageNav { position:absolute; right:0; bottom:0; height:45px; padding:0 30px; font-size:1.2em; background:transparent; max-width:100%; }
    .pageNav > span {
      flex:0 0 auto;
      color:var(--mat-sys-on-surface);
      padding-right:8px;
      max-width:35%;
      overflow-wrap:anywhere;
    }
    button { height:34px !important; margin-bottom:2px; }
    .pageNav > button:disabled { opacity:1; }
    @media (min-width: 721px) {
      .pageNav { display:flex; align-items:flex-start; width:max-content; box-sizing:border-box; }
      .pageNav > span { line-height:34px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
      .pageNav > button { flex-shrink:0; }
    }
    mat-button-toggle-group {
      box-sizing:content-box;
      min-width:0;
      height:34px;
      align-items:center;
      max-width:calc(100% - 2px);
      overflow:auto hidden;
      scroll-snap-type:x mandatory;
      scrollbar-width:none;
    }
    mat-button-toggle {
      flex:0 0 var(--page-cell,auto);
      box-sizing:border-box;
      scroll-snap-align:start;
      font-variant-numeric:tabular-nums;
    }
    :host ::ng-deep mat-button-toggle-group.paged .mat-button-toggle-label-content { padding-inline:6px; }
    mat-button-toggle.mat-button-toggle-checked { background-color:transparent; }
    /* Material's inner toggle button has no own radius or hover transform;
       do not let the Rewrite's generic capsule button clip its label. */
    :host ::ng-deep .mat-button-toggle-button { border-radius:0; transform:none; }
    @media (max-width: 720px) {
      .pageNav {
        position:static;
        display:flex;
        align-items:center;
        justify-content:center;
        gap:4px 8px;
        height:auto;
        padding:6px 8px calc(6px + env(safe-area-inset-bottom, 0px));
        background:var(--mat-sys-surface);
      }
      .pageNav > span {
        padding-right:0;
        text-align:center;
        font-size:0.9375rem;
        line-height:1.25;
      }
      .pageNav > button { flex:0 0 44px; min-width:44px; padding:0; height:44px !important; margin:0; }
      mat-button-toggle-group { height:44px; max-width:calc(100% - 106px); }
      mat-button-toggle { min-width:44px; }
    }
    @media (max-width: 480px) {
      .pageNav { flex-wrap:wrap; }
      .pageNav > span { flex-basis:100%; max-width:100%; }
    }
    mat-card { width:700px; max-width:100%; margin:auto; }
    .unit-error { padding-bottom:2px; }
    .unit-error-message { display:inline-flex; align-items:center; vertical-align:middle; }
    .unit-error-message mat-icon { color:#821324; margin-right:.2em; overflow:visible; }
    .unit-error-message span { overflow-wrap:anywhere; }
  `],
  styleUrl: "./original-login-theme.scss"
})
export class OriginalSystemCheckPlayerControlsComponent {
  // Source emits navigation on every numbered-page click. An individual
  // Material toggle also emits for an already-selected value and keyboard
  // activation; the group's change event drops these selected-page retries.
  @Input({ required: true }) view!: VeronaPlayerHostComponent;
  readonly cellWidth = 44;
  readonly pageIndex = input.required<number>();
  private readonly numbers = viewChild("numbers", {read: ElementRef<HTMLElement>});
  private readonly buttons = viewChildren(MatButtonToggle);

  constructor() {
    // Keep the Player's acknowledged page in view after navigation, a
    // replacement page list or a resize. Never scroll the entire document.
    afterRenderEffect(onCleanup => {
      const strip = this.numbers()?.nativeElement;
      if (!strip) return;
      const count = this.buttons().length;
      if (count <= 3) {
        strip.style.removeProperty("--page-cell");
        return;
      }
      const index = this.pageIndex();
      const observer = new ResizeObserver(([entry]) => {
        const width = entry.contentRect.width;
        if (!width) return;
        // Never clip the first digit of a two-digit page number.
        const slots = Math.min(count, Math.max(1, Math.floor(width / this.cellWidth)));
        const cell = width / slots;
        strip.style.setProperty("--page-cell", cell + "px");
        const start = Math.min(count - slots, Math.max(0, index - Math.floor(slots / 2)));
        strip.scrollLeft = start * cell;
      });
      observer.observe(strip);
      onCleanup(() => observer.disconnect());
    });
  }
}

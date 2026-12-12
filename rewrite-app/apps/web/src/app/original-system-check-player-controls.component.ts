import { Component, Input } from "@angular/core";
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
      <span style="color:white; padding-right:8px;">{{ view.pageNavigationPrompt }}&ngsp;</span>
      <button mat-stroked-button data-cy="page-navigation-backward" aria-label="Vorherige Seite"
        [disabled]="!view.hasPreviousPage" (click)="view.goToRelativePage(-1)">
        <i class="material-icons" aria-hidden="true">&lt;</i>
      </button>
      <mat-button-toggle-group [value]="view.currentPageIndex" [hideSingleSelectionIndicator]="true" aria-label="Seite auswählen">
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
    .pageNav > span { overflow-wrap:anywhere; }
    button { height:34px !important; margin-bottom:2px; }
    .pageNav > button:disabled { opacity:1; }
    mat-button-toggle-group {
      box-sizing:content-box;
      height:34px;
      align-items:center;
      max-width:calc(100% - 2px);
      overflow:auto hidden;
    }
    mat-button-toggle.mat-button-toggle-checked { background-color:transparent; }
    /* Material's inner toggle button has no own radius or hover transform;
       do not let the Rewrite's generic capsule button clip its label. */
    :host ::ng-deep .mat-button-toggle-button { border-radius:0; transform:none; }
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
}

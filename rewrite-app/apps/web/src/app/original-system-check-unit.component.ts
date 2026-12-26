import { Component, ElementRef, Input, ViewChild, signal } from "@angular/core";
import type { AfterViewInit, OnDestroy } from "@angular/core";
import { NgIf } from "@angular/common";
import type { SystemCheckViewComponent } from "./system-check-view.component";
import { VeronaPlayerHostComponent } from "./verona-player-host.component";
import { OriginalSystemCheckPlayerControlsComponent } from "./original-system-check-player-controls.component";

// Adapted from IQB Testcenter 19 sys-check/unit-check (MIT).
// See assets/ORIGINAL-UI-LICENSE.txt. The original task surface uses the same
// guarded Verona iframe and saved response as the Rewrite layout, not a second
// Player implementation or another persisted report state.
@Component({
  selector: "app-original-system-check-unit", standalone: true,
  imports: [NgIf, VeronaPlayerHostComponent, OriginalSystemCheckPlayerControlsComponent],
  template: `
    <ng-container *ngIf="view.systemCheck?.unit as unit">
      <div #title class="unit-title" id="originalSystemCheckUnitTitle" *ngIf="!unitError || view.mediaResponsePending || view.mediaResponseError">
        @if (!unitError) {
          <h2>{{ view.customText('syscheck_unitPrompt', 'Bitte prüfen Sie die folgenden Aufgaben-Elemente') }}</h2>
          <div class="mat-divider mat-divider-horizontal" role="separator" aria-orientation="horizontal"></div>
        }
        @if (view.mediaResponsePending) {
          <p role="status">Messwerte werden übernommen …</p>
        } @else if (view.mediaResponseError) {
          <p role="alert">{{ view.mediaResponseError }}</p>
        }
      </div>
      @if (unit.playerHtml && unit.unitDefinition) {
        <div class="unit-frame" [class.is-error]="!!unitError" [style.--frame-top.px]="frameOffset()" id="originalSystemCheckUnit">
          <app-verona-player-host #player
            [originalSystemCheckUi]="true" [systemCheckResponseSnapshot]="!!view.native"
            [systemCheckMediaPlayerUrl]="view.native?.mediaDocument ? view.systemCheck?.mediaPlayerUrl ?? '' : ''"
            [playerHtml]="unit.playerHtml" [playerKey]="unit.playerKey || 'system-check-player'"
            testRunId="system-check" [unitKey]="unit.unitKey" [unitTitle]="unit.displayLabel"
            [unitDefinition]="unit.unitDefinition" [unitDefinitionType]="unit.unitDefinitionType || ''"
            [savedResponse]="view.unitResponse" [canComplete]="true" logPolicy="disabled"
            [pageNavigationPrompt]="view.customText('login_pagesNaviPrompt', '')" (responseChange)="view.onUnitResponse($event)"
            (viewStateChange)="unitError = player.errorMessage" />
        </div>
        <app-original-system-check-player-controls [view]="player" [pageIndex]="player.currentPageIndex" />
      } @else {
        <div class="unit-frame" [style.--frame-top.px]="frameOffset()" id="originalSystemCheckUnit">
          <p role="alert">Test-Aufgabe konnte nicht angezeigt werden: Unit oder Player ist nicht verfügbar.</p>
        </div>
      }
    </ng-container>
  `,
  styles: [`
    :host { display:block; min-width:0; }
    .unit-title h2 { font-weight:normal; text-align:center; background:white; margin:0; padding:5px; }
    .unit-title p { text-align:center; margin:0; padding:5px; }
    .mat-divider { display:block; margin:0; border-top-style:solid; border-top-color:var(--mat-divider-color, var(--mat-sys-outline-variant)); border-top-width:var(--mat-divider-width, 1px); }
    .unit-frame { position:fixed; left:0; right:0; top:var(--frame-top,191px); bottom:45px; padding:0; background:white; }
    /* The original Player uses a content-box iframe with two 2px borders
       on each axis. Allow for them even before the first window resize. */
    .unit-frame:not(.is-error) { margin:0 4px 4px 0; }
    .unit-frame.is-error { position:static; }
    app-verona-player-host { display:block; height:100%; }
    @media (max-width: 720px) {
      /* Keep the title, Player and page selector in document order. On a
         very short screen the main outlet can then scroll all three. */
      :host { display:flex; flex-direction:column; flex:1 0 auto; }
      .unit-title h2 { font-size:1rem; line-height:1.35; }
      .unit-frame:not(.is-error) {
        position:relative;
        inset:auto;
        flex:1 0 128px;
      }
      .unit-frame:not(.is-error) app-verona-player-host { position:absolute; inset:0; }
    }
  `],
  styleUrl: "./original-login-theme.scss"
})
export class OriginalSystemCheckUnitComponent implements AfterViewInit, OnDestroy {
  @Input({ required: true }) view!: SystemCheckViewComponent;
  @ViewChild("title") private title?: ElementRef<HTMLElement>;
  @ViewChild(VeronaPlayerHostComponent) player?: VeronaPlayerHostComponent;
  unitError = "";
  readonly frameOffset = signal(191);
  private resizeObserver: ResizeObserver | null = null;
  private layoutFrame = 0;
  ngAfterViewInit(): void {
    const title = this.title?.nativeElement;
    if (!title) return;
    this.resizeObserver = new ResizeObserver(() => {
      cancelAnimationFrame(this.layoutFrame);
      this.layoutFrame = requestAnimationFrame(() => this.frameOffset.set(Math.max(191, Math.ceil(title.getBoundingClientRect().bottom))));
    });
    this.resizeObserver.observe(title);
  }
  ngOnDestroy(): void { this.resizeObserver?.disconnect(); cancelAnimationFrame(this.layoutFrame); }
}

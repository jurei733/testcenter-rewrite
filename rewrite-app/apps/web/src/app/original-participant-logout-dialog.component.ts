import { Component, computed, inject } from "@angular/core";
import { MatButton } from "@angular/material/button";
import { MAT_DIALOG_DATA, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle } from "@angular/material/dialog";
import { ApplicationSettingsService } from "./application-settings.service";
import { resolveNativeEntryTexts } from "./native-entry-texts";

// Adapted from IQB Testcenter 19's confirm dialog and header logout template (MIT).
@Component({
  selector: "app-original-participant-logout-dialog",
  standalone: true,
  imports: [MatButton, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle],
  template: `
    <h2 mat-dialog-title id="originalParticipantLogoutTitle" data-cy="dialog-title">{{ texts().title }}</h2>
    <mat-dialog-content data-cy="dialog-content">
      <div class="logout-dialog">
        @if (texts().message !== null) {
          <p id="originalParticipantLogoutMessage" class="authored">{{ texts().message }}</p>
        } @else {
          <p id="originalParticipantLogoutMessage">Du bist dabei, dich abzumelden.<br>
            Willst du lieber weitermachen?<br>
            Dann drücke einfach auf <b>Hier bleiben!</b>
          </p>
        }
        <img [src]="settings.assetUrl('confirmDialog')" alt="" />
      </div>
    </mat-dialog-content>
    <mat-dialog-actions align="start">
      @if (data.safeMode) {
        <button matButton="filled" [mat-dialog-close]="false" id="originalParticipantLogoutCancelButton" data-cy="dialog-cancel">{{ texts().cancel }}</button>
        <button matButton="outlined" [mat-dialog-close]="true" id="originalParticipantLogoutConfirmButton" data-cy="dialog-confirm">{{ texts().confirm }}</button>
      } @else {
        <button matButton="outlined" [mat-dialog-close]="true" id="originalParticipantLogoutConfirmButton" data-cy="dialog-confirm">{{ texts().confirm }}</button>
        <button matButton="outlined" [mat-dialog-close]="false" id="originalParticipantLogoutCancelButton" data-cy="dialog-cancel">{{ texts().cancel }}</button>
      }
    </mat-dialog-actions>
  `,
  styles: [`
    .logout-dialog { display: flex; justify-content: space-between; align-items: center; }
    h2, .logout-dialog p, mat-dialog-actions button { overflow-wrap: anywhere; }
    .authored { white-space: pre-line; }
    .logout-dialog img { width: 141px; height: 141px; object-fit: contain; }
    @media (max-width: 380px) {
      .logout-dialog img { max-width: 42%; height: auto; }
    }
  `]
})
export class OriginalParticipantLogoutDialogComponent {
  readonly data = inject<{ safeMode: boolean; customTexts?: Record<string, string> }>(MAT_DIALOG_DATA);
  readonly settings = inject(ApplicationSettingsService);
  readonly texts = computed(() => resolveNativeEntryTexts(this.settings.settings().customTexts, this.data.customTexts));
}

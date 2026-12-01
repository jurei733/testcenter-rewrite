import { ChangeDetectorRef, Component, Injectable, inject, input, signal, type OnDestroy } from "@angular/core";
import { MatButton, MatIconButton } from "@angular/material/button";
import { MatDialog, MatDialogRef } from "@angular/material/dialog";
import { MatDivider } from "@angular/material/divider";
import { MatMenu, MatMenuTrigger } from "@angular/material/menu";
import { MatToolbar } from "@angular/material/toolbar";
import { MatTooltip } from "@angular/material/tooltip";
import { RouterLink } from "@angular/router";

import { AppShellFacade } from "./app-shell.facade";
import { ApplicationSettingsService } from "./application-settings.service";
import { OriginalParticipantLogoutDialogComponent } from "./original-participant-logout-dialog.component";
import { OriginalWorkspaceFileIconComponent } from "./original-workspace-file-icon.component";
import { RewriteAppUiStateService } from "./rewrite-app-ui-state.service";

@Injectable()
export class OriginalWorkspaceOperatorHeaderState {
  readonly title = signal("Verwaltung");
}

@Component({
  selector: "app-original-workspace-operator-header",
  imports: [
    RouterLink, MatToolbar, MatButton, MatIconButton, MatDivider, MatMenu, MatMenuTrigger,
    MatTooltip, OriginalWorkspaceFileIconComponent
  ],
  templateUrl: "./original-workspace-operator-header.component.html",
  styleUrls: ["./original-login-theme.scss", "./original-workspace-operator-header.component.css"]
})
export class OriginalWorkspaceOperatorHeaderComponent implements OnDestroy {
  readonly headerId = input.required<string>();
  readonly title = input.required<string>();
  readonly app = inject(AppShellFacade);
  readonly settings = inject(ApplicationSettingsService);
  private readonly state = inject(RewriteAppUiStateService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly dialogs = inject(MatDialog);
  private logout?: MatDialogRef<OriginalParticipantLogoutDialogComponent, boolean>;

  updateAccountMenuTrigger(): void {
    // Material attaches the panel before the scheduled render of the trigger.
    // Apply its ARIA bindings in the same turn as the menu state change.
    this.changeDetector.detectChanges();
  }

  confirmLogout(trigger: MatMenuTrigger): void {
    if (this.logout) return;
    const token = this.state.ops.adminSessionToken;
    trigger.closeMenu();
    this.logout = this.dialogs.open(OriginalParticipantLogoutDialogComponent, {
      panelClass: "original-participant-logout-dialog",
      data: { safeMode: false },
      autoFocus: "dialog",
      restoreFocus: true,
      ariaLabelledBy: "originalParticipantLogoutTitle",
      ariaDescribedBy: "originalParticipantLogoutMessage"
    });
    this.logout.afterClosed().subscribe(accepted => {
      this.logout = undefined;
      if (!accepted || this.state.ops.adminSessionToken !== token) return;
      void this.app.signOutOriginalOperator();
    });
  }

  ngOnDestroy(): void {
    this.logout?.close(false);
  }
}

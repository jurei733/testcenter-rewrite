import { ChangeDetectorRef, Component, ElementRef, Injectable, afterNextRender, inject, input, signal, viewChild, type OnDestroy } from "@angular/core";
import { MatButton, MatIconButton } from "@angular/material/button";
import { MatDialog, MatDialogRef } from "@angular/material/dialog";
import { MatDivider } from "@angular/material/divider";
import { MatMenu, MatMenuTrigger } from "@angular/material/menu";
import { AccountDialogDirective } from "./account-dialog.directive";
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
    RouterLink, MatToolbar, MatButton, MatIconButton, MatDivider, MatMenu, MatMenuTrigger, AccountDialogDirective,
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
  private readonly toolbar = viewChild.required("toolbar", { read: ElementRef<HTMLElement> });
  private readonly accountButton = viewChild.required("accountButton", { read: ElementRef<HTMLButtonElement> });
  private readonly logoLink = viewChild.required("logoLink", { read: ElementRef<HTMLAnchorElement> });
  private titleSpaceObserver?: ResizeObserver;
  private titleSpaceFrame: number | null = null;
  private logout?: MatDialogRef<OriginalParticipantLogoutDialogComponent, boolean>;

  constructor() {
    afterNextRender(() => {
      // Starter and workspace routes share this toolbar instance.
      const toolbar = this.toolbar().nativeElement;
      const account = this.accountButton().nativeElement;
      const logo = this.logoLink().nativeElement;
      const updateTitleSpace = () => {
        const { left, width } = toolbar.getBoundingClientRect();
        const center = left + width / 2;
        const available = Math.min(center - account.getBoundingClientRect().right, logo.getBoundingClientRect().left - center);
        const titleSpace = `${2 * available}px`;
        if (toolbar.style.getPropertyValue("--workspace-toolbar-title-space") !== titleSpace) {
          toolbar.style.setProperty("--workspace-toolbar-title-space", titleSpace);
        }
      };
      updateTitleSpace();
      this.titleSpaceObserver = new ResizeObserver(() => {
        // Updating the title can resize the observed toolbar.
        if (this.titleSpaceFrame !== null) return;
        this.titleSpaceFrame = requestAnimationFrame(() => {
          this.titleSpaceFrame = null;
          updateTitleSpace();
        });
      });
      this.titleSpaceObserver.observe(toolbar);
      this.titleSpaceObserver.observe(account);
      this.titleSpaceObserver.observe(logo);
    });
  }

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
    this.titleSpaceObserver?.disconnect();
    if (this.titleSpaceFrame !== null) cancelAnimationFrame(this.titleSpaceFrame);
    this.logout?.close(false);
  }
}

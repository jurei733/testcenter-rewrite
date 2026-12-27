import { Component, DestroyRef, inject, signal } from "@angular/core";
import type { OnInit } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";

import type { AdministrationSection } from "./administration-nav.component";
import { OpsViewFacade } from "./ops-view.facade";
import { OriginalAdminLoginComponent } from "./original-admin-login.component";
import { isExplicitOriginalAdminLogin } from "./native-participant/original-participant-bookmark";
import { OriginalSystemAdministrationComponent } from "./original-system-administration.component";

@Component({
  selector: "app-ops-view",
  standalone: true,
  imports: [OriginalAdminLoginComponent, OriginalSystemAdministrationComponent],
  template: `
    @if (signingIn() || !view.canUseAdminSession || explicitOriginalLogin) {
      @defer (when true) {
        <app-original-admin-login [authenticate]="authenticateOriginal" />
      } @error {
        <p role="alert">Die Anmeldung konnte nicht geladen werden.</p>
      }
    } @else if (view.canManageApplicationSettings) {
      @defer (when true) {
        <app-original-system-administration [sessionToken]="view.ops.adminSessionToken"
          [section]="activeAdminSection"
          [highlightSection]="highlightAdminSection"
          (sectionSelected)="selectAdminSection($event)" />
      } @error {
        <p role="alert">Die Systemverwaltung konnte nicht geladen werden.</p>
      }
    }
  `
})
export class OpsViewComponent implements OnInit {
  readonly view = inject(OpsViewFacade);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly signingIn = signal(false);
  activeAdminSection: AdministrationSection = "users";
  get highlightAdminSection(): boolean {
    return this.route.snapshot.queryParamMap.get("adminSection") !== "default";
  }
  get explicitOriginalLogin(): boolean {
    return isExplicitOriginalAdminLogin(this.router.url);
  }
  // The session becomes usable before asset loading and navigation finish.
  // Keep the busy form mounted so clicks cannot reach a temporary admin header.
  readonly authenticateOriginal = async (): Promise<void> => {
    this.signingIn.set(true);
    try {
      await this.view.signInFromOriginalInterface();
      if (
        (!this.view.requiresOriginalWorkspacePasswordChange && await this.continueToRequestedView()) ||
        !this.view.canUseAdminSession
      ) {
        return;
      }
      if (this.view.isMonitorOnlySession) {
        await this.router.navigateByUrl("/native-start/starter", { replaceUrl: true });
        return;
      }
      await this.router.navigate(["/operator-start"], {
        queryParams: { ui: "original" },
        replaceUrl: true
      });
    } finally {
      this.signingIn.set(false);
    }
  };

  ngOnInit(): void {
    this.view.init();
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(params => {
        this.activeAdminSection =
          params.get("adminSection") === "settings" ? "settings" : params.get("adminSection") === "workspaces" ? "workspaces" : "users";
      });
  }

  private async continueToRequestedView(): Promise<boolean> {
    if (!this.view.canUseAdminSession) {
      return false;
    }
    const returnUrl = this.route.snapshot.queryParamMap.get("returnUrl")?.trim();
    if (!returnUrl || !returnUrl.startsWith("/") || returnUrl.startsWith("//")) {
      return false;
    }
    await this.router.navigateByUrl(returnUrl, { replaceUrl: true });
    return true;
  }

  selectAdminSection(section: AdministrationSection): void {
    this.activeAdminSection = section;
    if (section === "settings") {
      this.view.refreshApplicationAssets();
    }
  }
}

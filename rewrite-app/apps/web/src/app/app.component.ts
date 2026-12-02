import { ChangeDetectorRef, Component, effect, inject, signal, type OnDestroy, type OnInit } from "@angular/core";
import { NavigationEnd, Router, RouterOutlet } from "@angular/router";
import { MatDialog, type MatDialogRef } from "@angular/material/dialog";
import { firstValueFrom } from "rxjs";

import { OriginalRequiredPasswordFlowComponent } from "./original-required-password-flow.component";
import { ApplicationSettingsService } from "./application-settings.service";
import { AppShellFacade } from "./app-shell.facade";
import { BugReportDialogComponent } from "./bug-report-dialog.component";
import { BugReportService } from "./bug-report.service";
import { ConfirmationDialogComponent } from "./confirmation-dialog.component";
import { ConfirmationDialogService } from "./confirmation-dialog.service";
import { InterfaceModeService } from "./interface-mode.service";
import { OriginalFooterComponent } from "./original-footer.component";
import { OriginalWorkspaceOperatorHeaderComponent, OriginalWorkspaceOperatorHeaderState } from "./original-workspace-operator-header.component";
import { OriginalApplicationLogoComponent } from "./original-application-logo.component";
import { RewriteAppUiStateService } from "./rewrite-app-ui-state.service";
import { NativeErrorPresenterService } from "./native-error-presenter.service";
import { openNativeSystemCheckInstallationError } from "./native-system-check/native-system-check-installation-error";
import { isExplicitOriginalAdminLogin, originalResultsHashDestination, rememberOriginalOperatorTab } from "./native-participant/original-participant-bookmark";

@Component({
  selector: "app-canonical-shell",
  standalone: true,
  imports: [RouterOutlet, OriginalRequiredPasswordFlowComponent, BugReportDialogComponent, ConfirmationDialogComponent,
    OriginalFooterComponent, OriginalApplicationLogoComponent, OriginalWorkspaceOperatorHeaderComponent],
  providers: [OriginalWorkspaceOperatorHeaderState],
  templateUrl: "./app.component.html",
  styleUrl: "./app.component.css"
})
export class AppComponent implements OnInit, OnDestroy {
  constructor() {
    inject(InterfaceModeService).select("original");
    inject(NativeErrorPresenterService).register(openNativeSystemCheckInstallationError);
  }
  readonly app = inject(AppShellFacade);
  readonly adminSessionOwnerGeneration = inject(RewriteAppUiStateService).adminSessionOwnerGeneration;
  readonly originalWorkspaceHeader = inject(OriginalWorkspaceOperatorHeaderState);
  readonly applicationSettings = inject(ApplicationSettingsService);
  readonly bugReports = inject(BugReportService);
  readonly confirmation = inject(ConfirmationDialogService);
  readonly isOffline = signal(!navigator.onLine);
  // Retain the model consumed by the unmounted compatibility password component.
  requiredAdminPassword = "";
  requiredAdminPasswordConfirmation = "";
  requiredAdminPasswordError = "";
  ownAdminPasswordDialogOpen = false;
  ownAdminPasswordError = "";
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly dialogs = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly routeVersion = signal(0);
  private readonly originalPasswordRedirectInfo = {};
  private originalPasswordRedirectSource: { owner: number; url: string } | null = null;
  private ownPasswordDialog?: MatDialogRef<unknown, {oldPassword:string; p:string}>;
  private destroyed = false;
  private readonly routerEventsSubscription = this.router.events.subscribe(event => {
    if (!(event instanceof NavigationEnd)) return;
    const fragment = this.router.parseUrl(event.urlAfterRedirects).fragment;
    const destination = fragment ? originalResultsHashDestination("#" + fragment) : null;
    if (destination) {
      void this.router.navigateByUrl(destination, { replaceUrl: true });
      return;
    }
    const path = event.urlAfterRedirects.split(/[?#]/, 1)[0] ?? "";
    rememberOriginalOperatorTab(window, this.app.ops.adminSessionToken.trim() !== "" &&
      /^\/(?:operator-start|ops|admin(?:\/.*)?|superadmin(?:\/.*)?)$/.test(path));
    queueMicrotask(() => this.routeVersion.update(version => version + 1));
  });
  private readonly enforceOriginalWorkspacePasswordFlow = effect(onCleanup => {
    this.app.renderVersion();
    const owner = this.adminSessionOwnerGeneration();
    const url = this.router.url;
    const navigation = this.router.currentNavigation();
    if (this.isOriginalOperatorStarter ||
        !this.requiresOriginalWorkspacePasswordFlow ||
        isExplicitOriginalAdminLogin(url)) {
      this.originalPasswordRedirectSource = null;
      return;
    }
    if (navigation) {
      if (navigation.extras.info !== this.originalPasswordRedirectInfo) {
        this.originalPasswordRedirectSource = null;
      }
      return;
    }
    const previous = this.originalPasswordRedirectSource;
    if (previous?.owner === owner && previous.url === url) return;

    let current = true;
    onCleanup(() => { current = false; });
    queueMicrotask(() => {
      if (!current || this.router.currentNavigation() || this.router.url !== url ||
          this.adminSessionOwnerGeneration() !== owner || !this.requiresOriginalWorkspacePasswordFlow) return;

      // Avoid retrying a failed starter load until the actor or navigation changes.
      this.originalPasswordRedirectSource = { owner, url };
      void this.router.navigate(["/operator-start"], {
        queryParams: { ui: "original" },
        replaceUrl: true,
        info: this.originalPasswordRedirectInfo
      }).catch(() => undefined);
    });
  });
  private readonly updateOnlineStatus = (): void => this.isOffline.set(!navigator.onLine);

  private get activePath(): string {
    this.routeVersion();
    return this.router.url.split(/[?#]/, 1)[0] ?? "";
  }

  get requiresOriginalWorkspacePasswordFlow(): boolean {
    return this.app.requiresWorkspacePasswordChange;
  }

  get isOriginalAdminLogin(): boolean {
    return this.activePath === "/ops" && (!this.app.hasAdminSession || isExplicitOriginalAdminLogin(this.router.url));
  }

  get isOriginalOperatorStarter(): boolean {
    return this.activePath === "/operator-start";
  }

  get isOriginalWorkspaceFiles(): boolean {
    return this.app.hasAdminSession && this.activePath.startsWith("/admin/");
  }

  get adminPasswordMinimumLength(): number { return this.app.adminPasswordMinimumLength; }
  get adminPasswordMaximumLength(): number { return this.app.adminPasswordMaximumLength; }
  get adminPasswordPattern(): string { return this.app.adminPasswordPattern; }

  ngOnInit(): void {
    window.addEventListener("online", this.updateOnlineStatus);
    window.addEventListener("offline", this.updateOnlineStatus);
    void this.applicationSettings.load().catch(() => undefined);
    this.app.init();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.ownPasswordDialog?.close();
    window.removeEventListener("online", this.updateOnlineStatus);
    window.removeEventListener("offline", this.updateOnlineStatus);
    this.routerEventsSubscription.unsubscribe();
  }

  get canSubmitRequiredAdminPassword(): boolean {
    return (
      this.app.getAdminPasswordViolation(this.requiredAdminPassword) === null &&
      this.requiredAdminPassword === this.requiredAdminPasswordConfirmation &&
      this.app.activeRequestLabel() === null
    );
  }

  async submitRequiredAdminPassword(): Promise<void> {
    if (!this.canSubmitRequiredAdminPassword) {
      this.requiredAdminPasswordError =
        this.describeAdminPasswordViolation(this.requiredAdminPassword) ??
        "Die Kennwörter stimmen nicht überein.";
      return;
    }
    this.requiredAdminPasswordError = "";
    try {
      await this.app.changeRequiredAdminPassword(this.requiredAdminPassword);
      this.requiredAdminPassword = "";
      this.requiredAdminPasswordConfirmation = "";
      this.changeDetector.detectChanges();
    } catch {
      this.requiredAdminPasswordError =
        "Das Kennwort konnte nicht geändert werden. Prüfen Sie die Verbindung und versuchen Sie es erneut.";
      this.changeDetector.detectChanges();
    }
  }

  updateRequiredAdminPassword(event: Event): void {
    this.requiredAdminPassword = (event.target as HTMLInputElement).value;
    this.requiredAdminPasswordError = "";
  }

  updateRequiredAdminPasswordConfirmation(event: Event): void {
    this.requiredAdminPasswordConfirmation = (
      event.target as HTMLInputElement
    ).value;
    this.requiredAdminPasswordError = "";
  }

  async signOutRequiredAdmin(): Promise<void> {
    try {
      await this.app.signOutRequiredAdmin();
    } finally {
      this.requiredAdminPassword = "";
      this.requiredAdminPasswordConfirmation = "";
      this.requiredAdminPasswordError = "";
      this.changeDetector.detectChanges();
      await this.router.navigateByUrl("/ops", { replaceUrl: true });
    }
  }

  async openOwnAdminPasswordDialog(): Promise<void> {
    if (this.ownAdminPasswordDialogOpen || !this.app.hasAdminSession || this.app.requiresAdminPasswordChange) return;
    const token = this.app.ops.adminSessionToken;
    const owner = this.adminSessionOwnerGeneration();
    const current = () => !this.destroyed && owner === this.adminSessionOwnerGeneration() && token === this.app.ops.adminSessionToken;
    this.ownAdminPasswordError = "";
    this.ownAdminPasswordDialogOpen = true;
    try {
      const { OriginalRequiredPasswordDialogComponent } = await import('./original-required-password-flow.component');
      if (!current()) return;
      this.ownPasswordDialog = this.dialogs.open(OriginalRequiredPasswordDialogComponent, {
        panelClass: 'original-required-password-dialog', width: '600px', data: this.app.operatorAccountUsername
      });
      const password = await firstValueFrom(this.ownPasswordDialog.afterClosed());
      if (password && current()) await this.app.changeOwnAdminPassword(password.oldPassword, password.p);
    } catch {
      if (current()) this.ownAdminPasswordError = 'Das Kennwort konnte nicht geändert werden. Prüfen Sie das aktuelle Kennwort und versuchen Sie es erneut.';
    } finally {
      this.ownPasswordDialog = undefined;
      this.ownAdminPasswordDialogOpen = false;
      if (!this.destroyed) this.changeDetector.markForCheck();
    }
  }

  private describeAdminPasswordViolation(password: string): string | null {
    const violation = this.app.getAdminPasswordViolation(password);
    if (violation === "minimum_length") {
      return `Das neue Kennwort muss mindestens ${this.adminPasswordMinimumLength} Zeichen enthalten.`;
    }
    if (violation === "maximum_length") {
      return `Das neue Kennwort darf höchstens ${this.adminPasswordMaximumLength} Zeichen enthalten.`;
    }
    if (violation === "pattern") {
      return `Das neue Kennwort muss dem Muster ${this.adminPasswordPattern} entsprechen.`;
    }
    return null;
  }
}

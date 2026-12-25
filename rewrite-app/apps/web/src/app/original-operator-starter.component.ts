import {
  Component, ElementRef, computed, effect, inject, signal, untracked, viewChild,
  type AfterViewInit, type OnDestroy
} from "@angular/core";
import { MatButton } from "@angular/material/button";
import { MatMenu, MatMenuItem, MatMenuTrigger } from "@angular/material/menu";
import { Router, RouterLink } from "@angular/router";
import type { DelegatedAdminTenantChoice, DelegatedAdminWorkspaceChoice, OriginalOperatorWorkspaceChoice } from "@testcenter-rewrite-app/contracts";

import { AppComponent } from "./app.component";
import { ApplicationSettingsService } from "./application-settings.service";
import { resolveNativeEntryTexts } from "./native-entry-texts";
import { NativeMonitorIconComponent } from "./native-monitor/native-monitor-icon.component";
import { TestCardComponent } from "./native-participant/starter/test-card.component";
import { AssetService } from "./native-participant/shared/services/asset.service";
import { OriginalOverlayStylesComponent } from "./original-overlay-styles.component";
import { OriginalWorkspaceFileNoticeComponent } from "./original-workspace-file-notice.component";
import { RewriteAppOpsService } from "./rewrite-app-ops.service";
import { RewriteAppUiStateService } from "./rewrite-app-ui-state.service";
import { RewriteAppViewStateService } from "./rewrite-app-view-state.service";

@Component({
  selector: "app-original-operator-starter",
  imports: [
    MatButton, MatMenu, MatMenuItem, MatMenuTrigger, RouterLink, TestCardComponent, OriginalWorkspaceFileNoticeComponent,
    OriginalOverlayStylesComponent, NativeMonitorIconComponent
  ],
  providers: [AssetService],
  templateUrl: "./original-operator-starter.component.html",
  styleUrls: ["./original-login-theme.scss", "./original-operator-starter.component.css"]
})
export class OriginalOperatorStarterComponent implements AfterViewInit, OnDestroy {
  readonly shell = inject(AppComponent);
  readonly settings = inject(ApplicationSettingsService);
  readonly entryTexts = computed(() => resolveNativeEntryTexts(this.settings.settings().customTexts));
  searchQuery = "";
  get filteredChoices(){
    const query = this.searchQuery.trim().toLowerCase();
    return this.choices().filter(choice => choice.label.toLowerCase().includes(query));
  }
  readonly choices = signal<OriginalOperatorWorkspaceChoice[]>([]);
  readonly delegationChoices = signal<DelegatedAdminWorkspaceChoice[]>([]);
  readonly tenantDelegationChoices = signal<DelegatedAdminTenantChoice[]>([]);
  readonly loading = signal(true);
  readonly failed = signal(false);
  readonly showScrollButton = signal(false);
  private readonly scroller = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly sentinel = viewChild.required<ElementRef<HTMLElement>>("bottomSentinel");
  private readonly observer = new IntersectionObserver(([entry]) => {
    this.showScrollButton.set(!entry.isIntersecting);
  });
  private readonly ops = inject(RewriteAppOpsService);
  private readonly state = inject(RewriteAppUiStateService);
  private readonly viewState = inject(RewriteAppViewStateService);
  private readonly router = inject(Router);
  // The password-change flow can update the current session without leaving this route.
  private identity?: { token: string; generation: number; passwordChangeRequired: boolean };

  constructor() {
    effect(() => {
      this.state.renderVersion();
      const token = this.state.ops.adminSessionToken;
      const generation = this.state.adminSessionOwnerGeneration();
      const signedIn = this.state.adminSessionActive();
      const passwordChangeRequired = this.shell.app.requiresAdminPasswordChange;
      if (!signedIn || !token) {
        this.identity = undefined;
        this.delegationChoices.set([]);
        this.tenantDelegationChoices.set([]);
        if (!this.shell.app.originalOperatorSigningOut()) {
          void this.router.navigateByUrl("/ops?ui=original", { replaceUrl: true });
        }
        return;
      }
      if (this.identity?.token === token && this.identity.generation === generation &&
          this.identity.passwordChangeRequired === passwordChangeRequired) return;
      this.identity = { token, generation, passwordChangeRequired };
      if (passwordChangeRequired) {
        this.choices.set([]);
        this.delegationChoices.set([]);
        this.tenantDelegationChoices.set([]);
        this.failed.set(false);
        this.loading.set(false);
        return;
      }
      untracked(() => void this.loadChoices());
    });
  }

  ngAfterViewInit(): void {
    this.observer.observe(this.sentinel().nativeElement);
  }

  ngOnDestroy(): void {
    this.identity = undefined;
    this.observer.disconnect();
  }

  scrollDown(): void {
    this.scroller.scrollBy({ top: 300, behavior: "smooth" });
  }

  async loadChoices(): Promise<void> {
    const identity = this.identity;
    if (!identity) return;
    this.choices.set([]);
    this.delegationChoices.set([]);
    this.tenantDelegationChoices.set([]);
    this.loading.set(true);
    this.failed.set(false);
    try {
      const session = await this.ops.refreshAdminSession({
        publishOriginalRights: true,
        includeOriginalWorkspaceChoices: true,
        includeDelegatedWorkspaceChoices: true,
        includeDelegatedTenantChoices: true
      });
      if (this.identity !== identity || this.state.ops.adminSessionToken !== identity.token ||
          this.state.adminSessionOwnerGeneration() !== identity.generation) return;
      this.choices.set(session?.originalWorkspaceChoices ?? []);
      this.delegationChoices.set(session?.delegatedWorkspaceChoices ?? []);
      this.tenantDelegationChoices.set(session?.delegatedTenantChoices ?? []);
    } catch {
      if (this.identity === identity) this.failed.set(true);
    } finally {
      if (this.identity === identity) this.loading.set(false);
    }
  }

  openWorkspace(choice: OriginalOperatorWorkspaceChoice): void {
    if (this.state.ops.adminSessionToken !== this.identity?.token ||
        !this.choices().includes(choice) || this.shell.app.requiresAdminPasswordChange ||
        (choice.mode !== "RO" && choice.mode !== "RW")) return;
    this.state.workspace.tenantKey = choice.tenantKey;
    this.state.workspace.workspaceKey = choice.workspaceKey;
    this.viewState.persistShellState();
    void this.router.navigate(["/admin", choice.workspaceNumber, "files"], {
      queryParams: { ui: "original" }
    });
  }
}

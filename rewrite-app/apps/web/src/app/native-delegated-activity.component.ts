import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { MatButton } from "@angular/material/button";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import {
  delegatedAdminWorkspaceView, productionApiRoutes, resolveRoutePath,
  type ListAdminAuditEventsResponse, type ListAdminUsersResponse, type ListWorkspaceActivityEventsResponse
} from "@testcenter-rewrite-app/contracts";
import { map } from "rxjs";

import { downloadBlobFile } from "./download-text-file";
import type { DelegatedWorkspaceScope } from "./native-delegated-administration-route";
import { OriginalOverlayStylesComponent } from "./original-overlay-styles.component";
import { OriginalWorkspaceOperatorHeaderComponent } from "./original-workspace-operator-header.component";
import { RewriteAppApiService } from "./rewrite-app-api.service";
import { RewriteAppShellRequestService } from "./rewrite-app-shell-request.service";
import { RewriteAppUiStateService } from "./rewrite-app-ui-state.service";

type ViewScope = DelegatedWorkspaceScope & { lifetime: AbortController };
type Target = { id: string; lifetime: AbortController };

@Component({
  selector: "app-native-delegated-activity",
  imports: [MatButton, RouterLink, OriginalOverlayStylesComponent, OriginalWorkspaceOperatorHeaderComponent],
  templateUrl: "./native-delegated-activity.component.html",
  styleUrls: ["./original-login-theme.scss", "./native-delegated-activity.component.css"],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class NativeDelegatedActivityComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly state = inject(RewriteAppUiStateService);
  private readonly api = inject(RewriteAppApiService);
  private readonly requests = inject(RewriteAppShellRequestService);
  private readonly admin = productionApiRoutes.admin;
  private readonly protocol = productionApiRoutes.workspace;
  private readonly date = new Intl.DateTimeFormat("de-DE", { dateStyle: "short", timeStyle: "medium" });
  private readonly resolved = toSignal(this.route.data.pipe(map(data => data["delegation"] as DelegatedWorkspaceScope)));
  private readonly owner = signal<ViewScope | null>(null);
  readonly active = computed(() => {
    const scope = this.owner();
    return scope && this.owns(scope) ? scope : null;
  });
  readonly targets = signal<Array<{ id: string; label: string }>>([]);
  readonly activity = signal<ListWorkspaceActivityEventsResponse["items"]>([]);
  readonly audit = signal<ListAdminAuditEventsResponse["items"]>([]);
  readonly selection = signal<Target | null>(null);
  readonly loading = signal(false);
  readonly auditLoading = signal(false);
  readonly downloading = signal(false);
  readonly windowFilter = signal("");
  readonly changeFilter = signal("");
  readonly directoryReady = signal(false);
  readonly problem = signal("");
  readonly downloadStatus = signal("");

  constructor() {
    effect(onCleanup => {
      const resolved = this.resolved();
      const generation = this.state.adminSessionOwnerGeneration();
      if (!resolved || generation !== resolved.generation || resolved.token !== this.state.ops.adminSessionToken.trim()) return;
      const scope = { ...resolved, lifetime: new AbortController() };
      onCleanup(() => scope.lifetime.abort());
      untracked(() => {
        this.owner.set(scope);
        this.activity.set([]);
        this.targets.set([]);
        this.clearTarget();
        this.loading.set(false);
        this.downloading.set(false);
        this.windowFilter.set("");
        this.changeFilter.set("");
        this.problem.set("");
        this.downloadStatus.set("");
        this.refresh();
      });
    });
  }

  readableTime(value: string): string {
    return this.date.format(new Date(value));
  }

  private owns(scope: ViewScope): boolean {
    return !scope.lifetime.signal.aborted && this.resolved()?.workspace === scope.workspace &&
      this.state.adminSessionOwnerGeneration() === scope.generation && this.state.ops.adminSessionToken.trim() === scope.token;
  }

  private ownsTarget(scope: ViewScope, target: Target): boolean {
    return this.owns(scope) && this.selection() === target && !target.lifetime.signal.aborted;
  }

  private query(scope: ViewScope, filters: Record<string, string> = {}): string {
    const { tenantKey, workspaceKey } = scope.workspace;
    return "?" + new URLSearchParams({ view: delegatedAdminWorkspaceView, tenantKey, workspaceKey, ...filters });
  }

  private workspacePath(template: string, scope: ViewScope): string {
    const { tenantKey, workspaceKey } = scope.workspace;
    return resolveRoutePath(template, { tenantKey, workspaceKey });
  }

  private request<T>(scope: ViewScope, path: string, target?: Target): Promise<T> {
    const signal = target ? AbortSignal.any([scope.lifetime.signal, target.lifetime.signal]) : scope.lifetime.signal;
    return this.requests.request<T>("Delegated workspace activity", "GET", path, undefined, {
      quiet: true, signal, headers: { authorization: `Bearer ${scope.token}` },
      onAdminSessionRejected: () => this.signIn()
    });
  }

  private signIn(): void {
    void this.router.navigate(["/ops"], {
      queryParams: { ui: "original", legacyLogin: "1", returnUrl: this.router.url }, replaceUrl: true
    });
  }

  private directoryQuery(scope: ViewScope): string {
    const filters: Record<string, string> = { limit: "500" };
    if (this.windowFilter()) filters.accessStatus = this.windowFilter();
    if (this.changeFilter()) filters.passwordChangeRequired = this.changeFilter();
    return this.query(scope, filters);
  }

  filterAccounts(access: string, change: string): void {
    const scope = this.active();
    if (!scope || this.loading() || this.downloading()) return;
    this.windowFilter.set(access);
    this.changeFilter.set(change);
    this.refresh(true);
  }

  private async load(scope: ViewScope, accountsOnly: boolean): Promise<void> {
    try {
      const route = this.workspacePath(this.protocol.listWorkspaceActivityEvents, scope);
      const [activity, users] = await Promise.all([
        accountsOnly ? undefined : this.request<ListWorkspaceActivityEventsResponse>(scope, route),
        this.request<ListAdminUsersResponse>(scope, this.admin.listUsers + this.directoryQuery(scope))
      ]);
      if (!this.owns(scope)) return;
      if (activity) this.activity.set(activity.items);
      this.targets.set(users.items.map(({ adminUser }) => ({ id: adminUser.adminUserId, label: adminUser.username })));
      this.directoryReady.set(true);
    } catch (error) {
      if (this.owns(scope)) this.showReadError(error);
    } finally {
      if (this.owns(scope)) this.loading.set(false);
    }
  }

  refresh(accountsOnly = false): void {
    const scope = this.active();
    if (!scope || this.loading()) return;
    this.clearTarget();
    if (!accountsOnly) this.activity.set([]);
    this.directoryReady.set(false);
    this.targets.set([]);
    this.problem.set("");
    this.downloadStatus.set("");
    this.loading.set(true);
    void this.load(scope, accountsOnly);
  }

  private clearTarget(): void {
    this.selection()?.lifetime.abort();
    this.selection.set(null);
    this.audit.set([]);
    this.auditLoading.set(false);
  }

  select(id: string): void {
    const scope = this.active();
    if (!scope || this.loading()) return;
    this.clearTarget();
    this.problem.set("");
    this.downloadStatus.set("");
    if (!this.targets().some(target => target.id === id)) return;
    const target = { id, lifetime: new AbortController() };
    this.selection.set(target);
    this.auditLoading.set(true);
    void this.loadAudit(scope, target);
  }

  private async loadAudit(scope: ViewScope, target: Target): Promise<void> {
    try {
      const reply = await this.request<ListAdminAuditEventsResponse>(scope,
        this.admin.listAuditEvents + this.query(scope, { subjectAdminUserId: target.id }), target);
      if (this.ownsTarget(scope, target)) this.audit.set(reply.items);
    } catch (error) {
      if (this.ownsTarget(scope, target)) this.showReadError(error, target);
    } finally {
      if (this.ownsTarget(scope, target)) this.auditLoading.set(false);
    }
  }

  downloadWorkspace(): void {
    const scope = this.active();
    if (scope) void this.download(scope, this.workspacePath(this.protocol.exportActivityCsv, scope), "aktivitaet.csv");
  }

  downloadDirectory(): void {
    const scope = this.active();
    if (scope && this.directoryReady()) void this.download(scope, this.admin.exportUsersCsv + this.directoryQuery(scope), "konten.csv");
  }

  downloadAudit(): void {
    const scope = this.active();
    const target = this.selection();
    if (scope && target) void this.download(scope,
      this.admin.exportAuditEventsCsv + this.query(scope, { subjectAdminUserId: target.id }), "kontoprotokoll.csv", target);
  }

  downloadSessions(): void {
    const scope = this.active();
    const target = this.selection();
    if (scope && target) void this.download(scope,
      this.admin.exportSessionsCsv + this.query(scope, { adminUserId: target.id }), "kontositzungen.csv", target);
  }

  private async download(scope: ViewScope, path: string, filename: string, target?: Target): Promise<void> {
    if (this.downloading()) return;
    const current = () => target ? this.ownsTarget(scope, target) : this.owns(scope);
    const signal = target ? AbortSignal.any([scope.lifetime.signal, target.lifetime.signal]) : scope.lifetime.signal;
    this.downloading.set(true);
    this.problem.set("");
    this.downloadStatus.set("");
    try {
      const file = await this.api.download(path, { authorization: `Bearer ${scope.token}` }, signal);
      if (!current()) return;
      downloadBlobFile({ filename: file.filename ?? filename, blob: file.blob });
      this.downloadStatus.set("CSV heruntergeladen.");
    } catch (error) {
      if (current()) this.showReadError(error, target);
    } finally {
      if (this.owns(scope)) this.downloading.set(false);
    }
  }

  private showReadError(error: unknown, target?: Target): void {
    if (this.api.isApiError(error) && error.statusCode === 401) {
      this.signIn();
      return;
    }
    if (this.api.isApiError(error) && error.statusCode === 403) {
      this.clearTarget();
      if (target) {
        this.targets.update(items => items.filter(item => item.id !== target.id));
      } else {
        this.directoryReady.set(false);
        this.targets.set([]);
        this.activity.set([]);
      }
      this.problem.set("Für diesen Arbeitsbereich oder dieses Konto fehlt die Berechtigung.");
      return;
    }
    this.problem.set("Die Daten konnten nicht geladen werden. Bitte versuchen Sie es erneut.");
  }
}

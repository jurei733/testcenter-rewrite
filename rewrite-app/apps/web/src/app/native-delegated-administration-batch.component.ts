import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, output, signal } from "@angular/core";
import { MatButton } from "@angular/material/button";
import { Router } from "@angular/router";
import {
  getAdminPasswordPolicyViolation, productionApiRoutes, resolveRoutePath,
  type AdminRoleAssignmentRequest, type AdminSessionDirectoryItem, type AdminUserDirectoryItem,
  type AssignAdminRoleResponse, type DelegatedAdminWorkspaceChoice, type DeleteAdminUserRequest, type DeleteAdminUserResponse, type GetAdminCurrentSessionResponse,
  type ListAdminSessionsResponse, type ListAdminUsersResponse, type ResetAdminUserPasswordRequest, type ResetAdminUserPasswordResponse,
  type RevokeAdminSessionsRequest, type RevokeAdminSessionsResponse, type UpdateAdminUserRequest, type UpdateAdminUserResponse
} from "@testcenter-rewrite-app/contracts";
import type { AdminRole, AdminUserStatus } from "@testcenter-rewrite-app/domain";

import { AppShellFacade } from "./app-shell.facade";
import { ConfirmationDialogService, type ConfirmationDialogRequest } from "./confirmation-dialog.service";
import { downloadTextFile } from "./download-text-file";
import { generateAdminPassword } from "./generated-admin-password";
import type { DelegatedWorkspaceScope } from "./native-delegated-administration-route";
import { RewriteAppShellRequestService } from "./rewrite-app-shell-request.service";
import { RewriteAppUiStateService } from "./rewrite-app-ui-state.service";

type Scope = DelegatedWorkspaceScope & { lifetime: AbortController };
type Action = "disable" | "enable" | "role" | "password" | "sessions" | "delete";
type AccountAction = { status: AdminUserStatus } | { role: AdminRoleAssignmentRequest } | { password: true } | { delete: true };
type Failure = { name: string; error: string; retry: boolean };
type Credential = { adminUserId: string; username: string; password: string };
export type DelegatedBatchChanges = { updated: AdminUserDirectoryItem[]; removed: string[]; revoked: string[] };

const limit = 50;
const admin = productionApiRoutes.admin;
const passwordRetry = "Incorrect current administrator password. Please try again.";
const targetChanged = "Das Konto gehört nicht mehr zur Auswahl dieses Arbeitsbereichs.";

@Component({
  selector: "app-native-delegated-administration-batch",
  imports: [MatButton],
  templateUrl: "./native-delegated-administration-batch.component.html",
  styleUrls: ["./original-login-theme.scss", "./native-delegated-administration-batch.component.css"],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class NativeDelegatedAdministrationBatchComponent {
  readonly scope = input.required<Scope>();
  readonly users = input.required<readonly AdminUserDirectoryItem[]>();
  readonly roleLabels = input.required<Partial<Record<AdminRole, string>>>();
  readonly blocked = input(false);
  readonly running = output<boolean>();
  readonly acknowledged = output<DelegatedBatchChanges>();
  private readonly state = inject(RewriteAppUiStateService);
  private readonly shell = inject(AppShellFacade);
  private readonly requestService = inject(RewriteAppShellRequestService);
  private readonly router = inject(Router);
  private readonly confirmation = inject(ConfirmationDialogService);
  private readonly lifetime = new AbortController();
  private readonly selected = signal<ReadonlySet<string>>(new Set());
  private credentials: Credential[] = [];
  readonly credentialCount = signal(0);
  readonly busy = signal(false);
  readonly action = signal<Action>("disable");
  readonly role = signal<AdminRole>("system_check");
  readonly failures = signal<Failure[]>([]);
  readonly summary = signal("");
  readonly sessions = signal<AdminSessionDirectoryItem[]>([]);
  readonly sessionSelection = signal<ReadonlySet<string>>(new Set());
  readonly sessionPreview = signal(false);
  readonly limit = limit;
  readonly actions: readonly Action[] = ["disable", "enable", "role", "password", "sessions", "delete"];
  readonly targets = computed(() => this.users().filter(item => this.selected().has(item.adminUser.adminUserId)));
  readonly visibleSessions = computed(() => this.sessions().filter(item =>
    this.targets().some(target => target.adminUser.adminUserId === item.adminUser.adminUserId)));
  readonly selectedSessions = computed(() => this.visibleSessions().filter(item =>
    this.sessionSelection().has(item.adminSession.adminSessionId)));

  constructor() {
    effect(() => {
      const current = this.selected();
      const visible = new Set(this.users().map(item => item.adminUser.adminUserId));
      const retained = new Set([...current].filter(id => visible.has(id)));
      if (retained.size !== current.size) this.selected.set(retained);
    });
    inject(DestroyRef).onDestroy(() => {
      this.lifetime.abort();
      this.discardCredentials();
    });
  }

  private owns(scope: Scope): boolean {
    return !this.lifetime.signal.aborted && !scope.lifetime.signal.aborted && this.scope() === scope &&
      this.state.adminSessionOwnerGeneration() === scope.generation && this.state.ops.adminSessionToken.trim() === scope.token;
  }

  private async request<T>(scope: Scope, method: string, url: string, body?: unknown): Promise<T> {
    if (!this.owns(scope)) throw new DOMException("Scope ended", "AbortError");
    return this.requestService.request<T>("Delegated workspace batch", method, url, body, {
      quiet: true,
      headers: { authorization: `Bearer ${scope.token}` },
      signal: AbortSignal.any([this.lifetime.signal, scope.lifetime.signal]),
      onAdminSessionRejected: () => { void this.router.navigateByUrl("/ops?ui=original", { replaceUrl: true }); }
    });
  }

  isSelected(item: AdminUserDirectoryItem): boolean {
    return this.selected().has(item.adminUser.adminUserId);
  }

  select(item: AdminUserDirectoryItem, checked: boolean): void {
    if (!this.owns(this.scope()) || this.busy() || this.blocked() || !this.users().includes(item)) return;
    const ids = new Set(this.targets().map(target => target.adminUser.adminUserId));
    if (checked && ids.size === limit) return;
    if (checked) ids.add(item.adminUser.adminUserId);
    else ids.delete(item.adminUser.adminUserId);
    this.selected.set(ids);
    this.clearSessionPreview();
  }

  setAction(value: Action): void {
    if (this.busy() || this.blocked()) return;
    this.action.set(value);
    this.clearSessionPreview();
  }

  private clearSessionPreview(): void {
    this.sessions.set([]);
    this.sessionSelection.set(new Set());
    this.sessionPreview.set(false);
  }

  selectSession(item: AdminSessionDirectoryItem, checked: boolean): void {
    if (!this.owns(this.scope()) || this.busy() || this.blocked() || !this.visibleSessions().includes(item)) return;
    const ids = new Set(this.selectedSessions().map(row => row.adminSession.adminSessionId));
    if (checked && ids.size === limit) return;
    if (checked) ids.add(item.adminSession.adminSessionId);
    else ids.delete(item.adminSession.adminSessionId);
    this.sessionSelection.set(ids);
  }

  private async run(task: (scope: Scope) => Promise<void>): Promise<void> {
    const scope = this.scope();
    if (!this.owns(scope) || this.busy() || this.blocked() || this.credentialCount()) return;
    this.busy.set(true);
    this.running.emit(true);
    try {
      await task(scope);
    } catch (error) {
      if (this.owns(scope)) this.failures.set([this.failure(scope.workspace.label, error)]);
    } finally {
      if (this.owns(scope)) {
        this.busy.set(false);
        this.running.emit(this.credentialCount() > 0);
      }
    }
  }

  private async confirm(scope: Scope, request: ConfirmationDialogRequest): Promise<boolean> {
    const pending = this.confirmation.confirm({ ...request, cancelLabel: "Abbrechen", presentation: "original-delegated-administration-batch" });
    const id = this.confirmation.dialog()?.requestId;
    const signal = AbortSignal.any([this.lifetime.signal, scope.lifetime.signal]);
    const cancel = () => {
      if (this.confirmation.dialog()?.requestId === id) this.confirmation.resolve(false);
    };
    signal.addEventListener("abort", cancel, { once: true });
    try {
      return await pending && this.owns(scope);
    } finally {
      signal.removeEventListener("abort", cancel);
    }
  }

  private failure(name: string, error: unknown): Failure {
    if (!this.requestService.isApiError(error)) return { name, error: "Ergebnis unbekannt", retry: false };
    const { statusCode } = error;
    return {
      name, error: error.error,
      retry: statusCode !== undefined && statusCode >= 400 && statusCode < 500 && ![401, 403, 404].includes(statusCode)
    };
  }

  private currentTarget(item: AdminUserDirectoryItem): boolean {
    return this.targets().includes(item);
  }

  private async workspaceDirectory(scope: Scope, workspace: DelegatedAdminWorkspaceChoice, username?: string): Promise<AdminUserDirectoryItem[]> {
    const query = new URLSearchParams({ tenantKey: workspace.tenantKey, workspaceKey: workspace.workspaceKey });
    if (username) query.set("username", username);
    const directory = await this.request<ListAdminUsersResponse>(scope, "GET", `${admin.listUsers}?${query}`);
    return directory.items.filter(item => item.adminUser.adminUserId !== scope.adminUserId &&
      item.roleAssignments.length > 0 && item.roleAssignments.every(role => role.tenantId === workspace.tenantId &&
        role.workspaceId === workspace.workspaceId && workspace.roles.some(allowed => allowed === role.role)));
  }

  private async exactTarget(scope: Scope, item: AdminUserDirectoryItem): Promise<boolean> {
    if (!this.currentTarget(item)) return false;
    const { username, adminUserId } = item.adminUser;
    const directory = await this.workspaceDirectory(scope, scope.workspace, username);
    return this.owns(scope) && this.currentTarget(item) && directory.some(row => row.adminUser.adminUserId === adminUserId);
  }

  submit(event: SubmitEvent, group: string, access: string): void {
    event.preventDefault();
    const targets = this.targets();
    const kind = this.action();
    if (!targets.length || kind === "sessions") return;
    void this.run(async scope => {
      const request = this.accountAction(scope, kind, group, access);
      if (!request) return;
      const title = this.actionTitle(kind);
      const names = targets.map(item => item.adminUser.username).join(", ");
      const role = "role" in request ? request.role : null;
      const parameters = role ? [this.roleLabels()[role.role], role.groupKey,
        role.accessMode === "read_write" ? "Lesen und Schreiben" : role.accessMode === "read_only" ? "Nur Lesen" : null
      ].filter(Boolean).join(" · ") : kind === "disable" ? "Aktive Sitzungen werden widerrufen." : kind === "password"
        ? "Die erzeugten Kennwörter stehen anschließend einmalig als CSV bereit." : "";
      const message = [scope.workspace.label, names, parameters].filter(Boolean).join("\n");
      if ("delete" in request) {
        const detail = `${message}. Zugehörige Rollen und Sitzungen werden ebenfalls gelöscht.`;
        const confirmLabel = "Konten endgültig löschen";
        await this.confirm(scope, { title, message: detail, confirmLabel,
          originalPasswordDialog: { title, message: detail, confirmLabel },
          passwordSubmit: password => this.applyAccounts(scope, targets, request, password) });
        return;
      }
      if (await this.confirm(scope, { title, message, confirmLabel: title })) {
        await this.applyAccounts(scope, targets, request);
      }
    });
  }

  actionTitle(kind: Action): string {
    switch (kind) {
      case "disable": return "Konten sperren";
      case "enable": return "Konten aktivieren";
      case "role": return "Rolle zuweisen";
      case "password": return "Kennwörter zurücksetzen";
      case "sessions": return "Sitzungen widerrufen";
      case "delete": return "Konten endgültig löschen";
    }
  }

  private accountAction(scope: Scope, kind: Exclude<Action, "sessions">, group: string, access: string): AccountAction | null {
    if (kind === "password") return { password: true };
    if (kind === "delete") return { delete: true };
    if (kind === "enable" || kind === "disable") return { status: kind === "enable" ? "active" : "disabled" };
    const role = this.role();
    if (!scope.workspace.roles.includes(role) || role === "group_monitor" && !group.trim()) return null;
    return { role: { role, tenantKey: scope.workspace.tenantKey, workspaceKey: scope.workspace.workspaceKey,
      ...(role === "group_monitor" ? { groupKey: group.trim() } : {}),
      ...(role === "workspace_admin" ? { accessMode: access === "read_write" ? "read_write" : "read_only" } : {}) } };
  }

  private async applyAccounts(scope: Scope, targets: readonly AdminUserDirectoryItem[], action: AccountAction,
    confirmationPassword?: string): Promise<string | null> {
    const updated: AdminUserDirectoryItem[] = [];
    const deleted: string[] = [];
    const inaccessible: string[] = [];
    const failures: Failure[] = [];
    const retained = new Set<string>();
    const credentials: Credential[] = [];
    const issued = new Set(this.credentials.map(credential => credential.password));
    for (const target of targets) {
      if (!this.owns(scope)) return null;
      const { adminUserId, username } = target.adminUser;
      try {
        if (!await this.exactTarget(scope, target)) {
          if (!this.owns(scope)) return null;
          failures.push({ name: username, error: targetChanged, retry: false });
          inaccessible.push(adminUserId);
          continue;
        }
        if ("delete" in action) {
          const body: DeleteAdminUserRequest = { confirmationPassword };
          await this.request<DeleteAdminUserResponse>(scope, "DELETE", resolveRoutePath(admin.deleteUser, { adminUserId }), body);
          deleted.push(adminUserId);
        } else if ("role" in action) {
          updated.push(await this.request<AssignAdminRoleResponse>(scope, "POST", resolveRoutePath(admin.assignRole, { adminUserId }), action.role));
        } else if ("status" in action) {
          const body: UpdateAdminUserRequest = { status: action.status };
          updated.push(await this.request<UpdateAdminUserResponse>(scope, "PATCH", resolveRoutePath(admin.updateUser, { adminUserId }), body));
        } else {
          let password = generateAdminPassword();
          while (issued.has(password)) password = generateAdminPassword();
          if (getAdminPasswordPolicyViolation(password, this.shell.effectiveAdminPasswordPolicy)) {
            failures.push({ name: username, error: "Kennwortrichtlinie erlaubt die Stapelerzeugung nicht", retry: false });
            continue;
          }
          issued.add(password);
          const body: ResetAdminUserPasswordRequest = { password };
          updated.push(await this.request<ResetAdminUserPasswordResponse>(scope, "POST", resolveRoutePath(admin.resetPassword, { adminUserId }), body));
          credentials.push({ adminUserId, username, password });
        }
      } catch (error) {
        if (!this.owns(scope)) return null;
        if ("delete" in action && deleted.length === 0 && this.requestService.isApiError(error) &&
            error.error === "admin_password_confirmation_invalid") return passwordRetry;
        const failure = this.failure(username, error);
        if (failure.retry) retained.add(adminUserId);
        if (failure.error === "admin_delegation_scope_required" || failure.error === "admin_user_not_found") inaccessible.push(adminUserId);
        failures.push(failure);
      }
    }
    if (!this.owns(scope)) return null;
    this.selected.set(retained);
    this.failures.set(failures);
    this.summary.set(`${updated.length + deleted.length} von ${targets.length} Kontoaktionen bestätigt.`);
    if (credentials.length) {
      const next = new Map(this.credentials.map(credential => [credential.adminUserId, credential]));
      for (const credential of credentials) next.set(credential.adminUserId, credential);
      this.credentials = [...next.values()];
      this.credentialCount.set(this.credentials.length);
    }
    this.acknowledged.emit({ updated, removed: [...deleted, ...inaccessible], revoked: [] });
    return null;
  }

  previewSessions(): void {
    const targets = this.targets();
    if (!targets.length) return;
    void this.run(async scope => {
      this.clearSessionPreview();
      const sessions: AdminSessionDirectoryItem[] = [];
      const failures: Failure[] = [];
      const inaccessible: string[] = [];
      for (const target of targets) {
        if (!this.owns(scope)) return;
        const { adminUserId, username } = target.adminUser;
        try {
          if (!await this.exactTarget(scope, target)) {
            if (!this.owns(scope)) return;
            failures.push({ name: username, error: targetChanged, retry: false });
            inaccessible.push(adminUserId);
            continue;
          }
          const query = new URLSearchParams({ adminUserId, status: "active" });
          const directory = await this.request<ListAdminSessionsResponse>(scope, "GET", `${admin.listSessions}?${query}`);
          sessions.push(...directory.items.filter(item => item.status === "active" && item.adminUser.adminUserId === adminUserId));
        } catch (error) {
          if (!this.owns(scope)) return;
          failures.push(this.failure(username, error));
        }
      }
      if (!this.owns(scope)) return;
      this.sessions.set(sessions);
      this.failures.set(failures);
      this.summary.set("");
      this.sessionPreview.set(true);
      if (inaccessible.length) this.acknowledged.emit({ updated: [], removed: inaccessible, revoked: [] });
    });
  }

  revokeSessions(): void {
    const sessions = this.selectedSessions();
    if (!sessions.length) return;
    void this.run(async scope => {
      const names = sessions.map(item => `${item.adminUser.username} (${this.sessionDate(item)})\n${item.adminSession.adminSessionId}`).join("\n\n");
      if (!await this.confirm(scope, { title: "Sitzungen widerrufen", message: `${scope.workspace.label}\n${names}`,
        confirmLabel: "Sitzungen widerrufen" })) return;
      if (sessions.some(session => !this.selectedSessions().includes(session))) return;
      try {
        const directory = await this.workspaceDirectory(scope, scope.workspace);
        if (!this.owns(scope)) return;
        const allowed = new Set(directory.map(item => item.adminUser.adminUserId));
        const current = sessions.filter(item => allowed.has(item.adminUser.adminUserId));
        const skipped = sessions.filter(item => !allowed.has(item.adminUser.adminUserId));
        const body: RevokeAdminSessionsRequest = { adminSessionIds: current.map(item => item.adminSession.adminSessionId) };
        const result = current.length ? await this.request<RevokeAdminSessionsResponse>(scope, "POST", admin.revokeSessions, body)
          : { adminSessions: [], failures: [] };
        if (!this.owns(scope)) return;
        const revoked = result.adminSessions.map(item => item.adminSessionId);
        const failed = result.failures.map(failure => {
          const item = sessions.find(session => session.adminSession.adminSessionId === failure.adminSessionId);
          return { ...this.failure(item?.adminUser.username ?? failure.adminSessionId, {
            statusCode: failure.statusCode, error: failure.error
          }), id: failure.adminSessionId };
        });
        const failures = [...skipped.map(item => ({ name: item.adminUser.username, error: targetChanged, retry: false,
          id: item.adminSession.adminSessionId })), ...failed];
        const closed = new Set([...revoked, ...failures.filter(failure => !failure.retry).map(failure => failure.id)]);
        this.sessions.update(rows => rows.filter(item => !closed.has(item.adminSession.adminSessionId)));
        this.sessionSelection.set(new Set(failures.filter(failure => failure.retry).map(failure => failure.id)));
        this.failures.set(failures);
        this.summary.set(`${revoked.length} von ${sessions.length} Sitzungen widerrufen.`);
        this.acknowledged.emit({ updated: [], removed: skipped.map(item => item.adminUser.adminUserId), revoked });
        if (result.failures.some(failure => failure.statusCode === 401 && failure.error === "admin_session_invalid")) {
          await this.request<GetAdminCurrentSessionResponse>(scope, "GET", admin.currentSession + "?view=original-delegated-administration");
        }
      } catch (error) {
        if (!this.owns(scope)) return;
        const failure = this.failure("Ausgewählte Sitzungen", error);
        if (!failure.retry) this.clearSessionPreview();
        this.failures.set([failure]);
      }
    });
  }

  sessionDate(item: AdminSessionDirectoryItem): string {
    return new Date(item.adminSession.createdAt).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "medium" });
  }

  async downloadCredentials(): Promise<void> {
    const scope = this.scope();
    if (!this.owns(scope) || this.busy() || this.blocked() || !this.credentials.length) return;
    this.busy.set(true);
    try {
      const session = await this.request<GetAdminCurrentSessionResponse>(scope, "GET",
        admin.currentSession + "?view=original-delegated-administration");
      const workspace = session.delegatedWorkspaceChoices?.find(choice => choice.workspaceId === scope.workspace.workspaceId);
      if (!this.owns(scope)) return;
      if (!workspace || session.adminUser.adminUserId !== scope.adminUserId) {
        this.discardCredentials();
        this.summary.set("Die Berechtigung für die Kennwortübergabe ist entfallen.");
        return;
      }
      const directory = await this.workspaceDirectory(scope, workspace);
      if (!this.owns(scope)) return;
      const current = new Map(directory.filter(item => item.adminUser.passwordChangeRequired)
        .map(item => [item.adminUser.adminUserId, item.adminUser.username]));
      const usable = this.credentials.filter(item => current.get(item.adminUserId) === item.username);
      if (usable.length) this.exportCredentials(scope, usable);
      if (usable.length !== this.credentials.length) {
        this.summary.set(`${usable.length} Kennwörter übergeben. Die restlichen Konten haben sich geändert.`);
      }
      this.discardCredentials();
    } catch (error) {
      if (this.owns(scope)) this.failures.set([this.failure("Kennwortübergabe", error)]);
    } finally {
      if (this.owns(scope)) {
        this.busy.set(false);
        this.running.emit(this.credentialCount() > 0);
      }
    }
  }

  private exportCredentials(scope: Scope, credentials: readonly Credential[]): void {
    const csv = (value: string) => {
      const safe = /^(?:\s*[=+\-@]|[\t\r\n])/u.test(value) ? `'${value}` : value;
      return `"${safe.replaceAll('"', '""')}"`;
    };
    const rows = credentials.map(item => [item.adminUserId, item.username, item.password].map(csv).join(","));
    const signal = AbortSignal.any([this.lifetime.signal, scope.lifetime.signal]);
    downloadTextFile({ filename: "admin-generated-passwords.csv", mediaType: "text/csv;charset=utf-8",
      text: `\ufeffadminUserId,username,generatedPassword\n${rows.join("\n")}\n`, signal });
  }

  discardCredentials(): void {
    this.credentials = [];
    this.credentialCount.set(0);
    if (!this.busy() && !this.lifetime.signal.aborted && this.owns(this.scope())) this.running.emit(false);
  }
}

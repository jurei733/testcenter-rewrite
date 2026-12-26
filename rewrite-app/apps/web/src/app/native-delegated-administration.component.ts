import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { MatButton } from "@angular/material/button";
import { MatFormField, MatLabel } from "@angular/material/form-field";
import { MatInput } from "@angular/material/input";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { map } from "rxjs";
import {
  getAdminPasswordPolicyViolation, productionApiRoutes, resolveRoutePath, type AdminRoleAssignmentRequest,
  type AdminSessionDirectoryItem, type AdminUserDirectoryItem, type CreateAdminUserRequest,
  type DeleteAdminUserRequest, type DeleteAdminUserResponse, type ListAdminSessionsResponse, type ListAdminUsersResponse,
  type PublicAdminRoleAssignment, type ResetAdminUserPasswordRequest, type ResetAdminUserPasswordResponse,
  type UpdateAdminUserRequest, type UpdateAdminUserResponse
} from "@testcenter-rewrite-app/contracts";
import type { AdminRole } from "@testcenter-rewrite-app/domain";

import { AppShellFacade } from "./app-shell.facade";
import { sameAccountTexts } from "./admin-account-texts";
import { NativeDelegatedProfileComponent, type ProfileChanges } from "./native-delegated-profile.component";
import { ConfirmationDialogService, type ConfirmationDialogRequest } from "./confirmation-dialog.service";
import { NativeDelegatedAdministrationBatchComponent, type DelegatedBatchChanges } from "./native-delegated-administration-batch.component";
import type { DelegatedWorkspaceScope } from "./native-delegated-administration-route";
import { OriginalOverlayStylesComponent } from "./original-overlay-styles.component";
import { OriginalWorkspaceOperatorHeaderComponent } from "./original-workspace-operator-header.component";
import { RewriteAppApiService } from "./rewrite-app-api.service";
import { RewriteAppShellRequestService } from "./rewrite-app-shell-request.service";
import { RewriteAppUiStateService } from "./rewrite-app-ui-state.service";

type AccountScope = DelegatedWorkspaceScope & { lifetime: AbortController };
type AccountSelection = { item: AdminUserDirectoryItem; lifetime: AbortController };

@Component({
  selector: "app-native-delegated-administration",
  imports: [MatButton, MatFormField, MatLabel, MatInput, RouterLink, NativeDelegatedAdministrationBatchComponent, OriginalOverlayStylesComponent,
    NativeDelegatedProfileComponent, OriginalWorkspaceOperatorHeaderComponent],
  templateUrl: "./native-delegated-administration.component.html",
  styleUrls: ["./original-login-theme.scss", "./native-delegated-administration.component.css"],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class NativeDelegatedAdministrationComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly state = inject(RewriteAppUiStateService);
  private readonly shell = inject(AppShellFacade);
  private readonly api = inject(RewriteAppApiService);
  private readonly requests = inject(RewriteAppShellRequestService);
  private readonly confirmation = inject(ConfirmationDialogService);
  private readonly admin = productionApiRoutes.admin;
  private readonly resolved = toSignal(this.route.data.pipe(map(data => data["delegation"] as DelegatedWorkspaceScope)));
  private readonly owner = signal<AccountScope | null>(null);
  readonly active = computed(() => {
    const current = this.owner();
    return current && this.owns(current) ? current : null;
  });
  readonly users = signal<AdminUserDirectoryItem[]>([]);
  readonly selection = signal<AccountSelection | null>(null);
  readonly sessions = signal<AdminSessionDirectoryItem[]>([]);
  readonly singleBusy = signal(false);
  readonly batchBusy = signal(false);
  readonly busy = computed(() => this.singleBusy() || this.batchBusy());
  readonly sessionsLoading = signal(false);
  readonly message = signal("");
  readonly problem = signal("");
  readonly creating = signal(false);
  readonly newRole = signal<AdminRole>("system_check");
  readonly addedRole = signal<AdminRole>("system_check");
  private readonly sessionTime = new Intl.DateTimeFormat("de-DE", { dateStyle: "short", timeStyle: "medium" });
  readonly roleLabels: Partial<Record<PublicAdminRoleAssignment["role"], string>> = {
    study_monitor: "Studienmonitor",
    group_monitor: "Gruppenmonitor",
    system_check: "Systemcheck",
    workspace_admin: "Arbeitsbereichsverwaltung"
  };

  constructor() {
    effect(onCleanup => {
      const resolved = this.resolved();
      const generation = this.state.adminSessionOwnerGeneration();
      if (!resolved || generation !== resolved.generation || resolved.token !== this.state.ops.adminSessionToken.trim()) return;
      const scope = { ...resolved, lifetime: new AbortController() };
      onCleanup(() => scope.lifetime.abort());
      untracked(() => {
        this.owner.set(scope);
        this.users.set([]);
        this.clearSelection();
        this.creating.set(false);
        this.newRole.set("system_check");
        this.message.set("");
        this.problem.set("");
        this.singleBusy.set(false);
        this.batchBusy.set(false);
        this.refresh();
      });
    });
  }

  sessionDate(value: string): string {
    return this.sessionTime.format(new Date(value));
  }

  localDateTime(value: string | null): string {
    if (!value) return "";
    const time = new Date(value);
    const local = time.getTime() - time.getTimezoneOffset() * 60_000;
    return Number.isFinite(local) ? new Date(local).toISOString().slice(0, 16) : "";
  }

  private editedDateTime(value: string, previous: string | null): string | null | undefined {
    if (value === this.localDateTime(previous)) return previous;
    if (!value) return null;
    const time = Date.parse(value);
    return Number.isFinite(time) ? new Date(time).toISOString() : undefined;
  }

  private owns(scope: AccountScope): boolean {
    const resolved = this.resolved();
    return !scope.lifetime.signal.aborted && resolved?.workspace === scope.workspace &&
      scope.generation === this.state.adminSessionOwnerGeneration() &&
      scope.token === this.state.ops.adminSessionToken.trim();
  }

  private async request<T>(scope: AccountScope, method: string, url: string, body?: unknown, signal?: AbortSignal): Promise<T> {
    if (!this.owns(scope)) throw new DOMException("Scope ended", "AbortError");
    const lifetime = signal ? AbortSignal.any([scope.lifetime.signal, signal]) : scope.lifetime.signal;
    return this.requests.request<T>("Delegated workspace administration", method, url, body, {
      quiet: true,
      headers: { authorization: `Bearer ${scope.token}` },
      signal: lifetime,
      onAdminSessionRejected: () => { void this.router.navigateByUrl("/ops?ui=original", { replaceUrl: true }); }
    });
  }

  private fail(error: unknown): void {
    this.problem.set(this.api.isApiError(error) && error.statusCode === 403
      ? "Die Aktion ist für dieses Konto oder diesen Arbeitsbereich nicht erlaubt."
      : "Die Aktion konnte nicht abgeschlossen werden. Bitte laden Sie die Konten erneut.");
  }

  private clearSelection(): void {
    this.selection()?.lifetime.abort();
    this.selection.set(null);
    this.sessions.set([]);
    this.sessionsLoading.set(false);
    this.addedRole.set("system_check");
  }

  private includesRole(scope: AccountScope, role: PublicAdminRoleAssignment): boolean {
    return role.tenantId === scope.workspace.tenantId && role.workspaceId === scope.workspace.workspaceId &&
      scope.workspace.roles.some(allowed => allowed === role.role);
  }

  private manageable(scope: AccountScope, item: AdminUserDirectoryItem): boolean {
    return item.adminUser.adminUserId !== scope.adminUserId && item.roleAssignments.length > 0 &&
      item.roleAssignments.every(role => this.includesRole(scope, role));
  }

  private async loadUsers(scope: AccountScope): Promise<void> {
    const query = new URLSearchParams({ tenantKey: scope.workspace.tenantKey, workspaceKey: scope.workspace.workspaceKey });
    const data = await this.request<ListAdminUsersResponse>(scope, "GET", this.admin.listUsers + "?" + query);
    if (!this.owns(scope)) return;
    this.clearSelection();
    this.users.set(data.items.filter(item => this.manageable(scope, item)));
  }

  acknowledgeBatch(changes: DelegatedBatchChanges): void {
    const scope = this.active();
    if (!scope) return;
    const updated = new Map(changes.updated.map(item => [item.adminUser.adminUserId, item]));
    const removed = new Set(changes.removed);
    this.users.update(items => items.filter(item => !removed.has(item.adminUser.adminUserId))
      .map(item => updated.get(item.adminUser.adminUserId) ?? item).filter(item => this.manageable(scope, item)));
    const previous = this.selection();
    if (!previous) return;
    const next = this.users().find(item => item.adminUser.adminUserId === previous.item.adminUser.adminUserId);
    if (!next) this.clearSelection();
    else if (next !== previous.item) this.selectAccount(scope, next);
    else if (changes.revoked.length) void this.loadSessions(scope, previous);
  }

  private async perform(task: (scope: AccountScope) => Promise<void>): Promise<void> {
    const scope = this.active();
    if (!scope || this.busy()) return;
    this.singleBusy.set(true);
    this.message.set("");
    this.problem.set("");
    try {
      await task(scope);
    } catch (error) {
      if (this.owns(scope)) this.fail(error);
    } finally {
      if (this.owns(scope)) this.singleBusy.set(false);
    }
  }

  refresh(): void {
    void this.perform(scope => this.loadUsers(scope));
  }

  select(item: AdminUserDirectoryItem): void {
    const scope = this.active();
    if (!scope || this.busy() || !this.users().includes(item)) return;
    this.problem.set("");
    this.message.set("");
    this.selectAccount(scope, item);
  }

  private selectAccount(scope: AccountScope, item: AdminUserDirectoryItem): void {
    this.clearSelection();
    const selection = { item, lifetime: new AbortController() };
    this.selection.set(selection);
    void this.loadSessions(scope, selection);
  }

  private ownsSelection(scope: AccountScope, selected: AccountSelection): boolean {
    return this.owns(scope) && selected === this.selection() && !selected.lifetime.signal.aborted;
  }

  private async loadSessions(scope: AccountScope, selected: AccountSelection): Promise<void> {
    if (!this.ownsSelection(scope, selected)) return;
    this.sessionsLoading.set(true);
    try {
      const id = selected.item.adminUser.adminUserId;
      const query = new URLSearchParams({ adminUserId: id });
      const reply = await this.request<ListAdminSessionsResponse>(scope, "GET", this.admin.listSessions + "?" + query,
        undefined, selected.lifetime.signal);
      if (this.ownsSelection(scope, selected)) this.sessions.set(reply.items.filter(item => item.adminUser.adminUserId === id));
    } catch (error) {
      if (this.ownsSelection(scope, selected)) this.fail(error);
    } finally {
      if (this.ownsSelection(scope, selected)) this.sessionsLoading.set(false);
    }
  }

  private roleRequest(scope: AccountScope, role: AdminRole, groupKey: string, accessMode: string): AdminRoleAssignmentRequest | undefined {
    if (!scope.workspace.roles.includes(role) || role === "group_monitor" && !groupKey.trim()) return;
    return { role, tenantKey: scope.workspace.tenantKey, workspaceKey: scope.workspace.workspaceKey,
      ...(role === "group_monitor" ? { groupKey: groupKey.trim() } : {}),
      ...(role === "workspace_admin" ? { accessMode: accessMode === "read_write" ? "read_write" : "read_only" } : {}) };
  }

  create(event: SubmitEvent, usernameField: HTMLInputElement, passwordField: HTMLInputElement, groupKey: string, accessMode: string): void {
    event.preventDefault();
    const username = usernameField.value.trim();
    const password = passwordField.value;
    if (!username || !password || this.busy()) return;
    passwordField.value = "";
    void this.perform(async scope => {
      const role = this.roleRequest(scope, this.newRole(), groupKey, accessMode);
      if (!role) return;
      const request: CreateAdminUserRequest = { username, password, roleAssignments: [role] };
      await this.request(scope, "POST", this.admin.createUser, request);
      if (!this.owns(scope)) return;
      await this.loadUsers(scope);
      if (!this.owns(scope)) return;
      this.creating.set(false);
      this.message.set("Konto angelegt.");
    });
  }

  private async confirm(scope: AccountScope, request: ConfirmationDialogRequest): Promise<boolean> {
    const pending = this.confirmation.confirm({ ...request, cancelLabel: "Abbrechen", presentation: "original-delegated-administration" });
    const id = this.confirmation.dialog()?.requestId;
    const cancel = () => {
      if (this.confirmation.dialog()?.requestId === id) this.confirmation.resolve(false);
    };
    scope.lifetime.signal.addEventListener("abort", cancel, { once: true });
    try {
      return await pending && this.owns(scope);
    } finally {
      scope.lifetime.signal.removeEventListener("abort", cancel);
    }
  }

  private reconcileAccount(scope: AccountScope, selected: AccountSelection, item: AdminUserDirectoryItem, message: string): void {
    if (!this.ownsSelection(scope, selected) || item.adminUser.adminUserId !== selected.item.adminUser.adminUserId) return;
    if (this.manageable(scope, item)) {
      this.users.update(items => items.map(candidate => candidate === selected.item ? item : candidate));
      this.selectAccount(scope, item);
    } else {
      this.users.update(items => items.filter(candidate => candidate !== selected.item));
      this.clearSelection();
    }
    this.message.set(message);
  }

  private async updateAccount(scope: AccountScope, selected: AccountSelection, body: UpdateAdminUserRequest,
    confirmation: ConfirmationDialogRequest, message: string): Promise<void> {
    if (!this.ownsSelection(scope, selected) || !await this.confirm(scope, confirmation) ||
        !this.ownsSelection(scope, selected)) return;
    if ((body.displayName !== undefined || body.customTexts !== undefined) &&
        !await this.profileCurrent(scope, selected, body)) return;
    if (!this.ownsSelection(scope, selected)) return;
    const path = resolveRoutePath(this.admin.updateUser, { adminUserId: selected.item.adminUser.adminUserId });
    const item = await this.request<UpdateAdminUserResponse>(scope, "PATCH", path, body, selected.lifetime.signal);
    this.reconcileAccount(scope, selected, item, message);
  }

  private async profileCurrent(scope: AccountScope, selected: AccountSelection, patch: ProfileChanges): Promise<boolean> {
    // Texts are replaced as a map. Recheck that the directory still matches
    // the fields the operator edited while the confirmation was open.
    const user = selected.item.adminUser;
    const query = new URLSearchParams({ tenantKey: scope.workspace.tenantKey,
      workspaceKey: scope.workspace.workspaceKey, username: user.username });
    const data = await this.request<ListAdminUsersResponse>(scope, "GET", this.admin.listUsers + "?" + query,
      undefined, selected.lifetime.signal);
    if (!this.ownsSelection(scope, selected)) return false;
    const current = data.items.find(item => item.adminUser.adminUserId === user.adminUserId);
    if (!current || !this.manageable(scope, current) ||
        (patch.displayName !== undefined && current.adminUser.displayName !== user.displayName) ||
        (patch.customTexts !== undefined && !sameAccountTexts(current.adminUser.customTexts, user.customTexts))) {
      this.problem.set("Das Konto hat sich geändert. Bitte laden Sie die Konten neu und prüfen Sie die Angaben.");
      return false;
    }
    return true;
  }

  saveProfile(selected: AccountSelection, patch: ProfileChanges): void {
    const user = selected.item.adminUser;
    const changes = [patch.displayName && `Anzeigename „${patch.displayName}“`,
      patch.customTexts && (Object.keys(patch.customTexts).length
        ? `Eigene Texte ersetzen (${Object.keys(patch.customTexts).length})` : "Alle eigenen Texte entfernen")];
    void this.perform(scope => this.updateAccount(scope, selected, patch, {
      title: "Kontoprofil ändern",
      message: [user.username, scope.workspace.label, ...changes].filter(Boolean).join("\n"),
      confirmLabel: "Speichern", tone: "primary"
    }, "Kontoprofil gespeichert."));
  }

  changeStatus(selected: AccountSelection): void {
    const user = selected.item.adminUser;
    const disable = user.status === "active";
    const title = disable ? "Konto sperren" : "Konto aktivieren";
    void this.perform(scope => this.updateAccount(scope, selected, { status: disable ? "disabled" : "active" }, {
      title, message: `${user.username}\n${scope.workspace.label}${disable ? "\nAktive Sitzungen werden widerrufen." : ""}`,
      confirmLabel: disable ? "Sperren" : "Aktivieren", tone: disable ? "danger" : "primary"
    }, disable ? "Konto gesperrt." : "Konto aktiviert."));
  }

  updateAccessWindow(selected: AccountSelection, event: SubmitEvent, start: string, end: string, minutes: string): void {
    event.preventDefault();
    const user = selected.item.adminUser;
    const from = this.editedDateTime(start, user.validFrom);
    const to = this.editedDateTime(end, user.validTo);
    if (from === undefined || to === undefined) {
      this.problem.set("Geben Sie ein gültiges Datum und eine gültige Uhrzeit ein.");
      return;
    }
    if (from && to && Date.parse(from) > Date.parse(to)) {
      this.problem.set("Der Beginn muss vor oder am Ende des Zugangsfensters liegen.");
      return;
    }
    void this.perform(scope => this.updateAccount(scope, selected, { validFrom: from, validTo: to,
      validForMinutes: minutes ? Number(minutes) : null }, {
      title: "Zugangsfenster ändern",
      message: `${user.username}\n${scope.workspace.label}\nAktive Sitzungen können enden oder gekürzt werden.`,
      confirmLabel: "Ändern", tone: "primary"
    }, "Zugangsfenster gespeichert."));
  }

  resetPassword(selected: AccountSelection, event: SubmitEvent, passwordField: HTMLInputElement,
    confirmationField: HTMLInputElement): void {
    event.preventDefault();
    const password = passwordField.value;
    if (getAdminPasswordPolicyViolation(password, this.shell.effectiveAdminPasswordPolicy)) {
      this.problem.set("Das neue Kennwort erfüllt die Kennwortvorgaben nicht.");
      return;
    }
    if (password !== confirmationField.value) {
      this.problem.set("Die Eingaben für das neue Kennwort stimmen nicht überein.");
      return;
    }
    passwordField.value = "";
    confirmationField.value = "";
    void this.perform(async scope => {
      if (!this.ownsSelection(scope, selected)) return;
      const { username, adminUserId } = selected.item.adminUser;
      const confirmed = await this.confirm(scope, { title: "Kennwort zurücksetzen",
        message: `${username}\n${scope.workspace.label}\nBeim nächsten Anmelden muss das Kennwort geändert werden.`,
        confirmLabel: "Zurücksetzen" });
      if (!confirmed || !this.ownsSelection(scope, selected)) return;
      const request: ResetAdminUserPasswordRequest = { password };
      const path = resolveRoutePath(this.admin.resetPassword, { adminUserId });
      const item = await this.request<ResetAdminUserPasswordResponse>(scope, "POST", path, request, selected.lifetime.signal);
      this.reconcileAccount(scope, selected, item, "Kennwort zurückgesetzt.");
    });
  }

  deleteAccount(selected: AccountSelection): void {
    void this.perform(async scope => {
      if (!this.ownsSelection(scope, selected)) return;
      const { username, adminUserId } = selected.item.adminUser;
      const title = "Konto endgültig löschen";
      const message = `${username} im Arbeitsbereich „${scope.workspace.label}“. Zugehörige Rollen und Sitzungen werden ebenfalls gelöscht.`;
      const confirmLabel = "Konto löschen";
      let deleted = false;
      await this.confirm(scope, { title, message, confirmLabel, originalPasswordDialog: { title, message, confirmLabel },
        passwordSubmit: async confirmationPassword => {
          if (!this.ownsSelection(scope, selected)) return null;
          const request: DeleteAdminUserRequest = { confirmationPassword };
          const path = resolveRoutePath(this.admin.deleteUser, { adminUserId });
          try {
            const result = await this.request<DeleteAdminUserResponse>(scope, "DELETE", path, request, selected.lifetime.signal);
            deleted = result.adminUserId === adminUserId;
          } catch (error) {
            if (!this.ownsSelection(scope, selected)) return null;
            if (this.api.isApiError(error) && error.error === "admin_password_confirmation_invalid") {
              return "Incorrect current administrator password. Please try again.";
            }
            this.fail(error);
          }
          return null;
        } });
      if (!deleted || !this.ownsSelection(scope, selected)) return;
      this.users.update(items => items.filter(candidate => candidate !== selected.item));
      this.clearSelection();
      this.message.set("Konto endgültig gelöscht.");
    });
  }

  assign(selected: AccountSelection, event: SubmitEvent, groupKey: string, accessMode: string): void {
    event.preventDefault();
    const choice = this.addedRole();
    void this.perform(async scope => {
      const role = this.roleRequest(scope, choice, groupKey, accessMode);
      if (!role || !this.ownsSelection(scope, selected)) return;
      const user = selected.item.adminUser;
      const confirmed = await this.confirm(scope, { title: "Rolle zuweisen",
        message: `${user.username}\n${scope.workspace.label}\n${this.roleLabels[choice]}`,
        confirmLabel: "Zuweisen", tone: "primary" });
      if (!confirmed || !this.ownsSelection(scope, selected)) return;
      await this.request(scope, "POST", resolveRoutePath(this.admin.assignRole, { adminUserId: user.adminUserId }),
        role, selected.lifetime.signal);
      if (!this.ownsSelection(scope, selected)) return;
      await this.loadUsers(scope);
      if (this.owns(scope)) this.message.set("Rolle zugewiesen.");
    });
  }

  revokeRole(selected: AccountSelection, role: PublicAdminRoleAssignment): void {
    void this.perform(async scope => {
      if (!this.ownsSelection(scope, selected) || !selected.item.roleAssignments.includes(role) || !this.includesRole(scope, role)) return;
      const user = selected.item.adminUser;
      const confirmed = await this.confirm(scope, { title: "Rolle entziehen",
        message: `${user.username}\n${scope.workspace.label}\n${this.roleLabels[role.role]}`, confirmLabel: "Entziehen" });
      if (!confirmed || !this.ownsSelection(scope, selected)) return;
      await this.request(scope, "DELETE", resolveRoutePath(this.admin.revokeRole,
        { adminUserId: user.adminUserId, roleAssignmentId: role.roleAssignmentId }), {}, selected.lifetime.signal);
      if (!this.ownsSelection(scope, selected)) return;
      await this.loadUsers(scope);
      if (this.owns(scope)) this.message.set("Rolle entzogen.");
    });
  }

  revokeSession(selected: AccountSelection, item: AdminSessionDirectoryItem): void {
    void this.perform(async scope => {
      if (!this.ownsSelection(scope, selected) || !this.sessions().includes(item) || item.status !== "active") return;
      const confirmed = await this.confirm(scope, { title: "Sitzung widerrufen",
        message: `${selected.item.adminUser.username}\nSitzung vom ${this.sessionDate(item.adminSession.createdAt)}`,
        confirmLabel: "Widerrufen" });
      if (!confirmed || !this.ownsSelection(scope, selected)) return;
      await this.request(scope, "DELETE", resolveRoutePath(this.admin.revokeSession,
        { adminSessionId: item.adminSession.adminSessionId }), undefined, selected.lifetime.signal);
      if (!this.ownsSelection(scope, selected)) return;
      await this.loadSessions(scope, selected);
      if (this.ownsSelection(scope, selected)) this.message.set("Sitzung widerrufen.");
    });
  }
}

import {
  afterNextRender, ChangeDetectionStrategy, Component, computed, effect, ElementRef,
  inject, Injector, signal, untracked, viewChild
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { MatButton } from "@angular/material/button";
import { MatFormField, MatLabel } from "@angular/material/form-field";
import { MatInput } from "@angular/material/input";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { map } from "rxjs";
import {
  productionApiRoutes, resolveRoutePath, type AdminRoleAssignmentRequest, type AdminUserDirectoryItem,
  type CreateAdminUserRequest, type ListAdminUsersResponse
} from "@testcenter-rewrite-app/contracts";

import { ConfirmationDialogService } from "./confirmation-dialog.service";
import type { DelegatedTenantScope } from "./native-tenant-administration-route";
import { OriginalOverlayStylesComponent } from "./original-overlay-styles.component";
import { OriginalWorkspaceOperatorHeaderComponent } from "./original-workspace-operator-header.component";
import { RewriteAppApiService } from "./rewrite-app-api.service";
import { RewriteAppShellRequestService } from "./rewrite-app-shell-request.service";
import { RewriteAppUiStateService } from "./rewrite-app-ui-state.service";

type TenantOwner = { scope: DelegatedTenantScope; lifetime: AbortController };

@Component({
  selector: "app-native-tenant-administration",
  imports: [MatButton, MatFormField, MatLabel, MatInput, RouterLink, OriginalOverlayStylesComponent,
    OriginalWorkspaceOperatorHeaderComponent],
  template: `
    <app-original-overlay-styles />
    <app-original-workspace-operator-header headerId="tenantAdministrationHeader" title="Rollen verwalten" />
    @if (active(); as owner) {
      <main class="directory" [attr.aria-busy]="busy()">
        <a matButton routerLink="/operator-start" [queryParams]="{ui:'original'}">Zurück zur Auswahl</a>
        <h2>{{ owner.scope.tenant.label }}</h2>
        @if (problem()) { <p class="problem" role="alert">{{ problem() }}</p> }
        <p role="status">{{ message() }}</p>
        <div class="columns">
          <section aria-labelledby="createTenantUser">
            <h3 id="createTenantUser">Konto mit Mandantenrolle anlegen</h3>
            <form (submit)="create($event, username, password)" autocomplete="off">
              <mat-form-field>
                <mat-label>Anmeldename</mat-label>
                <input matInput #username required autocomplete="off" />
              </mat-form-field>
              <mat-form-field>
                <mat-label>Startkennwort</mat-label>
                <input matInput #password type="password" required autocomplete="new-password" />
              </mat-form-field>
              <button matButton="filled" type="submit" [disabled]="busy()" data-cy="tenant-admin-create">
                Konto anlegen
              </button>
            </form>
          </section>
          <section aria-labelledby="tenantUsers">
            <h3 id="tenantUsers" #accountHeading tabindex="-1">Konten</h3>
            <form class="row" (submit)="search($event, name.value)">
              <mat-form-field>
                <mat-label>Anmeldename suchen</mat-label>
                <input matInput #name type="search" [value]="usernameFilter()" />
              </mat-form-field>
              <button matButton="tonal" type="submit" [disabled]="busy()">Suchen</button>
            </form>
            @if (loaded()) {
              <ul>
                @for (user of users(); track user.adminUser.adminUserId) {
                  <li class="row" [attr.data-cy]="'tenant-admin-user-' + user.adminUser.username">
                    <span>{{ user.adminUser.username }}</span>
                    @let role = tenantRole(owner, user);
                    <button matButton type="button" [disabled]="busy()" (click)="changeRole(user, role ? role.roleAssignmentId : undefined)"
                      [attr.data-tenant-role-user]="user.adminUser.adminUserId"
                      [attr.aria-label]="(role ? 'Mandantenrolle entziehen: ' : 'Mandantenrolle zuweisen: ') + user.adminUser.username">
                      {{ role ? 'Rolle entziehen' : 'Rolle zuweisen' }}
                    </button>
                  </li>
                } @empty {
                  <li>Keine passenden Konten verfügbar.</li>
                }
              </ul>
            }
          </section>
        </div>
      </main>
    }
  `,
  styleUrls: ["./original-login-theme.scss", "./native-delegated-administration.component.css"],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class NativeTenantAdministrationComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly state = inject(RewriteAppUiStateService);
  private readonly api = inject(RewriteAppApiService);
  private readonly requests = inject(RewriteAppShellRequestService);
  private readonly confirmation = inject(ConfirmationDialogService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly accountHeading = viewChild<ElementRef<HTMLElement>>("accountHeading");
  private readonly admin = productionApiRoutes.admin;
  private readonly resolved = toSignal(this.route.data.pipe(map(data => data["delegation"] as DelegatedTenantScope)));
  private readonly owner = signal<TenantOwner | null>(null);
  readonly active = computed(() => {
    const owner = this.owner();
    return owner && this.owns(owner) ? owner : null;
  });
  readonly users = signal<AdminUserDirectoryItem[]>([]);
  readonly usernameFilter = signal("");
  readonly loaded = signal(false);
  readonly busy = signal(false);
  readonly message = signal("");
  readonly problem = signal("");

  constructor() {
    effect(onCleanup => {
      const scope = this.resolved();
      const generation = this.state.adminSessionOwnerGeneration();
      if (!scope || scope.generation !== generation || scope.token !== this.state.ops.adminSessionToken.trim()) return;
      const owner = { scope, lifetime: new AbortController() };
      onCleanup(() => owner.lifetime.abort());
      untracked(() => {
        this.owner.set(owner);
        this.users.set([]);
        this.usernameFilter.set("");
        this.loaded.set(false);
        this.busy.set(false);
        void this.perform(current => this.loadUsers(current));
      });
    });
  }

  private owns({ scope, lifetime }: TenantOwner): boolean {
    return !lifetime.signal.aborted && this.resolved() === scope &&
      scope.generation === this.state.adminSessionOwnerGeneration() &&
      scope.token === this.state.ops.adminSessionToken.trim();
  }

  private request<T>(owner: TenantOwner, method: string, url: string, body?: unknown): Promise<T> {
    if (!this.owns(owner)) throw new DOMException("Scope ended", "AbortError");
    return this.requests.request<T>("Delegated tenant administration", method, url, body, {
      quiet: true,
      headers: { authorization: `Bearer ${owner.scope.token}` },
      signal: owner.lifetime.signal,
      onAdminSessionRejected: () => { void this.router.navigateByUrl("/ops?ui=original", { replaceUrl: true }); }
    });
  }

  private async perform(task: (owner: TenantOwner) => Promise<void>): Promise<void> {
    const owner = this.active();
    if (!owner || this.busy()) return;
    this.busy.set(true);
    this.message.set("");
    this.problem.set("");
    try {
      await task(owner);
    } catch (error) {
      if (this.owns(owner)) this.problem.set(this.api.isApiError(error) && error.statusCode === 403
        ? "Die Aktion ist für dieses Konto oder diesen Mandanten nicht erlaubt."
        : "Die Aktion konnte nicht abgeschlossen werden. Bitte laden Sie die Konten erneut.");
    } finally {
      if (this.owns(owner)) this.busy.set(false);
    }
  }

  private async loadUsers(owner: TenantOwner): Promise<void> {
    const query = new URLSearchParams({ tenantKey: owner.scope.tenant.tenantKey, limit: "500" });
    if (this.usernameFilter()) query.set("username", this.usernameFilter());
    const result = await this.request<ListAdminUsersResponse>(owner, "GET", this.admin.listUsers + "?" + query);
    if (!this.owns(owner)) return;
    this.users.set(result.items.filter(item => item.adminUser.adminUserId !== owner.scope.adminUserId &&
      item.roleAssignments.length > 0 && item.roleAssignments.every(role =>
        role.tenantId === owner.scope.tenant.tenantId && role.role !== "platform_admin")));
    this.loaded.set(true);
  }

  search(event: SubmitEvent, username: string): void {
    event.preventDefault();
    void this.perform(owner => {
      this.usernameFilter.set(username.trim());
      this.loaded.set(false);
      this.users.set([]);
      return this.loadUsers(owner);
    });
  }

  tenantRole({ scope }: TenantOwner, user: AdminUserDirectoryItem) {
    return user.roleAssignments.find(role => role.role === "tenant_admin" && role.tenantId === scope.tenant.tenantId &&
      role.workspaceId === null && role.groupKey === null);
  }

  private assignment(owner: TenantOwner): AdminRoleAssignmentRequest {
    return { role: "tenant_admin", tenantKey: owner.scope.tenant.tenantKey };
  }

  private restoreAccountFocus(owner: TenantOwner, adminUserId: string): void {
    afterNextRender(() => {
      if (!this.owns(owner)) return;
      const doc = this.host.ownerDocument;
      const trigger = this.host.querySelector<HTMLButtonElement>(`[data-tenant-role-user="${CSS.escape(adminUserId)}"]`);
      if (doc.activeElement !== doc.body && doc.activeElement !== trigger) return;
      (trigger ?? this.accountHeading()?.nativeElement)?.focus();
    }, { injector: this.injector });
  }

  create(event: SubmitEvent, usernameField: HTMLInputElement, passwordField: HTMLInputElement): void {
    event.preventDefault();
    const username = usernameField.value.trim();
    const password = passwordField.value;
    if (!username || !password || this.busy()) return;
    passwordField.value = "";
    void this.perform(async owner => {
      const request: CreateAdminUserRequest = { username, password, roleAssignments: [this.assignment(owner)] };
      await this.request(owner, "POST", this.admin.createUser, request);
      if (!this.owns(owner)) return;
      usernameField.value = "";
      this.usernameFilter.set("");
      await this.loadUsers(owner);
      if (this.owns(owner)) this.message.set("Konto mit Mandantenrolle angelegt.");
    });
  }

  changeRole(user: AdminUserDirectoryItem, roleAssignmentId?: string): void {
    void this.perform(async owner => {
      if (!this.users().includes(user) || this.tenantRole(owner, user)?.roleAssignmentId !== roleAssignmentId) return;
      const adminUserId = user.adminUser.adminUserId;
      const revoking = roleAssignmentId !== undefined;
      const pending = this.confirmation.confirm({
        title: revoking ? "Mandantenrolle entziehen" : "Mandantenrolle zuweisen",
        message: `${user.adminUser.username}\n${owner.scope.tenant.label}`,
        confirmLabel: revoking ? "Entziehen" : "Zuweisen",
        cancelLabel: "Abbrechen",
        tone: revoking ? "danger" : "primary",
        presentation: "original-delegated-administration"
      });
      const dialogId = this.confirmation.dialog()?.requestId;
      const cancel = () => {
        if (this.confirmation.dialog()?.requestId === dialogId) this.confirmation.resolve(false);
      };
      owner.lifetime.signal.addEventListener("abort", cancel, { once: true });
      try {
        if (!await pending || !this.owns(owner)) return;
        if (revoking) {
          await this.request(owner, "DELETE", resolveRoutePath(this.admin.revokeRole, { adminUserId, roleAssignmentId }), {});
        } else {
          await this.request(owner, "POST", resolveRoutePath(this.admin.assignRole, { adminUserId }), this.assignment(owner));
        }
        if (!this.owns(owner)) return;
        await this.loadUsers(owner);
        if (this.owns(owner)) this.message.set(revoking ? "Mandantenrolle entzogen." : "Mandantenrolle zugewiesen.");
      } finally {
        owner.lifetime.signal.removeEventListener("abort", cancel);
        if (this.owns(owner)) this.restoreAccountFocus(owner, adminUserId);
      }
    });
  }
}

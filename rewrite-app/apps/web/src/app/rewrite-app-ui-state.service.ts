import { Injectable, signal } from "@angular/core";

import type { ApiErrorLike } from "./rewrite-app-api.service";
import {
  DEFAULT_SOURCE_DOCUMENT,
  createInitialSummaryCards,
  type AppView
} from "./rewrite-app-shell.types";
import {
  createInitialShellContentState,
  createInitialShellFeedbackState,
  createInitialShellOpsState,
  createInitialShellRuntimeState,
  createInitialShellWorkspaceState
} from "./rewrite-app-shell.state";

@Injectable({ providedIn: "root" })
export class RewriteAppUiStateService {
  readonly renderVersion = signal(0);
  readonly adminSessionActive = signal(false);
  private readonly adminSessionGeneration = signal(0);
  readonly adminSessionOwnerGeneration = this.adminSessionGeneration.asReadonly();
  private adminSessionOwnerToken = "";
  private readonly confirmedDeletions = new Set<Promise<unknown>>();
  private readonly deletionWaiters = new Set<() => void>();
  private readonly originalAccountRightsVisible = signal(false);
  readonly showOriginalAccountRights = this.originalAccountRightsVisible.asReadonly();
  readonly responseMeta = signal("Idle");
  readonly lastResponse = signal("No request sent yet.");
  readonly activeRequestLabel = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);
  readonly lastApiError = signal<ApiErrorLike | null>(null);

  readonly feedback = createInitialShellFeedbackState(createInitialSummaryCards);
  readonly workspace = createInitialShellWorkspaceState();
  readonly content = createInitialShellContentState(DEFAULT_SOURCE_DOCUMENT);
  readonly ops = createInitialShellOpsState();
  readonly runtime = createInitialShellRuntimeState();

  activeView: AppView = "home";
  showRawDebug = false;
  autoRefreshHandle: number | null = null;
  autoRefreshInFlight = false;
  foregroundRequestDepth = 0;

  setAdminSessionToken(value: string): void {
    this.ops.adminSessionToken = value;
    this.updateAdminSessionOwner();
    const active = value.trim() !== "";
    this.adminSessionActive.set(active);
    if (!active) {
      this.originalAccountRightsVisible.set(false);
    }
  }

  publishOriginalAccountRights(): void {
    this.originalAccountRightsVisible.set(this.adminSessionActive());
  }

  syncAdminSessionToken(): void {
    this.updateAdminSessionOwner();
    this.adminSessionActive.set(this.ops.adminSessionToken.trim() !== "");
    this.originalAccountRightsVisible.set(false);
  }

  // A workspace tab can be destroyed on the way to the starter. Keep
  // only the requests already submitted by this operator, never a token,
  // a pending confirmation, the catalogue refresh or an automatic retry.
  trackConfirmedDeletion<T>(request: Promise<T>): Promise<T> {
    this.confirmedDeletions.add(request);
    return request.finally(() => {
      if (this.confirmedDeletions.delete(request) && !this.confirmedDeletions.size) {
        this.releaseDeletionWaiters();
      }
    });
  }

  waitForConfirmedDeletions(): Promise<void> | undefined {
    if (!this.confirmedDeletions.size) return;
    return new Promise(resolve => {
      const finish = () => {
        clearTimeout(timer);
        this.deletionWaiters.delete(finish);
        resolve();
      };
      // A stalled connection must not keep an operator signed in indefinitely.
      const timer = setTimeout(finish, 10_000);
      this.deletionWaiters.add(finish);
    });
  }

  private releaseDeletionWaiters(): void {
    for (const finish of this.deletionWaiters) finish();
  }

  private updateAdminSessionOwner(): void {
    const token = this.ops.adminSessionToken;
    if (token === this.adminSessionOwnerToken) return;
    this.confirmedDeletions.clear();
    this.releaseDeletionWaiters();
    this.adminSessionOwnerToken = token;
    this.adminSessionGeneration.update(generation => generation + 1);
  }
}

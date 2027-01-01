import type { RewriteAppOpsService } from "./rewrite-app-ops.service";
import type { RewriteAppViewStateService } from "./rewrite-app-view-state.service";

type OriginalAdminSignIn = {
  session: Pick<RewriteAppOpsService, "signInAdmin">;
  actions: Pick<RewriteAppViewStateService, "runActionAsync">;
  clearBatches(): void;
  loadAllowedAssets(): Promise<void>;
  refresh(): void;
};

/** The form owns its busy state through navigation. The session service
 * applies the authentication result, permissions and session token. */
export async function signInOriginalAdmin(login: OriginalAdminSignIn): Promise<void> {
  login.clearBatches();
  try {
    // Whitespace can pass form validation. Propagate structured failures to
    // this form instead of treating a rejected credential as a completed login.
    await login.session.signInAdmin();
    // A follow-up read has its own error handling. Failure here cannot undo
    // an acknowledged login or trigger another credential submission.
    await login.actions.runActionAsync(login.loadAllowedAssets);
  } finally {
    login.refresh();
  }
}

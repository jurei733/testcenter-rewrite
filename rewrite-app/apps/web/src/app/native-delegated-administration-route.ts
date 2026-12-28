import { Injector, inject } from "@angular/core";
import { RedirectCommand, Router, type ResolveFn } from "@angular/router";
import { resolveOperatorAccessMode } from "@testcenter-rewrite-app/contracts/operator-access";
import type { DelegatedAdminWorkspaceChoice } from "@testcenter-rewrite-app/contracts";

import { RewriteAppApiService } from "./rewrite-app-api.service";
import { RewriteAppUiStateService } from "./rewrite-app-ui-state.service";

export type DelegatedWorkspaceScope = {
  token: string;
  generation: number;
  adminUserId: string;
  workspace: DelegatedAdminWorkspaceChoice;
};

export const resolveDelegatedWorkspace: ResolveFn<DelegatedWorkspaceScope> = async (route, navigation) => {
  const injector = inject(Injector);
  const api = inject(RewriteAppApiService);
  const router = inject(Router);
  const state = inject(RewriteAppUiStateService);
  const token = state.ops.adminSessionToken.trim();
  const generation = state.adminSessionOwnerGeneration();
  const workspaceId = route.paramMap.get("workspaceId");
  const current = () => token === state.ops.adminSessionToken.trim() && generation === state.adminSessionOwnerGeneration();
  const redirect = (path: string) => new RedirectCommand(router.parseUrl(path), { replaceUrl: true });
  const signIn = new RedirectCommand(router.createUrlTree(["/ops"], {
    queryParams: { ui: "original", ...(token ? { legacyLogin: "1" } : {}), returnUrl: navigation.url }
  }), { replaceUrl: true });
  if (!token) return signIn;
  try {
    const { RewriteAppOpsService } = await import("./rewrite-app-ops.service");
    const session = await injector.get(RewriteAppOpsService).refreshAdminSession({
      publishOriginalRights: true, includeDelegatedWorkspaceChoices: true
    });
    if (!session || !current()) return signIn;
    if (session.roleAssignments.some(role => role.role === "platform_admin")) return redirect("/ops?ui=original");
    const mode = resolveOperatorAccessMode(session.roleAssignments);
    if (mode === "group_monitor" || mode === "study_monitor") return redirect("/native-start/starter");
    if (mode === "system_check") return redirect("/r/check-starter");
    const workspace = session.delegatedWorkspaceChoices?.find(choice => choice.workspaceId === workspaceId);
    if (!workspace) return redirect("/operator-start?ui=original");
    return { token, generation, adminUserId: session.adminUser.adminUserId, workspace };
  } catch (error) {
    return !current() || api.isApiError(error) && error.statusCode === 401
      ? signIn : redirect("/operator-start?ui=original");
  }
};

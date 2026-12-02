import { Injector, inject } from "@angular/core";
import { RedirectCommand, Router, type ResolveFn } from "@angular/router";
import type { DelegatedAdminTenantChoice } from "@testcenter-rewrite-app/contracts";

import { RewriteAppApiService } from "./rewrite-app-api.service";
import { RewriteAppUiStateService } from "./rewrite-app-ui-state.service";

export type DelegatedTenantScope = {
  token: string;
  generation: number;
  adminUserId: string;
  tenant: DelegatedAdminTenantChoice;
};

export const resolveDelegatedTenant: ResolveFn<DelegatedTenantScope> = async (route, navigation) => {
  const injector = inject(Injector);
  const api = inject(RewriteAppApiService);
  const router = inject(Router);
  const state = inject(RewriteAppUiStateService);
  const token = state.ops.adminSessionToken.trim();
  const generation = state.adminSessionOwnerGeneration();
  const redirect = (path: string) => new RedirectCommand(router.parseUrl(path), { replaceUrl: true });
  const signIn = new RedirectCommand(router.createUrlTree(["/ops"], {
    queryParams: { ui: "original", ...(token ? { legacyLogin: "1" } : {}), returnUrl: navigation.url }
  }), { replaceUrl: true });
  if (!token) return signIn;
  const current = () => token === state.ops.adminSessionToken.trim() && generation === state.adminSessionOwnerGeneration();
  const starter = () => redirect("/operator-start?ui=original");
  try {
    const { RewriteAppOpsService } = await import("./rewrite-app-ops.service");
    const session = await injector.get(RewriteAppOpsService).refreshAdminSession({
      publishOriginalRights: true, includeDelegatedTenantChoices: true, onAdminSessionRejected: () => undefined
    });
    if (!session || !current()) return signIn;
    if (session.roleAssignments.some(role => role.role === "platform_admin")) return redirect("/ops?ui=original");
    const tenant = session.delegatedTenantChoices?.find(choice => choice.tenantId === route.paramMap.get("tenantId"));
    return tenant ? { token, generation, adminUserId: session.adminUser.adminUserId, tenant } : starter();
  } catch (error) {
    return !current() || api.isApiError(error) && error.statusCode === 401 ? signIn : starter();
  }
};

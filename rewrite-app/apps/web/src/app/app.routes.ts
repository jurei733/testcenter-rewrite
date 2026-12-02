import type { Routes } from "@angular/router";
import type { NativeSystemCheckEntryComponent } from "./native-system-check/native-system-check-entry.component";
import {Injector,inject} from '@angular/core';

import {
  requireOriginalOpsActor,
  requireAdministrativeOperator,
  requireOriginalWorkspaceSession,
  requireOriginalNumericWorkspaceActor,
  requireOriginalPasswordStarter,
  requireOriginalStarterRejection,
  resolveLegacyStarterBookmark,
  resolveLegacySuperadminBookmark
} from "./rewrite-app-admin-route.guard";
import { matchOriginalNumericWorkspace, resolveOriginalNumericWorkspace } from "./original-workspace-browser-route";
import { gateAttachmentManager, gateAttachmentOverview, gateLegacyGroupMonitorBookmark, gateStudyMonitor, resolveLegacyAttachmentCapture } from "./native-monitor/native-session-route.guard";

import { resolveDelegatedWorkspace } from "./native-delegated-administration-route";
import { resolveDelegatedTenant } from "./native-tenant-administration-route";

const operatorRoutes: Routes = [
  {
    path: "operator-start/accounts/:workspaceId/activity",
    canActivate: [requireOriginalWorkspaceSession],
    loadComponent: () => import("./native-delegated-activity.component")
      .then(module => module.NativeDelegatedActivityComponent),
    resolve: { delegation: resolveDelegatedWorkspace }
  },
  {
    path: "operator-start/tenant-accounts/:tenantId",
    canActivate: [requireAdministrativeOperator, requireOriginalWorkspaceSession],
    loadComponent: () => import("./native-tenant-administration.component")
      .then(module => module.NativeTenantAdministrationComponent),
    resolve: { delegation: resolveDelegatedTenant }
  },
  {
    path: "operator-start/accounts/:workspaceId",
    canActivate: [requireOriginalWorkspaceSession],
    loadComponent: () => import("./native-delegated-administration.component")
      .then(module => module.NativeDelegatedAdministrationComponent),
    resolve: { delegation: resolveDelegatedWorkspace }
  },
  {
    path: "operator-start",
    loadComponent: () =>
      import("./original-operator-starter.component").then(
        module => module.OriginalOperatorStarterComponent
      ),
    canActivate: [requireAdministrativeOperator, requireOriginalWorkspaceSession]
  },
  {
    matcher: matchOriginalNumericWorkspace,
    loadComponent: () => import("./original-numeric-workspace.component").then(module => module.OriginalNumericWorkspaceComponent),
    canActivate: [requireOriginalNumericWorkspaceActor, requireOriginalWorkspaceSession],
    resolve: { originalWorkspace: resolveOriginalNumericWorkspace }
  },
  {path: "superadmin", children: [
    {path: "", pathMatch: "full", canActivate: [resolveLegacySuperadminBookmark], children: []},
    {path: ":section", pathMatch: "full", canActivate: [resolveLegacySuperadminBookmark], children: []},
    {path: "**", canActivate: [resolveLegacySuperadminBookmark], data: {fallbackSection: true}, children: []}
  ]},
  {
    path: "ops",
    loadComponent: () =>
      import("./ops-view.component").then(module => module.OpsViewComponent),
    canActivate: [requireOriginalOpsActor],
    runGuardsAndResolvers: "paramsOrQueryParamsChange"
  }
];

const publicNotices = ["legal-notice", "privacy", "accessibility"];
const formerViewDestinations = {
  home: "native-start/dispatch",
  participant: "native-start/dispatch",
  "system-check": "r/check-starter",
  workspace: "operator-start",
  content: "operator-start",
  runtime: "native-start/starter"
};

const participantEntry = () => import('./native-participant/native-participant-entry.component')
  .then(module => module.NativeParticipantEntryComponent);
const nativeInfoPage = () => import('./native-public-info-page.component').then(module => module.NativePublicInfoPageComponent);

export const appRoutes: Routes = [
  {path: "", pathMatch: "full", redirectTo: "native-start/dispatch"},
  ...Object.entries(formerViewDestinations).map(([path, redirectTo]) => ({path, pathMatch: "full", redirectTo} as const)),
  ...publicNotices.flatMap(notice => [
    {path: notice, pathMatch: "full", redirectTo: "native-info/" + notice} as const,
    {path: "native-info/" + notice, loadComponent: nativeInfoPage, data: {notice}}
  ]),
  {path:'r/check-starter',pathMatch:'full',loadComponent:()=>import('./native-system-check/native-system-check-starter.component').then(module=>module.NativeSystemCheckStarterComponent)},
  {
    path: 'check/:workspaceId/:checkName/:step',
    loadComponent: () => import('./native-system-check/native-system-check-entry.component').then(module => module.NativeSystemCheckEntryComponent),
    runGuardsAndResolvers: 'pathParamsChange',
    canDeactivate: [(component: NativeSystemCheckEntryComponent, _route, _state, next) => component.context.canLeaveFor(next.url)]
  },
  {path:'check/:workspaceId/:checkName',pathMatch:'full',redirectTo:'check/:workspaceId/:checkName/w'},
  {path:'native-start/direct',loadComponent:participantEntry,data:{directLogin:true}},
  {path:'native-start/login',loadComponent:participantEntry,data:{explicitLogin:true}},
  {path:'native-start/not-found',loadComponent:participantEntry,data:{notFound:true}},
  {path:'native-start/bookmarked-starter',canActivate:[resolveLegacyStarterBookmark],children:[]},
  {path:'native-start/rejected-starter',canActivate:[requireOriginalStarterRejection],loadComponent:()=>
    import('./native-participant/original-starter-session-rejected.component').then(module=>module.OriginalStarterSessionRejectedComponent)},
  {path:'native-start/starter',loadComponent:participantEntry,data:{legacyEntry:'starter'}},
  {path:'native-start/dispatch',loadComponent:participantEntry,data:{legacyEntry:'dispatch'}},
  {path:'native-start',loadComponent:participantEntry},
  {path:'native-test',loadChildren:()=>import('./native-participant/native-routes').then(module=>module.nativeParticipantRoutes)},
  {path:'study-monitor/:workspace',canActivate:[gateStudyMonitor],loadComponent:()=>
    import('./native-monitor/native-study-monitor.component').then(module=>module.NativeStudyMonitorComponent)},
  {path:"attachment-capture",pathMatch:"full",canActivate:[resolveLegacyAttachmentCapture],children:[]},
  {path:'attachment-manager/:group',loadComponent:()=>
    import('./native-monitor/native-attachment-entry.component').then(module=>module.NativeAttachmentEntryComponent),children:[
      {path:'',pathMatch:'full',redirectTo:'attachment-overview'},
      {path:'attachment-overview',canActivate:[gateAttachmentOverview],loadComponent:()=>
        import('./native-monitor/native-attachment-overview.component').then(module=>module.NativeAttachmentOverviewComponent)},
      {path:'capture-image',canActivate:[gateAttachmentManager],loadComponent:()=>import('./native-monitor/native-attachment-capture.component')
        .then(module=>module.NativeAttachmentCaptureComponent)}
    ]},
  {path:'group-monitor',canActivate:[gateLegacyGroupMonitorBookmark],
    loadComponent:()=>import('./native-monitor/native-monitor-entry.component').then(module=>module.NativeMonitorEntryComponent),
    loadChildren:()=>import('./native-monitor/group-monitor/group-monitor.routes').then(module=>module.groupMonitorRoutes)
  },
  {path:"",canActivate:[async()=>{
    const injector=inject(Injector);
    const {AppShellFacade}=await import('./app-shell.facade');
    injector.get(AppShellFacade).init();
    return true;
  }],canActivateChild:[requireOriginalPasswordStarter],loadComponent:()=>import("./app.component").then(module=>module.AppComponent),children:operatorRoutes},
  {path: "**", redirectTo: "native-start/not-found"}
];

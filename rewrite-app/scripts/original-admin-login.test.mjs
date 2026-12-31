import assert from "node:assert/strict";
import { test } from "node:test";
import "@angular/compiler";
import {Injector, runInInjectionContext} from "@angular/core";
import {ActivatedRoute, Router} from "@angular/router";
import {loadWebModule} from "./test-web-module.mjs";

const web = new URL("../apps/web/src/app/", import.meta.url);
const {OriginalAdminLoginComponent} = await loadWebModule(web, "original-admin-login.component");
const {OpsViewComponent} = await loadWebModule(web, "ops-view.component");
const {OpsViewFacade} = await loadWebModule(web, "ops-view.facade");
const {RewriteAppViewStateService} = await loadWebModule(web, "rewrite-app-view-state.service");
const {ApplicationSettingsService} = await loadWebModule(web, "application-settings.service");
const {RewriteAppApiService} = await loadWebModule(web, "rewrite-app-api.service");

const deferred = () => { let resolve,reject; const promise = new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject}; };
const withLogin = async action => {
  const view = {ops: {adminUsername: "", adminPassword: ""}, proofOfWorkBusy: false};
  const titleCalls = [];
  const router = {};
  const route = {snapshot: {queryParamMap: new Map()}};
  const injector = Injector.create({providers: [
    {provide: OpsViewFacade, useValue: view},
    {provide: ActivatedRoute, useValue: route},
    {provide: Router, useValue: router},
    {provide: RewriteAppApiService, useValue: {isApiError: e => typeof e?.error === "string"}},
    {provide: ApplicationSettingsService, useValue: {
      claimTabSubtitle(title) {
        titleCalls.push(["claim", title]);
        return () => titleCalls.push(["release", title]);
      }
    }}
  ]});
  const component = runInInjectionContext(injector, () => new OriginalAdminLoginComponent());
  const host = runInInjectionContext(injector, () => new OpsViewComponent());
  const fill = (name="owned.admin",pw="owned-private-password") => component.form.reset({name,pw});
  try { await action({component, view, fill, titleCalls, host, router, route}); }
  finally { if (!component.destroyed) component.ngOnDestroy(); injector.destroy(); }
  return titleCalls;
};

test("the native admin form claims and releases its tab subtitle",async()=>{
  const titleCalls = await withLogin(({titleCalls})=>{
    assert.deepEqual(titleCalls,[["claim","Anmelden"]]);
  });
  assert.deepEqual(titleCalls,[["claim","Anmelden"],["release","Anmelden"]]);
});

test("Original administrator gate requires the actual three-character form and a password",async()=>{
  await withLogin(async({component,fill,view})=>{
    let calls=0;component.authenticate=async()=>{calls++;};
    fill("ab");await component.submit();fill("owned.admin","");await component.submit();
    fill();view.proofOfWorkBusy=true;await component.submit();assert.equal(calls,0);
    view.proofOfWorkBusy=false;await component.submit();assert.equal(calls,1);
    assert.equal(component.form.controls.pw.value,"");assert.equal(view.ops.adminPassword,"");
    assert.equal(view.ops.adminUsername,"owned.admin");
  });
});
test("a pending login cannot duplicate its authorized callback or change its Caps Lock feedback",async()=>{
  await withLogin(async({component,fill,view})=>{
    const pending=deferred();let calls=0;component.authenticate=()=>{calls++;return pending.promise;};fill();
    const first=component.submit();await component.submit();
    component.passwordKeyUp({getModifierState:()=>true});assert.equal(component.problem(),"");
    assert.equal(component.busy(),true);assert.equal(calls,1);assert.equal(view.ops.adminPassword,"owned-private-password");
    pending.resolve();await first;assert.equal(component.busy(),false);assert.equal(view.ops.adminPassword,"");
  });
});
test("unavailable HTTPS protection rejects a direct Original admin submit before copying credentials",async()=>{
  await withLogin(async({component,fill,view})=>{
    let calls=0;component.authenticate=async()=>{calls++;};fill();view.adminSignInProtectionUnavailable=true;
    await component.submit();assert.equal(calls,0);assert.equal(component.busy(),false);
    assert.equal(view.ops.adminPassword,"");assert.equal(view.ops.adminUsername,"");
    view.adminSignInProtectionUnavailable=false;await component.submit();assert.equal(calls,1);
  });
});
test("semantic credential/access/rate errors use Source copy, not the Rewrite HTTP status",async()=>{
  await withLogin(async({component,fill,view})=>{
    for(const[error,statusCode,code,copy]of[
      ["admin_credentials_invalid",401,400,"Anmeldedaten sind nicht gültig. Bitte noch einmal versuchen!"],
      ["admin_username_required",400,400,"Anmeldedaten sind nicht gültig. Bitte noch einmal versuchen!"],
      ["admin_access_not_started",403,401,"Anmeldung abgelehnt. Anmeldedaten sind noch nicht freigeben."],
      ["admin_access_expired",410,410,"Anmeldedaten sind abgelaufen"],
      ["admin_login_rate_limited",429,429,"Zu viele Fehlversuche! Probieren Sie es zu einem späteren Zeitpunkt noch einmal."]
    ]){
      fill();component.authenticate=async()=>{throw{error,statusCode,message:"Do not expose private server data"};};await component.submit();
      assert.equal(component.problemCode(),code);assert.equal(component.problem(),copy);
      assert.equal(component.warning(),false);assert.deepEqual(component.form.getRawValue(),{name:"",pw:""});assert.equal(view.ops.adminPassword,"");
    }
  });
});
test("unknown/network failures are sanitized and never leave the password in either controller",async()=>{
  await withLogin(async({component,fill,view})=>{
    fill();component.authenticate=async()=>{throw Error("server secret: owned-private-password");};await component.submit();
    assert.equal(component.problem(),"Problem bei der Anmeldung.");assert.equal(component.problemCode(),0);
    assert.equal(view.ops.adminPassword,"");assert.equal(component.form.controls.pw.value,"");
  });
});
test("Caps Lock warnings reset on normal and legacy key events",async()=>{
  await withLogin(async({component})=>{
    component.passwordKeyUp({getModifierState:()=>true});assert.equal(component.problem(),"Feststelltaste ist aktiviert!");assert.equal(component.warning(),true);
    component.passwordKeyUp({getModifierState:()=>false});assert.equal(component.problem(),"");assert.equal(component.warning(),false);
    component.passwordKeyUp({});assert.equal(component.problem(),"");
  });
});
test("a destroyed login clears its secret immediately and cannot erase a replacement login on late failure",async()=>{
  await withLogin(async({component,fill,view})=>{
    const pending=deferred();component.authenticate=()=>pending.promise;fill();const first=component.submit();
    component.ngOnDestroy();assert.equal(component.form.controls.pw.value,"");assert.equal(view.ops.adminPassword,"");
    view.ops.adminPassword="replacement-secret";pending.reject({error:"admin_credentials_invalid"});await first;
    assert.equal(component.problem(),"");assert.equal(view.ops.adminPassword,"replacement-secret");
    await component.submit();assert.equal(component.busy(),false);
  });
});

test("successful credentials keep the real form busy until the requested page is active", async () => {
  await withLogin(async ({component, fill, view, host, router, route}) => {
    const started = deferred(), navigation = deferred();
    let attempts = 0;
    view.signInFromOriginalInterface = async () => {
      attempts++;
      view.canUseAdminSession = true;
    };
    route.snapshot.queryParamMap.set("returnUrl", "/workspace");
    router.navigateByUrl = async (path, options) => {
      started.resolve({path, options});
      return navigation.promise;
    };
    component.authenticate = host.authenticateOriginal;
    fill();
    const first = component.submit();
    assert.deepEqual(await started.promise, {path: "/workspace", options: {replaceUrl: true}});
    assert.equal(component.busy(), true);
    assert.equal(host.signingIn(), true);
    await component.submit();
    assert.equal(attempts, 1);
    navigation.resolve(true);
    await first;
    assert.equal(component.busy(), false);
    assert.equal(host.signingIn(), false);
    assert.equal(view.ops.adminPassword, "");
  });
});

const adminRoute = [["/operator-start"], {queryParams: {ui: "original"}, replaceUrl: true}];
for (const [label, session, returnUrl, destination] of [
  ["missing session", {canUseAdminSession: false}, "/content", null],
  ["monitor", {isMonitorOnlySession: true}, "", ["/native-start/starter", {replaceUrl: true}]],
  ["required password change", {requiresOriginalWorkspacePasswordChange: true}, "/workspace", adminRoute],
  ["non-local target", {}, "//elsewhere.invalid", adminRoute],
  ["default", {}, "", adminRoute]
]) {
  test("the Original admin host keeps the login destination for " + label, async () => {
    await withLogin(async ({component, fill, view, host, router, route}) => {
      const visits = [];
      view.signInFromOriginalInterface = async () => Object.assign(view, {canUseAdminSession: true}, session);
      route.snapshot.queryParamMap.set("returnUrl", returnUrl);
      router.navigateByUrl = router.navigate = async (...args) => { visits.push(args); return true; };
      component.authenticate = host.authenticateOriginal;
      fill();
      await component.submit();
      assert.equal(component.problem(), "");
      assert.deepEqual(visits, destination ? [destination] : []);
      assert.equal(host.signingIn(), false);
      assert.equal(component.busy(), false);
    });
  });
}

function adminFacade() {
  const view = Object.create(OpsViewFacade.prototype);
  const actions = Object.create(RewriteAppViewStateService.prototype);
  const calls = [];
  const uiState = {renderVersion: {update: increment => {
    assert.equal(increment(6), 7);
    calls.push("render");
  }}};
  view.uiState = actions.uiState = uiState;
  view.viewState = actions;
  view.clearAdminBatches = () => calls.push("clear");
  view.opsService = {signInAdmin: async () => { calls.push("sign-in"); }};
  view.loadApplicationAssetsIfAllowed = async () => { calls.push("assets"); };
  return {view, calls};
}

test("the actual Original facade preserves structured auth failures without reading protected assets", async () => {
  const {view, calls} = adminFacade();
  const failure = {error: "admin_username_required", statusCode: 400};
  view.opsService.signInAdmin = async () => { calls.push("sign-in"); throw failure; };
  await assert.rejects(view.signInFromOriginalInterface(), error => error === failure);
  assert.deepEqual(calls, ["clear", "sign-in", "render"]);
});

test("the actual Original facade retains acknowledged authorization when the following asset read fails", async () => {
  const {view, calls} = adminFacade();
  let signedIn = false;
  view.opsService.signInAdmin = async () => { calls.push("sign-in"); signedIn = true; };
  view.loadApplicationAssetsIfAllowed = async () => {
    assert.equal(signedIn, true);
    calls.push("assets");
    throw Error("Owned post-auth read failure");
  };
  await view.signInFromOriginalInterface();
  assert.equal(signedIn, true);
  assert.deepEqual(calls, ["clear", "sign-in", "assets", "render", "render"]);
});

test("three spaces reach credential validation and a failed session never navigates", async () => {
  await withLogin(async ({component, fill, view, host}) => {
    const {view: facade, calls} = adminFacade();
    facade.opsService.signInAdmin = async () => {
      calls.push("sign-in");
      assert.equal(view.ops.adminUsername, "   ");
      throw {error: "admin_username_required", statusCode: 400};
    };
    view.signInFromOriginalInterface = () => facade.signInFromOriginalInterface();
    component.authenticate = host.authenticateOriginal;
    fill("   ");
    await component.submit();
    assert.equal(component.problemCode(), 400);
    assert.deepEqual(calls, ["clear", "sign-in", "render"]);
    assert.equal(host.signingIn(), false);
    assert.equal(view.ops.adminPassword, "");
  });
});

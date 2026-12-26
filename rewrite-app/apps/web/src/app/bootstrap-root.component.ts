import {Component,Injector,effect,inject,signal,untracked} from '@angular/core';
import {Router,RouterOutlet,NavigationEnd,NavigationStart} from '@angular/router';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {ApplicationSettingsService} from './application-settings.service';
import {NativeMonitorHttpError, nativeConnectionUnavailable} from './native-monitor/native-http-error';
import type {ApiErrorLike} from './rewrite-app-api.service';
import {BugReportDialogComponent} from './bug-report-dialog.component';
import {BugReportService} from './bug-report.service';
import {InterfaceModeService} from './interface-mode.service';
import {NativeSystemCheckInstallationService} from './native-system-check/native-system-check-installation.service';
import {NativeErrorPresenterService,type NativeErrorPresenter} from './native-error-presenter.service';

@Component({selector:'app-root',standalone:true,imports:[RouterOutlet,BugReportDialogComponent],
 template:`@if(participantEntryView()&&!online()){<section class="offline-shell-banner" role="status" aria-live="polite"><strong>Offline</strong><span>Die Oberfläche ist verfügbar. Für Anmeldung, Testinhalte und Speichern ist eine Internetverbindung erforderlich.</span></section>}
 <router-outlet #outlet="outlet" (activate)="interruptedRun.set(outlet.activatedRouteData['interruptedRun'] === true)"
    (deactivate)="interruptedRun.set(false)" />
 @if (!nativeTestView()) {
  @defer (when bugReports.isOpen()) { <app-bug-report-dialog /> }
 }`,
 styles:`:host{display:contents}.offline-shell-banner{display:flex;gap:12px;align-items:center;padding:12px 24px;background:#fff4cf;color:#292a2c}`})
export class BootstrapRootComponent {
 readonly settings=inject(ApplicationSettingsService);readonly online=signal(navigator.onLine);
 readonly bugReports=inject(BugReportService);
 readonly nativeTestView=signal(this.isNativeTestPath(location.pathname.replace(/^\/app(?=\/|$)/, '')));
 readonly participantEntryView=signal(this.isParticipantEntryPath(location.pathname.replace(/^\/app(?=\/|$)/, '')));
 readonly interruptedRun=signal(false);
 private readonly errors=inject(NativeErrorPresenterService);
 private readonly router=inject(Router);
 private readonly installation=inject(NativeSystemCheckInstallationService);
 private readonly injector=inject(Injector);
 private readonly owner=new AbortController();
 private errorRevision=0;
 private dismissedInstallationProblem:unknown;
 private presentedInstallationProblem:unknown;
 private closeInstallationError:(()=>void)|undefined;
 private loadingNativeSettings=false;
 private readonly settingsProblem=signal<NativeMonitorHttpError|null>(null);
 private startupProblem():unknown {
  return this.installation.problem() ?? this.settingsProblem();
 }
 private async loadPublicSettings():Promise<void>{
  if(this.loadingNativeSettings||this.settings.loaded())return;
  this.loadingNativeSettings=true;
  try {
   await this.settings.load();
   this.settingsProblem.set(null);
  } catch(error) {
   const failure=error as ApiErrorLike|null;
   if(failure?.statusCode&&failure.response?.url){
    this.settingsProblem.set(new NativeMonitorHttpError(failure.statusCode, failure.message, {
     ...failure.response, url:failure.response.url
    }));
   }
  } finally { this.loadingNativeSettings=false; }
 }
 private readonly updateOnline=()=>{
  const online=navigator.onLine;
  if(online&&!this.online()&&this.participantEntryView()){
   const problem=this.installation.problem();
   if(problem instanceof TypeError)this.dismissedInstallationProblem=problem;
   void this.installation.refresh().catch(()=>undefined);
  }
  this.online.set(online);
 };
 private readonly dismissInstallationError=()=>{
  this.dismissedInstallationProblem=this.startupProblem();this.errorRevision++;
 };
 constructor(){
  // Apply the shared Original styles before any routed component finishes loading.
  inject(InterfaceModeService);
  // Source loads public settings independently from its lazy routed modules.
  void this.loadPublicSettings();
  effect(()=>{
   const problem=this.startupProblem(),presenter=this.errors.presenter();
   if((problem instanceof TypeError&&this.participantEntryView()&&!this.online())||
      (this.interruptedRun()&&nativeConnectionUnavailable(problem))){
    // The reconnect view owns the same transport failure. A startup
    // dialog, including one still loading, would cover its retry action.
    this.errorRevision++;
    this.closeInstallationError?.();
    this.closeInstallationError=undefined;
    this.presentedInstallationProblem=undefined;
    return;
   }
   if(problem&&problem!==this.dismissedInstallationProblem&&problem!==this.presentedInstallationProblem){
    untracked(()=>{void this.showInstallationError(problem,presenter);});
   }
  });
  const update=()=>{
   const url=this.router.url.split('?',1)[0];
   const native=['/native-start','/native-test','/native-info','/group-monitor','/study-monitor','/attachment-manager','/check','/r/check-starter']
    .some(path=>url===path||url.startsWith(path+'/'));
   this.nativeTestView.set(this.isNativeTestPath(url));
   this.participantEntryView.set(this.isParticipantEntryPath(url));
   if(native&&!this.settingsProblem())void this.loadPublicSettings();
  };
  this.router.events.pipe(takeUntilDestroyed()).subscribe(event=>{
   if(event instanceof NavigationStart)this.bugReports.clearForNavigation();
   if(event instanceof NavigationEnd)update();
  });
  window.addEventListener('online',this.updateOnline);window.addEventListener('offline',this.updateOnline);
  // Source closes an error on browser-history navigation. Also retire a
  // presentation whose lazy module has not arrived yet, without suppressing
  // a genuinely new request failure occurring after that navigation.
  window.addEventListener('popstate',this.dismissInstallationError);window.addEventListener('hashchange',this.dismissInstallationError);
 }
 private isParticipantEntryPath(path:string):boolean{
  return path===''||path==='/'||path==='/native-start'||path.startsWith('/native-start/');
 }
 private isNativeTestPath(path:string):boolean{
  return path==='/native-test'||path.startsWith('/native-test/');
 }
 private async showInstallationError(error:unknown,presenter?:NativeErrorPresenter){
  const revision=++this.errorRevision;
  const open=presenter??(await import('./native-system-check/native-system-check-installation-error')).openNativeSystemCheckInstallationError;
  if(this.owner.signal.aborted||revision!==this.errorRevision)return;
  this.closeInstallationError?.();this.closeInstallationError=open(this.injector,error,this.owner.signal);
  this.presentedInstallationProblem=error;
 }
 ngOnDestroy(){this.owner.abort();this.closeInstallationError?.();window.removeEventListener('online',this.updateOnline);window.removeEventListener('offline',this.updateOnline);window.removeEventListener('popstate',this.dismissInstallationError);window.removeEventListener('hashchange',this.dismissInstallationError);}
}

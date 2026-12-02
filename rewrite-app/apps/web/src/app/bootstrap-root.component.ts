import {Component,Injector,effect,inject,signal,untracked} from '@angular/core';
import {Router,RouterOutlet,NavigationEnd,NavigationStart} from '@angular/router';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {ApplicationSettingsService} from './application-settings.service';
import {BugReportDialogComponent} from './bug-report-dialog.component';
import {BugReportService} from './bug-report.service';
import {InterfaceModeService} from './interface-mode.service';
import {NativeSystemCheckInstallationService} from './native-system-check/native-system-check-installation.service';
import {NativeErrorPresenterService,type NativeErrorPresenter} from './native-error-presenter.service';

@Component({selector:'app-root',standalone:true,imports:[RouterOutlet,BugReportDialogComponent],
 template:`@if(nativeView()&&settings.activeWarningText();as warning){<section class="application-warning-banner" role="alert" aria-live="assertive"><strong>Service notice</strong><span>{{warning}}</span></section>}
 @if(participantEntryView()&&!online()){<section class="offline-shell-banner" role="status" aria-live="polite"><strong>Offline</strong><span>Die Oberfläche ist verfügbar. Für Anmeldung, Testinhalte und Speichern ist eine Internetverbindung erforderlich.</span></section>}
 <router-outlet />
 @if (!nativeTestView()) {
  @defer (when bugReports.isOpen()) { <app-bug-report-dialog /> }
 }`,
 styles:`:host{display:contents}.application-warning-banner,.offline-shell-banner{display:flex;gap:12px;align-items:center;padding:12px 24px;background:#fff4cf;color:#292a2c}`})
export class BootstrapRootComponent {
 readonly settings=inject(ApplicationSettingsService);readonly nativeView=signal(false);readonly online=signal(navigator.onLine);
 readonly bugReports=inject(BugReportService);
 readonly nativeTestView=signal(this.isNativeTestPath(location.pathname.replace(/^\/app(?=\/|$)/, '')));
 readonly participantEntryView=signal(this.isParticipantEntryPath(location.pathname.replace(/^\/app(?=\/|$)/, '')));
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
  this.dismissedInstallationProblem=this.installation.problem();this.errorRevision++;
 };
 constructor(){
  // Apply the shared Original styles before any routed component finishes loading.
  inject(InterfaceModeService);
  // Source loads public settings independently from its lazy routed modules.
  if(!this.settings.loaded()){
   this.loadingNativeSettings=true;
   void this.settings.load().catch(()=>undefined).finally(()=>this.loadingNativeSettings=false);
  }
  effect(()=>{
   const problem=this.installation.problem(),presenter=this.errors.presenter();
   if(problem instanceof TypeError&&this.participantEntryView()&&!this.online()){
    if(problem===this.presentedInstallationProblem){
     this.closeInstallationError?.();
     this.closeInstallationError=undefined;
     this.presentedInstallationProblem=undefined;
    }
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
   this.nativeView.set(native);
   this.nativeTestView.set(this.isNativeTestPath(url));
   this.participantEntryView.set(this.isParticipantEntryPath(url));
   if(native&&!this.settings.loaded()&&!this.loadingNativeSettings){
    this.loadingNativeSettings=true;
    void this.settings.load().catch(()=>undefined).finally(()=>this.loadingNativeSettings=false);
   }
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

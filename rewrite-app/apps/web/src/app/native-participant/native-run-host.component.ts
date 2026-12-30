import {ScrollableLabelDirective} from './scrollable-label.directive';
import {appShellServiceWorkerScript} from '../app-shell-service-worker';
import {prepareNativeRunAssets} from './native-run-assets';
import {VeronaAPIService} from './test-controller/services/verona-api.service';
import {NativeThemeContext} from '../native-theme-context.service';
import {NativeAssetContext} from '../native-asset-context.service';
import {NgTemplateOutlet} from '@angular/common';
import {HttpErrorResponse} from '@angular/common/http';
import {MatTooltip} from '@angular/material/tooltip';
import {type AfterViewInit,Component,ViewChild,ViewContainerRef,inject,signal,effect,untracked} from '@angular/core';
import {ActivatedRoute,ChildrenOutletContexts,Router,RouterLink} from '@angular/router';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {skip} from 'rxjs';
import {MatToolbar} from '@angular/material/toolbar';
import {MatButton} from '@angular/material/button';
import {NativeMonitorSessionService} from '../native-monitor/native-session.service';
import {ApplicationSettingsService} from '../application-settings.service';
import {InterfaceModeService} from '../interface-mode.service';
import {OriginalOverlayStylesComponent} from '../original-overlay-styles.component';
import {NativeRunRuntime} from './native-run-runtime.service';
import {NativeHttpClient} from './native-http-client';
import {nativeRequestError} from './native-http-policy';
import {nativeRunErrorHelp} from './native-run-error-help';
import {CustomtextService} from './shared/services/customtext/customtext.service';
import {NativeLoginFailureService} from '../native-login-failure.service';
import {originalRunUnitDestination} from './original-participant-bookmark';
import type {NativeRunContext} from './native-run-context';
import {HeaderService} from './shared/services/header.service';
import {NativeBackgroundService} from './native-background.service';
@Component({selector:'app-native-run-host',standalone:true,imports:[ScrollableLabelDirective,NgTemplateOutlet,RouterLink,MatTooltip,MatToolbar,MatButton,OriginalOverlayStylesComponent],
 providers:[NativeLoginFailureService],
 template:`<app-original-overlay-styles />
 @if(!header?.isHeaderHidden){<header><mat-toolbar data-cy="header"><div class="side"></div><div class="center">@if(header?.title){<h1 tcScrollableLabel>{{header?.title}}</h1>}</div><div class="side logo"><ng-container [ngTemplateOutlet]="logo" /></div></mat-toolbar></header>}
 @else{<div class="logo standalone-logo"><ng-container [ngTemplateOutlet]="logo" /></div>}
 <ng-template #logo><a [routerLink]="['/native-start']" (click)="preserveRunOnModifiedLogoClick($event)" (keydown.enter)="returnToStarterWithFocus($event)" aria-label="Gehe zur Startseite"><img [src]="settings.assetUrl('logo',settings.settings().mainLogo)" data-cy="logo" alt="Logo der Anwendung" matTooltip="Zur Startseite" /></a></ng-template>
 @if(problem()){<p role="alert">{{problem()}}</p>}
 @if(session.restoring()){<p role="status">Sitzung wird geprüft …</p>}
 @if(!session.restoring()&&!session.access()){<button matButton="filled" (click)="back()">Anmelden</button>}
 <ng-container #controller />`,
 styleUrls:['./native-run-host.component.scss']})
export class NativeRunHostComponent implements AfterViewInit {
 @ViewChild('controller',{read:ViewContainerRef,static:true}) private slot!:ViewContainerRef;
 readonly runtime=inject(NativeRunRuntime);readonly session=inject(NativeMonitorSessionService);readonly settings=inject(ApplicationSettingsService);
 readonly assets=inject(NativeAssetContext);private readonly view=new AbortController();
 readonly problem=signal('');private readonly ready=signal(false);private readonly testId=signal('');
 ownedContext:NativeRunContext|undefined;
 private readonly failures = inject(NativeLoginFailureService);
 private rejection?: {testId: string; status: number; message: string};
 private readonly route=inject(ActivatedRoute);private readonly children=inject(ChildrenOutletContexts);private readonly router=inject(Router);
 private opening=this.router.getCurrentNavigation()?.extras.info;
 constructor(){
  this.assets.activate(this.view.signal);inject(NativeThemeContext).activate(this.view.signal);inject(NativeBackgroundService);
  inject(InterfaceModeService).select('original');this.route.paramMap.pipe(takeUntilDestroyed()).subscribe(p=>this.testId.set(p.get('t')??''));
  // A fresh document restores the persisted unit. A later IQB hash link in
  // this document must go through the running test's normal navigation guards.
  this.route.fragment.pipe(skip(1),takeUntilDestroyed()).subscribe(fragment=>{
   const ctx=this.ownedContext;
   if(!fragment||!ctx?.current)return;
   queueMicrotask(()=>{
    if(!ctx.current||this.view.signal.aborted||this.route.snapshot.fragment!==fragment)return;
    const destination=originalRunUnitDestination(window.location.hash,ctx.testId);
    if(destination)void this.router.navigateByUrl(destination,{replaceUrl:true});
   });
  });
  effect(()=>{if(!this.ready()||!this.assets.ready()||this.session.restoring()||this.session.busy())return;const access=this.session.access(),id=this.testId();untracked(()=>{
   if (!access) {
    this.ownedContext?.destroy();
    const rejection = this.rejection;
    this.rejection = undefined;
    if (rejection && rejection.testId === id) {
     // The old Test has already retired. The dialog belongs to this view
     // and the new anonymous scope. A subsequent login retires it too.
     const error = nativeRequestError(new HttpErrorResponse({status: rejection.status, error: ''}));
     void this.failures.show(error, this.view.signal, undefined,
      {anonymous: true, plainDescription: true, message: rejection.message});
    }
    return;
   }
   this.rejection = undefined;
   const ctx=this.ownedContext;if(ctx?.current&&ctx.testId===id)return;
   this.problem.set('');
   try {
    const opening = this.opening;
    this.opening = undefined;
    const run = this.runtime.mount(id, this.slot, this.route, this.children, opening);
    this.ownedContext = run;
    if (this.session.uiVersion === '19.2') {
     run.injector.get(NativeHttpClient).sessionRejected$.subscribe(status => {
      if (!run.current || this.view.signal.aborted) return;
      const message = nativeRunErrorHelp(this.session.access()?.claims, true,
       key => run.injector.get(CustomtextService).getCustomText(key));
      this.rejection = {testId: id, status, message};
     });
    }
   } catch (error) {
    this.problem.set(error instanceof Error ? error.message : 'Der Test konnte nicht geöffnet werden.');
   }
  });});
 }
 get header(){const ctx=this.runtime.active();return ctx?.current?ctx.injector.get(HeaderService):null;}
 ngAfterViewInit(){
  this.ready.set(true);
  prepareNativeRunAssets(appShellServiceWorkerScript, this.view.signal, () => {
   const run = this.ownedContext;
   return run?.current ? run.injector.get(VeronaAPIService).channel.prepareReload() : undefined;
  });
 }
 ngOnDestroy(){this.view.abort();this.ownedContext?.destroy();}
 preserveRunOnModifiedLogoClick(event: MouseEvent): void {
  if (event.button !== 0 || !(event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) ||
      !this.ownedContext?.current || this.view.signal.aborted || !this.session.access()) return;
  event.preventDefault();
 }
 returnToStarterWithFocus(event: Event): void {
  if (!(event instanceof KeyboardEvent) || event.key !== 'Enter' || event.defaultPrevented ||
      event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
      !this.ownedContext?.current || this.view.signal.aborted || !this.session.access()) return;
  const owner = this.session.accessSignal;
  if (owner.aborted) return;
  event.preventDefault();
  void this.router.navigate(['/native-start'], {info:{starterHomeFocusOwner:owner}});
 }
 back(){void this.router.navigate(['/native-start']);}
}

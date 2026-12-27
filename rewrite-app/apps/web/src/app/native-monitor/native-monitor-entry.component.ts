import {NativeThemeContext} from '../native-theme-context.service';
import {NativeAssetContext} from '../native-asset-context.service';
import {filter,fromEvent,Subscription,take,takeUntil} from 'rxjs';
import {BookletService} from './group-monitor/booklet/booklet.service';
import {TestSessionManager} from './group-monitor/test-session-manager/test-session-manager.service';
import {GROUP_MONITOR_CONFIG} from './group-monitor/group-monitor.config';
import {ChangeDetectorRef,Component,effect,inject,signal,viewChild,type ElementRef,type OnDestroy} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {Router,RouterOutlet,RouterLink,ActivatedRoute,NavigationEnd} from '@angular/router';
import {MatButton,MatIconButton} from '@angular/material/button';
import {MatInput} from '@angular/material/input';
import {MatFormField,MatLabel,MatSuffix} from '@angular/material/form-field';
import {MatToolbar} from '@angular/material/toolbar';
import {MatTooltip} from '@angular/material/tooltip';
import {MAT_MENU_DEFAULT_OPTIONS} from '@angular/material/menu';
import {NativeAccountMenuComponent} from '../native-account-menu.component';
import {NativeMonitorIconComponent as MatIcon} from './native-monitor-icon.component';
import {MatDialog} from '@angular/material/dialog';
import type {OriginalTestGroupMonitorAccess} from '@testcenter-rewrite-app/contracts/original-session';
import {NativeMonitorSessionService,NativeMonitorHttpError} from './native-session.service';
import {InterfaceModeService} from '../interface-mode.service';
import {ApplicationSettingsService} from '../application-settings.service';
import {OriginalOverlayStylesComponent} from '../original-overlay-styles.component';
import {OriginalFooterComponent} from '../original-footer.component';
import {NativeLoginBrowserNoticeComponent,NativeLoginNoticeCardComponent} from '../native-login-browser-notice.component';
import {AlertComponent} from './shared/components/alert/alert.component';
import {nativeLoginProblemText} from '../native-login-problem';
import {resolveNativeLoginWelcomeText} from '../native-login-welcome-text';
import {NativeLoginWelcomeDirective} from '../native-login-welcome.directive';
import {NativeLoginFailureService} from '../native-login-failure.service';
import {OriginalParticipantLogoutDialogComponent} from '../original-participant-logout-dialog.component';
import {HeaderService} from './shared/services/header.service';
import {BackendService} from './group-monitor/backend.service';
import {NativeStarterComponent} from '../native-participant/starter/native-starter.component';
import {NativePublicHeaderService} from '../native-public-header.service';
@Component({selector:'app-native-monitor-entry',standalone:true,
 imports:[NativeLoginWelcomeDirective,FormsModule,RouterOutlet,RouterLink,MatButton,MatIconButton,MatInput,MatFormField,MatLabel,MatSuffix,MatToolbar,MatTooltip,NativeAccountMenuComponent,MatIcon,OriginalOverlayStylesComponent,OriginalFooterComponent,NativeLoginBrowserNoticeComponent,NativeLoginNoticeCardComponent,AlertComponent,NativeStarterComponent],
 providers:[NativeLoginFailureService,BackendService,BookletService,TestSessionManager,{provide:MAT_MENU_DEFAULT_OPTIONS,useFactory:()=>({...inject(MAT_MENU_DEFAULT_OPTIONS,{skipSelf:true}),overlayPanelClass:'original-native-monitor-menu'})},{provide:GROUP_MONITOR_CONFIG,useValue:{checkForIdleInterval:180000}}],
 templateUrl:'./native-monitor-entry.component.html',styleUrls:['./native-monitor-entry.component.css','../original-login-theme.scss']})
export class NativeMonitorEntryComponent implements OnDestroy {
 private readonly publicHeader=inject(NativePublicHeaderService);
 private clearStarterHeader:(()=>void)|undefined;
 private releaseLoginTab:(()=>void)|undefined;
 readonly backendProblem=signal('');
 readonly session=inject(NativeMonitorSessionService);readonly settings=inject(ApplicationSettingsService);
 get loginWelcome() {
  return resolveNativeLoginWelcomeText(this.settings.settings().customTexts,this.session.access()?.customTexts);
 }
 readonly assets=inject(NativeAssetContext);
 readonly header=inject(HeaderService);readonly backend=inject(BackendService);
 private readonly headingProbe=viewChild<ElementRef<HTMLElement>>('headingProbe');
 private readonly headingLogo=viewChild<ElementRef<HTMLImageElement>>('headingLogo');
 readonly fullHeadingFits=signal(false);
 private readonly backendSubscription=new Subscription();
 private readonly view=new AbortController();
 private retireLogout:(()=>void)|undefined;
 ngOnDestroy(){this.view.abort();this.clearStarterHeader?.();this.releaseLoginTab?.();this.retireLogout?.();this.backendSubscription.unsubscribe();}
 readonly ready=signal(false);readonly problem=signal('');readonly passwordStep=signal(false);
 readonly signingOut=signal(false);
 readonly starterRefreshing=signal(false);readonly starterRefreshFailed=signal(false);
 private starterRefresh:{scope:AbortSignal}|undefined;
 name='';password='';showPassword=false;
 private readonly loginFailure=inject(NativeLoginFailureService);
 readonly loginProblem=signal('');readonly loginProblemCode=signal(0);readonly loginProblemLevel=signal<'error'|'warning'>('error');
 clearLoginWarning(){this.loginProblem.set('');this.loginProblemCode.set(0);this.loginProblemLevel.set('error');}
 passwordKeyUp(event:KeyboardEvent){this.clearLoginWarning();if(typeof event.getModifierState==='function'&&event.getModifierState('CapsLock')){this.loginProblem.set('Feststelltaste ist aktiviert!');this.loginProblemLevel.set('warning');}}
 private readonly router=inject(Router);private readonly route=inject(ActivatedRoute);private readonly dialog=inject(MatDialog);
 constructor(){this.assets.activate(this.view.signal);inject(NativeThemeContext).activate(this.view.signal);inject(InterfaceModeService).select('original');
  const detector=inject(ChangeDetectorRef);
  this.backendSubscription.add(this.backend.problem$.subscribe(problem=>this.backendProblem.set(problem)));
  this.backendSubscription.add(this.backend.requestFailure$.subscribe(({error,owner,accessRejected})=>{
   const access=this.session.access();
   if(owner.aborted)return;
   const view=AbortSignal.any([owner,this.view.signal]);
   if(accessRejected){
    if(!access&&owner===this.session.accessSignal)void this.loginFailure.show(error,view,undefined,{anonymous:true});
   }else if(access)void this.loginFailure.show(error,view,undefined,{login:access.displayName,returnPath:'group-monitor',
    ...(error instanceof NativeMonitorHttpError&&error.status===410?{plainDescription:true}:{})});
  }));
  effect(()=>{if(!this.session.restoring())this.updatePublicHeader();});
  effect(onCleanup=>{
   const probe=this.headingProbe()?.nativeElement,logo=this.headingLogo()?.nativeElement;
   const bounds=probe?.parentElement;
   if(!probe||!logo||!bounds)return;
   const observer=new ResizeObserver(()=>this.updateHeadingFit());
   observer.observe(bounds);
   observer.observe(probe);
   observer.observe(logo);
   this.updateHeadingFit();
   onCleanup(()=>observer.disconnect());
  });
  this.router.events.pipe(filter(event=>event instanceof NavigationEnd),takeUntil(fromEvent(this.view.signal,'abort'))).subscribe(()=>{
   this.updatePublicHeader();
   detector.markForCheck();
   if(this.session.access()&&!(this.hasChild&&this.allowedChild))void this.refreshStarter();
  });
  this.ready.set(true);
 }
 private updatePublicHeader(){
  if(this.view.signal.aborted||this.session.restoring())return;
  if(!this.session.access()){
   this.clearStarterHeader=undefined;
   this.publicHeader.setTitle('Anmelden');
   this.releaseLoginTab??=this.settings.claimTabSubtitle('Anmelden');
   return;
  }
  this.releaseLoginTab?.();
  this.releaseLoginTab=undefined;
  if(!this.hasChild)this.clearStarterHeader=this.publicHeader.setTitle('Übersicht');
  else{this.clearStarterHeader?.();this.clearStarterHeader=undefined;}
 }
 protected updateHeadingFit():void {
  const probe=this.headingProbe()?.nativeElement,logo=this.headingLogo()?.nativeElement;
  const bounds=probe?.parentElement;
  if(!probe||!logo||!bounds)return;
  const title=probe.getBoundingClientRect(),image=logo.getBoundingClientRect();
  const naturalWidth=logo.naturalHeight?image.height*logo.naturalWidth/logo.naturalHeight:image.width;
  // Measure the space the logo would use at full height, even when compact layout limits its width.
  const fullLogoLeft=image.right-Math.max(image.width,naturalWidth);
  this.fullHeadingFits.set(title.left>=bounds.getBoundingClientRect().left&&title.right<=fullLogoLeft);
 }
 get hasChild(){return !!this.route.firstChild;}
 get groupHeading(){return this.hasChild&&this.allowedChild?this.header.groupHeading:null;}
 get headerTitle(){if(!this.session.access())return 'Anmelden';return this.hasChild&&this.allowedChild?this.header.title||this.settings.settings().appTitle:this.session.access()&&!this.hasChild?'Übersicht':this.settings.settings().appTitle;}
 get showAccountPanel(){return !!this.session.access()&&!(this.hasChild&&this.allowedChild);}
 get starterOwners(){this.session.access();return [this.session.accessSignal];}
 get allowedChild(){
  const params=this.route.firstChild?.snapshot.paramMap,group=params?.get('group-name'),profile=params?.get('profile-id')??'';
  return !!group&&this.session.access()?.claims.testGroupMonitor?.some(claim=>{
   const flags=Array.isArray(claim.flags)?{}:claim.flags;
   return claim.id===group&&(flags.profile??'')===profile;
  });
 }
 async submit(){if(this.session.busy()||this.name.trim().length<3||(this.passwordStep()&&this.session.passwordTransportUnavailable))return;this.problem.set('');const passwordStep=this.passwordStep();if(passwordStep)this.clearLoginWarning();else this.loginProblemCode.set(0);
  try{const access=await this.session.login(this.name.trim(),passwordStep?this.password:'',this.view.signal);if(this.view.signal.aborted||this.session.busy()||this.session.access()!==access)return;this.password='';this.passwordStep.set(false);await this.selection();}
  catch(error){if(this.view.signal.aborted||(error instanceof Error&&error.name==='AbortError'))return;if(error instanceof NativeMonitorHttpError){
   this.loginProblemCode.set(error.status);
   if(!passwordStep){this.passwordStep.set(true);this.session.problem.set('');return;}
   const text=nativeLoginProblemText(error.status);
   if(text){this.passwordStep.set(false);this.name='';this.password='';this.loginProblem.set(text);this.loginProblemLevel.set('error');this.session.problem.set('');return;}
   this.loginProblem.set('Problem bei der Anmeldung.');this.loginProblemLevel.set('error');this.session.problem.set('');await this.loginFailure.show(error,this.view.signal);return;
  }this.problem.set(error instanceof Error?error.message:'Problem bei der Anmeldung.');this.password='';}
 }
 async open(claim:OriginalTestGroupMonitorAccess){if(this.view.signal.aborted)return;const flags=Array.isArray(claim.flags)?{}:claim.flags;const target=['/group-monitor',claim.id,...(flags.profile?[flags.profile]:[])];await this.router.navigate(target);}
 claimLabel(claim:OriginalTestGroupMonitorAccess){return Array.isArray(claim.flags)?'':claim.flags.subLabel??'';}
 private async selection(){if(!this.view.signal.aborted)await this.router.navigate(['/group-monitor']);}
 async refreshStarter(){
  if(this.view.signal.aborted||!this.session.access())return;
  const scope=this.session.accessSignal;
  if(scope.aborted||this.starterRefresh?.scope===scope)return;
  const attempt={scope};this.starterRefresh=attempt;
  this.starterRefreshing.set(true);this.starterRefreshFailed.set(false);this.problem.set('');
  try{await this.session.refresh(this.view.signal);}
  catch(error){if(!this.view.signal.aborted&&this.starterRefresh===attempt&&scope===this.session.accessSignal&&!scope.aborted){
   this.starterRefreshFailed.set(true);this.problem.set(error instanceof Error?error.message:'Die Übersicht konnte nicht aktualisiert werden.');
  }}finally{if(!this.view.signal.aborted&&this.starterRefresh===attempt){this.starterRefresh=undefined;this.starterRefreshing.set(false);}}
 }
 logout(){
  const scope=this.session.accessSignal;if(this.view.signal.aborted||scope.aborted||this.retireLogout||this.signingOut())return;
  const ref=this.dialog.open(OriginalParticipantLogoutDialogComponent,{panelClass:'original-participant-logout-dialog',data:{customTexts:this.session.access()?.customTexts,safeMode:false},autoFocus:'dialog'});
  const subscription=new Subscription();
  const retire=()=>{subscription.unsubscribe();ref.close();if(this.retireLogout===retire)this.retireLogout=undefined;};
  this.retireLogout=retire;
  subscription.add(fromEvent(scope,'abort').subscribe(retire));
  subscription.add(ref.afterClosed().pipe(take(1)).subscribe(confirmed=>{
   retire();if(!confirmed||this.view.signal.aborted||scope!==this.session.accessSignal||scope.aborted)return;
   this.signingOut.set(true);
   const pending=this.session.logout(),clearedScope=this.session.accessSignal;
   const current=()=>!this.view.signal.aborted&&clearedScope===this.session.accessSignal&&!this.session.access()&&!this.session.busy();
   void pending.then(()=>{if(current())return this.router.navigate(['/native-start/login']);return undefined;})
    .catch(error=>{if(current())this.problem.set(error instanceof Error?error.message:'Abmeldung fehlgeschlagen.');})
    .finally(()=>{if(!this.view.signal.aborted)this.signingOut.set(false);});
  }));
 }
}

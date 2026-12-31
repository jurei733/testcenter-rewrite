// Initialize the synchronous coding and browser detection dependencies once
// on participant entry. The first booklet can then load just its own views
// and controller. No Test is created and no run providers are instantiated.
import '@iqb/responses';
import './shared/services/user-agent.service';
import type {OriginalAccessSet} from '@testcenter-rewrite-app/contracts/original-session';
import {NativeThemeContext} from '../native-theme-context.service';
import {NativeAssetContext} from '../native-asset-context.service';
import {afterNextRender,Component,effect,inject,signal,untracked,viewChild,type ElementRef} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {ActivatedRoute,Router,RouterLink} from '@angular/router';
import {MatToolbar} from '@angular/material/toolbar';
import {MatTooltip} from '@angular/material/tooltip';
import {MatInput} from '@angular/material/input';
import {MatFormField,MatLabel,MatSuffix} from '@angular/material/form-field';
import {MatButton,MatIconButton} from '@angular/material/button';
import {MatCard,MatCardActions,MatCardContent,MatCardHeader,MatCardTitle} from '@angular/material/card';
import {NativeAccountMenuComponent} from '../native-account-menu.component';
import {MatDialog,type MatDialogRef} from '@angular/material/dialog';
import {Subscription,fromEvent,skip,take,takeUntil} from 'rxjs';
import {NativeMonitorSessionService,NativeMonitorHttpError} from '../native-monitor/native-session.service';
import {NativeMonitorIconComponent as MatIcon} from '../native-monitor/native-monitor-icon.component';
import {ApplicationSettingsService} from '../application-settings.service';
import {InterfaceModeService} from '../interface-mode.service';
import {OriginalOverlayStylesComponent} from '../original-overlay-styles.component';
import {OriginalFooterComponent} from '../original-footer.component';
import {NativeLoginBrowserNoticeComponent,NativeLoginNoticeCardComponent} from '../native-login-browser-notice.component';
import {AlertComponent} from '../native-monitor/shared/components/alert/alert.component';
import {nativeLoginProblemText} from '../native-login-problem';
import {resolveNativeLoginWelcomeText} from '../native-login-welcome-text';
import {NativeLoginWelcomeDirective} from '../native-login-welcome.directive';
import {NativeLoginFailureService} from '../native-login-failure.service';
import {OriginalParticipantLogoutDialogComponent} from '../original-participant-logout-dialog.component';
import {ErrorDialogComponent,type TerminalRuntimeErrorHandoff} from './shared/components/dialog/error-dialog.component';
import {NativeStarterComponent} from './starter/native-starter.component';
import {NativeTestOpening,NativeTestStarterService} from './native-test-starter.service';
import {NativeCodeLoginComponent} from './native-code-login.component';
import {AssetService} from './shared/services/asset.service';
import {NativeTerminalCompletionService} from './native-terminal-completion.service';
import {NativeBackgroundService} from './native-background.service';
import {CustomtextService} from './shared/services/customtext/customtext.service';
import {NativePublicHeaderService} from '../native-public-header.service';
import type {CodeInputType} from './app.interfaces';
import {originalParticipantBookmark,originalParticipantReturnPath,ownPasswordChanged,SavedReportNotice} from './original-participant-bookmark';
import {openSavedReportDialog} from '../original-system-check-saved-dialog.component';
import {PasswordChangedNoticeComponent} from '../original-toast-container.component';

function isEmptyStarter(access:OriginalAccessSet|null):boolean {
 return !!access&&!access.flags.includes('codeRequired')&&Object.keys(access.claims).length===0;
}

@Component({selector:'app-native-participant-entry',standalone:true,
 imports:[NativeLoginWelcomeDirective,PasswordChangedNoticeComponent,FormsModule,RouterLink,OriginalFooterComponent,NativeLoginBrowserNoticeComponent,NativeLoginNoticeCardComponent,AlertComponent,MatToolbar,MatTooltip,MatInput,MatFormField,MatLabel,MatSuffix,MatButton,MatIconButton,NativeAccountMenuComponent,MatIcon,OriginalOverlayStylesComponent,NativeStarterComponent,NativeCodeLoginComponent,MatCard,MatCardActions,MatCardContent,MatCardHeader,MatCardTitle],
 providers:[NativeLoginFailureService,AssetService,CustomtextService,NativeTestStarterService],styleUrls:['../native-monitor/native-monitor-entry.component.css','../original-login-theme.scss'],
 styles:`
  .missing-route { display: flex; justify-content: center; color: var(--mat-sys-on-surface); }
  .missing-route mat-card { width: 400px; max-width: 100%; margin-top: 80px; }
  .missing-route mat-card-content { overflow-wrap: anywhere; }
  @media (width < 900px), (height < 500px) {
    :host:has(app-native-code-login) .native-error {
      margin: 0;
      padding: 6px 16px;
    }
  }
 `,
 template:`<app-original-overlay-styles /><header><mat-toolbar data-cy="header"><div class="side">@if(!session.busy()&&!explicitLogin&&!showCode){@if(session.access();as access){<app-native-account-menu [access]="access" (logout)="logout()" />}}</div><div class="center">@if(publicHeader.title();as title){<h1>{{title}}</h1>}</div><div class="side logo"><a #starterHome [attr.href]="logoHref" aria-label="Gehe zur Startseite" (click)="logoClick($event)"><img [src]="settings.assetUrl('logo',settings.settings().mainLogo)" data-cy="logo" alt="Logo der Anwendung" matTooltip="Zur Startseite" matTooltipClass="original-application-logo-tooltip" /></a></div></mat-toolbar></header>
 @if(problem()){<p class="native-error" role="alert">{{problem()}}</p>}
 @if(missingRoute!==null){
  <main class="missing-route">
   <mat-card appearance="outlined">
    <mat-card-header><mat-card-title>Diese Seite wurde nicht gefunden.</mat-card-title></mat-card-header>
    <mat-card-content>{{missingRoute}}</mat-card-content>
    <mat-card-actions><button matButton="elevated" type="button" routerLink="/native-start">Zur Startseite</button></mat-card-actions>
   </mat-card>
  </main>
 }
 @else if(session.restoring()||refreshing()||(directLoginName&&session.busy())){<p role="status">Sitzung wird geprüft …</p>}
 @else if(startingTest()){<p role="status">Test wird geöffnet …</p>}
 @else if(directLoginName){}
 @else if(explicitLogin||!session.access()){
 @if(showPasswordNotice){@defer (when true) {<app-password-changed-notice />}}
 @let welcome = loginWelcome;
 <div class="native-login-outlet"><div class="native-login-host"><div class="login-page" role="main">
 <div class="welcome-section" role="region" aria-labelledby="welcome-heading" appLoginWelcome>
  <img [src]="settings.assetUrl('loginIllustration')" alt=""/>
  <div><p class="heading" id="welcome-heading">{{welcome.title}}</p><p>{{welcome.subtitle}}</p></div>
 </div>
 <div class="login-section">@if(!passwordStep()){<form (ngSubmit)="submit()"><h2>Anmeldenamen eingeben</h2><mat-form-field appearance="outline"><mat-label>Anmeldename</mat-label><input matInput name="name" [(ngModel)]="name" required minlength="3" autocomplete="username" autocapitalize="off" /></mat-form-field>@if(loginProblem()){<tc-alert [attr.data-cy]="'login-problem:'+loginProblemCode()" [level]="loginProblemLevel()" [text]="loginProblem()" />}<button matButton="filled" class="login-submit" type="submit" data-cy="login-user" [disabled]="session.busy()||name.trim().length<3">@if(!passwordStep()){<mat-icon svgIcon="chevron_right" />}{{passwordStep()?'Anmelden':'Weiter'}}</button>@if(session.busy()){<p role="status">Sicherheitsprüfung …</p>}</form>}@else{<form (ngSubmit)="submit()"><div class="password-headline"><button matIconButton type="button" (click)="passwordStep.set(false);password=''" aria-label="Zurück zum Anmeldenamen"><mat-icon svgIcon="chevron_left" /></button><h2>Kennwort eingeben</h2></div><mat-form-field appearance="outline"><mat-label>Kennwort</mat-label><input matInput name="password" autofocus (keyup)="passwordKeyUp($event)" [(ngModel)]="password" [type]="showPassword?'text':'password'" autocomplete="current-password"/><button mat-icon-button matSuffix type="button" aria-label="Kennwort anzeigen" [attr.aria-pressed]="showPassword" (click)="showPassword=!showPassword"><mat-icon svgIcon="visibility" /></button></mat-form-field>@if(loginProblem()){<tc-alert [attr.data-cy]="'login-problem:'+loginProblemCode()" [level]="loginProblemLevel()" [text]="loginProblem()" />}@if(session.passwordTransportUnavailable){<tc-alert data-cy="login-insecure-context" level="error" [text]="session.insecureContextMessage" />}<button matButton="filled" class="login-submit" type="submit" data-cy="login-user" [disabled]="session.busy()||name.trim().length<3||session.passwordTransportUnavailable">@if(!passwordStep()){<mat-icon svgIcon="chevron_right" />}{{passwordStep()?'Anmelden':'Weiter'}}</button>@if(session.busy()){<p role="status">Sicherheitsprüfung …</p>}</form>}
 @if(settings.activeWarningText();as warning){<app-native-login-notice-card [message]="warning" [announce]="true" />}
 <app-native-login-browser-notice /><div class="button-section"><button matButton="tonal" type="button" routerLink="/ops" data-cy="login-admin-form">Adminbereich</button></div></div></div></div></div>
 }@else if(showCode){<div class="native-login-outlet"><app-native-code-login [inputType]="codeInputType" [length]="codeLength" [disabled]="session.busy()||session.personTransportUnavailable" [problemText]="codeProblem()" [transportProblem]="session.personTransportUnavailable?session.insecureContextMessage:''" (submitCode)="code($event)" /></div>}
 @else if(refreshFailed()){<button matButton="filled" (click)="refreshStarter()">Übersicht erneut laden</button>}
 @else if(!startingCheck()){<div class="native-login-outlet">@for(scope of ownerKeys;track scope){<app-native-starter />}</div>}@if(missingRoute===null&&(explicitLogin||!session.access())){<app-original-footer noticePrefix="/native-info" [compactShortVersion]="true" />}`})
export class NativeParticipantEntryComponent {
 readonly publicHeader=inject(NativePublicHeaderService);
 private clearStarterHeader:(()=>void)|undefined;
 private entryTabSubtitle:{value:string;release:()=>void}|undefined;
 readonly session=inject(NativeMonitorSessionService);readonly settings=inject(ApplicationSettingsService);
 get loginWelcome() {
  return resolveNativeLoginWelcomeText(this.settings.settings().customTexts,this.session.access()?.customTexts);
 }
 readonly assets=inject(NativeAssetContext);
 private readonly cts=inject(CustomtextService);private readonly router=inject(Router);private readonly dialog=inject(MatDialog);
 private readonly activeRoute=inject(ActivatedRoute);
 private readonly route=this.activeRoute.snapshot;
 private readonly starterNavigationInfo=this.router.getCurrentNavigation()?.extras.info;
 private readonly starterHome = viewChild<ElementRef<HTMLAnchorElement>>('starterHome');
 readonly directLoginName=this.route?.data.directLogin===true?this.route.queryParamMap.get('name'):null;
 readonly explicitLogin=this.route?.data.explicitLogin===true;
 readonly showPasswordNotice=this.explicitLogin&&this.starterNavigationInfo===ownPasswordChanged;
 readonly missingRoute=this.route?.data.notFound===true?this.route.queryParamMap.get('path')??'':null;
 private readonly legacyEntry=this.route?.data.legacyEntry;
 private get logoDestination(): string {
  if(this.missingRoute!==null)return '/native-start';
  if(this.explicitLogin||this.showCode)return '/native-start/login';
  return this.session.access()||this.legacyEntry==='starter'?'/native-start/starter':'/native-start/login';
 }
 get logoHref(): string {return new URL(this.logoDestination.slice(1),document.baseURI).pathname;}
 private readonly initialNavigation=this.router.getCurrentNavigation()?.previousNavigation===null;
 private singleActor:string|undefined;
 private readonly view=new AbortController();private logoutCleanup:(()=>void)|undefined;
 private readonly completions=inject(NativeTerminalCompletionService);
 private readonly testStarter=inject(NativeTestStarterService);
 readonly startingTest=signal(false);
 readonly startingCheck=signal(false);
 readonly refreshing=signal(false);
 readonly refreshFailed=signal(false);
 private textScope:AbortSignal|undefined;
 private readonly clearTexts=()=>this.cts.restoreDefault(true);
 readonly passwordStep=signal(false);readonly problem=signal('');name='';password='';showPassword=false;
 readonly codeProblem=signal('');
 private readonly loginFailure=inject(NativeLoginFailureService);
 readonly loginProblem=signal('');readonly loginProblemCode=signal(0);readonly loginProblemLevel=signal<'error'|'warning'>('error');
 clearLoginWarning(){this.loginProblem.set('');this.loginProblemCode.set(0);this.loginProblemLevel.set('error');}
 passwordKeyUp(event:KeyboardEvent){this.clearLoginWarning();if(typeof event.getModifierState==='function'&&event.getModifierState('CapsLock')){this.loginProblem.set('Feststelltaste ist aktiviert!');this.loginProblemLevel.set('warning');}}
 constructor(){
  this.assets.activate(this.view.signal);
  if(this.missingRoute===null)void this.session.prepareParticipantLogin();
  inject(NativeThemeContext).activate(this.view.signal);
  inject(NativeBackgroundService);
  inject(InterfaceModeService).select('original');
  // React to the router's completed fragment update. A window hashchange
  // handler races the router's own history navigation to the same URL.
  this.activeRoute.fragment.pipe(skip(1),takeUntil(fromEvent(this.view.signal,'abort'))).subscribe(fragment=>{
   if(fragment)queueMicrotask(()=>this.openOriginalLoginFragment());
  });
  effect(()=>{
   if(this.missingRoute!==null)return;
   const access=this.session.access(),restoring=this.session.restoring(),pending=restoring||this.session.busy();
   untracked(()=>{
    this.bindTexts(access?.customTexts??{});
    if(!restoring)this.updatePublicHeader(this.explicitLogin?null:access);
    if(access&&!pending&&this.initialNavigation&&!this.explicitLogin&&!this.directLoginName&&this.legacyEntry!=='starter'){
     if(this.legacyEntry==='dispatch')void this.startSingleTest(access,true);
     void this.startSingleCheck(access,this.legacyEntry==='dispatch');
    }
   });
  });
  this.restoreStarterHomeFocus(this.starterNavigationInfo);
  this.restoreTerminalRuntimeError(this.starterNavigationInfo);
  this.restoreSavedReport(this.starterNavigationInfo);
  if(this.directLoginName)void this.openDirectLogin(this.directLoginName);
  else if(this.missingRoute===null&&!this.explicitLogin&&this.session.access()&&!this.showCode)void this.refreshStarter();
 }
 private bindStarterNotice<T,R>(owner: AbortSignal,ref: MatDialogRef<T,R>): void {
  const scope=AbortSignal.any([owner,this.view.signal]);
  const retire=()=>{ref.componentRef?.location.nativeElement.remove();ref.close();};
  if(scope.aborted||owner!==this.session.accessSignal){retire();return;}
  scope.addEventListener('abort',retire,{once:true});
  ref.afterClosed().pipe(take(1)).subscribe(()=>scope.removeEventListener('abort',retire));
 }
 private restoreSavedReport(info: unknown): void {
  if (!(info instanceof SavedReportNotice)) return;
  afterNextRender(()=>{
   if(this.view.signal.aborted||info.actor.aborted||info.actor!==this.session.accessSignal)return;
   const ref=openSavedReportDialog(this.dialog,this.settings.effectiveThemeName()==='Primar');
   this.bindStarterNotice(info.actor,ref);
  });
 }
 private restoreTerminalRuntimeError(info: unknown): void {
  if (!info || typeof info !== 'object' || !('runtimeErrorNotice' in info) || !('runtimeErrorOwner' in info)) return;
  const handoff=info as TerminalRuntimeErrorHandoff;
  const {runtimeErrorNotice:notice,runtimeErrorOwner:owner,retireRunDialog}=handoff;
  handoff.runtimeErrorNotice=undefined;
  handoff.retireRunDialog=undefined;
  if (!notice) return;
  afterNextRender(()=>{
   const current=()=>owner===this.session.accessSignal&&!owner.aborted&&!this.view.signal.aborted;
   if (!current() || !this.session.access()?.claims.test?.length || this.explicitLogin || this.showCode || this.missingRoute!==null) return;
   retireRunDialog?.();
   const ref=this.dialog.open(ErrorDialogComponent,{
    data:{notice,reload:()=>{if(current())globalThis.location.reload();}},
    panelClass:'original-participant-error-dialog',disableClose:true,autoFocus:'dialog'
   });
   this.bindStarterNotice(owner,ref);
  });
 }
 private restoreStarterHomeFocus(info: unknown): void {
  if (!info || typeof info !== 'object' || !('starterHomeFocusOwner' in info)) return;
  const owner = info.starterHomeFocusOwner;
  afterNextRender(() => {
   const scope = this.session.accessSignal;
   if (owner !== scope || scope.aborted || this.view.signal.aborted ||
       !this.session.access()?.claims.test?.length || this.explicitLogin || this.showCode ||
       this.missingRoute !== null || !document.hasFocus() || document.activeElement !== document.body) return;
   this.starterHome()?.nativeElement.focus({preventScroll:true});
  });
 }
 private updatePublicHeader(access:OriginalAccessSet|null){
  if(this.view.signal.aborted)return;
  // An initial short link never visited the name form in this document.
  if(this.initialNavigation&&this.directLoginName&&!access)return;
  if(!access){this.clearStarterHeader=undefined;this.publicHeader.setTitle('Anmelden');}
  else if(!this.showCode)this.clearStarterHeader=this.publicHeader.setTitle('Übersicht');
  else{this.clearStarterHeader?.();this.clearStarterHeader=undefined;}
  const loginTitle=!this.directLoginName&&(!access||(this.showCode&&this.publicHeader.title()==='Anmelden'));
  const emptyStarter=!this.directLoginName&&isEmptyStarter(access);
  const keepsLoginTitle=emptyStarter&&
   (this.entryTabSubtitle?.value==='Anmelden'||this.starterNavigationInfo===this.session.accessSignal);
  const subtitle=loginTitle||keepsLoginTitle?'Anmelden':emptyStarter?'':undefined;
  if(this.entryTabSubtitle?.value!==subtitle){
   this.entryTabSubtitle?.release();
   this.entryTabSubtitle=subtitle===undefined?undefined:{value:subtitle,release:this.settings.claimTabSubtitle(subtitle)};
  }
 }
 async refreshStarter(){
  if(this.refreshing()||this.view.signal.aborted)return;
  this.refreshing.set(true);this.refreshFailed.set(false);this.problem.set('');
  const scope=this.session.accessSignal,current=()=>!this.view.signal.aborted&&!scope.aborted&&scope===this.session.accessSignal;
  try{await this.completions.whenSettled(scope);if(current())await this.session.refresh(this.view.signal);}
  catch(error){if(current()){this.refreshFailed.set(true);this.problem.set(error instanceof Error?error.message:'Die Übersicht konnte nicht aktualisiert werden.');}}
  finally{if(!this.view.signal.aborted)this.refreshing.set(false);}
 }
 private async startSingleCheck(access:OriginalAccessSet,replaceUrl=false){
  if(this.view.signal.aborted||this.session.access()!==access||this.singleActor===access.token||access.flags.includes('codeRequired')||access.claims.sysCheck?.length!==1||Object.keys(access.claims).length!==1)return;
  this.singleActor=access.token;
  const check=access.claims.sysCheck[0]!;
  // Do not offer a starter button while the single check is already opening.
  this.startingCheck.set(true);
  try{
   await this.router.navigate(['/check',check.workspaceId,check.id,'w'],{replaceUrl});
  }finally{
   if(!this.view.signal.aborted)this.startingCheck.set(false);
  }
 }
 private async startSingleTest(access:OriginalAccessSet,replaceUrl=false,fromLogin=false){
  const tests=access.claims.test;
  if(access.flags.includes('codeRequired')||tests?.length!==1||Object.keys(access.claims).length!==1||this.singleActor===access.token)return;
  this.singleActor=access.token;
  const scope=this.session.accessSignal;
  this.startingTest.set(true);
  try{
   const id=await this.testStarter.start(tests[0]!.id,this.view.signal);
   if(!this.view.signal.aborted&&!scope.aborted&&scope===this.session.accessSignal){
    const info=fromLogin?new NativeTestOpening(id,scope,'Anmelden','Anmelden'):undefined;
    await this.router.navigate(['/native-test',id],{replaceUrl,info});
   }
  }catch{
   // A failed automatic start leaves the signed-in user at the chooser.
  }finally{
   if(!this.view.signal.aborted)this.startingTest.set(false);
  }
 }
 private bindTexts(texts:Record<string,string>){
  const scope=this.session.accessSignal;if(this.textScope===scope)return;
  this.refreshFailed.set(false);this.problem.set('');this.codeProblem.set('');
  this.textScope?.removeEventListener('abort',this.clearTexts);this.clearTexts();this.textScope=scope;
  if(!scope.aborted){this.cts.addCustomTexts(texts);scope.addEventListener('abort',this.clearTexts,{once:true});}
 }
 // A direct link can be followed from the sign-in page, the starter or
 // the code form. Run the normal login flow again so that the new actor
 // gets their own claims, theme and asset assignments.
 private openOriginalLoginFragment():void {
  if(this.view.signal.aborted||this.session.restoring()||this.session.busy()||
     (this.session.access()&&this.session.purpose()!=='participant')||
     this.missingRoute!==null||this.directLoginName)return;
  const destination=originalParticipantBookmark(window.location.hash);
  if(destination?.startsWith('/native-start/direct?'))void this.router.navigateByUrl(destination,{replaceUrl:true});
 }
 private async openDirectLogin(name:string):Promise<void>{
  try{
   const access=await this.session.loginParticipant(name,undefined,this.view.signal);
   if(this.view.signal.aborted||this.session.access()!==access)return;
   // IQB's dispatcher starts a sole test or check on the first navigation.
   // A link followed in the same document opens the starter instead.
   if(this.initialNavigation){
    await this.startSingleTest(access,true);
    await this.startSingleCheck(access,true);
   }
   if(!this.view.signal.aborted&&this.session.access()===access){
    await this.router.navigate(['/native-start'],{replaceUrl:true});
   }
  }catch(error){
   if(this.view.signal.aborted||(error instanceof Error&&error.name==='AbortError'))return;
   this.session.problem.set('');
   if(error instanceof NativeMonitorHttpError)await this.loginFailure.show(error,this.view.signal,undefined,{direct:true});
   else this.problem.set('Problem bei der Anmeldung.');
  }
 }
 private async navigateAfterLogin(access:OriginalAccessSet):Promise<void>{
  if(access.claims.sysCheck?.length&&!access.flags.includes('codeRequired')&&Object.keys(access.claims).length===1){
   // A Systemcheck-only chooser keeps the caption from the same-document login.
   this.settings.claimTabSubtitle('Anmelden',this.session.accessSignal);
  }
  const returnTo=this.explicitLogin?this.activeRoute.snapshot.queryParamMap.get('returnTo'):null;
  // The empty Starter inherits a same-document login subtitle. Carry the
  // current access scope across the route replacement in transient navigation info.
  const starterNavigation=isEmptyStarter(access)
   ?{replaceUrl:true,info:this.session.accessSignal}
   :{replaceUrl:true};
  if(returnTo){
   const destination=originalParticipantReturnPath(returnTo);
   const route=destination==='/native-start/dispatch'&&!access.flags.includes('codeRequired')
    ?'/native-start/starter':destination;
   if(!await this.router.navigateByUrl(route,starterNavigation)&&!this.view.signal.aborted&&this.session.access()===access){
    await this.router.navigate(['/native-start'],starterNavigation);
   }
   return;
  }
  await this.startSingleTest(access,false,true);
  await this.startSingleCheck(access);
  // A new starter document refreshes on construction. Recheck the same
  // participant when the chooser opens in the existing login document.
  if(this.session.uiVersion&&!this.explicitLogin&&!access.flags.includes('codeRequired')&&
    this.singleActor!==access.token&&!this.view.signal.aborted&&this.session.access()===access){
   await this.refreshStarter();
  }
  if(this.explicitLogin&&!this.view.signal.aborted&&this.session.access()===access){
   await this.router.navigate(['/native-start'],starterNavigation);
  }
 }
 get showCode(){return this.legacyEntry!=='starter'&&(this.session.access()?.flags.includes('codeRequired')??false);}
 get ownerKeys(){this.session.access();this.session.busy();return [this.session.accessSignal];}
 get codeInputType():CodeInputType{const s=this.session.access()?.viewSettings;return s&&!Array.isArray(s)?s.codeInput?.type??'text-field':'text-field';}
 get codeLength(){const s=this.session.access()?.viewSettings;return s&&!Array.isArray(s)?s.codeInput?.length:undefined;}
 async submit(){if(this.session.busy()||this.startingTest()||this.name.trim().length<3||(this.passwordStep()&&this.session.passwordTransportUnavailable))return;this.problem.set('');const passwordStep=this.passwordStep();if(passwordStep)this.clearLoginWarning();else this.loginProblemCode.set(0);try{
  const access=await this.session.loginParticipant(this.name.trim(),passwordStep?this.password:'',this.view.signal);
  if(this.view.signal.aborted||this.session.access()!==access)return;
  this.bindTexts(access.customTexts);
  this.name='';
  this.password='';
  this.showPassword=false;
  this.passwordStep.set(false);
  await this.navigateAfterLogin(access);
 }catch(error){if(this.view.signal.aborted||(error instanceof Error&&error.name==='AbortError'))return;if(error instanceof NativeMonitorHttpError){
   this.loginProblemCode.set(error.status);
   if(!passwordStep){this.passwordStep.set(true);this.session.problem.set('');return;}
   const text=nativeLoginProblemText(error.status);
   if(text){this.passwordStep.set(false);this.name='';this.password='';this.loginProblem.set(text);this.loginProblemLevel.set('error');this.session.problem.set('');return;}
   this.loginProblem.set('Problem bei der Anmeldung.');this.loginProblemLevel.set('error');this.session.problem.set('');await this.loginFailure.show(error,this.view.signal);return;
  }this.problem.set(error instanceof Error?error.message:'Problem bei der Anmeldung.');}}
 async code(value:string){
  if(this.session.busy()||this.startingTest()||this.session.personTransportUnavailable)return;
  const fromLogin=this.entryTabSubtitle?.value==='Anmelden';
  this.problem.set('');
  this.codeProblem.set('');
  try{
   const access=await this.session.person(value,this.view.signal);
   if(this.view.signal.aborted||this.session.access()!==access)return;
   this.bindTexts(access.customTexts);
   await this.startSingleTest(access,false,fromLogin);
  }catch(error){
   if(this.view.signal.aborted||(error instanceof Error&&error.name==='AbortError'))return;
   this.session.problem.set('');
   if(error instanceof NativeMonitorHttpError){
    if(error.status===400)this.codeProblem.set('Der Code ist leider nicht gültig.');
    else this.problem.set(nativeLoginProblemText(error.status)??'Problem bei der Anmeldung.');
    return;
   }
   this.problem.set(error instanceof Error?error.message:'Problem bei der Anmeldung.');
  }
 }
 logoClick(event:MouseEvent):void {
  if(event.button!==0||this.missingRoute!==null||this.view.signal.aborted)return;
  const modified=event.ctrlKey||event.metaKey||event.shiftKey||event.altKey;
  if(!this.explicitLogin&&!this.showCode&&(this.session.access()||this.session.restoring())){
   // A live Starter stays owned by the current tab on modified activation.
   event.preventDefault();
   if(!modified&&!this.session.restoring())void this.router.navigateByUrl(this.logoDestination);
   return;
  }
  if(!modified)event.preventDefault();
  const destination = this.logoDestination;
  const pending = this.session.logout(), scope = this.session.accessSignal;
  this.name = '';
  this.password = '';
  this.showPassword = false;
  this.passwordStep.set(false);
  this.clearLoginWarning();
  this.codeProblem.set('');
  this.problem.set('');
  if (event.currentTarget instanceof HTMLAnchorElement) event.currentTarget.blur();
  // Start the same-document navigation before a later click can take priority.
  // The pending logout and retired credential requests continue in this document.
  const navigation = this.router.navigateByUrl(destination, { replaceUrl: true });
  void Promise.all([pending, navigation]).catch(error => {
    if (!this.view.signal.aborted && scope === this.session.accessSignal && !this.session.access()) {
      this.problem.set(error instanceof Error ? error.message : 'Abmeldung fehlgeschlagen.');
    }
  });
 }
 logout(){
  const scope=this.session.accessSignal;
  if(this.logoutCleanup||this.view.signal.aborted||scope.aborted)return;
  const claims=this.session.access()?.claims;
  const isOperator=['superAdmin','workspaceAdmin','testGroupMonitor'].some(key=>!!claims&&Object.hasOwn(claims,key));
  const ref=this.dialog.open(OriginalParticipantLogoutDialogComponent,{
   panelClass:'original-participant-logout-dialog',
   data:{customTexts:this.session.access()?.customTexts,safeMode:!isOperator&&this.settings.effectiveThemeName()==='Primar'},
   autoFocus:'dialog'
  });
  const subscriptions=new Subscription();
  let closing=false;
  const release=()=>{
   subscriptions.unsubscribe();
   if(this.logoutCleanup===retire)this.logoutCleanup=undefined;
  };
  const retire=()=>{
   release();
   ref.componentRef?.location.nativeElement.remove();
   if(!closing)ref.close();
  };
  this.logoutCleanup=retire;
  subscriptions.add(fromEvent(scope,'abort').subscribe(retire));
  // A cached destination can replace the starter while the dialog is still fading out.
  subscriptions.add(ref.beforeClosed().pipe(take(1)).subscribe(result=>{
   closing=true;
   if(result!==true||this.view.signal.aborted||scope!==this.session.accessSignal||scope.aborted)return;
   const pending=this.session.logout(),clearedScope=this.session.accessSignal;
   void pending.catch(error=>{
    if(!this.view.signal.aborted&&this.session.accessSignal===clearedScope&&!this.session.access())this.problem.set(String(error));
   });
  }));
  subscriptions.add(ref.afterClosed().pipe(take(1)).subscribe(release));
 }
 ngOnDestroy(){this.view.abort();this.clearStarterHeader?.();this.entryTabSubtitle?.release();this.logoutCleanup?.();this.textScope?.removeEventListener('abort',this.clearTexts);this.clearTexts();}
}

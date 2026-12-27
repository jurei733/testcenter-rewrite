import {type AfterViewInit,Component,ElementRef,ViewChild,computed,inject,signal} from '@angular/core';
import {resolveNativeEntryTexts} from '../../native-entry-texts';
import {AsyncPipe,NgTemplateOutlet} from '@angular/common';
import {Router} from '@angular/router';
import {MatAccordion,MatExpansionPanel,MatExpansionPanelHeader,MatExpansionPanelTitle} from '@angular/material/expansion';
import {NativeMonitorSessionService} from '../../native-monitor/native-session.service';
import type {OriginalTestGroupMonitorAccess} from '@testcenter-rewrite-app/contracts/original-session';
import {NativeTestOpening,NativeTestStarterService} from '../native-test-starter.service';
import {TestCardComponent} from './test-card.component';
import {MatButton} from '@angular/material/button';
import {OriginalToastService} from '../../original-toast.service';
import {takeStarterNotices} from '../native-starter-notices';
import {OriginalToastContainerComponent} from '../../original-toast-container.component';
import {downloadTextFile} from '../../download-text-file';
import {ApplicationSettingsService} from '../../application-settings.service';
import {customTextDefaults} from '../shared/objects/customTextDefaults';
import {AssetService} from '../shared/services/asset.service';
import {CustomtextService} from '../shared/services/customtext/customtext.service';
import {CustomtextPipe} from '../shared/pipes/customtext/customtext.pipe';
import {NativeMonitorIconComponent as MatIcon} from '../../native-monitor/native-monitor-icon.component';
import {AlertComponent} from '../shared/components/alert/alert.component';
@Component({selector:'app-native-starter',standalone:true,
 host:{role:'main','[class.participant-chooser]':'!!claims?.test?.length && !claims?.testGroupMonitor',
   '[class.has-scroll-hint]':'showScrollButton()'},
 imports:[MatButton,OriginalToastContainerComponent,TestCardComponent,AsyncPipe,NgTemplateOutlet,CustomtextPipe,MatAccordion,MatExpansionPanel,MatExpansionPanelHeader,MatExpansionPanelTitle,MatIcon,AlertComponent],
 providers:[NativeTestStarterService,AssetService,CustomtextService,OriginalToastService],styleUrls:['./starter.component.scss'],
 template:`<div class="intro"><img class="companion-image" [src]="assets.getAssetSrc('starterCompanion')" alt="companion-image"/><div class="flex-column"><p class="intro-heading">{{ entryTexts().greeting }}</p><p>{{ entryTexts().prompt }}</p></div></div>
 @if(problem()){<p role="alert">{{problem()}}</p>}
 <div class="cards">
 @if (showSearch) {
   @let label = 'Einträge suchen' | customtext:'login_starterSearchPlaceholder' | async;
   <input #searchInput class="starter-search" type="search" [attr.aria-label]="label" [placeholder]="label || ''"
     (input)="searchQuery = searchInput.value">
 }
 @if (showSearch && query && !hasVisibleEntries) {
   <p role="status">{{ 'Keine passenden Einträge gefunden.' | customtext:'login_starterSearchNoResults' | async }}</p>
 }
 @if(claims?.studyMonitor && (visibleStudies.length || !query)){<h2>Gesamte Studie überwachen</h2>@for(study of visibleStudies;track study.id){<tc-test-card [name]="study.label" buttonLabel="Studien-Monitor Starten" (select)="studyMonitor(study.id)" />}}
 <ng-template #testCardList>@for(booklet of visibleBooklets;track booklet.id;let i=$index){<tc-test-card [name]="booklet.name" [index]="i" [mode]="booklet.mode" [disabled]="!!starter.pendingBooklet()" [attr.data-cy]="'booklet-'+booklet.id" (select)="start(booklet.id)" />}</ng-template>
 @if(claims?.testGroupMonitor;as groups){@if(visibleGroups.length || !groups.length){<h2>Testgruppen-Überwachung</h2>}@for(group of visibleGroups;track $index;let i=$index){<tc-test-card [name]="group.label" [subLabel]="groupLabel(group)" buttonLabel="Gruppen-Monitor Starten" [disabled]="groupDisabled(group)" [attr.data-cy]="'gm-card-'+i" (select)="monitor(group)" />}
 @if(claims?.test&&visibility!=='hidden' && (visibleBooklets.length || !query)){<mat-accordion><mat-expansion-panel [expanded]="!!query || visibility!=='collapsed'"><mat-expansion-panel-header><mat-panel-title>{{'Testhefte anzeigen'|customtext:'gm_show_test'|async}}</mat-panel-title></mat-expansion-panel-header><ng-container [ngTemplateOutlet]="testCardList" /></mat-expansion-panel></mat-accordion>}}
 @if(visibleAttachments.length){<h2 class="tool-title">Aufgaben-Anhänge Verwalten</h2>@for(group of visibleAttachments;track group.id){<button mat-raised-button class="starter" (click)="attachmentManager(group.id)"><div class="starter-title">{{group.label}}</div><div>Anhänge Verwalten</div></button>}}
 @if(claims?.test&&!claims?.testGroupMonitor){<ng-container [ngTemplateOutlet]="testCardList" />}
 @if(claims?.sysCheck && (visibleChecks.length || !query)){<h2 class="tool-title">Systemcheck</h2>@for(check of visibleChecks;track check.workspaceId+':'+check.id){<button mat-raised-button class="starter" [attr.data-cy]="'syscheck-'+check.id" (click)="systemCheck(check.workspaceId,check.id)"><div>{{check.label}}</div><div>{{check.description}}</div></button>}}
 </div>
 @if((claims?.test&&!booklets.length)||!claims||!ObjectKeys(claims).length){<tc-alert level="info" role="status" customtext="login_noBookletsAvailable" text="Für diese Anmeldung wurde kein Test gefunden." />}
 <div #bottomSentinel class="sentinel"></div>@if(showScrollButton()){<button class="scroll-button" (click)="scrollDown()">Unten geht es weiter<mat-icon svgIcon="arrow_cool_down" /></button>}<div class="button-box">@if(claims?.review){<button matButton="tonal" data-cy="review-download" (click)="downloadReview()">Reviews downloaden</button>}</div><app-original-toast-container />`})
export class NativeStarterComponent implements AfterViewInit {
 readonly ObjectKeys=Object.keys;
 readonly session=inject(NativeMonitorSessionService);readonly starter=inject(NativeTestStarterService);readonly assets=inject(AssetService);
 private readonly toast=inject(OriginalToastService);
 private readonly settings=inject(ApplicationSettingsService);
 readonly entryTexts=computed(()=>resolveNativeEntryTexts(this.settings.settings().customTexts,this.session.access()?.customTexts));
 private readonly router=inject(Router);private readonly element=inject<ElementRef<HTMLElement>>(ElementRef);
 private readonly owner=new AbortController();private readonly scope=this.session.accessSignal;
 private readonly observer=new IntersectionObserver(([entry])=>this.showScrollButton.set(!entry.isIntersecting));
 @ViewChild('bottomSentinel',{static:true})private bottom!:ElementRef<HTMLElement>;
 readonly problem=signal('');readonly showScrollButton=signal(false);
 private verifyTimer:ReturnType<typeof setTimeout>|undefined;
 private releaseTab:(()=>void)|undefined;
 private starterSubtitle='';
 private readonly retire=()=>{if(this.verifyTimer!==undefined)clearTimeout(this.verifyTimer);this.verifyTimer=undefined;this.releaseTab?.();this.releaseTab=undefined;this.owner.abort();this.starter.ngOnDestroy();this.toast.ngOnDestroy();this.element.nativeElement.replaceChildren();};
 constructor(){
  this.scope.addEventListener('abort',this.retire,{once:true});
  if(!this.current)return;
  const navigation=this.router.getCurrentNavigation()??this.router.lastSuccessfulNavigation();
  if(navigation)for(const notice of takeStarterNotices(this.scope,navigation.id)){
   this.toast.show(notice.text,undefined,notice.remaining);
  }
  const access=this.session.access();
  const claims=this.claims;
  const key=claims?.testGroupMonitor||claims?.attachmentManager?'gm_headline':claims?.test?'login_subtitle':undefined;
  if(key){
   // Source takes the chooser subtitle once the verified access arrives.
   const configured=this.settings.loaded()?(this.settings.settings().customTexts[key]??customTextDefaults[key].defaultvalue):'';
   this.starterSubtitle=access?.customTexts[key]??configured;
   this.releaseTab=this.settings.claimTabSubtitle(this.starterSubtitle);
  }
  this.scheduleAccessCheck();
 }
 private scheduleAccessCheck(){
  if(!this.current)return;
  this.verifyTimer=setTimeout(async()=>{
   this.verifyTimer=undefined;
   try{await this.session.verifyAccess(this.owner.signal);}catch{ /* Current401/403 already retires the actor; transient failures keep its existing scope. */ }
   this.scheduleAccessCheck();
  },5000);
 }
 get claims(){
  const access=this.current?this.session.access():null;
  return access?.flags.includes('codeRequired')?{}:access?.claims;
 }
 get current(){return !this.owner.signal.aborted&&!this.scope.aborted&&this.scope===this.session.accessSignal;}
 get booklets(){return this.claims?.test?.map(claim=>({id:claim.id,name:claim.label,mode:(claim.flags.locked?'locked':claim.flags.running?'continue':this.claims?.testGroupMonitor?'view':'start') as 'locked'|'continue'|'view'|'start'}))??[];}
 searchQuery = '';
 get query(){return this.searchQuery.trim().toLowerCase();}
 private matches(...values:(string|undefined)[]){return values.some(value=>value?.toLowerCase().includes(this.query));}
 get visibleStudies(){return (this.claims?.studyMonitor ?? []).filter(entry=>this.matches(entry.label));}
 get visibleAttachments(){return (this.claims?.attachmentManager ?? []).filter(entry=>this.matches(entry.label));}
 get visibleGroups(){return (this.claims?.testGroupMonitor ?? []).filter(entry=>this.matches(entry.label,this.groupLabel(entry)));}
 get visibleChecks(){return (this.claims?.sysCheck ?? []).filter(entry=>this.matches(entry.label,entry.description));}
 get visibleBooklets(){return this.booklets.filter(entry=>this.matches(entry.name));}
 get hasVisibleEntries(){return this.visibleStudies.length || this.visibleAttachments.length || this.visibleGroups.length ||
   this.visibleChecks.length || ((!this.claims?.testGroupMonitor || this.visibility!=='hidden') && this.visibleBooklets.length);}
 get showSearch(){
   const mode=this.session.access()?.loginMode;
   return mode && mode!=='run-hot-return' && mode!=='run-hot-restart' &&
     (this.claims?.studyMonitor?.length || this.claims?.attachmentManager?.length || this.claims?.testGroupMonitor?.length ||
      this.claims?.sysCheck?.length || ((!this.claims?.testGroupMonitor || this.visibility!=='hidden') && this.booklets.length));
 }
 get visibility(){const settings=this.session.access()?.viewSettings;if(settings&&!Array.isArray(settings)&&'monitorBookletVisibility'in settings){const v=settings.monitorBookletVisibility;if(v==='collapsed'||v==='hidden')return v;}return 'visible';}
 groupLabel(group:OriginalTestGroupMonitorAccess){return Array.isArray(group.flags)?'':group.flags.subLabel;}
 groupDisabled(group:OriginalTestGroupMonitorAccess){return !Array.isArray(group.flags)&&!!(group.flags.scheduled||group.flags.expired);}
 async start(bookletName:string){
  if(!this.current)return;
  this.problem.set('');
  try{
   const id=await this.starter.start(bookletName,this.owner.signal);
   if(this.current)await this.router.navigate(['/native-test',id],{
    info:new NativeTestOpening(id,this.scope,'',this.starterSubtitle)
   });
  }catch(error){if(this.current)this.problem.set(error instanceof Error?error.message:'Problem beim Start.');}
 }
 async downloadReview(){
  if(!this.current)return;
  try{
   const csv=await this.session.exportReviews(this.owner.signal);
   if(!this.current)return;
   if(csv==='')this.toast.show('Keine Kommentare verfügbar.');
   else downloadTextFile({filename:'testcenter-reviews.csv',mediaType:'text/csv;charset=UTF-8',text:csv});
  }catch(error){if(this.current)this.problem.set(error instanceof Error?error.message:'Problem beim Herunterladen der Kommentare.');}
 }
 async systemCheck(workspaceId:string,id:string){if(this.current)await this.router.navigate(['/check',workspaceId,id,'w']);}
 async studyMonitor(workspace:string){if(this.current)await this.router.navigate(['/study-monitor',workspace]);}
 async attachmentManager(group:string){if(this.current)await this.router.navigate(['/attachment-manager',group]);}
 async monitor(group:OriginalTestGroupMonitorAccess){if(!this.current||this.groupDisabled(group))return;const profile=Array.isArray(group.flags)?'':group.flags.profile;await this.router.navigate(['/group-monitor',group.id,...(profile?[profile]:[])]);}
 ngAfterViewInit(){this.observer.observe(this.bottom.nativeElement);}
 scrollDown(){if(this.current)this.element.nativeElement.parentElement?.scrollBy({top:300,behavior:'smooth'});}
 ngOnDestroy(){this.scope.removeEventListener('abort',this.retire);this.observer.disconnect();this.retire();}
}

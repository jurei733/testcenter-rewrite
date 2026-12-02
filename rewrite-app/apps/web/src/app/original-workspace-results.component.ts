import {CommonModule} from '@angular/common';
import {ChangeDetectorRef,Component,EventEmitter,Input,Output,TemplateRef,ViewChild,inject,signal,type OnChanges,type OnDestroy} from '@angular/core';
import {MatButton} from '@angular/material/button';
import {MatCheckbox} from '@angular/material/checkbox';
import {MatDialog,MatDialogActions,MatDialogClose,MatDialogContent,MatDialogTitle,type MatDialogRef} from '@angular/material/dialog';
import {MatExpansionModule} from '@angular/material/expansion';
import {MatProgressBar} from '@angular/material/progress-bar';
import {MatSnackBar} from '@angular/material/snack-bar';
import {MatSort,MatSortHeader,type Sort} from '@angular/material/sort';
import {MatTableModule,MatTableDataSource} from '@angular/material/table';
import {MatTooltip} from '@angular/material/tooltip';
import {OriginalParticipantConfirmationDialogComponent} from './original-participant-confirmation-dialog.component';
import {OriginalWorkspaceFileIconComponent} from './original-workspace-file-icon.component';
import {OriginalWorkspaceFileNoticeComponent} from './original-workspace-file-notice.component';
import {OriginalToastContainerComponent} from './original-toast-container.component';
import {OriginalToastService} from './original-toast.service';
import {OriginalWorkspaceResultsController,type AnswerRow,type OriginalResultsView,type OriginalResultRow,type OriginalTestRow} from './original-workspace-results-controller';
import {createOriginalWorkspaceResultsTransport} from './original-workspace-results-http';
import {RewriteAppUiStateService} from './rewrite-app-ui-state.service';
import {downloadBlobFile} from './download-text-file';

const compactGroupLabelLength = 24;

@Component({selector:'app-original-workspace-results',standalone:true,
 providers:[OriginalToastService],
 imports:[CommonModule,MatButton,MatCheckbox,MatDialogActions,MatDialogClose,MatDialogContent,MatDialogTitle,
  MatExpansionModule,MatProgressBar,MatSort,MatSortHeader,MatTableModule,MatTooltip,
  OriginalWorkspaceFileIconComponent,OriginalWorkspaceFileNoticeComponent,OriginalToastContainerComponent],
 templateUrl:'./original-workspace-results.component.html',
 styleUrls:['./original-workspace-results.component.css','./original-workspace-tests.component.css']})
export class OriginalWorkspaceResultsComponent implements OnChanges,OnDestroy {
 @Input({required:true}) sessionToken='';
 @Input({required:true}) tenantKey='';
 @Input({required:true}) workspaceKey='';
 @Input({required:true}) view:OriginalResultsView='results';
 @Output() roleChange=new EventEmitter<''|'RO'|'RW'>();
 private readonly state=inject(RewriteAppUiStateService);
 private readonly changed=inject(ChangeDetectorRef);
 private readonly dialogs=inject(MatDialog);
 private readonly snacks=inject(MatSnackBar);
 private readonly toasts=inject(OriginalToastService);
 private destroyed=false;
 private detailsDialog:MatDialogRef<unknown>|null=null;
 private readonly answerDisplay=signal({query:'',limit:null as number|null});
 @ViewChild('resultDetails') private resultDetails?:TemplateRef<unknown>;
 @ViewChild('mixedDeletionDialog') private mixedDeletionDialog?:TemplateRef<unknown>;
 private deletion:MatDialogRef<unknown, boolean|string>|null=null;
 typedMixedWorkspaceKey='';
 hasLongGroupLabel=false;
 readonly resultDataSource=new MatTableDataSource<OriginalResultRow>([]);
 readonly displayedColumns=['selectCheckbox','groupName','bookletsStarted','numUnitsMin','numUnitsMax','numUnitsAvg','lastChange'];
 readonly groupDataSources=new Map<string,MatTableDataSource<OriginalTestRow>>();
 readonly controller=new OriginalWorkspaceResultsController(createOriginalWorkspaceResultsTransport(),
  ()=>({token:this.state.ops.adminSessionToken.trim(),tenantKey:this.tenantKey,workspaceKey:this.workspaceKey,view:this.view}),
  ()=>{if(!this.destroyed){
   this.resultDataSource.data=this.controller.rows;
   this.hasLongGroupLabel=this.view==='results' &&
    this.controller.rows.some(row=>row.groupLabel.length>compactGroupLabelLength);
   const names=new Set(this.controller.groups.map(g=>g.name));for(const key of this.groupDataSources.keys())if(!names.has(key))this.groupDataSources.delete(key);
   for(const group of this.controller.groups){let source=this.groupDataSources.get(group.name);if(!source){source=new MatTableDataSource<OriginalTestRow>([]);this.groupDataSources.set(group.name,source);}source.data=group.rows;}
   this.roleChange.emit(this.controller.role);this.changed.markForCheck();
  }});
 @ViewChild(MatSort) set sort(value:MatSort){if(this.view==='results')this.resultDataSource.sort=value;}
 get groupNames():string[]{return this.controller.groups.map(group=>group.name);}
 rowsFor(name:string):OriginalTestRow[]{return this.controller.groups.find(group=>group.name===name)?.rows??[];}
 getDataSourceForGroup(name:string):MatTableDataSource<OriginalTestRow>{return this.groupDataSources.get(name)!;}
 ngOnChanges():void{
  this.detailsDialog?.close();this.deletion?.close(false);void this.controller.connect();
 }
 ngOnDestroy():void{
  this.destroyed=true;this.detailsDialog?.close();this.deletion?.close(false);this.controller.destroy();
 }
 openGroupDetails(row:OriginalResultRow,trigger:HTMLButtonElement):void{
  if(this.detailsDialog||!this.resultDetails)return;
  this.answerDisplay.set({query:'',limit:null});
  void this.controller.openDetails(row);
  const details=this.controller.details;
  if(details?.group!==row)return;
  const dialog=this.dialogs.open(this.resultDetails,{
   id:'workspace-result-details',ariaLabelledBy:'workspace-result-details-title',ariaModal:true,
   autoFocus:'first-heading',restoreFocus:false,width:'60rem',maxWidth:'calc(100vw - 32px)'
  });
  this.detailsDialog=dialog;
  dialog.afterClosed().subscribe(()=>{
   this.detailsDialog=null;
   if(this.destroyed||this.controller.details!==details)return;
   this.controller.closeDetails();
   if(trigger.isConnected)trigger.focus();
  });
 }
 applyAnswerDisplay(event:SubmitEvent,filter:HTMLInputElement,limit:HTMLInputElement):void{
  event.preventDefault();
  if(!limit.validity.valid)return;
  this.answerDisplay.set({
   query:filter.value.trim().toLowerCase(),
   limit:limit.value===''?null:limit.valueAsNumber
  });
 }
 visibleAnswers(items:readonly AnswerRow[]):readonly AnswerRow[]{
  const {query,limit}=this.answerDisplay();
  const matches=query?items.filter(({loginKey,bookletKey,unitKey})=>
   [loginKey,bookletKey,unitKey].some(value=>value.toLowerCase().includes(query))):items;
  return limit===null?matches:matches.slice(0,limit);
 }
 setTableSorting(sort:Sort):void{
  this.controller.setTestSort(sort.active,sort.direction);
 }
 revealResultsSortHeader(event:FocusEvent):void {
  const scroller=event.currentTarget;
  const target=event.target;
  if(!(scroller instanceof HTMLElement)||scroller.scrollWidth<=scroller.clientWidth||
   !(target instanceof HTMLElement)||!target.matches(':focus-visible'))return;
  const header=target.closest('mat-header-cell[mat-sort-header]:not(.mat-column-groupName)');
  if(!header)return;
  // Chrome can leave a partly visible sort control at the edge of the scrollport.
  requestAnimationFrame(()=>{
   if(target.ownerDocument.activeElement===target)header.scrollIntoView({block:'nearest',inline:'nearest'});
  });
 }
 downloadResponsesCSV():void{void this.download('response');}
 downloadLogsCSV():void{void this.download('log');}
 downloadReviewsCSV():void{void this.download('review');}
 downloadNewReviewsCSV():void{void this.download('review',true);}
 downloadResultArchive():void{void this.download('archive');}
 private async download(type:'response'|'log'|'review'|'archive',enhanced=false):Promise<void>{
  const result=await this.controller.download(type,enhanced);
  if(!result||!result.current()||this.destroyed)return;
  if(!result.blob.size){this.toasts.show('Keine Daten verfügbar.');return;}
  if(result.canonical){downloadBlobFile(result);return;}
  const url=URL.createObjectURL(result.blob),link=document.createElement('a');link.href=url;
  link.download=result.filename;
  document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 deleteData():void{this.deleteSelectedSessions();}
 deleteSelectedSessions():void{
  const captured=this.controller.captureDeletion();if(!captured||this.deletion)return;
  const groups=this.view==='results',plural=captured.count>1;
  const message=groups?'Es werden alle Antwort- und Logdaten in der Datenbank für diese '+
   (plural?`${captured.count} Gruppen `:`Gruppe "${captured.groups[0]}" `)+'gelöscht. Fortsetzen?':
   `Sie haben ${plural?captured.count:'eine'} Test-Session${plural?'s':''} ausgewählt. Soll${plural?'en':''} diese gelöscht werden?`;
  const mixed=captured.workspaceKey!==undefined;
  if(mixed){
   if(!this.mixedDeletionDialog)return;
   this.typedMixedWorkspaceKey='';
   this.deletion=this.dialogs.open(this.mixedDeletionDialog,{panelClass:'original-participant-confirmation-dialog',
    autoFocus:'#mixed-results-workspace-key',ariaLabelledBy:'mixed-results-deletion-title',
    data:{workspaceKey:captured.workspaceKey,selection:plural?`${captured.count} ausgewählte Gruppen`:`Gruppe „${captured.groups[0]}“`}});
  }else{
   this.deletion=this.dialogs.open(OriginalParticipantConfirmationDialogComponent,{panelClass:'original-participant-confirmation-dialog',autoFocus:'dialog',
    data:{title:groups?'Löschen von Gruppendaten':'Löschen von Test-Sessions',message,confirmLabel:groups?'Gruppendaten löschen':'Löschen',
     cancelLabel:'Abbrechen',safeMode:false}});
  }
  this.deletion.afterClosed().subscribe(async accepted=>{
   this.deletion=null;
   if(this.destroyed||!captured.current()||(mixed?accepted!==captured.workspaceKey:accepted!==true))return;
   const outcome=await captured.confirm(typeof accepted==='string'?accepted:undefined);
   if(this.destroyed)return;
   const panelClass='original-workspace-report-snackbar';
   if(outcome==='deleted'&&this.controller.notice){
    this.snacks.open(this.controller.notice,groups?'OK':'Schließen',{panelClass,duration:groups?5000:3000});
   }else if(outcome==='failed'&&!groups){
    this.snacks.open('Fehler beim Löschen der Test-Sessions','Schließen',{panelClass});
   }
  });
 }
}

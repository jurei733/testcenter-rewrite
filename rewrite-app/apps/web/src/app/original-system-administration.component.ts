import { ChangeDetectorRef, Component, ElementRef, EventEmitter, Input, Output, ViewChild, inject, type OnChanges, type OnDestroy } from "@angular/core";
import { RouterLink, RouterLinkActive } from "@angular/router";
import { MatButton, MatFabButton, MatIconButton } from "@angular/material/button";
import { MatCheckbox } from "@angular/material/checkbox";
import { MatDialog, type MatDialogRef } from "@angular/material/dialog";
import { MatDivider } from "@angular/material/divider";
import { MatMenu, MatMenuTrigger } from "@angular/material/menu";
import { AccountDialogDirective } from "./account-dialog.directive";
import { MatProgressBar } from "@angular/material/progress-bar";
import { MatSort, MatSortHeader, type Sort } from "@angular/material/sort";
import { MatSnackBar } from "@angular/material/snack-bar";
import { MatTable, MatColumnDef, MatHeaderCellDef, MatHeaderCell, MatCellDef, MatCell,
  MatHeaderRowDef, MatHeaderRow, MatRowDef, MatRow } from "@angular/material/table";
import { MatTabNav, MatTabLink, MatTabNavPanel } from "@angular/material/tabs";
import { MatToolbar } from "@angular/material/toolbar";
import { MatTooltip } from "@angular/material/tooltip";
import { AppShellFacade } from "./app-shell.facade";
import { ApplicationSettingsService } from "./application-settings.service";
import { ConfirmationDialogService } from "./confirmation-dialog.service";
import { RewriteAppShellRequestService } from "./rewrite-app-shell-request.service";
import { RewriteAppUiStateService } from "./rewrite-app-ui-state.service";
import { RewriteAppShellPersistenceService } from "./rewrite-app-shell-persistence.service";
import {createOriginalAdministrationTransport,OriginalAdministrationHttpError} from "./original-administration-http";
import {productionApiRoutes} from "@testcenter-rewrite-app/contracts";
import { OriginalApplicationSettingsComponent } from "./original-application-settings.component";
import type { AdministrationSection } from "./administration-nav.component";
import { OriginalOverlayStylesComponent } from "./original-overlay-styles.component";
import { OriginalAdministrationIconComponent } from "./original-administration-icon.component";
import { OriginalAdministrationController } from "./original-administration-controller";
import {originalAdministrationModificationDate} from "./original-administration-input";
import type {OriginalAdmin} from "./original-administration-controller";
import type { OriginalWorkspace } from "./original-administration-controller";
import { OriginalAdministrationSurfaceStylesComponent } from "./original-administration-surface-styles.component";
import { OriginalTabVisibilityDirective } from "./original-tab-visibility.directive";
import { OriginalAdministrationEditorComponent, type OriginalAdministrationEditorData } from "./original-administration-editor.component";
import { OriginalParticipantLogoutDialogComponent } from "./original-participant-logout-dialog.component";
import { OriginalToastService } from "./original-toast.service";
import { OriginalToastContainerComponent } from "./original-toast-container.component";

// IQB Testcenter 19 Superadmin tables and header (MIT), using the Rewrite's
// native authorization, directories, complete matrices and aggregate APIs.
@Component({
  selector:"app-original-system-administration",standalone:true,
  imports:[OriginalApplicationSettingsComponent,RouterLink,RouterLinkActive,MatButton,MatFabButton,MatIconButton,MatCheckbox,MatDivider,
    MatMenu,MatMenuTrigger, AccountDialogDirective,MatProgressBar,MatSort,MatSortHeader,MatTable,MatColumnDef,MatHeaderCellDef,MatHeaderCell,
    MatCellDef,MatCell,MatHeaderRowDef,MatHeaderRow,MatRowDef,MatRow,MatTabNav,MatTabLink,MatTabNavPanel,OriginalTabVisibilityDirective,
    MatToolbar,MatTooltip,OriginalOverlayStylesComponent,OriginalAdministrationIconComponent,OriginalAdministrationSurfaceStylesComponent,OriginalToastContainerComponent],
  templateUrl:"./original-system-administration.component.html",
  styleUrls:["./original-login-theme.scss","./original-system-administration.component.css"]
})
export class OriginalSystemAdministrationComponent implements OnChanges, OnDestroy {
  @Input({required:true}) sessionToken = "";
  @Input() section: AdministrationSection = "users";
  @Input() highlightSection = true;
  @Output() sectionSelected = new EventEmitter<AdministrationSection>();
  readonly app = inject(AppShellFacade);
  readonly settings = inject(ApplicationSettingsService);
  private readonly persistence = inject(RewriteAppShellPersistenceService);
  private readonly nativeRequest=createOriginalAdministrationTransport();
  private readonly request = inject(RewriteAppShellRequestService);
  private readonly state = inject(RewriteAppUiStateService);
  private readonly changed = inject(ChangeDetectorRef);
  private readonly dialogs = inject(MatDialog);
  private readonly confirmation = inject(ConfirmationDialogService);
  private readonly toasts = inject(OriginalToastService);
  private readonly snackBar = inject(MatSnackBar);
  @ViewChild("directoryAdd", { read: ElementRef }) private directoryAdd?: ElementRef<HTMLButtonElement>;
  private lastNotice = "";
  private editor: MatDialogRef<OriginalAdministrationEditorComponent> | null = null;
  private logout: MatDialogRef<OriginalParticipantLogoutDialogComponent> | null = null;
  private confirmationId: number | null = null;
  private destroyed = false;
  private userSort: Sort = {active:"name",direction:""};
  private workspaceSort: Sort = {active:"name",direction:""};
  private permissionSort: Sort = {active:"label",direction:""};
  private readonly modificationDate = new Intl.DateTimeFormat("de-DE",{
    day:"2-digit",month:"2-digit",year:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"
  });
  formatModification(value: string | null): string {
    const date=originalAdministrationModificationDate(value);if(!date)return "";
    const parts=Object.fromEntries(this.modificationDate.formatToParts(date).map(part=>[part.type,part.value]));
    return `${parts["day"]}.${parts["month"]}.${parts["year"]} ${parts["hour"]}:${parts["minute"]}`;
  }
  readonly sections: Array<{id:AdministrationSection;label:string}> = [
    {id:"users",label:"Admins"},{id:"workspaces",label:"Arbeitsbereiche"},{id:"settings",label:"Einstellungen"}
  ];
  readonly directory = new OriginalAdministrationController(
    async(method,path,body,token,signal)=>{
      try{return await this.nativeRequest(method,path,body,token,signal);}
      catch(error){
        if(!this.destroyed&&this.state.ops.adminSessionToken.trim()===token&&error instanceof OriginalAdministrationHttpError&&error.error==="original_admin_session_invalid"){
          this.state.setAdminSessionToken("");this.state.ops.adminSessionView="";
          try{this.persistence.persistShellState();}catch{/* A storage failure cannot retain an active revoked capability. */}
          this.changed.markForCheck();
        }
        throw error;
      }
    },
    ()=>({token:this.state.ops.adminSessionToken.trim()}),
    ()=>{if(!this.destroyed){this.showNotice();this.changed.markForCheck();}},
    (previous,next)=>{
      if(this.destroyed||this.connectedToken!==previous||this.sessionToken.trim()!==previous||this.state.ops.adminSessionToken.trim()!==previous)return false;
      this.state.setAdminSessionToken(next);this.connectedToken=next;this.sessionToken=next;
      try{this.persistence.persistShellState();}catch{/* The renewed in-memory session remains valid. */}
      void this.refreshSessionMetadata(next);
      return true;
    }
  );
  private showNotice(): void {
    const notice=this.directory.notice;
    if (!notice) { this.lastNotice=""; return; }
    if (this.directory.busy || notice===this.lastNotice) return;
    this.lastNotice=notice;
    if (notice==="Arbeitsbereich hinzugefügt" || notice==="Arbeitsbereich geändert" || notice==="Arbeitsbereich gelöscht" ||
      (notice==="Zugriffsrechte geändert" && this.section==="workspaces")) {
      this.snackBar.open(notice==="Arbeitsbereich gelöscht"?"Arbeitsbereich(e) gelöscht":notice,
        "",{duration:notice==="Arbeitsbereich gelöscht"?3000:1000,panelClass:"original-workspace-report-snackbar"});
    } else if (notice!=="Administrator:in hinzugefügt") {
      this.toasts.show(notice==="Superadmin-Status geändert"?"Status geändert":notice);
    }
  }

  ngOnChanges(): void {
    // The token is an input so a new administrator cannot inherit a mounted
    // old administrator's directory, pending permissions or password dialog.
    if (this.sessionToken.trim() !== this.connectedToken) {
      this.editor?.close(false); this.logout?.close(false); this.closeOwnedConfirmation();
      this.connectedToken = this.sessionToken.trim();
      void this.directory.connect(this.connectedToken);
    }
  }
  private connectedToken = "";
  get selfId(): string { return this.directory.selfId; }
  private async refreshSessionMetadata(token:string):Promise<void>{
    try{
      const payload=await this.request.requestJson("Aktuelle Anmeldung",productionApiRoutes.admin.currentSession,true,{authorization:`Bearer ${token}`});
      if(!this.destroyed&&this.state.ops.adminSessionToken.trim()===token){this.state.ops.adminSessionView=JSON.stringify(payload,null,2);try{this.persistence.persistShellState();}catch{}this.changed.markForCheck();}
    }catch{/* The request service retires an actually invalid current canonical session. */}
  }
  get showDirectoryProblem(): boolean { return !!this.directory.problem && !this.editor && this.confirmationId===null; }
  private consumeDialogProblem(): string {
    const problem=this.directory.problem||"Die Aktion konnte nicht abgeschlossen werden.";
    if(!this.destroyed){this.directory.problem="";this.directory.problemCode="";this.changed.markForCheck();}
    return problem;
  }
  get users() {
    const values=[...this.directory.admins];
    if(this.userSort.direction)values.sort((a,b)=>this.direction(this.userSort)*a.name.localeCompare(b.name));
    return values;
  }
  get workspaces() {
    const values=[...this.directory.workspaces];
    if(this.workspaceSort.direction)values.sort((a,b)=>this.direction(this.workspaceSort)*(this.workspaceSort.active==="modification_timestamp"
      ?(a.latest_modification_ts??"").localeCompare(b.latest_modification_ts??"")
      :a.name.localeCompare(b.name)));
    return values;
  }
  private direction(sort: Sort): number { return sort.direction==="desc"?-1:1; }
  readonly trackUser = (_index:number,row:OriginalAdmin): string => row.id;
  readonly trackWorkspace = (_index:number,row:OriginalWorkspace): string => row.id;
  // Source recreates permission rows on owner selection, while checkbox edits
  // keep the same row. Reusing a previously clicked overflow cell on re-selection
  // also reuses its internal scroll position on narrow screens.
  readonly trackPermission = (_index:number,row:{adminUserId:string;workspaceId:string}): string =>
    JSON.stringify([this.directory.permissionViewEpoch,row.adminUserId,row.workspaceId]);
  get permissionRows() {
    const rows = this.directory.permissionRows(this.section==="users"?"users":"workspaces");
    if(this.permissionSort.direction)rows.sort((a,b)=>this.direction(this.permissionSort)*(this.permissionSort.active==="selectCheckbox"
      ?a.access.localeCompare(b.access):a.label.localeCompare(b.label)));
    return rows;
  }
  sortUsers(sort: Sort): void { this.userSort=sort; }
  sortWorkspaces(sort: Sort): void { this.workspaceSort=sort; }
  sortPermissions(sort: Sort): void { this.permissionSort=sort; }
  choose(section: AdministrationSection): void {
    if(this.directory.busy)return;
    this.directory.clearSelection(false);this.section=section;this.sectionSelected.emit(section);
  }
  private ownsDirectoryDialog(token:string,section:AdministrationSection):boolean {
    return !this.destroyed&&this.connectedToken===token&&this.sessionToken.trim()===token&&
      this.state.ops.adminSessionToken.trim()===token&&this.section===section;
  }
  private restoreDirectoryFocus(token:string,section:AdministrationSection):void {
    const button=this.directoryAdd?.nativeElement;
    if(!this.ownsDirectoryDialog(token,section)||!button||button.disabled)return;
    const {activeElement,body}=button.ownerDocument;
    if(activeElement===body||activeElement?.matches(':disabled'))button.focus({preventScroll:true});
  }
  private openEditor(kind: OriginalAdministrationEditorData["kind"], name = ""): void {
    if(this.destroyed || this.directory.busy || this.editor)return;
    const userId=this.directory.selectedAdminId,workspaceId=this.directory.selectedWorkspaceId;
    const token=this.connectedToken,section=this.section;
    this.editor=this.dialogs.open(OriginalAdministrationEditorComponent,{
      width:"600px",panelClass:"original-administration-editor-dialog",
      data:{kind,name,isSelfService:kind==="reset-password"&&userId===this.directory.selfId,submit:async value=>{
        if(!this.ownsDirectoryDialog(token,section))return "Die Anmeldung hat sich geändert. Bitte schließen Sie den Dialog.";
        const result=kind==="create-user"?await this.directory.createUser(value.name,value.password)
          :kind==="create-workspace"?await this.directory.createWorkspace(value.name)
          :kind==="rename-workspace"?await this.directory.renameWorkspace(workspaceId,value.name)
          :await this.directory.resetPassword(userId,value.password,userId===this.directory.selfId?value.oldPassword:undefined);
        if(result)return null;
        return this.ownsDirectoryDialog(token,section)?this.consumeDialogProblem():"Die Anmeldung hat sich geändert. Bitte schließen Sie den Dialog.";
      }} satisfies OriginalAdministrationEditorData
    });
    this.editor.afterClosed().subscribe(accepted=>{
      this.editor=null;
      if(this.destroyed)return;
      if(accepted&&kind!=="reset-password")this.restoreDirectoryFocus(token,section);
      this.changed.markForCheck();
    });
  }
  addUser(): void { this.openEditor("create-user"); }
  addWorkspace(): void { this.openEditor("create-workspace"); }
  renameWorkspace(): void { if(this.directory.selectedWorkspace)this.openEditor("rename-workspace",this.directory.selectedWorkspace.name); }
  resetPassword(): void { if(this.directory.selectedAdmin)this.openEditor("reset-password",this.directory.selectedAdmin.name); }

  async confirmAction(kind:"delete-user"|"delete-workspace"|"superadmin"): Promise<void> {
    const user=this.directory.selectedAdmin,workspace=this.directory.selectedWorkspace,token=this.connectedToken;
    const section=this.section;
    if(this.destroyed || this.directory.busy || this.confirmationId!==null || (kind==="delete-workspace"?!workspace:!user))return;
    const title=kind==="delete-workspace"?"Löschen von Arbeitsbereichen"
      :kind==="delete-user"?"Löschen von Administrator:innen":"Superadmin-Status ändern";
    const confirmLabel=kind==="delete-workspace"?"Arbeitsbereich(e) löschen":kind==="delete-user"?"Administrator:in löschen":"Bestätigen";
    const message=kind==="delete-workspace"?`Arbeitsbereich "${workspace!.name}" löschen?`
      :kind==="delete-user"?`Soll Administrator:in "${user!.name}" gelöscht werden?`
      :`Soll der Superadmin-Status von "${user!.name}" geändert werden?`;
    const pending=this.confirmation.confirm({title,message,confirmLabel,cancelLabel:"Abbrechen",
      originalPasswordDialog:{title:kind==="superadmin"?`Superadmin-Status ${this.directory.isSuperadmin(user!)?'entziehen':'setzen'}`:title,
        message:kind==="superadmin"?"":message,confirmLabel,wrapMessage:kind==="delete-workspace"},passwordSubmit:async password=>{
        if(this.destroyed || this.connectedToken!==token || this.sessionToken.trim()!==token)return "The administrator session changed. Cancel and review the operation again.";
        const result=kind==="delete-workspace"?await this.directory.deleteWorkspace(workspace!.id,password)
          :kind==="delete-user"?await this.directory.deleteUser(user!.id,password)
          :await this.directory.changeSuperadmin(user!.id,password);
        if(result){
          this.dialogs.getDialogById("globalConfirmationDialog")?.afterClosed().subscribe(()=>this.restoreDirectoryFocus(token,section));
          return null;
        }
        const wrongPassword=this.directory.problemCode==="admin_password_confirmation_invalid";
        const problem=this.consumeDialogProblem();
        return wrongPassword?"Incorrect current administrator password. Please try again.":problem;
      }});
    this.confirmationId=this.confirmation.dialog()?.requestId??null;
    await pending;this.confirmationId=null;
  }
  private closeOwnedConfirmation(): void {
    if(this.confirmationId!==null && this.confirmation.dialog()?.requestId===this.confirmationId)this.confirmation.resolve(false);
    this.confirmationId=null;
  }
  confirmLogout(trigger: MatMenuTrigger): void {
    if(this.destroyed || this.directory.busy || this.logout || this.app.originalOperatorSigningOut())return;
    const token=this.connectedToken,owner=this.state.adminSessionOwnerGeneration();
    trigger.closeMenu();
    this.logout=this.dialogs.open(OriginalParticipantLogoutDialogComponent,{
      panelClass:"original-participant-logout-dialog",data:{safeMode:false},
      autoFocus:"dialog",restoreFocus:true,ariaLabelledBy:"originalParticipantLogoutTitle",ariaDescribedBy:"originalParticipantLogoutMessage"
    });
    // The starter link can be activated before the close animation ends.
    // Submit the decision while this view still owns the operator session.
    const dialog=this.logout;
    dialog.afterClosed().subscribe(()=>{if(this.logout===dialog)this.logout=null;});
    dialog.beforeClosed().subscribe(accepted=>{
      if(accepted!==true || this.destroyed || this.logout!==dialog ||
        this.state.adminSessionOwnerGeneration()!==owner || !token || this.connectedToken!==token ||
        this.sessionToken.trim()!==token || this.state.ops.adminSessionToken.trim()!==token)return;
      void this.app.signOutOriginalOperator();
    });
  }
  ngOnDestroy(): void {
    this.destroyed=true;this.directory.destroy();this.editor?.close(false);this.logout?.close(false);this.closeOwnedConfirmation();
  }
}

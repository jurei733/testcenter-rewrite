import {Component,DestroyRef,ElementRef,Injector,afterNextRender,inject,signal,viewChild} from '@angular/core';
import {MatButton} from '@angular/material/button';
import {MAT_DIALOG_DATA,MatDialogActions,MatDialogContent,MatDialogRef,MatDialogTitle} from '@angular/material/dialog';
import {MatRadioButton,MatRadioGroup} from '@angular/material/radio';

import type {OriginalWorkspaceDependencyChoice} from '@testcenter-rewrite-app/contracts';
import type {OriginalWorkspaceDependencyChoiceAction} from './original-workspace-files-controller';
import type {ApiErrorLike} from './rewrite-app-api.service';

@Component({
  selector:'app-original-workspace-dependency-choice-dialog',
  imports:[MatButton,MatDialogActions,MatDialogContent,MatDialogTitle,MatRadioButton,MatRadioGroup],
  template:`
    <h2 mat-dialog-title>Dateizuordnung klären</h2>
    <mat-dialog-content [attr.aria-busy]="!!busy()">
      @if (choice(); as current) {
        <p>Die Datei <strong>{{current.referencingFileName}}</strong> verweist auf
          <strong>{{current.dependencyReference}}</strong>. Wählen Sie die passende Datei aus.</p>
        <mat-radio-group aria-label="Passende Datei" [value]="selected()"
          [disabled]="!!busy() || rereadRequired()" (change)="selected.set($event.value)">
          @for (candidate of current.candidates; track candidate.sourcePackageId) {
            <mat-radio-button [value]="candidate.sourcePackageId" [disabled]="!candidate.compatible">
              {{candidate.fileName}} @if (!candidate.compatible) { (nicht kompatibel) }
            </mat-radio-button>
          }
        </mat-radio-group>
      }
      @if (problem()) { <p role="alert">{{problem()}}</p> }
      @if (busy()) { <p role="status">{{busy()}}</p> }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button #closeButton [disabled]="!!busy()" (click)="dialog.close()">Schließen</button>
      @if (rereadRequired()) {
        <button mat-raised-button #rereadButton [disabled]="!!busy()" (click)="reread()">Zuordnung neu laden</button>
      } @else if (choice()) {
        <button mat-raised-button [disabled]="!selected() || !!busy()" (click)="save()">Zuordnung übernehmen</button>
      }
    </mat-dialog-actions>
  `,
  styles:[`
    mat-radio-group { display: flex; flex-direction: column; }
    mat-dialog-content { overflow-wrap: anywhere; }
  `]
})
export class OriginalWorkspaceDependencyChoiceDialogComponent {
  private readonly lifetime=inject(DestroyRef);
  private readonly injector=inject(Injector);
  private readonly host=inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly closeButton=viewChild('closeButton',{read:ElementRef<HTMLButtonElement>});
  private readonly rereadButton=viewChild('rereadButton',{read:ElementRef<HTMLButtonElement>});
  private readonly action:OriginalWorkspaceDependencyChoiceAction=inject(MAT_DIALOG_DATA);
  readonly dialog=inject(MatDialogRef<OriginalWorkspaceDependencyChoiceDialogComponent>);
  readonly choice=signal<OriginalWorkspaceDependencyChoice|null>(this.action.choice);
  readonly selected=signal<string|null>(null);
  readonly busy=signal('');
  readonly problem=signal('');
  readonly rereadRequired=signal(false);

  async save():Promise<void> {
    const choice=this.choice(), selected=this.selected();
    if(!choice || !selected || this.busy() || this.rereadRequired() || !this.isCurrent())return;
    this.problem.set('');
    this.busy.set('Die Zuordnung wird übernommen …');
    this.dialog.disableClose=true;
    try {
      const saved=await this.action.save(choice,selected);
      if(!this.isCurrent())return;
      if(saved)this.dialog.close();
      else this.requireReread('Die Dateizuordnung hat sich geändert. Laden Sie sie vor einer neuen Auswahl erneut.');
    } catch(error) {
      if(!this.isCurrent())return;
      const failure=error as ApiErrorLike|undefined;
      const code=failure?.error;
      if(failure?.statusCode===401 || failure?.statusCode===403 || failure?.statusCode===404){
        this.selected.set(null);
        this.choice.set(null);
        this.problem.set('Sie können diese Dateizuordnung mit der aktuellen Anmeldung nicht ändern.');
        this.focusAfterRender('close');
      }else if(code==='original_workspace_dependency_choice_stale'){
        this.requireReread('Die Dateizuordnung hat sich geändert. Laden Sie sie vor einer neuen Auswahl erneut.');
      }else if(code==='original_workspace_dependency_choice_incompatible'){
        this.requireReread('Die gewählte Datei ist nicht mehr kompatibel. Laden Sie die Dateizuordnung erneut.');
      }else{
        this.requireReread('Die Übernahme konnte nicht bestätigt werden. Laden Sie die Dateizuordnung erneut.');
      }
    } finally {
      this.busy.set('');
      this.dialog.disableClose=false;
    }
  }

  async reread():Promise<void> {
    if(!this.rereadRequired() || this.busy() || !this.isCurrent())return;
    this.problem.set('');
    this.busy.set('Die Dateizuordnung wird neu geladen …');
    try {
      const current=await this.action.reread();
      if(!this.isCurrent())return;
      this.choice.set(current);
      this.rereadRequired.set(false);
      if(!current)this.problem.set('Für diese Datei liegt keine offene Zuordnung mehr vor.');
      this.focusAfterRender(current?'candidate':'close');
    } catch{
      if(this.isCurrent()){
        this.problem.set('Die Dateizuordnung konnte nicht neu geladen werden.');
        this.focusAfterRender('reread');
      }
    } finally {
      this.busy.set('');
    }
  }

  private isCurrent():boolean {
    return !this.lifetime.destroyed && this.action.isCurrent();
  }

  private focusAfterRender(target:'candidate'|'reread'|'close'):void {
    afterNextRender(()=>{
      if(!this.isCurrent())return;
      const button=target==='candidate'?this.host.nativeElement.querySelector<HTMLInputElement>('input[type=radio]:enabled'):
        target==='reread'?this.rereadButton()?.nativeElement:undefined;
      (button??this.closeButton()?.nativeElement)?.focus();
    },{injector:this.injector});
  }

  private requireReread(message:string):void {
    this.selected.set(null);
    this.choice.set(null);
    this.rereadRequired.set(true);
    this.problem.set(message);
    this.focusAfterRender('reread');
  }
}

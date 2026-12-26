import {Component,inject} from '@angular/core';
import {MatButton} from '@angular/material/button';
import {MAT_DIALOG_DATA,MatDialogActions,MatDialogContent,MatDialogTitle} from '@angular/material/dialog';
import {MatExpansionPanel,MatExpansionPanelHeader,MatExpansionPanelTitle} from '@angular/material/expansion';
import UAParser from 'ua-parser-js';
import type {AppError} from './native-participant/app.interfaces';
import {NativeMonitorIconComponent as MatIcon} from './native-monitor/native-monitor-icon.component';
import {TestModeData} from './native-monitor/common/test-mode-data.class';
import {originalErrorTimestamp} from './original-error-timestamp';
import {OriginalOverlayStylesComponent} from './original-overlay-styles.component';
import {originalUiVersion} from './native-participant/original-participant-bookmark';

export type NativeErrorDialogData = {
  error: AppError;
  url: string;
  timestamp: number;
  reload: () => void;
  login?: string;
  message?: string;
  plainDescription?: boolean;
};

// Pinned Original shared/error-dialog, outside an active Test.
@Component({selector:'app-native-login-error',standalone:true,
 imports:[MatButton,MatDialogActions,MatDialogContent,MatDialogTitle,MatExpansionPanel,MatExpansionPanelHeader,MatExpansionPanelTitle,MatIcon,OriginalOverlayStylesComponent],
 template:`<app-original-overlay-styles /><h2 mat-dialog-title><mat-icon svgIcon="error" />{{data.error.label}}</h2>
 <mat-dialog-content>
  @if(data.error.errorId){<p><b>Error-Id:</b> {{data.error.errorId}} {{data.error.testMode ? '(test-mode: ' + data.error.testMode + ')' : ''}}</p>}
  @if(data.message){ <p [style.white-space]="modern ? 'pre-wrap' : null">{{data.message}}</p> }
  @else { @switch(data.error.type){
   @case('network'){Leider ist ein Verbindungsfehler aufgetreten.
    Prüfen Sie Ihre Internetverbindung, laden Sie die Seite neu und probieren es noch einmal.}
   @case('network_temporally'){Leider ist ein (vermutlich vorübergehender) Verbindungsfehler aufgetreten.
    Prüfen Sie Ihre Internetverbindung, laden Sie die Seite neu und probieren es noch einmal.}
   @case('session'){Haben Sie sich eventuell auf einem anderen Gerät oder Browserfenster angemeldet?
    Versuchen Sie, sich neu anzumelden.}
   @default{Es ist ein Programmfehler aufgetreten.
    Laden Sie die Seite neu und probieren es noch einmal. Sollte das Problem weiterhin bestehen bleiben,
    melden Sie es dem zuständigen Systemadministrator.}
  } }
  <mat-expansion-panel><mat-expansion-panel-header><mat-panel-title>Fehlerdetails</mat-panel-title></mat-expansion-panel-header>
   <h3>Fehlerbericht: {{data.error.label}}</h3>
   @if(data.plainDescription){<p>{{data.error.description}}</p>}
   @else{<p [innerHTML]="data.error.description"></p>}
   @if(data.error.errorId){<p><b>Error-Id:</b> {{data.error.errorId}}</p>}
   <p><b>Zeitpunkt:</b> {{timestamp}}</p><p><b>Url: </b>{{data.url}}</p>
   <p><b>Browser: </b>{{browser.browser.name}} {{browser.browser.version}}</p>
   <p><b>Betriebssystem: </b>{{browser.os.name}} {{browser.os.version}}</p>
   <p><b>Gerät: </b>{{browser.device.type}} {{browser.device.vendor}} {{browser.device.model}}</p>
   @if(!modern){<p><b>Booklet: </b></p>}
   <p><b>Login: </b>{{data.login ?? '??'}}</p>
   @if(!modern){<p><b>Mode: </b>{{defaultModeLabel}}</p>}
   <p>{{data.error.details}}</p>
  </mat-expansion-panel>
 </mat-dialog-content>
 <mat-dialog-actions><button mat-raised-button (click)="data.reload()" data-cy="close">Schließen und neu laden</button></mat-dialog-actions>`,
 styles:[`h3,b{font-family:"Nunito Sans Diagnostics","Nunito Sans",sans-serif}.mat-mdc-dialog-actions{--mat-dialog-actions-alignment:center}h2 mat-icon{margin-right:15px;color:#A92319}.mat-expansion-panel{margin-bottom:10px}`]})
export class NativeLoginErrorDialogComponent {
 readonly modern = originalUiVersion() === '19.2';
 readonly defaultModeLabel=TestModeData.labels['RUN-DEMO'];
 readonly data=inject<NativeErrorDialogData>(MAT_DIALOG_DATA);
 readonly timestamp=originalErrorTimestamp(this.data.timestamp);
 readonly browser=new UAParser().getResult();
}

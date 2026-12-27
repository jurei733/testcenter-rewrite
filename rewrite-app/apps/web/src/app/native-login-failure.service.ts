import {HttpErrorResponse,HttpHeaders} from '@angular/common/http';
import {Injectable,inject,type OnDestroy} from '@angular/core';
import {MatDialog,type MatDialogRef} from '@angular/material/dialog';
import {redactBugReportText} from '@testcenter-rewrite-app/contracts';
import {NativeMonitorHttpError,NativeMonitorSessionService} from './native-monitor/native-session.service';
import {nativeRequestError} from './native-participant/native-http-policy';
import {NativeLoginErrorDialogComponent} from './native-login-error-dialog.component';
import {AppError} from './native-participant/app.interfaces';
import {NativeErrorPresenterService} from './native-error-presenter.service';
import {openNativeSystemCheckInstallationError} from './native-system-check/native-system-check-installation-error';

/** Source's global error dialog, owned by the view that made the request. */
@Injectable()
export class NativeLoginFailureService implements OnDestroy {
 private readonly dialogs=inject(MatDialog);
 private readonly session=inject(NativeMonitorSessionService);
 private destroyed=false;
 private close:(()=>void)|undefined;
 constructor(){inject(NativeErrorPresenterService).register(openNativeSystemCheckInstallationError);}
 async show(error:NativeMonitorHttpError|AppError,view:AbortSignal,copy?:{label:string;description:string},
  context?:{login?:string;returnPath?:string;anonymous?:true;direct?:true;plainDescription?:boolean;message?:string}):Promise<void>{
  const scope=this.session.accessSignal;
  if(this.destroyed||view.aborted||scope.aborted)return;
  this.close?.();
  let retired=false,ref:MatDialogRef<NativeLoginErrorDialogComponent>|undefined;
  const current=()=>!retired&&!view.aborted&&!scope.aborted&&scope===this.session.accessSignal;
  const retire=()=>{
   if(retired)return;retired=true;
   view.removeEventListener('abort',retire);scope.removeEventListener('abort',retire);
   ref?.componentRef?.location.nativeElement.remove();ref?.close();
   if(this.close===retire)this.close=undefined;
  };
  this.close=retire;view.addEventListener('abort',retire,{once:true});scope.addEventListener('abort',retire,{once:true});
  try{
   // Preserve the asynchronous owner-retirement boundary with preloaded UI.
   await Promise.resolve();
   if(!current())return;
   let mapped:AppError;
   if(error instanceof AppError)mapped=error;
   else if(context?.anonymous&&(error.status===401||error.status===403)){
    const description='Bitte melden Sie sich erneut an, um den Gruppenmonitor zu öffnen.';
    mapped=nativeRequestError(new HttpErrorResponse({status:error.status,error:description}));
    mapped.details='HTTP '+error.status;
   }else{
    let payload:unknown=error.message;try{payload=JSON.parse(error.message);}catch{}
    mapped=nativeRequestError(new HttpErrorResponse({status:error.status,error:payload,
     statusText:error.response?.statusText,url:error.response?.url,headers:new HttpHeaders({...error.response?.errorId?{'error-id':error.response.errorId}:{},...error.response?.testMode?{'test-mode':error.response.testMode}:{}})}));
   }
   if(copy)mapped=new AppError(copy);
   mapped.description=redactBugReportText(mapped.description);mapped.details=redactBugReportText(mapped.details??'');
   const message=context?.direct&&this.session.uiVersion==='19.2'&&mapped.code===400
    ? 'Es ist ein Fehler aufgetreten. Eine mögliche Ursache ist eine unterbrochene Internetverbindung. Tritt der Fehler nach dem Neuladen erneut auf, kann die zuständige Administration weiterhelfen.'
    : undefined;
   ref=this.dialogs.open(NativeLoginErrorDialogComponent,{panelClass:'original-native-login-error-dialog',disableClose:true,autoFocus:'dialog',
    data:{error:mapped,message:context?.message ?? message,url:context?.anonymous?'':redactBugReportText(window.location.href),timestamp:Date.now(),
    login:context?.anonymous?undefined:context?.login,plainDescription:context?.plainDescription,reload:()=>{
     if(!current())return;
     retire();
     const expiredSession=mapped.type==='session';
     if(expiredSession&&!context?.anonymous)this.session.clear();
     const returnPath=expiredSession?'native-start':context?.returnPath??'native-start';
     window.location.href=new URL(returnPath,document.baseURI).href;
    }}});
   ref.afterClosed().subscribe(retire);
   if(!current())retire();
  }catch(problem){retire();throw problem;}
 }
 ngOnDestroy(){this.destroyed=true;this.close?.();}
}

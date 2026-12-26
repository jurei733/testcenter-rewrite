import {NativeHttpClient} from '../../../native-http-client';
import {Injectable,inject,type OnDestroy} from '@angular/core';
import {BehaviorSubject,fromEvent,defer,takeUntil,EMPTY,firstValueFrom} from 'rxjs';
import {NativeMonitorSessionService} from '../../../../native-monitor/native-session.service';
import {type AuthData,AppError} from '../../../app.interfaces';
@Injectable()
export class MainDataService implements OnDestroy {
 readonly session=inject(NativeMonitorSessionService);
 readonly http=inject(NativeHttpClient);
 readonly ownerScope=this.http.accessSignal;
 readonly appError$=new BehaviorSubject<AppError|null>(null);
 readonly appSubTitle$=new BehaviorSubject('');
 readonly appWindowHasFocus$=new BehaviorSubject(document.hasFocus());
 readonly postMessage$=defer(()=>this.ownerScope.aborted||!this.http.isCurrent?EMPTY:fromEvent<MessageEvent>(window,'message').pipe(takeUntil(fromEvent(this.ownerScope,'abort'))));
 // Protocol bounds of the pinned Original19 frontend and its bundled response SDK.
 readonly sysStatus={fileService:'unknown',broadcastingService:'unknown',cacheService:'unknown'};
 async refreshSysStatus(){
  const scope=this.ownerScope;if(scope.aborted||!this.http.isCurrent)return;
  try{const value=await firstValueFrom(this.http.get('/system/status'));if(!this.http.isCurrent||scope.aborted)return;for(const key of ['fileService','broadcastingService','cacheService'] as const){if(typeof value[key]!=='string')throw Error('Invalid native service status.');this.sysStatus[key]=value[key];}}
  catch(error){if(this.http.isCurrent&&!scope.aborted)this.appError=error instanceof AppError?error:new AppError({type:'backend',label:'Systemstatus nicht verfügbar',description:String(error)});}
 }
 readonly appConfig={fileServiceUri:'',veronaPlayerApiVersionMin:2,veronaPlayerApiVersionMax:6,iqbStandardResponseTypeMin:1,iqbStandardResponseTypeMax:5};
 // Switching focus to the Verona iframe can blur the window while the document remains focused.
 // A tab can also change visibility without notifying the parent window, for example while the Player owns focus.
 private readonly updateFocus = (event: Event) => this.appWindowHasFocus$.next(
  event.type === 'visibilitychange' ? !document.hidden : document.hasFocus()
 );
 constructor() {
  window.addEventListener('focus', this.updateFocus);
  window.addEventListener('blur', this.updateFocus);
  document.addEventListener('visibilitychange', this.updateFocus);
  if (this.ownerScope.aborted) this.retire();
  else this.ownerScope.addEventListener('abort', this.retire, {once:true});
 }
 getAuthData(){return this.http.isCurrent&&!this.ownerScope.aborted?this.session.access() as unknown as AuthData|null:null;}
 get isFullScreen(){
  const fullscreenDocument=document as Document & {webkitFullscreenElement?: Element | null};
  return !!(document.fullscreenElement||fullscreenDocument.webkitFullscreenElement);
 }
 set appError(value:AppError|null){this.appError$.next(value);}
 get appError(){return this.appError$.value;}
 reloadPage(resetAccess=false) {
  if (!this.http.isCurrent || this.ownerScope.aborted) return;
  if (this.session.uiVersion !== '19.2') {
   window.location.reload();
   return;
  }
  // Return through the dispatcher. It checks booklet locks, and offers the
  // role chooser again when a supervisor had opened a preview.
  if (resetAccess) this.session.clear(this.session.access()?.token);
  window.location.replace(new URL(resetAccess ? 'native-start/login' : 'native-start/dispatch', document.baseURI));
 }
 clearErrorBuffer(){this.appError$.next(null);}
 private retired=false;
 private retire = () => {
  if (this.retired) return;
  this.retired = true;
  window.removeEventListener('focus', this.updateFocus);
  window.removeEventListener('blur', this.updateFocus);
  document.removeEventListener('visibilitychange', this.updateFocus);
  this.appError$.next(null);
  this.appSubTitle$.next('');
  this.appError$.complete();
  this.appWindowHasFocus$.complete();
  this.appSubTitle$.complete();
 };
 ngOnDestroy(){this.ownerScope.removeEventListener('abort',this.retire);this.retire();}
}

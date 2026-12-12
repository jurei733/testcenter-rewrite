import {observeNativeRealtime} from '../../native-realtime';
import {Injectable,inject} from '@angular/core';
import {isOriginalMonitorProfile} from '@testcenter-rewrite-app/contracts';
import {BehaviorSubject,defer,Observable,of,Subject} from 'rxjs';
import {catchError,filter,map,tap,takeUntil} from 'rxjs/operators';
import type {BookletError,CommandResponse,Profile,TestSessionData} from './group-monitor.interfaces';
import type {ConnectionStatus} from '../shared/shared.module';
import {NativeMonitorHttpError,NativeMonitorSessionService} from '../native-session.service';
import {parseNativeMonitorBroadcast,parseNativeMonitorObservedSnapshot,parseNativeMonitorSnapshot,nativeMonitorSelectionBody,nativeMonitorBookletFileId} from '../native-monitor-wire';
import {AppError} from '../../native-participant/app.interfaces';
@Injectable()
export class BackendService {
 private readonly session=inject(NativeMonitorSessionService);
 readonly connectionStatus$=new BehaviorSubject<ConnectionStatus>('initial');
 readonly problem$=new BehaviorSubject('');
 readonly requestFailure$=new Subject<{error:NativeMonitorHttpError|AppError;owner:AbortSignal;accessRejected?:true}>();
 private readonly connectionClosed=new Subject<void>();
 private monitorView=new AbortController();
 readonly connectionClosed$=this.connectionClosed.asObservable();
 get cacheIdentity(){return this.session.access();}
 get accessSignal(){return this.session.accessSignal;}
 pendingFinishTargets(group:string){return this.session.pendingFinishTargets(group);}
 rememberFinishTargets(group:string,ids:string[]){this.session.rememberFinishTargets(group,ids); }
 private request(method:string,path:string,body?:unknown,raw=false):Observable<string>{
  return new Observable(subscriber=>{
   const abort=new AbortController();
   void this.session.text(method,path,body,undefined,raw,abort.signal)
    .then(text=>{if(!subscriber.closed){subscriber.next(text);subscriber.complete();}})
    .catch(error=>{if(!subscriber.closed)subscriber.error(error);});
   return()=>abort.abort();
  });
 }
 getSessionsMonitor(groupName:string):Observable<TestSessionData[]>{
  return this.request('GET','/monitor/group/'+encodeURIComponent(groupName)+'/test-sessions').pipe(map(parseNativeMonitorSnapshot));
 }
 observeSessionsMonitor(groupName:string):Observable<TestSessionData[]>{
  const scope=this.session.accessSignal;
  const path='/monitor/group/'+encodeURIComponent(groupName)+'/test-sessions';
  return defer(()=>{
   let projectionFailed=false;
   return observeNativeRealtime<TestSessionData[]>({channel:'test-sessions',scope,current:()=>scope===this.session.accessSignal&&!scope.aborted,
   read:async(signal)=>{
    let subscribeToken:string|null=null;
    const text=await this.session.monitorSnapshot(path,signal,value=>{subscribeToken=value;},(status,owner)=>{
     this.requestFailure$.next({error:new NativeMonitorHttpError(status,''),owner,accessRejected:true});
    })
     .catch(error=>{
      if(!(error instanceof TypeError)||signal.aborted)throw error;
      // Fetch reports a network outage as TypeError. Original XHR reports status 0.
      throw new NativeMonitorHttpError(0,'error',{url:path,statusText:'Unknown Error'});
     });
    signal.throwIfAborted();
    try{
     const data=parseNativeMonitorObservedSnapshot(text);
     return data===null?null:{data,subscribeToken};
    }catch(error){
     if(error instanceof SyntaxError){
      throw new AppError({label:'Unbekanntes Verbindungsproblem',type:'network',
       description:'Die Antwort enthält kein gültiges JSON.',details:'Http failure during parsing for '+path});
     }
     // Original loses the row projection after a type error but keeps the
     // authenticated transport running until the Monitor is reopened.
     projectionFailed=true;
     this.requestFailure$.next({error:new AppError({label:'Programmfehler: TypeError',type:'script',
      description:'Die Antwort enthält ungültige Sitzungsdaten.',details:'Erwartet wurde eine Liste gültiger Sitzungen.'}),owner:signal});
     return {data:undefined,subscribeToken};
    }
   },
   decode:parseNativeMonitorBroadcast,revalidate:()=>this.session.verifyAccess(scope),
   onConnecting:()=>this.connectionStatus$.next('ws-offline'),
   status:status=>{this.connectionStatus$.next(status);if(status==='polling-sleep'||status==='ws-online')this.problem$.next('');},
   error:(error,owner)=>{
    // A failed HTTP snapshot waits for the Original's explicit reload.
    // A revoked access is already retired by the request before this runs.
    if(error instanceof NativeMonitorHttpError||error instanceof AppError){
     this.requestFailure$.next({error,owner});return 'wait-for-reload';
    }
    this.problem$.next(error instanceof Error?error.message:'Verbindungsfehler');
   }
   }).pipe(filter(()=>!projectionFailed),takeUntil(this.connectionClosed));
  });
 }
 cutConnection(){this.monitorView.abort();this.monitorView=new AbortController();this.connectionClosed.next();this.connectionStatus$.next('initial');this.problem$.next('');}
 getBooklet(name:string):Observable<string|BookletError>{return this.request('GET','/booklet/'+encodeURIComponent(nativeMonitorBookletFileId(name))).pipe(catchError(error=>of({error:error.status===404?'missing-file':'general',species:null} as BookletError)));}
 private write(path:string,ids:string[],fields:Record<string,unknown>={},method='POST'):Observable<CommandResponse>{
  const owner=AbortSignal.any([this.monitorView.signal,this.accessSignal]);
  return this.request(method,path,nativeMonitorSelectionBody(ids,fields),true).pipe(map(()=>({commandType:String(fields['keyword']??(path.endsWith('/unlock')?'unlock':'lock')),testIds:ids})),tap(()=>this.problem$.next('')),catchError(error=>{
   if(path==='/monitor/command'&&error instanceof NativeMonitorHttpError&&error.status===410){
    if(!owner.aborted)this.requestFailure$.next({error,owner});
   }else this.problem$.next(error instanceof Error?error.message:'Befehl fehlgeschlagen');
   throw error;
  }));
 }
 command(keyword:string,args:string[],testIds:string[]):Observable<CommandResponse>{return this.write('/monitor/command',testIds,{keyword,arguments:args,timestamp:Date.now()/1000},'PUT');}
 unlock(group:string,ids:string[]){return this.write('/monitor/group/'+encodeURIComponent(group)+'/tests/unlock',ids);}
 lock(group:string,ids:string[]){return this.write('/monitor/group/'+encodeURIComponent(group)+'/tests/lock',ids);}
 getProfile(id:string):Observable<Profile>{
  return this.request('GET','/monitor/profile/'+encodeURIComponent(id)).pipe(map(text=>{
   const profile:unknown=JSON.parse(text);
   if(!isOriginalMonitorProfile(profile))throw new TypeError('Ungültiges Monitorprofil.');
   return profile as Profile;
  }));
 }
}

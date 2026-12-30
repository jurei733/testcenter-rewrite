import type {PreparedNativePlayerDocument} from './native-player-html';

type PlayerFeatures = Pick<PreparedNativePlayerDocument, 'restoresAuthoredPageIds' | 'flushSimpleInput'>;
type PendingReport = {target: string; settled: Promise<boolean>; finish: (continueMove: boolean) => void};

export interface NativePlayerLease {
 readonly nonce:string;
 readonly alias:string;
 readonly frame:HTMLIFrameElement;
 readonly current:()=>boolean;
 readonly signal:AbortSignal;
 readonly restoresAuthoredPageIds:boolean;
 readonly flushSimpleInput?:boolean;
 state:'waiting'|'preparing'|'active'|'retired';
}
const types=new Set(['vopReadyNotification','vopStateChangedNotification','vopUnitNavigationRequestedNotification','vopWindowFocusChangedNotification','vopRuntimeErrorNotification','vopWidgetCall']);
/** One opaque, actor/run-owned channel. No ambient window or alias-only trust. */
export class NativePlayerChannel {
 private lease:NativePlayerLease|undefined;
 private readonly pending: Partial<Record<'page' | 'input', PendingReport>> = {};
 prepareReload(): Promise<boolean> | undefined {
  // A reload during an ordinary navigation must not cancel its pending receipt.
  if (!this.ownedLease()?.flushSimpleInput) return;
  return this.pending.input?.settled ?? this.requestInputReport('reload');
 }
 prepareUnitMove(): Promise<boolean> | undefined {
  return this.requestInputReport('move');
 }
 private requestInputReport(reason: 'move' | 'reload'): Promise<boolean> | undefined {
  const page = this.pending.page?.settled;
  const lease = this.ownedLease();
  if (!lease?.flushSimpleInput || lease.state !== 'active') return page;
  const requestId = crypto.randomUUID();
  const input = this.expectReport(lease, 'input', requestId);
  lease.frame.contentWindow!.postMessage({
   type: 'tcSimpleFlushInput', sessionId: lease.nonce, requestId, queuedOnly: reason === 'reload'
  }, '*');
  return page ? Promise.all([page, input]).then(([a, b]) => a && b && this.isCurrent(lease)) : input;
 }
 // Some players debounce their state even after a host page command. Allow
 // that report to reach the unit buffer before an immediate unit change.
 // A silent player must not strand the participant or invent a saved page.
 private expectReport(lease: NativePlayerLease, kind: 'page' | 'input', target: string): Promise<boolean> {
  this.pending[kind]?.finish(false);
  let resolve!: (owned: boolean) => void;
  const promise = new Promise<boolean>(done => { resolve = done; });
  const finish = (continueMove: boolean) => {
   if (this.pending[kind]?.settled !== promise) return;
   delete this.pending[kind];
   clearTimeout(deadline);
   resolve(continueMove && this.isCurrent(lease));
  };
  // The shipped Simple 5.2 player batches page reports for a full second.
  const deadline = setTimeout(() => finish(true), 1_250);
  this.pending[kind] = {target, settled: promise, finish};
  return promise;
 }
 private readonly lifetimes=new WeakMap<NativePlayerLease,AbortController>();
 private readonly holds=new WeakMap<NativePlayerLease,{previous:boolean;tokens:Set<symbol>}>();
 private runHolds=0;
 private releaseRunFrame?:()=>void;
 private readonly retire=()=>this.clear();
 constructor(private readonly scope:AbortSignal,private readonly current:()=>boolean){scope.addEventListener('abort',this.retire,{once:true});}
 bind(frame:HTMLIFrameElement,alias:string,current:()=>boolean,features?:PlayerFeatures):NativePlayerLease{
  const {restoresAuthoredPageIds = false, flushSimpleInput = false} = features ?? {};
  this.clear();const lifetime=new AbortController();const lease:NativePlayerLease={nonce:crypto.randomUUID(),alias,frame,current,signal:lifetime.signal,restoresAuthoredPageIds,flushSimpleInput,state:'waiting'};this.lifetimes.set(lease,lifetime);
  if(this.scope.aborted||!this.current()){lease.state='retired';frame.remove();lifetime.abort();return lease;}
  this.lease=lease;
  if(this.runHolds)this.releaseRunFrame=this.hold();
  return lease;
 }
 isCurrent(lease:NativePlayerLease):boolean{return this.lease===lease&&lease.state!=='retired'&&!this.scope.aborted&&this.current()&&lease.current()&&lease.frame.isConnected&&!!lease.frame.contentWindow;}
 ownedLease():NativePlayerLease|undefined{return this.lease&&this.isCurrent(this.lease)?this.lease:undefined;}
 receive(event:MessageEvent):{lease:NativePlayerLease;message:Record<string,any>}|undefined{
  const lease=this.lease,data:unknown=event.data;
  if(!lease||!this.isCurrent(lease)||event.source!==lease.frame.contentWindow||event.origin!=='null'||!data||typeof data!=='object'||Array.isArray(data))return;
  const message=data as Record<string,any>;
  if (message['type'] === 'tcSimpleInputFlushed') {
   const input = this.pending.input;
   if (input && lease.state === 'active' && message['sessionId'] === lease.nonce &&
       message['requestId'] === input.target) input.finish(true);
   return;
  }
  if(typeof message['type']!=='string'||!types.has(message['type']))return;
  if(message['type']==='vopReadyNotification'){
   if(lease.state!=='waiting')return;
  }else{
   if(lease.state!=='active')return;
   if(message['type']==='vopWindowFocusChangedNotification'){
    if(typeof message['hasFocus']!=='boolean'||(message['sessionId']!==undefined&&message['sessionId']!==lease.nonce))return;
   }else if(message['sessionId']!==lease.nonce)return;
  }
  if (message['type'] === 'vopStateChangedNotification' && this.pending.page) {
   const page = message['playerState']?.currentPage;
   if ((typeof page === 'string' || typeof page === 'number') && String(page) === this.pending.page.target) {
    // The host consumes the accepted notification synchronously. Awaiters
    // resume in a microtask, after the page and answer have been recorded.
    this.pending.page.finish(true);
   }
  }
  return {lease,message:{...message,sessionId:lease.alias}};
 }
 beginReady(lease:NativePlayerLease):boolean{if(!this.isCurrent(lease)||lease.state!=='waiting')return false;lease.state='preparing';return true;}
 completeReady(lease:NativePlayerLease):boolean{if(!this.isCurrent(lease)||lease.state!=='preparing')return false;lease.state='active';return true;}
 send(message:unknown):void{
  const lease=this.lease;if(!lease||!this.isCurrent(lease)||lease.state!=='active'||!message||typeof message!=='object'||Array.isArray(message))return;
  const data=message as Record<string,unknown>;if(data['sessionId']!==lease.alias)return;
  // Opaque sandbox origins require '*'; the target is the bound private frame.
  lease.frame.contentWindow!.postMessage({...data,sessionId:lease.nonce},'*');
  if (data['type'] === 'vopPageNavigationCommand' && typeof data['target'] === 'string') {
   this.pending.input?.finish(false);
   void this.expectReport(lease, 'page', data['target']);
  }
 }
 hold():()=>void{
  const lease=this.lease;if(!lease||!this.isCurrent(lease))return()=>{};
  const state=this.holds.get(lease)??{previous:!!lease.frame.inert,tokens:new Set<symbol>()},token=Symbol();
  state.tokens.add(token);this.holds.set(lease,state);lease.frame.inert=true;
  return()=>{if(!state.tokens.delete(token)||state.tokens.size)return;if(this.isCurrent(lease))lease.frame.inert=state.previous;this.holds.delete(lease);};
 }
 holdRun():()=>void{
  if(this.runHolds++===0)this.releaseRunFrame=this.hold();
  let released=false;
  return ()=>{
   if(released)return;
   released=true;
   if(--this.runHolds===0){this.releaseRunFrame?.();this.releaseRunFrame=undefined;}
  };
 }
 clear(expected?:NativePlayerLease):void{
  if(expected&&this.lease!==expected)return;
  this.pending.page?.finish(false);
  this.pending.input?.finish(false);
  this.releaseRunFrame?.();this.releaseRunFrame=undefined;
  const lease=this.lease;this.lease=undefined;
  if(lease){lease.state='retired';lease.frame.remove();this.lifetimes.get(lease)?.abort();this.lifetimes.delete(lease);}
 }
 destroy():void{this.scope.removeEventListener('abort',this.retire);this.clear();}
}

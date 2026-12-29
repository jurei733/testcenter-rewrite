import {Injectable,inject,signal} from '@angular/core';
import {NativeMonitorSessionService} from '../native-monitor/native-session.service';

/** Only this in-document navigation may carry the previous view's caption.
 * Angular's transient navigation info stays out of bookmarks and history. */
export class NativeTestOpening {
 constructor(
  readonly testId: string,
  readonly scope: AbortSignal,
  readonly header: 'Anmelden' | '',
  readonly subtitle: string
 ) {}
}

/** A card names a Booklet. Only the native server creates/resumes its Test ID. */
@Injectable()
export class NativeTestStarterService {
 private readonly session=inject(NativeMonitorSessionService);
 readonly pendingBooklet=signal('');
 private retired=false;
 private attempt:{scope:AbortSignal;owner:AbortSignal;cancel:AbortController}|undefined;
 async start(bookletName:string,owner:AbortSignal):Promise<string>{
  owner.throwIfAborted();
  if(this.retired)throw new DOMException('Die Ansicht wurde beendet.','AbortError');
  const scope=this.session.accessSignal,access=this.session.access();
  scope.throwIfAborted();
  const claim=access?.claims.test?.find(item=>item.id===bookletName);
  if(!access||!claim||claim.flags.locked)throw new Error('Dieser Test ist nicht freigegeben.');
  if(this.attempt?.scope===scope&&!this.attempt.owner.aborted&&!this.attempt.cancel.signal.aborted)throw new Error('Ein Test wird bereits geöffnet.');
  this.attempt?.cancel.abort();
  const attempt={scope,owner,cancel:new AbortController()};this.attempt=attempt;this.pendingBooklet.set(bookletName);
  const retire=()=>{attempt.cancel.abort();if(this.attempt===attempt){this.attempt=undefined;this.pendingBooklet.set('');}};
  scope.addEventListener('abort',retire,{once:true});owner.addEventListener('abort',retire,{once:true});
  try{
   const pendingId = this.session.text('PUT', '/test', {bookletName}, access.token, false,
    AbortSignal.any([owner, attempt.cancel.signal]));
   // Overlap loading the route code with the server round trip. Only the
   // router may activate it, after the response and scope checks below.
   // A failed speculative fetch must not mask a server error or cancel a Test.
   void import('./native-routes').catch(() => undefined);
   const raw = await pendingId;
   owner.throwIfAborted();scope.throwIfAborted();attempt.cancel.signal.throwIfAborted();
   if(scope!==this.session.accessSignal)throw new DOMException('Die Sitzung wurde beendet.','AbortError');
   const id=raw.trim();
   if(!/^[1-9]\d*$/.test(id)||BigInt(id)>9223372036854775807n)throw new Error('Der Server hat keine gültige Test-ID geliefert.');
   return id;
  }finally{scope.removeEventListener('abort',retire);owner.removeEventListener('abort',retire);if(this.attempt===attempt){this.attempt=undefined;this.pendingBooklet.set('');}}
 }
 ngOnDestroy(){this.retired=true;this.attempt?.cancel.abort();this.attempt=undefined;this.pendingBooklet.set('');}
}

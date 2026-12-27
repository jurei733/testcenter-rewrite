import {inject} from '@angular/core';
import {toObservable} from '@angular/core/rxjs-interop';
import {Router,type CanActivateFn} from '@angular/router';
import type {OriginalAccessSet} from '@testcenter-rewrite-app/contracts/original-session';
import {filter,firstValueFrom,isObservable,map,take,type Observable} from 'rxjs';
import {legacyBookmarkQueryKey} from '../native-participant/original-participant-bookmark';
import {HeaderService} from './shared/services/header.service';
import {NativeMonitorSessionService} from './native-session.service';

export function afterNativeSessionRestore<T>(session:NativeMonitorSessionService,decide:()=>T):T|Observable<T>{
 // The session request owns its 20 s deadline and always ends restoration.
 // A second timer here can cancel navigation just before the failure reaches
 // the signal, leaving an empty document instead of the retry or login view.
 return session.restoring()
  ?toObservable(session.restoring).pipe(filter(value=>!value),take(1),map(decide))
  :decide();
}

export const gateStudyMonitor:CanActivateFn=()=>{
 const session=inject(NativeMonitorSessionService),router=inject(Router);
 return afterNativeSessionRestore(session,()=>{
  const access=session.access();
  return access?.claims.studyMonitor?.length&&!access.flags.includes('codeRequired')
   ?true:router.parseUrl('/native-start/dispatch');
 });
};

export function attachmentMonitorClaim(access: OriginalAccessSet | null, group: string) {
 return access && !access.flags.includes('codeRequired')
  ? access.claims.testGroupMonitor?.find(claim => claim.id === group)
  : undefined;
}

export const gateAttachmentOverview: CanActivateFn = async route => {
 const session = inject(NativeMonitorSessionService), router = inject(Router);
 const group = route.parent?.paramMap.get('group') ?? '';
 const restored = afterNativeSessionRestore(session, () => session.access());
 const access = isObservable(restored) ? await firstValueFrom(restored) : restored;
 const scope = session.accessSignal;
 if (access && access === session.access() && attachmentMonitorClaim(access, group)) {
  try {
   // A Study Monitor can have monitor cards for this group as well. Check
   // the native attachment scope before opening the view.
   const response = await fetch('/attachments/list?' + new URLSearchParams({group}), {
    method: 'HEAD', headers: {AuthToken: access.token}, cache: 'no-store', credentials: 'omit',
    redirect: 'error', signal: AbortSignal.any([scope, AbortSignal.timeout(20_000)])
   });
   if (response.status === 204 && !scope.aborted) return true;
  } catch { /* A retired or unavailable session returns to the Starter. */ }
 }
 return router.parseUrl('/native-start/dispatch');
};

export const gateAttachmentManager: CanActivateFn = route => {
 const session = inject(NativeMonitorSessionService), router = inject(Router);
 const group = route.parent?.paramMap.get('group');
 return afterNativeSessionRestore(session, () => {
  const access = session.access();
  return access && !access.flags.includes('codeRequired') &&
   access.claims.attachmentManager?.some(claim => claim.id === group)
   ? true : router.parseUrl('/native-start/dispatch');
 });
};

export const resolveLegacyAttachmentCapture: CanActivateFn = route => {
 const session=inject(NativeMonitorSessionService),router=inject(Router);
 return afterNativeSessionRestore(session,()=>{
  const access=session.access();
  const groups=new Set(access?.claims.attachmentManager?.map(claim=>claim.id));
  const [group]=groups;
  if(!access||access.flags.includes('codeRequired')||groups.size!==1||!group)return router.parseUrl('/native-start/dispatch');
  const code=route.queryParamMap.get('code');
  return router.createUrlTree(['/attachment-manager',group,'capture-image'],{queryParams:code===null?{}:{code}});
 });
};

export const gateLegacyGroupMonitorBookmark:CanActivateFn=route=>{
 const router=inject(Router);
 if(route.firstChild&&!router.lastSuccessfulNavigation()){
  // Capture the public heading configuration before the restored token is
  // verified. The verified session is still the only source of private labels.
  inject(HeaderService).captureInitialRoute(route.firstChild);
 }
 if(route.queryParamMap.get(legacyBookmarkQueryKey)!=='1')return true;
 const session=inject(NativeMonitorSessionService);
 return afterNativeSessionRestore(session,()=>{
  const access=session.access();
  const claims=access?.claims.testGroupMonitor;
  if(!claims?.length||access?.flags.includes('codeRequired'))return router.parseUrl('/native-start/dispatch');

  const params=route.firstChild?.paramMap;
  const group=params?.get('group-name');
  if(!group||params?.has('profile-id'))return true;
  // A profile-only grant cannot open the unprofiled monitor.
  const profiles=new Set(claims.filter(claim=>claim.id===group)
   .map(claim=>Array.isArray(claim.flags)?'':claim.flags.profile??''));
  const [profile]=profiles;
  return profiles.size===1&&profile
   ?router.createUrlTree(['/group-monitor',group,profile],{queryParams:route.queryParams})
   :true;
 });
};

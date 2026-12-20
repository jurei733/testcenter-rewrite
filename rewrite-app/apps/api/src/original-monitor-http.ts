import {randomUUID} from 'node:crypto';
import type {IncomingMessage} from 'node:http';
import {FirstSliceError, encodeOriginalReportJson, decodeOriginalTestLogJson, type FirstSliceServices} from '@testcenter-rewrite-app/application';
import {formatOriginalAccessWindowMessage} from './original-access-window-error.js';

const profilePath = /^\/monitor\/profile\/([^/]+)$/;
const bookletPath = /^\/booklet\/([^/]+)$/;
const bookletStatusPath = /^\/booklet\/([^/]+)\/data$/;
const ownGroupPath = /^\/monitor\/group\/([^/]+)$/;
const lockPath = /^\/monitor\/group\/([^/]+)\/tests\/(lock|unlock)$/;
const groupPath = /^\/monitor\/group\/([^/]+)\/test-sessions$/;
const studyPath = /^\/workspace\/([^/]+)\/studyresults$/;
export function originalMonitorRouteLabel(method: string, pathname: string): string | null {
  if (bookletStatusPath.test(pathname)) return method + ' /booklet/:bookletName/data';
  if (ownGroupPath.test(pathname)) return method + ' /monitor/group/:groupName';
  const lock=lockPath.exec(pathname);if(lock)return method+' /monitor/group/:groupName/tests/'+lock[2];
  if(studyPath.test(pathname))return method+' /workspace/:workspaceId/studyresults';
  return pathname === '/monitor/test-sessions' ? method + ' /monitor/test-sessions' : groupPath.test(pathname) ? method + ' /monitor/group/:groupName/test-sessions' : profilePath.test(pathname) ? method + ' /monitor/profile/:profileId' : bookletPath.test(pathname) ? method + ' /booklet/:bookletName' : null;
}
export async function handleOriginalMonitorHttp(input: {request: IncomingMessage; requestId: string; pathname: string; searchParams: URLSearchParams; services: FirstSliceServices; timeZone: string;
  readBody: (allowEmpty?:boolean,decode?:(payload:Uint8Array)=>unknown)=>Promise<unknown>;
  subscribe?:(target:{channel:'test-sessions';groupKey?:string},credential:string)=>Promise<void>;
  header: (name: string, value: string) => void; raw: (status: number, text: string, contentType: string) => void}): Promise<boolean> {
  if (!originalMonitorRouteLabel('', input.pathname)) return false;
  input.header('cache-control', 'private, no-store');
  const mutation=lockPath.exec(input.pathname),study=studyPath.exec(input.pathname),method=mutation?'POST':'GET';
  if(input.request.method!==method&&!(study&&input.request.method==='HEAD')){input.header('allow',method);if(mutation){input.header('Test-Mode','NO');input.header('Error-ID','error-'+randomUUID());input.raw(405,'Method not allowed. Must be one of: '+method,'text/html;charset=UTF-8');}else input.raw(405,encodeOriginalReportJson('Method not allowed.'),'application/json');return true;}
  try {
    const token = input.request.headers.authtoken;
    if (typeof token !== 'string' || !token) throw new FirstSliceError(401, 'original_token_missing', 'Auth Header not sufficient: missing or empty');
    if (study) {
      const rows = await input.services.originalMonitor.studyResults({token, workspacePathSegment: study[1]!,
        groups: input.searchParams.get('groups') ?? ''});
      input.raw(200, encodeOriginalReportJson(rows), 'application/json');
      return true;
    }
    // Role and current private credential provenance precede group decoding.
    const booklet=bookletPath.exec(input.pathname),profile=profilePath.exec(input.pathname);
    const status = bookletStatusPath.exec(input.pathname), own = ownGroupPath.exec(input.pathname);
    if(booklet||status)await input.services.originalTest.requirePerson({token});else await input.services.originalMonitor.requireMonitor({token});
    if (status || own) {
      let key:string;
      try { key = decodeURIComponent((status ?? own)![1]!); }
      catch { throw new FirstSliceError(400, 'original_monitor_path_invalid', 'Invalid path.'); }
      if (own) {
        const group = await input.services.originalMonitor.ownGroup({token, groupKey:key});
        input.header('Deprecation','true');
        input.raw(200, encodeOriginalReportJson(group), 'application/json');
      } else {
        // The current AccessSet already checks the person's assignment,
        // content release, and Test ownership before projecting saved flags.
        const access = await input.services.originalSession.read({token});
        const matches = access.claims.test?.filter(entry => entry.id === key) ?? [];
        if (!matches.length) throw new FirstSliceError(403, 'original_booklet_forbidden', 'The requested Booklet is not assigned to this person.');
        if (matches.length !== 1) throw new FirstSliceError(409, 'original_test_history_ambiguous', 'The Original Test identity is ambiguous.');
        const {flags, label} = matches[0]!;
        input.raw(200, encodeOriginalReportJson({locked:flags.locked, running:flags.running, label}), 'application/json');
      }
      return true;
    }
    if(mutation){let groupKey:string;try{groupKey=decodeURIComponent(mutation[1]!);}catch{throw new FirstSliceError(400,'original_monitor_path_invalid','Invalid path.');}
      await input.services.originalMonitor.requireLockGroup({token,groupKey});
      let body:unknown;try{body=await input.readBody(true,decodeOriginalTestLogJson);}catch(error){if(error instanceof SyntaxError)throw new FirstSliceError(500,'original_monitor_json_invalid','Internal error.');throw error;}
      await input.services.originalMonitor.changeLocks({token,groupKey,locked:mutation[2]==='lock',body});input.raw(200,'','text/html; charset=UTF-8');return true;}
    if(booklet||profile){let identifier:string;try{identifier=decodeURIComponent((booklet??profile)![1]!);}catch{throw new FirstSliceError(400,'original_monitor_path_invalid','Invalid path.');}
      if(booklet)input.raw(200,await input.services.originalMonitor.booklet({token,bookletName:identifier}),'application/xml');
      else {
        const value=await input.services.originalMonitor.profile({token,profileId:identifier});
        // IQB 19.2 serializes an omitted hiddenControls attribute as an empty string.
        const sent=input.request.headers['x-testcenter-client-version']==='19.2+' && value.settings.hiddenControls===undefined
          ? {...value,settings:{...value.settings,hiddenControls:''}} : value;
        input.raw(200,encodeOriginalReportJson(sent),'application/json');
      }
      return true;
    }
    let groupKey: string | undefined;
    const match = groupPath.exec(input.pathname);
    if (match) {try {groupKey = decodeURIComponent(match[1]!);} catch {throw new FirstSliceError(400, 'original_monitor_path_invalid', 'Invalid path.');}}
    const snapshot=await input.services.originalMonitor.sessions({token,groupKey,includeIdentityFields:input.request.headers['x-testcenter-client-version'] === '19.2+'});
    await input.subscribe?.({channel:'test-sessions',groupKey},token);
    input.raw(200,snapshot,'application/json');
  } catch (error) {
    if (!(error instanceof FirstSliceError)) throw error;
    const expiredMessage = groupPath.test(input.pathname) && error.statusCode === 410 && error.errorCode === 'participant_access_expired'
      ? formatOriginalAccessWindowMessage(error.errorCode, error.details, input.timeZone)
      : undefined;
    if(expiredMessage||study||mutation||profilePath.test(input.pathname)||bookletPath.test(input.pathname)||
      bookletStatusPath.test(input.pathname)||ownGroupPath.test(input.pathname)){
      input.header('Error-ID','error-'+randomUUID());input.header('Test-Mode','NO');
      input.raw(error.statusCode,(expiredMessage??(error.statusCode>=500?'Internal error.':error.message)).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\"/g,'&quot;').replace(/'/g,'&#039;'),'text/html;charset=UTF-8');
    }else{
      if(error.statusCode===410&&error.errorCode==='original_login_gone'&&
        (input.pathname==='/monitor/test-sessions'||groupPath.test(input.pathname))){
        input.header('Error-ID','error-'+input.requestId);
        input.header('Test-Mode','NO');
      }
      input.raw(error.statusCode, encodeOriginalReportJson(error.message), 'application/json');
    }
  }
  return true;
}

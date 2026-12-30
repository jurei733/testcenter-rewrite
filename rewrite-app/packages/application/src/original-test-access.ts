import type { FirstSliceRepository } from './ports/repository-contracts.js';
import type {ParticipantSession,TestRun} from '@testcenter-rewrite-app/domain';
import type {OriginalAuthenticationPort} from './original-authentication.js';
import {FirstSliceError} from './first-slice-error.js';
import {hashOriginalSessionToken} from './original-session-token.js';

export const hashOriginalNativeConnectionPage = (token: string, pageId: string): string =>
  hashOriginalSessionToken('native-connection-page\0'+token+'\0'+pageId);

export function assertOriginalTestUnlocked(run: TestRun, testNumber: string): void {
  if (run.locked) throw new FirstSliceError(423, 'original_test_locked',
    `Test #${testNumber} \`${run.originalResultState?.bookletLabel ?? ''}\` is locked.`);
}
export async function findOriginalTestRosterEntry(
  repository: Pick<FirstSliceRepository, 'listParticipantRosterEntriesByWorkspace'>,
  person: ParticipantSession
) {
  if (person.originalLoginKey === undefined) return undefined;
  const entries = await repository.listParticipantRosterEntriesByWorkspace(
    person.tenantId, person.workspaceId, person.originalLoginKey
  );
  return entries.find(row => row.originalLoginIdentity === true && row.loginKey === person.originalLoginKey);
}
export function parseOriginalNativeTestNumber(raw:string):string{
 if(typeof raw!=='string'||!/^0*[1-9][0-9]*$/.test(raw)||raw.length>256||BigInt(raw)>9223372036854775807n)throw new FirstSliceError(400,'original_test_number_invalid','No valid test-Id: '+raw);return BigInt(raw).toString();
}
export async function readOriginalPerson(auth:OriginalAuthenticationPort,token:string){
 const state=await auth.read({token});if(state.kind!=='person')throw new FirstSliceError(403,'original_token_type_forbidden','The supplied token cannot perform that operation.');return state.participantSession;
}
/** A current Systemcheck role cannot recover former participant/monitor Tests. */
export async function readOriginalTestPerson(auth:OriginalAuthenticationPort,token:string){
 const person=await readOriginalPerson(auth,token);
 if(person.originalOperationalMode==='sys-check-login')throw new FirstSliceError(403,'original_test_forbidden','The Systemcheck login cannot access Tests.');
 return person;
}
type TestScopeAccess = {
  auth: OriginalAuthenticationPort;
  repository: Pick<FirstSliceRepository, 'findOriginalTestNumber'>;
};

export async function resolveOriginalOwnedTestScope(input: TestScopeAccess, token: string, raw: string) {
 const person=await readOriginalTestPerson(input.auth,token),testNumber=parseOriginalNativeTestNumber(raw),mapping=await input.repository.findOriginalTestNumber({...person,testNumber});
 if(!mapping)throw new FirstSliceError(403,'original_test_forbidden',`Access to test ${raw} is not provided.`);return{person,scope:mapping,testNumber};
}
type TestRunAccess = {
  auth: OriginalAuthenticationPort;
  repository: Pick<FirstSliceRepository, 'findOriginalTestNumber' | 'getTestRunById'>;
};

export async function resolveOriginalOwnedTest(input: TestRunAccess, token: string, raw: string) {
 const{person,scope:mapping,testNumber}=await resolveOriginalOwnedTestScope(input,token,raw),run=await input.repository.getTestRunById(mapping.testRunId);
 const denied=()=>new FirstSliceError(403,'original_test_forbidden',`Access to test ${raw} is not provided.`);
 if(!run||(['testRunId','participantSessionId','tenantId','workspaceId','contentReleaseId'] as const).some(key=>run[key]!==mapping[key]))throw denied();return{person,run,testNumber};
}

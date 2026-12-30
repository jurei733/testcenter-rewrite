import {isDeepStrictEqual} from 'node:util';
import type {OriginalAccessSet} from '@testcenter-rewrite-app/contracts/original-session';
import type {ContentReleaseBookletEntry, OperationalLoginMigrationCandidate, ParticipantSession} from '@testcenter-rewrite-app/domain';
import type { FirstSliceRepository } from './ports/repository-contracts.js';
import type {OriginalMonitorLogin, OriginalStudyMonitorFiles} from './original-monitor-store.js';
import {FirstSliceError} from './first-slice-error.js';
import {originalParticipantGroupKeysEqual} from './original-participant-group.js';
import {createOriginalSessionToken, hashOriginalSessionToken, OriginalSessionTokenCollisionError} from './original-session-token.js';
import {prepareOriginalPersonTestCandidate} from './original-test.js';
import type {OriginalOperationalLogin} from './original-operational-login.js';
import {createWorkspaceFilePublicationRevision} from './workspace-file-publication.js';

type WriterMethods = Pick<FirstSliceRepository,
  'getOrCreateOriginalParticipantGroup' | 'bindOriginalLoginGroup' | 'getOrCreateOriginalSessionToken' |
  'resolveOriginalParticipantSession' | 'ensureOriginalPersonCredential' | 'getOrCreateOriginalPersonTest'>;
export type OriginalStudyMonitorWriter<Async extends boolean> = {
  [Key in keyof WriterMethods]: (...args: Parameters<WriterMethods[Key]>) =>
    Async extends true ? ReturnType<WriterMethods[Key]> : Awaited<ReturnType<WriterMethods[Key]>>;
} & {
  binding(loginKey: string): Async extends true ? Promise<Awaited<ReturnType<WriterMethods['bindOriginalLoginGroup']>>> : Awaited<ReturnType<WriterMethods['bindOriginalLoginGroup']>>;
  activeContentReleaseId(): Async extends true ? Promise<string | undefined> : string | undefined;
};

export type OriginalStudyMonitorRegistration = {
  snapshot: OriginalMonitorLogin[];
  workspaceFileRevision: string | undefined;
  prepareAccess(members: OriginalMonitorLogin[], logins: readonly OriginalOperationalLogin[],
    candidates: readonly OperationalLoginMigrationCandidate[]): OriginalAccessSet;
  prepare(): Array<{
    member: OriginalMonitorLogin;
    people: Array<{
      candidate: ParticipantSession;
      tests: Array<{name: ReturnType<typeof import('./original-test.js').parseOriginalTestName>; booklet: ContentReleaseBookletEntry}>;
    }>;
  }>;
  now(): string;
  id(): string;
};
type RegistrationContext = {
  members: OriginalMonitorLogin[];
  files?: OriginalStudyMonitorFiles;
  logins: readonly OriginalOperationalLogin[];
  candidates: readonly OperationalLoginMigrationCandidate[];
};
type Work = () => unknown;
function* step<Result>(work: () => Result | Promise<Result>): Generator<Work, Result, unknown> {
  return (yield work) as Result;
}

// The same registration steps execute within both synchronous and asynchronous
// store transactions. A synchronous store never yields the writer to another task.
function* register(writer: OriginalStudyMonitorWriter<boolean>, registration: OriginalStudyMonitorRegistration) {
  const changed = () => new FirstSliceError(409, 'original_login_scope_changed', 'The Original member scope changed during registration.');
  const {now, id} = registration;
  for (const {member, people} of registration.prepare()) {
    const {tenantId, workspaceId, loginKey, groupKey} = member;
    const scope = {tenantId, workspaceId};
    let binding = yield* step(() => writer.binding(loginKey));
    if (!binding || !originalParticipantGroupKeysEqual(binding.groupKey, groupKey)) {
      const group = yield* step(() => writer.getOrCreateOriginalParticipantGroup({
        ...scope, groupKey, groupLabel: member.groupLabel ?? '', createdAt: now()
      }));
      if (!group) throw changed();
      binding = yield* step(() => writer.bindOriginalLoginGroup({
        ...scope, loginKey, groupKey, groupSnapshotKey: group.groupKey, authenticatedAt: now()
      }));
      if (!binding) throw changed();
    }
    for (const [kind, subjectKey] of [['login', loginKey], ['group', binding.groupSnapshotKey]] as const) {
      for (let attempt = 0; ; attempt++) {
        try {
          const token = yield* step(() => writer.getOrCreateOriginalSessionToken({
            ...scope, kind, subjectKey, token: createOriginalSessionToken(), createdAt: now()
          }));
          if (!token) throw changed();
          break;
        } catch (error) {
          if (!(error instanceof OriginalSessionTokenCollisionError) || attempt === 31) throw error;
        }
      }
    }
    for (const {candidate, tests} of people) {
      const resolved = yield* step(() => writer.resolveOriginalParticipantSession({...candidate, groupKey: binding.groupKey}));
      const person = resolved?.participantSession;
      if (!person || typeof person.originalNameSuffix !== 'string') {
        throw new FirstSliceError(409, 'original_person_history_unknown', 'The Original dependent person identity is unavailable.');
      }
      const credential = {
        ...person, originalLoginKey: loginKey, originalNameSuffix: person.originalNameSuffix,
        tokenHash: hashOriginalSessionToken(createOriginalSessionToken()), updatedAt: now()
      };
      if (!(yield* step(() => writer.ensureOriginalPersonCredential(credential)))) throw changed();
      if (!tests.length) continue;
      const contentReleaseId = person.contentReleaseId ?? (yield* step(() => writer.activeContentReleaseId()));
      if (!contentReleaseId) {
        throw new FirstSliceError(409, 'workspace_has_no_active_content_release', 'No active content is available for a Test.');
      }
      for (const {name, booklet} of tests) {
        yield* step(() => writer.getOrCreateOriginalPersonTest(
          prepareOriginalPersonTestCandidate(person, name, {booklet, contentReleaseId}, now(), id()), false
        ));
      }
    }
  }
}
function prepareStudyMonitorAccess({members, files, logins, candidates}: RegistrationContext, registration: OriginalStudyMonitorRegistration) {
  if (members.length !== registration.snapshot.length) return null;
  const byLogin = (rows: OriginalMonitorLogin[]) => new Map(rows.map(row => [row.loginKey, row]));
  // The catalog and membership reads can have different database row order.
  if (!isDeepStrictEqual(byLogin(members), byLogin(registration.snapshot))) return null;
  if (registration.workspaceFileRevision !== undefined &&
      (!files || createWorkspaceFilePublicationRevision(files) !== registration.workspaceFileRevision)) return null;
  // Build the response while the writer still owns the snapshot and any
  // preparation failure can abort the batch.
  return registration.prepareAccess(members, logins, candidates);
}

type RegistrationResult = {access: OriginalAccessSet; written: boolean} | null;
export function commitOriginalStudyMonitorRegistration(context: RegistrationContext, writer: OriginalStudyMonitorWriter<false>,
  registration: OriginalStudyMonitorRegistration): RegistrationResult {
  const access = prepareStudyMonitorAccess(context, registration);
  if (!access) return null;
  const work = register(writer, registration);
  let next = work.next();
  const written = !next.done;
  while (!next.done) {
    let result: unknown;
    try { result = next.value(); } catch (error) { next = work.throw(error); continue; }
    next = work.next(result);
  }
  return {access, written};
}
export async function commitOriginalStudyMonitorRegistrationAsync(context: RegistrationContext, writer: OriginalStudyMonitorWriter<true>,
  registration: OriginalStudyMonitorRegistration, lockCounters: () => Promise<void>): Promise<RegistrationResult> {
  const access = prepareStudyMonitorAccess(context, registration);
  if (!access) return null;
  const work = register(writer, registration);
  let next = work.next();
  const written = !next.done;
  if (written) await lockCounters();
  while (!next.done) {
    let result: unknown;
    try { result = await next.value(); } catch (error) { next = work.throw(error); continue; }
    next = work.next(result);
  }
  return {access, written};
}

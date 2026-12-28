import {createHash} from 'node:crypto';
import {parseOriginalTestcenterOperationalLogins, parseParticipantRosterText} from '@testcenter-rewrite-app/contracts/participant-roster';
import {projectOriginalWorkspaceFile} from './source/workspace-file-projection.js';
import {originalPhysicalSourceIds, readOriginalPhysicalLoginMode, selectOriginalPhysicalWorkspaceFiles} from './original-workspace-content-type.js';
import type {OperationalLoginMigrationCandidate, OriginalLoginBinding, OriginalStudyMonitorMembership, ParticipantRosterEntry, ParticipantSession, SourcePackage, WorkspaceActivityEvent} from '@testcenter-rewrite-app/domain';
import type {OriginalOperationalLogin} from './original-operational-login.js';
import type {OriginalPersonNumberRecord} from './original-person-number.js';
import {selectOriginalPersonNumber} from './original-person-number.js';
import type {OriginalTestNumberRecord} from './original-test-number.js';
import {FirstSliceError} from './first-slice-error.js';
import {originalParticipantGroupKeysEqual} from './original-participant-group.js';
import {originalMonitorCurrentUnit, originalMonitorGroupSelection, originalMonitorable, projectOriginalMonitorSession,
  type OriginalMonitorActor, type OriginalMonitorPacket, type OriginalMonitorTest, type OriginalMonitorUnit} from './original-monitor-session.js';

export type OriginalMonitorPerson = Pick<ParticipantSession, 'participantSessionId' | 'tenantId' | 'workspaceId' | 'contentReleaseId' |
  'originalLoginKey' | 'originalNameSuffix' | 'participantCode' | 'groupKey' | 'originalOperationalMode'>;
export type OriginalMonitorLogin = OriginalStudyMonitorMembership &
  Pick<ParticipantRosterEntry, 'tenantId' | 'workspaceId' | 'loginKey' | 'originalLoginIdentity' | 'originalStudyMonitorMembership'>;

export function originalStudyMonitorLockable(entry: Pick<ParticipantRosterEntry, 'originalLoginIdentity' | 'executionMode'>): boolean {
  return entry.originalLoginIdentity === true && entry.executionMode !== undefined;
}

type MonitorBooklets = Pick<OriginalStudyMonitorMembership, 'bookletKey' | 'bookletKeys' | 'bookletStatePresets' | 'bookletAssignments' | 'validForMinutes'>;
function monitorBooklets({bookletKey, bookletKeys, bookletStatePresets, bookletAssignments, validForMinutes}: MonitorBooklets) {
  return {bookletKey: bookletKey ?? null, bookletKeys, bookletStatePresets, bookletAssignments, validForMinutes};
}

export function originalStudyMonitorDefinition(entry: OriginalStudyMonitorMembership): OriginalStudyMonitorMembership {
  const {groupKey, groupLabel, executionMode, validFrom, validTo} = entry;
  return {groupKey, groupLabel, executionMode, validFrom, validTo, ...monitorBooklets(entry)};
}

function historicalGroup({groupKey, groupLabel, executionMode, validFrom, validTo}: OriginalStudyMonitorMembership): OriginalStudyMonitorMembership {
  return {groupKey, groupLabel, executionMode, validFrom, validTo, provenance: 'unknown'};
}

export function retainOriginalStudyMonitorMembership(entry: ParticipantRosterEntry, previous?: ParticipantRosterEntry | null,
  files?: OriginalStudyMonitorFiles): ParticipantRosterEntry {
  if (entry.originalStudyMonitorMembership !== 'physical' || !previous ||
      previous.tenantId !== entry.tenantId || previous.workspaceId !== entry.workspaceId || previous.loginKey !== entry.loginKey) return entry;
  const saved = previous.originalStudyMonitorMembership;
  if (saved !== undefined) return {...entry, originalStudyMonitorMembership: saved};
  if (!previous.originalLoginIdentity) return entry;
  const definition = files && ambiguousPhysicalStudyHistory(files)(previous.loginKey, previous)
    ? historicalGroup(previous) : {...originalStudyMonitorDefinition(previous), provenance: 'unknown' as const};
  return {...entry, originalStudyMonitorMembership: definition};
}
export type OriginalMonitorData = {
  scope: {tenantId: string; workspaceId: string}; tenantActive: boolean; workspaceActive: boolean;
  people: readonly OriginalMonitorPerson[]; bindings: readonly OriginalLoginBinding[]; operationalLogins: readonly OriginalOperationalLogin[];
  entries: readonly OriginalMonitorLogin[]; runs: readonly OriginalMonitorTest[]; units: readonly OriginalMonitorUnit[];
  personNumbers: readonly OriginalPersonNumberRecord[]; testNumbers: readonly OriginalTestNumberRecord[];
};
export type OriginalMonitorRepository = {
  materializeOriginalStudyMonitor(actor: OriginalMonitorActor, registration: import('./original-study-monitor-registration.js').OriginalStudyMonitorRegistration): Promise<import('@testcenter-rewrite-app/contracts/original-session').OriginalAccessSet | null>;
  readOriginalStudyMonitorMembers(actor: OriginalMonitorActor): Promise<OriginalMonitorLogin[]>;
  readOriginalMonitorSessions(actor: OriginalMonitorActor, groupKey?: string): Promise<OriginalMonitorPacket[]>;
  changeOriginalMonitorTestLock(actor: OriginalMonitorActor, groupKey: string, testNumber: string, locked: boolean, timestamp: string): Promise<import('./original-monitor-lock.js').OriginalMonitorLockResult>;
};
const unknown = () => new FirstSliceError(409, 'original_monitor_history_unknown', 'The historical Original monitor state is unavailable.');
type MonitorIdentity = Pick<OriginalMonitorData, 'scope' | 'tenantActive' | 'workspaceActive' | 'people' | 'bindings' | 'operationalLogins'>;
type MonitorMembershipData = MonitorIdentity & Pick<OriginalMonitorData, 'entries'>;

export function assertOriginalMonitorActor(data: MonitorIdentity, actor: OriginalMonitorActor): void {
  const person = data.people.find(row => row.participantSessionId === actor.participantSessionId);
  const binding = data.bindings.find(row => row.tenantId === actor.tenantId && row.workspaceId === actor.workspaceId && row.loginKey === actor.originalLoginKey);
  if (!['monitor-group', 'monitor-study'].includes(actor.mode) || data.scope.tenantId !== actor.tenantId || data.scope.workspaceId !== actor.workspaceId ||
    !data.tenantActive || !data.workspaceActive || !person || person.tenantId !== actor.tenantId || person.workspaceId !== actor.workspaceId ||
    person.originalLoginKey !== actor.originalLoginKey || typeof person.originalNameSuffix !== 'string' || person.originalOperationalMode !== actor.mode ||
    !binding || !originalParticipantGroupKeysEqual(person.groupKey, actor.groupKey) || !originalParticipantGroupKeysEqual(binding.groupKey, actor.groupKey) ||
    !data.operationalLogins.some(row => row.loginKey === actor.originalLoginKey && row.loginMode === actor.mode)) {
    throw new FirstSliceError(403, 'original_monitor_forbidden', 'A current native monitor is required.');
  }
}
export type OriginalStudyMonitorFiles = {sourcePackages: SourcePackage[]; activityEvents: WorkspaceActivityEvent[]};
export type OriginalStudyMonitorLockGroup = {groupKey: string; candidates: readonly OperationalLoginMigrationCandidate[]};
type PhysicalMember = OriginalStudyMonitorMembership & {loginKey: string; originalLoginIdentity: true};

function parseOriginalStudyMonitorFile(source: SourcePackage) {
  const file = projectOriginalWorkspaceFile(source);
  const members = new Map<string, PhysicalMember | null>();
  if (file.fileType !== 'Testtakers' || file.sourceText === null) return members;
  for (const {loginKey, groupKey} of parseOriginalTestcenterOperationalLogins(file.sourceText)) {
    members.set(loginKey, !groupKey || members.has(loginKey) ? null : {loginKey, groupKey, originalLoginIdentity: true});
  }
  for (const parsed of parseParticipantRosterText(file.sourceText)) {
    const member = {loginKey: parsed.loginKey, ...originalStudyMonitorDefinition(parsed), originalLoginIdentity: true as const};
    members.set(member.loginKey, members.has(member.loginKey) || !originalStudyMonitorLockable(member) ? null : member);
  }
  return members;
}

// Only reuse the derived definitions after the store has resolved the current
// file. A source ID can be updated in place, so its bytes are part of the key.
const maximumCachedSourceBytes = 8 * 1024 * 1024;
const studyFilesCache = new Map<string, {bytes: number; members: ReturnType<typeof parseOriginalStudyMonitorFile>}>();
let cachedSourceBytes = 0;
function freezeParsedDefinition(value: unknown): void {
  if (typeof value !== 'object' || value === null) return;
  Object.freeze(value);
  for (const field of Object.values(value)) freezeParsedDefinition(field);
}

function readOriginalStudyMonitorFile(source: SourcePackage) {
  const document = source.sourceDocument;
  if (document === null) return parseOriginalStudyMonitorFile(source);
  const bytes = Buffer.byteLength(document);
  if (bytes > maximumCachedSourceBytes) return parseOriginalStudyMonitorFile(source);
  const revision = createHash('sha256').update(document).digest('hex');
  const key = JSON.stringify([source.tenantId, source.workspaceId, source.sourcePackageId, source.fileName, source.mediaType, revision]);
  const cached = studyFilesCache.get(key);
  if (cached) {
    studyFilesCache.delete(key);
    studyFilesCache.set(key, cached);
    return cached.members;
  }
  const members = parseOriginalStudyMonitorFile(source);
  for (const member of members.values()) freezeParsedDefinition(member);
  while (studyFilesCache.size >= 32 || cachedSourceBytes + bytes > maximumCachedSourceBytes) {
    const oldest = studyFilesCache.keys().next().value!;
    cachedSourceBytes -= studyFilesCache.get(oldest)!.bytes;
    studyFilesCache.delete(oldest);
  }
  studyFilesCache.set(key, {bytes, members});
  cachedSourceBytes += bytes;
  return members;
}

function matchingPhysicalDefinition(physical: PhysicalMember | null | undefined, member: OriginalStudyMonitorMembership) {
  return physical != null && physical.executionMode !== undefined && physical.groupKey === member.groupKey && physical.executionMode === member.executionMode &&
    (member.bookletKey === undefined || physical.bookletKey === member.bookletKey);
}

function ambiguousPhysicalStudyHistory(files: OriginalStudyMonitorFiles) {
  const physicalIds = originalPhysicalSourceIds(files.activityEvents);
  const sourcesById = new Map(files.sourcePackages.map(source => [source.sourcePackageId, source]));
  // Pre-marker deletion removed the only bytes tying a row to that source.
  // A timestamp or the current main roster row cannot recover the assignment.
  const missingHistory = files.activityEvents.some(event => event.eventType === 'source_package_deleted' &&
    physicalIds.has(event.subjectId) && typeof event.details.fileName === 'string' &&
    event.details.fileName.startsWith('Testtakers/') && event.details.studyMonitorLegacyMembershipRecorded !== true);
  if (missingHistory) return () => true;
  const retainedFiles = [...physicalIds].flatMap(id => {
    const source = sourcesById.get(id);
    return source?.status === 'accepted' && source.fileName.startsWith('Testtakers/') && source.sourceDocument !== null
      ? [readOriginalStudyMonitorFile(source)] : [];
  });
  return (loginKey: string, member: OriginalStudyMonitorMembership) =>
    retainedFiles.some(file => matchingPhysicalDefinition(file.get(loginKey), member));
}

/** Capture known ambiguity under the same writer that removes the physical
 * bytes. Older complete independent markers retain their original authority. */
export function recordOriginalStudyMonitorLegacyDeletion(source: SourcePackage | undefined, files: OriginalStudyMonitorFiles,
  event: WorkspaceActivityEvent | undefined, entries: readonly OriginalMonitorLogin[]) {
  if (!source || source.status !== 'accepted' || !source.fileName.startsWith('Testtakers/') || source.sourceDocument === null ||
      !originalPhysicalSourceIds(files.activityEvents).has(source.sourcePackageId)) return {event, retained: []};
  const deleted = readOriginalStudyMonitorFile(source);
  const retained = entries.flatMap(entry => {
    if (entry.tenantId !== source.tenantId || entry.workspaceId !== source.workspaceId || entry.originalLoginIdentity !== true) return [];
    const saved = entry.originalStudyMonitorMembership;
    const member = saved === undefined || saved === null ? entry : typeof saved === 'object' && saved.provenance === 'unknown' ? saved : null;
    if (!member || !matchingPhysicalDefinition(deleted.get(entry.loginKey), member)) return [];
    return [{loginKey: entry.loginKey, membership: saved === null ? 'physical' as const : historicalGroup(member)}];
  });
  return {
    event: event && {...event, details: {...event.details, studyMonitorLegacyMembershipRecorded: true}},
    retained
  };
}

export function assertOriginalStudyMonitorGroup(members: readonly OriginalMonitorLogin[], groupKey: string): void {
  if (!members.some(member => member.groupKey === groupKey)) {
    throw new FirstSliceError(403, 'original_monitor_group_forbidden', 'The requested group is not available to this monitor.');
  }
}

/** Physical membership comes from the accepted current file revision, even
 * while registration of that revision is still updating retained Login rows. */
export function selectOriginalStudyMonitorMembers(data: MonitorMembershipData, actor: OriginalMonitorActor, files: OriginalStudyMonitorFiles,
  lockGroup?: OriginalStudyMonitorLockGroup): OriginalMonitorLogin[] {
  assertOriginalMonitorActor(data, actor);
  if (actor.mode !== 'monitor-study') throw new FirstSliceError(403, 'original_monitor_forbidden', 'A current study monitor is required.');
  const {tenantId, workspaceId} = actor;
  const scoped = (row: {tenantId: string; workspaceId: string}) => row.tenantId === tenantId && row.workspaceId === workspaceId;
  const catalog = {sourcePackages: files.sourcePackages.filter(scoped), activityEvents: files.activityEvents.filter(scoped)};
  const role = readOriginalPhysicalLoginMode(catalog, actor.originalLoginKey, projectOriginalWorkspaceFile);
  if (role.managed && role.mode !== actor.mode) {
    throw new FirstSliceError(403, 'original_monitor_forbidden', 'A current study monitor is required.');
  }

  const operational = new Set(data.operationalLogins.map(row => row.loginKey));
  const physical = new Map<string, OriginalMonitorLogin | null>();
  for (const source of selectOriginalPhysicalWorkspaceFiles(catalog)) {
    if (source.status !== 'accepted' || !source.fileName.startsWith('Testtakers/')) continue;
    for (const [loginKey, member] of readOriginalStudyMonitorFile(source)) {
      physical.set(loginKey, physical.has(loginKey) || member === null ? null : {tenantId, workspaceId, ...member});
    }
  }
  const physicalActor = physical.get(actor.originalLoginKey);
  if (role.managed && (!physicalActor || !originalParticipantGroupKeysEqual(physicalActor.groupKey, actor.groupKey))) {
    throw new FirstSliceError(403, 'original_monitor_forbidden', 'The current study monitor group has changed.');
  }

  const members: OriginalMonitorLogin[] = [];
  const lockOnly: OriginalMonitorLogin[] = [];
  const add = (entry: OriginalMonitorLogin) => {
    if (originalMonitorable(entry)) members.push(entry);
    else if (lockGroup?.groupKey === entry.groupKey) lockOnly.push(entry);
  };
  for (const member of physical.values()) if (member) add(member);
  let ambiguous: ReturnType<typeof ambiguousPhysicalStudyHistory> | undefined;
  for (const entry of data.entries) {
    if (!scoped(entry) || physical.has(entry.loginKey) || operational.has(entry.loginKey) || !entry.originalLoginIdentity) continue;
    const saved = entry.originalStudyMonitorMembership;
    if (saved === 'physical') continue;
    if (saved === null) {
      // The old null marker also represented standalone non-monitorable
      // imports. The actor's physical lineage says nothing about this Login.
      if (lockGroup?.groupKey === entry.groupKey && originalStudyMonitorLockable(entry) &&
          !(ambiguous ??= ambiguousPhysicalStudyHistory(catalog))(entry.loginKey, entry)) lockOnly.push(entry);
      continue;
    }
    const definition = saved ?? entry;
    const unknownAssignment = (saved === undefined || saved.provenance === 'unknown' && saved.bookletKey !== undefined) &&
      (ambiguous ??= ambiguousPhysicalStudyHistory(catalog))(entry.loginKey, definition);
    const member = saved === undefined && !unknownAssignment ? entry : {
      tenantId, workspaceId, loginKey: entry.loginKey,
      ...(unknownAssignment ? historicalGroup(definition) : definition), originalLoginIdentity: true as const
    };
    if (originalStudyMonitorLockable(member)) add(member);
  }
  if (!lockGroup) return members;
  // Source authorizes the group through monitorable logins, then resolves the
  // selected Test's current Login group independently of that Login's mode.
  assertOriginalStudyMonitorGroup(members, lockGroup.groupKey);
  if (!role.managed) {
    for (const candidate of lockGroup.candidates) {
      if (candidate.groupKey === lockGroup.groupKey &&
          data.operationalLogins.some(login => login.loginKey === candidate.loginKey && login.loginMode === candidate.loginMode)) {
        lockOnly.push({tenantId, workspaceId, loginKey: candidate.loginKey, groupKey: candidate.groupKey, originalLoginIdentity: true});
      }
    }
  }
  return members.concat(lockOnly);
}

/** One immutable read snapshot. Membership comes from the current imported
 * Login, independently of first person suffixes and saved Test/Unit state. */
export function selectOriginalMonitorSessions(data: OriginalMonitorData, actor: OriginalMonitorActor, requested?: string): OriginalMonitorPacket[] {
  assertOriginalMonitorActor(data, actor);
  const group = originalMonitorGroupSelection(actor, requested);
  if (group === null) return [];
  const scoped = (row: {tenantId: string; workspaceId: string}) => row.tenantId === actor.tenantId && row.workspaceId === actor.workspaceId;
  const entriesByLogin = new Map<string, OriginalMonitorLogin[]>();
  for (const entry of data.entries) {
    if (!scoped(entry) || !originalMonitorable(entry)) continue;
    const entries = entriesByLogin.get(entry.loginKey) ?? [];
    entries.push(entry);
    entriesByLogin.set(entry.loginKey, entries);
  }
  const people = new Map(data.people.filter(scoped).map(row => [row.participantSessionId, row]));
  const numbers = new Map(data.personNumbers.filter(scoped).map(row => [row.participantSessionId, row]));
  const testNumbers = new Map(data.testNumbers.filter(scoped).map(row => [row.testRunId, row]));
  const packets: OriginalMonitorPacket[] = [];
  for (const run of data.runs) {
    if (!scoped(run)) continue;
    const person = people.get(run.participantSessionId);
    if (!person || person.originalLoginKey === undefined) continue;
    const entries = entriesByLogin.get(person.originalLoginKey) ?? [];
    if (entries.length > 1) throw unknown();
    const entry = entries[0];
    if (!entry || group !== undefined && !originalParticipantGroupKeysEqual(entry.groupKey, group)) continue;
    if (typeof person.originalNameSuffix !== 'string') throw unknown();
    const personNumber = selectOriginalPersonNumber({...person, originalLoginKey: person.originalLoginKey, originalNameSuffix: person.originalNameSuffix}, numbers.get(person.participantSessionId), person);
    const mapping = testNumbers.get(run.testRunId);
    if (!mapping || (['testRunId', 'participantSessionId', 'tenantId', 'workspaceId', 'contentReleaseId'] as const).some(key => mapping[key] !== run[key])) throw unknown();
    const currentUnit = originalMonitorCurrentUnit(run);
    const units = currentUnit === null ? [] : data.units.filter(unit => unit.testRunId === run.testRunId && originalParticipantGroupKeysEqual(unit.unitName, currentUnit));
    if (units.length > 1) throw unknown();
    packets.push(projectOriginalMonitorSession({person, entry, run, personNumber, testNumber: mapping.testNumber, unit: units[0] ?? null}));
  }
  // Source has no ORDER BY and may reorder after person updates. A stable
  // numeric order changes no packet identity and is independent of private UUIDs.
  return packets.sort((a, b) => BigInt(a.personId) < BigInt(b.personId) ? -1 : BigInt(a.personId) > BigInt(b.personId) ? 1 : BigInt(a.testId) < BigInt(b.testId) ? -1 : BigInt(a.testId) > BigInt(b.testId) ? 1 : 0);
}

type Collection<Row> = Map<string, Row> | Record<string, Row>;
const values = <Row>(collection: Collection<Row>): Row[] => collection instanceof Map ? [...collection.values()] : Object.values(collection);
export type OriginalMonitorCollections = {
  tenants: Collection<{tenantId: string; status: string}>; workspacesByScope: Collection<{tenantId: string; workspaceId: string; status: string}>;
  participantSessions: Collection<OriginalMonitorPerson>; participantRosterEntries: Collection<OriginalMonitorLogin>;
  originalLoginBindings: Collection<OriginalLoginBinding>; originalOperationalLogins: Collection<OriginalOperationalLogin[]>;
  testRuns: Collection<OriginalMonitorTest>; originalNativeUnits: Collection<OriginalMonitorUnit>;
  originalPersonNumbers: Collection<OriginalPersonNumberRecord>; originalTestNumbers: Collection<OriginalTestNumberRecord>;
  sourcePackages: Collection<SourcePackage>; workspaceActivityEvents: Collection<WorkspaceActivityEvent>;
};
function readOriginalMonitorCollectionData(state: OriginalMonitorCollections, actor: OriginalMonitorActor): MonitorMembershipData {
  const key = actor.tenantId + '::' + actor.workspaceId;
  const operationalLogins = state.originalOperationalLogins instanceof Map ? state.originalOperationalLogins.get(key) : state.originalOperationalLogins[key];
  return {scope: actor, tenantActive: values(state.tenants).some(row => row.tenantId === actor.tenantId && row.status === 'active'),
    workspaceActive: values(state.workspacesByScope).some(row => row.tenantId === actor.tenantId && row.workspaceId === actor.workspaceId && row.status === 'active'),
    people: values(state.participantSessions), bindings: values(state.originalLoginBindings), operationalLogins: operationalLogins ?? [],
    entries: values(state.participantRosterEntries)};
}
export function originalStudyMonitorCollectionFiles(state: OriginalMonitorCollections, scope: Pick<OriginalMonitorActor, 'tenantId' | 'workspaceId'>): OriginalStudyMonitorFiles {
  const scoped = (row: {tenantId: string; workspaceId: string}) => row.tenantId === scope.tenantId && row.workspaceId === scope.workspaceId;
  return {sourcePackages: values(state.sourcePackages).filter(scoped), activityEvents: values(state.workspaceActivityEvents).filter(scoped)};
}
export function readOriginalStudyMonitorCollections(state: OriginalMonitorCollections, actor: OriginalMonitorActor,
  files = originalStudyMonitorCollectionFiles(state, actor)): OriginalMonitorLogin[] {
  return selectOriginalStudyMonitorMembers(readOriginalMonitorCollectionData(state, actor), actor, files);
}
export function readOriginalMonitorCollectionMembership(state: OriginalMonitorCollections, actor: OriginalMonitorActor,
  lockGroup?: OriginalStudyMonitorLockGroup): MonitorMembershipData {
  const data = readOriginalMonitorCollectionData(state, actor);
  if (actor.mode === 'monitor-study') data.entries = selectOriginalStudyMonitorMembers(data, actor, originalStudyMonitorCollectionFiles(state, actor), lockGroup);
  return data;
}
export function readOriginalMonitorCollections(state: OriginalMonitorCollections, actor: OriginalMonitorActor, requested?: string): OriginalMonitorPacket[] {
  const data = readOriginalMonitorCollectionMembership(state, actor);
  return selectOriginalMonitorSessions({...data, runs: values(state.testRuns), units: values(state.originalNativeUnits),
    personNumbers: values(state.originalPersonNumbers), testNumbers: values(state.originalTestNumbers)}, actor, requested);
}

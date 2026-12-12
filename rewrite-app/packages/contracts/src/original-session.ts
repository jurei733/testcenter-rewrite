import type {ParticipantViewSettings} from '@testcenter-rewrite-app/domain';

export const originalSessionPaths = {
  session: '/session', login: '/session/login', person: '/session/person', admin: '/session/admin',
  challenge: '/session/challenge', personChallenge: '/session/person/challenge'
} as const;
export type OriginalTestAccess = {id: string; type: 'test'; label: string; flags: {locked: boolean; running: boolean}};
export type OriginalTestGroupMonitorAccess = {id:string;type:'testGroupMonitor';label:string;flags:[]|{expired?:number;scheduled?:number;profile?:string;subLabel?:string}};
export type OriginalStudyMonitorAccess = {id: string; type: 'studyMonitor'; label: string; flags: []};
export type OriginalAttachmentManagerAccess = {id: string; type: 'attachmentManager'; label: string; flags: []};
export type OriginalSystemCheckAccess = {id:string;type:'sysCheck';label:string;flags:[];workspaceId:string;description:string};
export type OriginalAccessSet = {
  loginMode?: string;
  token: string; displayName: string; loginName: string; groupLabel: string; id: null; pwSetByAdmin: null;
  customTexts: Record<string, string>; flags: string[];
  claims: {test?: OriginalTestAccess[]; review?: []; studyMonitor?: OriginalStudyMonitorAccess[]; testGroupMonitor?:OriginalTestGroupMonitorAccess[]; attachmentManager?: OriginalAttachmentManagerAccess[]; sysCheck?:OriginalSystemCheckAccess[]}; groupToken: string;
  viewSettings: ParticipantViewSettings | []; access: {test?: string[]; review?: []; studyMonitor?: string[]; testGroupMonitor?:string[]; attachmentManager?: string[]; sysCheck?:string[]};
};
export type OriginalWorkChallenge = {algorithm: 'SHA-256'; challenge: string; maxNumber: number; salt: string; signature: string};
export type OriginalWorkSolution = Omit<OriginalWorkChallenge, 'maxNumber'> & {number: number};

// Source projects the stored role even if it grants no recognized authority.
export type OriginalWorkspaceAdminAccess = {id: string; type: 'workspaceAdmin'; label: string; flags: {mode: string}};
/** Server-side exact decimal ID. The native formatter emits id as a PHP int64
 * JSON number; workspace claim IDs remain decimal strings. */
export type OriginalAdminAccessSet = {
  token: string; displayName: string; loginName: string; groupLabel: null; id: string; pwSetByAdmin: boolean;
  customTexts: Record<string, string>; flags: []; groupToken: null; viewSettings: [];
  claims: {workspaceAdmin: OriginalWorkspaceAdminAccess[]; superAdmin?: []};
  access: {workspaceAdmin: string[]; superAdmin?: []};
};

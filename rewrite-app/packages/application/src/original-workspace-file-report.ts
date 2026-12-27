import {DOMParser, type Element} from '@xmldom/xmldom';
import {inspectOriginalHtmlResource,type NativeCatalogVersion} from './original-resource-metadata.js';
import type {WorkspaceCatalogFile, WorkspaceFileValidationReport} from '@testcenter-rewrite-app/domain';
import {normalizeWorkspacePlayerResourceId,workspaceBookletUnitIds,type WorkspaceCatalogInput} from './workspace-file-catalog.js';
import {collectOriginalParticipantAssignments} from './original-participant-assignments.js';
import {parseOriginalTestName} from './original-test.js';
import {getTestcenterXmlSchemaLocation, originalXmlSchemaPolicy, originalXmlSchemaVersions,
  parseOriginalXmlSchemaReference} from './original-xml-schema.js';

/** Source File::report keeps four messages and an aggregate in position five. */
export function appendWorkspaceFileReport(report:WorkspaceFileValidationReport,level:'error'|'warning'|'info',message:string):void {
  const rows=report[level]??=[];
  if(rows.length===5){const prior=/^(\d+) more (?:error|warning|info)s\.$/.exec(rows[4]!);rows[4]=`${prior?Number(prior[1])+1:2} more ${level}s.`;}
  else rows.push(message);
  report[level]=rows;
}

export function workspaceFileOverwriteWarning(fileName: string): string {
  const name = fileName.split(/[\\/]/).at(-1);
  return `File of name \`${name}\` did already exist and was overwritten.`;
}

export function readWorkspaceFileReport(input:WorkspaceCatalogInput,{unused=false,archiveEntries,reportAttachments=true,nativeCatalogVersion}:{
  unused?:boolean;archiveEntries?:number;reportAttachments?:boolean;nativeCatalogVersion?:NativeCatalogVersion
}={}):WorkspaceFileValidationReport {
  const report:WorkspaceFileValidationReport={};
  const add=(level:'error'|'warning'|'info',message:string)=>appendWorkspaceFileReport(report,level,message);
  const name=input.fileName.split('/').at(-1)!;
  if(input.fileType==='Resource'&&/\.html$/i.test(name)){
    const parsed=inspectOriginalHtmlResource(input.fileName,input.sourceText??'',input.sourceBytes,nativeCatalogVersion);
    for(const message of parsed.errors)add('error',message);
    for(const message of parsed.warnings)add('warning',message);
    for(const message of parsed.info)add('info',message);
  }

  if(input.fileType==='Resource'&&/\.itcr\.zip$/i.test(name)&&archiveEntries!==undefined)add('info',`Contains ${archiveEntries} files.`);
  if(input.sourceText&&!/<!DOCTYPE\b/i.test(input.sourceText)&&['Unit','Booklet','Testtakers','SysCheck'].includes(input.fileType)){
    let document;
    try{document=new DOMParser({onError(){}}).parseFromString(input.sourceText,'application/xml');}catch{}
    if(input.fileType==='Unit'&&document){
      const definitions=[...Array.from(document.getElementsByTagName('Definition'))];
      for(const element of definitions)if(element.hasAttribute('type'))add('warning','Element `/Unit/Definition/@type` is deprecated.');
      const headers=document.getElementsByTagName('Metadata');
      for(let i=0;i<headers.length;i++)for(let n=0;n<headers.item(i)!.getElementsByTagName('Lastchange').length;n++)add('warning','Element `/Unit/Metadata/Lastchange` is deprecated.');
      const dependencies=document.getElementsByTagName('Dependencies');
      for(let i=0;i<dependencies.length;i++)for(let n=0;n<dependencies.item(i)!.getElementsByTagName('file').length;n++)add('warning','Element `/Unit/Dependencies/file` is deprecated.');
      const variables=document.getElementsByTagName('BaseVariables');let attachments=0;
      for(let i=0;i<variables.length;i++){const rows=variables.item(i)!.getElementsByTagName('Variable');for(let n=0;n<rows.length;n++)if(rows.item(n)?.getAttribute('type')==='attachment')attachments++;}
      if(reportAttachments&&attachments)add('info',`\`${attachments}\` attachment(s) requested.`);
    }
  }
  if(unused&&['Resource','Unit','Booklet'].includes(input.fileType))add('warning',`${input.fileType} is never used`);
  return report;
}

const upperId = (id: string) => id.replace(/[a-z]/g, letter => letter.toUpperCase());

function assignedTestNames(login: Element) {
  const assignments = Array.from(login.getElementsByTagName('Booklet'), book => {
    const id = upperId((book.textContent ?? '').trim());
    const state = book.getAttribute('state') ?? '';
    const test = parseOriginalTestName(state ? id + '#' + state : id);
    const codes = (book.getAttribute('codes') ?? '').trim();
    return {assignmentKey: test.name, bookletKey: test.fileId, statePreset: test.states,
      accessCodes: codes && codes !== '0' ? codes.split(' ') : []};
  }).filter(assignment => assignment.bookletKey);
  return [...collectOriginalParticipantAssignments(assignments).values()].flat();
}

function rosterDependencyErrors(source: string, missing: Set<string>, requireLoginPassword: boolean): string[] {
  const document = new DOMParser({onError() {}}).parseFromString(source, 'application/xml');
  const errors: string[] = [];
  for (const group of Array.from(document.getElementsByTagName('Group'))) {
    const logins = Array.from(group.getElementsByTagName('Login'), login => ({
      name: login.getAttribute('name') ?? '', mode: login.getAttribute('mode') ?? '',
      hasPassword: Boolean(login.getAttribute('pw')), tests: assignedTestNames(login)
    }));
    const groupTests = new Map<string, string>();
    for (const login of logins) {
      if (login.mode === 'monitor-group') continue;
      for (const test of login.tests) groupTests.set(test.assignmentKey, test.bookletKey);
    }
    for (const login of logins) {
      const ids = login.mode === 'monitor-group' ? groupTests.values() : login.tests.map(test => test.bookletKey);
      for (const id of ids) {
        if (missing.has(id)) errors.push(`Booklet \`${id}\` not found for login \`${login.name}\``);
      }
      if (requireLoginPassword && !login.hasPassword && login.mode !== 'sys-check-login') {
        errors.push(`Login \`${login.name}\` has no password, but passwords are required on this instance`);
      }
    }
  }
  return errors;
}

// Match the original multipart reader only after validation has rejected the
// member. Return only the line and a bounded XML encoding name for declarations.
function rejectedEncodingMessage(bytes: Uint8Array, code: string): string | undefined {
  if (code === 'source_document_xml_malformed') {
    // Without a BOM or a leading '<', libxml stops at the first NUL byte.
    const whitespace = (value: number | undefined) =>
      value === 0x20 || value === 0x09 || value === 0x0d || value === 0x0a;
    if (whitespace(bytes[0]) && bytes[1] === 0) {
      return "Error [4] in line " + (bytes[0] === 0x0a ? 2 : 1) + ": Start tag expected, '<' not found";
    }
    if (bytes[0] === 0 && (whitespace(bytes[1]) ||
        (bytes[1] === 0 && bytes[2] === 0 && whitespace(bytes[3])))) {
      return 'Error [4] in line 1: Document is empty';
    }
  }
  if (code === 'source_document_xml_encoding_unsupported') {
    const prefix = Buffer.from(bytes.subarray(0, 256)).toString('latin1');
    const declaration = /^<\?xml[ \t\r\n]+version[ \t\r\n]*=[ \t\r\n]*(["'])1\.[0-9]+\1[ \t\r\n]+encoding[ \t\r\n]*=[ \t\r\n]*(["'])([A-Za-z][A-Za-z0-9._-]{0,31})\2/.exec(prefix);
    if (!declaration) return 'Unsupported XML encoding.';
    const line = declaration[0].split('\n').length;
    return 'Error [32] in line ' + line + ': Unsupported encoding ' + declaration[3];
  }
  return undefined;
}

export type OriginalRosterDuplicate = {
  kind: 'login' | 'group';
  value: string;
  fileName: string;
  workspaceName?: string;
};

// IQB validates the re-serialized document. Its declaration consumes line
// one and it preserves prologue comments and processing instructions.
function originalRootLine(root: Element): number {
  let line = 2;
  for (let node = root.previousSibling; node; node = node.previousSibling) {
    if (node.nodeType === node.COMMENT_NODE ||
        (node.nodeType === node.PROCESSING_INSTRUCTION_NODE && node.nodeName !== 'xml')) {
      line += (node.nodeValue ?? '').split(/\r\n?|\n/u).length;
    }
  }
  return line;
}

function schemaReferenceErrors(input: WorkspaceCatalogInput, code: string): string[] | undefined {
  const type = input.fileType;
  if (type === 'Resource' || type === 'Package') return undefined;
  const policy = originalXmlSchemaPolicy[type];
  const expected = 'Expected a schema URL like `https://w3id.org/iqb/spec/' + policy.repo +
    '/<version>` with major version ' + policy.min + ' to ' + policy.max + '.';
  if (code === 'testcenter_xml_schema_reference_missing') return ['File has no link to XSD-schema. ' + expected];
  if (code !== 'testcenter_xml_schema_reference_invalid' && code !== 'testcenter_xml_schema_version_unsupported') {
    return undefined;
  }
  if (!input.sourceText || /<!DOCTYPE\b/iu.test(input.sourceText)) return undefined;
  let root: Element | null;
  try {
    root = new DOMParser({onError() {}}).parseFromString(input.sourceText,'application/xml').documentElement;
  } catch { return undefined; }
  if (root?.nodeName !== type) return undefined;
  const declared = parseOriginalXmlSchemaReference(getTestcenterXmlSchemaLocation(root));
  if (!declared) return ['XSD schema URL could not be resolved. ' + expected];
  if (declared.root !== type) {
    const messages = ['Different xsd root-tag. Expected: `' + declared.root + '` '];
    if (originalXmlSchemaVersions.some(item => item.root === declared.root && item.version === declared.version)) {
      messages.push(`Error [1845] in line ${originalRootLine(root)}: Element '${type}': ` +
        'No matching global declaration available for the validation root.');
    }
    return messages;
  }
  if (code === 'testcenter_xml_schema_version_unsupported' && declared.version.length <= 32) {
    return [`XSD schema version \`${declared.version}\` of \`${policy.repo}\` is not supported. ` +
      `Supported major versions: ${policy.min} to ${policy.max}.`];
  }
  return undefined;
}

type ReportContext = {
  requireLoginPassword?: boolean;
  multipartBytes?: Uint8Array;
  unitReferences?: WorkspaceCatalogFile['unresolvedReferences'];
};

/** Translate native intake failures with a measured Source equivalent. Existing
 * validation codes/gates remain authoritative; no raw parser or roster data is
 * added to the separate catalog read model. */
export function workspaceFileReportErrors(input:WorkspaceCatalogInput,error:{errorCode:string;message:string;details?:unknown},
    {requireLoginPassword = false, multipartBytes, unitReferences}: ReportContext = {}):string[]{
  const details=error.details as {diagnostics?:Array<{severity:string;code:string;message:string}>;unresolvedReferences?:Array<{reference:string;fileType:string;relationship:string}>}|undefined;
  if (error.errorCode === 'source_package_testtakers_group_duplicate' ||
      error.errorCode === 'source_package_testtakers_login_duplicate') {
    const duplicates = (error.details as {nativeDuplicates?: OriginalRosterDuplicate[]} | undefined)?.nativeDuplicates;
    if (duplicates?.length) return duplicates.map(({kind, value, fileName, workspaceName}) => {
      const workspace = workspaceName === undefined ? '' : `on workspace \`${workspaceName}\` `;
      return `Duplicate ${kind}: \`${value}\` - also ${workspace}in file \`${fileName}\``;
    });
  }
  const diagnostics=details?.diagnostics?.filter(row=>row.severity==='error');
  if(error.errorCode==='source_package_file_name_too_long')return['Filename too long!'];
  for (const diagnostic of diagnostics ?? []) {
    const messages = schemaReferenceErrors(input, diagnostic.code);
    if (!messages) continue;
    // XMLFileUnit still checks DefinitionRef for an invalid schema. The
    // other dependencies require a valid Unit. Use this upload's catalog.
    const missing = unitReferences?.find(item =>
      item.relationship === 'isDefinedBy' && !item.candidateSourcePackageIds.length);
    if (input.fileType === 'Unit' && missing) messages.push('Resource `' + missing.reference + '` not found');
    return messages;
  }
  if(diagnostics?.some(row=>row.code==='testcenter_xml_root_invalid')&&input.sourceText){
    try{const document=new DOMParser({onError(){}}).parseFromString(input.sourceText,'application/xml');return[`Invalid root-tag: \`${document.documentElement?.nodeName??''}\``];}catch{}
  }
  if(error.errorCode==='workspace_file_dependencies_unresolved'&&details?.unresolvedReferences){
    const missing=details.unresolvedReferences;
    if(input.fileType==='Unit'){
      const resources=missing.filter(row=>row.relationship!=='usesPlayer');
      // IQB checks the definition and scheme in sequence, before player files.
      const blocking=resources.find(row=>row.relationship==='isDefinedBy'||row.relationship==='usesScheme');
      if(blocking)return [`Resource \`${blocking.reference}\` not found`];
      return resources.length?resources.map(row=>`Resource \`${row.reference}\` not found`):missing.map(row=>`Player not found \`${(normalizeWorkspacePlayerResourceId(row.reference)??row.reference).replace(/[a-z]/g,letter=>letter.toUpperCase())}\`.`);
    }
    if (input.fileType === 'Booklet') {
      const unresolved = new Set(missing.map(row => upperId(row.reference)));
      let unitIds = [...unresolved];
      if (input.sourceText && !/<!DOCTYPE\b/i.test(input.sourceText)) {
        const root = new DOMParser({onError() {}}).parseFromString(input.sourceText, 'application/xml').documentElement;
        if (root) {
          const occurrences = workspaceBookletUnitIds(root).map(upperId).filter(id => unresolved.has(id.trim()));
          if (occurrences.length) unitIds = occurrences;
        }
      }
      return unitIds.map(id => `Unit \`${id}\` not found`);
    }
    if (input.fileType === 'Testtakers' && input.sourceText) {
      const messages = rosterDependencyErrors(input.sourceText, new Set(missing.map(row => upperId(row.reference))), requireLoginPassword);
      if (messages.length) return messages;
    }
  }
  if(multipartBytes && /\.xml$/i.test(input.fileName) && error.errorCode==='workspace_file_validation_failed' && diagnostics?.length){
    return diagnostics.map(row=>rejectedEncodingMessage(multipartBytes,row.code) ?? row.message);
  }
  return diagnostics?.length?diagnostics.map(row=>row.message):[error.message.replace(/(File of name `)(?:Unit|Booklet|Testtakers|SysCheck|Resource)\//,'$1')];
}

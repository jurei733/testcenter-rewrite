import type {SourcePackage,WorkspaceActivityEvent} from '@testcenter-rewrite-app/domain';
import bunzip from 'seek-bzip';
import {FirstSliceError} from './first-slice-error.js';
import {originalResourcePackagePrefix} from './original-resource-package.js';

type Entry={fileName:string;uncompressedSize:number;modifiedAt?:string};
export type WorkspaceArchiveOrigin={archiveFileName:string;archiveSha256:string;archiveEntryName:string;archiveEntryModifiedAt?:string};

/** Physical ZIP members retain their Source modification time without changing
 * the immutable intake/audit timestamp of the source-package record. */
export function applyWorkspaceArchiveTimestamps<T extends {sourcePackageId:string;uploadedAt:string}>(files:T[],events:Pick<WorkspaceActivityEvent,'eventType'|'subjectId'|'details'>[]):T[]{
  const times=new Map<string,string>();
  for(const event of events){
    const id=event.eventType==='source_package_created'?event.subjectId:event.eventType==='source_package_replaced'&&typeof event.details.replacementSourcePackageId==='string'?event.details.replacementSourcePackageId:null;
    const time=event.details.archiveEntryModifiedAt;
    if(id&&typeof time==='string'&&Number.isFinite(Date.parse(time)))times.set(id,time);
  }
  return files.map(file=>times.has(file.sourcePackageId)?{...file,uploadedAt:times.get(file.sourcePackageId)!}:file);
}

export function assertWorkspaceUploadName(value:unknown):asserts value is string {
  if(typeof value!=='string'||!value.trim()||/[\\/\x00-\x1f\x7f]/.test(value)||value==='.'||value==='..')
    throw new FirstSliceError(400,'workspace_file_name_invalid','A workspace file requires a basename without paths or control characters.');
  if(Buffer.byteLength(value,'utf8')>120)throw new FirstSliceError(400,'source_package_file_name_too_long',
    'Source package file names must not exceed 120 UTF-8 bytes.');
}

/** The ZIP reader has already checked the declared length against its limit. */
export function decodeWorkspaceBzip2Member(compressed: Buffer, expectedSize: number): Buffer | null {
  const output = Buffer.alloc(expectedSize);
  let inputOffset = 0;
  let outputOffset = 0;
  bunzip.decode({
    read(target, offset, length) {
      const end = Math.min(inputOffset + length, compressed.length);
      const count = compressed.copy(target, offset, inputOffset, end);
      inputOffset += count;
      return count;
    },
    readByte() {
      // Require a complete stream footer, even after reading the expected data.
      if (inputOffset === compressed.length) throw new RangeError('Incomplete BZIP2 member.');
      return compressed[inputOffset++]!;
    }
  }, {
    writeByte(byte) {
      if (outputOffset === output.length) throw new RangeError('BZIP2 member exceeds its declared length.');
      output[outputOffset++] = byte;
    }
  });
  return inputOffset === compressed.length && outputOffset === output.length ? output : null;
}

/** IQB flattens the extracted directories before applying same-name overwrites.
 * The reference containers visit siblings in reverse creation order, depth
 * first. Reproduce that order in memory only for colliding basenames. Retain
 * each actual member, including its full origin, bytes and timestamp. */
function orderArchiveCollisions<T extends {entryName:string}>(members:T[],paths:string[]):T[]{
  const basename=(path:string)=>path.slice(path.lastIndexOf('/')+1);
  const byName=new Map<string,number[]>();
  for(const [i,{entryName}]of members.entries()){
    const name=basename(entryName);
    if(!byName.has(name))byName.set(name,[]);
    byName.get(name)!.push(i);
  }
  if(byName.size===members.length)return members;
  const byPath=new Map(members.map(member=>[member.entryName,member]));
  const result=[...members];
  const pending=[{paths,offset:0}];
  while(pending.length){
    const group=pending.pop()!;
    if(group.paths.length===1){
      const member=byPath.get(group.paths[0]!);
      if(member){
        const slots=byName.get(basename(member.entryName))!;
        result[slots.pop()!]=member;
      }
      continue;
    }
    const branches=new Map<string,string[]>();
    for(const path of group.paths){
      if(path.length<=group.offset)continue; // explicit directory entry
      const end=path.indexOf('/',group.offset);
      const prefix=end<0?path:path.slice(0,end);
      if(!branches.has(prefix))branches.set(prefix,[]);
      branches.get(prefix)!.push(path);
    }
    // Visit first-created branches first and fill the last upload slots first.
    for(const [prefix,items]of [...branches].reverse())pending.push({paths:items,offset:prefix.length+1});
  }
  return result;
}

/** Validate the complete container before publishing any physical member.
 * Ordinary nested ZIPs are opaque resources. Only ITCR resources have their
 * own independently bounded installation contract. Never extract to disk. */
export function createOriginalWorkspaceArchives<E extends Entry>(deps:{
  originalUiVersion?: '19.0' | '19.2';
  decode:(source:SourcePackage)=>{bytes:Uint8Array}|null;
  entries:(bytes:Buffer,maximumEntries:number)=>E[]|null;
  read:(bytes:Buffer,entry:E,maximumBytes:number)=>Buffer|null;
  safe:(path:string,directory:boolean)=>boolean;
  normalize:(path:string)=>string;
}) {
  const invalid=()=>new FirstSliceError(400,'workspace_archive_invalid','The ZIP archive is invalid.');
  const oversized=()=>new FirstSliceError(413,'workspace_archive_too_large','The ZIP archive exceeds its bounded archive, member, entry or expanded-size limit.');
  return {read(source:SourcePackage, iqbTraversal=false){
    const decoded=deps.decode(source);if(!decoded)throw invalid();
    if(decoded.bytes.byteLength>64*1024*1024)throw oversized();
    const bytes=Buffer.from(decoded.bytes),entries=deps.entries(bytes,10_000);if(!entries)throw invalid();
    const identities=new Map<string,string>(),files=new Set<string>(),paths:string[]=[];let expanded=0;
    const exact=new Set<string>(),rejectedPackages=new Set<string>();
    for(const entry of entries){
      const directory=entry.fileName.endsWith('/');if(!deps.safe(entry.fileName,directory))throw invalid();
      const path=deps.normalize(entry.fileName),key=path.toLowerCase();
      const previous=identities.get(key);
      if(previous!==undefined){
        // Keep distinct spellings of the same ITCR suffix for individual
        // rejection reports. Neither member may reach storage. Exact duplicates,
        // directories and any other ambiguous path still reject the container.
        const stem=originalResourcePackagePrefix(path,'19.2');
        if(deps.originalUiVersion!=='19.2'||directory||!files.has(key)||exact.has(path)||
            !stem||stem.endsWith('/')||stem===path||originalResourcePackagePrefix(previous,'19.2')!==stem)throw invalid();
        rejectedPackages.add(key);
      }
      exact.add(path);identities.set(key,path);paths.push(path);
      const limit=/\.itcr\.zip$/i.test(path)?64*1024*1024:20*1024*1024;
      if(!Number.isSafeInteger(entry.uncompressedSize)||entry.uncompressedSize<0)throw invalid();
      expanded+=entry.uncompressedSize;if(entry.uncompressedSize>limit||expanded>50*1024*1024)throw oversized();
      if(!directory)files.add(key);
    }
    for(const path of paths){const parts=path.toLowerCase().split('/');for(let i=1;i<parts.length;i++)if(files.has(parts.slice(0,i).join('/')))throw invalid();}
    const members:Array<{entryName:string;bytes:Buffer;modifiedAt?:string;rejectPackage?:boolean}>=[];
    for(const entry of entries){
      const directory=entry.fileName.endsWith('/'),path=deps.normalize(entry.fileName);
      const content=deps.read(bytes,entry,directory?0:/\.itcr\.zip$/i.test(path)?64*1024*1024:20*1024*1024);
      if(content===null)throw invalid();if(!directory)members.push({entryName:path,bytes:Buffer.from(content),
        ...(rejectedPackages.has(path.toLowerCase())?{rejectPackage:true}:{}),
        ...(entry.modifiedAt?{modifiedAt:entry.modifiedAt}:{})});
    }
    return iqbTraversal ? orderArchiveCollisions(members,paths) : members;
  }};
}

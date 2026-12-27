import {applyWorkspaceDefinitions,workspaceDefinitionChoices} from './workspace-definition-choice.js';
import {originalUnitParentMatches,type OriginalUnitInput} from './original-unit-record.js';
import {parseOriginalTestName} from './original-test.js';
import {applyWorkspaceArchiveTimestamps} from './original-workspace-archive.js';
import type {SourcePackage,WorkspaceFileCatalog} from '@testcenter-rewrite-app/domain';
import type { FirstSliceRepository } from './ports/repository-contracts.js';
import {literalResourceUnits,buildWorkspaceFileCatalog,selectCurrentWorkspaceFiles,type WorkspaceCatalogInput} from './workspace-file-catalog.js';
import {originalParticipantGroupKeysEqual} from './original-participant-group.js';
import {FirstSliceError} from './first-slice-error.js';
import {originalResourceMediaType} from './original-resource-media-type.js';
import {originalResourcePackagePrefix} from './original-resource-package.js';
import {createWorkspaceFilePublicationRevision} from './workspace-file-publication.js';
import {readWorkspaceFileSnapshot, type WorkspaceFileReader} from './workspace-file-snapshot.js';
import {DOMParser,type Element} from '@xmldom/xmldom';
import {normalizeWorkspacePlayerResourceId} from './workspace-file-catalog.js';
type Scope={tenantId:string;workspaceId:string};
export type OriginalBookletFiles={xml:string;widgets?:Record<string,{path:string;label:string}>;resources:Record<string,Record<string,string[]>>};

function originalReviewLabelKey(alias:string):string|bigint {
  if(!/^(?:0|-?[1-9]\d{0,18})$/.test(alias))return alias;
  const value=BigInt(alias);
  return value>=-(1n<<63n)&&value<(1n<<63n)?value:alias;
}

function originalReviewUnitLabels(node:Element):Map<string|bigint,string> {
  let labels=new Map<string|bigint,string>();
  for(let child=node.firstChild;child;child=child.nextSibling){
    if(child.nodeType!==1)continue;
    const element=child as Element;
    if(element.tagName==='Unit'){
      const raw=element.getAttribute('alias');
      const alias=raw&&raw!=='0'?raw:element.getAttribute('id')??'';
      labels.set(originalReviewLabelKey(alias),element.getAttribute('label')??'');
      continue;
    }
    // The Original merges each child's labels with PHP array_merge. It
    // renumbers integer keys from both maps and preserves string aliases.
    const nested=originalReviewUnitLabels(element),merged=new Map<string|bigint,string>();
    let nextIndex=0n;
    for(const entries of [labels,nested]){
      for(const [key,label] of entries)merged.set(typeof key==='bigint'?nextIndex++:key,label);
    }
    labels=merged;
  }
  return labels;
}

type TestFileRepository = WorkspaceFileReader & Pick<FirstSliceRepository, 'getTestRunById'>;

export function createOriginalTestFiles(deps:{repository: TestFileRepository;project:(source:SourcePackage)=>WorkspaceCatalogInput;decode:(source:SourcePackage)=>{bytes:Uint8Array}|null;
 originalUiVersion?:'19.0'|'19.2';readPackage:(source:SourcePackage,path:string)=>Uint8Array|null}){
 const cache=new Map<string,{revision:string;catalog:WorkspaceFileCatalog;units:ReturnType<typeof applyWorkspaceDefinitions>;bytes:number}>();let retainedBytes=0;
 const current=async(scope:Scope)=>{
  const {sourcePackages: sources, activityEvents: events} = await readWorkspaceFileSnapshot(deps.repository, scope, 'runtime');
  const physical=selectCurrentWorkspaceFiles(sources,events).filter(source=>source.status!=='rejected');
  const revision=createWorkspaceFilePublicationRevision({sourcePackages:sources,activityEvents:events}),key=JSON.stringify([scope.tenantId,scope.workspaceId]),known=cache.get(key);
  if(known?.revision===revision)return{physical,catalog:known.catalog,units:known.units};
  const catalog=buildWorkspaceFileCatalog(applyWorkspaceArchiveTimestamps(physical.map(deps.project),events),{requireDependencies:true, literalUnits:literalResourceUnits(events)});
  const units=applyWorkspaceDefinitions(catalog,workspaceDefinitionChoices(physical,events));
  const bytes=Buffer.byteLength(JSON.stringify([catalog,[...units]]),'utf8');
  if(known){retainedBytes-=known.bytes;cache.delete(key);}if(bytes<=64*1024*1024){cache.set(key,{revision,catalog,units,bytes});retainedBytes+=bytes;
   while(cache.size>16||retainedBytes>64*1024*1024){const oldest=cache.keys().next().value!;retainedBytes-=cache.get(oldest)!.bytes;cache.delete(oldest);}}
  return{physical,catalog,units};
 };
 return{
  async reviewLabels(scope:Scope,fileId:string):Promise<{bookletLabel:string;unitLabels:Record<string,string>}>{
   const{physical,catalog}=await current(scope),matches=catalog.items.filter(file=>file.fileType==='Booklet'&&originalParticipantGroupKeysEqual(file.metadata.identifier,fileId));
   if(matches.length>1)throw new FirstSliceError(409,'original_booklet_ambiguous','The current physical Booklet is ambiguous.');
   const file=matches[0],source=file?physical.find(row=>row.sourcePackageId===file.sourcePackageId):undefined;
   if(!source)return{bookletLabel:'',unitLabels:{}};const xml=deps.project(source).sourceText;
   if(typeof xml!=='string')return{bookletLabel:'',unitLabels:{}};
   const document=new DOMParser({onError(){}}).parseFromString(xml,'application/xml'),root=document.documentElement;
   const metadata=Array.from(root?.childNodes??[]).find(node=>node.nodeType===1&&(node as Element).tagName==='Metadata') as Element|undefined;
   const bookletLabel=metadata?.getElementsByTagName('Label')[0]?.textContent??'';
   const units=root?.getElementsByTagName('Units')[0];
   const unitLabels=units?Object.fromEntries(Array.from(originalReviewUnitLabels(units),([key,label])=>[String(key),label])):{};
   return{bookletLabel,unitLabels};
  },
  async unit(scope:Scope,fileId:string,includeReferencedDefinition=true,mapping?:OriginalUnitInput):Promise<{definition:string;definitionType:string;captureAttachment?:true}>{
   const{physical,catalog,units}=await current(scope),matches=catalog.items.filter(file=>file.fileType==='Unit'&&originalParticipantGroupKeysEqual(file.metadata.identifier,fileId));
   if(matches.length!==1)throw new FirstSliceError(matches.length?409:404,'original_unit_file_unavailable','The current physical Unit is unavailable.');
   let file=matches[0]!, selected=false;
   if(units.size){
    const run=mapping?await deps.repository.getTestRunById(mapping.testRunId):null;
    const name=run?.originalResultState?.bookletName;
    if(!mapping||!originalUnitParentMatches(mapping,run)||mapping.tenantId!==scope.tenantId||mapping.workspaceId!==scope.workspaceId||!name)
     throw new FirstSliceError(403,'original_test_forbidden','Access to this test is not provided.');
    const bookletId=parseOriginalTestName(name).fileId;
    const books=catalog.items.filter(row=>row.fileType==='Booklet'&&originalParticipantGroupKeysEqual(row.metadata.identifier,bookletId));
    if(books.length!==1)throw new FirstSliceError(404,'original_booklet_unavailable','The current physical Booklet is unavailable.');
    const book=books[0]!;
    if([...units.values()].some(unit=>unit?.sourcePackageId===file.sourcePackageId)&&
       !book.dependencies.some(edge=>edge.relationship==='containsUnit'&&edge.sourcePackageId===file.sourcePackageId))
     throw new FirstSliceError(404,'original_unit_file_unavailable','The bound Unit is not part of this Booklet.');
    const bound=units.get(book.sourcePackageId);
    if(bound===null)throw new FirstSliceError(404,'original_unit_file_unavailable','The selected physical definition is unavailable.');
    if(bound?.sourcePackageId===file.sourcePackageId){file=bound;selected=true;}
   }
   if(file.unresolvedReferences.length)throw new FirstSliceError(404,'original_unit_file_unavailable','The current physical Unit is unavailable.');
   const source=physical.find(row=>row.sourcePackageId===file.sourcePackageId)!,xml=deps.project(source).sourceText;
   if(typeof xml!=='string')throw new FirstSliceError(404,'original_unit_file_unavailable','The current physical Unit is unavailable.');
   const document=new DOMParser({onError(){}}).parseFromString(xml,'application/xml'),root=document.documentElement;
   const definitions:Element[]=[];for(let child=root?.firstChild;child;child=child.nextSibling)if(child.nodeType===1&&['Definition','DefinitionRef'].includes((child as Element).tagName))definitions.push(child as Element);
   const inline=definitions.find(node=>node.tagName==='Definition');let definition='';for(let node=inline?.firstChild;node;node=node.nextSibling)if(node.nodeType===3||node.nodeType===4)definition+=node.nodeValue??'';
   if(!inline&&definitions.some(node=>node.tagName==='DefinitionRef')){
    // Resolve through the validated current catalog, never through an arbitrary
    // filesystem path or a resource from another workspace/publication.
    const references=file.dependencies.filter(row=>row.relationship==='isDefinedBy');
    const resource=references.length===1?catalog.items.find(row=>row.sourcePackageId===references[0]!.sourcePackageId&&row.fileType==='Resource'):null;
    const resourceSource=resource?physical.find(row=>row.sourcePackageId===resource.sourcePackageId):null;
    const decoded=resourceSource?deps.decode(resourceSource):null;
    if(!decoded)throw new FirstSliceError(404,'original_unit_file_unavailable','The current physical Unit definition is unavailable.');
    try{
     const referencedDefinition=new TextDecoder('utf-8',{fatal:true}).decode(decoded.bytes);
     // Original's Unit response has only the inline Definition. The loader
     // fetches DefinitionRef through the separately authorized resource route.
     // A path-bound definition is available only through the owned Test,
     // never by extending a group token to arbitrary upload directories.
     if(includeReferencedDefinition||selected)definition=referencedDefinition;
    }
    catch{throw new FirstSliceError(409,'original_unit_definition_encoding','The Unit definition is not valid UTF-8.');}
   }
   const player=file.dependencies.find(row=>row.relationship==='usesPlayer'),target=player?catalog.items.find(row=>row.sourcePackageId===player.sourcePackageId):null;
   const raw=definitions[0]?.getAttribute('player')??'',definitionType=(target?.metadata.identifier??normalizeWorkspacePlayerResourceId(raw)??'').replace(/[A-Z]/g,c=>c.toLowerCase());
   // A display hint for the native Player only. Attachment access still uses
   // the saved release and the initialized Unit in the upload transaction.
   const variables=Array.from(root?.childNodes??[]).find(node=>node.nodeType===1&&(node as Element).localName==='BaseVariables');
   const capture=includeReferencedDefinition&&Array.from(variables?.childNodes??[]).some(node=>{
    if(node.nodeType!==1)return false;
    const field=node as Element;
    return field.localName==='Variable'&&!!field.getAttribute('id')?.trim()&&
      field.getAttribute('type')?.trim()==='attachment'&&field.getAttribute('format')?.trim()==='capture-image';
   });
   return{definition,definitionType,...(capture?{captureAttachment:true as const}:{})};
  },
  async booklet(scope:Scope,fileId:string):Promise<OriginalBookletFiles>{
   const{physical,catalog,units}=await current(scope);const matches=catalog.items.filter(file=>file.fileType==='Booklet'&&originalParticipantGroupKeysEqual(file.metadata.identifier,fileId));
   if(matches.length!==1)throw new FirstSliceError(matches.length?409:404,'original_booklet_unavailable','The current physical Booklet is unavailable.');
   const root=matches[0]!,source=physical.find(row=>row.sourcePackageId===root.sourcePackageId)!,xml=deps.project(source).sourceText;
   if(typeof xml!=='string')throw new FirstSliceError(409,'original_booklet_unavailable','The current physical Booklet is unavailable.');
   const bound=units.get(root.sourcePackageId);
   if(bound===null)throw new FirstSliceError(404,'original_unit_file_unavailable','The selected physical definition is unavailable.');
   const resources=new Map<string,Map<string,string[]>>();
   for(const edge of root.dependencies.filter(row=>row.relationship==='containsUnit')){
    const unit=catalog.items.find(row=>row.sourcePackageId===edge.sourcePackageId);if(!unit)continue;
    const groups=new Map<string,string[]>();
    for(const dependency of unit.dependencies){
      if(bound?.sourcePackageId===unit.sourcePackageId&&dependency.relationship==='isDefinedBy')continue;
      const file=catalog.items.find(row=>row.sourcePackageId===dependency.sourcePackageId);if(file?.fileType!=='Resource')continue;
      const paths=groups.get(dependency.relationship)??[];if(!paths.includes(file.fileName))paths.push(file.fileName);groups.set(dependency.relationship,paths);}
    if(groups.size)resources.set(unit.metadata.identifier,groups);
   }
   const widgets = new Map<string,{path:string;label:string}>();
   const widgetFiles = catalog.items.filter(file => file.fileType === 'Resource' && file.metadata.widgetModel &&
     !file.validationDiagnostics?.some(diagnostic => diagnostic.severity === 'error'));
   widgetFiles.sort((a,b) => (b.metadata.moduleVersion ?? '').localeCompare(a.metadata.moduleVersion ?? '', 'en', {numeric:true}));
   for (const file of widgetFiles) {
     const model = file.metadata.widgetModel!;
     if (!widgets.has(model)) widgets.set(model,{path:file.fileName,label:file.metadata.label});
   }
   const includeWidgets = deps.originalUiVersion === '19.2' || (deps.originalUiVersion !== '19.0' && widgets.size > 0);
   return{xml,...(includeWidgets ? {widgets:Object.fromEntries(widgets)} : {}),
     resources:Object.fromEntries([...resources].map(([id,groups])=>[id,Object.fromEntries(groups)]))};
  },
  async resource(scope:Scope,path:string):Promise<{bytes:Uint8Array;contentType:string}>{
   // A group capability never permits Unit/Testtakers files or parent traversal.
   if(!path.startsWith('Resource/'))throw new FirstSliceError(403,'original_resource_forbidden',`Access to file \`${path}\` not allowed with group-token.`);
   const segments=path.split('/');if(segments.some(part=>!part||part==='.'||part==='..')||/[\\\u0000-\u001f\u007f]/.test(path))throw new FirstSliceError(404,'original_resource_unavailable',`File not found: \`${path}\``);
   const[sources,events]=await Promise.all([deps.repository.listSourcePackagesByWorkspace(scope.tenantId,scope.workspaceId),deps.repository.listWorkspaceActivityEventsByWorkspace(scope.tenantId,scope.workspaceId)]);
   const current=selectCurrentWorkspaceFiles(sources,events).filter(row=>row.status!=='rejected'&&row.fileName.startsWith('Resource/'));
   const matches=current.filter(row=>row.fileName===path);
   const packages=current.filter(row=>/\.itcr\.zip$/i.test(row.fileName)&&
     path.startsWith(originalResourcePackagePrefix(row.fileName,deps.originalUiVersion)+'/'));
   if(matches.length+packages.length!==1)throw new FirstSliceError(404,'original_resource_unavailable',`File not found: \`${path}\``);
   if(packages.length){const source=packages[0]!,prefix=originalResourcePackagePrefix(source.fileName,deps.originalUiVersion);
    const bytes=deps.readPackage(source,path.slice(prefix.length+1));
    if(!bytes)throw new FirstSliceError(404,'original_resource_unavailable',`File not found: \`${path}\``);
    return{bytes,contentType:originalResourceMediaType(path)};
   }
   const decoded=deps.decode(matches[0]!);
   if(!decoded)throw new FirstSliceError(404,'original_resource_unavailable',`File not found: \`${path}\``);
   return{bytes:decoded.bytes,contentType:originalResourceMediaType(path)};
  }
 };
}

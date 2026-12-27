export type OriginalWorkspaceResultsMethod='GET'|'POST'|'DELETE';
export type OriginalWorkspaceResultsTransport=(method:OriginalWorkspaceResultsMethod,path:string,body:unknown,token:string,signal:AbortSignal,binary?:boolean)=>Promise<unknown>;
/** Bounded native requests keep expected authorization failures in this view.
 * CSV is never decoded or reserialized on its way to the browser download. */
export function createOriginalWorkspaceResultsTransport(fetcher:typeof fetch=globalThis.fetch):OriginalWorkspaceResultsTransport {
 return async(method,path,body,token,owner,binary=false)=>{
  const canonicalDetails=method==='GET'&&/^\/api\/v1\/tenants\/[^/?]+\/workspaces\/[^/?]+\/responses\/detailed\?[^#]+$/.test(path);
  const canonicalExport=method==='POST'&&binary&&body!==undefined&&
   /^\/api\/v1\/tenants\/[^/?]+\/workspaces\/[^/?]+\/exports\/(?:responses\.csv|logs\.csv|reviews\.csv|original-results\.zip)$/.test(path);
  const canonicalDeletion=method==='DELETE'&&!binary&&body!==undefined&&
   /^\/api\/v1\/tenants\/[^/?]+\/workspaces\/[^/?]+\/results\/groups$/.test(path);
  const canonical=canonicalDetails||canonicalExport||canonicalDeletion;
  const allowed=method==='GET'&&/^\/api\/v1\/tenants\/[^/?]+\/workspaces\/[^/?]+\/original-administration$/.test(path)||
   method==='POST'&&binary&&body!==undefined&&/^\/workspace\/[1-9]\d*\/report\/(?:response|log|review)$/.test(path)||
   method==='GET'&&/^\/workspace\/[1-9]\d*\/(?:results(?:\?view=complete)?|responses\/detailed|report\/(?:response|log|review)\?[^#]*)$/.test(path)||
   method==='DELETE'&&/^\/workspace\/[1-9]\d*\/responses(?:\/detailed)?$/.test(path);
  if(!token||!allowed&&!canonical)throw Error('Ungültige Anfrage der Ergebnisverwaltung.');
  const archive=path.endsWith('/original-results.zip');
  const accept=binary?(archive?'application/zip':'text/csv'):'application/json';
  owner.throwIfAborted();
  // Retire reads with their view. Once confirmed, a deletion can already
  // be committed on the server and still needs its bounded response.
  const deadline=AbortSignal.timeout(30000);
  const signal=method==='DELETE'?deadline:AbortSignal.any([owner,deadline]);
  const response=await fetcher(path,{method,signal,cache:'no-store',credentials:'omit',redirect:'error',
   headers:{...(canonical?{Authorization:'Bearer '+token}:{AuthToken:token}),Accept:accept,...body===undefined?{}:{'Content-Type':'application/json'}},
   ...body===undefined?{}:{body:JSON.stringify(body)}});
  if(!response.ok){
   if(canonicalExport&&archive&&response.status===409){
    const failure:unknown=await response.json().catch(()=>null);
    signal.throwIfAborted();
    if(failure&&typeof failure==='object'&&'error' in failure&&failure.error==='original_unit_history_unknown'){
     throw Error('Das Ergebnisarchiv konnte nicht erstellt werden, weil für mindestens eine ausgewählte Gruppe historische Aufgabenstände fehlen.');
    }
   }else{
    await response.body?.cancel();
   }
   if(canonicalExport&&response.status===413)throw Error('Die Auswahl überschreitet die zulässige Exportgröße.');
   throw Error(response.status===401||response.status===403?
   'Die Anmeldung oder die Berechtigung ist nicht mehr gültig.':`Die Ergebnisanfrage ist fehlgeschlagen (${response.status}).`);}
  if(method==='DELETE'&&!canonicalDeletion){
   // The original routes return an empty 200. Complete the response stream
   // before releasing the pending deletion, even when its view has closed.
   await response.arrayBuffer();
   signal.throwIfAborted();return;
  }
  const value=binary?await response.blob():await response.json();
  signal.throwIfAborted();return value;
 };
}

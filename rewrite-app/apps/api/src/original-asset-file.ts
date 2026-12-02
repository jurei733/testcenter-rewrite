import type {IncomingHttpHeaders} from 'node:http';
import type {ApplicationAsset} from '@testcenter-rewrite-app/domain';
import {originalFileErrorBody,originalFileRangeReply,selectOriginalFileRanges} from './original-file-byte-ranges.js';

type Reply={status:number;headers:Record<string,string>;bytes:Buffer};
const immutable='public, max-age=31536000, immutable';
const empty=()=>Buffer.alloc(0);
const failure=(status:number,reason:string,extra:Record<string,string>={}):Reply=>{
 const bytes=originalFileErrorBody(status,reason);
 return {status,headers:{'cache-control':'private, no-store','content-type':'text/html; charset=utf-8','content-length':String(bytes.length),...extra},bytes};
};

// Source file-server/nginx.conf uses Nginx's default exact date comparison.
// Its three HTTP date formats ignore the weekday and the trailing zone text;
// Date.parse alone would additionally accept ISO dates that Nginx rejects.
function httpTime(value:string):number{
 const separator=value.search(/[, ]/);if(separator<0)return -1;
 const rest=value.slice(separator+1).replace(/^ */,'');let day:number,year:number,monthText:string,hour:number,minute:number,second:number;
 if(value[separator]===','){
  const m=/^(\d{2})([ -])(.{3})\2(\d{4}|\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(rest);
  if(!m||m[2]===' '&&m[4]!.length!==4||m[2]==='-'&&m[4]!.length!==2)return -1;
  day=Number(m[1]);monthText=m[3]!;year=Number(m[4]);if(m[2]==='-')year+=year<70?2000:1900;
  hour=Number(m[5]);minute=Number(m[6]);second=Number(m[7]);
 }else{
  const m=/^(.{3}). ?(\d{1,2}) (\d{2}):(\d{2}):(\d{2}) (\d{4})/.exec(rest);if(!m)return -1;
  monthText=m[1]!;day=Number(m[2]);hour=Number(m[3]);minute=Number(m[4]);second=Number(m[5]);year=Number(m[6]);
 }
 const months:Record<string,number>={F:1,S:8,O:9,N:10,D:11};
 const month=monthText[0]==='J'?(monthText[1]==='a'?0:monthText[2]==='n'?5:6):monthText[0]==='M'?(monthText[2]==='r'?2:4):monthText[0]==='A'?(monthText[1]==='p'?3:7):months[monthText[0]!];
 if(month===undefined||hour>23||minute>59||second>59)return -1;
 const leap=year%4===0&&(year%100!==0||year%400===0),days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];if(day>days[month]!)return -1;
 const date=new Date(0);date.setUTCFullYear(year,month,day);date.setUTCHours(hour,minute,second,0);return date.getTime()/1000;
}
const matches=(value:string,etag:string,weak:boolean)=>value==='*'||value.split(',').some(part=>(weak?part.trim().replace(/^W\//,''):part.trim())===etag);

/** Native public assets follow the actual Source Nginx file-server contract.
 * API credentials are irrelevant here; assignment metadata remains no-store.
 * References: Nginx release-1.22.1 not_modified/range filters and HTTP time
 * parser; actual independent HTTP proof: native-application-asset-wire-http.
 */
export function originalAssetFile(method:string,request:IncomingHttpHeaders,asset:ApplicationAsset|null,storedName:string):Reply{
 if(!['GET','HEAD','POST'].includes(method))return failure(405,'Not Allowed');
 if(!asset)return {status:404,headers:{'cache-control':'private, no-store','content-type':'text/plain; charset=utf-8'},bytes:Buffer.from('File Server: File or Endpoint not found.')};
 if(method==='POST')return failure(405,'Not Allowed');
 const modified=Math.floor(Date.parse(asset.updatedAt)/1000);if(!Number.isSafeInteger(modified))throw Error('Invalid native asset modification time.');
 const etag='"'+modified.toString(16)+'-'+asset.byteLength.toString(16)+'"',last=new Date(modified*1000).toUTCString();
 if(request['if-unmodified-since']!==undefined&&httpTime(request['if-unmodified-since'])<modified||request['if-match']!==undefined&&!matches(request['if-match'],etag,false))return failure(412,'Precondition Failed');
 const validators=request['if-modified-since']!==undefined||request['if-none-match']!==undefined;
 const headers:Record<string,string>={'cache-control':immutable,etag,'last-modified':last};
 if(validators&&(request['if-modified-since']===undefined||httpTime(request['if-modified-since'])===modified)&&(request['if-none-match']===undefined||matches(request['if-none-match'],etag,true)))return {status:304,headers,bytes:empty()};
 // Nginx serves MIME by the generated filename extension, independently of
 // upload fileinfo. PNG bytes with an accepted .webp name are served as WebP.
 const type=storedName.endsWith('.webp')?'image/webp':/\.jpe?g$/.test(storedName)?'image/jpeg':'image/png';
 const ifRange=Array.isArray(request['if-range'])?request['if-range'].join(', '):request['if-range'];
 const range=request.range!==undefined&&(ifRange===undefined||(ifRange.endsWith('"')?ifRange===etag:httpTime(ifRange)===modified))
   ? selectOriginalFileRanges(request.range,asset.byteLength) : 'ignore';
 const reply=originalFileRangeReply(range,asset.byteLength,type,method==='HEAD',()=>Buffer.from(asset.dataBase64,'base64'));
 return {...reply,headers:{...(reply.status===416?{'cache-control':immutable}:headers),...reply.headers}};
}

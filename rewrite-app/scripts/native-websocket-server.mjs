import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {createProductionApiServer} from '../apps/api/dist/apps/api/src/index.js';
import {bindNativeSmokeServerOwner} from './native-monitor-smoke-io.mjs';
const server=await createProductionApiServer(),sockets=new Set();let blocked=false,phase='online',ackPhase='',ackFailures=0;
const [apiRequest,...otherRequests]=server.listeners('request');assert.equal(typeof apiRequest,'function');assert.deepEqual(otherRequests,[]);server.removeListener('request',apiRequest);
const heldAcks=new Map();
// The browser's offline switch can leave a service worker connected.
// In the owned reload test, disconnect every client at the server as well.
let disconnected = false;
let stallNextRestore = false;
let stalledAnswerPath;
let observeRetryPath;
// A browser may close the socket while the real API handler is still saving.
// The deliberately held request above the handler cannot commit and is excluded.
const unitWrites = new Set();
let unitSequence = 0;
async function drainUnitWrites(tag, closing) {
  // A closed page can still dispatch a keepalive write. Observe a quiet
  // interval after the *last* write, without retrying either export.
  let previous;
  do {
    previous = unitSequence;
    while (unitWrites.size) await Promise.all([...unitWrites]);
    if (closing) await delay(300);
  } while (unitWrites.size || unitSequence !== previous);
  process.send?.({nativeUnitDrained: tag, unitSequence});
}
server.prependListener('connection', socket => {
  if (disconnected) socket.destroy();
});
// Fail or hold before entering the real API handler, so an injected 503 cannot
// acknowledge a command or commit a business effect behind the browser's back.
server.on('request',(request,response)=>{
 const path=new URL(request.url,'http://owned.invalid').pathname;
 // The browser has sent the edit. Stop before the API can persist it or
 // acknowledge it, then let the test close the context while it is in flight.
 if (request.method === 'PUT' && path === stalledAnswerPath) {
  stalledAnswerPath = undefined;
  request.once('end', () => process.send?.({nativeAnswerReceived: path}));
  request.resume();
  const cleanup = setTimeout(() => response.destroy(), 30000);
  response.once('close', () => clearTimeout(cleanup));
  return;
 }
 if (stallNextRestore && request.method === 'GET' && path === '/session') {
  stallNextRestore = false;
  request.resume();
  process.send?.({nativeSessionStalledAt: Date.now()});
  // The actual browser deadline must fire before this cleanup limit.
  const cleanup = setTimeout(() => response.destroy(), 45000);
  response.once('close', () => clearTimeout(cleanup));
  return;
 }
 if(request.method==='PATCH'&&/^\/test\/[^/]+\/command\/[^/]+\/executed$/.test(path)){
  const record={phase:ackPhase,path,hasNativeToken:!!request.headers.authtoken};response.once('finish',()=>process.send?.({nativeWsAck:{...record,status:response.statusCode}}));
  if(ackPhase){
   if(ackFailures>0){ackFailures--;request.resume();response.writeHead(503,{'Content-Type':'text/plain','error-id':'OWNED-WS-ACK-FAILURE','test-mode':'integration'}).end('Owned temporary ACK failure');return;}
   const value={request,response};heldAcks.set(ackPhase,value);
   response.once('close',()=>{if(heldAcks.get(record.phase)===value)heldAcks.delete(record.phase);});process.send?.({nativeWsAckHeld:ackPhase});return;
  }
 }
 const operation = apiRequest.call(server, request, response);
 if (request.method === 'PUT' && path === observeRetryPath) {
  observeRetryPath = undefined;
  // A page observer can retire before WebKit delivers the last retry.
  void operation.then(
   () => process.send?.({nativeAnswerRetried: path, status: response.statusCode}),
   () => process.send?.({nativeAnswerRetried: path, status: 'failed'})
  );
 }
 if (['PUT', 'PATCH'].includes(request.method) && /^\/test\/\d+\/unit\/[^/]+\/(response|state)$/.test(path)) {
  unitSequence++;
  unitWrites.add(operation);
  const done = () => unitWrites.delete(operation);
  void operation.then(done, done);
 }
});
server.prependListener('upgrade',(request,socket)=>{
 process.send?.({nativeWsUpgrade:{phase,path:new URL(request.url,'http://owned.invalid').pathname}});
 if(blocked){socket.destroy();return;}sockets.add(socket);socket.once('close',()=>sockets.delete(socket));
});
server.on('request',(request,response)=>{
 const path=new URL(request.url,'http://owned.invalid').pathname;
 if(request.method==='GET'&&(/^\/test\/[^/]+\/commands$/.test(path)||/^\/monitor\/group\/[^/]+\/test-sessions$/.test(path)))
  response.once('finish',()=>process.send?.({nativeWsPoll:{phase,path,status:response.statusCode}}));
});
process.on('message',message=>{
 if (message?.nativeDrainUnits) void drainUnitWrites(message.nativeDrainUnits, message.closing);
 if (message?.nativeStallAnswer) {
  stalledAnswerPath = message.nativeStallAnswer;
  observeRetryPath = message.observeRetry ? stalledAnswerPath : undefined;
  process.send?.({nativeAnswerReady: stalledAnswerPath});
 }
 if (message?.nativeStallSession === true) {
  stallNextRestore = true;
  process.send?.({nativeStallReady: true});
 }
 if (typeof message?.nativeDisconnected === 'boolean') {
  disconnected = message.nativeDisconnected;
  if (disconnected) {
   server.closeAllConnections();
   for (const socket of sockets) socket.destroy();
  }
  process.send?.({nativeDisconnectedReady: disconnected});
 }
 if(message?.nativeWsAckFault){ackPhase=message.nativeWsAckFault.phase;ackFailures=message.nativeWsAckFault.failures;assert.ok(Number.isSafeInteger(ackFailures)&&ackFailures>=0);process.send?.({nativeWsAckFaultReady:ackPhase});}
 if(message?.nativeWsAckRelease){const value=heldAcks.get(message.nativeWsAckRelease);heldAcks.delete(message.nativeWsAckRelease);ackPhase='';ackFailures=0;if(value&&!value.response.destroyed&&!value.request.aborted)apiRequest.call(server,value.request,value.response);process.send?.({nativeWsAckReleased:message.nativeWsAckRelease,released:!!value});}
 if(message?.nativeWsControl){const control=message.nativeWsControl;blocked=control.blocked;phase=control.phase;const dropped=control.drop?sockets.size:0;if(control.drop)for(const socket of sockets)socket.destroy();process.send?.({nativeWsControlReady:phase,dropped});}
});
bindNativeSmokeServerOwner(server);server.listen(0,'127.0.0.1',()=>process.send?.({port:server.address().port}));

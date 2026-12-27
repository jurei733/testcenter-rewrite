import { Injectable } from '@angular/core';
import { appShellServiceWorkerScript } from '../app-shell-service-worker';

@Injectable()
export class NativeSharedBackendService {
  /** Older workers may not reply. A reload must still be possible offline. */
  async refreshShell(signal: AbortSignal): Promise<boolean> {
    try {
      const worker = navigator.serviceWorker?.controller;
      if (signal.aborted || !worker || worker.scriptURL !== new URL(appShellServiceWorkerScript, document.baseURI).href) {
        return false;
      }
      const {port1, port2} = new MessageChannel();
      try {
        return await new Promise<boolean>(resolve => {
          const finish = (updated: boolean) => {
            clearTimeout(timer);
            signal.removeEventListener('abort', cancel);
            resolve(updated);
          };
          const cancel = () => finish(false);
          const timer = setTimeout(cancel, 1500);
          signal.addEventListener('abort', cancel, {once: true});
          port1.onmessage = event => finish(event.data === true);
          port1.onmessageerror = cancel;
          try {
            worker.postMessage({type: 'testcenter-refresh-shell-v1'}, [port2]);
          } catch {
            cancel();
          }
        });
      } finally {
        port1.close();
        port2.close();
      }
    } catch {
      return false;
    }
  }
}

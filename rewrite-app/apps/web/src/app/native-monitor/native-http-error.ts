export class NativeMonitorHttpError extends Error {
 constructor(readonly status:number,message:string,readonly response?:{url:string;statusText:string;errorId?:string|null;testMode?:string|null}){super(message);}
}

export function nativeConnectionUnavailable(error: unknown): boolean {
  return error instanceof TypeError ||
    (error instanceof DOMException && error.name === 'TimeoutError') ||
    (error instanceof NativeMonitorHttpError && [502, 503, 504].includes(error.status));
}

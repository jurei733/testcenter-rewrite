import {NATIVE_BACKEND_URL,NATIVE_FILE_SERVER_URL} from '../../native-tokens';
import { Inject, Injectable , inject } from '@angular/core';
import { type HttpEvent, HttpEventType, type HttpResponse } from '@angular/common/http';
import {NativeHttpClient as HttpClient} from '../../native-http-client';
import { Observable, Subject, Subscription } from 'rxjs';
import { filter, map, startWith, switchMap, tap } from 'rxjs/operators';
import {
  type UnitData, type TestData, type StateReportEntry, type LoadingFile,
  type KeyValuePairString, type UnitStateUpdate, type TestStateUpdate, type Review, type UnitReview, type BookletReview
} from '../interfaces/test-controller.interfaces';
import { MainDataService } from '../../shared/services/maindata/maindata.service';

export interface NativeTimerClock {
  testletKey: string;
  status: 'running'|'paused'|'expired'|'cancelled';
  remainingMilliseconds: number;
  startedAt: string;
  expiresAt: string | null;
  displayCeilingSeconds?: number;
  exitPhase?: string;
  exitSuperseded?: true;
}

@Injectable({
  providedIn: 'root'
})
export class BackendService {
  private readonly fileServerUrl=inject(NATIVE_FILE_SERVER_URL);
  public backendUrl=inject(NATIVE_BACKEND_URL);
  constructor(


    private http: HttpClient,
    private mds: MainDataService
  ) { }

  private readonly reviewSaved = new Subject<{ testId: string; unitAlias: string | null }>();

  watchReviews(testId: string, unitAlias: string | null): Observable<BookletReview[] | UnitReview[]> {
    // The list can open before an earlier save has reached the server.
    // Replace any older read on receipt, scoped to this test and target.
    const url = `${this.backendUrl}test/${testId}${unitAlias ? `/unit/${unitAlias}` : ''}/reviews`;
    return this.reviewSaved.pipe(
      filter(saved => saved.testId === testId && saved.unitAlias === unitAlias),
      startWith(null),
      switchMap(() => this.http.get<BookletReview[] | UnitReview[]>(url))
    );
  }

  deleteReview(testId: string, unitAlias: string | null, reviewID: string): Observable<void> {
    return this.http.delete<void>(
      `${this.backendUrl}test/${testId}${unitAlias ? `/unit/${unitAlias}` : ''}/review/${reviewID}`);
  }

  saveReview(
    testId: string,
    unitAlias: string | null,
    page: number | null,
    pagelabel: string | null,
    priority: number,
    categories: string,
    entry: string,
    reviewer: string | null,
    userAgent: string,
    originalUnitId: string
  ): Observable<void> {
    return this.http.put<void>(
      `${this.backendUrl}test/${testId}${unitAlias ? `/unit/${unitAlias}` : ''}/review`,
      {
        priority, categories, entry, reviewer, page, pagelabel, userAgent, originalUnitId
      }
    ).pipe(tap(() => this.reviewSaved.next({ testId, unitAlias })));
  }

  updateReview(testId: string, unitAlias: string | null, reviewID: string, priority: number,
               categories: string, entry: string, reviewer: string | null, pagelabel: string | null): Observable<void> {
    return this.http.patch<void>(
      `${this.backendUrl}test/${testId}${unitAlias ? `/unit/${unitAlias}` : ''}/review/${reviewID}`,
      {
        priority, categories, entry, reviewer, pagelabel
      }
    ).pipe(tap(() => this.reviewSaved.next({ testId, unitAlias })));
  }

  getTestData(testId: string, initialPage = false): Observable<TestData> {
    return this.http.get<TestData>(`${this.backendUrl}test/${testId}`,{
      nativeStateProtocol:true,nativeConnectionPage:initialPage,observe:'response'
    }).pipe(
      map(({body,headers}:HttpResponse<TestData>) => {
        const data=body && headers.get('X-Native-Resume-Pending')==='1' ? {...body,resumePending:true} : body!;
        const pending=headers.get('X-Native-Goto-Pending');
        if (!body || !pending) return data;
        try {
          const gotoPending=JSON.parse(decodeURIComponent(pending)) as TestData['gotoPending'];
          if (gotoPending && typeof gotoPending.unitAlias==='string' && gotoPending.unitAlias &&
            (gotoPending.minutes===undefined || Number.isSafeInteger(gotoPending.minutes) && gotoPending.minutes>0)) {
            return {...data,gotoPending};
          }
        } catch { /* The saved Test state is usable without a recovery hint. */ }
        return data;
      })
    );
  }

  timer(testId: string, unitAlias: string, action: 'enter'|'cancel'|'interrupt'|'expire'|'reenter',
    options?: {
      previousStartedAt?: string;
      gotoCommandId?: string;
      pausedDisplay?: {startedAt:string;expiresAt:string;displayedSeconds:number};
      expectedExitPhase?: string;
    }): Observable<NativeTimerClock> {
    return this.http.patch<NativeTimerClock>(`${this.backendUrl}test/${testId}/timer`, {unitAlias, action, ...options});
  }

  prepareUnitJournal(saving:boolean):Promise<void>{return this.http.prepareUnitJournal(saving);}
  prepareJournals(saving:boolean):Promise<boolean>{return this.http.prepareJournals(saving);}

  getUnitData(testId: string, unitid: string, unitalias: string): Observable<UnitData> {
    return this.http.get<UnitData>(`${this.backendUrl}test/${testId}/unit/${unitid}/alias/${unitalias}`,{nativeUnitRead:{alias:unitalias,originalUnitId:unitid}});
  }

  patchTestState(patch: TestStateUpdate, periodicTimerCheckpoint = false): Observable<string> {
    const position = patch.state.length === 1 && patch.state[0]?.key === 'CURRENT_UNIT_ID';
    return this.http.testWrite<string>('state', patch.testId, patch.state, periodicTimerCheckpoint,
      position ? 'position' : 'ordered');
  }

  addTestLog(testId: string, logEntries: StateReportEntry<string>[]): Subscription {
    return this.http.testWrite('log',testId,logEntries).subscribe();
  }

  patchUnitState(stateUpdate: UnitStateUpdate, originalUnitId: string): Observable<void> {
    return this.http.unitWrite<void>(
      'state',stateUpdate.testId,stateUpdate.unitAlias,
      { newState: stateUpdate.state, originalUnitId }
    );
  }

  addUnitLog(
    testId: string,
    unitName: string,
    originalUnitId: string,
    logEntries: StateReportEntry<string>[]
  ): Subscription {
    return this.http.unitWrite<void>('log',testId,unitName, {
      logEntries,
      originalUnitId
    }).subscribe();
  }

  updateDataParts(
    testId: string,
    unitAlias: string,
    originalUnitId: string,
    dataParts: KeyValuePairString,
    responseType: string
  ): Observable<void> {
    const timeStamp = Date.now();
    return this.http.unitWrite<void>('response',testId,unitAlias, {
      timeStamp, dataParts, originalUnitId, responseType
    });
  }

  lockTest(testId: string, timeStamp: number, message: string): Observable<boolean> {
    return this.http
      .patch<boolean>(`${this.backendUrl}test/${testId}/lock`, { timeStamp, message });
  }

  getResource(workspaceId: string, path: string): Observable<LoadingFile> {
    const resourceUri = this.mds.appConfig?.fileServiceUri ? this.fileServerUrl : this.backendUrl; // @TODO: extract to 'file-server.service' class
    return this.http
      .get(
        `${resourceUri}file/${this.mds.getAuthData()?.groupToken}/ws_${workspaceId}/${path}`,
        {
          responseType: 'text',
          reportProgress: true,
          observe: 'events'
        }
      )
      .pipe(
        map((event: HttpEvent<any>) => {
          switch (event.type) {
            case HttpEventType.ResponseHeader:
              return { progress: 0 };

            case HttpEventType.DownloadProgress:
              if (!event.total) { // happens if file is huge because browser switches to chunked loading
                return <LoadingFile>{ progress: 'UNKNOWN' };
              }
              return { progress: Math.round(100 * (event.loaded / event.total)) };

            case HttpEventType.Response:
              if (!event.body.length) {
                // this might happen when file is so large, that memory size get exhausted
                throw new Error(`Empty response for  '${path}'. Most likely the browsers memory was exhausted.`);
              }
              return { content: event.body };

            default:
              return null;
          }
        }),
        filter((progressOfContent): progressOfContent is LoadingFile => progressOfContent != null)
      );
  }
}

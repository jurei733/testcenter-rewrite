import {computed, inject, Injectable} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {ActivatedRoute} from '@angular/router';
import type {OriginalAttachment, UploadAttachmentFileRequest} from '@testcenter-rewrite-app/contracts';
import {attachmentMonitorClaim} from './native-session-route.guard';
import {NativeMonitorSessionService} from './native-session.service';

/** The route and live native person own each attachment request in this view. */
@Injectable()
export class NativeAttachmentContext {
  private readonly route = inject(ActivatedRoute);
  private readonly params = toSignal(this.route.paramMap, {initialValue: this.route.snapshot.paramMap});
  private readonly session = inject(NativeMonitorSessionService);
  private readonly view = new AbortController();
  readonly group = computed(() => this.params().get('group') ?? '');
  readonly claim = computed(() => attachmentMonitorClaim(this.session.access(), this.group()));
  readonly access = computed(() => this.claim() ? this.session.access() : null);
  readonly canManage = computed(() => this.access()?.claims.attachmentManager?.some(claim => claim.id === this.group()) ?? false);
  get token(): string { return this.access()?.token ?? ''; }
  get customTexts(): Record<string, string> { return this.session.access()?.customTexts ?? {}; }

  /** The caller must still own the view when it applies an asynchronous result. */
  captureRequestOwner(): () => boolean {
    const actor = this.session.accessSignal;
    const group = this.group();
    return () => !actor.aborted && !this.view.signal.aborted && this.group() === group;
  }

  private async request<T>(path: string, decode: (response: Response) => Promise<T>,
    {method = 'GET', body, manage = false}: {method?: string; body?: FormData; manage?: boolean} = {}) {
    const token = this.token;
    const actor = this.session.accessSignal;
    const group = this.group();
    if (!token || (manage && !this.canManage())) throw new Error('Diese Gruppe ist nicht freigegeben.');
    const scope = AbortSignal.any([actor, this.view.signal]);
    const requireCurrent = () => {
      scope.throwIfAborted();
      if (this.group() !== group || this.token !== token) throw new DOMException('Attachment view retired.', 'AbortError');
    };
    const response = await fetch(path, {method, body, cache: 'no-store', credentials: 'omit', redirect: 'error',
      headers: {AuthToken: token}, signal: AbortSignal.any([scope, AbortSignal.timeout(20_000)])});
    requireCurrent();
    if ([401, 410].includes(response.status)) this.session.clear();
    if (!response.ok) throw new Error(response.status === 404
      ? 'Der Anhang wurde nicht gefunden.' : 'Die Anhangsanfrage ist fehlgeschlagen.');
    const result = await decode(response);
    requireCurrent();
    return result;
  }

  list(): Promise<OriginalAttachment[]> {
    return this.request('/attachments/list?' + new URLSearchParams({group: this.group()}), response => response.json());
  }

  get(id: string): Promise<OriginalAttachment> {
    return this.request(this.path(id, 'data'), response => response.json());
  }

  file(id: string, fileId: string): Promise<{blob: Blob; name: string}> {
    return this.request(this.path(id, 'file') + '/' + encodeURIComponent(fileId), async response => {
      const disposition = response.headers.get('content-disposition') ?? '';
      const encoded = /; filename\*=UTF-8''([^";\s]+)[ \t]*$/i.exec(disposition)?.[1];
      let name = 'Aufgabenanhang';
      if (encoded) {
        try { name = decodeURIComponent(encoded); } catch { /* Keep the file available with its fallback name. */ }
      }
      return {blob: await response.blob(), name};
    });
  }

  async delete(id: string, fileId: string): Promise<void> {
    await this.request(this.path(id, 'file') + '/' + encodeURIComponent(fileId), async () => undefined, {method: 'DELETE', manage: true});
  }

  pages(id: string | undefined, label: string): Promise<Blob> {
    const path = id ? this.path(id, 'page') : '/attachments/pages';
    const query = label ? '?' + new URLSearchParams({labelTemplate: label}) : '';
    return this.request(path + query, response => response.blob(), {manage: true});
  }

  async upload(id: string, file: UploadAttachmentFileRequest): Promise<void> {
    const text = atob(file.dataBase64);
    const bytes = new Uint8Array(text.length);
    for (let index = 0; index < text.length; index++) bytes[index] = text.charCodeAt(index);
    const multipart = new FormData();
    multipart.set('type', 'image');
    multipart.set('attachment', new Blob([bytes], {type: file.mediaType}), file.fileName);
    await this.request(this.path(id, 'file'), async () => undefined, {method: 'POST', body: multipart, manage: true});
  }

  private path(id: string, operation: 'data' | 'file' | 'page'): string {
    return '/attachment/' + encodeURIComponent(id) + '/' + operation;
  }

  ngOnDestroy(): void { this.view.abort(); }
}

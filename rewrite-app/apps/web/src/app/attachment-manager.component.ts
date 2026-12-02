import { ChangeDetectorRef, Directive, Input, inject } from "@angular/core";
import type { OnChanges, OnDestroy } from "@angular/core";

import type { WorkspaceAttachment } from "@testcenter-rewrite-app/domain";

import { AttachmentManagerService } from "./attachment-manager.service";
import { downloadBlobFile } from "./download-text-file";
import { InterfaceModeService } from "./interface-mode.service";
import { ApplicationSettingsService } from "./application-settings.service";
import { RewriteAppOperatorAccessService } from "./rewrite-app-operator-access.service";
import { attachmentTextValue, resolveAttachmentText, type AttachmentCustomTextKey } from "./attachment-custom-texts";

type AttachmentManagerScope = {
  sessionToken: string;
  tenantKey: string;
  workspaceKey: string;
};

@Directive()
export abstract class AttachmentManagerComponent implements OnChanges, OnDestroy {
  private readonly manager = inject(AttachmentManagerService);
  private readonly interfaceMode = inject(InterfaceModeService);
  private readonly applicationSettings = inject(ApplicationSettingsService);
  private readonly operatorAccess = inject(RewriteAppOperatorAccessService);
  private readonly changeDetectorRef = inject(ChangeDetectorRef);
  private requestVersion = 0;
  private selectionVersion = 0;
  private destroyed = false;

  @Input({ required: true }) sessionToken = "";
  @Input({ required: true }) tenantKey = "";
  @Input({ required: true }) workspaceKey = "";
  @Input() readOnly = false;

  attachments: WorkspaceAttachment[] = [];
  selectedAttachmentId = "";
  status = "Load the workspace attachment inventory to begin.";
  busy = false;
  previewUrl: string | null = null;
  private labelTemplateOverride: string | null = null;

  get originalInterface(): boolean { return this.interfaceMode.mode() === "original"; }

  customText(key: AttachmentCustomTextKey, rewriteFallback: string): string {
    return resolveAttachmentText(this.applicationSettings.settings().customTexts,
      this.operatorAccess.customTexts, key, this.originalInterface ? undefined : rewriteFallback);
  }

  get labelTemplate(): string {
    const configured = attachmentTextValue(this.applicationSettings.settings().customTexts,
      this.operatorAccess.customTexts, "am_page_template_label");
    return this.labelTemplateOverride ?? (this.originalInterface ? configured
      : configured || "%TESTTAKER% | %BOOKLET% | %UNIT% | %VAR%");
  }

  get hasScope(): boolean {
    return Boolean(
      this.sessionToken.trim() &&
      this.tenantKey.trim() &&
      this.workspaceKey.trim()
    );
  }

  get selectedAttachment(): WorkspaceAttachment | null {
    return (
      this.attachments.find(
        attachment => attachment.attachmentId === this.selectedAttachmentId
      ) ?? null
    );
  }

  get missingCount(): number {
    return this.attachments.filter(item => item.dataType === "missing").length;
  }

  get imageCount(): number {
    return this.attachments.filter(item => item.dataType === "image").length;
  }

  get captureCount(): number {
    return this.attachments.filter(item => this.isCaptureImage(item)).length;
  }

  ngOnChanges(): void {
    this.requestVersion += 1;
    this.busy = false;
    this.status = "Load the workspace attachment inventory to begin.";
    this.labelTemplateOverride = null;
    this.attachments = [];
    this.selectedAttachmentId = "";
    this.clearPreview();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.requestVersion += 1;
    this.busy = false;
    this.clearPreview();
  }

  async load(): Promise<void> {
    if (!this.hasScope || this.busy) {
      return;
    }
    await this.run(async (scope, isCurrent) => {
      const attachments = await this.manager.list(scope);
      if (!isCurrent()) return;
      this.attachments = attachments;
      if (
        this.selectedAttachmentId &&
        !this.attachments.some(
          attachment => attachment.attachmentId === this.selectedAttachmentId
        )
      ) {
        this.selectedAttachmentId = "";
        this.clearPreview();
      }
      this.status = `${this.attachments.length} requested attachment(s) loaded.`;
    });
  }

  select(attachment: WorkspaceAttachment): void {
    if (attachment.attachmentId !== this.selectedAttachmentId) {
      this.selectionVersion += 1;
      this.clearPreview();
    }
    this.selectedAttachmentId = attachment.attachmentId;
  }

  isCaptureImage(attachment: WorkspaceAttachment): boolean {
    return attachment.attachmentType === "capture-image";
  }

  async uploadSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    const attachment = this.selectedAttachment;
    input.value = "";
    if (
      !file ||
      !attachment ||
      !this.isCaptureImage(attachment) ||
      this.busy ||
      this.readOnly
    ) {
      return;
    }
    if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 10 * 1024 * 1024) {
      this.status = "Choose a PNG or JPEG no larger than 10 MiB.";
      return;
    }
    await this.run(async (scope, isCurrent) => {
      const buffer = await file.arrayBuffer();
      if (!isCurrent()) return;
      const dataBase64 = this.arrayBufferToBase64(buffer);
      const updated = await this.manager.upload(
        scope,
        attachment.attachmentId,
        {
          fileName: file.name,
          mediaType: file.type,
          dataBase64
        }
      );
      if (!isCurrent()) return;
      this.replaceAttachment(updated);
      this.status = `Uploaded ${file.name}.`;
    });
  }

  setLabelTemplate(event: Event): void {
    this.labelTemplateOverride = (event.target as HTMLInputElement).value;
  }

  async downloadPages(): Promise<void> {
    if (!this.hasScope || this.captureCount === 0) return;
    await this.run(async (scope, isCurrent) => {
      const download = await this.manager.downloadPages(scope, {
        labelTemplate: this.labelTemplate,
        layout: this.interfaceMode.mode()
      });
      if (!isCurrent()) return;
      downloadBlobFile({
        filename:
          download.filename || `${this.workspaceKey}-attachment-pages.pdf`,
        blob: download.blob
      });
      this.status = `${this.captureCount} capture QR page(s) downloaded.`;
    });
  }

  async downloadSelectedPage(
    attachment: WorkspaceAttachment
  ): Promise<void> {
    await this.run(async (scope, isCurrent) => {
      const download = await this.manager.downloadPage(
        scope,
        attachment.attachmentId,
        this.labelTemplate,
        this.interfaceMode.mode()
      );
      if (!isCurrent()) return;
      downloadBlobFile({
        filename:
          download.filename ||
          `${attachment.loginKey}-${attachment.variableId}-attachment-page.pdf`,
        blob: download.blob
      });
      this.status = "Attachment QR page downloaded.";
    });
  }

  async preview(
    attachment: WorkspaceAttachment,
    attachmentFileId: string
  ): Promise<void> {
    await this.run(async (scope, isCurrent) => {
      const download = await this.manager.download(
        scope,
        attachment.attachmentId,
        attachmentFileId
      );
      if (!isCurrent() || this.selectedAttachmentId !== attachment.attachmentId) return;
      this.clearPreview();
      this.previewUrl = URL.createObjectURL(download.blob);
      this.status = `Previewing ${download.filename ?? attachmentFileId}.`;
    });
  }

  async downloadFile(
    attachment: WorkspaceAttachment,
    attachmentFileId: string
  ): Promise<void> {
    const selection = this.selectionVersion;
    const isSelected = () => selection === this.selectionVersion &&
      this.selectedAttachmentId === attachment.attachmentId;
    if (!isSelected()) return;
    await this.run(async (scope, isCurrent) => {
      const download = await this.manager.download(
        scope,
        attachment.attachmentId,
        attachmentFileId
      );
      if (!isCurrent()) return;
      const filename = download.filename || attachmentFileId;
      downloadBlobFile({ filename, blob: download.blob });
      this.status = `Downloaded ${filename}.`;
    }, isSelected);
  }

  async deleteFile(
    attachment: WorkspaceAttachment,
    attachmentFileId: string
  ): Promise<void> {
    if (this.readOnly) {
      return;
    }
    await this.run(async (scope, isCurrent) => {
      const updated = await this.manager.delete(
        scope,
        attachment.attachmentId,
        attachmentFileId
      );
      if (!isCurrent()) return;
      this.replaceAttachment(updated);
      if (this.selectedAttachmentId === attachment.attachmentId) this.clearPreview();
      this.status = "Attachment image deleted.";
    });
  }

  async copyCode(attachmentId: string): Promise<void> {
    const version = this.requestVersion;
    const scope = this.scope();
    try {
      await navigator.clipboard.writeText(attachmentId);
      if (version !== this.requestVersion || !this.isCurrentScope(scope)) return;
      this.status = "Attachment code copied.";
    } catch {
      if (version !== this.requestVersion || !this.isCurrentScope(scope)) return;
      this.status = "The browser could not copy the attachment code.";
    }
  }

  trackAttachment(_index: number, attachment: WorkspaceAttachment): string {
    return attachment.attachmentId;
  }

  private scope(): AttachmentManagerScope {
    return {
      sessionToken: this.sessionToken.trim(),
      tenantKey: this.tenantKey.trim(),
      workspaceKey: this.workspaceKey.trim()
    };
  }

  private isCurrentScope(scope: AttachmentManagerScope): boolean {
    const current = this.scope();
    return !this.destroyed && scope.sessionToken === current.sessionToken &&
      scope.tenantKey === current.tenantKey && scope.workspaceKey === current.workspaceKey;
  }

  private async run(
    action: (scope: AttachmentManagerScope, isCurrent: () => boolean) => Promise<void>,
    isSelectionCurrent = () => true
  ): Promise<void> {
    if (this.destroyed || this.busy || !this.hasScope) return;
    const version = ++this.requestVersion;
    const scope = this.scope();
    const ownsOperation = (): boolean => !this.destroyed && version === this.requestVersion;
    const isCurrent = (): boolean => ownsOperation() && this.isCurrentScope(scope) && isSelectionCurrent();
    this.busy = true;
    try {
      await action(scope, isCurrent);
    } catch (error) {
      if (isCurrent()) this.status = this.manager.describeError(error);
    } finally {
      if (ownsOperation()) {
        this.busy = false;
        this.changeDetectorRef.detectChanges();
      }
    }
  }

  private replaceAttachment(updated: WorkspaceAttachment): void {
    this.attachments = this.attachments.map(attachment =>
      attachment.attachmentId === updated.attachmentId ? updated : attachment
    );
  }

  private arrayBufferToBase64(buffer: ArrayBuffer): string {
    const bytes = new Uint8Array(buffer);
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 32_768) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 32_768));
    }
    return btoa(binary);
  }

  private clearPreview(): void {
    if (this.previewUrl) {
      URL.revokeObjectURL(this.previewUrl);
      this.previewUrl = null;
    }
  }
}

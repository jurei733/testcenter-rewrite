import {
  ChangeDetectorRef,
  Directive,
  DestroyRef,
  ElementRef,
  ViewChild,
  inject
} from "@angular/core";
import type { AfterViewInit, OnDestroy } from "@angular/core";
import { ActivatedRoute } from "@angular/router";
import QrScanner from "qr-scanner";

import type { WorkspaceAttachment } from "@testcenter-rewrite-app/domain";

import { AttachmentManagerService } from "./attachment-manager.service";
import { NativeAttachmentContext } from "./native-monitor/native-attachment-context";
import { AttachmentCameraScanner } from "./attachment-camera-scanner";
import { AttachmentQrDecoder } from "./attachment-qr-decoder";
import { attachmentCameraMirrored, attachmentPageGeometry } from "./attachment-page-geometry";
import { RewriteAppOperatorAccessService } from "./rewrite-app-operator-access.service";
import { RewriteAppUiStateService } from "./rewrite-app-ui-state.service";
import { InterfaceModeService } from "./interface-mode.service";
import { ApplicationSettingsService } from "./application-settings.service";
import { resolveAttachmentText, type AttachmentCustomTextKey } from "./attachment-custom-texts";

type AttachmentScope = {
  sessionToken: string;
  tenantKey: string;
  workspaceKey: string;
};

@Directive()
export abstract class AttachmentCaptureComponent
  implements AfterViewInit, OnDestroy
{
  @ViewChild("cameraVideo")
  private readonly cameraVideo!: ElementRef<HTMLVideoElement>;

  @ViewChild("captureCanvas")
  private readonly captureCanvas!: ElementRef<HTMLCanvasElement>;

  private readonly manager = inject(AttachmentManagerService);
  readonly nativeAttachment = inject(NativeAttachmentContext, {optional: true});
  private readonly interfaceMode = inject(InterfaceModeService);
  private readonly applicationSettings = inject(ApplicationSettingsService);
  private readonly uiState = inject(RewriteAppUiStateService);
  private readonly operatorAccess = inject(RewriteAppOperatorAccessService);
  private readonly route = inject(ActivatedRoute);
  private readonly changeDetectorRef = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  private scanner: AttachmentCameraScanner | null = null;
  private imageDecoder: AttachmentQrDecoder | null = null;
  private scanInProgress = false;
  private cameraSelectionVersion = 0;
  private cameraDetailsVersion = 0;
  private cameraRetryRequiresStart = false;
  private flashOperation: object | null = null;
  // Native encoding, QR decoding and HTTP can finish after a reset or switch.
  // Each result belongs to the scope, target and photo that started it.
  private captureVersion = 0;
  private targetVersion = 0;
  private operationVersion = 0;
  private uploadNoticeTimeout: ReturnType<typeof setTimeout> | null = null;

  customText(key: AttachmentCustomTextKey, rewriteFallback: string): string {
    return resolveAttachmentText(this.applicationSettings.settings().customTexts,
      this.nativeAttachment?.customTexts ?? this.operatorAccess.customTexts,
      key, this.interfaceMode.mode() === "original" ? undefined : rewriteFallback);
  }

  attachmentCode = "";
  attachment: (Pick<WorkspaceAttachment, 'attachmentId' | 'attachmentType' | 'dataType' | 'personLabel' | 'testLabel' | 'unitLabel' | 'variableId'> &
    Partial<Pick<WorkspaceAttachment, 'groupKey' | 'loginKey'>>) | null = null;
  captureBlob: Blob | null = null;
  captureFileName = "";
  capturePreviewUrl: string | null = null;
  cameras: QrScanner.Camera[] = [];
  selectedCameraId = "";
  cameraActive = false;
  cameraStarting = false;
  cameraSwitching = false;
  cameraMessage = "";
  protected readonly cameraErrorFallback: string = "Camera or QR scan failed.";
  hasFlash = false;
  flashOn = false;
  busy = false;
  status = "Scan a QR code or enter an attachment code to begin.";
  statusIsError = false;
  uploadNotice: string | null = null;

  get flashChanging(): boolean { return this.flashOperation !== null; }

  get cameraGeometry(): ReturnType<typeof attachmentPageGeometry> {
    const video = this.cameraVideo?.nativeElement;
    return video ? attachmentPageGeometry(video.videoWidth, video.videoHeight,
      attachmentCameraMirrored(video.srcObject as MediaStream | null)) : null;
  }

  onCameraMetadataLoaded(): void {
    this.refreshView();
  }

  get selectedCameraIsListed(): boolean {
    return this.cameras.some(camera => camera.id === this.selectedCameraId);
  }

  get selectedCameraLabel(): string {
    return this.cameras.find(camera => camera.id === this.selectedCameraId)?.label || "Default camera";
  }

  get tenantKey(): string {
    return this.uiState.workspace.tenantKey.trim();
  }

  get workspaceKey(): string {
    return this.uiState.workspace.workspaceKey.trim();
  }

  get hasSessionScope(): boolean {
    if (this.nativeAttachment) return !!this.nativeAttachment.token;
    return Boolean(
      this.uiState.ops.adminSessionToken.trim() &&
      this.tenantKey &&
      this.workspaceKey
    );
  }

  get canWrite(): boolean {
    if (this.nativeAttachment) return !!this.nativeAttachment.token;
    return (
      this.hasSessionScope &&
      !this.operatorAccess.isReadOnlyAdmin &&
      !this.operatorAccess.isSystemCheckOnly
    );
  }

  get canCaptureTarget(): boolean {
    return this.attachment?.attachmentType === "capture-image" &&
      this.attachment.attachmentId === this.attachmentCode.trim();
  }

  ngAfterViewInit(): void {
    const initialCode = this.route.snapshot.queryParamMap.get("code")?.trim();
    if (initialCode && this.hasSessionScope) {
      this.attachmentCode = initialCode;
      void this.resolveCode();
    }
  }

  ngOnDestroy(): void {
    if (this.uploadNoticeTimeout != null) clearTimeout(this.uploadNoticeTimeout);
    this.destroyScanner();
    this.imageDecoder?.dispose();
    this.imageDecoder = null;
    this.clearCapture();
  }

  async startCamera(): Promise<void> {
    if (this.busy || this.cameraActive || this.cameraStarting || this.cameraSwitching || !this.hasSessionScope) return;
    this.destroyScanner();
    this.cameraRetryRequiresStart = false;
    this.statusIsError = false;
    const startFailed = (error: unknown) => {
      if (this.destroyRef.destroyed || this.scanner !== scanner) return;
      this.cameraRetryRequiresStart = true;
      this.destroyScanner();
      this.onCameraStartFailure(error);
      this.refreshView();
    };
    const scanner = this.scanner = new AttachmentCameraScanner(
      this.cameraVideo.nativeElement,
      result => this.handleScannedCode(result.data),
      error => {
        if (this.destroyRef.destroyed || this.scanner !== scanner) return;
        this.status = this.describeCameraError(error);
        this.statusIsError = true;
        this.refreshView();
      },
      this.selectedCameraId || "environment",
      undefined,
      (active, starting) => {
        if (this.destroyRef.destroyed || this.scanner !== scanner) return;
        this.cameraActive = active;
        this.cameraStarting = starting;
        if (!starting) this.cameraSwitching = false;
        this.flashOperation = null;
        this.hasFlash = false;
        this.flashOn = false;
        if (active) {
          this.cameraMessage = "";
          this.status = "Camera active. Align the printed QR code inside the frame.";
          this.statusIsError = false;
          void this.updateCameraDetails(scanner);
        } else if (starting) {
          this.cameraMessage = document.hidden ? "Camera paused while this tab is hidden." : "Requesting camera access…";
          this.status = this.cameraMessage;
          this.statusIsError = false;
        } else {
          this.cameraMessage = "";
        }
        this.refreshView();
      },
      startFailed
    );
    const version = this.cameraSelectionVersion;
    try {
      await scanner.start();
    } catch (error) {
      if (version === this.cameraSelectionVersion) startFailed(error);
    }
  }

  protected onCameraStartFailure(error: unknown): void {
    this.cameraMessage = this.describeCameraError(error);
    this.status = "Camera unavailable. Use a saved QR image or the manual code fallback.";
    this.statusIsError = true;
  }

  stopCamera(): void {
    this.cameraSelectionVersion++;
    this.scanner?.stop();
    this.cameraStarting = false;
    this.cameraSwitching = false;
    this.cameraMessage = "";
    this.flashOperation = null;
    this.cameraActive = false;
    this.flashOn = false;
    this.hasFlash = false;
    this.status = "Camera stopped. The QR-image and manual-code fallbacks remain available.";
    this.statusIsError = false;
  }

  async selectCamera(): Promise<void> {
    // Choosing a device while stopped only sets the preference for Start.
    if (!this.scanner || !this.selectedCameraId || !this.cameraActive || this.cameraStarting || this.cameraSwitching) return;
    const scanner = this.scanner;
    this.cameraSwitching = true;
    const version = ++this.cameraSelectionVersion;
    const current = () => !this.destroyRef.destroyed && this.scanner === scanner &&
      version === this.cameraSelectionVersion;
    try {
      await scanner.setCamera(this.selectedCameraId);
      const hasFlash = await scanner.hasFlash().catch(() => false);
      if (!current()) return;
      this.hasFlash = hasFlash;
      this.flashOn = scanner.isFlashOn();
    } catch (error) {
      if (!current()) return;
      this.cameraRetryRequiresStart = true;
      this.cameraActive = false;
      this.hasFlash = false;
      this.flashOn = false;
      this.status = this.describeCameraError(error);
      this.statusIsError = true;
    } finally {
      if (current()) {
        this.cameraSwitching = false;
        this.refreshView();
      }
    }
  }

  async toggleFlash(): Promise<void> {
    const scanner = this.scanner;
    if (!scanner || !this.cameraActive || !this.hasFlash || this.flashChanging) return;
    const stream = this.cameraVideo?.nativeElement.srcObject;
    const operation = this.flashOperation = {};
    const current = () => this.flashOperation === operation && !this.destroyRef.destroyed &&
      this.scanner === scanner && this.cameraActive && this.cameraVideo?.nativeElement.srcObject === stream;
    try {
      await scanner.toggleFlash();
      if (current()) this.flashOn = scanner.isFlashOn();
    } catch (error) {
      if (current()) {
        this.status = this.describeCameraError(error);
        this.statusIsError = true;
      }
    } finally {
      if (this.flashOperation === operation) {
        this.flashOperation = null;
        this.refreshView();
      }
    }
  }

  private discardTarget(): void {
    this.targetVersion++;
    this.attachment = null;
    this.attachmentCode = "";
    this.clearCapture();
  }

  editAttachmentCode(value: string): void {
    if (value.trim() !== this.attachmentCode.trim()) {
      // The form must stop offering the last person's file controls as
      // soon as the operator starts changing the code, before submission.
      this.discardTarget();
      this.status = "";
      this.statusIsError = false;
    }
    this.attachmentCode = value;
  }

  async scanQrImage(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file || this.busy) return;
    const scope = this.scope();
    const operation = ++this.operationVersion;
    const current = () => this.isCurrentScope(scope) && operation === this.operationVersion;
    this.discardTarget();
    this.busy = true;
    this.statusIsError = false;
    const decoder = this.imageDecoder = new AttachmentQrDecoder();
    try {
      const result = await decoder.decode(file);
      if (!current()) return;
      this.attachmentCode = result.data.trim();
      await this.resolveCodeInternal();
    } catch (error) {
      if (!current()) return;
      this.status =
        error === QrScanner.NO_QR_CODE_FOUND
          ? "No QR code was found in that image."
          : this.describeCameraError(error);
      this.statusIsError = true;
    } finally {
      decoder.dispose();
      if (this.imageDecoder === decoder) this.imageDecoder = null;
      if (operation === this.operationVersion) this.busy = false;
      this.refreshView();
    }
  }

  async resolveCode(preserveCapture = false): Promise<void> {
    if (this.busy) return;
    const operation = ++this.operationVersion;
    this.busy = true;
    this.statusIsError = false;
    try {
      await this.resolveCodeInternal(preserveCapture);
    } finally {
      if (operation === this.operationVersion) this.busy = false;
      this.refreshView();
    }
  }

  async capturePage(): Promise<void> {
    const captured = await this.captureCurrentFrame();
    if (!captured || this.captureBlob !== captured) return;
    this.stopCamera();
    this.status = "Page captured. Review the image and target before uploading.";
  }

  async captureCurrentFrame(): Promise<Blob | null> {
    const video = this.cameraVideo.nativeElement;
    if (!this.cameraActive || !video.videoWidth || !video.videoHeight) {
      this.status = "The camera does not have a frame ready yet.";
      this.statusIsError = true;
      return null;
    }
    const scope = this.scope();
    const capture = ++this.captureVersion;
    const target = this.targetVersion;
    const attachment = this.attachment;
    const code = this.attachmentCode;
    const canvas = this.captureCanvas.nativeElement;
    const stream = video.srcObject;
    const geometry = this.cameraGeometry;
    if (!geometry) return null;
    const { x: sourceX, y: sourceY, width: sourceWidth, height: sourceHeight } = geometry.page;
    const outputScale = Math.min(1, 1_600 / sourceHeight);
    canvas.width = Math.max(1, Math.round(sourceWidth * outputScale));
    canvas.height = Math.max(1, Math.round(sourceHeight * outputScale));
    const context = canvas.getContext("2d");
    if (!context) {
      this.status = "The browser could not prepare the captured image.";
      this.statusIsError = true;
      return null;
    }
    context.drawImage(
      video,
      sourceX,
      sourceY,
      sourceWidth,
      sourceHeight,
      0,
      0,
      canvas.width,
      canvas.height
    );
    const blob = await new Promise<Blob | null>(resolve =>
      canvas.toBlob(resolve, "image/png")
    );
    if (!this.isCurrentScope(scope) || capture !== this.captureVersion ||
        target !== this.targetVersion || this.attachment !== attachment || this.attachmentCode !== code ||
        !this.cameraActive || video.srcObject !== stream) return null;
    if (!blob) {
      this.status = "The browser could not encode the captured image.";
      this.statusIsError = true;
      this.refreshView();
      return null;
    }
    this.setCapture(blob, `attachment-capture-${Date.now()}.png`);
    this.status = "Camera frame captured. Confirm the target and upload when ready.";
    this.statusIsError = false;
    this.refreshView();
    return blob;
  }

  selectCaptureFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file || this.busy || !this.canCaptureTarget) return;
    if (
      (file.type !== "image/png" && file.type !== "image/jpeg") ||
      file.size > 10 * 1024 * 1024
    ) {
      this.status = "Choose a PNG or JPEG no larger than 10 MiB.";
      this.statusIsError = true;
      return;
    }
    this.setCapture(file, file.name || `attachment-capture-${Date.now()}.png`);
    this.stopCamera();
    this.status = "Image ready. Confirm the target details before uploading.";
    this.statusIsError = false;
  }

  async uploadCapture(): Promise<void> {
    const attachment = this.attachment;
    const captureBlob = this.captureBlob;
    if (!attachment || !captureBlob || !this.canCaptureTarget || !this.canWrite || this.busy) return;
    const scope = this.scope();
    const fileName = this.captureFileName;
    const capture = this.captureVersion;
    const target = this.targetVersion;
    const operation = ++this.operationVersion;
    const current = () => this.isCurrentScope(scope) && operation === this.operationVersion &&
      target === this.targetVersion && capture === this.captureVersion &&
      this.attachment === attachment && this.canCaptureTarget && this.captureBlob === captureBlob;
    this.busy = true;
    this.statusIsError = false;
    try {
      const dataBase64 = this.arrayBufferToBase64(await captureBlob.arrayBuffer());
      if (!current() || !this.canWrite) return;
      const file = {fileName, mediaType: captureBlob.type, dataBase64};
      let personLabel = attachment.personLabel;
      if (this.nativeAttachment) await this.nativeAttachment.upload(attachment.attachmentId, file);
      else personLabel = (await this.manager.upload(scope, attachment.attachmentId, file)).personLabel;
      if (!current()) return;
      this.resetTarget();
      this.showUploadNotice(`Attachment uploaded for ${personLabel}. Ready for the next page.`);
    } catch (error) {
      if (!current()) return;
      this.status = this.manager.describeError(error);
      this.statusIsError = true;
    } finally {
      if (operation === this.operationVersion) this.busy = false;
      this.refreshView();
    }
  }

  clearCapture(): void {
    this.captureVersion++;
    if (this.capturePreviewUrl) {
      URL.revokeObjectURL(this.capturePreviewUrl);
    }
    this.capturePreviewUrl = null;
    this.captureBlob = null;
    this.captureFileName = "";
  }

  protected showUploadNotice(message: string): void {
    if (this.uploadNoticeTimeout != null) clearTimeout(this.uploadNoticeTimeout);
    this.uploadNotice = message;
    this.uploadNoticeTimeout = setTimeout(() => {
      this.uploadNoticeTimeout = null;
      this.uploadNotice = null;
      this.refreshView();
    }, 3_000);
  }

  resetTarget(resumeCamera = true): void {
    this.operationVersion++;
    this.busy = false;
    this.discardTarget();
    this.status = "Scan a QR code or enter an attachment code to begin.";
    this.statusIsError = false;
    if (resumeCamera && !this.cameraActive && !this.cameraRetryRequiresStart) void this.startCamera();
  }

  private async handleScannedCode(code: string): Promise<void> {
    if (this.scanInProgress || this.busy || !code.trim()) return;
    this.scanInProgress = true;
    try {
      const scope = this.scope();
      const target = this.targetVersion;
      const captured = await this.captureCurrentFrame();
      if (!captured || this.captureBlob !== captured || !this.isCurrentScope(scope) ||
          target !== this.targetVersion || !this.cameraActive) return;
      this.stopCamera();
      this.attachmentCode = code.trim();
      await this.resolveCode(true);
    } finally {
      this.scanInProgress = false;
      this.refreshView();
    }
  }

  private refreshView(): void {
    // Camera/QR/HTTP callbacks finish outside Angular's template event. Notify
    // the zoneless view instead of depending on unrelated shell polling.
    if (!this.destroyRef.destroyed) {
      this.changeDetectorRef.markForCheck();
    }
  }

  private async updateCameraDetails(scanner: AttachmentCameraScanner): Promise<void> {
    const version = ++this.cameraDetailsVersion;
    const selectionVersion = this.cameraSelectionVersion;
    const cameraId = scanner.getActiveCameraId();
    // Requesting missing labels can open a separate media stream.
    const cameras = await QrScanner.listCameras(false).catch(() => []);
    const hasFlash = await scanner.hasFlash().catch(() => false);
    if (this.destroyRef.destroyed || this.scanner !== scanner || !scanner.isActive() ||
        version !== this.cameraDetailsVersion || selectionVersion !== this.cameraSelectionVersion ||
        cameraId !== scanner.getActiveCameraId()) return;
    this.cameras = cameras;
    // Enumeration order does not identify getUserMedia's environment camera.
    // Preserve an explicit preference when settings omit the actual device ID.
    if (cameraId) this.selectedCameraId = cameraId;
    this.hasFlash = hasFlash;
    this.refreshView();
  }

  private async resolveCodeInternal(preserveCapture = false): Promise<void> {
    const attachmentId = this.attachmentCode.trim();
    if (!attachmentId) {
      this.status = "Enter or scan an attachment code first.";
      this.statusIsError = true;
      return;
    }
    const scope = this.scope();
    const target = ++this.targetVersion;
    const current = () => this.isCurrentScope(scope) && target === this.targetVersion &&
      this.attachmentCode.trim() === attachmentId;
    this.attachment = null;
    // Only live QR capture brings a new frame associated with the scanned code.
    // Manual/image lookups cannot reassign the previous target's photograph.
    if (!preserveCapture) this.clearCapture();
    try {
      const attachment = await (this.nativeAttachment ? this.nativeAttachment.get(attachmentId) : this.manager.get(scope, attachmentId));
      if (!current()) return;
      this.attachment = attachment;
      this.attachmentCode = this.attachment.attachmentId;
      if (!this.canCaptureTarget) {
        this.clearCapture();
        this.status = `Attachment type '${this.attachment.attachmentType || "unspecified"}' is retained for compatibility but has no camera-capture workflow.`;
        this.statusIsError = true;
      } else {
        this.status = `Attachment resolved for ${this.attachment.personLabel}.`;
        this.statusIsError = false;
      }
    } catch (error) {
      if (!current()) return;
      this.attachment = null;
      this.status = this.manager.describeError(error);
      this.statusIsError = true;
    }
  }

  private setCapture(blob: Blob, fileName: string): void {
    this.clearCapture();
    this.captureBlob = blob;
    this.captureFileName = fileName;
    this.capturePreviewUrl = URL.createObjectURL(blob);
  }

  private scope(): AttachmentScope {
    if (this.nativeAttachment) return {sessionToken: this.nativeAttachment.token, tenantKey: '', workspaceKey: this.nativeAttachment.group()};
    return {
      sessionToken: this.uiState.ops.adminSessionToken.trim(),
      tenantKey: this.tenantKey,
      workspaceKey: this.workspaceKey
    };
  }

  private isCurrentScope(scope: AttachmentScope): boolean {
    const current = this.scope();
    return !this.destroyRef.destroyed && current.sessionToken === scope.sessionToken &&
      current.tenantKey === scope.tenantKey && current.workspaceKey === scope.workspaceKey;
  }

  private destroyScanner(): void {
    this.cameraSelectionVersion++;
    this.scanner?.destroy();
    this.scanner = null;
    this.cameraStarting = false;
    this.cameraSwitching = false;
    this.flashOperation = null;
    this.cameraActive = false;
    this.hasFlash = false;
    this.flashOn = false;
  }

  private describeCameraError(error: unknown): string {
    const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
    return message.trim() || this.cameraErrorFallback;
  }

  private arrayBufferToBase64(buffer: ArrayBuffer): string {
    const bytes = new Uint8Array(buffer);
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 32_768) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 32_768));
    }
    return btoa(binary);
  }
}

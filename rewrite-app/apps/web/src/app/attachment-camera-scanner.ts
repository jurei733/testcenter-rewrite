import QrScanner from "qr-scanner";
import { AttachmentQrDecoder } from "./attachment-qr-decoder";
import { attachmentCameraMirrored, attachmentPageGeometry } from "./attachment-page-geometry";

type CameraDependencies = {
  getUserMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
  createDecoder: () => AttachmentQrDecoder;
  schedule: (callback: () => void, milliseconds: number) => number;
  cancel: (handle: number) => void;
  visibility?: {
    hidden: () => boolean;
    subscribe: (listener: () => void) => () => void;
  };
};

const defaultDependencies: CameraDependencies = {
  getUserMedia: constraints => {
    if (!navigator.mediaDevices) return Promise.reject(new Error("Camera not found."));
    return navigator.mediaDevices.getUserMedia(constraints);
  },
  createDecoder: () => new AttachmentQrDecoder(),
  schedule: (callback, milliseconds) => window.setTimeout(callback, milliseconds),
  cancel: handle => window.clearTimeout(handle),
  visibility: {
    hidden: () => document.hidden,
    subscribe: listener => {
      document.addEventListener("visibilitychange", listener);
      return () => document.removeEventListener("visibilitychange", listener);
    }
  }
};

// Camera ownership is explicit. QR decoding uses the same worker as saved
// images, without replacing SDK globals or writing its private engine fields.
export class AttachmentCameraScanner {
  private stream: MediaStream | null = null;
  private decoder: AttachmentQrDecoder | null = null;
  private timer: number | null = null;
  private generation = 0;
  private destroyed = false;
  private active = false;
  private flash = false;
  private preferredCamera: string;
  private requested = false;
  private visibilityVersion = 0;
  private readonly unsubscribeVisibility: (() => void) | undefined;

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly onDecode: (result: QrScanner.ScanResult) => void | Promise<void>,
    private readonly onError: (error: unknown) => void,
    preferredCamera = "environment",
    private readonly dependencies = defaultDependencies,
    private readonly onActivityChange: (active: boolean, starting: boolean) => void = () => undefined,
    private readonly onResumeError = onError
  ) {
    this.preferredCamera = preferredCamera;
    this.unsubscribeVisibility = dependencies.visibility?.subscribe(() => {
      if (this.destroyed) return;
      if (dependencies.visibility?.hidden()) {
        this.visibilityVersion++;
        this.release();
        if (this.requested) this.onActivityChange(false, true);
      } else if (this.requested && !this.active) {
        void this.open(this.onResumeError);
      }
    });
  }

  start(): Promise<void> {
    return this.open();
  }

  private async open(onResumeError?: (error: unknown) => void): Promise<void> {
    if (this.destroyed) throw new DOMException("Camera scanner was destroyed.", "AbortError");
    this.release();
    this.requested = true;
    const generation = this.generation;
    const visibilityVersion = this.visibilityVersion;
    this.onActivityChange(false, true);
    if (this.dependencies.visibility?.hidden()) return;
    const preference = /^(environment|user)$/.test(this.preferredCamera)
      ? { facingMode: { ideal: this.preferredCamera } }
      : { deviceId: { exact: this.preferredCamera } };
    try {
      const stream = await this.dependencies.getUserMedia({
        audio: false,
        video: { ...preference, width: { ideal: 1280 }, height: { ideal: 720 } }
      });
      if (generation !== this.generation) {
        stream.getTracks().forEach(track => track.stop());
        throw new DOMException("Camera start was cancelled.", "AbortError");
      }
      this.stream = stream;
      this.video.srcObject = stream;
      this.video.muted = true;
      this.video.playsInline = true;
      const mirrored = attachmentCameraMirrored(stream);
      this.video.style.transform = mirrored ? "scaleX(-1)" : "";
      await this.video.play();
      if (generation !== this.generation) {
        throw new DOMException("Camera start was cancelled.", "AbortError");
      }
      this.decoder = this.dependencies.createDecoder();
      this.active = true;
      this.onActivityChange(true, false);
      this.schedule(generation, 0);
    } catch (error) {
      if (generation !== this.generation) {
        // A visibility pause transfers ownership to the next attempt even if it later fails or stops.
        if (onResumeError || (!this.destroyed && visibilityVersion !== this.visibilityVersion)) return;
        throw new DOMException("Camera start was cancelled.", "AbortError");
      }
      this.stop();
      if (!onResumeError) throw error;
      onResumeError(error);
    }
  }

  stop(): void {
    const wasRequested = this.requested;
    this.requested = false;
    this.release();
    if (wasRequested) this.onActivityChange(false, false);
  }

  private release(): void {
    this.generation++;
    this.active = false;
    this.flash = false;
    if (this.timer !== null) this.dependencies.cancel(this.timer);
    this.timer = null;
    this.decoder?.dispose();
    this.decoder = null;
    const stream = this.stream;
    this.stream = null;
    stream?.getTracks().forEach(track => track.stop());
    if (stream && this.video.srcObject === stream) {
      this.video.pause();
      this.video.srcObject = null;
    }
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.unsubscribeVisibility?.();
    this.stop();
  }

  isActive(): boolean { return this.active; }

  getActiveCameraId(): string | null {
    if (!this.active) return null;
    return this.stream?.getVideoTracks()[0]?.getSettings().deviceId || null;
  }

  async setCamera(cameraId: string): Promise<void> {
    this.preferredCamera = cameraId;
    await this.start();
  }

  async hasFlash(): Promise<boolean> {
    const track = this.stream?.getVideoTracks()[0];
    if (!track || !this.active || typeof track.getCapabilities !== "function") return false;
    return Boolean((track.getCapabilities() as MediaTrackCapabilities & { torch?: boolean }).torch);
  }

  isFlashOn(): boolean { return this.flash; }

  async toggleFlash(): Promise<void> {
    const track = this.stream?.getVideoTracks()[0];
    const generation = this.generation;
    if (!track || !await this.hasFlash()) throw new Error("This camera has no flash.");
    if (generation !== this.generation) throw new DOMException("Camera was stopped.", "AbortError");
    const next = !this.flash;
    await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet & { torch: boolean }] });
    if (generation === this.generation) this.flash = next;
  }

  private schedule(generation: number, delay: number): void {
    if (!this.active || generation !== this.generation) return;
    this.timer = this.dependencies.schedule(() => { void this.scan(generation); }, delay);
  }

  private async scan(generation: number): Promise<void> {
    if (!this.active || generation !== this.generation) return;
    this.timer = null;
    const decoder = this.decoder;
    try {
      if (decoder && this.video.readyState >= 2 && this.video.videoWidth && this.video.videoHeight) {
        const geometry = attachmentPageGeometry(this.video.videoWidth, this.video.videoHeight,
          attachmentCameraMirrored(this.stream));
        if (!geometry) return;
        const result = await decoder.decode(this.video, geometry.scanRegion);
        if (!this.active || generation !== this.generation) return;
        await this.onDecode(result);
      }
    } catch (error) {
      if (!this.active || generation !== this.generation) return;
      if (error !== QrScanner.NO_QR_CODE_FOUND) {
        this.stop();
        this.onError(error);
        return;
      }
    }
    // One in-flight frame; no accumulated work or polling during async capture.
    this.schedule(generation, 125);
  }
}

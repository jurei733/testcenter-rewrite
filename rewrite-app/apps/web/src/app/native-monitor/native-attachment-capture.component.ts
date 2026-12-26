import { BreakpointObserver, Breakpoints } from "@angular/cdk/layout";
import { afterNextRender, Component, effect, ElementRef, inject, Injector, signal, viewChild } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { FormsModule } from "@angular/forms";
import { MatButton, MatIconButton } from "@angular/material/button";
import { MatCheckbox } from "@angular/material/checkbox";
import { MatFormField, MatLabel } from "@angular/material/form-field";
import { MatOption, MatSelect } from "@angular/material/select";
import { MatSidenavModule } from "@angular/material/sidenav";
import { RouterLink } from "@angular/router";
import { AttachmentCaptureComponent } from "../attachment-capture.component";
import { originalAttachmentTextFallbacks } from "../attachment-custom-texts";
import { NativeMonitorIconComponent } from "./native-monitor-icon.component";

// Attachment layout adapted from IQB Testcenter. See ORIGINAL-UI-LICENSE.txt.
@Component({
  selector: "app-native-attachment-capture",
  imports: [
    FormsModule, MatButton, MatCheckbox, MatFormField, MatIconButton, MatLabel,
    MatOption, MatSelect, MatSidenavModule, NativeMonitorIconComponent, RouterLink
  ],
  templateUrl: "./native-attachment-capture.component.html",
  styleUrl: "./native-attachment-capture.component.css"
})
export class NativeAttachmentCaptureComponent extends AttachmentCaptureComponent {
  readonly mobile = toSignal(
    inject(BreakpointObserver).observe([Breakpoints.Medium, Breakpoints.Small, Breakpoints.XSmall]),
    { requireSync: true }
  );
  readonly sidebarOpen = signal(!this.mobile().matches);
  readonly captureOptionsOpen = signal(false);
  protected override readonly cameraErrorFallback =
    "Aufnahme fehlgeschlagen. Starten Sie die Kamera erneut oder nutzen Sie die weiteren Aufnahmeoptionen.";
  private readonly injector = inject(Injector);
  private readonly qrImageInput = viewChild<ElementRef<HTMLInputElement>>("qrImageInput");
  private readonly captureOptionsSummary = viewChild<ElementRef<HTMLElement>>("captureOptionsSummary");
  private readonly menuButton = viewChild("menuButton", {read: ElementRef<HTMLButtonElement>});
  private resumeRequestedCamera = false;

  constructor() {
    super();
    effect(() => { this.sidebarOpen.set(!this.mobile().matches); });
  }

  requestCamera(): Promise<void> {
    this.resumeRequestedCamera = true;
    return this.startCamera();
  }

  requestFlash(control: MatCheckbox): Promise<void> {
    // MatCheckbox changes its own state before the device reports the result.
    control.checked = this.flashOn;
    return this.toggleFlash();
  }

  stopRequestedCamera(): void {
    this.resumeRequestedCamera = false;
    this.stopCamera();
  }

  get cameraInstructions(): string {
    const key = "am_capture_image_instructions";
    const defaultInstructions = originalAttachmentTextFallbacks[key];
    const instructions = this.customText(key, defaultInstructions);
    return this.cameraGeometry?.mirrored && instructions === defaultInstructions
      ? "Halten Sie die Seite so in die Kamera, dass der aufgedruckte QR-Code in der oberen rechten Ecke liegt"
      : instructions;
  }

  openCaptureOptions(): void {
    this.sidebarOpen.set(true);
    this.captureOptionsOpen.set(true);
  }

  discardCapture(event: MouseEvent): void {
    const trigger = event.currentTarget as HTMLButtonElement;
    const document = trigger.ownerDocument;
    const ownsFocus = document.activeElement === trigger;
    this.resetTarget();
    if (!ownsFocus) return;

    afterNextRender(() => {
      if (trigger.isConnected || document.activeElement !== document.body || !this.sidebarOpen()) return;
      const input = this.qrImageInput()?.nativeElement;
      const destination = this.captureOptionsOpen() && input && !input.disabled
        ? input : this.captureOptionsSummary()?.nativeElement;
      destination?.focus();
    }, { injector: this.injector });
  }

  override resetTarget(): void {
    super.resetTarget(this.resumeRequestedCamera);
  }

  protected override showUploadNotice(message: string): void {
    super.showUploadNotice(message);
    // The overlay hides both the confirmation and the next image. Close it
    // only on success. A rejected upload keeps its preview and retry action.
    if (this.mobile().matches && this.sidebarOpen()) {
      this.sidebarOpen.set(false);
      // The review button disappears while the camera restarts. Wait for
      // the menu to render and keep any focus the user has moved elsewhere.
      afterNextRender(() => {
        const menu = this.menuButton()?.nativeElement;
        if (menu && menu.ownerDocument.activeElement === menu.ownerDocument.body) menu.focus();
      }, { injector: this.injector });
    }
  }

  protected override onCameraStartFailure(error: unknown): void {
    super.onCameraStartFailure(error);
    this.resumeRequestedCamera = false;
    switch (error instanceof DOMException ? error.name : "") {
      case "NotAllowedError":
        this.status = "Kamerazugriff verweigert. Prüfen Sie die Kameraberechtigung im Browser.";
        break;
      case "NotFoundError":
        this.status = "Keine Kamera gefunden. Schließen Sie eine Kamera an und versuchen Sie es erneut.";
        break;
      case "NotReadableError":
        this.status = "Die Kamera ist nicht verfügbar. Schließen Sie andere Anwendungen, die die Kamera nutzen.";
        break;
      default:
        this.status = "Die Kamera konnte nicht gestartet werden.";
    }
  }
}

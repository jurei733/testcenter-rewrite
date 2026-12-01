import { Injectable, signal } from "@angular/core";

export type InterfaceMode = "rewrite" | "original";

/** Retains presentation bindings for shared/native components during navigation. */
@Injectable({ providedIn: "root" })
export class InterfaceModeService {
  readonly mode = signal<InterfaceMode>("original").asReadonly();

  constructor() {
    this.select("original");
  }

  select(_mode: InterfaceMode): void {
    // Old UI-selection values no longer select a second interface.
    document.documentElement.dataset["interfaceMode"] = "original";
  }
}

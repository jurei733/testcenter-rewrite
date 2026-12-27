// Each clock has its own module instance. A late reply from one scenario must
// never see the next scenario's scheduler, document, or browser storage.
import { UnitNavigationTarget as NativeTargets } from "../apps/web/src/app/native-participant/test-controller/interfaces/test-controller.interfaces.ts";
export * from "rxjs";
export * from "../apps/web/src/app/native-participant/test-controller/interfaces/test-controller.interfaces.ts";

export let timer, createTicker, performance, sessionStorage, originalUiVersion;
export let prepareNativePlayerDocument, UnitNavigationTarget;

export function useClock(ports) {
  ({ timer, createTicker, performance, sessionStorage, originalUiVersion,
     prepareNativePlayerDocument, UnitNavigationTarget = NativeTargets } = ports);
}

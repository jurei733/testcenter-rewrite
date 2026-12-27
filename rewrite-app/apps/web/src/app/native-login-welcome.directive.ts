import { BreakpointObserver } from '@angular/cdk/layout';
import { Directive, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';

/** Below 900px the introduction follows the form and scrolls with the page.
 * Only the independent desktop scroll panel needs a keyboard stop. */
@Directive({
  selector: '[appLoginWelcome]',
  host: { '[attr.tabindex]': 'desktop().matches ? 0 : null' }
})
export class NativeLoginWelcomeDirective {
  readonly desktop = toSignal(inject(BreakpointObserver).observe('(width >= 900px)'), { requireSync: true });
}

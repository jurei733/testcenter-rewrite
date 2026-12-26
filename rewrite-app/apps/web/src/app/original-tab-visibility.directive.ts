import { afterNextRender, DestroyRef, Directive, ElementRef, inject } from '@angular/core';
import { MatTabNav } from '@angular/material/tabs';

/** Keep the focused or selected tab in view when the viewport changes
 * or when a late font changes the widths of the links before it. */
@Directive({selector: 'nav[mat-tab-nav-bar][appKeepTabVisible]'})
export class OriginalTabVisibilityDirective {
  constructor() {
    const nav = inject(MatTabNav);
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      const viewport = element.querySelector<HTMLElement>('.mat-mdc-tab-link-container');
      if (!viewport) return;
      const observer = new ResizeObserver(() => {
        // The user can move keyboard focus before confirming with Enter.
        // Respect that choice without moving focus out of the panel.
        const link = viewport.querySelector<HTMLElement>('[role="tab"]:focus') ??
          viewport.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
        if (!link || !viewport.clientWidth || !link.offsetWidth) return;
        const end = link.offsetLeft + link.offsetWidth;
        const start = getComputedStyle(element).direction === 'rtl'
          ? viewport.scrollWidth - end : link.offsetLeft;
        const distance = Math.min(start, Math.max(nav.scrollDistance,
          start + link.offsetWidth - viewport.clientWidth));
        if (distance !== nav.scrollDistance) {
          nav.scrollDistance = distance;
          nav.updatePagination();
        }
      });
      observer.observe(viewport);
      // Both navigation bars have a fixed set of links. Observing just the
      // viewport misses a font swap when the pagination arrows already fit.
      viewport.querySelectorAll('a[mat-tab-link]').forEach(tab => observer.observe(tab));
      destroy.onDestroy(() => observer.disconnect());
    });
  }
}

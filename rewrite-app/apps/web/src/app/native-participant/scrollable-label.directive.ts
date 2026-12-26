import {DestroyRef, Directive, ElementRef, inject} from '@angular/core';

/** Leave short titles out of the tab order. Long ones must be readable by
 * keyboard as well as by swiping, including after a Unit change or rotation. */
@Directive({selector: '[tcScrollableLabel]'})
export class ScrollableLabelDirective {
  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const update = () => {
      if (element.scrollHeight > element.clientHeight + 1) {
        element.tabIndex = 0;
        element.title = element.textContent?.trim() ?? '';
      } else {
        element.removeAttribute('tabindex');
        element.removeAttribute('title');
      }
    };
    const resize = new ResizeObserver(update);
    resize.observe(element);
    const text = new MutationObserver(() => {
      element.scrollTop = 0;
      update();
    });
    text.observe(element, {childList: true, characterData: true, subtree: true});
    inject(DestroyRef).onDestroy(() => {
      resize.disconnect();
      text.disconnect();
    });
  }
}

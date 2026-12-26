import {DestroyRef, Directive, ElementRef, inject} from '@angular/core';

/** Leave short titles out of the tab order. Long ones must be readable by
 * keyboard as well as by swiping, including after a Unit change or rotation. */
@Directive({selector: '[tcScrollableLabel]'})
export class ScrollableLabelDirective {
  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const update = () => {
      // Firefox includes the font's descenders in scrollHeight even when
      // a short heading fits on one line. The CSS limit is in whole lines.
      const style = getComputedStyle(element);
      const line = parseFloat(style.lineHeight) || parseFloat(style.fontSize);
      if (element.scrollHeight - element.clientHeight > line / 2) {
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

import {DestroyRef, Directive, ElementRef, inject} from '@angular/core';

/** Leave short titles out of the tab order. Long ones must be readable by
 * keyboard as well as by swiping, including after a Unit change or rotation. */
@Directive({
  selector: '[tcScrollableLabel]',
  host: {'(keydown)': 'move($event)'}
})
export class ScrollableLabelDirective {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  private lineHeight(): number {
    const style = getComputedStyle(this.element);
    // Computed line-height can be "normal". Use the browser's actual
    // line box from the CSS cap, including font and zoom adjustments.
    return parseFloat(style.maxBlockSize) / parseFloat(style.getPropertyValue('--caption-lines'));
  }

  protected move(event: KeyboardEvent): void {
    const element = this.element;
    if (element.tabIndex !== 0 || event.defaultPrevented || event.ctrlKey ||
      event.metaKey || event.shiftKey || event.altKey || event.isComposing) return;
    // On a short display a browser's default arrow step can exceed the
    // visible area. Move one line and finish before the next key arrives.
    let top: number;
    switch (event.key) {
    case 'Home': top = 0; break;
    case 'End': top = element.scrollHeight; break;
    case 'ArrowDown':
    case 'ArrowUp': {
      const line = this.lineHeight();
      const current = Math.round(element.scrollTop / line);
      top = (current + (event.key === 'ArrowDown' ? 1 : -1)) * line;
      break;
    }
    default: return;
    }
    event.preventDefault();
    element.scrollTo({top,behavior:'instant'});
  }

  constructor() {
    const element = this.element;
    const update = () => {
      // Firefox includes the font's descenders in scrollHeight even when
      // a short heading fits on one line. The CSS limit is in whole lines.
      if (element.scrollHeight - element.clientHeight > this.lineHeight() / 2) {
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

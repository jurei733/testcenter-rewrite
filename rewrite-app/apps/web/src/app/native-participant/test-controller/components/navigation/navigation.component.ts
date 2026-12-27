import {
  afterRenderEffect, Component, type ElementRef, EventEmitter, Input, type OnChanges, Output, signal, viewChild
} from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatTooltip } from '@angular/material/tooltip';
import {NativeMonitorIconComponent as MatIcon} from '../../../../native-monitor/native-monitor-icon.component';
import { type NavControlContext } from '../../interfaces/test-controller.interfaces';
import { ScrollableLabelDirective } from '../../../scrollable-label.directive';

@Component({
  selector: 'tc-navigation-control',
  imports: [
    ScrollableLabelDirective,
    MatIconButton,
    MatTooltip,
    MatIcon
  ],
  templateUrl: './navigation.component.html',
  styleUrl: './navigation.component.css'
})
export class NavigationComponent implements OnChanges {
  @Input() navContext!: NavControlContext;
  @Input() disabled = false;
  @Output() back: EventEmitter<void> = new EventEmitter<void>();
  @Output() forward: EventEmitter<void> = new EventEmitter<void>();
  @Input() dataCy?: string;
  @Input() level: 'Aufgabe' | 'Teilaufgabe' = 'Aufgabe';

  maxListTabs?: number[];
  private readonly numbers = viewChild<ElementRef<HTMLElement>>('pageNumbers');
  private readonly selection = signal({index: -1, count: 0});

  constructor() {
    // Keep the arrows fixed. Only the number strip may scroll, including
    // when the Player changes pages or the display rotates.
    afterRenderEffect(onCleanup => {
      const strip = this.numbers()?.nativeElement;
      if (!strip) return;
      const {index, count} = this.selection();
      const observer = new ResizeObserver(() => this.revealPage(strip, index, count));
      observer.observe(strip);
      onCleanup(() => observer.disconnect());
    });
  }

  private revealPage(strip: HTMLElement, index: number, count: number): void {
    const last = strip.lastElementChild;
    const width = strip.getBoundingClientRect().width;
    if (!last || !width) return;

    // Use whole cells. At an edge a clipped "12" can look like "2".
    const text = strip.ownerDocument.createRange();
    text.selectNodeContents(last);
    const css = getComputedStyle(last);
    const minimum = text.getBoundingClientRect().width + parseFloat(css.paddingLeft) +
      parseFloat(css.paddingRight) + parseFloat(css.borderLeftWidth);
    const slots = Math.max(1, Math.floor(width / minimum));
    if (slots >= count) {
      strip.style.removeProperty('--page-cell');
      return;
    }
    strip.style.setProperty('--page-cell', '0 0 ' + (width / slots) + 'px');
    const start = Math.min(count - slots, Math.max(0, index - Math.floor(slots / 2)));
    strip.scrollLeft = start * width / slots;
  }

  ngOnChanges() {
    this.selection.set({index: this.navContext.currentIndex, count: this.navContext.maxIndex});
    if (this.maxListTabs?.length !== this.navContext.maxIndex) {
      this.maxListTabs = Array.from({ length: this.navContext.maxIndex }, (_, i) => i + 1);
    }
  }
}

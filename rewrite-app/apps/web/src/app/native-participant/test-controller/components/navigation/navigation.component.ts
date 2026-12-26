import {
  afterRenderEffect, Component, type ElementRef, EventEmitter, Input, type OnChanges, Output, signal, viewChild
} from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatTooltip } from '@angular/material/tooltip';
import {NativeMonitorIconComponent as MatIcon} from '../../../../native-monitor/native-monitor-icon.component';
import { type NavControlContext } from '../../interfaces/test-controller.interfaces';

@Component({
  selector: 'tc-navigation-control',
  imports: [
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

  maxListTabs?: number[];
  private readonly numbers = viewChild<ElementRef<HTMLElement>>('pageNumbers');
  private readonly selectedIndex = signal(-1);

  constructor() {
    // Keep the arrows fixed. Only the number strip may scroll, including
    // when the Player changes pages or the display rotates.
    afterRenderEffect(onCleanup => {
      const strip = this.numbers()?.nativeElement;
      if (!strip) return;
      const index = this.selectedIndex();
      const reveal = () => {
        const selected = strip.children.item(index);
        if (!selected || strip.scrollWidth <= strip.clientWidth) return;
        const {left, right} = selected.getBoundingClientRect();
        const bounds = strip.getBoundingClientRect();
        if (left < bounds.left) strip.scrollLeft -= Math.ceil(bounds.left - left);
        else if (right > bounds.right) strip.scrollLeft += Math.ceil(right - bounds.right);
      };
      const observer = new ResizeObserver(reveal);
      observer.observe(strip);
      onCleanup(() => observer.disconnect());
    });
  }

  ngOnChanges() {
    this.selectedIndex.set(this.navContext.currentIndex);
    if (this.maxListTabs?.length !== this.navContext.maxIndex) {
      this.maxListTabs = Array.from({ length: this.navContext.maxIndex }, (_, i) => i + 1);
    }
  }
}

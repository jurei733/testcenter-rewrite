import {FocusTrapFactory} from '@angular/cdk/a11y';
import {afterNextRender, DestroyRef, Directive, ElementRef, inject, Injector} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {MatMenuTrigger} from '@angular/material/menu';

/**
 * The account overlay contains a description list and ordinary buttons.
 * Keep Material's positioning, outside click, Escape and focus restoration.
 * Its menu key manager has no menu items here and closes on the first Tab.
 */
@Directive({
  selector: 'button[matMenuTriggerFor][appAccountDialog]',
  host: {'[attr.aria-haspopup]': '"dialog"'}
})
export class AccountDialogDirective {
  constructor() {
    const trigger = inject(MatMenuTrigger);
    const button = inject<ElementRef<HTMLButtonElement>>(ElementRef).nativeElement;
    const traps = inject(FocusTrapFactory);
    const injector = inject(Injector);
    let release: (() => void) | undefined;
    const close = () => {
      release?.();
      release = undefined;
    };
    inject(DestroyRef).onDestroy(close);
    trigger.menuClosed.pipe(takeUntilDestroyed()).subscribe(close);
    trigger.menuOpened.pipe(takeUntilDestroyed()).subscribe(() => {
      close();
      const render = afterNextRender(() => {
        const id = trigger.menu?.panelId;
        const panel = id && button.ownerDocument.getElementById(id);
        if (!panel || !trigger.menuOpen) return;
        panel.inert = false;
        panel.removeAttribute('aria-hidden');
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-modal', 'true');
        panel.setAttribute('aria-label', button.getAttribute('aria-label') || 'Nutzerinformationen');
        panel.tabIndex = -1;
        const trap = traps.create(panel);
        const keepTab = (event: KeyboardEvent) => {
          if (event.key === 'Tab') event.stopPropagation();
        };
        panel.addEventListener('keydown', keepTab);
        release = () => {
          // Material restores focus before menuClosed, but keeps the closing
          // panel mounted while the confirmation dialog becomes interactive.
          panel.inert = true;
          panel.setAttribute('aria-hidden', 'true');
          panel.removeAttribute('aria-modal');
          panel.removeEventListener('keydown', keepTab);
          trap.destroy();
        };
        // A failed sign-out can reopen the panel on its retry button.
        if (!panel.contains(button.ownerDocument.activeElement)) panel.focus({preventScroll: true});
      }, {injector});
      release = () => render.destroy();
    });
  }
}

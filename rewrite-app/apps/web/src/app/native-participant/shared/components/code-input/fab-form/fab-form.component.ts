import {
  Component, computed, EventEmitter, Input, type OnInit, Output, type Signal, signal, type WritableSignal
} from '@angular/core';
import {KeyValuePipe} from '@angular/common';
import {NativeMonitorIconComponent as MatIconModule} from '../../../../../native-monitor/native-monitor-icon.component';
import {MatFabButton} from '@angular/material/button';
import { type CodeInputType } from '../../../../app.interfaces';
import { keypadIcons } from '../code-keypad';

@Component({
  selector: 'tc-code-keypad-form',
  imports: [KeyValuePipe, MatIconModule, MatFabButton],
  templateUrl: './fab-form.component.html',
  styleUrl: './fab-form.component.scss'
})
export class FabFormComponent implements OnInit {
  @Input() visualMode: CodeInputType = 'keypad-symbols-alt';
  @Input() length: number | undefined = 5;
  @Input() disabled: boolean = false;
  @Output() submitCode = new EventEmitter<string>();
  @Output() clearInput = new EventEmitter<void>();

  activeIconSet = keypadIcons(this.visualMode);
  private readonly symbols = ['Stern', 'Herz', 'Quadrat', 'Mond', 'Smiley', 'Wolke', 'Blume', 'Sonne', 'Dreieck'];
  private readonly pictures = ['Apfel', 'Haus', 'Tasse', 'Sonne', 'Buch', 'Auge'];

  keyLabel(key: string | number): string {
    if (this.visualMode === 'keypad-numbers') return String(key);
    const labels = this.visualMode === 'keypad-symbols-alt' ? this.pictures : this.symbols;
    return labels[Number(key) - 1] ?? String(key);
  }

  selectedValues: WritableSignal<(number | null)[]> = signal<(number | null)[]>([]);
  activeValueIndex: Signal<number> = computed(() => this.selectedValues().indexOf(null));


  ngOnInit(): void {
    this.activeIconSet = keypadIcons(this.visualMode);
    this.selectedValues = signal<(number | null)[]>(Array(this.length).fill(null));
  }

  onSelect(selectedValue: string): void {
    if (this.disabled || this.activeValueIndex() < 0) return;
    if (this.selectedValues().every(val => val === null)) {
      this.clearInput.emit();
    }
    this.selectedValues.update(selectedValues => {
      const copy = [...selectedValues];
      copy[this.activeValueIndex()] = parseInt(selectedValue, 10);
      return copy;
    });
    // Auto-submit when all values are selected
    if (this.selectedValues().every(icon => icon !== null)) {
      this.submitCode.emit(this.selectedValues().join(''));
    }
  }

  removeLastInput(): void {
    if (this.disabled) return;
    this.selectedValues.update(selectedValues => {
      const copy = [...selectedValues];
      const lastIndex = copy.indexOf(null);
      if (lastIndex === -1) {
        copy[copy.length - 1] = null;
      } else if (lastIndex > 0) {
        copy[lastIndex - 1] = null;
      }
      return copy;
    });
  }

  clear(): void {
    this.selectedValues.set(Array(this.length).fill(null));
  }
}

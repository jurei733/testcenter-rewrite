import type { CodeInputType } from '../../../app.interfaces';

const symbols: Record<number, string> = {
  1: 'star',
  2: 'favorite',
  3: 'crop_square',
  4: 'bedtime',
  5: 'sentiment_satisfied',
  6: 'cloud',
  7: 'filter_vintage',
  8: 'wb_sunny',
  9: 'change_history'
};

const pictures: Record<number, string> = {
  1: 'assets/icons/code_input_alt/apple.png',
  2: 'assets/icons/code_input_alt/house.png',
  3: 'assets/icons/code_input_alt/cup.png',
  4: 'assets/icons/code_input_alt/sun.png',
  5: 'assets/icons/code_input_alt/book.png',
  6: 'assets/icons/code_input_alt/eye.png'
};

export function keypadIcons(mode: CodeInputType) {
  return mode === 'keypad-symbols-alt' ? pictures : symbols;
}

export function blockInputMode(mode: CodeInputType, length: number | undefined, word: string): CodeInputType {
  // A shorter booklet word can use the same keypad with fewer slots.
  // Longer words and letters still need a field the user can finish.
  if (mode === 'text-field' || !word || length === undefined || word.length > length) return 'text-field';
  const keys = keypadIcons(mode);
  return Array.from(word).every(character => Object.hasOwn(keys, character)) ? mode : 'text-field';
}

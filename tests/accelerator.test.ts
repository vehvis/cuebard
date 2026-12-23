import { describe, it, expect } from 'vitest';
import { bindingToAccelerator } from '~/utils/accelerator';
import type { CartSlotKeyBinding } from '~/types/project';

const binding = (key: string, mods: Partial<CartSlotKeyBinding> = {}): CartSlotKeyBinding => ({
  key,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  ...mods,
});

describe('bindingToAccelerator', () => {
  it('converts a plain digit', () => {
    expect(bindingToAccelerator(binding('3'))).toBe('3');
  });

  it('uppercases single letters', () => {
    expect(bindingToAccelerator(binding('a'))).toBe('A');
    expect(bindingToAccelerator(binding('w'))).toBe('W');
  });

  it('maps ctrl to CmdOrCtrl (cross-platform)', () => {
    expect(bindingToAccelerator(binding('3', { ctrlKey: true }))).toBe('CmdOrCtrl+3');
  });

  it('combines all modifiers in a stable order', () => {
    expect(bindingToAccelerator(binding('w', { ctrlKey: true, altKey: true, shiftKey: true })))
      .toBe('CmdOrCtrl+Alt+Shift+W');
  });

  it('maps the space character to Space', () => {
    expect(bindingToAccelerator(binding(' '))).toBe('Space');
  });

  it('maps Escape', () => {
    expect(bindingToAccelerator(binding('Escape'))).toBe('Escape');
  });

  it('maps function keys', () => {
    expect(bindingToAccelerator(binding('F1'))).toBe('F1');
    expect(bindingToAccelerator(binding('F12'))).toBe('F12');
  });

  it('maps arrow key names to Electron key codes', () => {
    expect(bindingToAccelerator(binding('ArrowUp'))).toBe('Up');
    expect(bindingToAccelerator(binding('ArrowDown'))).toBe('Down');
  });

  it('maps Enter', () => {
    expect(bindingToAccelerator(binding('Enter'))).toBe('Enter');
  });

  it('returns null for modifier-only keys (no accelerator form)', () => {
    expect(bindingToAccelerator(binding('ShiftRight'))).toBeNull();
    expect(bindingToAccelerator(binding('Shift'))).toBeNull();
    expect(bindingToAccelerator(binding('Control'))).toBeNull();
    expect(bindingToAccelerator(binding('Alt'))).toBeNull();
    expect(bindingToAccelerator(binding('Meta'))).toBeNull();
  });

  it('returns null for keys with no Electron accelerator form', () => {
    expect(bindingToAccelerator(binding('MediaPlayPause'))).toBeNull();
    expect(bindingToAccelerator(binding('Dead'))).toBeNull();
    expect(bindingToAccelerator(binding('Unidentified'))).toBeNull();
  });

  it('returns null for an empty key', () => {
    expect(bindingToAccelerator(binding(''))).toBeNull();
  });
});

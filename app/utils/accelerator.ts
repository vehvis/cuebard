import type { CartSlotKeyBinding } from '~/types/project';

// Named keys Electron accepts in accelerators — the subset a CartSlotKeyBinding
// can produce. KeyboardEvent.key names are mapped to Electron's key codes.
const NAMED_KEYS: Record<string, string> = {
  ' ': 'Space',
  'Spacebar': 'Space',
  'Escape': 'Escape',
  'Esc': 'Escape',
  'Tab': 'Tab',
  'Backspace': 'Backspace',
  'Delete': 'Delete',
  'Insert': 'Insert',
  'Enter': 'Enter',
  'Return': 'Enter',
  'Home': 'Home',
  'End': 'End',
  'PageUp': 'PageUp',
  'PageDown': 'PageDown',
  'ArrowUp': 'Up',
  'ArrowDown': 'Down',
  'ArrowLeft': 'Left',
  'ArrowRight': 'Right',
  'Up': 'Up',
  'Down': 'Down',
  'Left': 'Left',
  'Right': 'Right',
};

// Keys that are modifiers themselves cannot form an accelerator alone.
const MODIFIER_ONLY_KEYS = new Set([
  'Shift', 'ShiftLeft', 'ShiftRight',
  'Control', 'ControlLeft', 'ControlRight',
  'Alt', 'AltLeft', 'AltRight',
  'Meta', 'MetaLeft', 'MetaRight',
  'CapsLock', 'AltGraph',
]);

/**
 * Convert a key binding to an Electron accelerator string for globalShortcut
 * registration (e.g. { key: '3', ctrlKey: true } → 'CmdOrCtrl+3').
 *
 * Returns null when the binding cannot be expressed as a global accelerator —
 * modifier-only keys such as Right Shift have no accelerator form.
 * Registration can still fail at the OS level (another application holds the
 * combo); the main process reports that per binding.
 */
export function bindingToAccelerator(binding: CartSlotKeyBinding): string | null {
  const key = binding.key;
  if (!key || MODIFIER_ONLY_KEYS.has(key)) return null;

  let keyCode: string;
  if (key.length === 1) {
    if (key === ' ') keyCode = 'Space';
    else keyCode = /[a-z]/i.test(key) ? key.toUpperCase() : key;
  } else if (/^F([1-9]|1[0-9]|2[0-4])$/.test(key)) {
    keyCode = key;
  } else {
    const named = NAMED_KEYS[key];
    if (!named) return null;
    keyCode = named;
  }

  const parts: string[] = [];
  if (binding.ctrlKey) parts.push('CmdOrCtrl');
  if (binding.altKey) parts.push('Alt');
  if (binding.shiftKey) parts.push('Shift');
  parts.push(keyCode);
  return parts.join('+');
}

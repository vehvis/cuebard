// OS-level (global) hotkey registration via Electron's globalShortcut.
//
// Built as a factory with injected dependencies so it can be unit-tested
// outside the Electron runtime (tests/global-hotkeys.test.ts). The wiring
// with the real globalShortcut module lives in electron/ipc/hotkeys.js.
//
// Binding ids are opaque strings chosen by the renderer ('slot:<index>' /
// 'action:<id>'); this module only registers accelerators and forwards
// presses back under the same id. All action semantics stay in the renderer.

const MAX_BINDINGS = 64;
const MAX_ACCELERATOR_LENGTH = 40;

const MODIFIERS = new Set([
  'cmdorctrl', 'commandorcontrol', 'cmd', 'command', 'ctrl', 'control',
  'alt', 'shift', 'altgr', 'meta', 'super',
]);

// Named key codes Electron accepts in accelerators (the subset the renderer
// can produce, plus the media/numpad codes for completeness).
const NAMED_KEYS = new Set([
  'space', 'tab', 'capslock', 'numlock', 'scrolllock', 'backspace', 'delete',
  'insert', 'return', 'enter', 'up', 'down', 'left', 'right', 'home', 'end',
  'pageup', 'pagedown', 'escape', 'esc', 'printscreen', 'plus',
  'volumeup', 'volumedown', 'volumemute',
  'medianexttrack', 'mediaprevioustrack', 'mediastop', 'mediaplaypause',
  'num0', 'num1', 'num2', 'num3', 'num4', 'num5', 'num6', 'num7', 'num8', 'num9',
  'numdec', 'numadd', 'numsub', 'nummult', 'numdiv',
]);

/**
 * True when an accelerator string is structurally valid: 1-4 '+'-separated
 * parts, all but the last a known modifier, the last a single printable
 * character, an F1-F24 code, or a named key. Registration can still fail
 * (another application holds the combo) — that is reported per binding.
 */
function isValidAccelerator(accelerator) {
  if (typeof accelerator !== 'string' || accelerator.length === 0) return false;
  if (accelerator.length > MAX_ACCELERATOR_LENGTH) return false;
  const parts = accelerator.split('+');
  if (parts.length < 1 || parts.length > 4) return false;
  const key = parts[parts.length - 1];
  const modifiers = parts.slice(0, -1);
  if (modifiers.some((m) => !MODIFIERS.has(m.toLowerCase()))) return false;
  if (key.length === 1) {
    // Single printable ASCII character (letters, digits, punctuation)
    const code = key.charCodeAt(0);
    return code >= 0x21 && code <= 0x7e;
  }
  if (/^f([1-9]|1[0-9]|2[0-4])$/i.test(key)) return true;
  return NAMED_KEYS.has(key.toLowerCase());
}

/**
 * Create a global hotkey manager.
 * deps: {
 *   globalShortcut: { register(accelerator, callback): boolean, unregister(accelerator) },
 *   sendPress(id): void          — deliver a press to the renderer
 *   log?(message): void          — optional diagnostic logger
 * }
 */
function createGlobalHotkeyManager(deps) {
  const registered = new Map(); // id -> accelerator
  let textInputFocused = false;

  const onPress = (id) => {
    // Suppress while the operator types in a CueBard text field: a global
    // shortcut fires regardless of focus, so the renderer reports focus.
    if (textInputFocused) {
      deps.log?.(`press suppressed (text input focused): ${id}`);
      return;
    }
    if (!registered.has(id)) {
      deps.log?.(`press ignored (not registered): ${id}`);
      return;
    }
    deps.sendPress(id);
  };

  const clear = () => {
    for (const accelerator of registered.values()) {
      try {
        deps.globalShortcut.unregister(accelerator);
      } catch (error) {
        deps.log?.(`failed to unregister ${accelerator}: ${error}`);
      }
    }
    registered.clear();
  };

  /**
   * Replace all registrations with the given bindings.
   * bindings: Array<{ id: string, accelerator: string }>
   * Returns { registered: string[], failed: Array<{ id, accelerator }> }.
   */
  const setBindings = (bindings) => {
    clear();
    const result = { registered: [], failed: [] };
    if (!Array.isArray(bindings)) return result;

    for (const binding of bindings.slice(0, MAX_BINDINGS)) {
      if (!binding || typeof binding.id !== 'string' || typeof binding.accelerator !== 'string') {
        continue;
      }
      if (!isValidAccelerator(binding.accelerator)) {
        result.failed.push({ id: binding.id, accelerator: binding.accelerator });
        continue;
      }
      let ok = false;
      try {
        ok = deps.globalShortcut.register(binding.accelerator, () => onPress(binding.id));
      } catch (error) {
        deps.log?.(`failed to register ${binding.accelerator}: ${error}`);
        ok = false;
      }
      if (ok) {
        registered.set(binding.id, binding.accelerator);
        result.registered.push(binding.id);
      } else {
        result.failed.push({ id: binding.id, accelerator: binding.accelerator });
      }
    }
    return result;
  };

  const setTextInputFocused = (focused) => {
    textInputFocused = !!focused;
  };

  return {
    setBindings,
    clear,
    setTextInputFocused,
    isRegistered: (id) => registered.has(id),
    registeredIds: () => [...registered.keys()],
  };
}

module.exports = { createGlobalHotkeyManager, isValidAccelerator };

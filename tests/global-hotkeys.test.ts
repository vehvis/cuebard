import { describe, it, expect, vi } from 'vitest';
import { createRequire } from 'module';

// CJS modules, same pattern as api-server.test.ts
const require = createRequire(import.meta.url);
const { createGlobalHotkeyManager, isValidAccelerator } = require('../electron/lib/global-hotkeys');
const { detectAvailability } = require('../electron/ipc/hotkeys');

function makeFakeShortcut(registerResult: boolean | ((accelerator: string) => boolean) = true) {
  const callbacks = new Map<string, () => void>();
  const unregistered: string[] = [];
  return {
    callbacks,
    unregistered,
    register: vi.fn((accelerator: string, callback: () => void) => {
      const ok = typeof registerResult === 'function' ? registerResult(accelerator) : registerResult;
      if (ok) callbacks.set(accelerator, callback);
      return ok;
    }),
    unregister: vi.fn((accelerator: string) => {
      unregistered.push(accelerator);
      callbacks.delete(accelerator);
    }),
    press: (accelerator: string) => callbacks.get(accelerator)?.(),
  };
}

describe('isValidAccelerator', () => {
  it.each(['3', 'A', 'CmdOrCtrl+3', 'Alt+Shift+W', 'Space', 'Escape', 'F5', 'CmdOrCtrl+Shift+Space', ';'])(
    'accepts %s',
    (accelerator) => {
      expect(isValidAccelerator(accelerator)).toBe(true);
    },
  );

  it.each([
    '',
    'CmdOrCtrl+',
    'Foo+Bar',
    'Ctrl+Alt+Shift+Meta+X', // too many parts
    'Ctrl+Shift', // modifier as the key
    'a'.repeat(41), // too long
    'Ctrl++', // empty key part
  ])('rejects %s', (accelerator) => {
    expect(isValidAccelerator(accelerator)).toBe(false);
  });

  it('rejects non-strings', () => {
    expect(isValidAccelerator(undefined)).toBe(false);
    expect(isValidAccelerator(null)).toBe(false);
    expect(isValidAccelerator(42)).toBe(false);
  });
});

describe('createGlobalHotkeyManager', () => {
  it('registers valid bindings and reports them', () => {
    const shortcut = makeFakeShortcut();
    const sent: string[] = [];
    const manager = createGlobalHotkeyManager({ globalShortcut: shortcut, sendPress: (id: string) => sent.push(id) });

    const result = manager.setBindings([
      { id: 'slot:0', accelerator: '3' },
      { id: 'action:stop-all', accelerator: 'CmdOrCtrl+Escape' },
    ]);

    expect(result.registered).toEqual(['slot:0', 'action:stop-all']);
    expect(result.failed).toEqual([]);
    expect(shortcut.register).toHaveBeenCalledTimes(2);
  });

  it('forwards presses under the binding id', () => {
    const shortcut = makeFakeShortcut();
    const sent: string[] = [];
    const manager = createGlobalHotkeyManager({ globalShortcut: shortcut, sendPress: (id: string) => sent.push(id) });
    manager.setBindings([{ id: 'slot:2', accelerator: '5' }]);

    shortcut.press('5');
    expect(sent).toEqual(['slot:2']);
  });

  it('reports registration failure when the OS refuses the accelerator', () => {
    const shortcut = makeFakeShortcut(false);
    const manager = createGlobalHotkeyManager({ globalShortcut: shortcut, sendPress: () => {} });

    const result = manager.setBindings([{ id: 'slot:0', accelerator: '3' }]);
    expect(result.registered).toEqual([]);
    expect(result.failed).toEqual([{ id: 'slot:0', accelerator: '3' }]);
  });

  it('rejects invalid accelerators without calling register', () => {
    const shortcut = makeFakeShortcut();
    const manager = createGlobalHotkeyManager({ globalShortcut: shortcut, sendPress: () => {} });

    const result = manager.setBindings([{ id: 'slot:0', accelerator: 'Not+A+Real+Accelerator+X' }]);
    expect(result.failed).toEqual([{ id: 'slot:0', accelerator: 'Not+A+Real+Accelerator+X' }]);
    expect(shortcut.register).not.toHaveBeenCalled();
  });

  it('suppresses presses while a text input is focused', () => {
    const shortcut = makeFakeShortcut();
    const sent: string[] = [];
    const manager = createGlobalHotkeyManager({ globalShortcut: shortcut, sendPress: (id: string) => sent.push(id) });
    manager.setBindings([{ id: 'slot:0', accelerator: '3' }]);

    manager.setTextInputFocused(true);
    shortcut.press('3');
    expect(sent).toEqual([]);

    manager.setTextInputFocused(false);
    shortcut.press('3');
    expect(sent).toEqual(['slot:0']);
  });

  it('replaces previous registrations on setBindings', () => {
    const shortcut = makeFakeShortcut();
    const manager = createGlobalHotkeyManager({ globalShortcut: shortcut, sendPress: () => {} });
    manager.setBindings([{ id: 'slot:0', accelerator: '3' }]);
    manager.setBindings([{ id: 'slot:1', accelerator: '4' }]);

    expect(shortcut.unregistered).toEqual(['3']);
    expect(manager.isRegistered('slot:0')).toBe(false);
    expect(manager.isRegistered('slot:1')).toBe(true);
  });

  it('clear unregisters everything', () => {
    const shortcut = makeFakeShortcut();
    const manager = createGlobalHotkeyManager({ globalShortcut: shortcut, sendPress: () => {} });
    manager.setBindings([
      { id: 'slot:0', accelerator: '3' },
      { id: 'slot:1', accelerator: '4' },
    ]);
    manager.clear();

    expect(shortcut.unregistered.sort()).toEqual(['3', '4']);
    expect(manager.registeredIds()).toEqual([]);
  });

  it('ignores malformed input', () => {
    const shortcut = makeFakeShortcut();
    const manager = createGlobalHotkeyManager({ globalShortcut: shortcut, sendPress: () => {} });

    expect(manager.setBindings(null).registered).toEqual([]);
    expect(manager.setBindings('nope').registered).toEqual([]);
    expect(manager.setBindings([{ id: 42, accelerator: '3' }, null, { id: 'slot:0' }]).registered).toEqual([]);
    expect(shortcut.register).not.toHaveBeenCalled();
  });

  it('caps the number of bindings', () => {
    const shortcut = makeFakeShortcut();
    const manager = createGlobalHotkeyManager({ globalShortcut: shortcut, sendPress: () => {} });
    const many = Array.from({ length: 100 }, (_, i) => ({ id: `slot:${i}`, accelerator: 'F24' }));

    const result = manager.setBindings(many);
    expect(result.registered.length).toBeLessThanOrEqual(64);
  });
});

describe('detectAvailability', () => {
  it('is unavailable on Linux Wayland (session type)', () => {
    expect(detectAvailability({ XDG_SESSION_TYPE: 'wayland' }, 'linux'))
      .toEqual({ available: false, reason: 'wayland' });
  });

  it('is unavailable on Linux Wayland (display env)', () => {
    expect(detectAvailability({ WAYLAND_DISPLAY: 'wayland-0' }, 'linux'))
      .toEqual({ available: false, reason: 'wayland' });
  });

  it('is available on Linux X11', () => {
    expect(detectAvailability({ XDG_SESSION_TYPE: 'x11' }, 'linux')).toEqual({ available: true });
  });

  it('is available on Windows and macOS', () => {
    expect(detectAvailability({}, 'win32')).toEqual({ available: true });
    expect(detectAvailability({}, 'darwin')).toEqual({ available: true });
  });

  it('can be force-enabled via CUEBARD_ALLOW_GLOBAL_HOTKEYS=1 (debug override)', () => {
    expect(detectAvailability({ CUEBARD_ALLOW_GLOBAL_HOTKEYS: '1', XDG_SESSION_TYPE: 'wayland' }, 'linux'))
      .toEqual({ available: true });
  });
});

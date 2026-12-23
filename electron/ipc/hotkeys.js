const { app, globalShortcut, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const state = require('../state');
const { createGlobalHotkeyManager } = require('../lib/global-hotkeys');

// Global (OS-level) hotkeys IPC — opt-in feature, default off. The renderer
// owns all binding semantics; the main process only registers accelerators
// and forwards presses. See openspec/changes/2026-12-23-global-hotkeys.

// True when the platform can register global shortcuts at all. Electron's
// globalShortcut is a no-op on Linux Wayland sessions (X11 only).
function detectAvailability(env = process.env, platform = process.platform) {
  if (platform === 'linux') {
    if (env.XDG_SESSION_TYPE === 'wayland' || env.WAYLAND_DISPLAY) {
      return { available: false, reason: 'wayland' };
    }
  }
  return { available: true };
}

function register() {
  const availability = detectAvailability();
  const configPath = path.join(app.getPath('userData'), 'global-hotkeys-config.json');

  const manager = createGlobalHotkeyManager({
    globalShortcut,
    sendPress: (id) => {
      const win = state.getMainWindow();
      if (win && !win.isDestroyed() && win.webContents && !win.webContents.isDestroyed()) {
        win.webContents.send('global-hotkey-pressed', { id });
      }
    },
    log: console,
  });

  ipcMain.handle('get-global-hotkeys-availability', () => availability);

  ipcMain.handle('set-global-hotkeys', (event, bindings) => {
    if (!availability.available) {
      return { registered: [], failed: [], available: false };
    }
    const result = manager.setBindings(bindings);
    return { ...result, available: true };
  });

  // Fire-and-forget focus flag: the renderer reports when a text entry
  // element gains or loses focus so global presses are suppressed while
  // the operator types in a CueBard text field.
  ipcMain.on('set-text-input-focus', (event, focused) => {
    manager.setTextInputFocused(focused);
  });

  ipcMain.handle('read-global-hotkeys-config', async () => {
    try {
      if (fs.existsSync(configPath)) {
        return JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      }
      return {};
    } catch (error) {
      console.error('Failed to read global hotkeys config:', error);
      return {};
    }
  });

  ipcMain.handle('write-global-hotkeys-config', async (event, config) => {
    try {
      const safe = { enabled: !!(config && config.enabled) };
      fs.writeFileSync(configPath, JSON.stringify(safe, null, 2), 'utf-8');
      return { success: true };
    } catch (error) {
      console.error('Failed to write global hotkeys config:', error);
      throw new Error('Failed to save global hotkeys configuration');
    }
  });

  // Never leave OS-level hooks behind after exit.
  app.on('will-quit', () => {
    if (app.isReady()) manager.clear();
  });
}

module.exports = { register, detectAvailability };

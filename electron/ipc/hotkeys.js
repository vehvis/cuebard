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
// CUEBARD_ALLOW_GLOBAL_HOTKEYS=1 forces availability on — a debug/escape
// hatch for sessions where the heuristic says no but X11 apps still run
// (e.g. Wayland compositors serving XWayland clients).
function detectAvailability(env = process.env, platform = process.platform) {
  if (env.CUEBARD_ALLOW_GLOBAL_HOTKEYS === '1') {
    return { available: true };
  }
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
  const logPath = path.join(app.getPath('userData'), 'global-hotkeys.log');

  // Diagnostic log for troubleshooting global hotkeys in the field. Small
  // and capped: truncated once it grows past 512 KB.
  const log = (message) => {
    try {
      if (fs.existsSync(logPath) && fs.statSync(logPath).size > 512 * 1024) {
        fs.writeFileSync(logPath, '');
      }
      fs.appendFileSync(logPath, `${new Date().toISOString()} ${message}\n`);
    } catch { /* logging must never break the feature */ }
  };
  log(`register: availability=${JSON.stringify(availability)} platform=${process.platform}`);

  const manager = createGlobalHotkeyManager({
    globalShortcut,
    sendPress: (id) => {
      const win = state.getMainWindow();
      if (win && !win.isDestroyed() && win.webContents && !win.webContents.isDestroyed()) {
        log(`press: id=${id} -> renderer`);
        win.webContents.send('global-hotkey-pressed', { id });
      } else {
        log(`press: id=${id} DROPPED (no main window)`);
      }
    },
    log: log,
  });

  ipcMain.handle('get-global-hotkeys-availability', () => availability);

  ipcMain.handle('set-global-hotkeys', (event, bindings) => {
    if (!availability.available) {
      log(`set-global-hotkeys: refused (unavailable), got ${Array.isArray(bindings) ? bindings.length : 'non-array'} bindings`);
      return { registered: [], failed: [], available: false };
    }
    const result = manager.setBindings(bindings);
    log(`set-global-hotkeys: in=${JSON.stringify(bindings)} registered=${JSON.stringify(result.registered)} failed=${JSON.stringify(result.failed)}`);
    return { ...result, available: true };
  });

  // Fire-and-forget focus flag: the renderer reports when a text entry
  // element gains or loses focus so global presses are suppressed while
  // the operator types in a CueBard text field.
  let lastFocusFlag = null;
  ipcMain.on('set-text-input-focus', (event, focused) => {
    const flag = !!focused;
    if (flag !== lastFocusFlag) {
      log(`text-input-focus: ${flag}`);
      lastFocusFlag = flag;
    }
    manager.setTextInputFocused(flag);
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
      log(`config written: enabled=${safe.enabled}`);
      return { success: true };
    } catch (error) {
      console.error('Failed to write global hotkeys config:', error);
      throw new Error('Failed to save global hotkeys configuration');
    }
  });

  // Never leave OS-level hooks behind after exit.
  app.on('will-quit', () => {
    if (app.isReady()) {
      log('will-quit: clearing registrations');
      manager.clear();
    }
  });
}

module.exports = { register, detectAvailability };

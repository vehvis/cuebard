# Global hotkeys — design

## Context

Current hotkeys are DOM `keydown` listeners (`app/composables/useCartHotkeys.ts:297`) and application-menu accelerators (`electron/menu.js`); both require the CueBard window to have keyboard focus. The 2026-05-11-cart-slot-hotkeys design listed OS-level global hotkeys as a non-goal. This change makes them available as an opt-in setting so the default behavior is unchanged.

## Decisions

### D1: Electron `globalShortcut` — platform-independent, no new dependency

Use Electron's built-in `globalShortcut` module in the main process. It covers all three release targets (Windows, macOS, Linux/X11), so a Windows-only solution is not needed.

Alternatives considered and rejected:
- Native Node addons (`node-global-keylistener`, `iohook`, …): native builds complicate the multi-OS electron-builder release pipeline and add a dependency.
- A Windows-only `RegisterHotKey` wrapper: unnecessary given D1 covers all targets.

Known limitation: `globalShortcut` is a no-op on Linux Wayland sessions (X11 only). Detect the session type (e.g. `XDG_SESSION_TYPE`) and show a warning in the config UI when global hotkeys cannot work.

### D2: Master switch, app-level, default off

"Enable global hotkeys" is stored as an app-level setting in `userData` (JSON file via `read-`/`write-global-hotkeys-config` IPC, following the `read-midi-config`/`write-midi-config` pattern in `electron/ipc/misc.js`). It is app-level rather than project-level because it is a per-machine trust decision: "let this application grab system-wide keys". Default is OFF, which preserves the current non-goal behavior for all existing users and existing projects.

### D3: Per-binding opt-in, stored in the project file

Users can rebind cart slots to plain letters. A global plain-letter shortcut would fire while the user types in *any* application, which is unacceptable as a default. Therefore each of the 16 cart slot bindings and the 5 global action bindings (`pause-resume`, `toggle-loop`, `stop-all`, `volume-up`, `volume-down`) gets an individual "global" flag, default off.

The flags live next to `cartSlotKeys` / `globalKeyBindings` in the project file as optional fields (e.g. `cartSlotGlobal`, `globalActionGlobal`) — backward compatible; verify `migrateProject` and `schemaVersion` handling in `app/types/project.ts`. The app-level master switch (D2) still gates everything, so opening a shared project cannot arm global hotkeys on a machine where the user has not opted in. The config UI should recommend modifier-based combos for global bindings.

### D4: Single dispatch path in the renderer

The main process only registers accelerators and forwards presses; all action logic stays in `useCartHotkeys.ts`, where `triggerSlot`, `togglePlayStop`, `stopAllCues`, `setMasterGain` and `toggleLoop` already live.

- Renderer sends the globally-flagged bindings to main as `{ id, accelerator }` pairs via `set-global-hotkeys` IPC (on project load and whenever bindings, flags, or the master switch change).
- Main registers each with `globalShortcut.register()` and reports per-binding success/failure back.
- On press, main sends `global-hotkey-pressed` with the binding id; the renderer dispatches through the existing action handlers.
- The DOM `handleKeydown` skips any binding currently registered globally, so a press while the window is focused fires exactly once (no double-trigger from DOM listener + global shortcut).
- If registration of a binding fails (accelerator already taken by another application), the renderer keeps DOM handling for that binding and shows a warning in the config UI.

### D5: Text-input suppression via focus IPC

`globalShortcut` fires even while the user types in a CueBard text field (e.g. renaming a cue). The renderer reports focus changes of text-entry elements — reusing the existing `isTextEntryElement` util in `app/utils/keyboard.ts` — via `set-text-input-focus` IPC; main ignores presses while the flag is set.

Accepted limitations: a small race window on focus changes; suppression only covers CueBard's own text fields — typing in other applications is governed by D3 (per-binding opt-in) and the UI guidance toward modifier combos.

### D6: Lifecycle

- Register only after `app.whenReady()` and after a project is loaded.
- Re-register when bindings, per-binding flags, or the master switch change.
- `globalShortcut.unregisterAll()` on `will-quit`, when the master switch is turned off, and when a project is closed.
- Registration is window-independent, so minimal mode and the separate player window keep working while unfocused.

### D7: Accelerator conversion

New `app/utils/accelerator.ts` converts a `CartSlotKeyBinding` (`{ key, ctrlKey, shiftKey, altKey }`) to an Electron accelerator string (`CmdOrCtrl+Shift+3`, …). Unit-tested with vitest. The existing `RESERVED_COMBOS` list in `useCartHotkeys.ts` already blocks the most dangerous bindable keys (Escape, Space, Shift, F1, Ctrl+Q/S/W/Z/N/O/A/C/V/X/Y/R), which also protects global registration.

### D8: Volume ramp behavior

In-app, volume up/down ramp while the key is held (key auto-repeat). Global shortcuts auto-repeat while held on Windows and macOS; behavior on Linux varies by setup. Verify manually per platform and document as platform-dependent; do not build custom repeat logic in v1.

### D9: Configuration UI

The Keyboard tab of `ControlConfigModal.vue` (the existing "Keys and MIDI" dialog) gains a "Global hotkeys" section: the master enable checkbox, a per-binding "global" toggle in each binding row, registration-failure warnings, and the platform limitation note (Wayland). New strings go in `locales/en.json`; other languages fall back to English per the existing i18n behavior.

## Open questions for review

- D3 storage location: per-binding flags in the project file (travels with shared projects, gated by the app-level master switch) vs. app-level alongside the master switch. The plan chooses the project file; flag for review during implementation.

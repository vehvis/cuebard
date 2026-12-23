## 1. Main process: global shortcut module

- [x] 1.1 Create `electron/lib/global-hotkeys.js` — register/unregister accelerators via `globalShortcut`, track per-binding registration failures, hold the text-input-focus flag, `unregisterAll()` on `will-quit`
- [x] 1.2 Wire module initialization in `electron/main.js` after `app.whenReady()`
- [x] 1.3 Detect Linux Wayland sessions (`XDG_SESSION_TYPE`) and expose availability to the renderer

## 2. IPC and preload

- [x] 2.1 Add IPC handlers (new `electron/ipc/hotkeys.js`): `set-global-hotkeys` (array of `{ id, accelerator }`, returns per-binding success), `set-text-input-focus` (boolean), `read-global-hotkeys-config` / `write-global-hotkeys-config` (app-level master switch, `userData` JSON, MIDI-config pattern)
- [x] 2.2 Expose the handlers and a `subscribe('global-hotkey-pressed', …)` listener in `electron/preload.js`; add the matching type declarations

## 3. Renderer: accelerator conversion

- [x] 3.1 Create `app/utils/accelerator.ts` — convert `CartSlotKeyBinding` to an Electron accelerator string (`CmdOrCtrl+…`)
- [x] 3.2 Vitest unit tests for the conversion (modifiers, special keys, case handling)

## 4. Renderer: dispatch integration

- [x] 4.1 Extend `app/types/project.ts` with the optional per-binding global flags (`cartSlotGlobal`, `globalActionGlobal`); verify `migrateProject` / `schemaVersion` handling
- [x] 4.2 In `app/composables/useCartHotkeys.ts`: on project load and on any binding/flag/master-switch change, send the globally-flagged bindings to main via `set-global-hotkeys`
- [x] 4.3 Subscribe to `global-hotkey-pressed` and dispatch through the existing handlers (`triggerSlot`, `togglePlayStop`, `stopAllCues`, `setMasterGain`, `toggleLoop`)
- [x] 4.4 Suppress the DOM `handleKeydown` for bindings currently registered globally (no double-trigger); keep DOM handling for bindings whose registration failed
- [x] 4.5 Report text-input focus changes via `set-text-input-focus` (reuse `isTextEntryElement` from `app/utils/keyboard.ts`)
- [x] 4.6 Re-sync registration on project open/close and minimal-mode transitions

## 5. Settings persistence

- [x] 5.1 App-level master switch (default `false`), read on startup and applied after project load

## 6. Configuration UI

- [x] 6.1 `app/components/ControlConfigModal.vue` Keyboard tab: master "Enable global hotkeys" checkbox, per-binding "global" toggle in each binding row, registration-failure warnings, Wayland/platform note
- [x] 6.2 Add the new strings to `locales/en.json` (and `locales/it.json`, the complete locale)

## 7. Specs

- [x] 7.1 Spec deltas for this change: `specs/global-hotkeys/spec.md` (ADDED) and `specs/cart-hotkeys/spec.md` (MODIFIED) — created alongside this plan
- [ ] 7.2 On archive, merge the deltas into `openspec/specs/global-hotkeys/spec.md` and `openspec/specs/cart-hotkeys/spec.md`

## 8. Testing

- [x] 8.1 Unit: accelerator conversion, dispatch mapping, double-trigger suppression logic (`npm run test` — 382 tests pass, incl. new `tests/accelerator.test.ts` and `tests/global-hotkeys.test.ts`)
- [x] 8.2 `npm run typecheck` passes; `npm run build` succeeds
- [ ] 8.3 Manual Windows: unfocused trigger works; focused press fires exactly once; text-input suppression works; registration conflict (bind a key held by another app) shows a warning and falls back to in-app; no leftover hotkeys after quit
- [ ] 8.4 Manual macOS and Linux/X11: same checklist; verify the Wayland warning appears on Wayland sessions
- [ ] 8.5 Manual: master switch off (default) — verify zero behavior change vs. current release

## Verification notes (2026-12-23, Ubuntu on WSL2)

- Baseline validated before implementing: `npm ci`, `nuxt prepare` (generates `.nuxt/tsconfig.json`, required by tests/typecheck), Electron 42.0.1 binary installed manually (checksum-verified; the sandbox's intermittent network broke Node's fetch to GitHub, curl worked). Baseline: 340 tests, typecheck, build all green.
- Full app booted under WSLg against the Nuxt dev server; welcome screen rendered with all changes loaded; no main-process errors.
- IPC round-trip driven over CDP in the running app: config write/read, availability query, and `set-global-hotkeys` all responded correctly. WSLg reports as Wayland, so the availability guard correctly returned `{ available: false, reason: 'wayland' }` and refused registration — the guard is exercised for real, but successful OS-level registration could not be tested in this environment.
- Not verified here (needs real hardware): actual unfocused key capture on Windows/macOS/Linux-X11, double-trigger behavior with a focused window, text-input suppression end-to-end, and registration-conflict fallback. Items 8.3–8.5 remain open for that reason.

## Bugfix round 2 (2026-12-23, after Windows field test)

Field report: in-app hotkeys worked, unfocused global hotkeys never fired. Fixed three defects, each consistent with the symptom:

1. **Stuck text-input suppression flag** — the focusout handler reported the element *losing* focus, so alt-tabbing away from a CueBard text field left the main process believing a text input was focused forever, suppressing every global press. Now: focusin reports the gaining element, focusout re-evaluates `document.activeElement` one tick later, window blur reports false, window focus re-evaluates.
2. **Sync race** — the initial config load and the project-open watch could run concurrent syncs; a stale sync could clear fresh registrations. Syncs are now serialized through a module-level queue.
3. **`backgroundThrottling`** — set to `false` on the main window (Chromium default true can delay IPC to an unfocused renderer; the app's purpose is responding while unfocused).

Also added: a diagnostic log at `userData/global-hotkeys.log` (availability, every set-global-hotkeys call with input/result, presses and suppression reasons, config writes, focus-flag transitions), a `CUEBARD_ALLOW_GLOBAL_HOTKEYS=1` availability override (debug/escape hatch), and UI globes that show *actual* registration state (solid = registered, dashed = selected but not registered, red = failed) instead of just the intent flag.

Verified here: 383 tests + typecheck green; with the override, real `globalShortcut` registration succeeded under WSLg and the log captured the full flow via CDP. Windows retest pending; if it still fails, the log file (`%APPDATA%\cuebard\global-hotkeys.log`) discriminates between "never registered", "registered but suppressed", and "press dropped".

**Field outcome (Windows):** the round-1 build failed unfocused triggering, then worked after an app restart with no code change — confirming the failure was process-lifetime state (the stuck text-input suppression flag), not broken registration. The round-2 focus fix prevents the flag from latching; global hotkeys confirmed working unfocused on Windows.

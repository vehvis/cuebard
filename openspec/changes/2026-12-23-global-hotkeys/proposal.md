## Why

CueBard's keyboard hotkeys (cart slots, stop all, pause/resume, loop, volume) only work while the CueBard window has keyboard focus — they are DOM `keydown` listeners in the renderer (`app/composables/useCartHotkeys.ts`) plus application-menu accelerators (`electron/menu.js`). The original cart-slot-hotkeys design (`openspec/changes/archive/2026-05-11-cart-slot-hotkeys/design.md`) explicitly listed "Global OS-level hotkeys" as a non-goal.

During a live session the operator often works in another window (notes, a PDF, a video call) and cannot trigger cues or hit "stop all" without switching focus back to CueBard, which costs time and breaks flow. MIDI controllers and the HTTP remote-control API cover this today, but they require extra hardware or another device.

## What Changes

- Add an opt-in global hotkey feature built on Electron's built-in `globalShortcut` module — cross-platform (Windows, macOS, Linux/X11), no new npm dependency
- Master switch "Enable global hotkeys", stored as an app-level setting, **default OFF** — in-app-only behavior remains the default, so the existing non-goal is preserved unless the user explicitly opts in
- Per-binding opt-in: each cart slot binding and global action binding can individually be marked "global" (default off), so plain-letter bindings are never armed system-wide by accident
- The main process registers the enabled bindings via `globalShortcut`; presses are forwarded to the renderer over IPC and dispatched through the same action handlers as in-app hotkeys (single dispatch path — no double-trigger when the window is focused)
- Text-input suppression: while a text entry element is focused inside CueBard, global presses are ignored
- Configuration UI in the existing ControlConfigModal Keyboard tab, with registration-failure warnings and platform limitation notes
- New `global-hotkeys` spec; `cart-hotkeys` spec gains focus and single-dispatch requirements

## Capabilities

### New Capabilities

- `global-hotkeys`: OS-level hotkey registration via Electron `globalShortcut` — master switch, per-binding opt-in, IPC dispatch, text-input suppression, lifecycle management

### Modified Capabilities

- `cart-hotkeys`: clarify focus behavior and single-dispatch semantics when global hotkeys are enabled

## Impact

- `electron/` — new module `electron/lib/global-hotkeys.js`; new IPC handlers (registration, focus flag, config read/write); wiring in `electron/main.js`; preload subscription in `electron/preload.js`
- `app/` — new util `app/utils/accelerator.ts`; integration in `app/composables/useCartHotkeys.ts`; optional fields in `app/types/project.ts`; UI in `app/components/ControlConfigModal.vue`
- Project file gains optional per-binding flags (backward compatible; verify `migrateProject` / `schemaVersion` conventions)
- App-level settings file in `userData` (follows the MIDI config pattern in `electron/ipc/misc.js`)
- `locales/en.json` — new strings (other locales fall back to English)
- **No new npm dependencies**
- Risk: Linux Wayland sessions cannot register global shortcuts (Electron limitation) — detect the session type and show a warning; Windows, macOS, and Linux/X11 are fully supported

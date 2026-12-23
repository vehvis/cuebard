# global-hotkeys Delta Spec

## ADDED Requirements

### Requirement: Master switch, default off
The system SHALL provide an app-level "Enable global hotkeys" setting, persisted outside the project file, with a default value of off. When the setting is off, the system SHALL NOT register any OS-level hotkeys and hotkey behavior SHALL be identical to in-app-only operation.

#### Scenario: Fresh install has global hotkeys disabled
- **WHEN** the application starts with no saved setting
- **THEN** no global shortcuts are registered and in-app hotkeys behave as before

#### Scenario: User enables the master switch
- **WHEN** the user turns on "Enable global hotkeys"
- **THEN** the system registers the bindings that are individually marked as global

### Requirement: Per-binding opt-in
The system SHALL allow each cart slot binding and each global action binding to be individually marked as a global hotkey, with a default of not global. Only bindings marked global SHALL be registered with the operating system.

#### Scenario: Binding not marked global stays in-app only
- **WHEN** the master switch is on but a slot binding is not marked global
- **THEN** pressing that key triggers the slot only while the CueBard window is focused

#### Scenario: Binding marked global fires while unfocused
- **WHEN** the master switch is on and a slot binding is marked global and the CueBard window is not focused
- **THEN** pressing the key triggers the slot

### Requirement: Registration via the main process
The system SHALL register global hotkeys in the Electron main process using the `globalShortcut` module, after the app is ready and a project is loaded. Registration SHALL be refreshed when bindings, per-binding flags, or the master switch change.

#### Scenario: Registration failure is reported
- **WHEN** an accelerator cannot be registered because another application already holds it
- **THEN** the system reports the failure for that binding, keeps in-app handling for it, and shows a warning in the configuration UI

### Requirement: Single dispatch through renderer action handlers
The system SHALL forward global hotkey presses from the main process to the renderer over IPC and dispatch them through the same action handlers used by in-app hotkeys. A binding registered globally SHALL trigger exactly once per key press, regardless of whether the CueBard window is focused.

#### Scenario: Focused window does not double-trigger
- **WHEN** a binding is registered globally and the CueBard window is focused and the user presses the key once
- **THEN** the action runs exactly once

### Requirement: Text-input suppression
The system SHALL ignore global hotkey presses while a text entry element is focused inside CueBard (a `textarea`, a `select`, a `[contenteditable]` element, or a text-type `input`).

#### Scenario: Typing in a cue name does not trigger slots
- **WHEN** a text input is focused in CueBard and the user types a character bound to a global hotkey
- **THEN** the bound action does not run

#### Scenario: Presses resume after leaving the text input
- **WHEN** focus moves from a text input to a non-text element
- **THEN** global hotkey presses are honored again

### Requirement: Lifecycle cleanup
The system SHALL unregister all global shortcuts when the application quits, when the master switch is turned off, and when a project is closed.

#### Scenario: No leftover hotkeys after quit
- **WHEN** the application exits
- **THEN** no global shortcuts registered by CueBard remain active in the operating system

### Requirement: Platform support and limitation reporting
The system SHALL support global hotkeys on Windows, macOS, and Linux/X11. On Linux Wayland sessions, where Electron cannot register global shortcuts, the system SHALL inform the user in the configuration UI that global hotkeys are unavailable.

#### Scenario: Wayland session shows a warning
- **WHEN** the application runs on a Linux Wayland session and the user opens the global hotkeys configuration
- **THEN** the UI displays a notice that global hotkeys are not available on Wayland

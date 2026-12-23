# cart-hotkeys Delta Spec

## MODIFIED Requirements

### Requirement: Hotkey scope
The system SHALL trigger cart slot and global action hotkeys only while the CueBard window has keyboard focus, unless the binding is registered as a global hotkey (see the `global-hotkeys` spec). A binding registered globally SHALL trigger exactly once per key press regardless of window focus.

#### Scenario: In-app binding does not fire when unfocused
- **WHEN** the master global-hotkeys switch is off and the CueBard window is not focused
- **THEN** pressing a bound key does not trigger the slot or action

#### Scenario: Globally registered binding fires once when focused
- **WHEN** a binding is registered globally and the CueBard window is focused and the user presses the key once
- **THEN** the action runs exactly once (no double-trigger from the DOM listener and the global shortcut)

#### Scenario: Failed global registration falls back to in-app
- **WHEN** a binding is marked global but its registration failed and the CueBard window is focused
- **THEN** pressing the key triggers the action via the in-app DOM listener

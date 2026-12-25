# multiple-carts Delta Spec

## ADDED Requirements

### Requirement: Multiple named carts

A project SHALL support multiple carts. Each cart SHALL have a stable unique id, a user-editable name, and its own set of 16 slot assignments (`CartItem[]`, slots 0-15). Cart slot assignments SHALL be independent per cart: assigning, clearing, or reordering a slot in one cart SHALL NOT affect any other cart.

#### Scenario: Project with several carts

- **WHEN** a project has three carts with different slot assignments
- **THEN** each cart renders its own 16 slots and changes to one cart leave the others untouched

### Requirement: Cart management

The system SHALL allow the user to create, rename, reorder, and delete carts from the cart panel. Reordering SHALL change the cart order used by next/previous-cart switching. Deleting a cart SHALL require confirmation when the cart has assigned slots, and SHALL NOT be possible when it is the last remaining cart.

#### Scenario: Create a cart

- **WHEN** the user clicks the add-cart button in the cart panel
- **THEN** a new empty cart is appended, becomes the active cart, and its name is editable

#### Scenario: Rename a cart

- **WHEN** the user renames a cart to "Act 2"
- **THEN** the tab label updates and the name persists in the project file

#### Scenario: Reorder carts

- **WHEN** the user drags the third cart tab to the first position
- **THEN** the cart order changes and next/previous-cart switching follows the new order

#### Scenario: Delete the last cart is refused

- **WHEN** the user attempts to delete the only remaining cart
- **THEN** the deletion is refused and the cart remains

#### Scenario: Delete a non-empty cart

- **WHEN** the user deletes a cart that has assigned slots
- **THEN** a confirmation dialog is shown before the cart is removed

### Requirement: Active cart

Exactly one cart SHALL be active at any time. The active cart SHALL be persisted in the project file (`activeCartId`) and restored when the project is reopened. Switching the active cart SHALL NOT stop or otherwise affect cues that are already playing.

#### Scenario: Active cart restored on reopen

- **WHEN** a project is saved with cart "Act 2" active and reopened
- **THEN** "Act 2" is the active cart

#### Scenario: Switching carts keeps playback running

- **WHEN** a cue triggered from cart A is playing and the user switches to cart B
- **THEN** the cue keeps playing and cart B's slots are shown

### Requirement: Shared control configuration

Key bindings (`cartSlotKeys`, `globalKeyBindings`) SHALL be project-level and MIDI bindings app-level, shared by all carts. The binding for slot N SHALL trigger slot N of the active cart, identically for keyboard hotkeys, OS-level global hotkeys, and MIDI `trigger-slot-N` actions. No per-cart copy of the configuration SHALL exist.

#### Scenario: Same key fires different carts' slots

- **WHEN** key "1" is bound to slot 1 and the user switches from cart A to cart B and presses "1"
- **THEN** slot 1 of cart B is triggered (not cart A's)

#### Scenario: MIDI slot trigger follows the active cart

- **WHEN** a MIDI binding for `trigger-slot-3` exists and the active cart is switched
- **THEN** the next MIDI press triggers slot 3 of the newly active cart

### Requirement: Cart switching actions

The system SHALL provide next-cart and previous-cart actions, each bindable to a keyboard key (project-level `globalKeyBindings`, defaults Ctrl+ArrowRight and Ctrl+ArrowLeft) and to a MIDI control. Both SHALL be configurable in the control config UI, subject to the same conflict detection as other bindings, and eligible for OS-level global hotkey opt-in. Switching SHALL wrap around at the ends of the cart order. Held keys SHALL NOT auto-repeat the switch.

#### Scenario: Next cart wraps around

- **WHEN** the last cart is active and the user presses the next-cart binding
- **THEN** the first cart becomes active

#### Scenario: Previous cart via MIDI

- **WHEN** a MIDI control is bound to previous-cart and the user triggers it
- **THEN** the previous cart in the order becomes active

#### Scenario: Cart switching bound as a global hotkey

- **WHEN** the next-cart binding is opted in as an OS-level global hotkey and the CueBard window is unfocused
- **THEN** pressing the key switches to the next cart exactly once

### Requirement: Cart-only items form a shared pool

Cart-only audio items SHALL be stored once per project (uuid-keyed pool) and MAY be referenced by slots in multiple carts. Removing a cue from a slot SHALL only remove that slot assignment; the cart-only item SHALL be deleted only when no slot in any cart references it. Deleting a cart SHALL garbage-collect cart-only items that no remaining cart references, after confirmation.

#### Scenario: Cue shared across carts survives slot removal

- **WHEN** a cart-only cue is assigned to a slot in cart A and a slot in cart B, and the user removes it from cart A's slot
- **THEN** the cue remains assigned in cart B and is not deleted from the pool

#### Scenario: Deleting a cart collects orphaned cart-only cues

- **WHEN** the user deletes a cart and a cart-only cue was referenced only by that cart
- **THEN** after confirmation the cue is removed from the pool; cues referenced by other carts are kept

### Requirement: Migration of single-cart projects

When a project file with schema version 5 (single top-level `cartItems` array) is opened, the system SHALL migrate it to schema version 6 by wrapping the existing assignments into one cart, preserving every slot assignment, and making that cart active. The migration SHALL be idempotent.

#### Scenario: Existing project keeps its cart

- **WHEN** a v5 project with cues in slots 1, 5, and 9 is opened
- **THEN** it has one cart containing exactly those assignments, and that cart is active

### Requirement: Minimal view shows and switches the active cart

The minimal workspace SHALL render the active cart's slots (via the shared slot resolution) and SHALL display the active cart's name with previous/next cart controls operable by mouse or touch. Cart management (create/rename/reorder/delete) SHALL remain available only in the full workspace. Next/previous-cart key bindings and MIDI actions SHALL work in the minimal view like all cart hotkeys.

#### Scenario: Minimal view follows the active cart

- **WHEN** the user switches the active cart while in the minimal view (key binding, MIDI, or the on-screen chevrons)
- **THEN** the minimal grid immediately shows the newly active cart's slots and its name

#### Scenario: Minimal view indicates the active cart

- **WHEN** the minimal view is shown
- **THEN** the active cart's name is visible next to the cart grid

### Requirement: Cart persistence

Carts, their names, their order, their slot assignments, and the active cart id SHALL be saved in the project file and restored on open.

#### Scenario: Carts persist across sessions

- **WHEN** a project with three named, reordered carts is saved and reopened
- **THEN** all three carts are restored with their names, order, assignments, and the previously active cart

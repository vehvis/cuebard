# cart-hotkeys Delta Spec

## MODIFIED Requirements

### Requirement: Hotkey triggers mirror click behavior

The system SHALL trigger a cart slot via hotkey identically to clicking the slot — play if stopped, and respect the slot's configured playback mode if already playing. The slot SHALL be resolved against the **active cart** (see the `multiple-carts` spec): the binding for slot N fires slot N of whichever cart is currently active.

#### Scenario: Hotkey plays a stopped slot in the active cart

- **WHEN** the user presses a bound hotkey for a slot that is stopped and loaded in the active cart
- **THEN** the slot begins playback

#### Scenario: Same binding fires the newly active cart's slot

- **WHEN** the user switches the active cart and presses a slot binding
- **THEN** the slot with that number in the newly active cart is triggered

## ADDED Requirements

### Requirement: Next/previous cart key bindings

The system SHALL provide `next-cart` and `prev-cart` global actions with configurable key bindings stored in the project-level `globalKeyBindings` (shared by all carts). Default bindings SHALL be Ctrl+ArrowRight (next) and Ctrl+ArrowLeft (previous). The actions SHALL wrap around at the ends of the cart order, SHALL be subject to the same conflict detection and reserved-combo protection as other bindings, SHALL be listable in the keyboard config tab, and SHALL be eligible for OS-level global hotkey opt-in like other global actions. Held keys SHALL NOT auto-repeat the switch.

#### Scenario: Default next-cart binding switches cart

- **WHEN** more than one cart exists and the user presses Ctrl+ArrowRight with no text input focused
- **THEN** the next cart in the order becomes active (wrapping from last to first)

#### Scenario: Conflict with a slot binding is detected

- **WHEN** the user tries to bind a cart slot to the same combo as the next-cart action
- **THEN** the system displays a conflict warning identifying the existing assignment

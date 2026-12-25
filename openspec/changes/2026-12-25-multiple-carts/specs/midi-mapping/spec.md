# midi-mapping Delta Spec

## MODIFIED Requirements

### Requirement: MIDI bindings trigger actions

The system SHALL dispatch a configured MIDI binding to its action. `trigger-slot-N` actions SHALL resolve slot N against the **active cart** (see the `multiple-carts` spec): after the active cart changes, the same MIDI control fires the same slot number in the newly active cart.

#### Scenario: Slot trigger follows the active cart

- **WHEN** a MIDI control is bound to `trigger-slot-3` and the user switches the active cart
- **THEN** the next press of that control triggers slot 3 of the newly active cart

## ADDED Requirements

### Requirement: Next/previous cart MIDI actions

The system SHALL provide `next-cart` and `prev-cart` MIDI action ids, listed in the MIDI config UI under a "Carts" category and bindable via MIDI Learn like other discrete actions. Triggering them SHALL switch the active cart, wrapping around at the ends of the cart order.

#### Scenario: MIDI switches to the next cart

- **WHEN** a MIDI control is bound to `next-cart` and the user triggers it
- **THEN** the next cart in the order becomes active (wrapping from last to first)

# remote-control-api Delta Spec

## ADDED Requirements

### Requirement: Cart slot indices resolve against the active cart

Cart slot addressing uses the index form `[-1, slot]`. When the HTTP API
(`/api/trigger/index/:index`) or the `trigger-item` IPC message carries a
cart index, the system SHALL resolve it against the **active cart** (see the
`multiple-carts` spec): `[-1, 3]` triggers slot 3 of whichever cart is
currently active. (Verification task 6.1: confirm whether cart indices
resolve at all today — `findItemByIndex` does not special-case `-1` — and
fix as part of this change if broken.)

#### Scenario: API triggers a slot in the active cart

- **WHEN** the active cart is cart B and the API receives `/api/trigger/index/-1/3`
- **THEN** slot 3 of cart B is triggered

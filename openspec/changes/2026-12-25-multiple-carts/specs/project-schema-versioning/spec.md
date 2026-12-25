# project-schema-versioning Delta Spec

## ADDED Requirements

### Requirement: Schema version 6 introduces multiple carts

Schema version 6 SHALL replace the top-level `cartItems` array with `carts: Cart[]` (`{ id, name, items }` per cart) plus `activeCartId`. The v5→v6 migration SHALL wrap the existing `cartItems` into a single cart, preserve every slot assignment, set that cart active, remove the `cartItems` field, and be idempotent. Load-time normalization SHALL guarantee a non-empty `carts` array and an `activeCartId` that references an existing cart.

#### Scenario: v5 file migrates to v6

- **GIVEN** a `.liveplay` file with `schemaVersion: 5` and a populated `cartItems` array
- **WHEN** the file is opened
- **THEN** the project has one cart containing all previous assignments, that cart is active, and `schemaVersion` is 6

#### Scenario: Migration is idempotent

- **GIVEN** a file already at `schemaVersion: 6` with `carts`
- **WHEN** migrations run
- **THEN** the `carts` array and `activeCartId` are unchanged

#### Scenario: Project with no carts is normalized

- **GIVEN** a project whose `carts` array is missing or empty
- **WHEN** the project is loaded
- **THEN** normalization creates one empty cart and points `activeCartId` at it

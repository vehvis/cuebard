# Multiple preset carts — proposal

## Why

The cart is CueBard's instant-fire surface: 16 slots, one cue each, triggered by
key, MIDI, or click. Today a project has exactly one cart
(`Project.cartItems`, `app/types/project.ts`). A live show rarely fits in 16
slots — operators want one page per scene, act, or sound-effect category, and
to flip between pages mid-show without stopping playback or reaching for the
mouse.

## What Changes

- A project gains **multiple named carts** ("presets"), each with its own 16
  slot assignments. The cart panel header gains a tab bar to switch between
  them.
- Carts can be **created, renamed, reordered (drag), and deleted** from that
  tab bar.
- **All carts share one key/MIDI configuration.** The existing project-level
  `cartSlotKeys` / `globalKeyBindings` and the app-level `midi-config.json`
  are unchanged: binding for slot N fires slot N of whichever cart is
  *active*. No per-cart config duplication.
- New configurable **next-cart / previous-cart** actions, available as
  keyboard bindings (project-level `globalKeyBindings`), MIDI actions, and
  opt-in OS-level global hotkeys via the existing `globalActionGlobal`
  mechanism.
- Schema **v5 → v6** migration wraps the existing single cart into the first
  preset, preserving all slot assignments; the previously active cart is
  restored on reopen.

## Capabilities

### New Capabilities

- `multiple-carts`: named cart presets — create/rename/reorder/delete,
  active-cart switching, shared control configuration, persistence, migration

### Modified Capabilities

- `cart-hotkeys`: slot bindings resolve against the active cart; new
  next/prev-cart global actions with default bindings
- `midi-mapping`: `trigger-slot-N` resolves against the active cart; new
  `next-cart` / `prev-cart` MIDI actions
- `project-schema-versioning`: schema v6 and the v5→v6 migration
- `remote-control-api`: verify/define how cart slot indices `[-1, slot]`
  resolve now that several carts exist (expected: against the active cart)

## Impact

- `app/types/project.ts` — `Cart` interface, `Project.carts`,
  `Project.activeCartId`, new `GlobalActionId`s, default bindings
- `app/utils/migrations.ts` — v5→v6 migration, `normalizeProject` update
- `app/composables/useProject.ts` — new-project shape, open/save handling
- New `app/composables/useCarts.ts` — active-cart state and all cart
  mutations (single write path; `CartSlot.vue` stops mutating
  `project.cartItems` directly)
- `app/composables/useCartItems.ts` — `getCartItem(slot)` resolves via the
  active cart; cart-only item pool becomes reference-aware
- `app/composables/useCartHotkeys.ts` — active-cart dispatch, next/prev
  actions, conflict checks
- `app/composables/useMidiController.ts`, `app/types/ipc.ts` — active-cart
  dispatch, new MIDI action ids
- `app/components/CartPlayer.vue` — cart tab bar; new
  `app/components/CartTabs.vue`; `CartSlot.vue` mutations move to
  `useCarts`; `ControlConfigModal.vue` — new action rows;
  `MinimalWorkspace.vue` — active-cart name + prev/next controls
- `app/composables/useStateViewer.ts` — serialize carts
- `locales/en.json`, `locales/it.json` — new strings
- `tests/` — migrations, cart utils, `useCarts` unit tests
- `electron/` — no changes expected (MIDI config and global-hotkey
  registration are driven from the renderer with existing IPC)
- **No new npm dependencies**

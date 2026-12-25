# Multiple preset carts — tasks

Implementation status: all items done on branch `feat/multiple-carts`
(2026-12-25). Verification: 410 tests pass, `npm run typecheck` clean,
`npm run build` succeeds. Manual/field verification (8.3–8.5) still open.

## 1. Schema, types, migration

- [x] 1.1 `app/types/project.ts`: `Cart` interface; `Project.carts` + `activeCartId` replace `cartItems`; `'next-cart' | 'prev-cart'` added to `GlobalActionId` with Ctrl+ArrowRight/Left defaults
- [x] 1.2 `app/utils/migrations.ts`: `migrateV5ToV6` (wraps `cartItems` into one cart, sets `activeCartId`, deletes `cartItems`; idempotent); `normalizeProject` guarantees non-empty `carts` and a valid `activeCartId`
- [x] 1.3 `app/composables/useProject.ts`: `createNewProject` creates one empty cart + `activeCartId`
- [x] 1.4 `app/types/ipc.ts`: `'next-cart' | 'prev-cart'` added to `MidiActionId`
- [x] 1.5 Migration tests in `tests/migrations.test.ts` (wrap, empty cartItems, idempotency, normalize repair)

## 2. `useCarts` composable — single write path

- [x] 2.1 `app/composables/useCarts.ts` created; pure helpers live in `app/utils/cart.ts` (`findActiveCart`, `neighborCartIndex`, `movedItem`, `assignSlotItems`, `clearSlotItems`, `moveSlotItems`, `orphanedCartOnlyUuids`)
- [x] 2.2 `getCartItem(slot)` moved to `useCarts`, resolving via the active cart
- [x] 2.3 Cart-only removal is reference-aware (`clearSlot`, `deleteCart` + `orphanedCartOnlyItems` for the confirm dialog)
- [x] 2.4 `CartSlot.vue` import/delete/drag-reorder/drop all go through `useCarts`
- [x] 2.5 Unit tests in `tests/cart.test.ts` for all pure helpers

## 3. Hotkeys

- [x] 3.1 `useCartHotkeys.ts`: slot dispatch via `useCarts.getCartItem` (active cart); next/prev handling in `handleKeydown` and `dispatchGlobalPress`
- [x] 3.2 New actions in `GLOBAL_ACTIONS` (category "Carts"); conflict detection is data-driven off `GLOBAL_ACTIONS` in `ControlConfigModal`, so the new actions are covered automatically; slot bindings yield to same-combo slot hotkeys at runtime, like volume
- [x] 3.3 OS-level opt-in works via existing `globalActionGlobal` flags (`action:next-cart` / `action:prev-cart`); `bindingToAccelerator` already maps arrows
- [x] 3.4 Covered by i18n label-parity test and existing suites; `formatKeyLabel` renders arrows as → ← ↑ ↓

## 4. MIDI

- [x] 4.1 `useMidiController.ts`: `trigger-slot-N` via active cart; `next-cart` / `prev-cart` in `MIDI_ACTIONS` (category "Carts") and `dispatchDiscrete`
- [x] 4.2 Covered by i18n label-parity test (dispatch itself is thin wiring over `useCarts`)

## 5. UI

- [x] 5.1 `app/components/CartTabs.vue`: tabs (click switch, double-click inline rename, drag reorder), "+" create, delete with confirmation naming orphaned cart-only cues; last cart cannot be deleted; tab bar scrolls horizontally (no cap)
- [x] 5.2 `CartPlayer.vue` renders `CartTabs` between header and grid
- [x] 5.3 `ControlConfigModal.vue` needed no changes — Keyboard/MIDI tabs are data-driven off `GLOBAL_ACTIONS`/`MIDI_ACTIONS`
- [x] 5.4 `useStateViewer.ts`: carts + activeCartId ride along in the project serialization automatically; renamed the misleading standalone `cartItems` key to `cartOnlyItems`
- [x] 5.5 `locales/en.json` + `locales/it.json`: new strings (cart tabs, confirm dialog, action labels, minimal bar); i18n parity tests pass
- [x] 5.6 `MinimalWorkspace.vue`: compact bar above the grid with active cart name + prev/next chevrons

## 6. Remote-control API

- [x] 6.1 Verified broken before: `parseIndexPath` rejected `-1` (400) and `findItemByIndex` could not traverse a `-1` root. Fixed both: `electron/lib/http-guards.js` accepts a leading `-1` cart root (only as head, slot required); `useProject.findItemByIndex` resolves `[-1, slot]` against the active cart. Note this in the PR.
- [x] 6.2 Tests: `tests/http-guards.test.ts` (cart root parsing) and `tests/api-server.test.ts` (`-1,3` → `trigger-item` with `[-1, 3]`)

## 7. Specs

- [x] 7.1 Spec deltas created alongside the plan: `specs/multiple-carts/spec.md` (ADDED), `specs/cart-hotkeys/spec.md`, `specs/midi-mapping/spec.md`, `specs/project-schema-versioning/spec.md`, `specs/remote-control-api/spec.md` (all MODIFIED/ADDED)
- [ ] 7.2 On archive, merge deltas into `openspec/specs/`

## 8. Verification

- [x] 8.1 `npm run test` — 410 tests pass (35 files)
- [x] 8.2 `npm run typecheck` clean; `npm run build` succeeds
- [ ] 8.3 Manual: open a pre-v6 project — single cart "Cart 1" with all slots intact; create/rename/reorder/delete carts; switch carts via tab, key binding, and MIDI; cues keep playing across switches; slot key labels unchanged and fire the active cart's slot
- [ ] 8.4 Manual: delete a cart whose cart-only cues are referenced elsewhere — references survive; unreferenced ones are collected after confirmation
- [ ] 8.5 Manual: OS-level global hotkey opt-in for next/prev cart (Windows + one other platform); remote API `GET /api/trigger/index/-1,3` fires the active cart's slot 3

## Implementation notes (deviations from the plan)

- Cart auto-names ("Cart N") are literal strings, not localized — same accepted trade-off as the migration default (D8); names are user-editable data.
- `moveSlotItems` also refreshes `CartItem.index` on simple moves; the old `CartSlot.vue` code left it stale (latent bug for API triggering).
- `ControlConfigModal.vue` required zero changes; conflict detection for the new actions comes free from its data-driven design.

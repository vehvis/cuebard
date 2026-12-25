# Multiple preset carts — design

## Context

Today a project has one cart: `Project.cartItems: CartItem[]` (16 slots,
`app/types/project.ts`). Everything reads and mutates that array directly —
`useCartItems.getCartItem()` (`app/composables/useCartItems.ts:17`),
`CartSlot.vue` (import, delete, drag-reorder, drop), `useCartHotkeys.ts`
(slot dispatch), `useMidiController.ts` (`trigger-slot-N` dispatch). Key
bindings (`cartSlotKeys`, `globalKeyBindings`) are project-level; MIDI
bindings are app-level (`midi-config.json` via `electron/ipc/misc.js`).
Schema version is 5 (`app/utils/migrations.ts`).

## Decisions

### D1: Data model — `carts[]` + `activeCartId`, schema v6

```ts
interface Cart {
  id: string;        // uuid, stable across renames/reorders
  name: string;
  items: CartItem[]; // slot assignments for this cart (slot 0-15)
}

interface Project {
  // ...existing fields...
  carts: Cart[];
  activeCartId: string;
  // cartItems removed at v6
  // cartSlotKeys / cartSlotGlobal / globalKeyBindings / globalActionGlobal
  // unchanged: project-level, shared by all carts (D2)
}
```

The top-level `cartItems` field is **removed** at v6, not kept as a
compatibility shim. This is safe because `checkSchemaCompat`
(`app/utils/migrations.ts`) already refuses files newer than the running
build, so an old build can never open a v6 file and silently drop `carts`.

`CartItem` itself is unchanged (`slot`, `itemUuid`, `index: [-1, slot]`).

Alternatives considered and rejected:
- Per-cart key mappings: explicitly out of scope — the user asked for one
  shared configuration.
- Keeping `cartItems` as "cart 0" plus `extraCarts[]`: two shapes for the
  same concept; every reader would need to special-case the first cart.

### D2: Shared key/MIDI configuration — resolve slot N against the active cart

No config moves and nothing is duplicated. `cartSlotKeys`,
`globalKeyBindings`, `cartSlotGlobal`, `globalActionGlobal` stay
project-level; `midi-config.json` stays app-level. Dispatch changes only in
*which cart's* slot N they fire:

- Keyboard: `useCartHotkeys.triggerSlot(slot)` → `getCartItem(slot)` reads
  the **active** cart.
- MIDI: `trigger-slot-N` → same resolution.
- OS-level global hotkeys: unchanged ids (`slot:N`, `action:<id>`); the
  renderer dispatch already goes through the same handlers.

This is what makes "every cart has the same key/midi configuration" true by
construction rather than by copying config per cart.

### D3: Active cart is persisted; switching never stops playback

`activeCartId` is saved in the project file, so reopening a project restores
the cart the operator was on. Switching carts is a pure view/dispatch change:
cues already playing keep playing (they live in `useAudioEngine.activeCues`
keyed by item uuid, independent of carts). A slot shows its playing state
whenever its item's uuid is in `activeCues` — this works across carts
naturally because items are shared by uuid (D5).

### D4: Next/prev cart actions

- New `GlobalActionId`s: `'next-cart'` and `'prev-cart'`, stored in the
  project-level `globalKeyBindings` (shared across carts, per D2), with
  defaults **Ctrl+ArrowRight** (next) and **Ctrl+ArrowLeft** (prev). Both
  arrows are currently unused by hotkeys and menu accelerators
  (`electron/menu.js` uses Ctrl+letters, F11, CmdOrCtrl+Shift+D).
- New `MidiActionId`s: `'next-cart'` / `'prev-cart'`, listed in
  `MIDI_ACTIONS` under a "Carts" category in `ControlConfigModal`.
- Both are ordinary global actions: configurable in the Keyboard/MIDI tabs,
  subject to the same conflict detection, and eligible for OS-level global
  hotkey opt-in via the existing `globalActionGlobal` flags
  (`action:next-cart` / `action:prev-cart` ids) — no main-process changes.
- **Wrap-around** (confirmed): next from the last cart goes to the first,
  prev from the first goes to the last.
- Like all non-volume actions, held keys do not auto-repeat.

### D5: Cart-only items are a shared, reference-counted pool

`cartOnlyItems` stays a project-level uuid-keyed pool (in-memory Map +
persisted array, as today). With multiple carts the same cart-only cue can
be referenced by several slots across several carts, so removal must become
reference-aware:

- Removing a cue from a slot (today `CartSlot.vue` `handleDelete` deletes
  the cart-only item unconditionally) must only drop the *slot assignment*;
  the cart-only item is deleted only when no slot in any cart references it.
- Deleting a cart garbage-collects cart-only items that no remaining cart
  references, after a confirmation dialog that names the affected cues.
  Playlist items are never touched (they live in `project.items`).

### D6: Single write path — new `useCarts` composable

All cart reads/mutations move behind a new `app/composables/useCarts.ts`:

- `activeCart` (computed), `setActiveCart(id)`, `nextCart()`, `prevCart()`
- `addCart(name?)`, `renameCart(id, name)`, `deleteCart(id)`,
  `moveCart(fromIndex, toIndex)`
- `assignSlot(slot, itemUuid)`, `clearSlot(slot)`, `moveSlot(from, to)`
  (reusing `planCartPush` from `app/utils/cart.ts`)
- `getCartItem(slot)` moves here (or `useCartItems` delegates to it)

`CartSlot.vue`, `useCartHotkeys.ts`, `useMidiController.ts` and
`useStateViewer.ts` stop touching `project.cartItems` / `cart.items`
directly. This is the largest refactor of the change and the main regression
risk; it is what makes the feature correct rather than bolted on.

### D7: UI — tab bar in the cart panel header

`CartPlayer.vue` gains a `CartTabs.vue` bar between the header and the grid:

- One tab per cart showing its name; active tab highlighted; click switches.
- "+" button creates a cart (auto-named "Cart N", immediately editable).
- Double-click a tab renames inline; drag a tab reorders; a delete button
  (per tab, or on the active tab) deletes with confirmation when non-empty.
- The existing columns slider and Keys&MIDI button stay in the header.
- Next/prev-cart key bindings work in every workspace view, like all cart
  hotkeys today (mounted from `app.vue` via `useControlSurfaces`).
- **No hard cap** on cart count (confirmed); the tab bar scrolls
  horizontally when the tabs overflow.

### D8: Migration v5 → v6

`migrateV5ToV6` (idempotent, per `app/utils/migrations.ts` conventions):

- If `project.carts` already exists: no-op.
- Otherwise create one cart `{ id: uuid, name: 'Cart 1', items: project.cartItems ?? [] }`,
  set `project.carts = [that]`, `project.activeCartId = that.id`, and delete
  `project.cartItems`.
- `normalizeProject` drops its `cartItems` default and instead ensures
  `carts` is a non-empty array (a project with zero carts gets one empty
  "Cart 1") and `activeCartId` points at an existing cart.
- `createNewProject` creates one empty cart and sets `activeCartId`.
- The migrated name 'Cart 1' is stored as a literal string; migrations run
  without locale context, so it is not localized (noted, accepted).

### D9: Remote-control API and state viewer

- Cart slot addressing uses `index: [-1, slot]`. `findItemByIndex`
  (`app/composables/useProject.ts:508`) currently does not special-case
  `-1`, so remote triggering of cart slots by index appears unsupported
  today. This change must define the behavior: `[-1, slot]` SHALL resolve
  against the **active** cart. Verify current behavior first; if it is
  already broken, fix it as part of this change and note it in the PR.
- `useStateViewer.ts` serializes `cartOnlyItems`; extend the payload to
  include `carts` and `activeCartId` so the state viewer shows the full
  picture.

### D10: Minimal view — active-cart indicator and switcher

`MinimalWorkspace.vue` renders its own compact cart grid but reads through
the shared `getCartItem(slot)` / `triggerSlot(slot)` composables, so it
automatically shows and fires the active cart once D2/D6 land — no grid
changes needed. What it lacks is any cart UI: no tab bar, no indication of
which cart is active, no mouse/touch way to switch. Minimal mode is exactly
where an operator is most likely to be away from the full workspace, so:

- The minimal cart area gains a compact bar above the grid showing the
  **active cart's name** plus **prev/next chevron buttons** (click/tap
  switches cart, same wrap-around as the key bindings).
- Cart *management* (create/rename/reorder/delete) stays in the full
  workspace only — minimal mode is for operating, not editing.
- Next/prev key bindings and MIDI actions work in minimal mode like all
  cart hotkeys today (mounted app-wide via `useControlSurfaces`); the
  `cart-hotkeys` spec already requires hotkeys in every workspace view.

## Decision status

All decisions D1–D10 confirmed by the user on 2026-12-25, including the
formerly open points: wrap-around switching (D4), Ctrl+ArrowRight/Left
defaults (D4), garbage-collection of orphaned cart-only cues on cart delete
after confirmation (D5), and no cart-count cap with a scrolling tab bar
(D7). Revisit only if field use demands it.

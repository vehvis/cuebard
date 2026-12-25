// Cart grid rules.

import type { Cart, CartItem } from '~/types/project';

// Number of slots in the cart grid (CartPlayer renders exactly these).
export const CART_SLOT_COUNT = 16;

// Plans a "push" drop onto an occupied slot: the contiguous run of occupied
// slots starting at `targetSlot` moves up by one, stopping at the first empty
// slot; later slots stay put. Returns old slot -> new slot for every cue that
// moves, or null when the run reaches the last slot (no room: refuse the
// drop). `occupiedSlots` must not include the dragged cue's own slot.
export function planCartPush(
  occupiedSlots: number[],
  targetSlot: number,
  slotCount = CART_SLOT_COUNT,
): Map<number, number> | null {
  const occupied = new Set(occupiedSlots);
  const moves = new Map<number, number>();
  let slot = targetSlot;
  while (occupied.has(slot)) {
    if (slot + 1 >= slotCount) return null;
    moves.set(slot, slot + 1);
    slot++;
  }
  return moves;
}

// --- Multiple carts (schema v6) ---

/** The active cart of a project, falling back to the first cart. */
export function findActiveCart(project: { carts: Cart[]; activeCartId: string } | null): Cart | null {
  if (!project || !Array.isArray(project.carts) || project.carts.length === 0) return null;
  return project.carts.find(c => c.id === project.activeCartId) ?? project.carts[0];
}

/**
 * Index of the cart to switch to, wrapping around at the ends.
 * `activeId` not found falls back to index 0 as the base.
 */
export function neighborCartIndex(carts: Cart[], activeId: string, direction: 1 | -1): number {
  if (carts.length === 0) return -1;
  const current = Math.max(0, carts.findIndex(c => c.id === activeId));
  return (current + direction + carts.length) % carts.length;
}

/** New array with the element at `from` moved to `to` (clamped). */
export function movedItem<T>(arr: T[], from: number, to: number): T[] {
  const next = arr.slice();
  if (from < 0 || from >= next.length) return next;
  const clampedTo = Math.max(0, Math.min(to, next.length - 1));
  const [item] = next.splice(from, 1);
  next.splice(clampedTo, 0, item);
  return next;
}

/** New slot-assignment array with `itemUuid` assigned to `slot` (replaces any existing assignment). */
export function assignSlotItems(items: CartItem[], slot: number, itemUuid: string): CartItem[] {
  const next = items.filter(ci => ci.slot !== slot);
  next.push({ slot, itemUuid, index: [-1, slot] });
  return next;
}

/** New slot-assignment array without the assignment at `slot`. */
export function clearSlotItems(items: CartItem[], slot: number): CartItem[] {
  return items.filter(ci => ci.slot !== slot);
}

/**
 * New slot-assignment array with the cue at `from` moved to `to`, using the
 * same push semantics as planCartPush when the target is occupied. Returns
 * null when the move is refused (no room to push) or the source is missing.
 */
export function moveSlotItems(
  items: CartItem[],
  from: number,
  to: number,
  slotCount = CART_SLOT_COUNT,
): CartItem[] | null {
  if (from === to) return items.slice();
  const source = items.find(ci => ci.slot === from);
  if (!source) return null;

  const targetOccupied = items.some(ci => ci.slot === to);
  if (!targetOccupied) {
    return items.map(ci => (ci.slot === from ? { ...ci, slot: to, index: [-1, to] } : ci));
  }

  const occupiedSlots = items.filter(ci => ci.slot !== from).map(ci => ci.slot);
  const moves = planCartPush(occupiedSlots, to, slotCount);
  if (!moves) return null;

  const next = items
    .filter(ci => ci.slot !== from)
    .map(ci => {
      const newSlot = moves.get(ci.slot);
      return newSlot === undefined ? ci : { ...ci, slot: newSlot, index: [-1, newSlot] };
    });
  next.push({ slot: to, itemUuid: source.itemUuid, index: [-1, to] });
  return next;
}

/**
 * UUIDs of cart-only items that would be orphaned by deleting `deletedCartId`:
 * referenced by that cart, by no other cart, and present in the given pool.
 */
export function orphanedCartOnlyUuids(
  carts: Cart[],
  deletedCartId: string,
  poolUuids: string[],
): string[] {
  const deleted = carts.find(c => c.id === deletedCartId);
  if (!deleted) return [];
  const referencedElsewhere = new Set(
    carts
      .filter(c => c.id !== deletedCartId)
      .flatMap(c => c.items.map(ci => ci.itemUuid)),
  );
  const pool = new Set(poolUuids);
  return deleted.items
    .map(ci => ci.itemUuid)
    .filter(uuid => pool.has(uuid) && !referencedElsewhere.has(uuid));
}

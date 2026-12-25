import { describe, it, expect } from 'vitest';
import {
  planCartPush,
  CART_SLOT_COUNT,
  findActiveCart,
  neighborCartIndex,
  movedItem,
  assignSlotItems,
  clearSlotItems,
  moveSlotItems,
  orphanedCartOnlyUuids,
} from '../app/utils/cart';

const entries = (m: Map<number, number> | null) => (m ? [...m.entries()] : m);

describe('planCartPush', () => {
  it('moves only the target cue when the next slot is empty', () => {
    // slots 3 and 5 occupied, 4 empty: pushing onto 3 moves 3 -> 4, 5 stays
    expect(entries(planCartPush([3, 5, 9], 3))).toEqual([[3, 4]]);
  });

  it('shifts the contiguous run and stops at the first gap', () => {
    expect(entries(planCartPush([2, 3, 4, 7], 2))).toEqual([[2, 3], [3, 4], [4, 5]]);
  });

  it('refuses when the run reaches the last slot', () => {
    expect(planCartPush([13, 14, 15], 13)).toBeNull();
    expect(planCartPush([15], 15)).toBeNull();
  });

  it('refuses a push into a completely full row', () => {
    const all = Array.from({ length: CART_SLOT_COUNT }, (_, i) => i);
    expect(planCartPush(all, 0)).toBeNull();
  });

  it('never returns a slot at or beyond the slot count', () => {
    for (let target = 0; target < CART_SLOT_COUNT; target++) {
      for (let runEnd = target; runEnd < CART_SLOT_COUNT; runEnd++) {
        const occupied = Array.from({ length: runEnd - target + 1 }, (_, i) => target + i);
        const plan = planCartPush(occupied, target);
        if (plan) for (const to of plan.values()) expect(to).toBeLessThan(CART_SLOT_COUNT);
      }
    }
  });

  it('returns an empty plan when the target is free', () => {
    expect(entries(planCartPush([1, 2], 5))).toEqual([]);
  });

  it('honours a custom slot count', () => {
    expect(planCartPush([2, 3], 2, 4)).toBeNull();
    expect(entries(planCartPush([2], 2, 4))).toEqual([[2, 3]]);
  });

  it('exports the grid size CartPlayer renders', () => {
    expect(CART_SLOT_COUNT).toBe(16);
  });
});

describe('findActiveCart', () => {
  const carts = [
    { id: 'c1', name: 'One', items: [] },
    { id: 'c2', name: 'Two', items: [] },
  ];

  it('returns the cart matching activeCartId', () => {
    expect(findActiveCart({ carts, activeCartId: 'c2' })?.id).toBe('c2');
  });

  it('falls back to the first cart when activeCartId is dangling', () => {
    expect(findActiveCart({ carts, activeCartId: 'nope' })?.id).toBe('c1');
  });

  it('returns null for null projects and empty cart lists', () => {
    expect(findActiveCart(null)).toBeNull();
    expect(findActiveCart({ carts: [], activeCartId: 'x' })).toBeNull();
  });
});

describe('neighborCartIndex', () => {
  const carts = [
    { id: 'c1', name: 'One', items: [] },
    { id: 'c2', name: 'Two', items: [] },
    { id: 'c3', name: 'Three', items: [] },
  ];

  it('moves forward and backward', () => {
    expect(neighborCartIndex(carts, 'c1', 1)).toBe(1);
    expect(neighborCartIndex(carts, 'c2', -1)).toBe(0);
  });

  it('wraps around at both ends', () => {
    expect(neighborCartIndex(carts, 'c3', 1)).toBe(0);
    expect(neighborCartIndex(carts, 'c1', -1)).toBe(2);
  });

  it('bases an unknown activeId on index 0', () => {
    expect(neighborCartIndex(carts, 'nope', 1)).toBe(1);
  });

  it('returns -1 for an empty cart list', () => {
    expect(neighborCartIndex([], 'c1', 1)).toBe(-1);
  });
});

describe('movedItem', () => {
  it('moves an element forward and backward', () => {
    expect(movedItem(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(movedItem(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
  });

  it('clamps the target and ignores a bad source', () => {
    expect(movedItem(['a', 'b'], 0, 99)).toEqual(['b', 'a']);
    expect(movedItem(['a', 'b'], 5, 0)).toEqual(['a', 'b']);
  });

  it('does not mutate the input array', () => {
    const input = ['a', 'b', 'c'];
    movedItem(input, 0, 1);
    expect(input).toEqual(['a', 'b', 'c']);
  });
});

describe('assignSlotItems / clearSlotItems', () => {
  it('assigns a slot with cart indexing', () => {
    expect(assignSlotItems([], 3, 'u1')).toEqual([{ slot: 3, itemUuid: 'u1', index: [-1, 3] }]);
  });

  it('replaces an existing assignment on the same slot', () => {
    const items = [{ slot: 3, itemUuid: 'old', index: [-1, 3] }];
    expect(assignSlotItems(items, 3, 'new')).toEqual([{ slot: 3, itemUuid: 'new', index: [-1, 3] }]);
  });

  it('clears only the target slot', () => {
    const items = [
      { slot: 1, itemUuid: 'a', index: [-1, 1] },
      { slot: 2, itemUuid: 'b', index: [-1, 2] },
    ];
    expect(clearSlotItems(items, 1)).toEqual([{ slot: 2, itemUuid: 'b', index: [-1, 2] }]);
  });
});

describe('moveSlotItems', () => {
  const item = (slot: number, uuid = `u${slot}`) => ({ slot, itemUuid: uuid, index: [-1, slot] });

  it('moves to an empty slot and updates the cart index', () => {
    const next = moveSlotItems([item(0), item(5)], 0, 3);
    expect(next).toEqual([{ slot: 3, itemUuid: 'u0', index: [-1, 3] }, item(5)]);
  });

  it('pushes the contiguous run when the target is occupied', () => {
    const next = moveSlotItems([item(0), item(2), item(3)], 0, 2);
    expect(next?.map(ci => [ci.slot, ci.itemUuid])).toEqual([
      [3, 'u2'],
      [4, 'u3'],
      [2, 'u0'],
    ]);
  });

  it('refuses when the push run reaches the last slot', () => {
    expect(moveSlotItems([item(0), item(15)], 0, 15)).toBeNull();
  });

  it('returns null when the source slot is empty', () => {
    expect(moveSlotItems([item(1)], 4, 2)).toBeNull();
  });

  it('is a no-op for same-slot moves', () => {
    const items = [item(2)];
    expect(moveSlotItems(items, 2, 2)).toEqual(items);
  });
});

describe('orphanedCartOnlyUuids', () => {
  const carts = [
    { id: 'c1', name: 'One', items: [{ slot: 0, itemUuid: 'shared', index: [-1, 0] }, { slot: 1, itemUuid: 'only-c1', index: [-1, 1] }, { slot: 2, itemUuid: 'playlist-item', index: [-1, 2] }] },
    { id: 'c2', name: 'Two', items: [{ slot: 0, itemUuid: 'shared', index: [-1, 0] }] },
  ];
  const pool = ['shared', 'only-c1'];

  it('returns cart-only uuids referenced solely by the deleted cart', () => {
    expect(orphanedCartOnlyUuids(carts, 'c1', pool)).toEqual(['only-c1']);
  });

  it('keeps cues shared with other carts and ignores non-pool uuids', () => {
    expect(orphanedCartOnlyUuids(carts, 'c1', pool)).not.toContain('shared');
    expect(orphanedCartOnlyUuids(carts, 'c1', pool)).not.toContain('playlist-item');
  });

  it('returns nothing for an unknown cart id', () => {
    expect(orphanedCartOnlyUuids(carts, 'nope', pool)).toEqual([]);
  });
});

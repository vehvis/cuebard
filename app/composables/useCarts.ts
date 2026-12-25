import { v4 as uuidv4 } from 'uuid';
import type { AudioItem, Cart } from '~/types/project';
import {
  assignSlotItems,
  clearSlotItems,
  findActiveCart,
  movedItem,
  moveSlotItems,
  neighborCartIndex,
  orphanedCartOnlyUuids,
} from '~/utils/cart';

/**
 * Multiple carts (schema v6): the single write path for everything cart
 * shaped. All readers (CartPlayer, CartSlot, MinimalWorkspace, hotkeys,
 * MIDI) resolve slots through here so every control surface fires the
 * active cart's slot N with the shared project-level key/MIDI config.
 */
export const useCarts = () => {
  const { currentProject, saveProject, findItemByUuid } = useProject();
  const { cartOnlyItems, getCartOnlyItem, removeCartOnlyItem } = useCartItems();

  const carts = computed<Cart[]>(() => currentProject.value?.carts ?? []);
  const activeCart = computed<Cart | null>(() => findActiveCart(currentProject.value));

  const setActiveCart = (id: string) => {
    const project = currentProject.value;
    if (!project || project.activeCartId === id) return;
    if (!project.carts.some(c => c.id === id)) return;
    project.activeCartId = id;
    saveProject();
  };

  // Wrap-around switching (confirmed decision D4).
  const switchCart = (direction: 1 | -1) => {
    const project = currentProject.value;
    if (!project || project.carts.length < 2) return;
    const idx = neighborCartIndex(project.carts, project.activeCartId, direction);
    if (idx < 0) return;
    project.activeCartId = project.carts[idx].id;
    saveProject();
  };
  const nextCart = () => switchCart(1);
  const prevCart = () => switchCart(-1);

  const addCart = (name?: string): Cart | null => {
    const project = currentProject.value;
    if (!project) return null;
    // Literal auto-name, like the migration default: cart names are
    // user-editable data, not locale strings.
    const cart: Cart = { id: uuidv4(), name: name ?? `Cart ${project.carts.length + 1}`, items: [] };
    project.carts.push(cart);
    project.activeCartId = cart.id;
    saveProject();
    return cart;
  };

  const renameCart = (id: string, name: string) => {
    const cart = currentProject.value?.carts.find(c => c.id === id);
    if (!cart || cart.name === name) return;
    cart.name = name;
    saveProject();
  };

  /**
   * Cart-only cues that deleting `cartId` would orphan (referenced by that
   * cart alone). The UI shows these in the delete confirmation (D5).
   */
  const orphanedCartOnlyItems = (cartId: string): AudioItem[] => {
    const project = currentProject.value;
    if (!project) return [];
    const uuids = orphanedCartOnlyUuids(project.carts, cartId, [...cartOnlyItems.value.keys()]);
    return uuids
      .map(uuid => cartOnlyItems.value.get(uuid))
      .filter((item): item is AudioItem => !!item);
  };

  /**
   * Delete a cart and garbage-collect the cart-only cues it alone
   * referenced. Refused when it is the last remaining cart. If the deleted
   * cart was active, the cart now at its position becomes active.
   */
  const deleteCart = (id: string): boolean => {
    const project = currentProject.value;
    if (!project || project.carts.length <= 1) return false;
    const idx = project.carts.findIndex(c => c.id === id);
    if (idx === -1) return false;

    const orphans = orphanedCartOnlyUuids(project.carts, id, [...cartOnlyItems.value.keys()]);
    project.carts.splice(idx, 1);
    for (const uuid of orphans) removeCartOnlyItem(uuid);
    if (project.activeCartId === id) {
      project.activeCartId = project.carts[Math.min(idx, project.carts.length - 1)].id;
    }
    saveProject();
    return true;
  };

  const moveCart = (from: number, to: number) => {
    const project = currentProject.value;
    if (!project) return;
    project.carts = movedItem(project.carts, from, to);
    saveProject();
  };

  /**
   * Resolve a slot of the active cart to its audio item: cart-only pool
   * first, then project (playlist) items — same order as the old
   * useCartItems.getCartItem.
   */
  const getCartItem = (slot: number): AudioItem | null => {
    const cart = activeCart.value;
    if (!cart) return null;
    const cartItem = cart.items.find(ci => ci.slot === slot);
    if (!cartItem) return null;

    const cartOnly = getCartOnlyItem(cartItem.itemUuid);
    if (cartOnly) return cartOnly;

    const item = findItemByUuid(cartItem.itemUuid);
    return item && item.type === 'audio' ? item as AudioItem : null;
  };

  /** Whether any cart (any slot) references the given item uuid. */
  const isReferencedByAnyCart = (uuid: string): boolean =>
    !!currentProject.value?.carts.some(c => c.items.some(ci => ci.itemUuid === uuid));

  const assignSlot = (slot: number, itemUuid: string) => {
    const cart = activeCart.value;
    if (!cart) return;
    cart.items = assignSlotItems(cart.items, slot, itemUuid);
    saveProject();
  };

  /**
   * Remove a slot assignment. The cart-only pool item is deleted only when
   * no slot in any cart references it anymore (D5) — removing a cue from
   * one cart must not break another cart using the same cue.
   */
  const clearSlot = (slot: number) => {
    const cart = activeCart.value;
    if (!cart) return;
    const removed = cart.items.find(ci => ci.slot === slot);
    cart.items = clearSlotItems(cart.items, slot);
    if (removed && !isReferencedByAnyCart(removed.itemUuid)) {
      removeCartOnlyItem(removed.itemUuid); // no-op for playlist items
    }
    saveProject();
  };

  /** Move a cue between slots of the active cart; false when refused. */
  const moveSlot = (from: number, to: number): boolean => {
    const cart = activeCart.value;
    if (!cart) return false;
    const next = moveSlotItems(cart.items, from, to);
    if (!next) return false;
    cart.items = next;
    saveProject();
    return true;
  };

  return {
    carts,
    activeCart,
    setActiveCart,
    nextCart,
    prevCart,
    addCart,
    renameCart,
    deleteCart,
    orphanedCartOnlyItems,
    moveCart,
    getCartItem,
    isReferencedByAnyCart,
    assignSlot,
    clearSlot,
    moveSlot,
  };
};

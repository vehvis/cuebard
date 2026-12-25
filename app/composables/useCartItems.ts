import type { AudioItem } from '~/types/project';

// Store cart-only items separately (not in the playlist).
// The pool is project-level and shared by all carts: a cart-only cue can be
// referenced by slots in several carts, so removal is reference-aware (see
// useCarts.clearSlot / deleteCart).
const cartOnlyItems = ref<Map<string, AudioItem>>(new Map());

export const useCartItems = () => {
  // Add an item that exists ONLY in the cart (not in playlist)
  const addCartOnlyItem = (item: AudioItem) => {
    cartOnlyItems.value.set(item.uuid, item);
  };

  // Update a cart-only item
  const updateCartOnlyItem = (uuid: string, item: AudioItem) => {
    if (cartOnlyItems.value.has(uuid)) {
      cartOnlyItems.value.set(uuid, item);
    }
  };

  // Get a cart-only item by UUID
  const getCartOnlyItem = (uuid: string): AudioItem | null => {
    return cartOnlyItems.value.get(uuid) || null;
  };

  // Remove a cart-only item
  const removeCartOnlyItem = (uuid: string) => {
    cartOnlyItems.value.delete(uuid);
  };

  // Clear all cart-only items
  const clearCartOnlyItems = () => {
    cartOnlyItems.value.clear();
  };

  return {
    cartOnlyItems,
    addCartOnlyItem,
    updateCartOnlyItem,
    getCartOnlyItem,
    removeCartOnlyItem,
    clearCartOnlyItems
  };
};

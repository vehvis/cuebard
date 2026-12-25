<template>
  <div class="cart-tabs">
    <div class="cart-tabs-scroll">
      <button
        v-for="(cart, index) in carts"
        :key="cart.id"
        class="cart-tab"
        :class="{ active: cart.id === activeCart?.id, 'drag-over': dragOverIndex === index }"
        draggable="true"
        :title="t('cartUi.renameCart')"
        @click="setActiveCart(cart.id)"
        @dblclick.stop="startRename(cart)"
        @dragstart="onDragStart(index, $event)"
        @dragend="onDragEnd"
        @dragover.prevent="dragOverIndex = index"
        @dragleave="dragOverIndex === index && (dragOverIndex = null)"
        @drop.prevent="onDrop(index)"
      >
        <input
          v-if="renamingId === cart.id"
          ref="renameInputRef"
          v-model="renameValue"
          class="cart-tab-rename"
          @click.stop
          @dblclick.stop
          @keydown.enter.prevent="commitRename"
          @keydown.esc.prevent="cancelRename"
          @blur="commitRename"
        />
        <template v-else>{{ cart.name }}</template>
      </button>
      <button class="cart-tab add-tab" :title="t('cartUi.addCart')" :aria-label="t('cartUi.addCart')" @click="addCart()">
        <span class="material-symbols-rounded">add</span>
      </button>
    </div>
    <button
      class="cart-tab delete-tab"
      :disabled="carts.length <= 1"
      :title="t('cartUi.deleteCart')"
      :aria-label="t('cartUi.deleteCart')"
      @click="confirmDeleteActive"
    >
      <span class="material-symbols-rounded">close</span>
    </button>
  </div>
</template>

<script setup lang="ts">
import type { Cart } from '~/types/project';

const { t } = useLocalization();
const {
  carts,
  activeCart,
  setActiveCart,
  addCart,
  renameCart,
  deleteCart,
  orphanedCartOnlyItems,
  moveCart,
} = useCarts();

const renameInputRef = ref<HTMLInputElement | HTMLInputElement[] | null>(null);
const renamingId = ref<string | null>(null);
const renameValue = ref('');
const dragIndex = ref<number | null>(null);
const dragOverIndex = ref<number | null>(null);

const startRename = (cart: Cart) => {
  renamingId.value = cart.id;
  renameValue.value = cart.name;
  nextTick(() => {
    // The input sits inside the v-for, so the template ref is an array.
    const el = Array.isArray(renameInputRef.value) ? renameInputRef.value[0] : renameInputRef.value;
    el?.focus();
    el?.select();
  });
};

const commitRename = () => {
  if (renamingId.value === null) return;
  const name = renameValue.value.trim();
  if (name) renameCart(renamingId.value, name);
  renamingId.value = null;
};

const cancelRename = () => {
  renamingId.value = null;
};

const onDragStart = (index: number, e: DragEvent) => {
  dragIndex.value = index;
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('cart-tab', String(index));
  }
};

const onDragEnd = () => {
  dragIndex.value = null;
  dragOverIndex.value = null;
};

const onDrop = (targetIndex: number) => {
  const from = dragIndex.value;
  dragIndex.value = null;
  dragOverIndex.value = null;
  if (from === null || from === targetIndex) return;
  moveCart(from, targetIndex);
};

const confirmDeleteActive = () => {
  const cart = activeCart.value;
  if (!cart || carts.value.length <= 1) return;

  // Empty carts delete without confirmation; non-empty carts confirm first,
  // naming the cart-only cues that would be garbage-collected (D5).
  if (cart.items.length > 0) {
    const orphans = orphanedCartOnlyItems(cart.id);
    let message = t('cartUi.confirmDeleteCart', { name: cart.name });
    if (orphans.length > 0) {
      message += '\n\n' + t('cartUi.confirmDeleteCartCues', {
        items: orphans.map(item => item.displayName).join(', '),
      });
    }
    if (!window.confirm(message)) return;
  }
  deleteCart(cart.id);
};
</script>

<style scoped>
.cart-tabs {
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.cart-tabs-scroll {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 4px;
  overflow-x: auto;
  scrollbar-width: thin;
}

.cart-tab {
  flex: none;
  height: 26px;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 0 10px;
  border: 1px solid var(--color-control-border);
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--color-text-secondary);
  font-size: var(--font-size-label);
  white-space: nowrap;
  cursor: pointer;
  transition: background-color var(--transition-fast), color var(--transition-fast);

  &:hover {
    background-color: var(--color-field);
    color: var(--color-text-primary);
  }

  &.active {
    background-color: var(--color-accent-tint);
    border-color: var(--color-accent);
    color: var(--color-accent);
    font-weight: var(--font-weight-emphasis);
  }

  &.drag-over {
    border-color: var(--color-accent);
    border-style: dashed;
  }

  .material-symbols-rounded {
    font-size: 16px;
  }
}

.add-tab,
.delete-tab {
  padding: 0 6px;
}

.delete-tab {
  flex: none;

  &:hover:not(:disabled) {
    background-color: var(--color-danger);
    border-color: var(--color-danger);
    color: var(--color-on-accent);
  }

  &:disabled {
    opacity: 0.4;
    cursor: default;
  }
}

.cart-tab-rename {
  width: 110px;
  height: 20px;
  padding: 0 4px;
  border: 1px solid var(--color-accent);
  border-radius: var(--radius-key);
  background: var(--color-field);
  color: var(--color-text-primary);
  font: inherit;
}
</style>

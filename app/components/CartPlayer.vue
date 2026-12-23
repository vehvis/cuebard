<template>
  <div class="cart-player" ref="cartPlayerRef">
    <div class="cart-header">
      <h2 class="cart-title">{{ t('cartUi.title') }}</h2>
      <div class="cart-header-controls">
        <div class="columns-control" :title="t('cartUi.columns')">
          <span class="material-symbols-rounded">grid_view</span>
          <input
            type="range"
            class="columns-slider"
            min="0"
            max="6"
            step="1"
            v-model.number="columnSetting"
            :aria-label="t('cartUi.columns')"
          />
          <span class="columns-value">{{ columnSetting === 0 ? t('cartUi.columnsAuto') : columnSetting }}</span>
        </div>
        <button class="controls-btn" @click="showControlConfig = true" :title="t('cart.configureControls')">
          <span class="material-symbols-rounded">keyboard</span>
          {{ t('cartUi.keysAndMidi') }}
        </button>
      </div>
    </div>
    
    <div class="cart-grid" :class="gridClass">
      <CartSlot
        v-for="slot in CART_SLOT_COUNT"
        :key="slot"
        :slot="slot - 1"
        :item="getCartItem(slot - 1)"
        :keyLabel="getKeyLabel(slot - 1)"
      />
    </div>

    <ControlConfigModal
      v-if="showControlConfig"
      @close="showControlConfig = false"
    />
  </div>
</template>

<script setup lang="ts">
import type { AudioItem } from '~/types/project';
import { formatKeyLabel } from '~/composables/useCartHotkeys';
import { CART_SLOT_COUNT } from '~/utils/cart';

const { currentProject } = useProject();
const { getCartItem } = useCartItems();
const { keyMappings } = useCartHotkeys();
const { t } = useLocalization();

const showControlConfig = ref(false);
const cartPlayerRef = ref<HTMLElement | null>(null);

// 0 = auto (current responsive behaviour), 1-6 = fixed column count
const COLUMNS_STORAGE_KEY = 'liveplay-cart-columns';
const columnSetting = ref(0);
const autoGridClass = ref('grid-cols-2');

const gridClass = computed(() =>
  columnSetting.value >= 1 && columnSetting.value <= 6
    ? `grid-cols-${columnSetting.value}`
    : autoGridClass.value,
);

// Watch for resize and adjust grid columns in auto mode
const updateGridColumns = () => {
  if (!cartPlayerRef.value) return;

  const width = cartPlayerRef.value.offsetWidth;

  // Adjust grid columns based on width
  if (width < 500) {
    autoGridClass.value = 'grid-cols-2';
  } else if (width < 800) {
    autoGridClass.value = 'grid-cols-2';
  } else if (width < 1100) {
    autoGridClass.value = 'grid-cols-3';
  } else {
    autoGridClass.value = 'grid-cols-4';
  }
};

const getKeyLabel = (slotIndex: number): string => {
  const binding = keyMappings.value[slotIndex];
  return binding ? formatKeyLabel(binding) : '';
};

onMounted(() => {
  if (import.meta.client) {
    // Restore saved column preference
    const saved = localStorage.getItem(COLUMNS_STORAGE_KEY);
    if (saved !== null) {
      const parsed = Number(saved);
      if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 6) {
        columnSetting.value = parsed;
      }
    }

    watch(columnSetting, (value) => {
      localStorage.setItem(COLUMNS_STORAGE_KEY, String(value));
    });

    // Initial setup
    updateGridColumns();
    
    // Watch for resize
    const resizeObserver = new ResizeObserver(() => {
      updateGridColumns();
    });
    
    if (cartPlayerRef.value) {
      resizeObserver.observe(cartPlayerRef.value);
    }
    
    onUnmounted(() => {
      resizeObserver.disconnect();
    });
  }
});
</script>

<style scoped>
.cart-player {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 16px;
  box-sizing: border-box;
  background-color: var(--color-panel);
}

.cart-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex: none;
}

.cart-header-controls {
  display: flex;
  align-items: center;
  gap: 12px;
}

.columns-control {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--color-text-secondary);

  .material-symbols-rounded {
    font-size: 16px;
  }
}

.columns-slider {
  width: 80px;
  margin: 0;
  accent-color: var(--color-accent);
  cursor: pointer;
}

.columns-value {
  min-width: 2em;
  font-size: var(--font-size-label);
  text-align: center;
  color: var(--color-text-secondary);
}

.cart-title {
  font-size: var(--font-size-label);
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--color-text-secondary);
}

.controls-btn {
  height: 28px;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 10px;
  border: 1px solid var(--color-control-border);
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--color-text-secondary);
  font-size: var(--font-size-label);
  cursor: pointer;
  transition: background-color var(--transition-fast), color var(--transition-fast);

  .material-symbols-rounded {
    font-size: 16px;
  }

  &:hover {
    background-color: var(--color-field);
    color: var(--color-text-primary);
  }
}

.cart-grid {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-auto-rows: 84px;
  gap: 8px;
  overflow-y: auto;
  align-content: start;
  
  &.grid-cols-1 {
    grid-template-columns: repeat(1, minmax(0, 1fr));
  }

  &.grid-cols-2 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  &.grid-cols-3 {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  &.grid-cols-4 {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }

  &.grid-cols-5 {
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }

  &.grid-cols-6 {
    grid-template-columns: repeat(6, minmax(0, 1fr));
  }
}
</style>

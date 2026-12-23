/**
 * Cart column-count preference shared by the cart pane and the minimal
 * workspace: 0 = auto (each view keeps its own responsive behaviour),
 * 1-6 = fixed column count. Persisted in localStorage.
 */
const COLUMNS_STORAGE_KEY = 'liveplay-cart-columns';

const columnSetting = ref(0);

if (import.meta.client) {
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
}

export const useCartColumns = () => ({ columnSetting });

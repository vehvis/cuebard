import type { CartSlotKeyBinding, GlobalActionId, GlobalKeyBindings } from '~/types/project';
import type { AudioItem } from '~/types/project';
import type { GlobalHotkeyBinding } from '~/types/ipc';
import { DEFAULT_CART_SLOT_KEYS, DEFAULT_GLOBAL_KEY_BINDINGS } from '~/types/project';
import { isTextEntryElement } from '~/utils/keyboard';
import { bindingToAccelerator } from '~/utils/accelerator';

// Reserved combos that cannot be assigned to cart slots
const RESERVED_COMBOS: CartSlotKeyBinding[] = [
  { key: 's', ctrlKey: true, shiftKey: false, altKey: false },
  { key: 'q', ctrlKey: true, shiftKey: false, altKey: false },
  { key: 'w', ctrlKey: true, shiftKey: false, altKey: false },
  { key: 'z', ctrlKey: true, shiftKey: false, altKey: false },
  { key: 'n', ctrlKey: true, shiftKey: false, altKey: false },
  { key: 'o', ctrlKey: true, shiftKey: false, altKey: false },
  { key: 'a', ctrlKey: true, shiftKey: false, altKey: false },
  { key: 'c', ctrlKey: true, shiftKey: false, altKey: false },
  { key: 'v', ctrlKey: true, shiftKey: false, altKey: false },
  { key: 'x', ctrlKey: true, shiftKey: false, altKey: false },
  { key: 'y', ctrlKey: true, shiftKey: false, altKey: false },
  { key: 'r', ctrlKey: true, shiftKey: false, altKey: false },
  { key: 'F1', ctrlKey: false, shiftKey: false, altKey: false },
  { key: ' ', ctrlKey: false, shiftKey: false, altKey: false },
  { key: 'Shift', ctrlKey: false, shiftKey: false, altKey: false },
  { key: 'Escape', ctrlKey: false, shiftKey: false, altKey: false },
];


export const bindingsMatch = (a: CartSlotKeyBinding, b: CartSlotKeyBinding): boolean => {
  return a.key.toLowerCase() === b.key.toLowerCase()
    && a.ctrlKey === b.ctrlKey
    && a.shiftKey === b.shiftKey
    && a.altKey === b.altKey;
};

/**
 * Check if a binding is a reserved combo.
 */
export const isReservedCombo = (binding: CartSlotKeyBinding): boolean => {
  return RESERVED_COMBOS.some(r => bindingsMatch(r, binding));
};

/**
 * Format a key binding for display (e.g., "Ctrl+1", "Q", "Space").
 */
export const formatKeyLabel = (binding: CartSlotKeyBinding): string => {
  const parts: string[] = [];
  if (binding.ctrlKey) parts.push('Ctrl');
  if (binding.shiftKey) parts.push('Shift');
  if (binding.altKey) parts.push('Alt');
  let keyLabel: string;
  if (binding.key === ' ') keyLabel = 'Space';
  else if (binding.key === 'ShiftRight') keyLabel = 'Right Shift';
  else if (binding.key === 'ArrowRight') keyLabel = '→';
  else if (binding.key === 'ArrowLeft') keyLabel = '←';
  else if (binding.key === 'ArrowUp') keyLabel = '↑';
  else if (binding.key === 'ArrowDown') keyLabel = '↓';
  else keyLabel = binding.key.length === 1 ? binding.key.toUpperCase() : binding.key;
  parts.push(keyLabel);
  return parts.join('+');
};

/**
 * Convert a KeyboardEvent to a CartSlotKeyBinding.
 */
export const eventToBinding = (e: KeyboardEvent): CartSlotKeyBinding => {
  return {
    key: e.key,
    ctrlKey: e.ctrlKey || e.metaKey,
    shiftKey: e.shiftKey,
    altKey: e.altKey,
  };
};

/**
 * Convert a KeyboardEvent to a binding, mapping Right Shift to 'ShiftRight'.
 * Use this for capturing global action bindings.
 */
export const globalEventToBinding = (e: KeyboardEvent): CartSlotKeyBinding => {
  if (e.key === 'Shift' && e.location === KeyboardEvent.DOM_KEY_LOCATION_RIGHT) {
    return { key: 'ShiftRight', ctrlKey: false, shiftKey: false, altKey: false };
  }
  return eventToBinding(e);
};

/** Global action metadata, ordered for display. Labels must match the
 *  `controls.actions.*` / `controls.categories.*` locale strings exactly
 *  (enforced by tests/i18n.test.ts). */
export const GLOBAL_ACTIONS: { id: GlobalActionId; label: string; category: string }[] = [
  { id: 'pause-resume', label: 'Pause / Resume', category: 'Playback' },
  { id: 'toggle-loop',  label: 'Toggle Loop',    category: 'Playback' },
  { id: 'stop-all',     label: 'Stop All',        category: 'Playback' },
  { id: 'volume-up',    label: 'Volume Up',        category: 'Volume' },
  { id: 'volume-down',  label: 'Volume Down',      category: 'Volume' },
  { id: 'next-cart',    label: 'Next Cart',      category: 'Carts' },
  { id: 'prev-cart',    label: 'Previous Cart',  category: 'Carts' },
];

// --- OS-level global hotkeys (opt-in, default off) ---
// Module-level so every useCartHotkeys() instance shares them, like the
// project state itself. The app-level master switch lives in
// global-hotkeys-config.json; per-binding opt-in flags live in the project.
const globalHotkeysEnabled = ref(false);
const globalHotkeysAvailable = ref(true);
const globalHotkeyFailures = ref<{ id: string; accelerator: string }[]>([]);
const registeredGlobalIds = ref<Set<string>>(new Set());
let globalHotkeysConfigLoaded = false;

// Serializes syncs across all useCartHotkeys() instances: a stale sync must
// never clear registrations a newer sync just created (e.g. the project-open
// watch racing the initial config load).
let globalHotkeysSyncQueue: Promise<void> = Promise.resolve();

const slotBindingId = (slotIndex: number): string => `slot:${slotIndex}`;
const actionBindingId = (actionId: GlobalActionId): string => `action:${actionId}`;

export const useCartHotkeys = () => {
  const { currentProject, selectedItem, selectedItems, saveProject } = useProject();
  const { getCartItem, nextCart, prevCart } = useCarts();
  const { playCue, stopCue, pauseCue, resumeCue, activeCues, stopAllCues, setMasterGain, masterGainDb, toggleLoop: toggleLoopForItem } = useAudioEngine();

  const keyMappings = computed(() => {
    return currentProject.value?.cartSlotKeys ?? { ...DEFAULT_CART_SLOT_KEYS };
  });

  const globalKeyMappings = computed(() => {
    return currentProject.value?.globalKeyBindings ?? { ...DEFAULT_GLOBAL_KEY_BINDINGS };
  });

  const matchesGlobal = (e: KeyboardEvent, binding: CartSlotKeyBinding): boolean => {
    if (binding.key === 'ShiftRight') {
      return e.key === 'Shift'
        && e.location === KeyboardEvent.DOM_KEY_LOCATION_RIGHT
        && !e.ctrlKey && !e.altKey;
    }
    return e.key.toLowerCase() === binding.key.toLowerCase()
      && (e.ctrlKey || e.metaKey) === binding.ctrlKey
      && e.shiftKey === binding.shiftKey
      && e.altKey === binding.altKey;
  };

  /**
   * Trigger a cart slot by index — mirrors click behavior.
   */
  const triggerSlot = (slotIndex: number) => {
    const item = getCartItem(slotIndex);
    if (!item) return;

    if (activeCues.value.has(item.uuid)) {
      // Already playing — stop it (toggle behavior)
      stopCue(item.uuid);
    } else {
      playCue(item);
      if (selectedItem.value !== null) {
        selectedItems.value.clear();
        selectedItems.value.add(item.uuid);
        selectedItem.value = item;
      }
    }
  };

  /**
   * Find which slot a key event maps to. Returns slot index or -1.
   */
  const findSlotForEvent = (e: KeyboardEvent): number => {
    const mappings = keyMappings.value;
    for (const [slotStr, binding] of Object.entries(mappings)) {
      if (
        e.key.toLowerCase() === binding.key.toLowerCase()
        && (e.ctrlKey || e.metaKey) === binding.ctrlKey
        && e.shiftKey === binding.shiftKey
        && e.altKey === binding.altKey
      ) {
        return parseInt(slotStr, 10);
      }
    }
    return -1;
  };

  /**
   * Check if focus is on an element that takes text (a focused slider,
   * checkbox or button does not block hotkeys).
   */
  const isTextInputFocused = (): boolean => {
    return isTextEntryElement(document.activeElement as HTMLElement | null);
  };

  /**
   * Get the target audio item for global shortcuts.
   * Prefers the active (playing) cue, falls back to selectedItem.
   */
  const getTargetItem = (): AudioItem | null => {
    // Try active (playing) cue first — pause/resume should target what's audible
    if (activeCues.value.size > 0) {
      const firstUuid = activeCues.value.keys().next().value;
      if (firstUuid) {
        const { findItemByUuid } = useProject();
        const item = findItemByUuid(firstUuid);
        if (item && item.type === 'audio') return item as AudioItem;
        // Check cart-only items
        const { getCartOnlyItem } = useCartItems();
        const cartItem = getCartOnlyItem(firstUuid);
        if (cartItem) return cartItem;
      }
    }
    // Fall back to selected item (e.g., to start playback when nothing is playing)
    if (selectedItem.value && selectedItem.value.type === 'audio') {
      return selectedItem.value as AudioItem;
    }
    return null;
  };

  /**
   * Toggle pause/resume for the target item. If stopped, start playing.
   */
  const togglePlayStop = () => {
    const item = getTargetItem();
    if (!item) return;
    if (activeCues.value.has(item.uuid)) {
      const cue = activeCues.value.get(item.uuid);
      if (cue && cue.isPaused) {
        resumeCue(item.uuid);
      } else {
        pauseCue(item.uuid);
      }
    } else {
      playCue(item);
    }
  };

  /**
   * Toggle loop on the target item's endBehavior.
   */
  const toggleLoop = () => {
    const item = getTargetItem();
    if (!item) return;
    toggleLoopForItem(item);
    saveProject();
  };

  /**
   * Global keydown handler.
   */
  const handleKeydown = (e: KeyboardEvent) => {
    if (isTextInputFocused()) return;
    if (!currentProject.value) return;

    const gm = globalKeyMappings.value;

    // The key is always consumed; a held key (auto-repeat) runs the action
    // again only when it is repeatable.
    const handle = (action: () => void, repeatable = false) => {
      e.preventDefault();
      e.stopPropagation();
      if (repeatable || !e.repeat) action();
    };

    // A binding registered as an OS-level global hotkey is already handled by
    // the main process for this very key press — consume the DOM event without
    // running the action again (no double-trigger when the window is focused).
    const consumeOnly = () => {
      e.preventDefault();
      e.stopPropagation();
    };

    if (matchesGlobal(e, gm['pause-resume'])) {
      if (registeredGlobalIds.value.has(actionBindingId('pause-resume'))) { consumeOnly(); return; }
      handle(togglePlayStop); return;
    }
    if (matchesGlobal(e, gm['toggle-loop'])) {
      if (registeredGlobalIds.value.has(actionBindingId('toggle-loop'))) { consumeOnly(); return; }
      handle(toggleLoop); return;
    }
    if (matchesGlobal(e, gm['stop-all'])) {
      if (registeredGlobalIds.value.has(actionBindingId('stop-all'))) { consumeOnly(); return; }
      handle(() => stopAllCues()); return;
    }
    // Cart switching: like the volume actions, a cart slot binding on the
    // same combo wins over the global action.
    if (matchesGlobal(e, gm['next-cart']) && findSlotForEvent(e) < 0) {
      if (registeredGlobalIds.value.has(actionBindingId('next-cart'))) { consumeOnly(); return; }
      handle(() => nextCart()); return;
    }
    if (matchesGlobal(e, gm['prev-cart']) && findSlotForEvent(e) < 0) {
      if (registeredGlobalIds.value.has(actionBindingId('prev-cart'))) { consumeOnly(); return; }
      handle(() => prevCart()); return;
    }
    // Volume actions: skip if the same key is also assigned to a cart slot.
    // Holding a volume key keeps ramping.
    if (matchesGlobal(e, gm['volume-up']) && findSlotForEvent(e) < 0) {
      if (registeredGlobalIds.value.has(actionBindingId('volume-up'))) { consumeOnly(); return; }
      handle(() => setMasterGain(masterGainDb.value + 1), true); return;
    }
    if (matchesGlobal(e, gm['volume-down']) && findSlotForEvent(e) < 0) {
      if (registeredGlobalIds.value.has(actionBindingId('volume-down'))) { consumeOnly(); return; }
      handle(() => setMasterGain(masterGainDb.value - 1), true); return;
    }

    // Cart slot hotkeys
    const slotIndex = findSlotForEvent(e);
    if (slotIndex >= 0) {
      if (registeredGlobalIds.value.has(slotBindingId(slotIndex))) { consumeOnly(); return; }
      handle(() => triggerSlot(slotIndex));
    }
  };

  /**
   * Update a slot's key binding. Returns conflict slot index or -1.
   */
  const updateBinding = (slotIndex: number, binding: CartSlotKeyBinding): { conflict: number } => {
    if (!currentProject.value) return { conflict: -1 };

    // Check for conflicts with other slots
    const mappings = currentProject.value.cartSlotKeys ?? {};
    for (const [slotStr, existing] of Object.entries(mappings)) {
      const existingSlot = parseInt(slotStr, 10);
      if (existingSlot !== slotIndex && bindingsMatch(existing, binding)) {
        return { conflict: existingSlot };
      }
    }

    // Apply the binding
    if (!currentProject.value.cartSlotKeys) {
      currentProject.value.cartSlotKeys = { ...DEFAULT_CART_SLOT_KEYS };
    }
    currentProject.value.cartSlotKeys[slotIndex] = binding;
    return { conflict: -1 };
  };

  const resetToDefaults = () => {
    if (!currentProject.value) return;
    currentProject.value.cartSlotKeys = { ...DEFAULT_CART_SLOT_KEYS };
    currentProject.value.globalKeyBindings = { ...DEFAULT_GLOBAL_KEY_BINDINGS };
  };

  const updateGlobalBinding = (actionId: GlobalActionId, binding: CartSlotKeyBinding) => {
    if (!currentProject.value) return;
    if (!currentProject.value.globalKeyBindings) {
      currentProject.value.globalKeyBindings = { ...DEFAULT_GLOBAL_KEY_BINDINGS };
    }
    currentProject.value.globalKeyBindings[actionId] = binding;
  };

  // --- OS-level global hotkeys (opt-in, default off) ---

  const slotGlobalFlags = computed(() => currentProject.value?.cartSlotGlobal ?? {});
  const actionGlobalFlags = computed(() => currentProject.value?.globalActionGlobal ?? {});

  const isSlotGlobal = (slotIndex: number): boolean => !!slotGlobalFlags.value[slotIndex];
  const isActionGlobal = (actionId: GlobalActionId): boolean => !!actionGlobalFlags.value[actionId];

  const setSlotGlobal = (slotIndex: number, global: boolean) => {
    if (!currentProject.value) return;
    if (!currentProject.value.cartSlotGlobal) currentProject.value.cartSlotGlobal = {};
    currentProject.value.cartSlotGlobal[slotIndex] = global;
  };

  const setActionGlobal = (actionId: GlobalActionId, global: boolean) => {
    if (!currentProject.value) return;
    if (!currentProject.value.globalActionGlobal) currentProject.value.globalActionGlobal = {};
    currentProject.value.globalActionGlobal[actionId] = global;
  };

  /**
   * Push the current opt-in bindings to the main process for registration.
   * Loads the app-level master switch and platform availability on first run.
   * Syncs are serialized through a module-level queue so concurrent triggers
   * (config load, project open, flag toggles) cannot interleave their IPC.
   */
  const syncGlobalHotkeys = (): Promise<void> => {
    globalHotkeysSyncQueue = globalHotkeysSyncQueue.then(() =>
      doSyncGlobalHotkeys().catch(() => { /* keep the queue alive */ })
    );
    return globalHotkeysSyncQueue;
  };

  const doSyncGlobalHotkeys = async () => {
    if (!import.meta.client || !window.electronAPI) return;

    if (!globalHotkeysConfigLoaded) {
      globalHotkeysConfigLoaded = true;
      try {
        const config = await window.electronAPI.readGlobalHotkeysConfig();
        globalHotkeysEnabled.value = !!config.enabled;
        const availability = await window.electronAPI.getGlobalHotkeysAvailability();
        globalHotkeysAvailable.value = availability.available;
      } catch {
        // Keep defaults (disabled, available) on read failure
      }
    }

    if (!globalHotkeysEnabled.value || !currentProject.value) {
      registeredGlobalIds.value = new Set();
      globalHotkeyFailures.value = [];
      try { await window.electronAPI.setGlobalHotkeys([]); } catch { /* ignore */ }
      return;
    }

    const bindings: GlobalHotkeyBinding[] = [];
    for (const [slotStr, binding] of Object.entries(keyMappings.value)) {
      const slot = parseInt(slotStr, 10);
      if (!isSlotGlobal(slot)) continue;
      const accelerator = bindingToAccelerator(binding);
      if (accelerator) bindings.push({ id: slotBindingId(slot), accelerator });
    }
    for (const action of GLOBAL_ACTIONS) {
      if (!isActionGlobal(action.id)) continue;
      const binding = globalKeyMappings.value[action.id];
      if (!binding) continue;
      const accelerator = bindingToAccelerator(binding);
      if (accelerator) bindings.push({ id: actionBindingId(action.id), accelerator });
    }

    try {
      const result = await window.electronAPI.setGlobalHotkeys(bindings);
      globalHotkeysAvailable.value = result.available;
      registeredGlobalIds.value = new Set(result.registered);
      globalHotkeyFailures.value = result.failed;
    } catch {
      registeredGlobalIds.value = new Set();
      globalHotkeyFailures.value = [];
    }
  };

  const setGlobalHotkeysEnabled = async (enabled: boolean) => {
    globalHotkeysEnabled.value = enabled;
    globalHotkeysConfigLoaded = true;
    if (import.meta.client && window.electronAPI) {
      try {
        await window.electronAPI.writeGlobalHotkeysConfig({ enabled });
      } catch {
        // Persistence failure must not break the toggle itself
      }
    }
    await syncGlobalHotkeys();
  };

  /**
   * Dispatch a press forwarded by the main process through the same action
   * handlers the in-app hotkeys use.
   */
  const dispatchGlobalPress = (id: string) => {
    if (!currentProject.value) return;
    if (id.startsWith('slot:')) {
      const slot = parseInt(id.slice('slot:'.length), 10);
      if (!Number.isNaN(slot)) triggerSlot(slot);
      return;
    }
    if (id.startsWith('action:')) {
      const actionId = id.slice('action:'.length) as GlobalActionId;
      switch (actionId) {
        case 'pause-resume': togglePlayStop(); break;
        case 'toggle-loop': toggleLoop(); break;
        case 'stop-all': stopAllCues(); break;
        case 'volume-up': setMasterGain(masterGainDb.value + 1); break;
        case 'volume-down': setMasterGain(masterGainDb.value - 1); break;
        case 'next-cart': nextCart(); break;
        case 'prev-cart': prevCart(); break;
      }
    }
  };

  // Report text-entry focus so the main process can suppress global presses
  // while the operator types in a CueBard text field. focusout's target is
  // the element LOSING focus, so re-evaluate after focus settles; when the
  // whole window loses focus no CueBard field holds the keyboard, so the
  // flag must go false or it would suppress global presses forever.
  const reportTextInputFocus = () => {
    if (!window.electronAPI) return;
    window.electronAPI.setTextInputFocus(isTextEntryElement(document.activeElement as HTMLElement | null));
  };

  const handleFocusIn = (e: FocusEvent) => {
    if (!window.electronAPI) return;
    window.electronAPI.setTextInputFocus(isTextEntryElement(e.target as HTMLElement | null));
  };

  const handleFocusOut = () => {
    // document.activeElement is not yet updated during focusout — defer one tick.
    setTimeout(reportTextInputFocus, 0);
  };

  const handleWindowBlur = () => {
    if (!window.electronAPI) return;
    window.electronAPI.setTextInputFocus(false);
  };

  const handleWindowFocus = () => reportTextInputFocus();

  // Lifecycle: register/unregister global listener
  let mounted = false;
  let stopHotkeyWatch: (() => void) | null = null;
  let unsubscribeGlobalPress: (() => void) | null = null;

  const mount = () => {
    if (mounted) return;
    window.addEventListener('keydown', handleKeydown);
    mounted = true;

    if (window.electronAPI) {
      // Load the master switch, then register whatever the project opts in.
      syncGlobalHotkeys();
      // Re-register when bindings, opt-in flags, the master switch, or the
      // open project change. Deep only on the small hotkey objects.
      stopHotkeyWatch = watch(
        () => [
          currentProject.value?.cartSlotKeys,
          currentProject.value?.globalKeyBindings,
          currentProject.value?.cartSlotGlobal,
          currentProject.value?.globalActionGlobal,
          globalHotkeysEnabled.value,
          currentProject.value !== null,
        ],
        () => { syncGlobalHotkeys(); },
        { deep: true },
      );
      unsubscribeGlobalPress = window.electronAPI.onGlobalHotkeyPressed((_event, data) => {
        dispatchGlobalPress(data.id);
      });
      document.addEventListener('focusin', handleFocusIn);
      document.addEventListener('focusout', handleFocusOut);
      window.addEventListener('blur', handleWindowBlur);
      window.addEventListener('focus', handleWindowFocus);
    }
  };

  const unmount = () => {
    if (!mounted) return;
    window.removeEventListener('keydown', handleKeydown);
    mounted = false;
    stopHotkeyWatch?.();
    stopHotkeyWatch = null;
    unsubscribeGlobalPress?.();
    unsubscribeGlobalPress = null;
    document.removeEventListener('focusin', handleFocusIn);
    document.removeEventListener('focusout', handleFocusOut);
    window.removeEventListener('blur', handleWindowBlur);
    window.removeEventListener('focus', handleWindowFocus);
    if (window.electronAPI) window.electronAPI.setTextInputFocus(false);
  };

  return {
    keyMappings,
    globalKeyMappings,
    triggerSlot,
    mount,
    unmount,
    updateBinding,
    updateGlobalBinding,
    resetToDefaults,
    findSlotForEvent,
    // OS-level global hotkeys (opt-in)
    globalHotkeysEnabled,
    globalHotkeysAvailable,
    globalHotkeyFailures,
    registeredGlobalIds,
    setGlobalHotkeysEnabled,
    isSlotGlobal,
    isActionGlobal,
    setSlotGlobal,
    setActionGlobal,
    syncGlobalHotkeys,
  };
};

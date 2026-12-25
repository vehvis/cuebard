import { v4 as uuidv4 } from 'uuid';
import { triggerRef } from 'vue';
import type { 
  Project, 
  AudioItem, 
  GroupItem, 
  BaseItem,
  Theme,
  CartItem
} from '~/types/project';
import { DEFAULT_THEME, DEFAULT_CART_SLOT_KEYS } from '~/types/project';
import { CURRENT_SCHEMA_VERSION, validateProjectStructure, runMigrations, checkSchemaCompat, normalizeProject } from '~/utils/migrations';
import { resolveWaveformPath } from '~/utils/paths';
import { createDebouncedSaver } from '~/utils/debouncedSaver';
import { serializeProject } from '~/utils/projectSerialize';
import { findActiveCart } from '~/utils/cart';
import { PROJECT_EXTENSION } from '~/utils/fileTypes';

// One save debounce for the whole app. It lives at module scope so every
// component's saveProject(), flushPendingSave(), saveNow() and the close
// handshake share the same pending timer. Each useProject() call points the
// writer at its saveProjectImmediate; they all write the same shared state.
let writeProject: () => Promise<boolean> = async () => false;
const projectSaver = createDebouncedSaver(() => writeProject(), 500);

export const useProject = () => {
  const currentProject = useState<Project | null>('currentProject', () => null);
  const selectedItem = useState<BaseItem | null>('selectedItem', () => null);
  const selectedItems = useState<Set<string>>('selectedItems', () => new Set()); // Track multiple selections by UUID
  const waveformUpdateKey = useState<number>('waveformUpdateKey', () => 0);
  // The file the open project was read from or created as. Saves go back to
  // it, so a legacy .liveplay stays .liveplay and renaming the project does
  // not write a second file.
  const currentProjectFile = useState<string | null>('currentProjectFile', () => null);

  // Force UI update for waveforms
  const triggerWaveformUpdate = () => {
    waveformUpdateKey.value++;
  };

  // Multi-select helpers
  const toggleItemSelection = (uuid: string, isCtrlKey: boolean, isShiftKey: boolean) => {
    if (!currentProject.value) return;

    if (isShiftKey && selectedItems.value.size > 0) {
      // Shift-click: select range
      const allItems = getAllItemsFlat(currentProject.value.items);
      const lastSelectedUuid = Array.from(selectedItems.value).pop();
      const lastIndex = allItems.findIndex(item => item.uuid === lastSelectedUuid);
      const currentIndex = allItems.findIndex(item => item.uuid === uuid);
      
      if (lastIndex !== -1 && currentIndex !== -1) {
        const start = Math.min(lastIndex, currentIndex);
        const end = Math.max(lastIndex, currentIndex);
        
        for (let i = start; i <= end; i++) {
          selectedItems.value.add(allItems[i].uuid);
        }
      }
    } else if (isCtrlKey) {
      // Ctrl-click: toggle individual item
      if (selectedItems.value.has(uuid)) {
        selectedItems.value.delete(uuid);
      } else {
        selectedItems.value.add(uuid);
      }
    } else {
      // Normal click: select only this item
      selectedItems.value.clear();
      selectedItems.value.add(uuid);
    }

    // Update single selectedItem for backward compatibility
    if (selectedItems.value.size === 1) {
      const uuid = Array.from(selectedItems.value)[0];
      selectedItem.value = findItemByUuid(uuid);
    } else if (selectedItems.value.size > 1) {
      // Multiple selection - keep selectedItem for properties panel
      selectedItem.value = findItemByUuid(uuid); // Use the last clicked item
    } else {
      selectedItem.value = null;
    }
  };

  // Get all items as a flat array (for shift-select)
  const getAllItemsFlat = (items: (AudioItem | GroupItem)[]): BaseItem[] => {
    const result: BaseItem[] = [];
    for (const item of items) {
      result.push(item);
      if (item.type === 'group') {
        result.push(...getAllItemsFlat(item.children));
      }
    }
    return result;
  };

  // Get all selected items
  const getSelectedItems = (): BaseItem[] => {
    return Array.from(selectedItems.value)
      .map(uuid => findItemByUuid(uuid))
      .filter(item => item !== null) as BaseItem[];
  };

  // Create a new project
  const createNewProject = async (name: string, folderPath: string): Promise<boolean> => {
    try {
      // Create project structure
      const mediaPath = `${folderPath}/media`;
      const waveformsPath = `${folderPath}/waveforms`;

      if (import.meta.client && window.electronAPI) {
        await window.electronAPI.ensureDirectory(mediaPath);
        await window.electronAPI.ensureDirectory(waveformsPath);
      }

      const firstCart = { id: uuidv4(), name: 'Cart 1', items: [] };
      const newProject: Project = {
        name,
        version: '1.0.0',
        schemaVersion: CURRENT_SCHEMA_VERSION,
        folderPath,
        items: [],
        carts: [firstCart],
        activeCartId: firstCart.id,
        cartSlotKeys: { ...DEFAULT_CART_SLOT_KEYS },
        cartOnlyItems: [],
        visualMedia: [],
        visualFolders: [],
        visualDisplayEnabled: true,
        defaultCrossFade: 0,
        theme: { ...DEFAULT_THEME },
        createdAt: new Date().toISOString(),
        lastModified: new Date().toISOString()
      };

      // Save project file
      const projectFilePath = `${folderPath}/${name}.${PROJECT_EXTENSION}`;
      if (import.meta.client && window.electronAPI) {
        // Clear the active project first: the filesystem guard scopes writes
        // to the current project's folder and would reject creating a new
        // project elsewhere while one is open.
        await window.electronAPI.setCurrentProject(null);
        await window.electronAPI.writeFile(
          projectFilePath,
          JSON.stringify(newProject, null, 2)
        );
        await window.electronAPI.setCurrentProject(projectFilePath);
      }

      currentProject.value = newProject;
      currentProjectFile.value = projectFilePath;
      await useRecentProjects().recordRecentProject(projectFilePath, name);
      return true;
    } catch (error) {
      console.error('Error creating project:', error);
      return false;
    }
  };

  // Open an existing project
  // Drop the previous project's visual layers and blank the player window
  // and remote viewers, so nothing from it stays on screen or resolves
  // against the next project's folder. The empty push is sent only when
  // there were layers: every push auto-opens the local player window.
  const clearVisualOutputs = async () => {
    const { layers, clearAll } = useVisualDisplay();
    const hadLayers = layers.value.length > 0;
    clearAll();
    if (hadLayers) {
      const { syncToPlayer } = usePlayerSync();
      await syncToPlayer({ layers: [] });
    }
  };

  // Reports every failure itself (one dialog, one place for the wording);
  // callers only look at the boolean and show nothing.
  const openProject = async (projectFilePath: string): Promise<boolean> => {
    const fail = (message?: string): false => {
      alert(message ?? useLocalization().t('dialogs.openFailed'));
      return false;
    };
    try {
      if (import.meta.client && window.electronAPI) {
        await clearVisualOutputs();
        await useAudioEngine().stopAllCues();

        // Clear the active project before reading the new one: the filesystem
        // guard scopes read-file to the current project's folder and would
        // reject any project switch. No project = dialog-driven access allowed.
        await window.electronAPI.setCurrentProject(null);
        const result = await window.electronAPI.readFile(projectFilePath);
        if (result.success) {
          let parsed: any;
          try {
            parsed = JSON.parse(result.data);
          } catch (e) {
            console.error('Project file contains invalid JSON:', e);
            return fail();
          }

          // Validate minimum required structure
          try {
            validateProjectStructure(parsed);
          } catch (e: any) {
            console.error('Project validation failed:', e.message);
            return fail();
          }

          // Refuse files from a newer build before touching anything
          const compat = checkSchemaCompat(parsed);
          if (!compat.ok) {
            console.error(`Project schemaVersion ${parsed.schemaVersion} is newer than supported ${CURRENT_SCHEMA_VERSION}`);
            const { t } = useLocalization();
            return fail(t('project.newerVersion'));
          }

          // Run versioned migrations
          const versionBefore = parsed.schemaVersion ?? 0;
          runMigrations(parsed);
          const wasMigrated = versionBefore < CURRENT_SCHEMA_VERSION;

          // Default missing optional top-level fields (additive, no schema bump)
          normalizeProject(parsed);

          const project: Project = parsed;
          
          // Set folderPath from the project file location
          // Extract the directory path from the project file path
          // Handle both forward slashes (Unix) and backslashes (Windows)
          const normalizedPath = projectFilePath.replace(/\\/g, '/');
          const folderPath = normalizedPath.substring(0, normalizedPath.lastIndexOf('/'));
          project.folderPath = folderPath;
          
          console.log('Opening project from:', projectFilePath);
          console.log('Project folder path set to:', folderPath);
          
          currentProject.value = project;
          currentProjectFile.value = projectFilePath;
          await window.electronAPI.setCurrentProject(projectFilePath);
          await useRecentProjects().recordRecentProject(projectFilePath, project.name);

          // Persist migrated schema version so migrations don't re-run on next open
          if (wasMigrated) {
            saveProject();
          }
          
          // Restore cart-only items to memory
          const { clearCartOnlyItems, addCartOnlyItem } = useCartItems();
          clearCartOnlyItems();
          if (project.cartOnlyItems && project.cartOnlyItems.length > 0) {
            for (const item of project.cartOnlyItems) {
              addCartOnlyItem(item);
            }
          }
          
          // Load waveforms from disk asynchronously for all audio items.
          // Go through the reactive project, not the raw parsed object, so
          // a waveform arriving later re-renders the playlist rows and the
          // cart slots (the cart-only map holds these same objects).
          loadWaveformsAsync(currentProject.value!);
          
          // Validate visual media links (clear stale references)
          const { validateVisualMediaLinks } = useVisualMedia();
          validateVisualMediaLinks();
          
          return true;
        }
        console.error('Could not read project file:', result.error);
        return fail();
      }
      return false;
    } catch (error) {
      console.error('Error opening project:', error);
      return fail();
    }
  };

  // Load waveforms from disk asynchronously
  const loadWaveformsAsync = async (project: Project) => {
    const loadWaveformForItem = async (item: BaseItem) => {
      if (item.type === 'audio') {
        const audioItem = item as AudioItem;
        
        // Skip if waveform already loaded and valid
        if (audioItem.waveform && audioItem.waveform.peaks && audioItem.waveform.peaks.length > 0) {
          return;
        }
        
        try {
          const result = await window.electronAPI.readFile(resolveWaveformPath(project.folderPath, audioItem.waveformPath));
          if (result.success && result.data) {
            const waveformData = JSON.parse(result.data);

            // Validate waveform format
            if (waveformData.peaks && waveformData.peaks.length && waveformData.duration) {
              audioItem.waveform = waveformData;
            } else {
              console.warn(`Invalid waveform format for ${audioItem.displayName}, regenerating...`);
              regenerateWaveform(audioItem, project);
            }
          } else {
            // No waveform file exists, generate it
            regenerateWaveform(audioItem, project);
          }
        } catch (error) {
          console.warn(`Failed to load waveform for ${audioItem.displayName}`, error);
          regenerateWaveform(audioItem, project);
        }
      } else if (item.type === 'group') {
        // Recursively load waveforms for group children
        const groupItem = item as GroupItem;
        for (const child of groupItem.children) {
          await loadWaveformForItem(child);
        }
      }
    };
    
    // Load all waveforms. Cart-only items too: peaks are no longer stored
    // in the project file, so they need the same load-or-regenerate path.
    for (const item of project.items) {
      loadWaveformForItem(item);
    }
    for (const item of project.cartOnlyItems ?? []) {
      loadWaveformForItem(item);
    }
  };

  // Regenerate waveform using ffmpeg
  const regenerateWaveform = async (audioItem: AudioItem, project: Project) => {
    try {
      // Check if generateWaveform is available
      if (!window.electronAPI.generateWaveform) {
        console.warn('generateWaveform not implemented yet - waveform will not be regenerated');
        return;
      }

      const mediaPath = `${project.folderPath}/media/${audioItem.mediaFileName}`;
      const outputPath = resolveWaveformPath(project.folderPath, audioItem.waveformPath);

      // Generate waveform using ffmpeg (non-blocking)
      const result = await window.electronAPI.generateWaveform(mediaPath, outputPath);

      if (result.success) {
        // Load the generated waveform
        const waveformFile = await window.electronAPI.readFile(outputPath);
        if (waveformFile.success && waveformFile.data) {
          audioItem.waveform = JSON.parse(waveformFile.data);
          console.log(`Regenerated waveform for ${audioItem.displayName}`);
          
          // Manually trigger reactivity on the project ref
          if (currentProject.value === project) {
            triggerRef(currentProject);
          }
        }
      } else {
        console.error(`Failed to generate waveform for ${audioItem.displayName}:`, result.error);
      }
    } catch (error) {
      console.error(`Failed to regenerate waveform for ${audioItem.displayName}:`, error);
    }
  };

  // Save the current project
  const saveProjectImmediate = async (): Promise<boolean> => {
    try {
      if (!currentProject.value) return false;

      // Save cart-only items from memory to project
      const { cartOnlyItems } = useCartItems();
      currentProject.value.cartOnlyItems = Array.from(cartOnlyItems.value.values());

      currentProject.value.lastModified = new Date().toISOString();
      const projectFilePath = currentProjectFile.value
        ?? `${currentProject.value.folderPath}/${currentProject.value.name}.${PROJECT_EXTENSION}`;

      if (import.meta.client && window.electronAPI) {
        const result = await window.electronAPI.writeFile(
          projectFilePath,
          serializeProject(currentProject.value)
        );
        return result.success;
      }
      return false;
    } catch (error) {
      console.error('Error saving project:', error);
      return false;
    }
  };

  writeProject = saveProjectImmediate;

  // Debounced save — collapses rapid calls into a single write after 500ms
  const saveProject = (): void => {
    projectSaver.schedule();
  };

  // Flush any pending debounced save immediately (call before quit / project close)
  const flushPendingSave = (): Promise<boolean> => projectSaver.flush();

  // Explicit Save command: write now, dropping any pending debounced write
  const saveNow = (): Promise<boolean> => projectSaver.saveNow();

  // Register beforeunload to flush pending saves on app close (idempotent via flag)
  if (import.meta.client && !(window as any).__saveFlushRegistered) {
    (window as any).__saveFlushRegistered = true;
    window.addEventListener('beforeunload', () => {
      // Fallback for the close handshake — best-effort, browser may not wait for async
      projectSaver.flush();
    });
  }

  // Close the current project
  const closeProject = async () => {
    await flushPendingSave();
    await clearVisualOutputs();
    currentProject.value = null;
    currentProjectFile.value = null;
    selectedItem.value = null;
    // The engine owns the cues and their Howls: let it stop and release them
    await useAudioEngine().stopAllCues();
    
    // Clear cart-only items from memory
    const { clearCartOnlyItems } = useCartItems();
    clearCartOnlyItems();
  };

  // Update item indices recursively
  const updateIndices = (items: (AudioItem | GroupItem)[], parentIndex: number[] = []): void => {
    items.forEach((item, i) => {
      item.index = [...parentIndex, i];
      if (item.type === 'group') {
        updateIndices(item.children, item.index);
      }
    });
  };

  // Add an item to the project
  const addItem = (item: AudioItem | GroupItem, parentIndex?: number[]) => {
    if (!currentProject.value) return;

    if (parentIndex && parentIndex.length > 0) {
      // Add to a group
      const parent = findItemByIndex(parentIndex);
      if (parent && parent.type === 'group') {
        parent.children.push(item);
        updateIndices(parent.children, parentIndex);
      }
    } else {
      // Add to root
      currentProject.value.items.push(item);
      updateIndices(currentProject.value.items);
    }
    saveProject();
  };

  // Remove an item
  const removeItem = (uuid: string) => {
    if (!currentProject.value) return;

    const removeFromArray = (items: (AudioItem | GroupItem)[]): boolean => {
      const index = items.findIndex(item => item.uuid === uuid);
      if (index !== -1) {
        items.splice(index, 1);
        updateIndices(items);
        return true;
      }

      for (const item of items) {
        if (item.type === 'group') {
          if (removeFromArray(item.children)) {
            updateIndices(item.children, item.index);
            return true;
          }
        }
      }
      return false;
    };

    removeFromArray(currentProject.value.items);
    if (selectedItem.value?.uuid === uuid) {
      selectedItem.value = null;
    }
    saveProject();
  };

  // Find item by UUID
  const findItemByUuid = (uuid: string): AudioItem | GroupItem | null => {
    if (!currentProject.value) return null;

    const search = (items: (AudioItem | GroupItem)[]): AudioItem | GroupItem | null => {
      for (const item of items) {
        if (item.uuid === uuid) return item;
        if (item.type === 'group') {
          const found = search(item.children);
          if (found) return found;
        }
      }
      return null;
    };

    // First search in project items
    const found = search(currentProject.value.items);
    if (found) return found;

    // Also check cart-only items
    const { getCartOnlyItem } = useCartItems();
    return getCartOnlyItem(uuid);
  };

  // Find item by index
  const findItemByIndex = (index: number[]): AudioItem | GroupItem | null => {
    if (!currentProject.value) return null;

    // Cart slot addressing: [-1, slot] resolves against the active cart.
    // (Previously unsupported — the playlist traversal below cannot handle
    // a -1 root index — so remote/API cart triggers now work via this branch.)
    if (index.length >= 2 && index[0] === -1) {
      const cart = findActiveCart(currentProject.value);
      const cartItem = cart?.items.find(ci => ci.slot === index[1]);
      if (!cartItem) return null;
      const item = findItemByUuid(cartItem.itemUuid);
      return item && item.type === 'audio' ? item : null;
    }

    let items: (AudioItem | GroupItem)[] = currentProject.value.items;
    let currentItem: AudioItem | GroupItem | null = null;

    for (const idx of index) {
      if (idx >= items.length) return null;
      currentItem = items[idx];
      if (currentItem.type === 'group') {
        items = currentItem.children;
      }
    }

    return currentItem;
  };

  // Move item
  const moveItem = (fromIndex: number[], toIndex: number[]) => {
    if (!currentProject.value) return;

    const item = findItemByIndex(fromIndex);
    if (!item) return;

    // Remove from current position
    removeItem(item.uuid);

    // Add to new position
    if (toIndex.length === 1) {
      currentProject.value.items.splice(toIndex[0], 0, item);
      updateIndices(currentProject.value.items);
    } else {
      const parentIndex = toIndex.slice(0, -1);
      const parent = findItemByIndex(parentIndex);
      if (parent && parent.type === 'group') {
        parent.children.splice(toIndex[toIndex.length - 1], 0, item);
        updateIndices(parent.children, parentIndex);
      }
    }
  };

  // --- Visual display per-project flag ---
  // Defaults to true when absent so legacy projects keep current behavior.
  const visualDisplayEnabled = computed<boolean>(() => {
    return currentProject.value?.visualDisplayEnabled ?? true;
  });

  const setVisualDisplayEnabled = (value: boolean) => {
    if (!currentProject.value) return;
    if (currentProject.value.visualDisplayEnabled === value) return;
    currentProject.value.visualDisplayEnabled = value;
    saveProject();
  };

  // --- Default crossfade per-project setting ---
  // Defaults to 0 (disabled) when absent so legacy projects keep current behavior.
  const defaultCrossFade = computed<number>(() => {
    return currentProject.value?.defaultCrossFade ?? 0;
  });

  const setDefaultCrossFade = (value: number) => {
    if (!currentProject.value) return;
    const clamped = Math.max(0, Math.min(10, value));
    if (currentProject.value.defaultCrossFade === clamped) return;
    currentProject.value.defaultCrossFade = clamped;
    saveProject();
  };

  return {
    currentProject,
    selectedItem,
    selectedItems,
    waveformUpdateKey,
    triggerWaveformUpdate,
    toggleItemSelection,
    getSelectedItems,
    createNewProject,
    openProject,
    saveProject,
    saveNow,
    flushPendingSave,
    closeProject,
    addItem,
    removeItem,
    findItemByUuid,
    findItemByIndex,
    moveItem,
    updateIndices,
    visualDisplayEnabled,
    setVisualDisplayEnabled,
    defaultCrossFade,
    setDefaultCrossFade,
  };
};

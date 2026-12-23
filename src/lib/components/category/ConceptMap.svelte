<script lang="ts">
  import { Archive, ArrowLeft, ArrowRight, ChevronDown, ClipboardList, FileText, Filter, Layers, Link2, Minus, Plus, Search, Tag, Target } from "lucide-svelte";
  import { fade } from "svelte/transition";
  import { Pencil, Lock } from "lucide-svelte";
  import LinkDialog from "$lib/components/dialogs/LinkDialog.svelte";
  import { openUrl } from "$lib/store/appState.svelte";
  import type { Link } from "$lib/store/types";
  import MapArchiveBadge from "$lib/components/category/MapArchiveBadge.svelte";
  import ArchivedMapNotes from "$lib/components/category/ArchivedMapNotes.svelte";
  import { getMapArchive } from "$lib/utils/conceptMapArchive";
  import { mapArchiveMotion } from "$lib/utils/mapArchiveMotion";
  import { archiveMapNotes, updateMapArchiveOffset } from "$lib/store/appState.svelte";
  import Modal from "$lib/components/ui/Modal.svelte";
  import ConceptNoteCard from "$lib/components/category/ConceptNoteCard.svelte";
  import ConceptNoteEditor from "$lib/components/category/ConceptNoteEditor.svelte";
  import ConceptNotePreview from "$lib/components/category/ConceptNotePreview.svelte";
  import PendingNoteTasksPanel from "$lib/components/category/PendingNoteTasksPanel.svelte";
  import MapTagsPanel from "$lib/components/category/MapTagsPanel.svelte";
  import NoteTagBadges from "$lib/components/notes/NoteTagBadges.svelte";
  import { getAvailableNoteTags, getMapNotes, getSelectedMapNotes, noteMatchesTags, type NoteTagChanges } from "$lib/utils/noteTags";
  import { createNoteTag, deleteNoteTag, setNotesTags } from "$lib/store/appState.svelte";
  import { getMapTaskNotes } from "$lib/utils/conceptMapPendingNotes";
  import { NOTE_CARD_WIDTH, NOTE_CARD_HEIGHT, findNearbyNotePosition, groupNoteConnector, groupNotePath, noteCardEdge, layoutConceptGroups, layoutConceptNoteCards } from "$lib/utils/conceptNoteLayout";
  import type { ConceptNoteInput } from "$lib/store/appState.svelte";
  import { appState, goBack, saveConceptGroup, ungroupConcepts, setCategorySection, updateConceptNotes, updateMapElementPositions, duplicateMapSelection, updateConceptGeometry, reparentConceptNode, createMapNoteNode, createNoteOnConcept, updateConceptNote, deleteConceptNote, moveConceptNote, setNoteTaskDone } from "$lib/store/appState.svelte";
  import { showSnackbar } from "$lib/store/snackbar.svelte";
  import { CONCEPT_COLORS } from "$lib/utils/categoryUtils";
  import { canReparentConcept } from "$lib/utils/conceptReparent";
  import { conceptNodeVisual, conceptNodeWidth, conceptNodeHeight, resizeConceptGeometry } from "$lib/utils/conceptNodeVisual";
  import { canFocusMapFromHover, canPanMapWithSpace, isPointerInsideMap, isMouseMapOpenClick } from "$lib/utils/conceptMapKeyboard";
  import { DEFAULT_MAP_ROOT_POSITION, conceptBounds, fitConceptCamera, scheduleConceptCameraFit, zoomConceptCamera, preserveConceptCameraOnResize, wheelConceptCamera, isMapPanShortcut } from "$lib/utils/conceptMapViewport";
  import type { MapPoint, MapCamera } from "$lib/utils/conceptMapViewport";
  import type { ConceptNode } from "$lib/store/types";
  import { assignedGroupNoteIds, type GroupNoteDestination } from "$lib/utils/conceptGroupDissolution";
  import { CATEGORY_ROOT_TARGET, mapElementKey, type MapClipboard, type MapElementPosition } from "$lib/utils/conceptMapSelection";

  interface Props { categoryId: string; categoryName: string; }
  let { categoryId, categoryName }: Props = $props();

  const palette: Record<string, { stroke: string; pale: string; glow: string }> = {
    emerald: { stroke: "#0d9a72", pale: "#e6f9f1", glow: "#c0f3dd" },
    lime: { stroke: "#78a625", pale: "#f1f8de", glow: "#e4f5bd" },
    amber: { stroke: "#e59a27", pale: "#fff2db", glow: "#ffe1ad" },
    sky: { stroke: "#258cc8", pale: "#e3f4fc", glow: "#c8eafd" },
    teal: { stroke: "#15a78c", pale: "#e1f8f3", glow: "#c3f2e7" },
    violet: { stroke: "#8b76c7", pale: "#f0edfa", glow: "#e4dafb" },
    rose: { stroke: "#c77b8f", pale: "#fff0f2", glow: "#ffdce4" },
  };
  const allNodes = $derived(appState.appData?.__SYSTEM_CONCEPT_NODES__ ?? []);
  const mapRecords = $derived(allNodes.filter(node => node.category_id === categoryId));
  const nodes = $derived(mapRecords.filter(node => !node.is_group));
  const recordById = $derived(new Map(mapRecords.map(node => [node.id, node])));
  const archive = $derived(getMapArchive(mapRecords));
  const archiveCounts = $derived.by(() => {
    const counts = new Map<string, number>();
    for (const entry of archive.branches) counts.set(entry.ownerKey, (counts.get(entry.ownerKey) ?? 0) + 1);
    return counts;
  });
  let archiveOwner = $state<string | null>(null);
  let savingArchive = $state(false);
  let draggingArchiveBadge = $state(false);
  const savedArchiveOffsets = $derived(appState.appData?.__SYSTEM_CATEGORIES__[categoryId]?.map_archive_offsets ?? {});
  let archiveTrigger: HTMLElement | null = null;
  let contextMenu = $state<{ x: number; y: number } | null>(null);
  let contextArchiveButton = $state<HTMLButtonElement>();
  const archiveEntries = $derived(archive.branches.filter(entry => entry.ownerKey === archiveOwner).map(entry => ({
    ...entry, note: noteById.get(entry.noteId ?? ""),
    title: noteById.get(entry.noteId ?? "")?.title ?? recordById.get(entry.conceptId)?.title ?? "Nota sin título",
  })));
  const archiveTitle = $derived.by(() => {
    if (archiveOwner === CATEGORY_ROOT_TARGET) return categoryName;
    const node = recordById.get(archiveOwner ?? "");
    if (node) return noteById.get(node.primary_note_id ?? "")?.title ?? node.title;
    const entry = archive.entries.get(archiveOwner ?? "");
    if (entry?.noteId) return noteById.get(entry.noteId)?.title ?? "Nota sin título";
    return categoryName;
  });

  async function moveArchiveBadge(ownerKey: string, offset: MapPoint): Promise<void> {
    const targetCategory = categoryId;
    const write = mapWrite.then(() => updateMapArchiveOffset(targetCategory, ownerKey, offset));
    mapWrite = write.catch(() => undefined);
    try { await write; }
    catch (error) {
      showSnackbar(error instanceof Error ? error.message : "No se pudo guardar la posición del archivo.", "error");
      throw error;
    }
  }

  function openSelectionTags(): void {
    contextMenu = null;
    tagsMode = "assign";
    tagsOpen = true;
    pendingTasksOpen = false;
    queueMicrotask(() => mapViewport?.parentElement?.querySelector<HTMLElement>("#map-tags-panel input")?.focus({ preventScroll: true }));
  }

  function contextMenuKeyDown(event: KeyboardEvent): void {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const menu = event.currentTarget as HTMLElement;
    const buttons = [...menu.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]:not(:disabled)')];
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const index = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
      : (current + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
    buttons[index]?.focus();
  }

  function openArchive(key: string): void {
    archiveTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    archiveOwner = key;
    contextMenu = null;
    quickMenuId = null;
    spaceHeld = false;
  }

  function closeArchive(): void {
    archiveOwner = null;
    queueMicrotask(() => archiveTrigger?.isConnected ? archiveTrigger.focus({ preventScroll: true }) : mapViewport?.focus({ preventScroll: true }));
  }

  async function changeArchived(archived: boolean, keys = [...selectedNoteKeys]): Promise<void> {
    if (savingArchive || !keys.length) return;
    const targetCategory = categoryId;
    const positions = $state.snapshot(mapElements);
    contextMenu = null;
    quickMenuId = null;
    savingArchive = true;
    try {
      const write = mapWrite.then(() => archiveMapNotes(targetCategory, keys, archived, positions));
      mapWrite = write.catch(() => undefined);
      await write;
      if (categoryId === targetCategory) selectedKeys = new Set([...selectedKeys].filter(key => !archive.hidden.has(key)));
      showSnackbar(archived ? "Notas archivadas en su origen." : "Notas restauradas en el mapa.", "success");
    } catch (error) {
      showSnackbar(error instanceof Error ? error.message : "No se pudo actualizar el archivo de notas.", "error");
    } finally { savingArchive = false; }
  }

  function openContextMenu(event: MouseEvent): void {
    if (!mapViewport || archiveOwner !== null || savingArchive || draggingArchiveBadge || elementDrag || marquee || panDrag || resizeDrag || linkDrag || noteLinkDrag) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest("[data-map-archive-badge]")) return;
    const card = target?.closest<HTMLElement>(mapCardSelector);
    if (card) {
      const key = mapCardKey(card);
      if (archive.hidden.has(key)) return;
      if (!selectedKeys.has(key)) selectedKeys = new Set([key]);
    }
    if (!selectedNoteKeys.length) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = mapViewport.getBoundingClientRect();
    const keyboard = event.clientX === 0 && event.clientY === 0;
    const anchor = card?.getBoundingClientRect();
    contextMenu = {
      x: Math.max(8, Math.min(mapViewport.clientWidth - 260, (keyboard ? anchor?.left ?? rect.left + 16 : event.clientX) - rect.left)),
      y: Math.max(8, Math.min(mapViewport.clientHeight - 180, (keyboard ? anchor?.bottom ?? rect.top + 16 : event.clientY) - rect.top)),
    };
    quickMenuId = null;
    queueMicrotask(() => contextArchiveButton?.focus({ preventScroll: true }));
  }

  function archiveOffset(key: string): MapPoint {
    const owner = archive.parents.get(key);
    const source = layoutById.get(key) ?? notePlacements.find(card => card.key === key);
    const parent = layoutById.get(owner ?? "") ?? notePlacements.find(card => card.key === owner) ?? rootPosition;
    if (!source) return { x: 0, y: 20 };
    const dx = parent.x - source.x, dy = parent.y - source.y;
    const factor = Math.min(1, 110 / Math.max(1, Math.hypot(dx, dy)));
    return { x: dx * factor, y: dy * factor };
  }
  let groupDialogOpen = $state(false);
  let groupTitle = $state("");
  let editingGroupId = $state<string | undefined>(undefined);
  let groupMembers = $state<string[]>([]);
  let savingGroup = $state(false);
  let dissolvingGroup = $state(false);
  let groupDestinations = $state<Record<string, string>>({});
  const editedGroup = $derived(editingGroupId ? recordById.get(editingGroupId) : undefined);
  const groupNotesToReassign = $derived(editedGroup ? assignedGroupNoteIds(editedGroup) : []);
  const canDissolveGroup = $derived(groupNotesToReassign.every(noteId => Boolean(groupDestinations[noteId])));

  const allNotes = $derived((appState.appData?.__SYSTEM_TASKS__ ?? []).filter((item) => item.type === "note"));
  const noteById = $derived(new Map(allNotes.map((note) => [note.id, note])));
  type MapLink = { categoryId: string; link: Link; index: number };
  let linkDialog = $state<{ categoryId: string; noteId: string; editing?: MapLink } | null>(null);
  const mapLinks = $derived.by(() => {
    const result = new Map<string, MapLink[]>();
    for (const category of Object.values(appState.appData?.__SYSTEM_CATEGORIES__ ?? {})) {
      category.links.forEach((link, index) => {
        if (!link.map_note_id) return;
        const entries = result.get(link.map_note_id) ?? [];
        entries.push({ categoryId: category.id, link, index });
        result.set(link.map_note_id, entries);
      });
    }
    return result;
  });

  function linkLabel(link: Link) {
    if (link.title && link.title !== link.url) return link.title;
    try {
      const url = new URL(link.url);
      if (url.hostname === "github.com") return url.pathname.split("/")[2] || url.hostname;
      if (url.hostname === "x.com") return "X · @" + url.pathname.split("/")[1];
      return url.hostname.replace(/^www\./, "");
    } catch { return link.url; }
  }
  const mapNotes = $derived(getMapNotes(mapRecords, allNotes));
  const tagOptions = $derived(getAvailableNoteTags(allNotes, appState.appData?.__SYSTEM_NOTE_TAGS__));
  let tagsOpen = $state(false);
  let tagsMode = $state<"filter" | "assign">("filter");
  let selectedTags = $state<string[]>([]);
  let savingTag = $state(false);
  let tagsButton = $state<HTMLButtonElement>();
  const activeTags = $derived(selectedTags.filter(tag => tagOptions.includes(tag)));

  function closeTags(): void {
    tagsOpen = false;
    tagsButton?.focus();
  }

  function dismissTagsOutside(event: PointerEvent): void {
    if (contextMenu && event.target instanceof Element && !event.target.closest("[data-map-context-menu]")) contextMenu = null;
    if (tagsOpen && event.target instanceof Element && !event.target.closest("[data-map-tag-controls]")) {
      // Leave focus and the pointer event with the map so selection and dragging still work.
      tagsOpen = false;
    }
  }

  async function assignSelectionTags(changes: NoteTagChanges): Promise<void> {
    if (savingTag) return;
    const ids = selectedMapNotes.map(note => note.id);
    savingTag = true;
    try {
      const write = mapWrite.then(() => setNotesTags(ids, changes));
      mapWrite = write.catch(() => undefined);
      await write;
      showSnackbar(ids.length === 1 ? "Etiquetas actualizadas en la nota seleccionada." : `Etiquetas actualizadas en ${ids.length} notas.`, "success");
    } finally { savingTag = false; }
  }

  async function changeTag(name: string, remove = false): Promise<void> {
    if (savingTag) return;
    savingTag = true;
    try {
      const write = mapWrite.then(async () => {
        if (remove) {
          await deleteNoteTag(name);
          selectedTags = selectedTags.filter(tag => tag.toLocaleLowerCase() !== name.toLocaleLowerCase());
        } else await createNoteTag(name);
      });
      mapWrite = write.catch(() => undefined);
      await write;
    } finally { savingTag = false; }
  }
  const mapTaskNotes = $derived(getMapTaskNotes(mapRecords, noteById, categoryName));
  const pendingTaskNotes = $derived(mapTaskNotes.filter(entry => entry.pending.length > 0));
  const completedTaskNotes = $derived(mapTaskNotes.filter(entry => entry.completed.length > 0));
  let pendingTasksOpen = $state(false);
  let savingNoteTask = $state(false);
  let pendingTasksButton = $state<HTMLButtonElement>();
  const editingNote = $derived(allNotes.find((item) => item.id === editingNoteId) ?? null);
  const linkedNoteCandidates = $derived(allNotes.filter((note) => {
    const q = pickerSearch.toLocaleLowerCase().trim();
    return !q || (note.title + " " + note.comment).toLocaleLowerCase().includes(q);
  }));
  let search = $state("");
  let camera = $state<MapCamera>({ x: 0, y: 0, scale: 1 });
  // Manual zoom keeps its focus until Centrar is pressed or another map opens.
  let autoFitOnResize = true;
  let mapViewport = $state<HTMLDivElement | null>(null);
  let spaceHeld = $state(false);
  // Last physical pointer coordinates survive captured drag gestures, which
  // can temporarily suppress pointerenter/pointerleave in the WebView.
  let lastPointerPosition: MapPoint | null = null;
  let isPanning = $state(false);
  let isDragging = $state(false);
  let dragPositions = $state<Record<string, MapPoint>>({});
  let resizeDraftWidths = $state<Record<string, number>>({});
  type ResizeDrag = {
    id: string; pointerId: number; startX: number; startY: number;
    origin: MapPoint; width: number; moved: boolean;
  };
  let resizeDrag = $state<ResizeDrag | null>(null);
  type LinkDrag = {
    conceptId: string; pointerId: number; startX: number; startY: number;
    currentX: number; currentY: number;
  };
  let linkDrag = $state<LinkDrag | null>(null);
  let linkHoverTargetId = $state<string | null>(null);
  let quickMenuId = $state<string | null>(null);
  let noteEditorOpen = $state(false);
  // Undefined means an existing note or a linked-note card is being edited.
  // null means a new top-level map note; a string means a new child note.
  let newMapParentId = $state<string | null | undefined>(undefined);
  let newMapParentNoteId = $state<string | undefined>(undefined);
  let creatingGroupNote = $state(false);
  let editingNoteId = $state<string | null>(null);
  let noteTargetConceptId = $state<string | null>(null);
  let showNotePicker = $state(false);
  let pickerSearch = $state("");
  let notePositionOverlay = $state<Record<string, MapPoint>>({});
  let noteCardHeights = $state<Record<string, number>>({});
  let nodeCardHeights = $state<Record<string, number>>({});
  let truncatedNotes = $state<Record<string, boolean>>({});
  type NoteLinkDrag = {
    noteId: string; sourceConceptId: string; pointerId: number;
    x: number; y: number; currentX: number; currentY: number;
  };
  let noteLinkDrag = $state<NoteLinkDrag | null>(null);
  let noteHoverTargetId = $state<string | null>(null);
  let suppressNoteClick = false;
  let savingLink = $state(false);
  let suppressNodeClick = false;
  let selectedKeys = $state(new Set<string>());
  const selectedNoteKeys = $derived([...selectedKeys].filter(key => key !== CATEGORY_ROOT_TARGET));
  const selectedMapNotes = $derived(getSelectedMapNotes(mapRecords, allNotes, selectedKeys));

  const mapCardSelector = "[data-concept-node], [data-note-key], [data-map-root]";
  let marquee = $state<{
    pointerId: number; start: MapPoint; end: MapPoint;
    baseKeys: ReadonlySet<string>; clickKey?: string;
  } | null>(null);
  const selectionBox = $derived(marquee && {
    left: Math.min(marquee.start.x, marquee.end.x),
    right: Math.max(marquee.start.x, marquee.end.x),
    top: Math.min(marquee.start.y, marquee.end.y),
    bottom: Math.max(marquee.start.y, marquee.end.y),
  });
  let elementDrag = $state<{
    pointerId: number; start: MapPoint; delta: MapPoint; moved: boolean; fromNote: boolean;
    origins: Record<string, MapElementPosition>;
  } | null>(null);
  let clipboard: MapClipboard | null = null;
  let pasteOffset = 0;
  let mapWrite = Promise.resolve();
  let rootElement = $state<HTMLDivElement | null>(null);
  const savedRootPosition = $derived(appState.appData?.__SYSTEM_CATEGORIES__[categoryId]?.map_root_position);
  const rootDragOrigin = $derived(elementDrag?.moved ? elementDrag.origins[CATEGORY_ROOT_TARGET] : undefined);
  const rootPosition = $derived(rootDragOrigin && elementDrag
    ? { x: rootDragOrigin.x + elementDrag.delta.x, y: rootDragOrigin.y + elementDrag.delta.y }
    : dragPositions[CATEGORY_ROOT_TARGET] ?? savedRootPosition ?? DEFAULT_MAP_ROOT_POSITION);
  let panDrag = $state<{ pointerId: number; startX: number; startY: number; originX: number; originY: number } | null>(null);
  let sectionMenu = $state(false);
  let initializedCategoryId: string | null = null;

  const visibleNodes = $derived(nodes.filter((node) => {
    const query = search.trim().toLocaleLowerCase();
    if (!query) return true;
    const id = node.primary_note_id ?? "";
    const note = noteById.get(id);
    return [node.title, node.icon === "Lock" ? "" : note?.comment,
      ...(note?.links ?? []).map(link => link.title + " " + link.url),
      ...(mapLinks.get(id) ?? []).map(({ link }) => link.title + " " + link.url),
      ...(appState.appData?.__SYSTEM_FLOWS__ ?? []).filter(f => f.linked_note_ids.includes(id)).map(f => f.title)
    ].join(" ").toLocaleLowerCase().includes(query);
  }));

  // New concepts start in a radial layout. After a node is dragged, its
  // explicit saved position takes priority and never gets overwritten by layout.
  type Positioned = { node: ConceptNode; x: number; y: number; depth: number; color: string };
  const layout = $derived.by(() => {
    const allIds = new Set(nodes.map((node) => node.id));
    const childrenByParent = new Map<string, ConceptNode[]>();
    const roots: ConceptNode[] = [];
    const linkedNoteChildren: ConceptNode[] = [];
    for (const node of nodes) {
      if (node.parent_note_id) {
        linkedNoteChildren.push(node);
      } else if (!node.parent_id || !allIds.has(node.parent_id)) {
        roots.push(node);
      } else {
        const siblings = childrenByParent.get(node.parent_id) ?? [];
        siblings.push(node);
        childrenByParent.set(node.parent_id, siblings);
      }
    }
    const visited = new Set<string>();
    const result: Positioned[] = [];
    const put = (node: ConceptNode, angle: number, sector: number, depth: number): void => {
      if (visited.has(node.id)) return;
      visited.add(node.id);
      const radius = depth === 1 ? 235 : depth === 2 ? 415 : 415 + (depth - 2) * 175;
      const automatic = {
        x: DEFAULT_MAP_ROOT_POSITION.x + Math.cos(angle) * radius,
        y: DEFAULT_MAP_ROOT_POSITION.y + Math.sin(angle) * radius,
      };
      const origin = elementDrag?.moved ? elementDrag.origins[node.id] : undefined;
      const position = origin && elementDrag
        ? { x: origin.x + elementDrag.delta.x, y: origin.y + elementDrag.delta.y }
        : dragPositions[node.id] ?? node.position ?? automatic;
      result.push({ node, x: position.x, y: position.y, depth, color: node.color in palette ? node.color : "emerald" });
      const kids = childrenByParent.get(node.id) ?? [];
      const spread = Math.min(sector * .86, Math.PI * .80);
      kids.forEach((child, index) => put(child,
        angle + (index - (kids.length - 1) / 2) * spread / Math.max(1, kids.length - 1),
        spread / Math.max(1, kids.length), depth + 1));
    };
    roots.forEach((root, index) => put(root, -Math.PI / 2 + index * (2 * Math.PI / roots.length), 2 * Math.PI / roots.length, 1));
    for (const child of linkedNoteChildren) put(child, Math.PI / 2, Math.PI / 2, 2);
    return result;
  });
  const layoutById = $derived(new Map(layout.map((position) => [position.node.id, position])));
  const renderedLayout = $derived(layout.filter(position => !archive.hidden.has(position.node.id)));
  const noteAnchors = $derived(layout.map((position) => ({
    node: position.node, x: position.x, y: position.y,
    width: resizeDraftWidths[position.node.id] ??
      conceptNodeWidth(position.node.title, position.depth, position.node.width),
    height: nodeCardHeights[position.node.id] || (conceptNodeHeight(position.node.title, position.depth,
      resizeDraftWidths[position.node.id] ?? conceptNodeWidth(position.node.title, position.depth, position.node.width)) + (noteById.get(position.node.primary_note_id ?? "")?.comment?.trim() ? 40 : 0)),
  })));
  const ordinaryAnchors = $derived(noteAnchors.map(anchor => ({
    ...anchor, node: { ...anchor.node, linked_note_ids: anchor.node.linked_note_ids.filter(id => !anchor.node.group_note_ids?.includes(id)) },
  })));
  const ordinaryCards = $derived(layoutConceptNoteCards(ordinaryAnchors, new Set(noteById.keys()), { ...rootPosition, width: 390, height: rootElement?.offsetHeight ?? 140 }));
  const savedGroupCards = $derived(mapRecords.flatMap(node => (node.group_note_ids ?? []).flatMap(noteId => {
    const point = node.note_positions[noteId];
    const note = noteById.get(noteId);
    const key = node.id + "::" + noteId;
    const height = noteCardHeights[key] || 80 + (note?.comment.trim() ? 60 : 0) +
      (note && (note.links.length || note.documents.length || note.images.length) ? 24 : 0);
    return point ? [{ conceptId: node.id, noteId, key, color: node.color, height, ...point }] : [];
  })));
  const groupMemberCards = $derived([...ordinaryCards, ...savedGroupCards].map(card => {
    const origin = elementDrag?.moved ? elementDrag.origins[card.key] : undefined;
    const point = origin && elementDrag
      ? { x: origin.x + elementDrag.delta.x, y: origin.y + elementDrag.delta.y }
      : notePositionOverlay[card.key] ?? card;
    return { ...card, ...point };
  }));
  const groups = $derived(layoutConceptGroups(noteAnchors.filter(anchor => !archive.hidden.has(anchor.node.id)), mapRecords,
    groupMemberCards.filter(card => !archive.hidden.has(card.key))));
  const groupAnchors = $derived(mapRecords.filter(node => node.is_group).map(node => {
    const box = groups.get(node.id);
    return { node, x: box ? (box.left + box.right) / 2 : 650,
      y: box ? box.bottom : 440, width: 0, height: 0 };
  }));
  const notePlacements = $derived(layoutConceptNoteCards([...noteAnchors, ...groupAnchors], new Set(noteById.keys()), {
    ...rootPosition, width: 390, height: rootElement?.offsetHeight ?? 140,
  }, groups));
  const shownNotes = $derived(notePlacements.filter(placement => !archive.hidden.has(placement.key)).map((placement) => {
    const origin = elementDrag?.moved ? elementDrag.origins[placement.key] : undefined;
    const point = origin && elementDrag
      ? { x: origin.x + elementDrag.delta.x, y: origin.y + elementDrag.delta.y }
      : notePositionOverlay[placement.key] ?? ordinaryCards.find(card => card.key === placement.key) ?? placement;
    return { ...placement, x: point.x, y: point.y };
  }));
  const shownNoteByKey = $derived(new Map(shownNotes.map(note => [note.key, note])));
  const mapElements = $derived([
    { conceptId: CATEGORY_ROOT_TARGET, ...rootPosition },
    ...renderedLayout.map(({ node, x, y }): MapElementPosition => ({ conceptId: node.id, x, y })),
    ...shownNotes.map(({ conceptId, noteId, x, y }): MapElementPosition => ({ conceptId, noteId, x, y })),
  ]);
  const archiveBadges = $derived.by(() => {
    const elements = new Map(mapElements.map(element => [mapElementKey(element), element]));
    return [...archiveCounts].flatMap(([key, count]) => {
      const element = elements.get(key);
      if (!element) return [];
      const anchor = noteAnchors.find(anchor => anchor.node.id === key);
      const width = key === CATEGORY_ROOT_TARGET ? 390 : element.noteId ? NOTE_CARD_WIDTH : anchor?.width ?? 300;
      const height = key === CATEGORY_ROOT_TARGET ? rootElement?.offsetHeight ?? 140
        : element.noteId ? noteCardHeights[key] || NOTE_CARD_HEIGHT : anchor?.height ?? 60;
      const offset = savedArchiveOffsets[key];
      return [{ key, count, x: element.x, y: element.y, width, height, offset }];
    });
  });

  function fittedCamera(): MapCamera | null {
    if (!mapViewport || mapViewport.clientWidth <= 0 || mapViewport.clientHeight <= 0) return null;
    const elements = [...renderedLayout.map((position) => ({
      x: position.x,
      y: position.y,
      width: resizeDraftWidths[position.node.id] ??
        conceptNodeWidth(position.node.title, position.depth, position.node.width),
      height: (nodeCardHeights[position.node.id] || conceptNodeHeight(position.node.title, position.depth, resizeDraftWidths[position.node.id] ??
        conceptNodeWidth(position.node.title, position.depth, position.node.width))) + 78,
    })), ...shownNotes.map((note) => ({
      x: note.x, y: note.y, width: NOTE_CARD_WIDTH, height: noteCardHeights[note.key] || NOTE_CARD_HEIGHT,
    })), ...archiveBadges.map(badge => ({
      x: badge.x + (badge.offset?.x ?? badge.width / 2 + 35.5), y: badge.y + (badge.offset?.y ?? 0), width: 48, height: 48,
    })), ...[...groups.values()].map(group => ({
      x: (group.left + group.right) / 2, y: (group.top + group.bottom - 32) / 2,
      width: group.width, height: group.height + 32,
    }))];
    const rootHeight = Math.max(170, rootElement?.offsetHeight ?? 0);
    const bounds = conceptBounds(elements, {
      centerX: rootPosition.x, centerY: rootPosition.y, centerWidth: 420, centerHeight: rootHeight,
    });
    const rootOnTop = Boolean(savedRootPosition || dragPositions[CATEGORY_ROOT_TARGET]) &&
      elements.every(element => element.y - element.height / 2 >= rootPosition.y - rootHeight / 2);
    return fitConceptCamera(bounds, mapViewport.clientWidth, mapViewport.clientHeight, 24, rootOnTop);
  }

  function fitContent(): void {
    const fitted = fittedCamera();
    if (fitted) {
      autoFitOnResize = true;
      camera = fitted;
    }
  }

  function focusBranch(id: string): void {
    if (!mapViewport) return;
    const branch = new Set([id]);
    for (const parent of branch) {
      for (const { node } of renderedLayout) {
        if (node.parent_id === parent) branch.add(node.id);
      }
    }
    const cards = noteAnchors.filter(p => branch.has(p.node.id));
    const center = cards.find(p => p.node.id === id);
    if (!center) return;
    const bounds = conceptBounds([...cards, ...shownNotes.filter(n => branch.has(n.conceptId))
      .map(n => ({ ...n, width: NOTE_CARD_WIDTH, height: noteCardHeights[n.key] || NOTE_CARD_HEIGHT }))],
      { centerX: center.x, centerY: center.y, margin: 35 });
    autoFitOnResize = false;
    camera = fitConceptCamera(bounds, mapViewport.clientWidth, mapViewport.clientHeight);
  }

  function zoomByFactor(factor: number, anchor?: MapPoint): void {
    if (!mapViewport) return;
    const zoomed = zoomConceptCamera(camera, anchor ?? {
      x: mapViewport.clientWidth / 2, y: mapViewport.clientHeight / 2,
    }, factor);
    if (zoomed.scale === camera.scale) return;
    autoFitOnResize = false;
    camera = zoomed;
  }

  function navigateMap(event: WheelEvent): void {
    if (!mapViewport || event.defaultPrevented || noteEditorOpen || showNotePicker || groupDialogOpen || archiveOwner !== null) return;
    const next = wheelConceptCamera(camera, event, mapViewport.getBoundingClientRect());
    if (!next) return;
    event.preventDefault();
    if (elementDrag || marquee || draggingArchiveBadge || panDrag || resizeDrag || linkDrag || noteLinkDrag) return;
    autoFitOnResize = false;
    camera = next;
  }

  function isPointerCurrentlyOverMap(): boolean {
    const rect = mapViewport?.getBoundingClientRect() ?? null;
    return isPointerInsideMap(lastPointerPosition, rect);
  }

  function trackPointerPosition(event: PointerEvent): void {
    lastPointerPosition = { x: event.clientX, y: event.clientY };
    if (!isPointerCurrentlyOverMap() && !panDrag) spaceHeld = false;
  }

  function restoreMapKeyboardFocus(): void {
    // Wait until the pointer capture and its synthetic click have completed.
    queueMicrotask(focusMapElementIfAllowed);
  }

  function focusMapElementIfAllowed(): void {
    if (linkDialog) return;
    const viewport = mapViewport;
    if (!viewport || !canFocusMapFromHover({
      windowFocused: document.hasFocus(),
      pointerOverMap: isPointerCurrentlyOverMap(),
      detailOpen: false,
      overlayOpen: noteEditorOpen || showNotePicker || groupDialogOpen || archiveOwner !== null,
    })) return;
    viewport.focus({ preventScroll: true });
  }

  function activateMapOnHover(event: PointerEvent): void {
    trackPointerPosition(event);
    focusMapElementIfAllowed();
  }

  function releaseKeyboardOnBlur(): void {
    spaceHeld = false;
    lastPointerPosition = null;
    if (panDrag) { panDrag = null; isPanning = false; }
  }

  function leaveMap(event: PointerEvent): void {
    // Never trust pointerleave alone during setPointerCapture() on a node.
    trackPointerPosition(event);
  }

  function keyDown(event: KeyboardEvent): void {
    if (linkDialog) return;
    if (draggingArchiveBadge) return;
    if (archiveOwner !== null) return;
    if (contextMenu) {
      if (event.key === "Escape" || event.key === "Tab") {
        contextMenu = null;
        if (event.key === "Escape") { event.preventDefault(); mapViewport?.focus({ preventScroll: true }); }
      }
      return;
    }
    const target = event.target as HTMLElement | null;
    if (target?.closest("[data-map-tag-controls]")) {
      if (event.key === "Escape" && tagsOpen) { event.preventDefault(); closeTags(); }
      return;
    }
    if (target?.closest("[data-map-task-controls]")) {
      if (event.key === "Escape" && pendingTasksOpen) closePendingTasks();
      return;
    }
    const editable = Boolean(target?.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "") ||
      target?.closest('[contenteditable="true"]'));
    if (!editable && !noteEditorOpen && !showNotePicker && !groupDialogOpen && mapViewport &&
      (mapViewport.contains(target) || isPointerCurrentlyOverMap())) {
      if (event.key === "Escape" && (marquee || selectedKeys.size)) {
        event.preventDefault();
        marquee = null;
        selectedKeys = new Set();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey &&
        !elementDrag && !marquee && !panDrag && !linkDrag && !noteLinkDrag && !resizeDrag) {
        const key = event.key.toLowerCase();
        if (key === "a") {
          event.preventDefault();
          selectedKeys = new Set(mapElements.map(mapElementKey));
        } else if (key === "c" && selectedKeys.size && !window.getSelection()?.toString()) {
          event.preventDefault();
          copySelection();
        } else if (key === "v" && clipboard) {
          event.preventDefault();
          if (!event.repeat) pasteSelection(clipboard);
        }
      }
    }
    if (!isMapPanShortcut(event)) return;
    // On Windows the WebView can own keyboard focus while the parent window's
    // native focus query returns false.
    if (!canPanMapWithSpace({
      windowFocused: document.hasFocus(),
      pointerOverMap: isPointerCurrentlyOverMap(),
      isEditableTarget: editable,
      detailOpen: false,
      overlayOpen: noteEditorOpen || showNotePicker || groupDialogOpen || archiveOwner !== null,
    })) return;

    // Capture-phase keyboard interception prevents a focused draggable
    // button from converting Space into an unwanted synthetic click.
    event.preventDefault();
    event.stopPropagation();
    spaceHeld = true;
    focusMapElementIfAllowed();
  }

  function keyUp(event: KeyboardEvent): void {
    if (event.code !== "Space") return;
    if (spaceHeld) {
      event.preventDefault();
      event.stopPropagation();
    }
    spaceHeld = false;
  }

  function cancelGestures(): void {
    elementDrag = null;
    marquee = null;
    panDrag = null;
    isPanning = false;
    isDragging = false;
    spaceHeld = false;
    lastPointerPosition = null;
    dragPositions = {};
    resizeDraftWidths = {};
    resizeDrag = null;
    linkDrag = null;
    linkHoverTargetId = null;
    noteLinkDrag = null;
    noteHoverTargetId = null;
    notePositionOverlay = {};
    quickMenuId = null;
  }

  // Rebind the listeners when the map view mounts again after opening a note.
  $effect(() => {
    const viewport = mapViewport;
    if (!viewport) return;
    const targetCategoryId = categoryId;
    viewport.addEventListener("wheel", navigateMap, { passive: false });
    let cancelResizeFit: (() => void) | undefined;
    let windowWidth = window.innerWidth;
    let windowHeight = window.innerHeight;
    let pixelRatio = window.devicePixelRatio;
    let resolution = window.matchMedia(`(resolution: ${pixelRatio}dppx)`);

    const resizeWindow = (): void => {
      const nextRatio = window.devicePixelRatio;
      if (windowWidth === window.innerWidth && windowHeight === window.innerHeight && pixelRatio === nextRatio) return;
      windowWidth = window.innerWidth;
      windowHeight = window.innerHeight;
      if (pixelRatio !== nextRatio) {
        resolution.removeEventListener("change", resizeWindow);
        pixelRatio = nextRatio;
        resolution = window.matchMedia(`(resolution: ${pixelRatio}dppx)`);
        resolution.addEventListener("change", resizeWindow);
      }
      cancelResizeFit?.();
      if (!autoFitOnResize) return;
      cancelResizeFit = scheduleConceptCameraFit(() => {
        // A camera change during a captured gesture would move its drop target.
        if (elementDrag || panDrag || marquee || resizeDrag || linkDrag || noteLinkDrag || draggingArchiveBadge) return null;
        return fittedCamera();
      }, fitted => {
        if (categoryId === targetCategoryId) camera = fitted;
      }, requestAnimationFrame, cancelAnimationFrame, 150, () => autoFitOnResize);
    };
    window.addEventListener("resize", resizeWindow);
    resolution.addEventListener("change", resizeWindow);
    let lastWidth = viewport.clientWidth;
    let lastHeight = viewport.clientHeight;
    const observer = new ResizeObserver(() => {
      const width = viewport.clientWidth;
      const height = viewport.clientHeight;
      if (width > 0 && height > 0 && lastWidth > 0 && lastHeight > 0
        && (width !== lastWidth || height !== lastHeight)) {
        // Preserve focus for panel/sidebar changes and while the window resizes.
        // Window/monitor changes fit afterward only while automatic fit is active.
        camera = preserveConceptCameraOnResize(camera, lastWidth, lastHeight, width, height);
      }
      lastWidth = width;
      lastHeight = height;
    });
    observer.observe(viewport);
    return () => {
      cancelResizeFit?.();
      window.removeEventListener("resize", resizeWindow);
      resolution.removeEventListener("change", resizeWindow);
      observer.disconnect();
      viewport.removeEventListener("wheel", navigateMap);
    };
  });

  $effect(() => {
    // Saving replaces the parent category object, so this effect can run again
    // even when its ID is unchanged. Only entering a different map should fit it.
    if (!mapViewport) return;
    if (initializedCategoryId === categoryId) return;
    initializedCategoryId = categoryId;
    autoFitOnResize = true;
    search = "";
    selectedKeys = new Set();
    groupDialogOpen = false;
    pendingTasksOpen = false;
    tagsOpen = false;
    archiveOwner = null;
    contextMenu = null;
    draggingArchiveBadge = false;
    selectedTags = [];
    clipboard = null;
    cancelGestures();
    // offsetHeight bindings arrive through ResizeObserver after the first frame.
    // Wait for the resulting note positions and bounds to settle before fitting.
    return scheduleConceptCameraFit(fittedCamera, fitted => { camera = fitted; },
      requestAnimationFrame, cancelAnimationFrame, 0, () => autoFitOnResize);
  });

  function nodePointerDown(event: PointerEvent, id: string): void {
    if (event.button !== 0 || spaceHeld || event.ctrlKey) return;
    event.stopPropagation();
    suppressNodeClick = false;
    startElementDrag(event, id, false);
  }

  function rootPointerDown(event: PointerEvent): void {
    if (event.button !== 0 || spaceHeld || event.ctrlKey || !event.isPrimary) return;
    event.stopPropagation();
    startElementDrag(event, CATEGORY_ROOT_TARGET, false);
  }

  function resizePointerDown(event: PointerEvent, id: string, width: number): void {
    if (event.button !== 0 || spaceHeld || savingArchive) return;
    const current = layoutById.get(id);
    if (!current) return;
    event.preventDefault();
    event.stopPropagation();
    resizeDrag = {
      id, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY,
      origin: { x: current.x, y: current.y }, width, moved: false,
    };
    (event.currentTarget as HTMLButtonElement).setPointerCapture(event.pointerId);
  }

  /** Drag an existing relationship to another concept or the category root. */
  function linkPointerDown(event: PointerEvent, conceptId: string): void {
    if (event.button !== 0 || spaceHeld || savingLink || savingArchive) return;
    const origin = layoutById.get(conceptId);
    if (!origin) return;
    event.preventDefault();
    event.stopPropagation();
    linkHoverTargetId = null;
    linkDrag = {
      conceptId, pointerId: event.pointerId,
      startX: origin.x, startY: origin.y,
      currentX: origin.x, currentY: origin.y,
    };
    (event.currentTarget as HTMLButtonElement).setPointerCapture(event.pointerId);
  }

  function findLinkDropTarget(event: PointerEvent, sourceId: string): string | null {
    // Pointer capture is active on the drag handle. Hit-test the real screen
    // position instead of event.target, which always remains the handle.
    const underlying = document.elementFromPoint(event.clientX, event.clientY);
    if (!(underlying instanceof Element)) return null;
    const concept = underlying.closest<HTMLElement>("[data-concept-node]");
    const possibleId = concept?.dataset.conceptNode;
    if (possibleId && canReparentConcept(nodes, sourceId, possibleId)) {
      return possibleId;
    }
    const root = underlying.closest<HTMLElement>("[data-map-root]");
    if (root && canReparentConcept(nodes, sourceId, null)) {
      return CATEGORY_ROOT_TARGET;
    }
    return null;
  }

  async function commitLinkDrop(sourceId: string, targetId: string): Promise<void> {
    savingLink = true;
    try {
      const newParentId = targetId === CATEGORY_ROOT_TARGET ? null : targetId;
      // The hierarchy can change all automatic radial sectors. Freeze the
      // existing layout while changing the parent for a seamless connection.
      await reparentConceptNode(sourceId, newParentId, layout.map(({ node, x, y }) => ({
        id: node.id, x, y,
      })));
      showSnackbar("Jerarquía del mapa actualizada.", "success");
    } catch (error) {
      showSnackbar(error instanceof Error ? error.message : "No se pudo cambiar la conexión.", "error");
    } finally {
      savingLink = false;
    }
  }

  function startNoteDrag(event: PointerEvent, key: string): void {
    if (event.button !== 0 || spaceHeld || event.ctrlKey || savingLink) return;
    event.stopPropagation();
    suppressNoteClick = false;
    startElementDrag(event, key, true);
  }

  function startElementDrag(event: PointerEvent, key: string, fromNote: boolean): void {
    if (savingArchive || archiveOwner !== null) return;
    if (!event.isPrimary || elementDrag || marquee || panDrag || resizeDrag || linkDrag || noteLinkDrag) return;
    const keys = selectedKeys.has(key) ? selectedKeys : new Set([key]);
    const origins = Object.fromEntries(mapElements.map(element => [mapElementKey(element), element] as const)
      .filter(([key]) => keys.has(key)));
    if (!origins[key]) return;
    elementDrag = {
      pointerId: event.pointerId, start: { x: event.clientX, y: event.clientY },
      delta: { x: 0, y: 0 }, origins, moved: false, fromNote,
    };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  function startNoteLink(event: PointerEvent, conceptId: string, noteId: string, key: string): void {
    if (event.button !== 0 || spaceHeld || savingLink || savingArchive) return;
    const note = shownNotes.find((entry) => entry.key === key);
    if (!note) return;
    event.preventDefault();
    noteHoverTargetId = null;
    noteLinkDrag = {
      noteId, sourceConceptId: conceptId, pointerId: event.pointerId,
      x: note.x, y: note.y, currentX: note.x, currentY: note.y,
    };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  function findNoteDropTarget(event: PointerEvent, sourceConceptId: string): string | null {
    const underlying = document.elementFromPoint(event.clientX, event.clientY);
    if (!(underlying instanceof Element)) return null;
    const groupId = underlying.closest<HTMLElement>("[data-map-group]")?.dataset.mapGroup;
    if (groupId && groupId !== sourceConceptId && groups.has(groupId)) return groupId;
    if (recordById.get(sourceConceptId)?.group_note_ids?.includes(noteLinkDrag?.noteId ?? "")) return null;
    const target = underlying.closest<HTMLElement>("[data-concept-node]")?.dataset.conceptNode;
    return target && target !== sourceConceptId && nodes.some((node) => node.id === target) ? target : null;
  }

  async function commitNoteLink(sourceId: string, noteId: string, targetId: string, position: MapPoint): Promise<void> {
    savingLink = true;
    try {
      await moveConceptNote(noteId, sourceId, targetId, position);
      showSnackbar("Nota conectada al nuevo concepto.", "success");
    } catch (error) {
      showSnackbar(error instanceof Error ? error.message : "No se pudo reconectar la nota.", "error");
    } finally { savingLink = false; }
  }

  function openGroupDialog(id?: string): void {
    const group = id ? recordById.get(id) : undefined;
    editingGroupId = id;
    groupTitle = group?.group_title ?? group?.title ?? "";
    groupMembers = group ? [...(group.group_member_keys ?? [group.id, ...nodes.filter(node => node.parent_id === group.id && !node.parent_note_id).map(node => node.id)])] : [...selectedNoteKeys];
    dissolvingGroup = false;
    groupDestinations = {};
    groupDialogOpen = true;
  }

  type GroupDestinationOption = { value: string; label: string; destination: GroupNoteDestination };

  function groupDestinationOptions(noteId: string): GroupDestinationOption[] {
    const children = nodes.filter(node => node.parent_id === editingGroupId && node.parent_note_id === noteId);
    const canAttachTo = (id: string) => children.every(child => canReparentConcept(mapRecords, child.id, id));
    const options: GroupDestinationOption[] = [];
    const primary = nodes.find(node => node.primary_note_id === noteId);
    if (!primary || canAttachTo(primary.id)) {
      options.push({
        value: "map",
        label: primary ? "Conservar su tarjeta en el mapa" : "Dejar como nota principal del mapa",
        destination: { kind: "map" },
      });
    }
    for (const node of nodes) {
      if (node.primary_note_id === noteId || !canAttachTo(node.id)) continue;
      if (node.id !== editingGroupId && node.group_note_ids?.includes(noteId)) continue;
      options.push({ value: "concept:" + node.id, label: "Nota · " + node.title, destination: { kind: "concept", id: node.id } });
    }
    for (const node of mapRecords) {
      if (node.id === editingGroupId || !groups.has(node.id) || !canAttachTo(node.id)) continue;
      options.push({ value: "group:" + node.id, label: "Grupo · " + (node.group_title ?? node.title), destination: { kind: "group", id: node.id } });
    }
    return options;
  }

  async function submitDissolveGroup(): Promise<void> {
    if (!editingGroupId || savingGroup || !canDissolveGroup) return;
    const groupId = editingGroupId;
    const targetCategory = categoryId;
    savingGroup = true;
    try {
      await mapWrite;
      if (categoryId !== targetCategory || editingGroupId !== groupId) return;
      const destinations = new Map<string, GroupNoteDestination>();
      for (const noteId of groupNotesToReassign) {
        const option = groupDestinationOptions(noteId).find(option => option.value === groupDestinations[noteId]);
        if (!option) throw new Error("Elige un destino válido para cada nota.");
        destinations.set(noteId, option.destination);
      }
      await ungroupConcepts(targetCategory, groupId, destinations, mapElements);
      const visibleKeys = new Set(mapElements.map(mapElementKey));
      selectedKeys = new Set([...selectedKeys].filter(key => visibleKeys.has(key)));
      groupDialogOpen = false;
      showSnackbar("Grupo deshecho. Se conservaron las notas.", "success");
    } catch (error) {
      showSnackbar(error instanceof Error ? error.message : "No se pudo deshacer el grupo.", "error");
    } finally { savingGroup = false; }
  }

  async function submitGroup(): Promise<void> {
    savingGroup = true;
    try {
      await saveConceptGroup(categoryId, groupTitle, groupMembers, editingGroupId, mapElements);
      groupDialogOpen = false;
    } catch (error) {
      showSnackbar(error instanceof Error ? error.message : "No se pudo guardar el grupo.", "error");
    } finally { savingGroup = false; }
  }

  function openNoteEditor(noteId: string | null, conceptId: string, appliesToGroup = false): void {
    newMapParentId = undefined;
    newMapParentNoteId = undefined;
    creatingGroupNote = appliesToGroup;
    editingNoteId = noteId;
    noteTargetConceptId = conceptId;
    noteEditorOpen = true;
    quickMenuId = null;
  }

  function createMapNote(parentId: string | null, parentNoteId?: string): void {
    creatingGroupNote = false;
    newMapParentId = parentId;
    newMapParentNoteId = parentNoteId;
    noteTargetConceptId = parentId;
    editingNoteId = null;
    noteEditorOpen = true;
    quickMenuId = null;
  }

  function closePendingTasks(): void {
    pendingTasksOpen = false;
    pendingTasksButton?.focus();
  }

  function togglePendingTask(noteId: string, taskId: string, done: boolean): void {
    if (savingNoteTask) return;
    savingNoteTask = true;
    queueMapWrite(async () => {
      try {
        await setNoteTaskDone(noteId, taskId, done);
      } catch (error) {
        showSnackbar(error instanceof Error ? error.message : "No se pudo actualizar la tarea.", "error");
      } finally {
        savingNoteTask = false;
      }
    });
  }

  async function saveNoteFromMap(input: ConceptNoteInput): Promise<void> {
    await mapWrite;
    if (newMapParentId !== undefined) {
      const parent = recordById.get(newMapParentId ?? "");
      const rootBox = { ...rootPosition, width: 390, height: rootElement?.offsetHeight ?? 140 };
      const measuredHeights = new Map(Array.from(mapViewport?.querySelectorAll<HTMLElement>("[data-concept-node]") ?? [],
        element => [element.dataset.conceptNode, element.offsetHeight]));
      const conceptBoxes = noteAnchors.map(anchor => ({
        ...anchor, height: Math.max(anchor.height, measuredHeights.get(anchor.node.id) ?? 0),
      }));
      const linkedBoxes = shownNotes.map(card => {
        const height = noteCardHeights[card.key] || NOTE_CARD_HEIGHT;
        const saved = recordById.get(card.conceptId)?.note_positions[card.noteId];
        // Automatic cards reserve at least this much space on the next layout pass.
        return { ...card, width: NOTE_CARD_WIDTH, height: saved ? height : Math.max(height, NOTE_CARD_HEIGHT) };
      });
      const parentBox = newMapParentNoteId
        ? linkedBoxes.find(card => card.key === newMapParentId + "::" + newMapParentNoteId)
        : conceptBoxes.find(anchor => anchor.node.id === newMapParentId);
      const depth = newMapParentNoteId ? 2 : (layoutById.get(newMapParentId ?? "")?.depth ?? 0) + 1;
      const title = input.title.trim() || "Nota sin título";
      const width = conceptNodeWidth(title, depth, null);
      const height = conceptNodeHeight(title, depth, width) + (input.comment.trim() ? 62 : 0) +
        (input.links.length || input.documents.length || input.images.length ? 24 : 0);
      await createMapNoteNode({
        categoryId,
        parentId: newMapParentId,
        parentNoteId: newMapParentNoteId,
        color: parent?.color ?? CONCEPT_COLORS[nodes.length % CONCEPT_COLORS.length],
        position: parentBox
          ? findNearbyNotePosition(parentBox, { width, height }, [rootBox, ...conceptBoxes, ...linkedBoxes])
          : newMapParentId === null && (savedRootPosition || dragPositions[CATEGORY_ROOT_TARGET])
            ? nextRootNotePosition(rootBox.height) : undefined,
        note: input,
      });
      showSnackbar("Nota creada en el mapa.", "success");
      // Never change zoom/pan when creating or editing a node.
      return;
    }
    if (editingNoteId) {
      await updateConceptNote(editingNoteId, input);
      showSnackbar("Nota actualizada.", "success");
      return;
    }
    if (!noteTargetConceptId) throw new Error("Selecciona dónde conectar la nota.");
    await createNoteOnConcept(noteTargetConceptId, input, creatingGroupNote);
    showSnackbar(creatingGroupNote ? "Nota de grupo creada." : "Nota creada y conectada.", "success");
  }

  function nextRootNotePosition(rootHeight: number): MapPoint {
    const { x, y: rootY } = rootPosition;
    let y = rootY + Math.max(240, rootHeight / 2 + 170);
    while (mapElements.some(element => element.conceptId !== CATEGORY_ROOT_TARGET &&
      Math.abs(element.x - x) < 400 && Math.abs(element.y - y) < 220)) {
      y += 240;
    }
    return { x, y };
  }

  async function deleteNoteFromMap(noteId: string): Promise<void> {
    await deleteConceptNote(noteId);
    notePositionOverlay = Object.fromEntries(
      Object.entries(notePositionOverlay).filter(([key]) => !key.endsWith("::" + noteId)),
    );
    showSnackbar("Nota eliminada de Clusiv-Data y de sus relaciones.", "success");
  }

  function openExistingNotePicker(conceptId: string): void {
    noteTargetConceptId = conceptId;
    pickerSearch = "";
    showNotePicker = true;
    quickMenuId = null;
  }

  async function attachExistingNote(noteId: string): Promise<void> {
    const targetId = noteTargetConceptId;
    if (!targetId) return;
    const target = nodes.find((node) => node.id === targetId);
    if (!target || target.linked_note_ids.includes(noteId)) return;
    try {
      await updateConceptNotes(targetId, [...target.linked_note_ids, noteId]);
      showNotePicker = false;
      showSnackbar("Nota existente vinculada.", "success");
    } catch (error) {
      showSnackbar(error instanceof Error ? error.message : "No se pudo vincular la nota.", "error");
    }
  }

  function viewportPoint(event: PointerEvent, viewport: HTMLElement): MapPoint {
    const rect = viewport.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(viewport.clientWidth, event.clientX - rect.left)),
      y: Math.max(0, Math.min(viewport.clientHeight, event.clientY - rect.top)),
    };
  }

  function mapCardKey(card: HTMLElement): string {
    return card.dataset.conceptNode ?? card.dataset.noteKey ?? CATEGORY_ROOT_TARGET;
  }

  function updateMarquee(event: PointerEvent, finished = false): void {
    if (!marquee || !mapViewport) return;
    marquee.end = viewportPoint(event, mapViewport);
    const box = selectionBox;
    if (!box) return;
    const keys = new Set(marquee.baseKeys);
    if (Math.hypot(box.right - box.left, box.bottom - box.top) <= 4) {
      if (finished && marquee.clickKey) {
        if (keys.has(marquee.clickKey)) keys.delete(marquee.clickKey);
        else keys.add(marquee.clickKey);
      }
      selectedKeys = keys;
      return;
    }
    marquee.clickKey = undefined;
    const viewport = mapViewport.getBoundingClientRect();
    for (const card of mapViewport.querySelectorAll<HTMLElement>(mapCardSelector)) {
      const rect = card.getBoundingClientRect();
      if (rect.right >= viewport.left + box.left && rect.left <= viewport.left + box.right &&
        rect.bottom >= viewport.top + box.top && rect.top <= viewport.top + box.bottom) keys.add(mapCardKey(card));
    }
    selectedKeys = keys;
  }

  function viewportPointerDown(event: PointerEvent): void {
    if (archiveOwner !== null || savingArchive) return;
    if (!event.isPrimary || elementDrag || marquee || panDrag || resizeDrag || linkDrag || noteLinkDrag) return;
    const viewport = event.currentTarget as HTMLDivElement;
    if ((spaceHeld && event.button === 0) || event.button === 1) {
      panDrag = {
        pointerId: event.pointerId, startX: event.clientX, startY: event.clientY,
        originX: camera.x, originY: camera.y,
      };
      isPanning = true;
    } else if (event.button === 0) {
      const target = event.target as Element;
      const card = target.closest<HTMLElement>(mapCardSelector);
      if (card ? !event.ctrlKey : target.closest("button")) return;
      const start = viewportPoint(event, viewport);
      const baseKeys = event.ctrlKey ? selectedKeys : new Set<string>();
      selectedKeys = baseKeys;
      quickMenuId = null;
      marquee = { pointerId: event.pointerId, start, end: start, baseKeys, clickKey: card ? mapCardKey(card) : undefined };
      viewport.focus({ preventScroll: true });
    } else {
      return;
    }
    event.preventDefault();
    viewport.setPointerCapture(event.pointerId);
  }

  function viewportPointerMove(event: PointerEvent): void {
    if (marquee?.pointerId === event.pointerId) {
      updateMarquee(event);
      return;
    }
    if (elementDrag?.pointerId === event.pointerId) {
      const dx = event.clientX - elementDrag.start.x;
      const dy = event.clientY - elementDrag.start.y;
      if (Math.hypot(dx, dy) > 4) elementDrag.moved = true;
      if (!elementDrag.moved) return;
      isDragging = true;
      elementDrag.delta = { x: dx / camera.scale, y: dy / camera.scale };
      return;
    }
    if (noteLinkDrag?.pointerId === event.pointerId) {
      const rect = mapViewport?.getBoundingClientRect();
      if (!rect) return;
      noteHoverTargetId = findNoteDropTarget(event, noteLinkDrag.sourceConceptId);
      noteLinkDrag = {
        ...noteLinkDrag,
        currentX: (event.clientX - rect.left - camera.x) / camera.scale,
        currentY: (event.clientY - rect.top - camera.y) / camera.scale,
      };
      return;
    }
    if (linkDrag?.pointerId === event.pointerId) {
      const rect = mapViewport?.getBoundingClientRect();
      if (!rect) return;
      const worldX = (event.clientX - rect.left - camera.x) / camera.scale;
      const worldY = (event.clientY - rect.top - camera.y) / camera.scale;
      linkHoverTargetId = findLinkDropTarget(event, linkDrag.conceptId);
      linkDrag = { ...linkDrag, currentX: worldX, currentY: worldY };
      return;
    }
    if (resizeDrag?.pointerId === event.pointerId) {
      const dx = event.clientX - resizeDrag.startX;
      const dy = event.clientY - resizeDrag.startY;
      if (Math.hypot(dx, dy) > 3) resizeDrag.moved = true;
      if (!resizeDrag.moved) return;
      isDragging = true;
      const next = resizeConceptGeometry({
        x: resizeDrag.origin.x, y: resizeDrag.origin.y, width: resizeDrag.width,
      }, dx, camera.scale);
      resizeDraftWidths = { ...resizeDraftWidths, [resizeDrag.id]: next.width };
      dragPositions = { ...dragPositions, [resizeDrag.id]: next.position };
      return;
    }
    if (panDrag?.pointerId === event.pointerId) {
      camera = {
        ...camera,
        x: panDrag.originX + event.clientX - panDrag.startX,
        y: panDrag.originY + event.clientY - panDrag.startY,
      };
    }
  }

  // Keep position and resize writes in order, including successive group drops.
  function queueMapWrite(write: () => Promise<void>): void {
    mapWrite = mapWrite.then(write, write);
  }

  function copySelection(): void {
    const elements = mapElements.filter(element => element.conceptId !== CATEGORY_ROOT_TARGET &&
      selectedKeys.has(mapElementKey(element)));
    if (!elements.length) return;
    const conceptIds = new Set(elements.filter(element => !element.noteId).map(element => element.conceptId));
    const anchorIds = new Set(elements.map(element => element.conceptId));
    const copiedNodes = mapRecords.filter(node => anchorIds.has(node.id));
    const noteIds = new Set([...elements.map(element => element.noteId),
      ...copiedNodes.filter(node => conceptIds.has(node.id)).map(node => node.primary_note_id)]);
    clipboard = $state.snapshot({ elements, nodes: copiedNodes, notes: allNotes.filter(note => noteIds.has(note.id)) });
    pasteOffset = 0;
    showSnackbar(elements.length === 1 ? "Elemento copiado." : "Elementos copiados.", "success");
  }

  function pasteSelection(copied: MapClipboard): void {
    const targetCategory = categoryId;
    const offset = ++pasteOffset * 36 / camera.scale;
    queueMapWrite(async () => {
      try {
        const keys = await duplicateMapSelection(targetCategory, copied, { x: offset, y: offset });
        if (categoryId === targetCategory) selectedKeys = new Set(keys);
      } catch (error) {
        showSnackbar(error instanceof Error ? error.message : "No se pudo duplicar la selección.", "error");
      }
    });
  }

  function commitElementPositions(positions: MapElementPosition[]): void {
    const targetCategory = categoryId;
    const concepts = { ...dragPositions };
    const notes = { ...notePositionOverlay };
    for (const position of positions) {
      if (position.noteId) notes[mapElementKey(position)] = position;
      else concepts[position.conceptId] = position;
    }
    dragPositions = concepts;
    notePositionOverlay = notes;
    queueMapWrite(async () => {
      try {
        await updateMapElementPositions(targetCategory, positions);
      } catch (error) {
        showSnackbar(error instanceof Error ? error.message : "No se pudo guardar la posición.", "error");
      } finally {
        const nextConcepts = { ...dragPositions };
        const nextNotes = { ...notePositionOverlay };
        for (const position of positions) {
          const overlay = position.noteId ? nextNotes : nextConcepts;
          const key = mapElementKey(position);
          if (overlay[key]?.x === position.x && overlay[key]?.y === position.y) delete overlay[key];
        }
        dragPositions = nextConcepts;
        notePositionOverlay = nextNotes;
      }
    });
  }

  function commitNodeResize(id: string, width: number, position: MapPoint): void {
    queueMapWrite(async () => {
      try {
        await updateConceptGeometry(id, { width, position });
      } catch (error) {
        showSnackbar(error instanceof Error ? error.message : "No se pudo guardar el tamaño.", "error");
      } finally {
        const currentWidth = resizeDraftWidths[id];
        if (currentWidth !== undefined && Math.abs(currentWidth - width) < 0.01) {
          const copy = { ...resizeDraftWidths };
          delete copy[id];
          resizeDraftWidths = copy;
        }
        const currentPosition = dragPositions[id];
        if (currentPosition && currentPosition.x === position.x && currentPosition.y === position.y) {
          const copy = { ...dragPositions };
          delete copy[id];
          dragPositions = copy;
        }
      }
    });
  }

  function viewportPointerUp(event: PointerEvent): void {
    trackPointerPosition(event);
    if (marquee?.pointerId === event.pointerId) {
      updateMarquee(event, true);
      marquee = null;
      restoreMapKeyboardFocus();
      return;
    }
    if (elementDrag?.pointerId === event.pointerId) {
      viewportPointerMove(event);
      const drag = elementDrag;
      elementDrag = null;
      isDragging = false;
      if (drag.moved) {
        if (drag.fromNote) suppressNoteClick = true;
        else suppressNodeClick = true;
        const positions = Object.values(drag.origins).map(origin => ({
          ...origin, x: origin.x + drag.delta.x, y: origin.y + drag.delta.y,
        }));
        selectedKeys = new Set(positions.map(mapElementKey));
        commitElementPositions(positions);
        restoreMapKeyboardFocus();
      }
      return;
    }
    if (noteLinkDrag?.pointerId === event.pointerId) {
      const drag = noteLinkDrag;
      const destination = findNoteDropTarget(event, drag.sourceConceptId);
      noteLinkDrag = null;
      noteHoverTargetId = null;
      if (destination) void commitNoteLink(drag.sourceConceptId, drag.noteId, destination, { x: drag.x, y: drag.y });
      restoreMapKeyboardFocus();
      return;
    }
    if (linkDrag?.pointerId === event.pointerId) {
      const sourceId = linkDrag.conceptId;
      // Recompute the drop target in case the mouse was moved and released
      // without an intervening pointermove event.
      const destination = findLinkDropTarget(event, sourceId);
      linkDrag = null;
      linkHoverTargetId = null;
      if (destination) void commitLinkDrop(sourceId, destination);
      restoreMapKeyboardFocus();
      return;
    }
    if (resizeDrag?.pointerId === event.pointerId) {
      const current = resizeDrag;
      resizeDrag = null;
      isDragging = false;
      if (current.moved) {
        const width = resizeDraftWidths[current.id];
        const position = dragPositions[current.id];
        if (width !== undefined && position) void commitNodeResize(current.id, width, position);
        restoreMapKeyboardFocus();
      }
      return;
    }
    if (panDrag?.pointerId === event.pointerId) {
      panDrag = null;
      isPanning = false;
      restoreMapKeyboardFocus();
    }
  }

  function viewportPointerCancel(event: PointerEvent): void {
    if (noteLinkDrag?.pointerId === event.pointerId) {
      noteLinkDrag = null; noteHoverTargetId = null; return;
    }
    if (linkDrag?.pointerId === event.pointerId) {
      linkDrag = null;
      linkHoverTargetId = null;
      return;
    }
    if (resizeDrag?.pointerId === event.pointerId) {
      const widths = { ...resizeDraftWidths };
      const positions = { ...dragPositions };
      delete widths[resizeDrag.id];
      delete positions[resizeDrag.id];
      resizeDraftWidths = widths;
      dragPositions = positions;
      resizeDrag = null;
      isDragging = false;
      return;
    }
    if (panDrag?.pointerId === event.pointerId) { panDrag = null; isPanning = false; }
    if (marquee?.pointerId === event.pointerId) {
      selectedKeys = new Set(marquee.baseKeys);
      marquee = null;
    }
    if (elementDrag?.pointerId === event.pointerId) {
      elementDrag = null;
      isDragging = false;
    }
  }

  function clickConcept(event: MouseEvent, id: string): void {
    if (!isMouseMapOpenClick(event) || spaceHeld || event.ctrlKey || event.metaKey) {
      event.preventDefault();
      return;
    }
    if (suppressNodeClick) {
      suppressNodeClick = false;
      event.preventDefault();
      return;
    }
    const node = nodes.find((candidate) => candidate.id === id);
    if (node?.primary_note_id) openNoteEditor(node.primary_note_id, id);
  }
</script>

<svelte:window
  onpointerdowncapture={dismissTagsOutside}
  onkeydowncapture={keyDown}
  onkeyupcapture={keyUp}
  onpointermove={trackPointerPosition}
  onblur={releaseKeyboardOnBlur}
  onfocus={focusMapElementIfAllowed}
/>

<div class="flex h-full min-h-0 w-full flex-col overflow-hidden rounded-[1.6rem] border border-white/70 bg-white/60 shadow-soft backdrop-blur-xl">
    <header class="flex flex-wrap items-center gap-3 border-b border-slate-200/60 px-5 py-4 lg:px-6">
      <div class="flex min-w-0 flex-1 items-center gap-3"><button class="btn-ghost !px-2" title="Volver" onclick={goBack} disabled={appState.navigationHistory.length === 0}><ArrowLeft size={19}/></button><Target size={25} class="shrink-0 text-brand-700"/><h1 class="truncate text-xl font-bold tracking-tight text-brand-800">{categoryName}</h1></div>
      <label class="flex w-full items-center gap-2 rounded-full border border-slate-200 bg-white/80 px-4 py-2 shadow-sm sm:w-72 lg:w-80"><Search size={17} class="shrink-0 text-slate-400"/><input class="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-slate-400" bind:value={search} placeholder="Buscar notas..."/></label>
      <button class="btn-primary !rounded-full !px-3" onclick={() => createMapNote(null)}
        title="Crear nota principal" aria-label="Crear nueva nota principal"><Plus size={20}/></button>
      <div class="relative">
        <button class="btn-ghost rounded-full border border-slate-200 bg-white/85" onclick={() => (sectionMenu = !sectionMenu)}><Filter size={16}/> Secciones <ChevronDown size={14}/></button>
        {#if sectionMenu}
          <div class="absolute right-0 top-full z-30 mt-2 w-48 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
            {#each [{id:"overview",name:"Vista general"},{id:"notes",name:"Notas"},{id:"tasks",name:"Tareas"},{id:"links",name:"Enlaces"},{id:"subcategories",name:"Subcategorías"}] as section}
              <button class="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-brand-50" onclick={() => setCategorySection(section.id as import("$lib/store/types").CategorySection)}>{section.name}</button>
            {/each}
          </div>
        {/if}
      </div>
      <button class="btn-ghost !rounded-full border border-slate-200 bg-white/85" onclick={fitContent} title="Ajustar el zoom para mostrar todo el mapa"><Target size={16}/> Centrar</button>
      {#if savedRootPosition || dragPositions[CATEGORY_ROOT_TARGET]}
        <button class="btn-ghost !rounded-full border border-slate-200 bg-white/85"
          onclick={() => commitElementPositions([{ conceptId: CATEGORY_ROOT_TARGET, ...DEFAULT_MAP_ROOT_POSITION }])}>
          Restablecer bloque principal
        </button>
      {/if}
      <div class="flex rounded-full border border-slate-200 bg-white/85">
        <button class="px-3 py-2 hover:text-brand-700" title="Alejar" aria-label="Alejar" onclick={() => zoomByFactor(1 / 1.2)}><Minus size={16}/></button>
        <span class="my-auto min-w-11 text-center text-xs text-slate-500">{Math.round(camera.scale * 100)}%</span>
        <button class="px-3 py-2 hover:text-brand-700" title="Acercar" aria-label="Acercar" onclick={() => zoomByFactor(1.2)}><Plus size={16}/></button>
      </div>
    </header>
    <div class="relative flex min-h-0 flex-1">
      <div class="relative flex min-w-0 flex-1">
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      bind:this={mapViewport}
      role="region"
      tabindex="0"
      aria-label="Lienzo interactivo del mapa de conceptos"
      class="concept-map-background relative min-h-0 flex-1 overflow-hidden select-none"
      class:space-mode={spaceHeld}
      class:panning={isPanning}
      onpointerenter={activateMapOnHover}
      onpointerleave={leaveMap}
      onpointerdowncapture={trackPointerPosition}
      onpointerdown={viewportPointerDown}
      onpointermove={viewportPointerMove}
      onpointerup={viewportPointerUp}
      onpointercancel={viewportPointerCancel}
      oncontextmenu={openContextMenu}
      ondragstart={(event) => event.preventDefault()}
    >
        <div
          class="absolute left-0 top-0 origin-top-left"
          class:camera-moving={isDragging || isPanning}
          style:transform={`translate3d(${camera.x}px, ${camera.y}px, 0) scale(${camera.scale})`}
        >
          {#each [...groups] as [id, group] (id)}
            {@const branch = recordById.get(id)}
            {@const stroke = palette[branch?.color ?? "violet"].stroke}
            <div class="pointer-events-none absolute rounded-[1.5rem] border-2 border-dashed"
              style:opacity={activeTags.length ? .24 : 1}
              style:left={group.left + "px"} style:top={group.top + "px"}
              style:width={group.width + "px"} style:height={group.height + "px"}
              style:border-color={stroke + "a0"} style:background-color={stroke + "10"}>
              <span data-map-group={id} class="pointer-events-auto absolute bottom-full right-2 z-10 mb-1 inline-flex max-w-full items-center gap-1.5 rounded-full border bg-white px-2.5 py-1 text-xs font-semibold"
                style:color={stroke} style:border-color={stroke + "60"}>
                <button class="flex min-w-0 items-center gap-1.5" title="Editar nombre y miembros del grupo"
                  onpointerdown={(event) => event.stopPropagation()} onclick={() => openGroupDialog(id)}>
                  <Layers size={14} class="shrink-0"/><span class="truncate">Grupo: {branch?.group_title ?? branch?.title}</span>
                </button>
                <button class="shrink-0 rounded-full p-1 hover:bg-violet-100" title="Añadir nota al grupo" aria-label="Añadir nota al grupo"
                  onpointerdown={(event) => event.stopPropagation()} onclick={() => openNoteEditor(null, id, true)}><Plus size={14}/></button>
              </span>
            </div>
          {/each}
          <!-- SVG overflows intentionally: freely positioned items may have negative coordinates. -->
          <svg class="pointer-events-none absolute left-0 top-0 overflow-visible" width="1" height="1" aria-hidden="true">
            {#each renderedLayout as position (position.node.id)}
              {@const parent = position.node.parent_id ? layoutById.get(position.node.parent_id) : null}
              {@const linkedParent = position.node.parent_note_id && position.node.parent_id
                ? shownNoteByKey.get(position.node.parent_id + "::" + position.node.parent_note_id) : undefined}
              {@const origin = linkedParent
                ? noteCardEdge(linkedParent, noteCardHeights[linkedParent.key] || 60, position)
                : parent ?? rootPosition}
              {@const startX = origin.x}
              {@const startY = origin.y}
              <path
                transition:fade={{ duration: 240 }}
                d={`M ${startX} ${startY} C ${(startX + position.x) / 2} ${startY}, ${(startX + position.x) / 2} ${position.y}, ${position.x} ${position.y}`}
                stroke={palette[position.color].stroke}
                stroke-width="2.4"
                stroke-linecap="round"
                fill="none"
                opacity={activeTags.length ? .18 : .85}
              />
              <circle transition:fade={{ duration: 240 }} cx={position.x} cy={position.y} r="4" fill={palette[position.color].stroke} opacity={activeTags.length ? .18 : 1}/>
            {/each}
            {#each shownNotes as notePosition (notePosition.key)}
              {@const parent = layoutById.get(notePosition.conceptId) ?? groupAnchors.find(anchor => anchor.node.id === notePosition.conceptId)}
              {#if parent}
                {@const group = parent.node.group_note_ids?.includes(notePosition.noteId) ? groups.get(parent.node.id) : undefined}
                {@const origin = group ? groupNoteConnector(group, notePosition) : parent}
                {@const stroke = palette[notePosition.color]?.stroke ?? "#0d9a72"}
                <path
                  transition:fade={{ duration: 240 }}
                  d={group
                    ? groupNotePath(origin, notePosition, noteCardHeights[notePosition.key] || 60)
                    : `M ${origin.x} ${origin.y} C ${(origin.x + notePosition.x) / 2} ${origin.y}, ${(origin.x + notePosition.x) / 2} ${notePosition.y}, ${notePosition.x} ${notePosition.y}`}
                  stroke={stroke} stroke-width={group ? "3" : "2.1"}
                  stroke-linecap="round" fill="none" opacity={activeTags.length ? .18 : .8}
                />
                {#if group}<circle cx={origin.x} cy={origin.y} r="6" fill={stroke} stroke="white" stroke-width="2"/>{/if}
                {#if !group}<circle cx={notePosition.x} cy={notePosition.y} r="3.4" fill={stroke}/>{/if}
              {/if}
            {/each}
            {#if noteLinkDrag}
              <path
                d={`M ${noteLinkDrag.x} ${noteLinkDrag.y} C ${(noteLinkDrag.x + noteLinkDrag.currentX) / 2} ${noteLinkDrag.y}, ${(noteLinkDrag.x + noteLinkDrag.currentX) / 2} ${noteLinkDrag.currentY}, ${noteLinkDrag.currentX} ${noteLinkDrag.currentY}`}
                stroke="#059669" stroke-width="3" stroke-dasharray="8 6" fill="none"
                class="concept-link-preview"
              />
              <circle cx={noteLinkDrag.currentX} cy={noteLinkDrag.currentY} r="5" fill="#059669" stroke="white" stroke-width="2"/>
            {/if}
            {#if linkDrag}
              <path
                class="concept-link-preview-halo"
                d={`M ${linkDrag.startX} ${linkDrag.startY} C ${(linkDrag.startX + linkDrag.currentX) / 2} ${linkDrag.startY}, ${(linkDrag.startX + linkDrag.currentX) / 2} ${linkDrag.currentY}, ${linkDrag.currentX} ${linkDrag.currentY}`}
                stroke="#10b981" stroke-opacity=".18" stroke-width="11"
                stroke-linecap="round" fill="none"
              />
              <path
                class="concept-link-preview"
                d={`M ${linkDrag.startX} ${linkDrag.startY} C ${(linkDrag.startX + linkDrag.currentX) / 2} ${linkDrag.startY}, ${(linkDrag.startX + linkDrag.currentX) / 2} ${linkDrag.currentY}, ${linkDrag.currentX} ${linkDrag.currentY}`}
                stroke="#059669" stroke-width="3.25"
                stroke-linecap="round" stroke-dasharray="8 6" fill="none"
              />
              <circle cx={linkDrag.currentX} cy={linkDrag.currentY} r="5.5" fill="#059669" stroke="#ffffff" stroke-width="2"/>
            {/if}
          </svg>
          <div bind:this={rootElement} data-map-root="true"
            style:opacity={activeTags.length ? .24 : 1}
            class:concept-link-target={linkHoverTargetId === CATEGORY_ROOT_TARGET}
            class="concept-category-root group absolute -translate-x-1/2 -translate-y-1/2"
            style:left={rootPosition.x + "px"} style:top={rootPosition.y + "px"} style:width="390px">
            <button class="concept-map-node flex w-full items-center gap-4 rounded-[2rem] border-[3px] border-brand-500 bg-gradient-to-br from-emerald-50 via-green-50 to-teal-100 px-8 py-6 text-left shadow-xl"
              class:map-selected={selectedKeys.has(CATEGORY_ROOT_TARGET)}
              style:min-height="126px" onpointerdown={rootPointerDown}
              aria-pressed={selectedKeys.has(CATEGORY_ROOT_TARGET)}
              onclick={() => { if (!selectedKeys.has(CATEGORY_ROOT_TARGET)) selectedKeys = new Set([CATEGORY_ROOT_TARGET]); }}
              title="Arrastrar para mover el bloque principal">
              <Target size={38} class="shrink-0 text-brand-800"/>
              <span class="min-w-0 flex-1 break-words text-[34px] font-extrabold leading-tight tracking-tight text-brand-900">{categoryName}</span>
            </button>
            <button class="concept-add-child absolute -right-3 -top-3 z-10 flex h-7 w-7 items-center justify-center rounded-full border border-brand-200 bg-white/90 text-brand-700 shadow-sm"
              title="Añadir nota principal" aria-label="Añadir nota principal"
              onpointerdown={(event) => event.stopPropagation()}
              onclick={() => createMapNote(null)}><Plus size={15}/></button>
            {#if linkHoverTargetId === CATEGORY_ROOT_TARGET}
              <span class="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-brand-700 px-3 py-1 text-xs font-semibold text-white shadow-md">Mover al nivel principal</span>
            {/if}
          </div>
          {#each renderedLayout as position (position.node.id)}
            {@const shade = palette[position.color]}
            {@const visual = conceptNodeVisual(position.depth)}
            {@const primaryNote = noteById.get(position.node.primary_note_id ?? "")}
            {@const boxWidth = resizeDraftWidths[position.node.id] ??
              conceptNodeWidth(position.node.title, position.depth, position.node.width)}
            <div
              transition:mapArchiveMotion={archiveOffset(position.node.id)}
              data-concept-node={position.node.id}
              bind:offsetHeight={nodeCardHeights[position.node.id]}
              class="concept-node-shell group absolute -translate-x-1/2 -translate-y-1/2"
              class:concept-link-target={linkHoverTargetId === position.node.id || noteHoverTargetId === position.node.id}
              class:menu-open={quickMenuId === position.node.id}
              class:concept-link-source={linkDrag?.conceptId === position.node.id}
              class:node-resizing={resizeDrag?.id === position.node.id}
              style:left={position.x + "px"}
              style:top={position.y + "px"}
              style:width={boxWidth + "px"}
              style:opacity={visibleNodes.some((node) => node.id === position.node.id) && noteMatchesTags(primaryNote, activeTags) ? 1 : .24}
            >
              <div
                class="concept-map-node relative rounded-[1.45rem]"
                class:node-moving={Boolean(elementDrag?.moved && elementDrag.origins[position.node.id])}
                class:map-selected={selectedKeys.has(position.node.id)}
                style:border-width={visual.borderPx + "px"}
                style:background={shade.pale}
                style:border-color={shade.stroke}
                style:box-shadow={"0 " + Math.round(visual.shadowPx * .28) + "px " + visual.shadowPx + "px " + shade.glow}
              >
                <button
                  class="flex min-h-[53px] w-full cursor-inherit items-center gap-3 rounded-[inherit] text-left focus:outline-none focus:ring-4 focus:ring-brand-100"
                  style:padding={visual.paddingYPx + "px " + visual.paddingXPx + "px"}
                  onpointerdown={(event) => nodePointerDown(event, position.node.id)}
                  onclick={(event) => clickConcept(event, position.node.id)}
                  title={"Arrastrar para mover · clic para editar nota " + position.node.title}
                  aria-label={"Editar o mover nota " + position.node.title}
                >
                  <span class="shrink-0" style:color={shade.stroke}>
                    {#if position.node.icon === "Lock"}<Lock size={visual.iconPx}/>{:else}<FileText size={visual.iconPx}/>{/if}
                  </span>
                  <span class="min-w-0 flex-1">
                    <span
                      class="block min-w-0 whitespace-normal break-words leading-[1.17] text-slate-900"
                      style:font-size={visual.titlePx + "px"}
                      style:font-weight={visual.weight}
                    >{primaryNote?.title.trim() || position.node.title}</span>
                    {#if primaryNote?.comment?.trim() && position.node.icon !== "Lock"}
                      <ConceptNotePreview text={primaryNote.comment} lines={2} class="mt-1 text-[12px] font-normal leading-relaxed"
                        bind:truncated={truncatedNotes[position.node.id]}/>
                    {/if}
                    {#if primaryNote}<NoteTagBadges tags={primaryNote.tags}/>{/if}
                    {#if primaryNote && (primaryNote.links.length || primaryNote.documents.length || primaryNote.images.length)}
                      <span class="mt-2 flex items-center gap-3 text-[11px] font-medium text-slate-500">
                        {#if primaryNote.links.length}<span class="inline-flex items-center gap-1"><Link2 size={12}/>{primaryNote.links.length}</span>{/if}
                        {#if primaryNote.documents.length}<span class="inline-flex items-center gap-1"><FileText size={12}/>{primaryNote.documents.length}</span>{/if}
                        {#if primaryNote.images.length}<span class="inline-flex items-center gap-1">▧ {primaryNote.images.length}</span>{/if}
                      </span>
                    {/if}
                  </span>
                </button>
                {#if primaryNote}
                  {#each mapLinks.get(primaryNote.id) ?? [] as entry}
                    <div class="mx-3 mb-1.5 flex items-center rounded-lg bg-white/70 text-xs text-slate-700">
                      <button class="flex min-w-0 flex-1 items-center gap-2 p-2 hover:underline" title={entry.link.title || entry.link.url}
                        onclick={() => openUrl(entry.link.url)}>
                        <Link2 size={14} class="shrink-0"/><span class="truncate">{linkLabel(entry.link)}</span>
                      </button>
                      <button class="rounded-lg p-2 hover:bg-white" aria-label={"Editar enlace " + linkLabel(entry.link)}
                        onclick={() => linkDialog = { categoryId: entry.categoryId, noteId: primaryNote.id, editing: entry }}>
                        <Pencil size={13}/>
                      </button>
                    </div>
                  {/each}
                {/if}
                {#if primaryNote?.comment?.trim() && position.node.icon !== "Lock" && truncatedNotes[position.node.id]}
                  <button
                    class="mx-2 mb-2 flex items-center gap-1 rounded-xl bg-white/65 px-2 py-1 text-left text-xs font-bold text-brand-800 hover:bg-white"
                    onpointerdown={(event) => event.stopPropagation()}
                    onclick={() => openNoteEditor(primaryNote.id, position.node.id)}
                  >Ver nota completa <ArrowRight size={14} class="shrink-0"/></button>
                {/if}
              </div>
              <button
                class="concept-add-child absolute -right-3 -top-3 z-10 flex h-7 w-7 items-center justify-center rounded-full border border-brand-200 bg-white/90 text-brand-700 shadow-sm"
                title="Nueva nota"
                aria-label={"Crear nueva nota desde " + position.node.title}
                onpointerdown={(event) => event.stopPropagation()}
                onclick={(event) => { event.stopPropagation(); quickMenuId = quickMenuId === position.node.id ? null : position.node.id; }}
              ><Plus size={15}/></button>
              {#if renderedLayout.some(child => child.node.parent_id === position.node.id) || position.node.linked_note_ids.length}
                <button class="concept-add-child absolute -top-3 right-5 z-10 flex h-7 w-7 items-center justify-center rounded-full border border-brand-200 bg-white text-brand-700"
                  title="Enfocar rama" aria-label={"Enfocar rama " + position.node.title}
                  onpointerdown={(event) => event.stopPropagation()} onclick={() => focusBranch(position.node.id)}>
                  <Target size={15}/>
                </button>
              {/if}
              {#if quickMenuId === position.node.id}
                <div class="concept-node-quick-menu absolute -right-3 top-10 z-30 w-[205px] space-y-1 rounded-2xl border border-brand-100 bg-white/95 p-2 shadow-xl backdrop-blur-xl"
                  onpointerdown={(event) => event.stopPropagation()} role="group" aria-label="Añadir al concepto">
                  <button class="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-emerald-50"
                    onclick={() => createMapNote(position.node.id)}><FileText size={16} class="text-brand-700"/> Nueva nota</button>
                  <button class="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-emerald-50"
                    onclick={() => openExistingNotePicker(position.node.id)}><Link2 size={16} class="text-brand-700"/> Relacionar nota existente</button>
                  {#if primaryNote}
                    <button class="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-emerald-50"
                      onclick={() => { quickMenuId = null; linkDialog = { categoryId: primaryNote.category_id, noteId: primaryNote.id }; }}>
                      <Plus size={16}/> Añadir enlace de categoría
                    </button>
                  {/if}
                </div>
              {/if}
              <button
                class="concept-link-handle absolute -left-3 top-1/2 z-10 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border border-brand-200 bg-white/90 text-brand-700 shadow-sm"
                title={"Arrastrar conexión para reorganizar " + position.node.title}
                aria-label={"Reorganizar conexión de " + position.node.title}
                disabled={savingLink}
                onpointerdown={(event) => linkPointerDown(event, position.node.id)}
                onclick={(event) => { event.preventDefault(); event.stopPropagation(); }}
              ><Link2 size={15}/></button>
              <button
                class="concept-resize-handle absolute -bottom-2.5 -right-2.5 z-10 flex h-6 w-6 items-center justify-center rounded-md border border-brand-200 bg-white/90 text-brand-600 shadow-sm"
                title={"Arrastrar para cambiar el ancho de " + position.node.title}
                aria-label={"Cambiar el ancho de " + position.node.title}
                onpointerdown={(event) => resizePointerDown(event, position.node.id, boxWidth)}
                onclick={(event) => { event.preventDefault(); event.stopPropagation(); }}
              ><svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden="true"><path d="M12 3L3 12M12 8L8 12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button>
            </div>
          {/each}
          {#each shownNotes as placement (placement.key)}
            {@const note = noteById.get(placement.noteId)}
            {@const branch = recordById.get(placement.conceptId)}
            {@const groupName = branch?.group_note_ids?.includes(placement.noteId) ? (branch.group_title ?? branch.title) : undefined}
            {#if note}
              <ConceptNoteCard
                {note}
                conceptId={placement.conceptId}
                color={placement.color}
                {groupName}
                groupBackground={palette[placement.color]?.pale}
                bind:measuredHeight={noteCardHeights[placement.key]}
                archiveOffset={archiveOffset(placement.key)}
                x={placement.x} y={placement.y}
                dragging={Boolean(elementDrag?.moved && elementDrag.origins[placement.key])}
                highlighted={selectedKeys.has(placement.key)}
                dimmed={!noteMatchesTags(note, activeTags) || (Boolean(search.trim()) && !note.title.toLocaleLowerCase().includes(search.toLocaleLowerCase().trim()) &&
                  !note.comment.toLocaleLowerCase().includes(search.toLocaleLowerCase().trim()) &&
                  !visibleNodes.some((node) => node.id === placement.conceptId))}
                onopen={(fromDraggableTitle) => {
                  if (fromDraggableTitle && suppressNoteClick) { suppressNoteClick = false; return; }
                  openNoteEditor(note.id, placement.conceptId, Boolean(groupName));
                }}
                ondrag={(event) => startNoteDrag(event, placement.key)}
                onlink={(event) => startNoteLink(event, placement.conceptId, note.id, placement.key)}
                onaddchild={groupName ? () => createMapNote(placement.conceptId, note.id) : undefined}
              />
            {/if}
          {/each}
          {#each archiveBadges as badge (badge.key)}
            <MapArchiveBadge count={badge.count} x={badge.x} y={badge.y} width={badge.width} height={badge.height}
              offset={badge.offset} scale={camera.scale}
              canDrag={!spaceHeld && !savingArchive && !elementDrag && !panDrag && !marquee && !resizeDrag && !linkDrag && !noteLinkDrag}
              ondragchange={(dragging) => draggingArchiveBadge = dragging}
              onmove={(offset) => moveArchiveBadge(badge.key, offset)} onopen={() => openArchive(badge.key)}/>
          {/each}
        </div>
      {#if selectionBox}
        <div aria-hidden="true" class="pointer-events-none absolute z-20 border border-brand-600 bg-brand-200/25"
          style:left={selectionBox.left + "px"} style:top={selectionBox.top + "px"}
          style:width={selectionBox.right - selectionBox.left + "px"}
          style:height={selectionBox.bottom - selectionBox.top + "px"}></div>
      {/if}
      {#if contextMenu}
        <div data-map-context-menu role="menu" tabindex="-1" aria-label="Opciones de las notas seleccionadas"
          class="absolute z-40 w-[250px] rounded-2xl border border-orange-100 bg-white/95 p-1.5 shadow-xl backdrop-blur-xl"
          style:left={contextMenu.x + "px"} style:top={contextMenu.y + "px"}
          transition:mapArchiveMotion={{ x: 0, y: -6 }}
          onpointerdown={(event) => event.stopPropagation()} onkeydown={contextMenuKeyDown}>
          <button bind:this={contextArchiveButton} role="menuitem"
            class="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold text-amber-900 outline-none hover:bg-orange-50 focus:bg-orange-50"
            disabled={savingArchive} onclick={() => { changeArchived(true); mapViewport?.focus({ preventScroll: true }); }}>
            <Archive size={18}/><span>Archivar {selectedNoteKeys.length === 1 ? "nota" : `${selectedNoteKeys.length} notas`}</span>
          </button>
          <button role="menuitem" disabled={!selectedMapNotes.length || savingTag}
            class="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold text-brand-800 outline-none hover:bg-emerald-50 focus:bg-emerald-50 disabled:opacity-40"
            onclick={openSelectionTags}><Tag size={18}/><span>Etiquetar selección ({selectedMapNotes.length})</span></button>
          <button role="menuitem" disabled={!selectedNoteKeys.length || savingGroup}
            class="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold text-violet-800 outline-none hover:bg-violet-50 focus:bg-violet-50 disabled:opacity-40"
            onclick={() => { contextMenu = null; openGroupDialog(); }}><Layers size={18}/><span>Crear grupo ({selectedNoteKeys.length})</span></button>
        </div>
      {/if}
      <div class="pointer-events-none absolute bottom-3 left-4 rounded-full border border-slate-200/70 bg-white/75 px-3 py-1.5 text-[11px] text-slate-500 shadow-sm backdrop-blur-sm">
        {#if selectedKeys.size}
          {selectedKeys.size} seleccionados · Arrastra para mover
          {#if selectedKeys.size > 1 || !selectedKeys.has(CATEGORY_ROOT_TARGET)} · Clic derecho para opciones · Ctrl+C / Ctrl+V para duplicar{/if}
        {:else}
          Desliza dos dedos para moverte · Pellizca o usa Ctrl + rueda para zoom · Espacio + arrastrar para mover · Arrastra para seleccionar · Ctrl+A para seleccionar todo
        {/if}
      </div>
    </div>
        <button type="button" bind:this={pendingTasksButton} data-map-task-controls
          class="absolute right-4 top-4 z-20 rounded-xl border border-brand-100 bg-white p-2.5 text-brand-700 shadow-md hover:bg-brand-50"
          aria-expanded={pendingTasksOpen} aria-controls={pendingTasksOpen ? "map-pending-tasks" : undefined}
          aria-label="Tareas pendientes" title="Tareas pendientes"
          aria-describedby={pendingTaskNotes.length ? "map-pending-task-count" : undefined}
          onclick={() => { pendingTasksOpen = !pendingTasksOpen; tagsOpen = false; }}>
          <ClipboardList size={21}/>
          {#if pendingTaskNotes.length}
            <span id="map-pending-task-count" class="sr-only">{pendingTaskNotes.length} notas con tareas pendientes</span>
            <span class="absolute -right-1.5 -top-1.5 min-w-5 rounded-full border-2 border-white bg-rose-600 px-1 text-center text-[10px] font-bold leading-4 text-white"
              aria-hidden="true">{pendingTaskNotes.length}</span>
          {/if}
        </button>
        <button type="button" bind:this={tagsButton} data-map-tag-controls
          class="absolute right-4 top-[4.25rem] z-20 rounded-xl border border-brand-100 bg-white p-2.5 text-brand-700 shadow-md transition-colors hover:bg-lime-50"
          class:tag-filter-active={tagsOpen || activeTags.length > 0}
          aria-expanded={tagsOpen} aria-controls={tagsOpen ? "map-tags-panel" : undefined}
          aria-label="Etiquetas" title={activeTags.length ? `Etiquetas: ${activeTags.length} seleccionadas` : "Etiquetas"}
          onclick={() => { tagsOpen = !tagsOpen; tagsMode = "filter"; pendingTasksOpen = false; }}>
          <Tag size={21}/>
          {#if activeTags.length}
            <span class="absolute -right-1.5 -top-1.5 min-w-5 rounded-full border-2 border-white bg-brand-700 px-1 text-center text-[10px] font-bold leading-4 text-white">{activeTags.length}</span>
          {/if}
        </button>
        {#if tagsOpen}
          {#key tagsMode + ":" + selectedMapNotes.map(note => note.id).sort().join("|")}
          <MapTagsPanel tags={tagOptions} notes={mapNotes} selected={activeTags} saving={savingTag}
            mode={tagsMode} selectionNotes={selectedMapNotes} onmodechange={(mode) => tagsMode = mode} onassign={assignSelectionTags}
            onchange={(tags) => selectedTags = tags} onclose={closeTags}
            oncreate={(name) => changeTag(name)} ondelete={(name) => changeTag(name, true)}/>
          {/key}
        {/if}
      </div>
      {#if pendingTasksOpen}
        <PendingNoteTasksPanel notes={pendingTaskNotes} completedNotes={completedTaskNotes} saving={savingNoteTask}
          onclose={closePendingTasks} ontoggle={togglePendingTask}
          onopen={(entry) => openNoteEditor(entry.note.id, entry.conceptId, entry.groupNote)}/>
      {/if}
    </div>
</div>

{#if archiveOwner !== null}
  {#key archiveOwner}
    <ArchivedMapNotes title={archiveTitle} entries={archiveEntries} saving={savingArchive}
      onclose={closeArchive} onrestore={(keys) => changeArchived(false, keys)}
      onopen={(entry) => { archiveOwner = null; if (entry.noteId) openNoteEditor(entry.noteId, entry.conceptId); }}/>
  {/key}
{/if}

{#if linkDialog}
  <LinkDialog open categoryId={linkDialog.categoryId} mapNoteId={linkDialog.noteId}
    editingLink={linkDialog.editing?.link} editingLinkIndex={linkDialog.editing?.index}
    onclose={() => linkDialog = null}/>
{/if}
<ConceptNoteEditor
  open={noteEditorOpen}
  note={editingNote}
  conceptTitle={newMapParentNoteId ? (noteById.get(newMapParentNoteId)?.title ?? categoryName)
    : (creatingGroupNote ? "Grupo: " : "") + (recordById.get(noteTargetConceptId ?? "")?.group_title ?? recordById.get(noteTargetConceptId ?? "")?.title ?? categoryName)}
  onclose={() => { noteEditorOpen = false; editingNoteId = null; newMapParentId = undefined; newMapParentNoteId = undefined; }}
  onsave={saveNoteFromMap}
  ondelete={deleteNoteFromMap}
/>
<Modal open={groupDialogOpen} title={dissolvingGroup ? "Deshacer grupo" : editingGroupId ? "Editar grupo" : "Crear grupo"} onclose={() => { if (!savingGroup) groupDialogOpen = false; }}>
  {#if dissolvingGroup}
    <p class="text-sm text-slate-600">
      Se quitará el grupo «{editedGroup?.group_title ?? editedGroup?.title}» y se conservarán todas sus notas.
    </p>
    {#if groupNotesToReassign.length}
      <p class="mt-2 text-sm text-slate-600">Elige dónde quedará cada nota vinculada al grupo.</p>
      <div class="mt-4 space-y-4">
        {#each groupNotesToReassign as noteId (noteId)}
          <label class="block text-sm font-medium">
            {noteById.get(noteId)?.title ?? "Nota sin título"}
            <select class="input-base mt-1 w-full" bind:value={groupDestinations[noteId]} disabled={savingGroup}>
              <option value="">Elige un destino</option>
              {#each groupDestinationOptions(noteId) as option (option.value)}
                <option value={option.value}>{option.label}</option>
              {/each}
            </select>
          </label>
        {/each}
      </div>
    {/if}
  {:else}
    <label class="block text-sm font-medium">Nombre del grupo
      <input class="input-base mt-2 w-full" bind:value={groupTitle} maxlength="180" placeholder="Por ejemplo, Mercados"/>
    </label>
    <p class="my-3 text-sm text-slate-500">Selecciona las notas que forman parte de este grupo.</p>
    <div class="max-h-64 space-y-2 overflow-y-auto">
      {#each mapElements.filter(element => element.conceptId !== CATEGORY_ROOT_TARGET && element.conceptId !== editingGroupId) as element (mapElementKey(element))}
        {@const key = mapElementKey(element)}
        <label class="flex items-center gap-2 rounded-lg p-2 text-sm hover:bg-slate-50">
          <input type="checkbox" value={key} bind:group={groupMembers}/>
          {element.noteId ? noteById.get(element.noteId)?.title : recordById.get(element.conceptId)?.title}
        </label>
      {/each}
    </div>
  {/if}
  {#snippet actions()}
    {#if dissolvingGroup}
      <button class="btn-ghost" disabled={savingGroup} onclick={() => dissolvingGroup = false}>Volver</button>
      <button class="btn-primary" disabled={savingGroup || !canDissolveGroup} onclick={() => void submitDissolveGroup()}>
        {savingGroup ? "Guardando…" : "Confirmar y deshacer grupo"}
      </button>
    {:else}
      {#if editingGroupId}
        <button class="btn-ghost text-rose-700" disabled={savingGroup} onclick={() => dissolvingGroup = true}>Deshacer grupo</button>
      {/if}
      <button class="btn-ghost" disabled={savingGroup} onclick={() => groupDialogOpen = false}>Cancelar</button>
      <button class="btn-primary" disabled={savingGroup || !groupTitle.trim() || !groupMembers.length} onclick={() => void submitGroup()}>
        {savingGroup ? "Guardando…" : "Guardar grupo"}
      </button>
    {/if}
  {/snippet}
</Modal>

<Modal open={showNotePicker} title="Relacionar una nota existente" onclose={() => showNotePicker = false} widthClass="max-w-2xl">
  <div class="space-y-3">
    <p class="text-sm text-slate-500">Selecciona una nota ya guardada para mostrarla en el mapa. No se duplicará.</p>
    <label class="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2">
      <Search size={17} class="text-slate-400"/>
      <input class="min-w-0 flex-1 text-sm outline-none" bind:value={pickerSearch} placeholder="Buscar notas..." />
    </label>
    <div class="max-h-[45vh] space-y-2 overflow-y-auto">
      {#each linkedNoteCandidates as candidate (candidate.id)}
        <button class="flex w-full items-start gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left hover:border-brand-300 hover:bg-emerald-50/40"
          disabled={nodes.find((node) => node.id === noteTargetConceptId)?.linked_note_ids.includes(candidate.id)}
          onclick={() => void attachExistingNote(candidate.id)}
        >
          <FileText size={18} class="mt-0.5 shrink-0 text-brand-700"/>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-bold text-slate-800">{candidate.title || "Nota sin título"}</span>
            <span class="mt-1 block truncate text-xs text-slate-500">{candidate.comment || "Sin contenido"}</span>
          </span>
        </button>
      {:else}
        <p class="py-8 text-center text-sm text-slate-500">No hay notas disponibles.</p>
      {/each}
    </div>
  </div>
</Modal>

<style>
  .tag-filter-active { background: #ecfccb; border-color: #bef264; }
  .concept-map-background { background: radial-gradient(circle at 15% 18%,rgba(252,230,191,.28),transparent 31%),radial-gradient(circle at 77% 75%,rgba(157,224,199,.22),transparent 37%),#fbfaf6; }
  .concept-node-shell { z-index: 2; transition: width 170ms cubic-bezier(.22,1,.36,1); will-change: left, top; }
  .concept-node-shell.node-resizing { transition: none; z-index: 5; }
  .concept-node-shell.menu-open { z-index: 12; }
  .concept-node-quick-menu { user-select: none; }
  .concept-map-node.map-selected { outline: 3px solid #059669; outline-offset: 3px; }
  .concept-map-node { cursor: grab; touch-action: none; user-select: none; min-height: 56px; }
  .concept-add-child, .concept-resize-handle, .concept-link-handle { opacity: .32; transition: opacity 150ms ease, transform 150ms cubic-bezier(.22,1,.36,1), box-shadow 150ms ease; }
  .concept-node-shell:hover .concept-add-child, .concept-add-child:focus-visible,
  .concept-node-shell:hover .concept-resize-handle, .concept-resize-handle:focus-visible,
  .concept-node-shell:hover .concept-link-handle, .concept-link-handle:focus-visible { opacity: 1; }
  .concept-add-child:hover { transform: scale(1.1); box-shadow: 0 5px 18px rgba(15,75,55,.16); }
  .concept-link-handle { cursor: crosshair; touch-action: none; }
  .concept-link-handle:hover { transform: translateY(-50%) scale(1.08); }
  .concept-link-target .concept-map-node, .concept-category-root.concept-link-target {
    outline: 4px solid rgba(16,185,129,.45);
    outline-offset: 5px;
    box-shadow: 0 0 0 9px rgba(16,185,129,.10), 0 12px 30px rgba(16,185,129,.20) !important;
    transition: outline-color 150ms ease, box-shadow 150ms ease;
  }
  .concept-link-source .concept-map-node { opacity: .84; }
  .concept-link-preview { animation: concept-flow 1.4s linear infinite; }
  @keyframes concept-flow { to { stroke-dashoffset: -28; } }
  .concept-resize-handle { cursor: nwse-resize; touch-action: none; }
  .concept-resize-handle:hover { transform: scale(1.08); }
  .concept-map-node:hover { filter: brightness(1.02); }
  .concept-map-node:active, .concept-map-node.node-moving { cursor: grabbing; }
  .concept-map-background.space-mode, .concept-map-background.space-mode .concept-map-node,
  .concept-map-background.space-mode .concept-resize-handle,
  .concept-map-background.space-mode .concept-link-handle,
  .concept-map-background.space-mode .concept-add-child,
  .concept-map-background.space-mode :global(.concept-note-card),
  .concept-map-background.space-mode :global(.note-link-handle) { cursor: grab !important; }
  .concept-map-background.panning, .concept-map-background.panning .concept-map-node,
  .concept-map-background.panning .concept-resize-handle,
  .concept-map-background.panning .concept-link-handle,
  .concept-map-background.panning :global(.concept-note-card) { cursor: grabbing !important; }
  .concept-map-background > div.origin-top-left { transition: transform 190ms cubic-bezier(.22,1,.36,1); will-change: transform; }
  .concept-map-background > div.origin-top-left.camera-moving { transition: none; }
  .concept-map-background { touch-action: none; }
</style>

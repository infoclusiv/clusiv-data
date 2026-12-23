import { getAvailableNoteTags, normalizeNoteTags } from "$lib/utils/noteTags";
import { ensurePrimaryMapNotes } from "$lib/utils/conceptPrimaryNotes";
import { normalizeMapArchiveOffsets } from "$lib/utils/conceptMapArchive";

import type {
  AppData,
  Category,
  ConceptNode,
  Flow,
  FlowEdge,
  FlowEdgeInput,
  FlowNode,
  FlowNodeInput,
  Item,
  ItemImage,
  NoteLink,
  NoteDocument,
  NoteTask,
  Link,
  LinkFormInput,
  QuickText,
  QuickTextGroup,
} from "$lib/store/types";
import {
  getEffectiveQuickTextGroupIds,
  getQuickTextGroupSortOrder,
  normalizeQuickTextGroupIds,
  normalizeQuickTextGroupSortOrders,
  syncLegacyQuickTextGroupId,
} from "$lib/utils/quickTextGrouping";
import {
  DEFAULT_HOME_TEXT,
  GENERAL_CATEGORY_ID,
  GENERAL_CATEGORY_NAME,
  ROOT_CATEGORY_OPTION,
  SCHEMA_VERSION,
} from "$lib/utils/constants";

export {
  getEffectiveQuickTextGroupIds,
  getQuickTextGroupSortOrder,
  normalizeQuickTextGroupIds,
  normalizeQuickTextGroupSortOrders,
  syncLegacyQuickTextGroupId,
} from "$lib/utils/quickTextGrouping";

export function buildCategoryRecord(
  categoryId: string,
  name: string,
  parentId: string | null,
  icon = "Carpeta",
  links: Link[] = [],
  notes = "",
): Category {
  return {
    id: categoryId,
    name,
    parent_id: parentId,
    icon,
    links: [...links],
    notes,
  };
}

export function createDefaultAppData(): AppData {
  return {
    __SCHEMA_VERSION__: SCHEMA_VERSION,
    __SYSTEM_HOME_TEXT__: DEFAULT_HOME_TEXT,
    __SYSTEM_CATEGORIES__: {
      [GENERAL_CATEGORY_ID]: buildCategoryRecord(
        GENERAL_CATEGORY_ID,
        GENERAL_CATEGORY_NAME,
        null,
      ),
    },
    __SYSTEM_TASKS__: [],
    __SYSTEM_NOTE_TAGS__: [],
    __SYSTEM_QUICK_TEXTS__: [],
    __SYSTEM_QUICK_TEXT_GROUPS__: [],
    __SYSTEM_FLOWS__: [],
    __SYSTEM_CONCEPT_NODES__: [],
    __SYSTEM_GLOBAL_FLOW_LINKED_NOTE_IDS__: [],
    __SYSTEM_GLOBAL_QUICK_TEXT_LINKED_NOTE_IDS__: [],
  };
}

export const CONCEPT_COLORS = ["emerald", "lime", "amber", "sky", "teal", "violet", "rose"] as const;

export function normalizeConceptNodes(value: unknown): ConceptNode[] {
  if (!Array.isArray(value)) return [];
  const result: ConceptNode[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const node = entry as Partial<ConceptNode>;
    if (typeof node.id !== "string" || !node.id.trim() || seen.has(node.id)
      || typeof node.category_id !== "string" || typeof node.title !== "string" || !node.title.trim()) continue;
    seen.add(node.id);
    result.push({
      id: node.id,
      category_id: node.category_id,
      parent_id: typeof node.parent_id === "string" && node.parent_id.trim() ? node.parent_id : null,
      parent_note_id: typeof node.parent_note_id === "string" && node.parent_note_id.trim() ? node.parent_note_id : undefined,
      title: node.title.trim(),
      color: typeof node.color === "string" && (CONCEPT_COLORS as readonly string[]).includes(node.color) ? node.color : "emerald",
      icon: typeof node.icon === "string" && node.icon ? node.icon : "Layers",
      position: node.position && Number.isFinite(node.position.x) && Number.isFinite(node.position.y)
        ? { x: Math.round(node.position.x), y: Math.round(node.position.y) }
        : null,
      width: typeof node.width === "number" && Number.isFinite(node.width)
        ? Math.round(Math.max(120, Math.min(520, node.width)))
        : null,
      note_positions: node.note_positions && typeof node.note_positions === "object" && !Array.isArray(node.note_positions)
        ? Object.fromEntries(Object.entries(node.note_positions).filter(([id, p]) =>
            Boolean(id.trim()) && p && typeof p === "object" &&
            Number.isFinite((p as {x:number}).x) && Number.isFinite((p as {y:number}).y)
          ).map(([id, p]) => [id, {
            x: Math.round((p as {x:number}).x),
            y: Math.round((p as {y:number}).y),
          }]))
        : {},
      primary_note_id: typeof node.primary_note_id === "string" && node.primary_note_id.trim() ? node.primary_note_id : null,
      linked_note_ids: Array.isArray(node.linked_note_ids)
        ? [...new Set(node.linked_note_ids.filter((id): id is string => typeof id === "string" && id.trim().length > 0))]
        : [],
      group_note_ids: normalizeLinkedNoteIds(node.group_note_ids),
      archived: node.archived === true,
      archived_note_ids: normalizeLinkedNoteIds(node.archived_note_ids),
      is_group: node.is_group === true,
      group_member_keys: Array.isArray(node.group_member_keys) ? normalizeLinkedNoteIds(node.group_member_keys) : undefined,
      group_title: typeof node.group_title === "string" ? node.group_title : undefined,
    });
  }
  return result;
}

export function getCategoryMap(appData: AppData): Record<string, Category> {
  if (!appData.__SYSTEM_CATEGORIES__) {
    appData.__SYSTEM_CATEGORIES__ = {};
  }

  if (!appData.__SYSTEM_CATEGORIES__[GENERAL_CATEGORY_ID]) {
    appData.__SYSTEM_CATEGORIES__[GENERAL_CATEGORY_ID] = buildCategoryRecord(
      GENERAL_CATEGORY_ID,
      GENERAL_CATEGORY_NAME,
      null,
    );
  }

  return appData.__SYSTEM_CATEGORIES__;
}

export function getTasks(appData: AppData): Item[] {
  if (!appData.__SYSTEM_TASKS__) {
    appData.__SYSTEM_TASKS__ = [];
  }
  return appData.__SYSTEM_TASKS__;
}

export function getQuickTexts(appData: AppData): QuickText[] {
  if (!appData.__SYSTEM_QUICK_TEXTS__) {
    appData.__SYSTEM_QUICK_TEXTS__ = [];
  }
  return appData.__SYSTEM_QUICK_TEXTS__;
}

export function getQuickTextGroups(appData: AppData): QuickTextGroup[] {
  if (!appData.__SYSTEM_QUICK_TEXT_GROUPS__) {
    appData.__SYSTEM_QUICK_TEXT_GROUPS__ = [];
  }

  return appData.__SYSTEM_QUICK_TEXT_GROUPS__;
}

export function getFlows(appData: AppData): Flow[] {
  if (!appData.__SYSTEM_FLOWS__) {
    appData.__SYSTEM_FLOWS__ = [];
  }
  return appData.__SYSTEM_FLOWS__;
}

export function generateItemId(): string {
  return `item_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;
}

function normalizeItemImage(image: unknown, fallbackId: string): ItemImage | null {
  if (!image || typeof image !== "object") {
    return null;
  }

  const candidate = image as Partial<ItemImage>;
  if (typeof candidate.data_url !== "string" || candidate.data_url.trim().length === 0) {
    return null;
  }

  return {
    id: typeof candidate.id === "string" && candidate.id.trim().length > 0
      ? candidate.id
      : fallbackId,
    data_url: candidate.data_url,
    name: typeof candidate.name === "string" ? candidate.name : "Imagen",
  };
}

export function normalizeItemImages(images: unknown): ItemImage[] {
  if (!Array.isArray(images)) {
    return [];
  }

  return images
    .map((image, index) => normalizeItemImage(image, `image-${index + 1}`))
    .filter((image): image is ItemImage => image !== null);
}

export function normalizeLink(link: LinkFormInput | unknown, _fallbackIndex: number): Link | null {
  if (!link || typeof link !== "object") {
    return null;
  }

  const candidate = link as Partial<LinkFormInput>;

  return {
    ...(typeof candidate.map_note_id === "string" && candidate.map_note_id.trim()
      ? { map_note_id: candidate.map_note_id } : {}),
    title: typeof candidate.title === "string" ? candidate.title : "",
    url: typeof candidate.url === "string" ? candidate.url : "",
    images: normalizeItemImages(candidate.images),
    comments: typeof candidate.comments === "string" ? candidate.comments : "",
  };
}

export function replaceCategoryLink(
  draft: AppData, sourceId: string, index: number, destinationId: string, input: Link,
): void {
  const source = getCategory(draft, sourceId);
  const destination = getCategory(draft, destinationId);
  if (!source || !destination) throw new Error("La categoría ya no existe.");
  const current = source.links[index];
  if (!current) throw new Error("No se encontró el enlace.");

  const updated = { ...current, ...input };
  if (source === destination) {
    source.links[index] = updated;
  } else {
    source.links.splice(index, 1);
    destination.links.push(updated);
  }
}

export function normalizeLinks(value: unknown): Link[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((entry, index) => normalizeLink(entry, index + 1))
    .filter((entry): entry is Link => entry !== null);
}

function normalizeLinkedNoteIds(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return [...new Set(
    value.filter((entry): entry is string =>
      typeof entry === "string" && entry.trim().length > 0
    ),
  )];
}

export function normalizeNoteLinks(value: unknown): NoteLink[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap((entry, index) => {
    if (!entry || typeof entry !== "object") return [];
    const v = entry as Partial<NoteLink>;
    if (typeof v.url !== "string" || !/^https?:\/\//i.test(v.url.trim())) return [];
    const id = typeof v.id === "string" && v.id.trim() ? v.id : `link-${index}`;
    if (seen.has(id)) return [];
    seen.add(id);
    return [{ id, title: typeof v.title === "string" ? v.title.trim() : "", url: v.url.trim() }];
  });
}

export function normalizeNoteDocuments(value: unknown): NoteDocument[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap((entry, index) => {
    if (!entry || typeof entry !== "object") return [];
    const v = entry as Partial<NoteDocument>;
    if (typeof v.data_url !== "string" || !/^data:[\w.+/-]+;base64,/i.test(v.data_url)) return [];
    const id = typeof v.id === "string" && v.id.trim() ? v.id : `document-${index}`;
    if (seen.has(id)) return [];
    seen.add(id);
    return [{ id, name: typeof v.name === "string" ? v.name : "Documento",
      mime_type: typeof v.mime_type === "string" ? v.mime_type : "application/octet-stream",
      data_url: v.data_url }];
  });
}

export function normalizeNoteTasks(value: unknown): NoteTask[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap((entry, index) => {
    if (!entry || typeof entry !== "object") return [];
    const task = entry as Partial<NoteTask>;
    const title = typeof task.title === "string" ? task.title.trim() : "";
    if (!title) return [];
    const id = typeof task.id === "string" && task.id.trim() ? task.id : `note-task-${index}`;
    if (seen.has(id)) return [];
    seen.add(id);
    return [{ id, title, done: task.done === true }];
  });
}

function normalizeItem(value: unknown, fallbackId: string): Item | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as Partial<Item>;

  return {
    id: typeof candidate.id === "string" && candidate.id.trim().length > 0
      ? candidate.id
      : fallbackId,
    title: typeof candidate.title === "string" ? candidate.title : "",
    comment: typeof candidate.comment === "string" ? candidate.comment : "",
    images: normalizeItemImages(candidate.images),
    links: candidate.type === "note" ? normalizeNoteLinks(candidate.links) : [],
    documents: candidate.type === "note" ? normalizeNoteDocuments(candidate.documents) : [],
    note_tasks: candidate.type === "note" ? normalizeNoteTasks(candidate.note_tasks) : [],
    tags: candidate.type === "note" ? normalizeNoteTags(candidate.tags) : [],
    type: candidate.type === "note" ? "note" : "task",
    done: Boolean(candidate.done),
    category_id: typeof candidate.category_id === "string" && candidate.category_id.trim().length > 0
      ? candidate.category_id
      : GENERAL_CATEGORY_ID,
  };
}

export function normalizeItems(value: unknown): Item[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((entry, index) => normalizeItem(entry, `item-${index + 1}`))
    .filter((entry): entry is Item => entry !== null);
}

function normalizeQuickTextGroup(value: unknown, fallbackIndex: number): QuickTextGroup | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as Partial<QuickTextGroup>;
  const now = new Date().toISOString();

  return {
    id: typeof candidate.id === "string" && candidate.id.trim().length > 0
      ? candidate.id
      : `quick-text-group-${fallbackIndex}`,
    name: typeof candidate.name === "string" && candidate.name.trim().length > 0
      ? candidate.name
      : "Sin nombre",
    description: typeof candidate.description === "string"
      ? candidate.description
      : "",
    sort_order: Number.isFinite(Number(candidate.sort_order))
      ? Number(candidate.sort_order)
      : fallbackIndex,
    created_at: typeof candidate.created_at === "string" && candidate.created_at.trim().length > 0
      ? candidate.created_at
      : now,
    updated_at: typeof candidate.updated_at === "string" && candidate.updated_at.trim().length > 0
      ? candidate.updated_at
      : now,
  };
}

export function normalizeQuickTextGroups(value: unknown): QuickTextGroup[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((entry, index) => normalizeQuickTextGroup(entry, index + 1))
    .filter((entry): entry is QuickTextGroup => entry !== null)
    .sort((left, right) => left.sort_order - right.sort_order);
}

function normalizeQuickText(value: unknown, fallbackIndex: number): QuickText | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as Partial<QuickText>;
  const quickText: QuickText = syncLegacyQuickTextGroupId({
    id: typeof candidate.id === "string" && candidate.id.trim().length > 0
      ? candidate.id
      : `quick-text-${fallbackIndex}`,
    title: typeof candidate.title === "string" ? candidate.title : "",
    content: typeof candidate.content === "string" ? candidate.content : "",
    group_ids: normalizeQuickTextGroupIds(candidate),
    group_id: null,
    sort_order: Number.isFinite(Number(candidate.sort_order))
      ? Number(candidate.sort_order)
      : fallbackIndex,
    group_sort_orders: {},
  });

  quickText.group_sort_orders = normalizeQuickTextGroupSortOrders({
    ...quickText,
    group_sort_orders: candidate.group_sort_orders,
  });

  return quickText;
}

export function normalizeQuickTexts(value: unknown): QuickText[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((entry, index) => normalizeQuickText(entry, index + 1))
    .filter((entry): entry is QuickText => entry !== null);
}

export function normalizeFlowNode(value: FlowNodeInput | unknown, fallbackId: string): FlowNode | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as FlowNodeInput;
  const x = Number(candidate.position?.x);
  const y = Number(candidate.position?.y);

  return {
    id: typeof candidate.id === "string" && candidate.id.trim().length > 0
      ? candidate.id
      : fallbackId,
    type: candidate.type === "input"
      || candidate.type === "process"
      || candidate.type === "decision"
      || candidate.type === "output"
      ? candidate.type
      : "process",
    title: typeof candidate.title === "string" ? candidate.title : "",
    description: typeof candidate.description === "string" ? candidate.description : "",
    comments: typeof candidate.comments === "string" ? candidate.comments : "",
    linked_note_ids: normalizeLinkedNoteIds(candidate.linked_note_ids),
    position: {
      x: Number.isFinite(x) ? x : 0,
      y: Number.isFinite(y) ? y : 0,
    },
  };
}

export function normalizeFlowEdge(value: FlowEdgeInput | unknown, fallbackId: string): FlowEdge | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as FlowEdgeInput;
  if (typeof candidate.source !== "string" || candidate.source.trim().length === 0) {
    return null;
  }
  if (typeof candidate.target !== "string" || candidate.target.trim().length === 0) {
    return null;
  }

  return {
    id: typeof candidate.id === "string" && candidate.id.trim().length > 0
      ? candidate.id
      : fallbackId,
    source: candidate.source,
    target: candidate.target,
    label: typeof candidate.label === "string" ? candidate.label : "",
  };
}

export function normalizeFlow(value: unknown, fallbackId: string): Flow | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as Partial<Flow>;
  const flowId = typeof candidate.id === "string" && candidate.id.trim().length > 0
    ? candidate.id
    : fallbackId;
  const normalizedNodes = Array.isArray(candidate.nodes)
    ? candidate.nodes
      .map((node, index) => normalizeFlowNode(node, `${flowId}-node-${index + 1}`))
      .filter((node): node is FlowNode => node !== null)
    : [];
  const validNodeIds = new Set(normalizedNodes.map((node) => node.id));
  const normalizedEdges = Array.isArray(candidate.edges)
    ? candidate.edges
      .map((edge, index) => normalizeFlowEdge(edge, `${flowId}-edge-${index + 1}`))
      .filter((edge): edge is FlowEdge =>
        edge !== null && validNodeIds.has(edge.source) && validNodeIds.has(edge.target)
      )
    : [];
  const rawCategoryId = (candidate as { category_id?: unknown }).category_id;
  const normalizedCategoryId = rawCategoryId === null
    ? null
    : typeof rawCategoryId === "string" && rawCategoryId.trim().length > 0
      ? rawCategoryId
      : GENERAL_CATEGORY_ID;

  return {
    id: flowId,
    category_id: normalizedCategoryId,
    title: typeof candidate.title === "string" ? candidate.title : "",
    comments: typeof candidate.comments === "string" ? candidate.comments : "",
    linked_note_ids: normalizeLinkedNoteIds(candidate.linked_note_ids),
    nodes: normalizedNodes,
    edges: normalizedEdges,
    created_at: typeof candidate.created_at === "string" && candidate.created_at.trim().length > 0
      ? candidate.created_at
      : new Date().toISOString(),
    updated_at: typeof candidate.updated_at === "string" && candidate.updated_at.trim().length > 0
      ? candidate.updated_at
      : (typeof candidate.created_at === "string" && candidate.created_at.trim().length > 0
        ? candidate.created_at
        : new Date().toISOString()),
  };
}

export function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function getFirstNonEmptyLine(value: string): string {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0) ?? "";
}

export function getQuickTextDisplayTitle(
  quickText: Pick<QuickText, "title" | "content">,
): string {
  const trimmedTitle = quickText.title.trim();
  if (trimmedTitle.length > 0) {
    return trimmedTitle;
  }

  const firstLine = getFirstNonEmptyLine(quickText.content);
  return firstLine.length > 0 ? firstLine : "Sin título";
}

export function getQuickTextPreview(
  quickText: Pick<QuickText, "content">,
  maxLength = 140,
): string {
  const collapsed = collapseWhitespace(quickText.content);
  if (collapsed.length <= maxLength) {
    return collapsed;
  }

  return `${collapsed.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
}

export function getItemPreview(value: string, maxLength = 160): string {
  const collapsed = collapseWhitespace(value);
  if (collapsed.length <= maxLength) {
    return collapsed;
  }

  return `${collapsed.slice(0, Math.max(0, maxLength - 1)).trimEnd()}â€¦`;
}

export function getItemDisplayTitle(item: Pick<Item, "title" | "comment" | "type">): string {
  const trimmedTitle = item.title.trim();
  if (trimmedTitle.length > 0) {
    return trimmedTitle;
  }

  if (item.type === "note") {
    const firstLine = getFirstNonEmptyLine(item.comment);
    if (firstLine.length > 0) {
      return firstLine;
    }
  }

  return "Sin título";
}

export function normalizeAppData(appData: AppData | null | undefined): AppData {
  const normalized = structuredClone(appData ?? createDefaultAppData());
  normalized.__SCHEMA_VERSION__ = SCHEMA_VERSION;
  normalized.__SYSTEM_HOME_TEXT__ =
    typeof normalized.__SYSTEM_HOME_TEXT__ === "string"
      ? normalized.__SYSTEM_HOME_TEXT__
      : DEFAULT_HOME_TEXT;

  const categories = getCategoryMap(normalized);
  normalized.__SYSTEM_TASKS__ = normalizeItems(getTasks(normalized));
  normalized.__SYSTEM_NOTE_TAGS__ = getAvailableNoteTags(normalized.__SYSTEM_TASKS__,
    normalizeNoteTags(normalized.__SYSTEM_NOTE_TAGS__, Infinity));
  const tasks = getTasks(normalized);
  normalized.__SYSTEM_QUICK_TEXTS__ = normalizeQuickTexts(getQuickTexts(normalized));
  normalized.__SYSTEM_QUICK_TEXT_GROUPS__ = normalizeQuickTextGroups(
    (normalized as Partial<AppData>).__SYSTEM_QUICK_TEXT_GROUPS__,
  );
  normalized.__SYSTEM_FLOWS__ = getFlows(normalized)
    .map((flow, index) => normalizeFlow(flow, `flow-${index + 1}`))
    .filter((flow): flow is Flow => flow !== null);
  normalized.__SYSTEM_GLOBAL_FLOW_LINKED_NOTE_IDS__ = normalizeLinkedNoteIds(
    (normalized as Partial<AppData>).__SYSTEM_GLOBAL_FLOW_LINKED_NOTE_IDS__,
  );
  normalized.__SYSTEM_GLOBAL_QUICK_TEXT_LINKED_NOTE_IDS__ = normalizeLinkedNoteIds(
    (normalized as Partial<AppData>).__SYSTEM_GLOBAL_QUICK_TEXT_LINKED_NOTE_IDS__,
  );
  const validCategoryIds = new Set(Object.keys(categories));
  normalized.__SYSTEM_CONCEPT_NODES__ = normalizeConceptNodes(
    (normalized as Partial<AppData>).__SYSTEM_CONCEPT_NODES__,
  );

  const generalCategory = categories[GENERAL_CATEGORY_ID];
  generalCategory.id = GENERAL_CATEGORY_ID;
  generalCategory.name = GENERAL_CATEGORY_NAME;
  generalCategory.parent_id = null;
  generalCategory.icon ||= "Carpeta";
  generalCategory.links = normalizeLinks(generalCategory.links);
  generalCategory.notes ||= "";
  delete (generalCategory as Category & { type?: string }).type;

  for (const [categoryId, category] of Object.entries(categories)) {
    category.id ||= categoryId;
    category.name ||= categoryId === GENERAL_CATEGORY_ID ? GENERAL_CATEGORY_NAME : "Sin nombre";
    category.icon ||= "Carpeta";
    category.links = normalizeLinks(category.links);
    category.notes ||= "";
    if (category.map_archive_offsets !== undefined) category.map_archive_offsets = normalizeMapArchiveOffsets(category.map_archive_offsets);
    const rootPosition = category.map_root_position;
    if (rootPosition && Number.isFinite(rootPosition.x) && Number.isFinite(rootPosition.y)) {
      category.map_root_position = { x: Math.round(rootPosition.x), y: Math.round(rootPosition.y) };
    } else {
      delete category.map_root_position;
    }
    delete (category as Category & { type?: string }).type;
    if (categoryId === GENERAL_CATEGORY_ID) {
      category.parent_id = null;
      continue;
    }
    if (category.parent_id && !validCategoryIds.has(category.parent_id)) {
      category.parent_id = GENERAL_CATEGORY_ID;
    }
  }

  for (const item of tasks) {
    item.id ||= generateItemId();
    item.title ||= "";
    item.comment ||= "";
    item.images = normalizeItemImages(item.images);
    item.links = item.type === "note" ? normalizeNoteLinks(item.links) : [];
    item.documents = item.type === "note" ? normalizeNoteDocuments(item.documents) : [];
    item.tags = item.type === "note" ? normalizeNoteTags(item.tags) : [];
    item.type ||= "task";
    item.done ||= false;
    if (!item.category_id || !validCategoryIds.has(item.category_id)) {
      item.category_id = GENERAL_CATEGORY_ID;
    }
  }

  const nodeIds = new Set(normalized.__SYSTEM_CONCEPT_NODES__.map((node) => node.id));
  const nodeById = new Map(normalized.__SYSTEM_CONCEPT_NODES__.map((node) => [node.id, node]));
  normalized.__SYSTEM_CONCEPT_NODES__ = normalized.__SYSTEM_CONCEPT_NODES__
    .filter((node) => validCategoryIds.has(node.category_id));
  for (const node of normalized.__SYSTEM_CONCEPT_NODES__) {
    const visited = new Set([node.id]);
    let parentId = node.parent_id;
    while (parentId) {
      const parent = nodeById.get(parentId);
      if (!nodeIds.has(parentId) || !parent || parent.category_id !== node.category_id || visited.has(parentId)) {
        node.parent_id = null;
        break;
      }
      visited.add(parentId);
      parentId = parent.parent_id;
    }
  }

  ensurePrimaryMapNotes(normalized);

  const validNoteIds = new Set(
    tasks
      .filter((item) => item.type === "note")
      .map((item) => item.id),
  );
  const validQuickTextGroupIds = new Set(
    normalized.__SYSTEM_QUICK_TEXT_GROUPS__.map((group) => group.id),
  );

  for (const quickText of normalized.__SYSTEM_QUICK_TEXTS__) {
    quickText.group_ids = normalizeQuickTextGroupIds(quickText)
      .filter((groupId) => validQuickTextGroupIds.has(groupId));
    syncLegacyQuickTextGroupId(quickText);
    quickText.group_sort_orders = normalizeQuickTextGroupSortOrders(
      quickText,
      validQuickTextGroupIds,
    );
  }

  normalized.__SYSTEM_GLOBAL_FLOW_LINKED_NOTE_IDS__ =
    normalized.__SYSTEM_GLOBAL_FLOW_LINKED_NOTE_IDS__.filter((noteId) =>
      validNoteIds.has(noteId)
    );
  normalized.__SYSTEM_GLOBAL_QUICK_TEXT_LINKED_NOTE_IDS__ =
    normalized.__SYSTEM_GLOBAL_QUICK_TEXT_LINKED_NOTE_IDS__.filter((noteId) =>
      validNoteIds.has(noteId)
    );

  for (const node of normalized.__SYSTEM_CONCEPT_NODES__) {
    node.linked_note_ids = node.linked_note_ids.filter((noteId) => validNoteIds.has(noteId));
    node.group_note_ids = node.group_note_ids?.filter(noteId => node.linked_note_ids.includes(noteId));
    node.archived_note_ids = node.archived_note_ids?.filter(noteId => node.linked_note_ids.includes(noteId));
    node.note_positions = Object.fromEntries(Object.entries(node.note_positions)
      .filter(([noteId]) => node.linked_note_ids.includes(noteId)));
  }

  for (const node of normalized.__SYSTEM_CONCEPT_NODES__) {
    if (!node.parent_note_id) continue;
    const owner = node.parent_id ? nodeById.get(node.parent_id) : undefined;
    if (!owner?.linked_note_ids.includes(node.parent_note_id)) {
      delete node.parent_note_id;
      if (owner?.is_group) node.parent_id = null;
    }
  }

  for (const flow of normalized.__SYSTEM_FLOWS__) {
    if (flow.category_id !== null && !validCategoryIds.has(flow.category_id)) {
      flow.category_id = GENERAL_CATEGORY_ID;
    }

    flow.linked_note_ids = flow.linked_note_ids.filter((noteId) => validNoteIds.has(noteId));
    flow.nodes = flow.nodes.map((node) => ({
      ...node,
      linked_note_ids: node.linked_note_ids.filter((noteId) => validNoteIds.has(noteId)),
    }));
  }

  return normalized;
}

export function getCategory(appData: AppData, categoryId: string | null): Category | null {
  if (!categoryId) {
    return null;
  }
  return getCategoryMap(appData)[categoryId] ?? null;
}

export function getItemCategoryId(item: Item): string {
  return item.category_id || GENERAL_CATEGORY_ID;
}

export function generateCategoryId(appData: AppData): string {
  const existingIds = new Set(Object.keys(getCategoryMap(appData)));
  while (true) {
    const candidate = `cat_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;
    if (!existingIds.has(candidate)) {
      return candidate;
    }
  }
}

function categorySortKey(category: Category): [number, string, string] {
  const isGeneral = category.id === GENERAL_CATEGORY_ID ? 0 : 1;
  return [isGeneral, category.name.toLowerCase(), category.id];
}

function compareCategoryOrder(left: Category, right: Category): number {
  const leftKey = categorySortKey(left);
  const rightKey = categorySortKey(right);
  for (let index = 0; index < leftKey.length; index += 1) {
    if (leftKey[index] < rightKey[index]) {
      return -1;
    }
    if (leftKey[index] > rightKey[index]) {
      return 1;
    }
  }
  return 0;
}

// Data requires General as a fallback. Keep it discoverable whenever it holds content.
export function visibleInNavigation(data: AppData, id: string): boolean {
  if (id !== GENERAL_CATEGORY_ID) return true;
  const category = data.__SYSTEM_CATEGORIES__[id];
  return Boolean(category?.links.length || category?.notes.trim()
    || categoryHasChildren(data, id)
    || getItemsForCategory(data, id).length
    || data.__SYSTEM_CONCEPT_NODES__.some(node => node.category_id === id)
    || data.__SYSTEM_FLOWS__.some(flow => flow.category_id === id));
}

export function getRootCategories(appData: AppData): Category[] {
  return Object.values(getCategoryMap(appData))
    .filter((category) => category.parent_id === null && visibleInNavigation(appData, category.id))
    .sort(compareCategoryOrder);
}

export function getChildCategories(appData: AppData, parentId: string | null): Category[] {
  return Object.values(getCategoryMap(appData))
    .filter((category) => category.parent_id === parentId)
    .sort(compareCategoryOrder);
}

export function getFlatCategoryEntries(appData: AppData): Array<[Category, number]> {
  const entries: Array<[Category, number]> = [];

  function walk(parentId: string | null, depth: number): void {
    for (const category of getChildCategories(appData, parentId)) {
      entries.push([category, depth]);
      walk(category.id, depth + 1);
    }
  }

  walk(null, 0);
  return entries;
}

export function getDescendantIds(appData: AppData, categoryId: string): Set<string> {
  const descendants = new Set<string>();
  for (const child of getChildCategories(appData, categoryId)) {
    descendants.add(child.id);
    for (const descendantId of getDescendantIds(appData, child.id)) {
      descendants.add(descendantId);
    }
  }
  return descendants;
}

export function categoryHasChildren(appData: AppData, categoryId: string): boolean {
  return Object.values(getCategoryMap(appData)).some(
    (category) => category.parent_id === categoryId,
  );
}

export function wouldCreateCycle(
  appData: AppData,
  categoryId: string,
  newParentId: string | null,
): boolean {
  if (!newParentId) {
    return false;
  }
  if (categoryId === newParentId) {
    return true;
  }
  return getDescendantIds(appData, categoryId).has(newParentId);
}

export function isNameTakenUnderParent(
  appData: AppData,
  name: string,
  parentId: string | null,
  excludeCategoryId: string | null = null,
): boolean {
  const normalizedName = name.trim().toLowerCase();
  return getChildCategories(appData, parentId).some((category) => {
    if (category.id === excludeCategoryId) {
      return false;
    }
    return category.name.trim().toLowerCase() === normalizedName;
  });
}

export function getCategoryBreadcrumb(
  appData: AppData,
  categoryId: string | null,
  includeGeneral = true,
): string {
  if (!categoryId) {
    return GENERAL_CATEGORY_NAME;
  }

  const parts: string[] = [];
  const seen = new Set<string>();
  let current = getCategory(appData, categoryId);

  while (current) {
    if (seen.has(current.id)) {
      break;
    }

    seen.add(current.id);
    if (includeGeneral || current.id !== GENERAL_CATEGORY_ID) {
      parts.unshift(current.name);
    }
    current = current.parent_id ? getCategory(appData, current.parent_id) : null;
  }

  return parts.length > 0 ? parts.join(" / ") : GENERAL_CATEGORY_NAME;
}

export function getCategoryPathIds(appData: AppData, categoryId: string | null): string[] {
  if (!categoryId) {
    return [];
  }

  const pathIds: string[] = [];
  const seen = new Set<string>();
  let current = getCategory(appData, categoryId);

  while (current) {
    if (seen.has(current.id)) {
      break;
    }

    seen.add(current.id);
    pathIds.unshift(current.id);
    current = current.parent_id ? getCategory(appData, current.parent_id) : null;
  }

  return pathIds;
}

export function getAvailableParentEntries(
  appData: AppData,
  editingCategoryId: string | null = null,
): Array<[string, string]> {
  const excludedIds = new Set<string>();

  if (editingCategoryId) {
    excludedIds.add(editingCategoryId);
    for (const descendantId of getDescendantIds(appData, editingCategoryId)) {
      excludedIds.add(descendantId);
    }
  }

  return getFlatCategoryEntries(appData)
    .filter(([category]) => !excludedIds.has(category.id))
    .map(([category]) => [category.id, getCategoryBreadcrumb(appData, category.id)]);
}

export function getCategoryOptions(appData: AppData): Array<[string, string]> {
  return getFlatCategoryEntries(appData).map(([category]) => [
    category.id,
    getCategoryBreadcrumb(appData, category.id),
  ]);
}

export function resolveParentSelection(value: string): string | null {
  return value === ROOT_CATEGORY_OPTION ? null : value;
}

export function getCategoryChildrenSummary(appData: AppData, categoryId: string): string {
  const childCount = getChildCategories(appData, categoryId).length;
  if (childCount === 0) {
    return "Sin subcategorías";
  }
  return childCount === 1 ? "1 subcategoría" : `${childCount} subcategorías`;
}

export function getItemsForCategory(appData: AppData, categoryId: string): Item[] {
  return getTasks(appData).filter((item) => getItemCategoryId(item) === categoryId);
}

export function getNotesForCategory(appData: AppData, categoryId: string): Item[] {
  return getItemsForCategory(appData, categoryId).filter((item) => item.type === "note");
}

export function getTasksForCategory(appData: AppData, categoryId: string): Item[] {
  return getItemsForCategory(appData, categoryId).filter((item) => item.type !== "note");
}

export function getFlowsForCategory(appData: AppData, categoryId: string): Flow[] {
  return getFlows(appData)
    .filter((flow) => flow.category_id === categoryId)
    .sort((left, right) => right.updated_at.localeCompare(left.updated_at));
}

export function getFlowCategoryDisplayLabel(
  appData: AppData | null,
  categoryId: Flow["category_id"],
  labels: {
    unlinked?: string;
    missing?: string;
  } = {},
): string {
  const unlinkedLabel = labels.unlinked ?? "Sin categoria";
  const missingLabel = labels.missing ?? "Categoria no disponible";

  if (categoryId === null) {
    return unlinkedLabel;
  }

  if (!appData) {
    return missingLabel;
  }

  const category = getCategory(appData, categoryId);
  if (!category) {
    return missingLabel;
  }

  return getCategoryBreadcrumb(appData, category.id);
}

export function getFlowById(appData: AppData, flowId: string | null): Flow | null {
  if (!flowId) {
    return null;
  }

  return getFlows(appData).find((flow) => flow.id === flowId) ?? null;
}

export function getCategoryCounts(appData: AppData, categoryId: string): {
  noteCount: number;
  taskCount: number;
} {
  return getItemsForCategory(appData, categoryId).reduce(
    (counts, item) => {
      if (item.type === "note") {
        counts.noteCount += 1;
      } else {
        counts.taskCount += 1;
      }
      return counts;
    },
    { noteCount: 0, taskCount: 0 },
  );
}

export function formatItemCounts(noteCount: number, taskCount: number): string {
  const noteLabel = noteCount === 1 ? "nota" : "notas";
  const taskLabel = taskCount === 1 ? "tarea" : "tareas";
  return `${noteCount} ${noteLabel} • ${taskCount} ${taskLabel}`;
}

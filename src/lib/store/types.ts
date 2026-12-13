export type ItemType = "task" | "note";
export type FlowNodeType = "input" | "process" | "decision" | "output";
export type AppView =
  | "welcome"
  | "category"
  | "board"
  | "logs"
  | "backups"
  | "transcription"
  | "quick-texts"
  | "search"
  | "flows"
  | "item-editor"
  | "flow-editor";
export type BoardMode = "gallery" | "detail";
export type LogLevel = "debug" | "info" | "warn" | "error" | "fatal";
export type CategorySection =
  | "overview"
  | "concept-map"
  | "tasks"
  | "notes"
  | "links"
  | "subcategories"
  | "flows";
export interface Link {
  title: string;
  url: string;
  images: ItemImage[];
  comments: string;
}

export interface LinkFormInput {
  title: string;
  url: string;
  images?: ItemImage[];
  comments?: string;
}

export interface QuickText {
  id: string;
  title: string;
  content: string;
  group_ids: string[];
  // Legacy compatibility field. Prefer group_ids for new logic.
  group_id: string | null;
  sort_order: number;
  group_sort_orders: Record<string, number>;
}

export interface QuickTextGroup {
  id: string;
  name: string;
  description: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface Category {
  id: string;
  name: string;
  parent_id: string | null;
  icon: string;
  links: Link[];
  notes: string;
  map_root_position?: { x: number; y: number } | null;
  /** Archive badge offsets from the center of each owning map card. */
  map_archive_offsets?: Record<string, { x: number; y: number }>;
}

export interface ItemImage {
  id: string;
  data_url: string;
  name: string;
}

export interface NoteLink {
  id: string;
  title: string;
  url: string;
}

export interface NoteDocument {
  id: string;
  name: string;
  mime_type: string;
  data_url: string;
}

export interface NoteTask {
  id: string;
  title: string;
  done: boolean;
}

export interface Item {
  id: string;
  title: string;
  comment: string;
  images: ItemImage[];
  links: NoteLink[];
  documents: NoteDocument[];
  note_tasks: NoteTask[];
  tags: string[];
  type: ItemType;
  done: boolean;
  category_id: string;
}

export interface ConceptNode {
  id: string;
  category_id: string;
  parent_id: string | null;
  /** When set, the parent is this linked note on the node named by parent_id. */
  parent_note_id?: string;
  title: string;
  color: string;
  icon: string;
  linked_note_ids: string[];
  group_note_ids?: string[];
  archived?: boolean;
  archived_note_ids?: string[];
  is_group?: boolean;
  group_member_keys?: string[];
  group_title?: string;
  /** Primary editable note for this map node; legacy nodes are migrated automatically. */
  primary_note_id: string | null;
  position: { x: number; y: number } | null;
  width: number | null;
  note_positions: Record<string, { x: number; y: number }>;
}

export interface FlowNode {
  id: string;
  type: FlowNodeType;
  title: string;
  description: string;
  comments: string;
  linked_note_ids: string[];
  position: {
    x: number;
    y: number;
  };
}

export interface FlowEdge {
  id: string;
  source: string;
  target: string;
  label: string;
}

export interface Flow {
  id: string;
  category_id: string | null;
  title: string;
  comments: string;
  linked_note_ids: string[];
  nodes: FlowNode[];
  edges: FlowEdge[];
  created_at: string;
  updated_at: string;
}

export interface ItemEditorState {
  editingItem: Item | null;
  editingIndex: number | null;
  initialCategoryId: string | null;
  initialType: ItemType;
  title: string;
}

export interface AppData {
  __SYSTEM_NOTE_TAGS__?: string[];
  __SCHEMA_VERSION__: number;
  __SYSTEM_HOME_TEXT__: string;
  __SYSTEM_CATEGORIES__: Record<string, Category>;
  __SYSTEM_TASKS__: Item[];
  __SYSTEM_QUICK_TEXTS__: QuickText[];
  __SYSTEM_QUICK_TEXT_GROUPS__: QuickTextGroup[];
  __SYSTEM_FLOWS__: Flow[];
  __SYSTEM_CONCEPT_NODES__: ConceptNode[];
  __SYSTEM_GLOBAL_FLOW_LINKED_NOTE_IDS__: string[];
  __SYSTEM_GLOBAL_QUICK_TEXT_LINKED_NOTE_IDS__: string[];
}

export interface LogStatus {
  sessionId: string;
  sessionStartedAt: string;
  sessionFilePath: string;
  logDirectory: string;
  entryCount: number;
  lastExportPath: string | null;
  appName: string;
  appVersion: string;
  buildProfile: string;
  platform: string;
}

export interface BackupInfo {
  name: string;
  kind: "manual" | "auto" | "unknown";
  sizeBytes: number;
  modifiedAt: string;
  createdLabel: string;
}

export interface UIState {
  currentCategoryId: string | null;
  currentView: AppView;
  currentBoardMode: BoardMode;
  currentBoardFilterId: string | null;
  currentCategorySection: CategorySection;
  currentFlowId: string | null;
}

export interface NavigationSnapshot {
  view: AppView;
  categoryId: string | null;
  boardMode: BoardMode;
  boardFilterId: string | null;
  categorySection: CategorySection;
  flowId: string | null;
}

export interface CategoryFormInput {
  name: string;
  parentId: string | null;
  icon: string;
}

export interface ItemFormInput {
  id?: string;
  title: string;
  comment: string;
  type: ItemType;
  categoryId: string;
  images?: ItemImage[];
  links?: NoteLink[];
  documents?: NoteDocument[];
  noteTasks?: NoteTask[];
  tags?: string[];
}

export interface QuickTextFormInput {
  title: string;
  content: string;
  group_ids?: string[];
  group_id?: string | null;
}

export interface QuickTextGroupFormInput {
  name: string;
  description: string;
}

export interface FlowNodeInput {
  id?: string;
  type?: FlowNodeType;
  title?: string;
  description?: string;
  comments?: string;
  linked_note_ids?: string[];
  position?: {
    x?: number;
    y?: number;
  };
}

export interface FlowEdgeInput {
  id?: string;
  source?: string;
  target?: string;
  label?: string;
}

export interface CreateFlowInput {
  categoryId: string | null;
  title?: string;
  comments?: string;
  linked_note_ids?: string[];
  nodes?: FlowNodeInput[];
  edges?: FlowEdgeInput[];
}

export interface UpdateFlowInput {
  categoryId?: string | null;
  title?: string;
  comments?: string;
  linked_note_ids?: string[];
  nodes?: FlowNodeInput[];
  edges?: FlowEdgeInput[];
}

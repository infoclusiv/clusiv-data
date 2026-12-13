import type { AppData, ConceptNode } from "$lib/store/types";
import { CATEGORY_ROOT_TARGET, type MapElementPosition } from "./conceptMapSelection.ts";

export interface MapArchiveEntry {
  key: string;
  ownerKey: string;
  conceptId: string;
  noteId: string | null;
  descendantCount: number;
}

export function normalizeMapArchiveOffsets(value: unknown): Record<string, { x: number; y: number }> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).flatMap(([key, point]) => {
    if (!key.trim() || !point || typeof point !== "object" ||
      !Number.isFinite(point.x) || !Number.isFinite(point.y)) return [];
    return [[key, { x: Math.round(point.x), y: Math.round(point.y) }]];
  }));
}

export function setMapArchiveOffset(data: AppData, categoryId: string, ownerKey: string, offset: { x: number; y: number }): void {
  const category = data.__SYSTEM_CATEGORIES__[categoryId];
  if (!category || !Number.isFinite(offset.x) || !Number.isFinite(offset.y)) throw new Error("Posición de archivo inválida.");
  const archive = getMapArchive(data.__SYSTEM_CONCEPT_NODES__.filter(node => node.category_id === categoryId));
  if (ownerKey !== CATEGORY_ROOT_TARGET && !archive.entries.has(ownerKey)) throw new Error("La nota de origen ya no existe en este mapa.");
  category.map_archive_offsets = { ...category.map_archive_offsets, [ownerKey]: { x: Math.round(offset.x), y: Math.round(offset.y) } };
}

/** Connect the card boundary to the freely positioned circular archive badge. */
export function archiveBadgeConnector(width: number, height: number, offset: { x: number; y: number }): string {
  const distance = Math.hypot(offset.x, offset.y);
  const boundary = Math.max(Math.abs(offset.x) / Math.max(1, width / 2), Math.abs(offset.y) / Math.max(1, height / 2));
  if (distance <= 18 || boundary <= 1) return "";
  const start = { x: offset.x / boundary, y: offset.y / boundary };
  const end = { x: offset.x * (1 - 18 / distance), y: offset.y * (1 - 18 / distance) };
  if (Math.hypot(end.x, end.y) <= Math.hypot(start.x, start.y)) return "";
  return `M ${start.x} ${start.y} L ${end.x} ${end.y}`;
}

/** Archiving belongs to a map occurrence, so shared notes in other branches stay visible. */
export function getMapArchive(nodes: readonly ConceptNode[]) {
  const records = new Map(nodes.map(node => [node.id, node]));
  const parents = new Map<string, string>();
  const entries = new Map<string, Omit<MapArchiveEntry, "ownerKey" | "descendantCount">>();
  const archived = new Set<string>();
  for (const node of nodes) {
    if (!node.is_group) {
      const parent = node.parent_id ? records.get(node.parent_id) : undefined;
      const parentKey = parent && node.parent_note_id && parent.linked_note_ids.includes(node.parent_note_id)
        ? parent.id + "::" + node.parent_note_id
        : parent && !parent.is_group ? parent.id : CATEGORY_ROOT_TARGET;
      parents.set(node.id, parentKey);
      entries.set(node.id, { key: node.id, conceptId: node.id, noteId: node.primary_note_id });
      if (node.archived) archived.add(node.id);
    }
    for (const noteId of node.linked_note_ids) {
      const key = node.id + "::" + noteId;
      parents.set(key, node.is_group ? CATEGORY_ROOT_TARGET : node.id);
      entries.set(key, { key, conceptId: node.id, noteId });
      if (node.archived_note_ids?.includes(noteId)) archived.add(key);
    }
  }
  const hidden = new Set<string>();
  const descendantCounts = new Map<string, number>();
  for (const key of parents.keys()) {
    const seen = new Set<string>();
    let current: string | undefined = key;
    while (current && !seen.has(current)) {
      if (archived.has(current)) hidden.add(key);
      if (current !== key) descendantCounts.set(current, (descendantCounts.get(current) ?? 0) + 1);
      seen.add(current);
      current = parents.get(current);
    }
  }
  const branches: MapArchiveEntry[] = [];
  for (const key of archived) {
    const ownerKey = parents.get(key) ?? CATEGORY_ROOT_TARGET;
    if (hidden.has(ownerKey)) continue;
    const entry = entries.get(key);
    if (entry) branches.push({ ...entry, ownerKey, descendantCount: descendantCounts.get(key) ?? 0 });
  }
  return { hidden, branches, parents, entries };
}

/** Save visible geometry with the archive flags in the same transaction. */
export function setMapNotesArchived(
  nodes: ConceptNode[], categoryId: string, keys: readonly string[], archived: boolean,
  positions: readonly MapElementPosition[] = [],
): void {
  const records = nodes.filter(node => node.category_id === categoryId);
  const byId = new Map(records.map(node => [node.id, node]));
  const state = getMapArchive(records);
  const selected = new Set(keys.filter(key => state.parents.has(key) && (!archived || !state.hidden.has(key))));
  for (const key of selected) {
    if (archived) {
      let parent = state.parents.get(key);
      const seen = new Set<string>();
      let covered = false;
      while (parent && !seen.has(parent)) {
        if (selected.has(parent)) { covered = true; break; }
        seen.add(parent);
        parent = state.parents.get(parent);
      }
      if (covered) continue;
    }
    const entry = state.entries.get(key)!;
    const node = byId.get(entry.conceptId)!;
    if (node.id === key) node.archived = archived;
    else {
      if (!entry.noteId) continue;
      const ids = new Set(node.archived_note_ids ?? []);
      const noteId = entry.noteId;
      if (archived) ids.add(noteId); else ids.delete(noteId);
      node.archived_note_ids = [...ids];
    }
  }
  for (const position of positions) {
    const node = byId.get(position.conceptId);
    if (!node || !Number.isFinite(position.x) || !Number.isFinite(position.y)) continue;
    const point = { x: Math.round(position.x), y: Math.round(position.y) };
    if (position.noteId && node.linked_note_ids.includes(position.noteId)) node.note_positions[position.noteId] = point;
    else if (!position.noteId) node.position = point;
  }
}

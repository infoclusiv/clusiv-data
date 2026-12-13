import type { ConceptNode, Item } from "$lib/store/types";
import type { MapElementPosition } from "./conceptMapSelection";
import { assertConceptReparent } from "./conceptReparent.ts";

export type GroupNoteDestination =
  | { kind: "map" }
  | { kind: "concept" | "group"; id: string };

export function isConceptGroup(node: ConceptNode): boolean {
  return Boolean(node.is_group || node.group_member_keys || node.group_note_ids?.length);
}

export function assignedGroupNoteIds(group: ConceptNode): string[] {
  return group.is_group ? group.linked_note_ids
    : group.linked_note_ids.filter(id => group.group_note_ids?.includes(id));
}

/** Build the replacement map before committing any reassignment. */
export function dissolveConceptGroup(
  nodes: readonly ConceptNode[],
  items: readonly Item[],
  categoryId: string,
  groupId: string,
  destinations: ReadonlyMap<string, GroupNoteDestination>,
  positions: readonly MapElementPosition[],
  newConceptId: () => string,
): ConceptNode[] {
  const mapNodes = structuredClone(nodes.filter(node => node.category_id === categoryId));
  const group = mapNodes.find(node => node.id === groupId);
  if (!group || !isConceptGroup(group)) throw new Error("El grupo ya no existe.");

  const reassignedKeys = new Map<string, string>();
  const assignedIds = [...assignedGroupNoteIds(group)];
  const positionByNoteId = new Map(positions
    .filter(position => position.conceptId === groupId && position.noteId)
    .map(position => [position.noteId, position]));

  for (const noteId of assignedIds) {
    const note = items.find(item => item.id === noteId && item.type === "note");
    const destination = destinations.get(noteId);
    if (!note || !destination) throw new Error("Elige un destino para cada nota del grupo.");

    const point = positionByNoteId.get(noteId) ?? group.note_positions[noteId];
    const position = point && Number.isFinite(point.x) && Number.isFinite(point.y)
      ? { x: Math.round(point.x), y: Math.round(point.y) } : null;
    const children = mapNodes.filter(node => node.parent_id === groupId && node.parent_note_id === noteId);
    const oldKey = groupId + "::" + noteId;
    const archived = group.archived_note_ids?.includes(noteId) ?? false;

    if (destination.kind === "map") {
      let target = mapNodes.find(node => !node.is_group && node.primary_note_id === noteId);
      if (!target) {
        target = {
          id: newConceptId(), category_id: categoryId, parent_id: null, primary_note_id: noteId,
          title: note.title, color: group.color, icon: "FileText",
          linked_note_ids: [], note_positions: {}, position, width: null,
          archived,
        };
        mapNodes.push(target);
      }
      for (const child of children) {
        assertConceptReparent(mapNodes, child.id, target.id);
        child.parent_id = target.id;
        delete child.parent_note_id;
      }
      reassignedKeys.set(oldKey, target.id);
      continue;
    }

    const target = mapNodes.find(node => node.id === destination.id);
    const isValid = target && (destination.kind === "group"
      ? target.id !== groupId && isConceptGroup(target)
      : !target.is_group && target.primary_note_id !== noteId &&
        (target.id === groupId || !target.group_note_ids?.includes(noteId)));
    if (!target || !isValid) throw new Error("Uno de los destinos ya no está disponible.");

    for (const child of children) {
      assertConceptReparent(mapNodes, child.id, target.id);
      child.parent_id = target.id;
    }
    if (!target.linked_note_ids.includes(noteId)) {
      target.linked_note_ids.push(noteId);
      if (archived) target.archived_note_ids = [...new Set([...(target.archived_note_ids ?? []), noteId])];
    }
    if (position && !target.note_positions[noteId]) target.note_positions[noteId] = position;
    if (destination.kind === "group") {
      target.group_note_ids = [...new Set([...(target.group_note_ids ?? []), noteId])];
    }
    reassignedKeys.set(oldKey, target.id + "::" + noteId);
  }

  if (group.is_group) {
    mapNodes.splice(mapNodes.indexOf(group), 1);
    for (const node of mapNodes) {
      if (node.parent_id === groupId) {
        node.parent_id = null;
        delete node.parent_note_id;
      }
    }
  } else {
    // Older maps store the group on a regular concept. Keep that concept and
    // any cards reassigned to it as ordinary linked notes.
    const movedIds = new Set(assignedIds.filter(noteId => reassignedKeys.get(groupId + "::" + noteId) !== groupId + "::" + noteId));
    group.linked_note_ids = group.linked_note_ids.filter(id => !movedIds.has(id));
    for (const noteId of movedIds) delete group.note_positions[noteId];
    group.archived_note_ids = group.archived_note_ids?.filter(id => !movedIds.has(id));
    delete group.group_note_ids;
    delete group.group_member_keys;
    delete group.group_title;
  }

  for (const node of mapNodes) {
    if (!node.group_member_keys) continue;
    const ownGroupNotes = new Set(node.group_note_ids?.map(id => node.id + "::" + id));
    node.group_member_keys = [...new Set(node.group_member_keys.map(key => reassignedKeys.get(key) ?? key))]
      .filter(key => !ownGroupNotes.has(key));
  }
  const remaining = new Map(mapNodes.map(node => [node.id, node]));
  const result: ConceptNode[] = [];
  for (const node of nodes) {
    if (node.category_id !== categoryId) {
      result.push(node);
    } else {
      const updated = remaining.get(node.id);
      if (updated) result.push(updated);
      remaining.delete(node.id);
    }
  }
  return [...result, ...remaining.values()];
}

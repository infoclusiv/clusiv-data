import type { ConceptNode, Item } from "$lib/store/types";
import type { MapPoint } from "./conceptMapViewport";

export const CATEGORY_ROOT_TARGET = "__category_root__";

export interface MapElementPosition extends MapPoint {
  conceptId: string;
  noteId?: string;
}

export function mapElementKey({ conceptId, noteId }: MapElementPosition): string {
  return noteId ? `${conceptId}::${noteId}` : conceptId;
}

export interface MapClipboard {
  elements: MapElementPosition[];
  nodes: ConceptNode[];
  notes: Item[];
}

export function pasteMapSelection(
  clipboard: MapClipboard,
  categoryId: string,
  nodes: ConceptNode[],
  items: Item[],
  offset: MapPoint,
  newNoteId: () => string,
  newConceptId: () => string,
): string[] {
  const targets = new Map(nodes.filter(node => node.category_id === categoryId).map(node => [node.id, node]));
  const sourceNodes = new Map(clipboard.nodes.map(node => [node.id, node]));
  const sourceNotes = new Map(clipboard.notes.map(note => [note.id, note]));
  const conceptIds = new Map(clipboard.elements.filter(element => !element.noteId && sourceNodes.has(element.conceptId))
    .map(element => [element.conceptId, newConceptId()]));
  const noteIds = new Map<string, string>();
  const copiedCards = new Map<string, { conceptId: string; noteId: string }>();
  const pasted: string[] = [];

  function duplicateNote(id: string | null): string | null {
    const source = id ? sourceNotes.get(id) : undefined;
    if (!source) return null;
    const existing = noteIds.get(source.id);
    if (existing) return existing;
    const copy = { ...structuredClone(source), id: newNoteId(), category_id: categoryId };
    noteIds.set(source.id, copy.id);
    items.push(copy);
    return copy.id;
  }

  function offsetPosition({ x, y }: MapPoint): MapPoint {
    return { x: Math.round(x + offset.x), y: Math.round(y + offset.y) };
  }

  for (const element of clipboard.elements) {
    if (element.noteId) continue;
    const source = sourceNodes.get(element.conceptId);
    const id = conceptIds.get(element.conceptId);
    if (!source || !id) continue;
    const parentId = source.parent_id;
    const copy = {
      ...source, id, category_id: categoryId,
      parent_id: parentId ? conceptIds.get(parentId) ?? targets.get(parentId)?.id ?? null : null,
      primary_note_id: duplicateNote(source.primary_note_id),
      position: offsetPosition(element), linked_note_ids: [], group_note_ids: [], note_positions: {},
      archived: false, archived_note_ids: [],
    };
    nodes.push(copy);
    targets.set(id, copy);
    pasted.push(id);
  }

  for (const element of clipboard.elements) {
    if (!element.noteId) continue;
    const target = targets.get(conceptIds.get(element.conceptId) ?? element.conceptId);
    if (!target) continue;
    const noteId = duplicateNote(element.noteId);
    if (!noteId) continue;
    target.linked_note_ids.push(noteId);
    if (sourceNodes.get(element.conceptId)?.group_note_ids?.includes(element.noteId)) {
      (target.group_note_ids ??= []).push(noteId);
    }
    target.note_positions[noteId] = offsetPosition(element);
    copiedCards.set(mapElementKey(element), { conceptId: target.id, noteId });
    pasted.push(mapElementKey({ ...element, conceptId: target.id, noteId }));
  }
  for (const [sourceId, copyId] of conceptIds) {
    const source = sourceNodes.get(sourceId);
    const copy = targets.get(copyId);
    if (!source?.parent_id || !source.parent_note_id || !copy) continue;
    const originalOwner = targets.get(source.parent_id);
    const copiedParent = copiedCards.get(source.parent_id + "::" + source.parent_note_id);
    if (copiedParent) {
      copy.parent_id = copiedParent.conceptId;
      copy.parent_note_id = copiedParent.noteId;
    } else if (originalOwner?.linked_note_ids.includes(source.parent_note_id)) {
      copy.parent_id = originalOwner.id;
    } else {
      delete copy.parent_note_id;
    }
  }
  return pasted;
}

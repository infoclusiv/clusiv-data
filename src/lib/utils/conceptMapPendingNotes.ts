import type { ConceptNode, Item, NoteTask } from "$lib/store/types";

export interface PendingMapNote {
  note: Item;
  conceptId: string;
  context: string;
  groupNote: boolean;
  pending: NoteTask[];
  completed: NoteTask[];
}

export function getPendingMapNotes(
  records: readonly ConceptNode[],
  notes: ReadonlyMap<string, Item>,
  categoryName: string,
): PendingMapNote[] {
  return getMapTaskNotes(records, notes, categoryName).filter(entry => entry.pending.length > 0);
}

export function getMapTaskNotes(
  records: readonly ConceptNode[],
  notes: ReadonlyMap<string, Item>,
  categoryName: string,
): PendingMapNote[] {
  const byId = new Map(records.map(record => [record.id, record]));
  const result = new Map<string, PendingMapNote>();

  function add(noteId: string, conceptId: string, context: string, groupNote = false): void {
    if (result.has(noteId)) return;
    const note = notes.get(noteId);
    const pending = note?.note_tasks?.filter(task => !task.done);
    const completed = note?.note_tasks?.filter(task => task.done);
    if (note && pending && completed && (pending.length || completed.length)) {
      result.set(noteId, { note, conceptId, context, groupNote, pending, completed });
    }
  }

  for (const record of records) {
    if (record.is_group || !record.primary_note_id) continue;
    const parent = record.parent_id ? byId.get(record.parent_id) : undefined;
    const parentNote = record.parent_note_id ? notes.get(record.parent_note_id) : undefined;
    add(record.primary_note_id, record.id, parentNote?.title || parent?.group_title || parent?.title || categoryName);
  }
  for (const record of records) {
    for (const noteId of record.linked_note_ids) {
      const groupNote = record.group_note_ids?.includes(noteId) ?? false;
      add(noteId, record.id, (groupNote ? record.group_title : undefined) || record.title || categoryName, groupNote);
    }
  }
  return [...result.values()];
}

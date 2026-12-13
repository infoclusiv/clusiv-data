import type { ConceptNode, Item } from "$lib/store/types";

/** Trim, limit and de-duplicate tag names case-insensitively. */
export function normalizeNoteTags(value: unknown, limit = 30): string[] {
  if (!Array.isArray(value)) return [];
  const result: string[] = [];
  const seen = new Set<string>();
  for (const candidate of value) {
    if (typeof candidate !== "string") continue;
    const tag = candidate.trim().replace(/\s+/g, " ").slice(0, 48);
    const key = tag.toLocaleLowerCase();
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    result.push(tag);
    if (result.length >= limit) break;
  }
  return result;
}

export function getAvailableNoteTags(items: Item[], catalog: string[] = []): string[] {
  return normalizeNoteTags([...catalog, ...items
    .filter((item) => item.type === "note")
    .flatMap((item) => item.tags ?? [])], Infinity)
    .sort((a, b) => a.localeCompare(b, "es", { sensitivity: "base" }));
}

/** A linked note is counted once, even when it appears in several branches. */
export function getMapNotes(records: ConceptNode[], notes: Item[]): Item[] {
  const ids = new Set(records.flatMap(node => [node.primary_note_id, ...node.linked_note_ids]));
  return notes.filter(note => note.type === "note" && ids.has(note.id));
}

/** Resolve selected cards to their notes, excluding the category root and duplicates. */
export function getSelectedMapNotes(records: ConceptNode[], notes: Item[], keys: ReadonlySet<string>): Item[] {
  const ids = new Set<string>();
  for (const record of records) {
    if (!record.is_group && record.primary_note_id && keys.has(record.id)) ids.add(record.primary_note_id);
    for (const noteId of record.linked_note_ids) {
      if (keys.has(record.id + "::" + noteId)) ids.add(noteId);
    }
  }
  return notes.filter(note => note.type === "note" && ids.has(note.id));
}

export interface NoteTagChanges {
  add: string[];
  remove: string[];
}

/** Prepare the entire batch before saving; never truncate existing labels. */
export function updateNotesTags(items: Item[], noteIds: readonly string[], changes: NoteTagChanges): Item[] {
  const ids = new Set(noteIds);
  if (!ids.size) throw new Error("Selecciona al menos una nota en el mapa.");
  const available = new Set(items.filter(item => item.type === "note").map(item => item.id));
  if ([...ids].some(id => !available.has(id))) throw new Error("Una de las notas seleccionadas ya no existe.");
  const add = normalizeNoteTags(changes.add, Infinity);
  const remove = new Set(normalizeNoteTags(changes.remove, Infinity).map(tag => tag.toLocaleLowerCase()));
  return items.map(note => {
    if (note.type !== "note" || !ids.has(note.id)) return note;
    const tags = normalizeNoteTags([
      ...normalizeNoteTags(note.tags).filter(tag => !remove.has(tag.toLocaleLowerCase())), ...add,
    ], Infinity);
    if (tags.length > 30) throw new Error(`La nota «${note.title || "Sin título"}» superaría el máximo de 30 etiquetas. Quita alguna antes de añadir más.`);
    return { ...note, tags };
  });
}

export function noteMatchesTags(note: Item | undefined, selected: string[]): boolean {
  if (!selected.length) return true;
  const keys = new Set(selected.map(tag => tag.toLocaleLowerCase()));
  return normalizeNoteTags(note?.tags).some(tag => keys.has(tag.toLocaleLowerCase()));
}

/** Multiple selected tags use OR: show notes matching any selected tag. */
export function filterNotesByTags(notes: Item[], selected: string[], search = ""): Item[] {
  const keys = normalizeNoteTags(selected, Infinity);
  const term = search.trim().toLocaleLowerCase();
  return notes.filter((note) => {
    const tags = normalizeNoteTags(note.tags);
    const tagMatch = noteMatchesTags(note, keys);
    const queryMatch = !term || [note.title, note.comment, ...tags]
      .some((value) => value.toLocaleLowerCase().includes(term));
    return tagMatch && queryMatch;
  });
}

const TAG_COLORS = [
  "bg-emerald-100 text-emerald-800",
  "bg-violet-100 text-violet-800",
  "bg-sky-100 text-sky-800",
  "bg-orange-100 text-orange-800",
  "bg-slate-200 text-slate-700",
  "bg-rose-100 text-rose-800",
  "bg-teal-100 text-teal-800",
] as const;

export function getNoteTagColor(tag: string): string {
  let hash = 0;
  for (const char of tag.toLocaleLowerCase()) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return TAG_COLORS[hash % TAG_COLORS.length];
}

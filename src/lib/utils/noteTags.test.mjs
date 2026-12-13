import assert from "node:assert/strict";
import { normalizeNoteTags, getAvailableNoteTags, filterNotesByTags, getMapNotes, getSelectedMapNotes, noteMatchesTags, updateNotesTags } from "./noteTags.ts";
const make = (id, tags, title = "", comment = "") =>
  ({ id, title, comment, tags, type: "note", images: [], done: false, category_id: "general" });
assert.deepEqual(normalizeNoteTags(undefined), []);
assert.deepEqual(normalizeNoteTags(["  Trading ", "trading", "IA", " IA ", "", 42]), ["Trading", "IA"]);
const notes = [make("1", ["Trading", "Backtesting"], "Estrategia"),
  make("2", ["IA"], "Machine learning"), make("3", [], "Otra nota")];
assert.deepEqual(getAvailableNoteTags(notes), ["Backtesting", "IA", "Trading"]);
assert.deepEqual(filterNotesByTags(notes, ["trading", "IA"]).map((n) => n.id), ["1", "2"]);
assert.deepEqual(filterNotesByTags(notes, ["trading", "IA"], "machine").map((n) => n.id), ["2"]);
assert.deepEqual(filterNotesByTags(notes, []).map((n) => n.id), ["1", "2", "3"]);
assert.deepEqual(filterNotesByTags(notes, ["Desconocida"]), []);
assert.equal(noteMatchesTags(undefined, []), true);
assert.equal(noteMatchesTags(undefined, ["IA"]), false);
assert.equal(noteMatchesTags(notes[0], ["trading"]), true);
assert.deepEqual(getAvailableNoteTags(notes, [" Nueva ", "TRADING"]), ["Backtesting", "IA", "Nueva", "TRADING"]);
// The 30-tag limit applies to one note, never to the shared catalog or filters.
const manyNotes = Array.from({ length: 45 }, (_, i) => make(String(i), [`Etiqueta ${i}`]));
assert.equal(getAvailableNoteTags(manyNotes).length, 45);
assert.equal(normalizeNoteTags(manyNotes.map(note => note.tags[0])).length, 30);
assert.equal(filterNotesByTags(manyNotes, manyNotes.map(note => note.tags[0])).length, 45);
const records = [
  { primary_note_id: "1", linked_note_ids: ["2"] },
  { primary_note_id: "1", linked_note_ids: ["2", "missing"] },
];
assert.deepEqual(getMapNotes(records, notes).map(note => note.id), ["1", "2"]);
assert.deepEqual(filterNotesByTags(getMapNotes(records, notes), ["IA"]).map(note => note.id), ["2"]);

// Primary, linked and group notes all resolve from map selection to stable note IDs.
const mapRecords = [
  { id: "primary", primary_note_id: "1", linked_note_ids: ["2", "missing"] },
  { id: "other", primary_note_id: "3", linked_note_ids: ["2"] },
  { id: "group", is_group: true, primary_note_id: null, linked_note_ids: ["3"] },
];
assert.deepEqual(getSelectedMapNotes(mapRecords, notes, new Set(["primary"])).map(note => note.id), ["1"]);
assert.deepEqual(getSelectedMapNotes(mapRecords, notes, new Set(["primary", "primary::2", "other::2", "group::3", "__category_root__"])).map(note => note.id), ["1", "2", "3"]);
assert.deepEqual(getSelectedMapNotes(mapRecords, notes, new Set(["__category_root__", "primary::3", "missing", "primary::missing", "group"])), []);

// Bulk edits preserve per-note labels, attachments and all unselected records.
const original = structuredClone(notes);
const batch = updateNotesTags(notes, ["1", "2", "2"], { add: ["Revisar", "trading"], remove: ["BACKTESTING"] });
assert.deepEqual(batch[0].tags, ["Trading", "Revisar"]);
assert.deepEqual(batch[1].tags, ["IA", "Revisar", "trading"]);
assert.strictEqual(batch[2], notes[2]);
assert.strictEqual(batch[0].images, notes[0].images);
assert.equal(batch[0].title, notes[0].title);
assert.deepEqual(notes, original);
assert.deepEqual(updateNotesTags(batch, ["1", "2"], { add: [], remove: ["REVISAR"] }).map(note => note.tags), [["Trading"], ["IA", "trading"], []]);

// A full note or stale selection rejects the whole operation without partial edits.
const full = make("full", Array.from({ length: 30 }, (_, i) => `Tag ${i}`));
const limited = [notes[0], full];
assert.throws(() => updateNotesTags(limited, ["1", "full"], { add: ["Extra"], remove: [] }), /30 etiquetas/);
assert.deepEqual(limited[0].tags, original[0].tags);
assert.equal(full.tags.length, 30);
assert.equal(updateNotesTags(limited, ["full"], { add: ["Extra"], remove: ["Tag 0"] })[1].tags.length, 30);
assert.throws(() => updateNotesTags(notes, ["1", "missing"], { add: ["Extra"], remove: [] }), /ya no existe/);
assert.throws(() => updateNotesTags(notes, [], { add: ["Extra"], remove: [] }), /Selecciona/);
assert.throws(() => updateNotesTags([...notes, { ...make("task", []), type: "task" }], ["task"], { add: ["Extra"], remove: [] }), /ya no existe/);
console.log("Tests de etiquetas de notas: OK");

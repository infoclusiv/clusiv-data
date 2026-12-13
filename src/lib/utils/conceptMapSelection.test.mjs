import assert from "node:assert/strict";
import { pasteMapSelection } from "./conceptMapSelection.ts";

const category = "category";
const concept = (id, parent_id = null) => ({
  id, parent_id, category_id: category, title: id, color: "emerald", icon: "FileText",
  primary_note_id: "note-" + id, position: null, width: 300, linked_note_ids: [], note_positions: {},
});
const note = (id) => ({
  id, title: id, category_id: category, type: "note", done: false,
  comment: "Contenido", tags: ["tag"], images: [], documents: [],
  links: [{ id: "link", title: "Fuente", url: "https://example.com" }],
});
const parent = concept("parent", "outside");
const child = concept("child", "parent");
child.parent_note_id = "linked";
parent.linked_note_ids.push("linked", "unselected");
parent.group_note_ids = ["linked"];
const nodes = [concept("outside"), parent, child];
const notes = [note("note-parent"), note("note-child"), note("linked"), note("unselected")];
const clipboard = structuredClone({
  elements: [
    { conceptId: "child", x: 100, y: 150 },
    { conceptId: "parent", x: 15, y: 25 },
    { conceptId: "parent", noteId: "linked", x: -400, y: 30 },
  ],
  nodes: [parent, child],
  notes,
});
let next = 0;
const nextNote = () => "new-note-" + ++next;
const nextConcept = () => "new-node-" + ++next;
const keys = pasteMapSelection(clipboard, category, nodes, notes, { x: 30, y: 40 }, nextNote, nextConcept);
const [childCopy, parentCopy] = nodes.slice(-2);
assert.equal(childCopy.parent_id, parentCopy.id);
assert.equal(parentCopy.parent_id, "outside");
assert.equal(parentCopy.width, parent.width);
assert.deepEqual(parentCopy.position, { x: 45, y: 65 });
assert.deepEqual(childCopy.position, { x: 130, y: 190 });
const [linkedCopy] = parentCopy.linked_note_ids;
assert.equal(childCopy.parent_note_id, linkedCopy);
assert.notEqual(linkedCopy, "linked");
assert.deepEqual(parentCopy.linked_note_ids, [linkedCopy]);
assert.deepEqual(parentCopy.group_note_ids, [linkedCopy]);
assert.deepEqual(parentCopy.note_positions[linkedCopy], { x: -370, y: 70 });
assert.deepEqual(parent.linked_note_ids, ["linked", "unselected"]);
assert.deepEqual(keys, [childCopy.id, parentCopy.id, parentCopy.id + "::" + linkedCopy]);
const primaryCopy = notes.find(item => item.id === parentCopy.primary_note_id);
assert.deepEqual(primaryCopy, { ...note("note-parent"), id: primaryCopy.id });
assert.notEqual(primaryCopy.id, parent.primary_note_id);

const linkedOnly = { ...clipboard, elements: [clipboard.elements[2]], nodes: [clipboard.nodes[0]] };
const noteKeys = pasteMapSelection(linkedOnly, category, nodes, notes, { x: 10, y: 10 }, nextNote, nextConcept);
const newLink = parent.linked_note_ids.at(-1);
assert.deepEqual(noteKeys, ["parent::" + newLink]);
assert.deepEqual(parent.note_positions[newLink], { x: -390, y: 40 });
assert.deepEqual(parent.group_note_ids, ["linked", newLink]);
assert.equal(nodes.length, 5);
console.log("PASS mixed map selection copies notes, preserves geometry and remaps relationships");

import assert from "node:assert/strict";
import { createDefaultAppData, normalizeAppData, normalizeConceptNodes } from "./categoryUtils.ts";
import { getMapTaskNotes, getPendingMapNotes } from "./conceptMapPendingNotes.ts";

function test(name, check) {
  check();
  console.log(`PASS ${name}`);
}

function fixture() {
  const data = createDefaultAppData();
  data.__SYSTEM_CATEGORIES__.research = {
    id: "research", name: "Investigacion", parent_id: "general",
    icon: "Ideas", links: [], notes: "",
  };
  data.__SYSTEM_TASKS__.push(
    { id: "note_1", title: "Apunte", comment: "Texto", type: "note", done: false, category_id: "general", tags: [], images: [] },
    { id: "task_1", title: "Tarea", comment: "", type: "task", done: false, category_id: "general", tags: [], images: [] },
  );
  return data;
}

test("older datasets acquire an empty concept map without losing notes", () => {
  const legacy = fixture();
  delete legacy.__SYSTEM_CONCEPT_NODES__;
  const normalized = normalizeAppData(legacy);
  assert.deepEqual(normalized.__SYSTEM_CONCEPT_NODES__, []);
  assert.equal(normalized.__SYSTEM_TASKS__.length, 2);
});

test("tag catalog preserves unused labels and migrates note labels without a global limit", () => {
  const legacy = fixture();
  delete legacy.__SYSTEM_NOTE_TAGS__;
  legacy.__SYSTEM_TASKS__[0].tags = ["Trading", "IA"];
  assert.deepEqual(normalizeAppData(legacy).__SYSTEM_NOTE_TAGS__, ["IA", "Trading"]);
  const data = normalizeAppData(legacy);
  data.__SYSTEM_NOTE_TAGS__ = Array.from({ length: 45 }, (_, i) => `Etiqueta ${i}`);
  const restored = normalizeAppData(JSON.parse(JSON.stringify(data)));
  assert.equal(restored.__SYSTEM_NOTE_TAGS__.length, 47);
  assert.deepEqual(restored.__SYSTEM_TASKS__[0].tags, ["Trading", "IA"]);
});

test("normalization deduplicates concept identifiers and linked note IDs", () => {
  const nodes = normalizeConceptNodes([
    { id: "a", category_id: "general", title: " A ", color: "not-a-color", linked_note_ids: ["note_1", "note_1", "", null] },
    { id: "a", category_id: "general", title: "Duplicate" },
    { id: "b", category_id: "general", title: "" },
    null,
  ]);
  assert.equal(nodes.length, 1);
  assert.equal(nodes[0].title, "A");
  assert.equal(nodes[0].color, "emerald");
  assert.deepEqual(nodes[0].linked_note_ids, ["note_1"]);
});

test("multiple concepts can link the same existing note without moving or duplicating it", () => {
  const data = fixture();
  data.__SYSTEM_CONCEPT_NODES__ = [
    { id: "root", category_id: "research", parent_id: null, title: "Mercados", color: "teal", icon: "Layers", linked_note_ids: ["note_1", "task_1", "missing"] },
    { id: "child", category_id: "research", parent_id: "root", title: "Opciones", color: "amber", icon: "Layers", linked_note_ids: ["note_1"] },
  ];
  const normalized = normalizeAppData(data);
  assert.deepEqual(normalized.__SYSTEM_CONCEPT_NODES__[0].linked_note_ids, ["note_1"]);
  assert.deepEqual(normalized.__SYSTEM_CONCEPT_NODES__[1].linked_note_ids, ["note_1"]);
  assert.equal(normalized.__SYSTEM_CONCEPT_NODES__[1].parent_id, "root");
  // The two old concepts now each own one new note. The original shared
  // note remains exactly one record and keeps all its existing references.
  assert.equal(normalized.__SYSTEM_TASKS__.length, 4);
  assert.equal(normalized.__SYSTEM_TASKS__.filter((item) => item.id === "note_1").length, 1);
  assert.equal(normalized.__SYSTEM_TASKS__[0].category_id, "general");
  assert.equal(normalized.__SYSTEM_CONCEPT_NODES__[0].primary_note_id, "map-note-root");
  assert.equal(normalized.__SYSTEM_CONCEPT_NODES__[1].primary_note_id, "map-note-child");
});

test("manually dragged positions survive normalization and old nodes remain automatic", () => {
  const data = fixture();
  data.__SYSTEM_CONCEPT_NODES__ = [
    { id: "manual", category_id: "general", parent_id: null, title: "Moved", color: "teal", icon: "Layers", linked_note_ids: [], position: { x: -824.6, y: 1360.4 } },
    { id: "automatic", category_id: "general", parent_id: "manual", title: "Fresh", color: "teal", icon: "Layers", linked_note_ids: [] },
  ];
  const normalized = normalizeAppData(data);
  assert.deepEqual(normalized.__SYSTEM_CONCEPT_NODES__[0].position, { x: -825, y: 1360 });
  assert.equal(normalized.__SYSTEM_CONCEPT_NODES__[1].position, null);
});

test("resized node widths survive serialization and clamp invalid values", () => {
  const data = fixture();
  data.__SYSTEM_CONCEPT_NODES__ = [
    { id: "wide", category_id: "general", parent_id: null, title: "Concepto", color: "sky", icon: "Layers", linked_note_ids: [], position: { x: 225, y: 190 }, width: 405 },
    { id: "old", category_id: "general", parent_id: "wide", title: "Viejo", color: "amber", icon: "Layers", linked_note_ids: [] },
    { id: "too-wide", category_id: "general", parent_id: null, title: "Grande", color: "teal", icon: "Layers", linked_note_ids: [], width: 900 },
    { id: "invalid-width", category_id: "general", parent_id: null, title: "Invalido", color: "lime", icon: "Layers", linked_note_ids: [], width: "auto" },
  ];
  const restored = normalizeAppData(JSON.parse(JSON.stringify(data)));
  assert.equal(restored.__SYSTEM_CONCEPT_NODES__[0].width, 405);
  assert.deepEqual(restored.__SYSTEM_CONCEPT_NODES__[0].position, { x: 225, y: 190 });
  assert.equal(restored.__SYSTEM_CONCEPT_NODES__[1].width, null);
  assert.equal(restored.__SYSTEM_CONCEPT_NODES__[2].width, 520);
  assert.equal(restored.__SYSTEM_CONCEPT_NODES__[3].width, null);
});

test("invalid parents and cyclic concept links cannot break the tree", () => {
  const data = fixture();
  data.__SYSTEM_CONCEPT_NODES__ = [
    { id: "one", category_id: "research", parent_id: "two", title: "One", color: "teal", icon: "Layers", linked_note_ids: [] },
    { id: "two", category_id: "research", parent_id: "one", title: "Two", color: "teal", icon: "Layers", linked_note_ids: [] },
    { id: "three", category_id: "general", parent_id: "one", title: "Other", color: "teal", icon: "Layers", linked_note_ids: [] },
    { id: "orphan", category_id: "missing", parent_id: null, title: "Lost", color: "teal", icon: "Layers", linked_note_ids: [] },
  ];
  const normalized = normalizeAppData(data);
  assert.equal(normalized.__SYSTEM_CONCEPT_NODES__.length, 3);
  assert.equal(normalized.__SYSTEM_CONCEPT_NODES__.find((item) => item.id === "three").parent_id, null);
  const parents = new Map(normalized.__SYSTEM_CONCEPT_NODES__.map((item) => [item.id, item.parent_id]));
  for (const node of normalized.__SYSTEM_CONCEPT_NODES__) {
    const seen = new Set([node.id]);
    let cursor = node.parent_id;
    while (cursor) {
      assert.equal(seen.has(cursor), false, `cycle found at ${cursor}`);
      seen.add(cursor);
      cursor = parents.get(cursor) ?? null;
    }
  }
});

test("existing map notes remain visible with saved positions and new attachments after migration", () => {
  const data = fixture();
  data.__SYSTEM_TASKS__[0].links = [{id:"l1",title:"Fuente",url:"https://example.com/"}];
  data.__SYSTEM_TASKS__[0].documents = [{
    id:"d1",name:"fuente.pdf",mime_type:"application/pdf",data_url:"data:application/pdf;base64,SGVsbG8="
  }];
  data.__SYSTEM_CONCEPT_NODES__ = [{
    id:"fuentes",category_id:"research",parent_id:null,title:"Fuentes de datos",
    icon:"Layers",color:"teal",linked_note_ids:["note_1"],
    note_positions:{note_1:{x:-1500,y:2200},missing:{x:400,y:900}},
  }];
  const migrated = normalizeAppData(JSON.parse(JSON.stringify(data)));
  assert.deepEqual(migrated.__SYSTEM_CONCEPT_NODES__[0].linked_note_ids,["note_1"]);
  assert.deepEqual(migrated.__SYSTEM_CONCEPT_NODES__[0].note_positions,{note_1:{x:-1500,y:2200}});
  assert.equal(migrated.__SYSTEM_TASKS__[0].links.length,1);
  assert.equal(migrated.__SYSTEM_TASKS__[0].documents.length,1);
  assert.equal(migrated.__SYSTEM_TASKS__[0].images.length,0);
  assert.equal(migrated.__SYSTEM_TASKS__[0].comment,"Texto");
  assert.deepEqual(normalizeAppData(migrated).__SYSTEM_TASKS__[0],migrated.__SYSTEM_TASKS__[0]);
});

test("old notes and maps without attachment or placement fields receive safe defaults", () => {
  const data=fixture();
  data.__SYSTEM_CONCEPT_NODES__=[{
    id:"old",category_id:"research",parent_id:null,title:"Old",color:"emerald",
    icon:"Layers",linked_note_ids:["note_1"],
  }];
  const migrated=normalizeAppData(data);
  assert.deepEqual(migrated.__SYSTEM_TASKS__[0].links,[]);
  assert.deepEqual(migrated.__SYSTEM_TASKS__[0].documents,[]);
  assert.deepEqual(migrated.__SYSTEM_TASKS__[0].note_tasks, []);
  assert.deepEqual(migrated.__SYSTEM_CONCEPT_NODES__[0].note_positions,{});
});

test("pending tasks stay with notes, and shared notes only appear once in the map panel", () => {
  const data = fixture();
  const shared = data.__SYSTEM_TASKS__[0];
  shared.note_tasks = [
    { id: "todo", title: " Consultar fuente ", done: false },
    { id: "done", title: "Planificar", done: true },
    { id: "empty", title: " " },
  ];
  data.__SYSTEM_TASKS__.push({ ...shared, id: "outside" });
  data.__SYSTEM_CONCEPT_NODES__ = [
    { id: "first", category_id: "research", title: "Primera", linked_note_ids: [shared.id] },
    { id: "second", category_id: "research", title: "Segunda", linked_note_ids: [shared.id] },
  ];
  const restored = normalizeAppData(JSON.parse(JSON.stringify(data)));
  const notes = new Map(restored.__SYSTEM_TASKS__.map(note => [note.id, note]));
  const records = restored.__SYSTEM_CONCEPT_NODES__;
  const pending = getPendingMapNotes(records, notes, "Investigación");
  assert.deepEqual(pending.map(entry => [entry.note.id, entry.context, entry.pending]), [
    [shared.id, "Primera", [{ id: "todo", title: "Consultar fuente", done: false }]],
  ]);
  notes.get(shared.id).note_tasks[0].done = true;
  assert.deepEqual(getPendingMapNotes(records, notes, "Investigación"), []);
  const completed = getMapTaskNotes(records, notes, "Investigación");
  assert.equal(completed.length, 1, "fully completed shared notes remain accessible exactly once");
  assert.equal(completed[0].conceptId, "first", "completed tasks retain the concept used to open their note");
  assert.deepEqual(completed[0].completed.map(task => task.id), ["todo", "done"]);
  assert.deepEqual(completed[0].pending, []);
  notes.get(shared.id).note_tasks[0].done = false;
  assert.deepEqual(getMapTaskNotes(records, notes, "Investigación")[0].completed.map(task => task.id), ["done"]);
  assert.equal(getPendingMapNotes(records, notes, "Investigación").length, 1);
});

test("completed tasks include primary and group notes with the right opening context", () => {
  const doneTask = { id: "finished", title: "Revisar", done: true };
  const notes = new Map([
    ["parent-note", { id: "parent-note", title: "Contexto", note_tasks: [] }],
    ["primary", { id: "primary", note_tasks: [doneTask] }],
    ["group-note", { id: "group-note", note_tasks: [doneTask] }],
    ["empty", { id: "empty", note_tasks: [] }],
    ["outside", { id: "outside", note_tasks: [doneTask] }],
  ]);
  const records = [
    { id: "parent", title: "Padre", linked_note_ids: ["empty", "missing"] },
    { id: "child", parent_id: "parent", parent_note_id: "parent-note", primary_note_id: "primary", linked_note_ids: ["primary"] },
    { id: "group", is_group: true, group_title: "Grupo", linked_note_ids: ["group-note"], group_note_ids: ["group-note"] },
  ];
  const entries = getMapTaskNotes(records, notes, "Investigación");
  assert.deepEqual(entries.map(entry => [entry.note.id, entry.conceptId, entry.context, entry.groupNote]), [
    ["primary", "child", "Contexto", false],
    ["group-note", "group", "Grupo", true],
  ]);
  assert.ok(entries.every(entry => entry.completed.length === 1 && entry.pending.length === 0));
  assert.deepEqual(getPendingMapNotes(records, notes, "Investigación"), []);
});

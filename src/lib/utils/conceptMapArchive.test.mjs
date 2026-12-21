import assert from "node:assert/strict";
import { archiveBadgeConnector, getMapArchive, normalizeMapArchiveOffsets, setMapArchiveOffset, setMapNotesArchived } from "./conceptMapArchive.ts";
import { CATEGORY_ROOT_TARGET, pasteMapSelection } from "./conceptMapSelection.ts";
import { createDefaultAppData, normalizeAppData } from "./categoryUtils.ts";
import { moveNoteLink } from "./conceptNoteRelations.ts";
import { dissolveConceptGroup } from "./conceptGroupDissolution.ts";

const node = (id, parent_id = null, extra = {}) => ({
  id, category_id: "general", parent_id, title: id, primary_note_id: "note-" + id,
  color: "lime", icon: "FileText", linked_note_ids: [], note_positions: {}, position: null, width: 300, ...extra,
});
const note = id => ({ id, title: id, type: "note", category_id: "general", comment: "Texto conservado",
  tags: ["Trading"], images: [], links: [], documents: [], note_tasks: [], done: false });
function test(name, run) { run(); console.log("PASS " + name); }

test("archive badge positions survive save/reload for root, primary and linked note owners", () => {
  const data = createDefaultAppData();
  data.__SYSTEM_CONCEPT_NODES__ = [node("a", null, { linked_note_ids: ["linked"] })];
  data.__SYSTEM_TASKS__ = [note("note-a"), note("linked")];
  const keys = [CATEGORY_ROOT_TARGET, "a", "a::linked"];
  for (const key of keys) setMapArchiveOffset(data, "general", key, { x: -275.4, y: 380.8 });
  const restored = normalizeAppData(JSON.parse(JSON.stringify(normalizeAppData(data))));
  for (const key of keys) assert.deepEqual(restored.__SYSTEM_CATEGORIES__.general.map_archive_offsets[key], { x: -275, y: 381 });
  setMapNotesArchived(restored.__SYSTEM_CONCEPT_NODES__, "general", ["a"], true);
  setMapNotesArchived(restored.__SYSTEM_CONCEPT_NODES__, "general", ["a"], false);
  assert.deepEqual(restored.__SYSTEM_CATEGORIES__.general.map_archive_offsets["a"], { x: -275, y: 381 });
  assert.throws(() => setMapArchiveOffset(restored, "general", "missing", { x: 10, y: 20 }));
  assert.throws(() => setMapArchiveOffset(restored, "missing", "a", { x: 10, y: 20 }));
  assert.throws(() => setMapArchiveOffset(restored, "general", "a", { x: Infinity, y: 20 }));
  assert.throws(() => setMapArchiveOffset(restored, "general", "a", { x: NaN, y: 20 }));
  assert.deepEqual(normalizeMapArchiveOffsets({ ok: { x: -20.2, y: 50.9 }, string: { x: "10", y: 2 },
    invalid: { x: NaN, y: 3 }, missing: {}, null: null }), { ok: { x: -20, y: 51 } });
  assert.deepEqual(normalizeMapArchiveOffsets([]), {});
  assert.deepEqual(normalizeMapArchiveOffsets(null), {});
});

test("archive connectors follow the badge freely on every side of its parent", () => {
  assert.equal(archiveBadgeConnector(300, 100, { x: 220, y: 0 }), "M 150 0 L 202 0");
  assert.equal(archiveBadgeConnector(300, 100, { x: -220, y: 0 }), "M -150 0 L -202 0");
  assert.equal(archiveBadgeConnector(300, 100, { x: 0, y: -150 }), "M 0 -50 L 0 -132");
  assert.equal(archiveBadgeConnector(300, 100, { x: 0, y: 150 }), "M 0 50 L 0 132");
  assert.equal(archiveBadgeConnector(300, 100, { x: 20, y: 20 }), "");
  assert.equal(archiveBadgeConnector(300, 100, { x: 0, y: 0 }), "");
  assert.equal(archiveBadgeConnector(300, 100, { x: 155, y: 0 }), "");
});

test("archiving a branch hides descendants and keeps independent shared-note occurrences", () => {
  const nodes = [node("a", null, { linked_note_ids: ["shared"] }), node("b", "a"),
    node("c", "a", { parent_note_id: "shared" }), node("d", null, { linked_note_ids: ["shared"] })];
  setMapNotesArchived(nodes, "general", ["a::shared"], true,
    [{ conceptId: "a", noteId: "shared", x: 450, y: -200 }, { conceptId: "c", x: 510, y: 100 }]);
  let state = getMapArchive(nodes);
  assert.deepEqual([...state.hidden].sort(), ["a::shared", "c"]);
  assert.deepEqual(state.branches.map(entry => [entry.key, entry.ownerKey, entry.descendantCount]), [["a::shared", "a", 1]]);
  assert.deepEqual(nodes[0].note_positions.shared, { x: 450, y: -200 });
  assert.deepEqual(nodes[2].position, { x: 510, y: 100 });
  setMapNotesArchived(nodes, "general", ["a::shared"], false);
  assert.equal(getMapArchive(nodes).hidden.size, 0);
  assert.equal(nodes[2].parent_note_id, "shared");
  assert.deepEqual(nodes[0].linked_note_ids, ["shared"]);
});

test("a mixed selection archives only its outermost branches in each original parent", () => {
  const nodes = [node("a"), node("b", "a", { linked_note_ids: ["x"] }), node("c", "b"), node("d")];
  setMapNotesArchived(nodes, "general", ["b", "c", "b::x", "d", CATEGORY_ROOT_TARGET, "missing"], true);
  assert.equal(nodes[1].archived, true);
  assert.equal(nodes[2].archived, undefined);
  assert.equal(nodes[1].archived_note_ids, undefined);
  assert.deepEqual(getMapArchive(nodes).branches.map(entry => [entry.key, entry.ownerKey]), [["b", "a"], ["d", CATEGORY_ROOT_TARGET]]);
  setMapNotesArchived(nodes, "general", ["b", "d"], false);
  assert.equal(getMapArchive(nodes).hidden.size, 0);
});

test("restoring a parent preserves an earlier archive inside its branch", () => {
  const nodes = [node("a"), node("b", "a"), node("c", "b")];
  setMapNotesArchived(nodes, "general", ["c"], true);
  setMapNotesArchived(nodes, "general", ["b"], true);
  assert.deepEqual(getMapArchive(nodes).branches.map(entry => entry.key), ["b"]);
  setMapNotesArchived(nodes, "general", ["b"], false);
  assert.deepEqual([...getMapArchive(nodes).hidden], ["c"]);
  assert.equal(getMapArchive(nodes).branches[0].ownerKey, "b");
});

test("archive flags survive normalization, JSON save/reload and older datasets", () => {
  const data = createDefaultAppData();
  data.__SYSTEM_CONCEPT_NODES__ = [node("a", null, {
    archived: true, linked_note_ids: ["linked"], archived_note_ids: ["linked", "linked", "missing"],
    note_positions: { linked: { x: -550, y: 620 } },
  })];
  data.__SYSTEM_TASKS__ = [note("note-a"), note("linked")];
  const normalized = normalizeAppData(data);
  const restored = normalizeAppData(JSON.parse(JSON.stringify(normalized)));
  assert.deepEqual(restored.__SYSTEM_CONCEPT_NODES__, normalized.__SYSTEM_CONCEPT_NODES__);
  assert.equal(restored.__SYSTEM_CONCEPT_NODES__[0].archived, true);
  assert.deepEqual(restored.__SYSTEM_CONCEPT_NODES__[0].archived_note_ids, ["linked"]);
  assert.deepEqual(restored.__SYSTEM_TASKS__, normalized.__SYSTEM_TASKS__);
  delete restored.__SYSTEM_CONCEPT_NODES__[0].archived;
  delete restored.__SYSTEM_CONCEPT_NODES__[0].archived_note_ids;
  assert.equal(getMapArchive(normalizeAppData(restored).__SYSTEM_CONCEPT_NODES__).hidden.size, 0);
});

test("archiving stays within the current map and group notes remain recoverable", () => {
  const nodes = [node("a"), node("outside", null, { category_id: "other" }),
    node("group", null, { is_group: true, linked_note_ids: ["linked"], group_note_ids: ["linked"] }),
    node("child", "group", { parent_note_id: "linked" })];
  setMapNotesArchived(nodes, "general", ["outside", "group::linked"], true);
  assert.equal(nodes[1].archived, undefined);
  const state = getMapArchive(nodes.filter(record => record.category_id === "general"));
  assert.deepEqual([...state.hidden], ["group::linked", "child"]);
  assert.equal(state.branches[0].ownerKey, CATEGORY_ROOT_TARGET);
});

test("copying a parent does not copy invisible archive flags onto unrelated new notes", () => {
  const source = node("a", null, { archived_note_ids: ["hidden"], linked_note_ids: ["hidden"] });
  const nodes = [source];
  pasteMapSelection({ elements: [{ conceptId: "a", x: 20, y: 40 }], nodes: [source], notes: [note("note-a")] },
    "general", nodes, [note("note-a")], { x: 30, y: 30 }, () => "copy-note", () => "copy-node");
  assert.equal(nodes[1].archived, false);
  assert.deepEqual(nodes[1].archived_note_ids, []);
  assert.equal(getMapArchive(nodes).hidden.has("copy-node"), false);
});

test("moving and dissolving groups preserve archives and descendant connections", () => {
  const group = node("group", null, { is_group: true, group_member_keys: ["parent"], linked_note_ids: ["linked"],
    archived_note_ids: ["linked"], note_positions: { linked: { x: 150, y: 550 } } });
  const nodes = [node("parent"), group, node("child", "group", { parent_note_id: "linked" })];
  const result = dissolveConceptGroup(nodes, [note("linked")], "general", "group",
    new Map([["linked", { kind: "map" }]]), [], () => "promoted");
  assert.equal(result.find(record => record.id === "promoted").archived, true);
  assert.equal(getMapArchive(result).hidden.has("child"), true);
  const movable = [node("a", null, { linked_note_ids: ["linked"], archived_note_ids: ["linked"] }), node("b")];
  moveNoteLink(movable, [note("linked")], "linked", "a", "b", { x: 20, y: 40 });
  assert.deepEqual(movable[1].archived_note_ids, ["linked"]);
  assert.deepEqual(movable[0].archived_note_ids, []);
});

test("merging an archived occurrence into an existing visible one keeps the existing one visible", () => {
  const nodes = [node("a", null, { linked_note_ids: ["shared"], archived_note_ids: ["shared"] }),
    node("b", null, { linked_note_ids: ["shared"] })];
  moveNoteLink(nodes, [note("shared")], "shared", "a", "b", { x: 10, y: 20 });
  assert.equal(getMapArchive(nodes).hidden.size, 0);
  const group = node("group", null, { is_group: true, group_member_keys: ["b"],
    linked_note_ids: ["shared"], archived_note_ids: ["shared"] });
  const result = dissolveConceptGroup([nodes[1], group], [note("shared")], "general", "group",
    new Map([["shared", { kind: "concept", id: "b" }]]), [], () => "unused");
  assert.equal(getMapArchive(result).hidden.size, 0);
});

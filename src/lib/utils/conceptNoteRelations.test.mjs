import assert from "node:assert/strict";
import { moveNoteLink } from "./conceptNoteRelations.ts";
import { dissolveConceptGroup } from "./conceptGroupDissolution.ts";
const note = { id: "n1", type: "note", title: "Datos de mercado", comment: "Original",
  links: [{id:"l1",url:"https://example.com",title:"Fuente"}],
  documents: [{id:"d1",name:"doc.pdf",mime_type:"application/pdf",data_url:"data:application/pdf;base64,SGVsbG8="}],
  images: [],tags: [],done:false,category_id:"trading"};
const nodes=[
 {id:"fuentes",category_id:"trading",linked_note_ids:["n1"],note_positions:{n1:{x:-900,y:1500}}},
 {id:"analisis",category_id:"trading",linked_note_ids:[],note_positions:{}},
 {id:"compartido",category_id:"trading",linked_note_ids:["n1"],note_positions:{}},
 {id:"otro",category_id:"other",linked_note_ids:[],note_positions:{}},
];
const before=structuredClone(note);
assert.equal(moveNoteLink(nodes,[note],"n1","fuentes","analisis",{x:801.4,y:462.7}),true);
assert.deepEqual(nodes[0].linked_note_ids,[]);
assert.deepEqual(nodes[0].note_positions,{});
assert.deepEqual(nodes[1].linked_note_ids,["n1"]);
assert.deepEqual(nodes[1].note_positions.n1,{x:801,y:463});
assert.deepEqual(nodes[2].linked_note_ids,["n1"],"a separate link to the shared note is preserved");
assert.deepEqual(note,before,"body and attachments must never change");
const previous=structuredClone(nodes);
assert.throws(()=>moveNoteLink(nodes,[note],"n1","analisis","otro",{x:1,y:1}),/mismo mapa/);
assert.throws(()=>moveNoteLink(nodes,[note],"n1","fuentes","analisis",{x:1,y:1}),/no existe/);
assert.throws(()=>moveNoteLink(nodes,[note],"n1","analisis","fuentes",{x:NaN,y:1}),/Coordenadas/);
assert.deepEqual(nodes,previous,"invalid drops never modify relationships");
assert.equal(moveNoteLink(nodes,[note],"n1","analisis","analisis",{x:1,y:1}),false);
console.log("PASS note reattachment preserves other links, note contents, attachments and location");

const groupBranch = [
  { ...nodes[1], group_note_ids: ["n1"] },
  { id: "new-group", category_id: "trading", is_group: true, linked_note_ids: [], note_positions: {} },
  { id: "child", category_id: "trading", parent_id: "analisis", parent_note_id: "n1", linked_note_ids: [], note_positions: {} },
];
assert.throws(() => moveNoteLink(groupBranch, [note], "n1", "analisis", "child", { x: 0, y: 0 }), /propio padre/);
assert.equal(moveNoteLink(groupBranch, [note], "n1", "analisis", "new-group", { x: 480, y: 460 }), true);
assert.equal(groupBranch[2].parent_id, "new-group");
assert.equal(groupBranch[2].parent_note_id, "n1");
console.log("PASS child notes follow the group note when it is reconnected");

const group = {
  id: "group", category_id: "trading", is_group: true,
  group_member_keys: ["markets"], group_note_ids: ["n1", "n2"],
  linked_note_ids: ["n1", "n2"], note_positions: { n1: { x: 450, y: 375 } },
};
const markets = { id: "markets", category_id: "trading", primary_note_id: "markets-note", linked_note_ids: [], note_positions: {} };
const child = { id: "child", category_id: "trading", parent_id: "group", parent_note_id: "n1", linked_note_ids: [], note_positions: {} };
const otherGroup = {
  id: "other-group", category_id: "trading", is_group: true,
  group_member_keys: ["markets", "group::n1"], group_note_ids: [],
  linked_note_ids: [], note_positions: {},
};
const mapNodes = [group, markets, child, otherGroup];
const items = [note, { ...note, id: "n2", title: "Panorama" }];
const snapshot = structuredClone({ mapNodes, items });
const dissolve = destinations => dissolveConceptGroup(
  mapNodes, items, "trading", "group", new Map(destinations), [], () => "new-concept",
);
assert.throws(() => dissolve([["n1", { kind: "concept", id: "markets" }]]), /cada nota/);
assert.throws(() => dissolve([
  ["n1", { kind: "concept", id: "child" }], ["n2", { kind: "map" }],
]), /propio padre/);
assert.deepEqual({ mapNodes, items }, snapshot);

const dissolved = dissolve([
  ["n1", { kind: "concept", id: "markets" }], ["n2", { kind: "map" }],
]);
assert.equal(dissolved.some(node => node.id === "group"), false);
const marketResult = dissolved.find(node => node.id === "markets");
assert.deepEqual(marketResult.linked_note_ids, ["n1"]);
assert.deepEqual(marketResult.note_positions.n1, { x: 450, y: 375 });
assert.equal(marketResult.group_note_ids, undefined);
assert.equal(dissolved.find(node => node.id === "child").parent_id, "markets");
assert.equal(dissolved.find(node => node.id === "child").parent_note_id, "n1");
assert.equal(dissolved.find(node => node.id === "new-concept").primary_note_id, "n2");
assert.deepEqual(dissolved.find(node => node.id === "other-group").group_member_keys, ["markets", "markets::n1"]);
assert.deepEqual(items, snapshot.items, "dissolution preserves the original notes and their attachments");

const reassignedToGroup = dissolve([
  ["n1", { kind: "group", id: "other-group" }], ["n2", { kind: "map" }],
]);
assert.deepEqual(reassignedToGroup.find(node => node.id === "other-group").group_note_ids, ["n1"]);
assert.deepEqual(reassignedToGroup.find(node => node.id === "other-group").group_member_keys, ["markets"]);

const legacy = { ...group, is_group: false, primary_note_id: "original", group_note_ids: ["n1"] };
const legacyResult = dissolveConceptGroup(
  [legacy, child], items, "trading", "group",
  new Map([["n1", { kind: "concept", id: "group" }]]), [], () => "unused",
);
assert.equal(legacyResult[0].primary_note_id, "original");
assert.equal(legacyResult[0].group_member_keys, undefined);
assert.equal(legacyResult[0].group_note_ids, undefined);
assert.deepEqual(legacyResult[0].linked_note_ids, ["n1", "n2"]);
assert.equal(legacyResult[1].parent_note_id, "n1");

const emptyGroup = { ...group, group_note_ids: [], linked_note_ids: [], note_positions: {} };
const ungrouped = dissolveConceptGroup(
  [emptyGroup, markets], items, "trading", "group", new Map(), [], () => "unused",
);
assert.deepEqual(ungrouped, [markets], "an unassigned group can be dissolved directly");
console.log("PASS dissolving a group preserves notes and reassigns cards and descendants atomically");

import assert from "node:assert/strict";
import { NOTE_CARD_WIDTH, NOTE_CARD_HEIGHT, findNearbyNotePosition, groupNoteConnector, groupNotePath, layoutConceptGroups, layoutConceptNoteCards } from "./conceptNoteLayout.ts";
const node=(id,linked_note_ids,position=null,note_positions={})=>({id,title:id,color:"teal",category_id:"trading",parent_id:null,icon:"Layers",width:null,position,linked_note_ids,note_positions});
const anchors=[
 {node:node("fuentes",["n1","n2","n1"]),x:650,y:180,width:260,height:100},
 {node:node("analisis",["n3"]),x:900,y:670,width:200,height:90},
];
const valid = new Set(["n1","n2","n3"]);
const result=layoutConceptNoteCards(anchors,valid);
assert.equal(result.length,3,"existing note relations migrate visually without duplicates");
assert.deepEqual(result.map((p)=>p.noteId),["n1","n2","n3"]);
const coordinates=result.map((p)=>({x:p.x,y:p.y}));
assert.deepEqual(layoutConceptNoteCards(anchors,valid).map((p)=>({x:p.x,y:p.y})),coordinates);
for(const card of result){
 assert.ok(Math.abs(card.x-650)>150 || Math.abs(card.y-440)>110);
 for(const anchor of anchors)assert.ok(
  Math.abs(card.x-anchor.x) >= (NOTE_CARD_WIDTH+anchor.width)/2+15 ||
  Math.abs(card.y-anchor.y) >= (NOTE_CARD_HEIGHT+anchor.height)/2+15);
}
const customized=layoutConceptNoteCards([
 {node:node("fuentes",["n1"],null,{n1:{x:-1400,y:2450}}),x:650,y:180,width:260,height:100},
],valid);
assert.equal(customized[0].x,-1400);
assert.equal(customized[0].y,2450);
assert.deepEqual(layoutConceptNoteCards([{...anchors[0],node:node("fuentes",["gone"])}],valid),[]);
console.log("PASS existing note cards, stable automatic positions, user layouts and missing note cleanup");

const branch = [
  { ...anchors[0], node: { ...anchors[0].node, group_note_ids: ["n1"] } },
  { ...anchors[1], node: { ...anchors[1].node, parent_id: "fuentes" } },
  { node: { ...node("child", []), parent_id: "analisis" }, x: 1100, y: 850, width: 200, height: 90 },
  { node: node("outside", []), x: 2000, y: 1200, width: 200, height: 90 },
];
const group = layoutConceptGroups(branch).get("fuentes");
assert.equal(group.right, 1020);
assert.equal(group.bottom, 735);
const groupNote = layoutConceptNoteCards(branch, valid).find(card => card.noteId === "n1");
assert.ok(groupNote.y - NOTE_CARD_HEIGHT / 2 > group.bottom);
assert.deepEqual(groupNoteConnector(group, groupNote), { x: groupNote.x, y: group.bottom });
console.log("PASS legacy group includes immediate children without unrelated descendant branches");

const explicitGroup = { ...node("group", []), is_group: true, group_member_keys: ["fuentes", "outside"] };
const explicitBounds = layoutConceptGroups(branch, [explicitGroup]).get("group");
assert.equal(explicitBounds.left, 500);
assert.equal(explicitBounds.bottom, 1265);
const selectedOnly = { ...explicitGroup, group_member_keys: ["analisis"] };
const selectedBounds = layoutConceptGroups(branch, [selectedOnly]).get("group");
assert.deepEqual(selectedBounds, { left: 780, right: 1020, top: 605, bottom: 735, width: 240, height: 130 });
const newDescendant = { ...branch[2], x: -5000, y: -5000 };
assert.deepEqual(layoutConceptGroups([...branch, newDescendant], [selectedOnly]).get("group"), selectedBounds);
console.log("PASS explicit groups enclose only selected members and exist without group notes");

const sidePath = groupNotePath({ x: 0, y: 0 }, { x: 250, y: 0 }, 60);
assert.match(sidePath, /^M 0 0 C /);
assert.match(sidePath, /97 0$/);
assert.notEqual(Number(sidePath.split(" ")[5]), 0, "a horizontal connection must still curve");
const bottomPath = groupNotePath({ x: 0, y: 0 }, { x: 0, y: 180 }, 100);
assert.match(bottomPath, /0 130$/);
assert.notEqual(Number(bottomPath.split(" ")[4]), 0, "a vertical connection must still curve");
console.log("PASS group connectors bend and terminate on the card border");

const placedParent = { x: -960, y: -1240, width: 306, height: 130 };
const childSize = { width: 180, height: 90 };
const rootBox = { x: 650, y: 440, width: 390, height: 140 };
const below = findNearbyNotePosition(placedParent, childSize, [placedParent, rootBox]);
assert.deepEqual(below, { x: -960, y: -1098 }, "a parent above the root keeps its child nearby");
const next = findNearbyNotePosition(placedParent, childSize, [placedParent, rootBox, { ...below, ...childSize }]);
assert.deepEqual(next, { x: -685, y: -1240 }, "a sibling below the parent sends the next child to a free side");
console.log("PASS new children stay near moved notes and avoid siblings");

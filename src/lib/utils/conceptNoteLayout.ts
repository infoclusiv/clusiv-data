import type { ConceptNode } from "$lib/store/types";
import type { MapBounds, MapPoint } from "./conceptMapViewport";

export const NOTE_CARD_WIDTH = 306;
export const NOTE_CARD_HEIGHT = 182;

export interface NoteMapPosition {
  conceptId: string;
  noteId: string;
  key: string;
  x: number;
  y: number;
  color: string;
  height?: number;
}

export interface ConceptMapAnchor {
  node: ConceptNode;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Box { x: number; y: number; width: number; height: number; }

export function layoutConceptGroups(
  anchors: readonly ConceptMapAnchor[],
  definitions: readonly ConceptNode[] = anchors.map(anchor => anchor.node),
  cards: readonly NoteMapPosition[] = [],
): Map<string, MapBounds> {
  const boxes = new Map<string, Box>(anchors.map(anchor => [anchor.node.id, anchor]));
  for (const card of cards) boxes.set(card.key, { ...card, width: NOTE_CARD_WIDTH, height: card.height ?? NOTE_CARD_HEIGHT });
  const groups = new Map<string, MapBounds>();
  for (const definition of definitions) {
    if (!definition.is_group && !definition.group_member_keys && !definition.group_note_ids?.length) continue;
    // Legacy groups start with the owning concept and its immediate children.
    const keys = definition.group_member_keys ?? [
      definition.id, ...anchors.filter(anchor => anchor.node.parent_id === definition.id && !anchor.node.parent_note_id)
        .map(anchor => anchor.node.id),
    ];
    const members = keys.map(key => boxes.get(key)).filter((box): box is Box => Boolean(box));
    if (!members.length) continue;
    const left = Math.min(...members.map(member => member.x - member.width / 2)) - 20;
    const right = Math.max(...members.map(member => member.x + member.width / 2)) + 20;
    const top = Math.min(...members.map(member => member.y - member.height / 2)) - 20;
    const bottom = Math.max(...members.map(member => member.y + member.height / 2)) + 20;
    groups.set(definition.id, { left, right, top, bottom, width: right - left, height: bottom - top });
  }
  return groups;
}

export function groupNoteConnector(group: MapBounds, note: MapPoint): MapPoint {
  const x = (group.left + group.right) / 2;
  const y = (group.top + group.bottom) / 2;
  const dx = note.x - x;
  const dy = note.y - y;
  const ratio = Math.max(Math.abs(dx) / (group.width / 2), Math.abs(dy) / (group.height / 2));
  return ratio ? { x: x + dx / ratio, y: y + dy / ratio } : { x, y: group.bottom };
}

/** Attach at the midpoint of a flat side, away from the rounded corners. */
export function noteCardEdge(card: MapPoint, height: number, toward: MapPoint): MapPoint {
  const dx = toward.x - card.x;
  const dy = toward.y - card.y;
  if (Math.abs(dx) * height >= Math.abs(dy) * NOTE_CARD_WIDTH) {
    return { x: card.x + (dx < 0 ? -1 : 1) * NOTE_CARD_WIDTH / 2, y: card.y };
  }
  return { x: card.x, y: card.y + (dy < 0 ? -1 : 1) * height / 2 };
}

export function groupNotePath(origin: MapPoint, card: MapPoint, height: number): string {
  const end = noteCardEdge(card, height, origin);
  const dx = end.x - origin.x;
  const dy = end.y - origin.y;
  // A short bow keeps the connection soft even when both ends are aligned.
  const bend = Math.min(24, Math.hypot(dx, dy) * .16);
  if (end.x !== card.x) {
    return `M ${origin.x} ${origin.y} C ${origin.x + dx * .45} ${origin.y + (Math.abs(dy) < bend ? bend : 0)}, ${end.x - dx * .35} ${end.y}, ${end.x} ${end.y}`;
  }
  return `M ${origin.x} ${origin.y} C ${origin.x + (Math.abs(dx) < bend ? bend : 0)} ${origin.y + dy * .45}, ${end.x} ${end.y - dy * .35}, ${end.x} ${end.y}`;
}

function collides(a: Box, b: Box, gap = 20): boolean {
  return Math.abs(a.x - b.x) < (a.width + b.width) / 2 + gap &&
    Math.abs(a.y - b.y) < (a.height + b.height) / 2 + gap;
}

export function findNearbyNotePosition(
  parent: Box,
  size: Pick<Box, "width" | "height">,
  occupied: readonly Box[],
): MapPoint {
  const gap = 32;
  const directions = [
    [0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1],
  ];
  for (let padding = gap; ; padding += 48) {
    const dx = (parent.width + size.width) / 2 + padding;
    const dy = (parent.height + size.height) / 2 + padding;
    for (const [horizontal, vertical] of directions) {
      const x = parent.x + horizontal * dx;
      const y = parent.y + vertical * dy;
      if (!occupied.some(box => collides(box, { x, y, ...size }, gap))) return { x, y };
    }
  }
}

/**
 * Link notes already stored in legacy maps without changing their IDs or relationships.
 * Explicit per-concept note coordinates take precedence; all others get a deterministic,
 * collision-aware position that avoids the concept nodes and other cards.
 */
export function layoutConceptNoteCards(
  anchors: readonly ConceptMapAnchor[],
  validNoteIds: ReadonlySet<string>,
  root = { x: 650, y: 440, width: 390, height: 140 },
  groups = layoutConceptGroups(anchors),
): NoteMapPosition[] {
  const occupied: Box[] = [root, ...anchors.map((p) => ({
    x: p.x, y: p.y, width: p.width, height: p.height,
  }))];
  const result: NoteMapPosition[] = [];
  for (const anchor of anchors) {
    const valid = [...new Set(anchor.node.linked_note_ids)].filter((id) => validNoteIds.has(id));
    for (const [index, noteId] of valid.entries()) {
      const key = `${anchor.node.id}::${noteId}`;
      const saved = anchor.node.note_positions?.[noteId];
      let x = saved?.x ?? 0;
      let y = saved?.y ?? 0;
      const group = anchor.node.group_note_ids?.includes(noteId) ? groups.get(anchor.node.id) : undefined;
      if (!saved && group) {
        x = (group.left + group.right) / 2;
        y = group.bottom + NOTE_CARD_HEIGHT / 2 + 52;
        while (occupied.some(box => collides(box, { x, y, width: NOTE_CARD_WIDTH, height: NOTE_CARD_HEIGHT }))) {
          y += NOTE_CARD_HEIGHT + 24;
        }
      } else if (!saved) {
        const direction = Math.atan2(anchor.y - root.y, anchor.x - root.x);
        // For nodes almost at the center, fan cards alternately left/right.
        const baseline = Math.abs(anchor.x - root.x) + Math.abs(anchor.y - root.y) < 32
          ? -Math.PI / 2 : direction;
        let placed = false;
        for (let attempt = 0; attempt < 160; attempt++) {
          const band = Math.floor(attempt / 9);
          const slot = attempt % 9;
          const angleOffset = slot === 0 ? 0 : Math.ceil(slot / 2) * .42 * (slot % 2 ? 1 : -1);
          // Rotate the starting angle to spread consecutive notes evenly.
          const angle = baseline + angleOffset + (index % 3 - 1) * .27;
          const radius = 320 + band * 118;
          const candidate = { x: anchor.x + Math.cos(angle) * radius,
            y: anchor.y + Math.sin(angle) * radius, width: NOTE_CARD_WIDTH,
            height: NOTE_CARD_HEIGHT };
          if (!occupied.some((box) => collides(candidate, box))) {
            x = Math.round(candidate.x); y = Math.round(candidate.y);
            placed = true;
            break;
          }
        }
        if (!placed) {
          x = anchor.x + 420 + index * 48;
          y = anchor.y + index * (NOTE_CARD_HEIGHT + 22);
        }
      }
      occupied.push({ x, y, width: NOTE_CARD_WIDTH, height: NOTE_CARD_HEIGHT });
      result.push({ conceptId: anchor.node.id, noteId, key, x, y, color: anchor.node.color });
    }
  }
  return result;
}

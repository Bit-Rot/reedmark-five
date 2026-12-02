
import { EQUIPMENT } from './pool-equipment-data.ts';
import type { EquipmentEdit, EquipmentPassive } from './pool-equipment-data.ts';
import { SLOTS } from './model.ts';
import type { Die, Face, Kind, Slot, State } from './model.ts';

export const OPPOSITE: Readonly<Record<Slot, Slot>> = {
  left: 'right', right: 'left', center: 'far', far: 'center', top: 'bottom', bottom: 'top',
};
const payloads = new Set<Kind>(['hit', 'guard', 'seep', 'burn', 'heal', 'vulnerable', 'weak', 'boost', 'ward', 'rerollGain', 'fightBoost', 'stun', 'dodge', 'recharge', 'selfHit', 'purge']);
const harmful = new Set<Kind>(['gearPain', 'selfBurn', 'exert', 'exhaust', 'sticky', 'decay', 'picky', 'heavy', 'eliminate']);
const enemyOnly = new Set<Kind>(['picky', 'heavy', 'eliminate', 'duel', 'sameHp', 'lowerHp', 'higherHp', 'lead']);
const pipKinds = new Set<Kind>(['hit', 'guard', 'rerollGain']);
export const equipmentFor = (id: string) => Object.hasOwn(EQUIPMENT, id) ? EQUIPMENT[id] : undefined;
export const hasEffect = (face: Face, kind: Kind): boolean => face.parts.some(part => part.kind === kind);
export const pipPart = (face: Face) => face.parts.find(part => pipKinds.has(part.kind));

export function changeEquipmentPips(face: Face, delta: number): Face {
  const primary = pipPart(face);
  return !primary || !delta ? face : {
    ...face, parts: face.parts.map(part => part === primary ? { ...part, value: Math.max(0, part.value + delta) } : part),
  };
}

export function equipmentKeyword(kind: Kind): boolean {
  return !payloads.has(kind) && kind !== 'blank' && kind !== 'petrified' && kind !== 'selfDamage' && kind !== 'pain';
}

function acceptsKeyword(face: Face, kind: Kind): boolean {
  if (enemyOnly.has(kind)) return face.target === 'enemy' || face.target === 'all';
  if (kind === 'stasis' || kind === 'sticky' || kind === 'enduring' || kind === 'dogma') return true;
  if (kind === 'cantrip') return face.target === 'enemy' || face.target === 'all' || face.target === 'self';
  return face.target !== 'none' && !!pipPart(face);
}

export function addEquipmentKeywords(face: Face, kinds: readonly Kind[]): Face {
  const parts = [...face.parts];
  for (const kind of kinds) {
    if (acceptsKeyword(face, kind) && !parts.some(part => part.kind === kind)) {
      parts.push({ kind, value: kind === 'growth' ? 1 : 0 });
    }
  }
  return parts.length === face.parts.length ? face : { ...face, parts };
}

export function replaceEquipmentFace(face: Face, replacement: Face): Face {
  if (hasEffect(face, 'stasis')) return face;
  if (hasEffect(face, 'dogma')) return changeEquipmentPips(face, (pipPart(replacement)?.value ?? 0) - (pipPart(face)?.value ?? 0));
  if (!hasEffect(face, 'enduring')) return replacement;
  const preserved = face.parts.filter(part => equipmentKeyword(part.kind)
    && acceptsKeyword(replacement, part.kind) && !hasEffect(replacement, part.kind));
  return { ...replacement, parts: [...replacement.parts, ...preserved] };
}

export const ownedEquipment = (state: State): readonly string[] => state.equipment?.owned ?? [];
export const equipmentOwner = (state: State, id: string): { die: Die; slot: 0 | 1 } | undefined => {
  for (const die of state.dice) {
    if (die.equipment?.[0] === id) return { die, slot: 0 };
    if (die.equipment?.[1] === id) return { die, slot: 1 };
  }
};
export const looseEquipment = (state: State): string[] =>
  ownedEquipment(state).filter(id => !equipmentOwner(state, id));
export const canManageEquipment = (state: State): boolean =>
  state.variant === 'pool' && (state.phase === 'map' || state.phase === 'reward');

export function moveEquipment(state: State, id: string, to?: { dieId: string; slot: 0 | 1 }): boolean {
  if (!canManageEquipment(state) || !equipmentFor(id) || !ownedEquipment(state).includes(id)) return false;
  const from = equipmentOwner(state, id);
  if (!to) {
    if (!from) return false;
    from.die.equipment![from.slot] = null;
    return true;
  }
  const target = state.dice.find(die => die.id === to.dieId);
  if (!target || (to.slot !== 0 && to.slot !== 1) || target.equipment?.[to.slot] === id) return false;
  const slots = target.equipment ??= [null, null];
  if (from) from.die.equipment![from.slot] = slots[to.slot];
  slots[to.slot] = id;
  return true;
}

export function reorderBag(state: State, id: string, direction: -1 | 1): boolean {
  if (!canManageEquipment(state) || (direction !== -1 && direction !== 1)) return false;
  const index = state.dice.findIndex(die => die.id === id);
  const to = index + direction;
  if (index < 0 || to < 0 || to >= state.dice.length) return false;
  [state.dice[index], state.dice[to]] = [state.dice[to], state.dice[index]];
  return true;
}

export function markEquipmentSeen(state: State): boolean {
  if (!state.equipment?.unread) return false;
  state.equipment.unread = false;
  return true;
}

export function validEquipmentSave(state: State): boolean {
  const inventory = state.equipment;
  if (state.variant !== 'pool' && inventory !== undefined) return false;
  if (inventory !== undefined && (!inventory || !Array.isArray(inventory.owned)
    || typeof inventory.unread !== 'boolean' || new Set(inventory.owned).size !== inventory.owned.length
    || inventory.owned.some(id => typeof id !== 'string' || !equipmentFor(id)))) return false;
  const equipped = new Set<string>();
  return state.dice.every(die => die.equipment === undefined || (state.variant === 'pool'
    && Array.isArray(die.equipment) && die.equipment.length === 2
    && die.equipment.every(id => {
      if (id === null) return true;
      if (!inventory?.owned.includes(id) || equipped.has(id)) return false;
      equipped.add(id);
      return true;
    })));
}

function activeEdits(state: State, die: Die): EquipmentEdit[] {
  const edits: EquipmentEdit[] = [];
  for (const id of die.equipment ?? []) {
    if (!id) continue;
    for (const edit of equipmentFor(id)?.edits ?? []) {
      if (edit.kind !== 'borrowGear') {
        edits.push(edit);
        continue;
      }
      for (const other of state.dice) {
        if (other.id === die.id) continue;
        for (const source of other.equipment ?? []) {
          const equipment = source && equipmentFor(source);
          if (equipment && equipment.tier <= 4) edits.push(...equipment.edits.filter(edit => edit.kind !== 'borrowGear'));
        }
      }
    }
  }
  return edits;
}

export function equipmentPassives(state: State): Record<EquipmentPassive, number> {
  const total = { keepBlock: 0, blockBonus: 0, startBlock: 0, extraRerolls: 0 };
  if (state.variant === 'pool' && state.equipment?.owned.length) {
    for (const die of state.dice) {
      for (const edit of activeEdits(state, die)) {
        if (edit.kind === 'passive') total[edit.effect] += edit.value;
      }
    }
  }
  return total;
}

type PermanentFace = (die: Die, slot: Slot) => Face;

function isSelected(edit: EquipmentEdit, face: Face): boolean {
  const pip = pipPart(face);
  if (edit.pips !== undefined && pip?.value !== edit.pips) return false;
  if (edit.minPips !== undefined && (!pip || pip.value < edit.minPips)) return false;
  switch (edit.match) {
    case 'blank': return face.target === 'none';
    case 'damage': return pip?.kind === 'hit';
    case 'basicDamage': return face.target === 'enemy' && face.parts.length === 1
      && pip?.kind === 'hit' && (pip.count ?? 1) === 1;
    case 'enemy': return face.target === 'enemy' && pip?.kind === 'hit';
    default: return true;
  }
}

export function equippedFaces(state: State, die: Die, permanent: PermanentFace): Record<Slot, Face> {
  let faces = Object.fromEntries(SLOTS.map(slot => [slot, permanent(die, slot)])) as Record<Slot, Face>;
  if (state.variant !== 'pool' || !die.equipment?.some(Boolean)) return faces;
  for (const edit of activeEdits(state, die)) {
    if (edit.kind === 'passive' || edit.kind === 'borrowGear') continue;
    const prior = faces;
    faces = { ...prior };
    const slots = edit.slots ?? SLOTS;
    for (const [index, slot] of slots.entries()) {
      const face = prior[slot];
      if (hasEffect(face, 'stasis') || !isSelected(edit, face)) continue;
      switch (edit.kind) {
        case 'copy': faces[slot] = replaceEquipmentFace(face, prior[edit.from]); break;
        case 'flip': faces[slot] = replaceEquipmentFace(face, prior[OPPOSITE[slot]]); break;
        case 'neighbor': {
          const position = state.dice.findIndex(entry => entry.id === die.id);
          const neighbor = state.dice[(position + edit.offset + state.dice.length) % state.dice.length];
          if (position >= 0 && neighbor) faces[slot] = replaceEquipmentFace(face, permanent(neighbor, slot));
          break;
        }
        case 'replace': {
          if (!edit.when || (state.phase === 'battle' && state.combat && state.combat.turn % 2 === 0)) {
            faces[slot] = replaceEquipmentFace(face, edit.faces[index] ?? edit.faces[0]);
          }
          break;
        }
        case 'edit': {
          const stripped = edit.remove ? {
            ...face, salvage: edit.remove === 'all' ? undefined : face.salvage, parts: face.parts.filter(part => edit.remove === 'harmful'
              ? !harmful.has(part.kind) : !equipmentKeyword(part.kind)),
          } : face;
          const delta = typeof edit.delta === 'number' ? edit.delta : edit.delta?.[index] ?? 0;
          faces[slot] = addEquipmentKeywords(changeEquipmentPips(stripped, delta), edit.add ?? []);
          break;
        }
        case 'crowdBlock':
          if (pipPart(face)?.kind === 'guard' && state.phase === 'battle'
            && (state.combat?.enemies.filter(enemy => enemy.hp > 0).length ?? 0) >= 4) {
            faces[slot] = changeEquipmentPips(face, 2);
          }
          break;
      }
    }
  }
  return faces;
}

const shifting: readonly Kind[] = ['growth', 'cantrip', 'echo', 'pair', 'trio', 'haste', 'patient', 'bloodlust', 'engage'];
const borrowable = new Set<Kind>([
  ...shifting, 'stasis', 'treble', 'heavy', 'eliminate', 'picky', 'undergrowth', 'wham', 'decay', 'steel',
  'terminalTarget', 'era', 'duel', 'sameHp', 'lowerHp', 'higherHp', 'chain', 'ego', 'gearPain',
  'exert', 'exhaust', 'inspired', 'neighborPair', 'brace', 'anchor', 'centered', 'flank', 'bypass',
  'burnDamage', 'burnDouble', 'fullHealth', 'dieBlanks', 'cruel', 'focus', 'pristine', 'defy', 'rampage', 'quadUse', 'doubleUse',
]);

export function temporaryEquipmentFace(state: State, die: Die, slot: Slot, equipped: Face): Face {
  const combat = state.combat;
  if (state.variant !== 'pool' || !combat) return equipped;
  const gear = combat.equipment;
  const copied = gear?.duplicate?.[die.id];
  let face = copied ? replaceEquipmentFace(equipped, copied) : equipped;
  if (hasEffect(face, 'shifter')) {
    const dieNumber = state.dice.indexOf(die);
    const roll = (state.seed >>> 0) + 31 * (state.map?.turn ?? state.room) + combat.turn
      + 17 * Math.max(0, dieNumber) + 13 * SLOTS.indexOf(slot);
    const options = shifting.filter(kind => acceptsKeyword(face, kind) && !hasEffect(face, kind));
    if (options.length) face = addEquipmentKeywords(face, [options[roll % options.length]]);
  }
  if (hasEffect(face, 'copycat')) {
    const copied = gear?.previousKeywords?.filter(part => borrowable.has(part.kind)
      && acceptsKeyword(face, part.kind) && !hasEffect(face, part.kind)) ?? [];
    if (copied.length) face = { ...face, parts: [...face.parts, ...copied] };
  }
  const prior = gear?.lastTurnUsed ?? [];
  const alive = combat.enemies.filter(enemy => enemy.hp > 0);
  const delta = (hasEffect(face, 'bloodlust') ? alive.filter(enemy => enemy.hp < enemy.maxHp).length : 0)
    + (hasEffect(face, 'steel') ? combat.guard : 0)
    + (hasEffect(face, 'era') ? combat.turn - 1 : 0)
    + (hasEffect(face, 'hoard') ? looseEquipment(state).length : 0)
    + (hasEffect(face, 'rite') ? combat.rolls.filter(roll => roll.dieId !== die.id && !roll.used).length : 0)
    + (pipPart(face)?.kind === 'rerollGain' ? 0 : (gear?.fightBoost?.[die.id] ?? 0) + (combat.faceTurn?.smith?.[die.id] ?? 0))
    + (pipPart(face)?.kind === 'hit' ? gear?.lead?.[die.id] ?? 0 : 0);
  face = changeEquipmentPips(face, delta);
  let multiplier = 1;
  const sharesKeyword = face.parts.some(part => equipmentKeyword(part.kind)
    && gear?.previousKeywords?.some(previous => previous.kind === part.kind));
  if (hasEffect(face, 'patient') && !prior.includes(die.id)) multiplier *= hasEffect(face, 'treble') ? 3 : 2;
  if (hasEffect(face, 'chain') && sharesKeyword) multiplier *= hasEffect(face, 'treble') ? 3 : 2;
  return changeEquipmentPips(face, (pipPart(face)?.value ?? 0) * (multiplier - 1));
}

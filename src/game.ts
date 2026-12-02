import { rollEnemyIntents, validEnemyIntents } from './enemy-roll.ts';
import { applyDirectHazard, applySlotAfterUse, faceHazard, intentHazards, painValue, playHazardDamage, slotHazards, slotLocked, slotPipPenalty } from './hazards.ts';
import { BLANK_IMAGE, CAMP_UPGRADES, CHARACTERS, DICE, DISCOVERY_DICE, ITEMS, POOL_STARTER_DICE, RELICS, ROOMS } from './content.ts';
import { BOSS_IDS, CAMPAIGN_FIGHTS, EVENTS, nextEncounter, nextEvent } from './campaign-content.ts';
import { BOSS_TURNS, CENTER, RADIUS, TILE_TYPES, bossDue, createCampaign, cycleAt, distance, frontier, revealTreasureWave } from './campaign-map.ts';
import type { EventChoice } from './campaign-content.ts';
import { addKeywordToFace } from './data/runtime.ts';
import { positionFace } from './formation.ts';
import { linkFacePips } from './pool-dice.ts';
import { EQUIPMENT } from './pool-equipment-data.ts';
import { OPPOSITE, changeEquipmentPips, equippedFaces, equipmentFor, equipmentKeyword, equipmentPassives, hasEffect, ownedEquipment, pipPart, replaceEquipmentFace, temporaryEquipmentFace, validEquipmentSave } from './pool-equipment.ts';
import { FORMATION_SIZE, SEQUENCE_KEYWORDS, SLOTS, matchMultiplier } from './model.ts';
import { afterRelicFace, claimTurnRelic, commitRelics, compassTarget, endRelicTurn, relicPips, relicsOnHpDamage, startRelicTurn } from './relics.ts';
import type { Combat, CombatRewards, CopiedFace, Die, Encounter, Enemy, Face, FaceCopyOffer, Intent, Offer, Part, Rarity, Roll, Room, Slot, State, Target, Variant } from './model.ts';

/** What an exerted die or exhausted slot shows. */
export const BLANK_FACE: Face = { target: 'none', parts: [{ kind: 'blank', value: 0 }], ...(BLANK_IMAGE ? { image: BLANK_IMAGE } : {}) };
const BLANK = BLANK_FACE;
export const CAMP_HEAL = 10;
export const baseRerolls = (_variant: Variant): number => 2;
export const usesFormation = (state: Pick<State, 'variant' | 'character'>): boolean =>
  state.variant === 'pool' || state.character === 'orden';
const SHOP_ROOM = ROOMS.findIndex(room => room.type === 'shop');
const encounterIndex = (room: number) => room > SHOP_ROOM ? room - 1 : room;
const LEGACY_DISCOVERIES = Object.keys(DICE).filter(id => {
  const heroes = CHARACTERS.filter(hero => hero.starterDice.includes(id));
  return heroes.some(hero => hero.id !== 'orden' && !hero.starterRelic);
});

export const starterRelicFor = (state: Pick<State, 'character'>) =>
  CHARACTERS.find(hero => hero.id === state.character)?.starterRelic;

function step(seed: number): number {
  return (Math.imul(seed, 1664525) + 1013904223) >>> 0;
}

function pick(state: State, length: number, stream: 'rng' | 'combatRng' = 'rng'): number {
  state[stream] = step(state[stream]);
  return Math.floor(state[stream] / 4294967296 * length);
}

function shuffled<T>(values: T[], state: State): T[] {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = pick(state, i + 1, 'combatRng');
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

const newDie = (template: string, index: number): Die => ({ id: `d${index}`, template, imprints: {} });

function initialState(variant: Variant, seed: number, character: string): State {
  const hero = CHARACTERS.find(c => c.id === character && (variant === 'fixed' || c.id !== 'orden')) ?? CHARACTERS[0];
  const ids = variant === 'fixed' ? hero.starterDice : POOL_STARTER_DICE;
  const state: State = {
    version: 5, character: hero.id, variant, seed: seed >>> 0, rng: (seed ^ 0x6bdc) >>> 0, combatRng: 0,
    room: 0, hp: 44, maxHp: 44, gold: 0, nextDie: ids.length, dice: ids.map(newDie), phase: 'battle',
    combat: null, offers: [],
  };
  return state;
}

export function newLinearRun(variant: Variant, seed: number, character = CHARACTERS[0].id): State {
  const state = initialState(variant, seed, character);
  enterRoom(state);
  return state;
}

export function newRun(variant: Variant, seed: number, character = CHARACTERS[0].id): State {
  const state = initialState(variant, seed, character);
  state.version = 6;
  state.map = createCampaign(state.seed);
  state.phase = 'map';
  return state;
}

export function currentRoom(state: State): Room {
  if (!state.map) return ROOMS[state.room];
  const active = state.map.active;
  if (!active) return { type: 'map', name: 'Reedmark' };
  if (active.kind === 'encounter') return CAMPAIGN_FIGHTS[active.id];
  if (active.kind === 'event') return { type: 'event', name: EVENTS[active.id].name };
  if (active.kind === 'shop') return { type: 'shop', name: 'Shop' };
  if (active.kind === 'camp') return { type: 'camp', name: 'Campfire' };
  return { type: 'treasure', name: 'Treasure' };
}

export function explore(state: State, id: string): boolean {
  const map = state.map;
  if (state.phase !== 'map' || !map || map.turn >= 48 || bossDue(map)) return false;
  const tile = map.tiles.find(tile => tile.id === id);
  if (!tile || tile.kind === 'mountain' || !frontier(map).has(id)) return false;
  tile.visited = true;
  map.last = id;
  map.turn++;
  if (tile.chest !== undefined) {
    const wave = tile.chest;
    delete tile.chest;
    const gold = 10 + pick(state, 6);
    const rarity = pick(state, 100) < [80, 70, 60][wave] ? 'common' : 'uncommon';
    const relic = randomRelic(state, rarity) ?? randomRelic(state, rarity === 'common' ? 'uncommon' : 'common');
    state.gold += gold;
    if (relic) (state.relics ??= []).push(relic);
    map.active = { kind: 'treasure', gold, ...(relic ? { relic } : {}) };
  } else if (tile.kind === 'normal' || tile.kind === 'elite') {
    map.active = { kind: 'encounter', id: nextEncounter(map, cycleAt(map.turn), tile.kind) };
  } else if (tile.kind === 'event') {
    map.eventVisits++;
    map.active = { kind: 'event', id: nextEvent(map), choiceIndexes: [] };
  } else {
    map.active = { kind: tile.kind };
  }
  enterRoom(state);
  return true;
}

export function startBoss(state: State): boolean {
  const map = state.map;
  if (state.phase !== 'map' || !map || !bossDue(map)) return false;
  map.turn++;
  map.eventVisits = 0;
  for (const tile of map.tiles) delete tile.chest;
  map.active = { kind: 'encounter', id: BOSS_IDS[cycleAt(map.turn)] };
  enterRoom(state);
  return true;
}

export function restoreSave(data: unknown, variant: Variant, allowLinear = false): State | null {
  if (!allowLinear && (!data || typeof data !== 'object' || !('version' in data) || data.version !== 6)) return null;
  if (data && typeof data === 'object' && 'version' in data && data.version === 4
    && 'room' in data && typeof data.room === 'number' && Number.isInteger(data.room)) {
    data = { ...data, version: 5, room: data.room >= SHOP_ROOM ? data.room + 1 : data.room };
  }
  if (!isSave(data, variant)) return null;
  let state = data;
  const combat = state.combat;
  if (state.phase === 'battle' && combat) {
    const limit = baseRerolls(variant);
    const previousLimit = combat.baseRerolls ?? 3;
    if (previousLimit !== limit) {
      // Adjust the starting allowance while preserving spent rerolls and relic bonuses.
      const rerolls = Math.max(0, combat.rerolls + limit - previousLimit);
      state = { ...state, combat: { ...combat, baseRerolls: limit, rerolls } };
    }
  }
  const room = currentRoom(state);
  if (state.phase !== 'reward') return state;
  if (variant === 'pool' && room.type === 'camp' && (state.offers.length !== 1 || state.offers[0]?.kind !== 'heal')) {
    return { ...state, offers: [{ kind: 'heal' }] };
  }
  if (room.type === 'battle' && !state.combatRewards) {
    // Older saves already received their gold and any milestone relic.
    state = { ...state, combatRewards: {} };
    if (variant === 'pool') {
      const dice = state.offers.filter(offer => offer.kind === 'add');
      state.offers = dice.length ? dice : diceOffers(state);
    }
  }
  if (variant === 'pool' && room.type === 'shop' && !state.poolShop?.stocked) {
    // Older visits already saved their remaining relic stock and any purchases.
    state = { ...state, offers: state.offers.filter(offer => offer.kind === 'relic') };
    state.offers.push(...poolShopOffers(state));
  }
  const bossReward = room.type === 'battle' && room.rank === 'boss';
  return !bossReward && state.offers.some(isRareOffer) ? replaceRareOffers(state) : state;
}

export function isSave(data: unknown, variant: Variant): data is State {
  if (!data || typeof data !== 'object') return false;
  const save = data as State;
  try {
    const validRoute = save.version === 5
      ? !save.map && Number.isInteger(save.room) && !!ROOMS[save.room] && save.phase !== 'map'
      : save.version === 6 && validCampaignSave(save);
    return validRoute && Number.isInteger(save.gold) && save.gold >= 0 && save.variant === variant && CHARACTERS.some(c => c.id === save.character) && Number.isInteger(save.seed)
      && Number.isFinite(save.hp)
      && ['map', 'battle', 'reward', 'victory', 'defeat'].includes(save.phase)
      && (save.relics === undefined || (Array.isArray(save.relics) && new Set(save.relics).size === save.relics.length
        && save.relics.every(id => RELICS[id] && RELICS[id].rarity !== 'starter')))
      && Array.isArray(save.dice) && save.dice.length >= 5
      && new Set(save.dice.map(die => die.id)).size === save.dice.length
      && save.dice.every(die => DICE[die.template] && die.imprints
        && (!die.upgrades || Object.entries(die.upgrades).every(([slot, list]) => SLOTS.includes(slot as Slot) && Array.isArray(list)))
        && Object.entries(die.imprints).every(([slot, item]) => ITEMS[item]?.edits[slot as Slot])
        && Object.entries(die.copies ?? {}).every(([slot, face]) => SLOTS.includes(slot as Slot) && DICE[face.template]
          && SLOTS.includes(face.slot) && (!face.item || ITEMS[face.item]?.edits[face.slot])
          && (face.upgrades === undefined || Array.isArray(face.upgrades))))
      && (variant === 'fixed' || save.character !== 'orden')
      && validEquipmentSave(save)
      && Array.isArray(save.offers)
      && (save.poolShop === undefined || (variant === 'pool'
        && Number.isInteger(save.poolShop.removals) && save.poolShop.removals >= 0
        && (save.poolShop.stocked === undefined || (save.poolShop.stocked === true
          && save.phase === 'reward' && currentRoom(save).type === 'shop'))))
      && (save.combatRewards === undefined || validCombatRewards(save))
      && (save.phase !== 'battle' || (save.combat?.rolls.length === 5 && validEnemyIntents(save.combat)
        && save.combat.rolls.every(roll => save.dice.some(die => die.id === roll.dieId) && SLOTS.includes(roll.slot))
        && (usesFormation(save) ? validFormation(save.combat) : save.combat.formation === undefined)));
  } catch {
    return false;
  }
}

function validCombatRewards(state: State): boolean {
  const rewards = state.combatRewards;
  const room = currentRoom(state);
  if (state.phase !== 'reward' || room.type !== 'battle'
    || !rewards || typeof rewards !== 'object' || Array.isArray(rewards)) return false;
  return (rewards.gold === undefined || (Number.isInteger(rewards.gold) && rewards.gold > 0))
    && (rewards.relic === undefined || (RELICS[rewards.relic]?.rarity === 'rare'
      && !state.relics?.includes(rewards.relic)))
    && (rewards.equipment === undefined || (state.variant === 'pool'
      && room.rank === 'elite'
      && typeof rewards.equipment === 'string' && !!equipmentFor(rewards.equipment) && !ownedEquipment(state).includes(rewards.equipment)))
    && state.offers.every(offer => state.variant === 'pool'
      ? offer.kind === 'add' && !!DICE[offer.id]
      : offer.kind === 'item' && !!ITEMS[offer.id]);
}

function validFormation(combat: Combat): boolean {
  const row = combat.formation;
  if (!Array.isArray(row) || row.length !== FORMATION_SIZE || (combat.phase !== 'roll' && combat.phase !== 'play')) return false;
  const placed = new Set<string>();
  for (const slot of row) {
    if (slot === null) continue;
    if (placed.has(slot.dieId) || !combat.rolls.some(roll => roll.dieId === slot.dieId)
      || (slot.shape !== undefined && !Array.isArray(slot.shape.parts))
      || (slot.hasted !== undefined && typeof slot.hasted !== 'boolean')
      || (slot.locked !== undefined && typeof slot.locked !== 'boolean')) return false;
    placed.add(slot.dieId);
  }
  if (combat.phase === 'play' && placed.size !== FORMATION_SIZE) return false;
  return combat.rolls.every(roll => (combat.phase === 'play' || !roll.used) && roll.held === placed.has(roll.dieId));
}

function validCampaignSave(state: State): boolean {
  const map = state.map;
  if (!map || !Array.isArray(map.tiles) || map.tiles.length !== 127 || !Number.isInteger(map.turn) || map.turn < 0 || map.turn > 48
    || !map.tiles.some(tile => tile.id === map.last && tile.visited)
    || !map.tiles.some(tile => tile.id === CENTER && tile.visited)
    || new Set(map.tiles.map(tile => tile.id)).size !== 127
    || !map.tiles.every(tile => Number.isInteger(tile.q) && Number.isInteger(tile.r) && tile.id === tile.q + ',' + tile.r
      && distance(tile) <= RADIUS && TILE_TYPES.includes(tile.kind) && typeof tile.visited === 'boolean'
      && (tile.kind !== 'mountain' || !tile.visited)
      && (tile.chest === undefined || (Number.isInteger(tile.chest) && tile.chest >= 0 && tile.chest < 3
        && !tile.visited && (tile.kind === 'normal' || tile.kind === 'event'))))
    || ![map.dropRng, map.encounterRng, map.eventRng, map.eventVisits, map.wave].every(Number.isInteger)
    || map.eventVisits < 0 || map.wave < 0 || map.wave > 3
    || !map.encounterBags || !Array.isArray(map.eventBag) || !Array.isArray(map.sectorDrops) || map.sectorDrops.length !== 6) return false;
  const explored = map.turn - BOSS_TURNS.filter(turn => turn <= map.turn).length + 1;
  if (map.tiles.filter(tile => tile.visited).length !== explored) return false;
  if (state.phase === 'map') return map.active === null && map.turn < 48;
  const active = map.active;
  if (!active) return false;
  if (state.phase !== 'reward' && active.kind !== 'encounter') return false;
  if (active.kind === 'encounter') return !!CAMPAIGN_FIGHTS[active.id];
  if (active.kind === 'event') return !!EVENTS[active.id] && Array.isArray(active.choiceIndexes);
  return active.kind === 'shop' || active.kind === 'camp' || active.kind === 'treasure';
}

function battleNumber(state: State): number {
  return state.map?.turn ?? encounterIndex(state.room) + 1;
}

function enterRoom(state: State): void {
  const room = currentRoom(state);
  state.offers = [];
  state.combat = null;
  if (room.type === 'battle') {
    const enemies: Enemy[] = room.enemies.map(enemy => ({ ...enemy, maxHp: enemy.hp, guard: 0, seep: 0, power: 0, vulnerable: 0, weak: 0 }));
    state.phase = 'battle';
    state.combatRng = step((state.seed ^ Math.imul(battleNumber(state), 0x90ad)) >>> 0);
    state.combat = {
      turn: 0, phase: 'roll', rerolls: baseRerolls(state.variant), enemies, intents: [], rolls: [], bag: [], guard: 0, ward: 0, exerted: {}, grown: {}, previous: null, events: [],
    };
    if (starterRelicFor(state)?.effect === 'frenzyOnDamage') state.combat.frenzy = 0;
    startTurn(state, room, state.combat);
    finishIfCleared(state, state.combat);
  } else {
    state.phase = 'reward';
    if (room.type === 'shop') {
      state.offers = shopStock(state);
    } else if (room.type === 'workshop' && state.variant === 'pool') {
      state.offers = workshopOffers(state);
    } else if (room.type === 'event' && state.map?.active?.kind === 'event') {
      const active = state.map.active;
      for (const [index, choice] of EVENTS[active.id].choices.entries()) {
        const offer = prepareEventOffer(state, choice);
        if (!offer) continue;
        state.offers.push(offer);
        active.choiceIndexes.push(index);
      }
    } else if (room.type === 'camp') {
      state.offers = [{ kind: 'heal' }];
      if (state.variant === 'fixed') {
        state.offers.push({ kind: 'upgrade', ...CAMP_UPGRADES[pick(state, CAMP_UPGRADES.length)] });
      }
    } else if (room.type === 'workshop') {
      state.offers = itemOffers(state, 3);
    }
  }
}

function drawDice(state: State, combat: Combat): string[] {
  if (state.variant === 'fixed') return state.dice.map(die => die.id);
  const selected: string[] = [];
  while (selected.length < 5) {
    if (!combat.bag.length) combat.bag = shuffled(state.dice.map(die => die.id), state);
    const index = combat.bag.findIndex(id => !selected.includes(id));
    if (index < 0) throw new Error('Bag cannot complete this draw');
    selected.push(combat.bag.splice(index, 1)[0]);
  }
  return selected;
}

function startTurn(state: State, room: Encounter, combat: Combat): void {
  combat.turn++;
  combat.previous = null;
  delete combat.sequence;
  delete combat.selfDamageTaken;
  delete combat.faceTurn;
  combat.phase = 'roll';
  const passives = equipmentPassives(state);
  const carriedRerolls = combat.equipment?.carriedRerolls ?? 0;
  if (combat.equipment) {
    combat.equipment.lastTurnUsed = combat.equipment.usedThisTurn;
    delete combat.equipment.usedThisTurn;
    delete combat.equipment.uses;
    delete combat.equipment.previousKeywords;
    delete combat.equipment.duplicate;
    delete combat.equipment.lead;
    delete combat.equipment.carriedRerolls;
  }
  combat.rerolls = baseRerolls(state.variant) + passives.extraRerolls + carriedRerolls;
  combat.baseRerolls = baseRerolls(state.variant);
  if (usesFormation(state)) combat.formation = Array.from({ length: FORMATION_SIZE }, () => null);
  combat.guard = (passives.keepBlock ? combat.guard : 0) + combat.ward + passives.startBlock;
  combat.ward = 0;
  startRelicTurn(state, combat);
  combat.rolls = drawDice(state, combat).map(dieId => ({
    dieId, slot: SLOTS[pick(state, 6, 'combatRng')], held: false, used: false, boost: 0, salvaged: false,
  }));
  combat.intents = rollEnemyIntents(room, combat, combat.rolls.map(roll => roll.dieId), state.seed, battleNumber(state), !!state.map);
  fireCantrips(state, combat, combat.rolls);
}

function finishIfCleared(state: State, combat: Combat): void {
  if (state.phase === 'battle' && combat.enemies.every(enemy => enemy.hp <= 0)) finishFight(state);
}

function describe(face: Face): string {
  const names: Record<string, string> = { hit: 'damage', guard: 'block', seep: 'poison', vulnerable: 'vulnerable', weak: 'weak', burn: 'enemy Burn', selfBurn: 'self Burn', heal: 'healing', rerollGain: 'reroll', selfHit: 'self damage' };
  return face.parts.flatMap(part => names[part.kind] ? [`${part.value} ${names[part.kind]}`] : part.kind === 'dodge' ? ['Dodge'] : []).join(', ');
}

/** Cantrips fire when they land face-up: random target, the die stays usable and can still be rerolled. */
function fireCantrips(state: State, combat: Combat, rolls: Roll[]): void {
  combat.events = [];
  for (const roll of rolls) {
    const face = rollFace(state, roll, { automatic: true });
    if (!face.parts.some(part => part.kind === 'cantrip') || roll.used) continue;
    const corruption = face.parts.find(part => part.kind === 'selfDamage');
    if (corruption) {
      combat.events.push(`Corrupted cantrip: ${corruption.value} self damage`);
      if (damageSelf(state, combat, corruption.value)) break;
      continue;
    }
    const parts = effectiveParts(face, 0).filter(part => part.kind !== 'exert' && part.kind !== 'cantrip');
    let enemy: Enemy | undefined;
    if (face.target === 'enemy') {
      const alive = combat.enemies.filter(e => e.hp > 0);
      if (!alive.length) continue;
      const eligible = alive.filter(target => equipmentTargetAllows(state, parts, target));
      if (!eligible.length) continue;
      enemy = eligible[pick(state, eligible.length, 'combatRng')];
    } else if (face.target === 'all') {
      if (!combat.enemies.some(enemy => enemy.hp > 0 && equipmentTargetAllows(state, parts, enemy))) continue;
      applyToAll(state, roll, parts);
    } else if (face.target !== 'self') continue;
    if (face.target !== 'all') applyParts(state, roll, parts, enemy, undefined);
    const target = face.target === 'all' ? ' on all enemies' : enemy ? ` on ${enemy.name}` : '';
    combat.events.push(`Cantrip: ${describe(face)}${target}`);
    if (state.phase !== 'battle' || resolveEquipmentUse(state, roll, face, parts, enemy, undefined, true)) break;
    if (face.id?.startsWith('die_pool_kit_')) {
      if (hasEffect(face, 'exhaust')) (combat.exhausted ??= {})[slotKey(roll.dieId, roll.slot)] = combat.turn;
      if (hasEffect(face, 'exert')) {
        combat.exerted[roll.dieId] = combat.turn + 1;
        roll.used = true;
      }
    }
  }
}

export function facesFor(die: Die, state?: State): Record<Slot, Face> {
  if (!state) return Object.fromEntries(SLOTS.map(slot => [slot, faceFor(die, slot)])) as Record<Slot, Face>;
  const base = equippedFaces(state, die, faceFor);
  if (state.phase !== 'battle') return base;
  return Object.fromEntries(SLOTS.map(slot => [slot, combatFaceFor(state, die, slot, undefined, base[slot])])) as Record<Slot, Face>;
}

function snapshotFace(die: Die, slot: Slot): CopiedFace {
  const source = die.copies?.[slot] ?? { template: die.template, slot, item: die.imprints[slot] };
  return { ...source, upgrades: [...(source.upgrades ?? []), ...(die.upgrades?.[slot] ?? [])] };
}

export function faceFor(die: Die, slot: Slot): Face {
  const copy = die.copies?.[slot];
  const sourceSlot = copy?.slot ?? slot;
  const item = copy ? copy.item : die.imprints[slot];
  let face = (item && ITEMS[item].edits[sourceSlot]) || DICE[copy?.template ?? die.template].faces[sourceSlot];
  for (const upgrade of copy?.upgrades ?? []) face = addKeywordToFace(face, upgrade.keyword, upgrade.x) ?? face;
  for (const upgrade of die.upgrades?.[slot] ?? []) face = addKeywordToFace(face, upgrade.keyword, upgrade.x) ?? face;
  return face;
}

const PIPS = ['hit', 'guard'];
const withPips = (face: Face, change: (value: number) => number): Face =>
  ({ ...face, parts: face.parts.map(part => (PIPS.includes(part.kind) ? { ...part, value: change(part.value) } : part)) });
/** The pips of a face: the value of its first damage or block part. */
export const mainPips = (face: Pick<Face, 'parts'>): number => face.parts.find(part => PIPS.includes(part.kind))?.value ?? 0;

type FaceResolution = { automatic?: boolean; skipSequence?: boolean };

function placementIndex(combat: Combat, dieId: string): number {
  return combat.formation?.findIndex(slot => slot?.dieId === dieId) ?? -1;
}

export function isHasted(state: State, dieId: string): boolean {
  const combat = state.combat;
  return combat?.phase === 'play'
    && combat.formation?.find(slot => slot?.dieId === dieId)?.hasted === true;
}

function bareRollFace(state: State, roll: Roll, resolution?: FaceResolution): Face {
  return combatFaceFor(state, state.dice.find(die => die.id === roll.dieId)!, roll.slot, resolution);
}

function hazardSlot(combat: Combat, roll: Roll): number {
  return combat.formation ? placementIndex(combat, roll.dieId) : combat.rolls.indexOf(roll);
}

function drainFace(face: Face, penalty: number): Face {
  if (!penalty || face.target === 'none') return face;
  return { ...face, parts: face.parts.map(part => PIPS.includes(part.kind) || part.kind === 'heal'
    ? { ...part, value: Math.max(0, part.value - penalty) } : part) };
}

export function rollFace(state: State, roll: Roll, resolution?: FaceResolution): Face {
  const combat = state.combat;
  if (!combat || resolution?.automatic) return bareRollFace(state, roll, resolution);
  const index = hazardSlot(combat, roll);
  if (!combat.formation) return drainFace(bareRollFace(state, roll, resolution), slotPipPenalty(combat, index));
  if (index < 0) return bareRollFace(state, roll, resolution);

  const base = bareRollFace(state, roll, { skipSequence: true });
  if (base.target === 'none') return base;
  const row = combat.formation.map(slot => {
    if (!slot) return null;
    const candidate = combat.rolls.find(rolled => rolled.dieId === slot.dieId)!;
    return slot.shape ?? bareRollFace(state, candidate, { skipSequence: true });
  });
  const right = combat.formation[index + 1];
  const canHaste = !!right && !combat.rolls.some(candidate => candidate.dieId === right.dieId && candidate.used);
  const positioned = positionFace(base, row, index, slotHazards(combat, index).length > 0, canHaste);
  const penalty = slotPipPenalty(combat, index, positioned);
  const face = positioned.parts.some(part => SEQUENCE_KEYWORDS.some(keyword => keyword !== 'fullHealth' && keyword === part.kind))
    ? sequenceFace(positioned, combat, roll.boost, penalty) : positioned;
  return drainFace(face, penalty);
}

const slotKey = (dieId: string, slot: Slot): string => `${dieId}:${slot}`;

function countBlanks(state: State, die: Die, combat: Combat): number {
  const equipped = equippedFaces(state, die, faceFor);
  const duplicate = combat.equipment?.duplicate?.[die.id];
  return SLOTS.filter(slot => {
    const face = duplicate ? replaceEquipmentFace(equipped[slot], duplicate) : equipped[slot];
    return combat.exhausted?.[slotKey(die.id, slot)] !== undefined
      || faceHazard(combat, die.id, slot) !== undefined || face.target === 'none';
  }).length;
}

function frenzyCost(part: Part, frenzy: number): number {
  if (part.kind === 'frenzyAll') return frenzy;
  return part.kind === 'frenzySpend' && frenzy >= part.value ? part.value : 0;
}

function synergyPips(state: State, combat: Combat, die: Die, face: Face, base: number): number {
  const burn = combat.burn ?? 0;
  const frenzy = combat.frenzy ?? 0;
  return face.parts.reduce((value, part) => {
    switch (part.kind) {
      case 'burnDamage': return value + burn;
      case 'burnDouble': return burn > 0 ? value * (hasEffect(face, 'treble') ? 3 : 2) : value;
      case 'afterExhaust': return Object.values(combat.exhausted ?? {}).includes(combat.turn) ? value + part.value : value;
      case 'dieBlanks': return value + countBlanks(state, die, combat);
      case 'kitBlanks': return value + Math.min(part.value, state.dice.reduce((sum, ownedDie) => sum + countBlanks(state, ownedDie, combat), 0));
      case 'frenzyThreshold': return frenzy >= part.value ? value + base * (hasEffect(face, 'treble') ? 2 : 1) : value;
      case 'frenzySpend': return value + 2 * frenzyCost(part, frenzy);
      case 'frenzyAll': return value + part.value * frenzyCost(part, frenzy);
      default: return value;
    }
  }, base);
}

function recentPips(combat: Combat): readonly number[] {
  return combat.sequence?.pips ?? (combat.previous === null ? [] : [combat.previous]);
}

function sequenceFace(face: Face, combat: Combat, boost: number, penalty = 0): Face {
  const history = recentPips(combat);
  const last = history.at(-1);
  const burnPlays = combat.sequence?.burnPlays ?? 0;
  const primary = face.parts[0];
  const ready = new Set<Part['kind']>();
  let pips = primary.value;
  if (last !== undefined && face.parts.some(part => part.kind === 'echo')) {
    pips = last;
    ready.add('echo');
  }
  for (const part of face.parts) {
    let bonus = 0;
    switch (part.kind) {
      case 'burnPlays': bonus = burnPlays; break;
      case 'afterBurn': bonus = combat.sequence?.lastBurn ? part.value : 0; break;
      case 'firstBurn': bonus = burnPlays === 0 ? part.value : 0; break;
      case 'clearBurn': bonus = combat.burn ?? 0; break;
    }
    if (bonus) {
      pips += bonus;
      ready.add(part.kind);
    }
  }
  const matchingPips = Math.max(0, pips - penalty) + boost;
  for (const part of face.parts) {
    if (matchingPips !== last) continue;
    if (part.kind === 'pair' || (part.kind === 'trio' && history.at(-2) === last)) ready.add(part.kind);
  }
  if (!ready.size) return face;
  return { ...face, parts: face.parts.map((part, index) => {
    if (index === 0 && pips !== part.value) return { ...part, value: pips };
    return ready.has(part.kind) ? { ...part, active: true,
      ...(part.kind === 'pair' && hasEffect(face, 'treble') ? { multiplier: 3 } : {}) } : part;
  }) };
}

/** The current face, including temporary blanks and the pips the player will get for using it. */
export function combatFaceFor(state: State, die: Die, slot: Slot, resolution?: FaceResolution, equipped?: Face): Face {
  const permanent = equipped ?? (die.equipment?.some(Boolean) ? equippedFaces(state, die, faceFor)[slot] : faceFor(die, slot));
  const combat = state.combat;
  if (!combat || state.phase !== 'battle') return permanent;
  const key = slotKey(die.id, slot);
  const blank = isExerted(state, die.id) || combat.exhausted?.[key] !== undefined;
  const hazard = faceHazard(combat, die.id, slot);
  if (hazard && !blank) {
    if (hazard.kind === 'petrified') return { target: 'none', parts: [{ kind: 'petrified', value: 0 }] };
    return { target: 'none', parts: [{ kind: 'selfDamage', value: hazard.value }, { kind: 'cantrip', value: 0 }] };
  }
  let face = blank ? BLANK : temporaryEquipmentFace(state, die, slot, permanent);
  if (!blank && hasEffect(face, 'defy')) face = changeEquipmentPips(face, incoming(combat));
  const pain = painValue(combat, die.id);
  if (pain && face.target !== 'none') face = { ...face, parts: [...face.parts, { kind: 'pain', value: pain }] };
  if (face.target === 'none' && combat.relicTurn?.blankGuard === key) {
    face = { target: 'self', parts: [{ kind: 'guard', value: 3 }], image: 'face-art/library/buckler.webp' };
  }
  const grown = combat.grown[key] ?? 0;
  if (grown) face = pipPart(face)?.kind === 'rerollGain'
    ? changeEquipmentPips(face, grown) : withPips(face, value => Math.max(0, value + grown));
  // Inspired: doubled when the die played just before had more pips.
  if (combat.previous !== null && face.parts.some(part => part.kind === 'inspired') && combat.previous > mainPips(face)) {
    face = withPips(face, value => value * (hasEffect(face, 'treble') ? 3 : 2));
  }
  const main = face.parts.find(part => PIPS.includes(part.kind));
  if (main) {
    const value = synergyPips(state, combat, die, face, main.value) + relicPips(state, slot);
    if (value !== main.value) face = { ...face, parts: face.parts.map(part => part === main ? { ...part, value } : part) };
  }
  if (resolution?.automatic || resolution?.skipSequence || !face.parts.some(part => SEQUENCE_KEYWORDS.some(keyword => keyword !== 'fullHealth' && keyword === part.kind))) return face;
  const boost = combat.rolls.find(roll => roll.dieId === die.id && roll.slot === slot)?.boost ?? 0;
  return sequenceFace(face, combat, boost);
}

/** An exerted die shows blank faces until the end of the turn after the one it was used on. */
export function isExerted(state: State, dieId: string): boolean {
  return !!state.combat && state.combat.exerted[dieId] === state.combat.turn;
}

export function effectiveParts(face: Face, boost: number): readonly Part[] {
  if (!boost) return linkFacePips(face.parts);
  const index = face.parts.findIndex(part => part.kind === 'hit' || part.kind === 'guard');
  if (index < 0) return linkFacePips(face.parts);
  const part = face.parts[index];
  const result = [...face.parts];
  if (part.count && part.count > 1) {
    result.splice(index, 1, { ...part, value: part.value + boost, count: 1 }, { ...part, count: part.count - 1 });
  } else {
    result[index] = { ...part, value: part.value + boost };
  }
  return linkFacePips(result);
}

export function setHold(state: State, dieId: string, held: boolean): boolean {
  const combat = state.combat;
  const roll = combat?.rolls.find(r => dieId === r.dieId);
  if (state.phase !== 'battle' || combat?.phase !== 'roll' || !roll || roll.held === held) return false;
  if (combat.formation) {
    return held ? placeDie(state, dieId, combat.formation.indexOf(null)) : unplaceDie(state, dieId);
  }
  roll.held = held;
  return true;
}

export function willReroll(state: State, roll: Roll): boolean {
  return !roll.held && !roll.used && !hasEffect(rollFace(state, roll, { automatic: true }), 'sticky');
}

export function reroll(state: State): boolean {
  const combat = state.combat;
  if (state.phase !== 'battle' || combat?.phase !== 'roll' || !combat.rerolls) return false;
  const rerolled = combat.rolls.filter(roll => willReroll(state, roll));
  if (!rerolled.length) return false;
  combat.rerolls--;
  for (const placement of combat.formation ?? []) {
    if (placement) placement.locked = true;
  }
  if (combat.relicTurn) combat.relicTurn.rerollsUsed++;
  for (const roll of rerolled) {
    const previous = rollFace(state, roll);
    if (previous.target === 'none' && claimTurnRelic(state, 'mudWedge')) combat.guard += 2;
    const bonus = previous.salvage;
    if (bonus && !roll.salvaged) {
      roll.salvaged = true;
      combat.guard += bonus;
    }
    roll.slot = SLOTS[pick(state, 6, 'combatRng')];
    if (rollFace(state, roll).target === 'none' && claimTurnRelic(state, 'hingePin')) {
      roll.slot = SLOTS[pick(state, 6, 'combatRng')];
    }
  }
  fireCantrips(state, combat, rerolled);
  finishIfCleared(state, combat);
  return true;
}

export function canPlaceDie(state: State, dieId: string, index: number): boolean {
  const combat = state.combat;
  const row = combat?.formation;
  if (state.phase !== 'battle' || combat?.phase !== 'roll' || !row
    || !Number.isInteger(index) || index < 0 || index >= row.length || row[index]?.locked) return false;
  const from = placementIndex(combat, dieId);
  return from !== index && !row[from]?.locked && combat.rolls.some(roll => roll.dieId === dieId && !roll.used);
}

export function placeDie(state: State, dieId: string, index: number): boolean {
  if (!canPlaceDie(state, dieId, index)) return false;
  const combat = state.combat!;
  const row = combat.formation!;
  const from = placementIndex(combat, dieId);
  const displaced = row[index];
  if (from >= 0) row[from] = displaced;
  else if (displaced) combat.rolls.find(roll => roll.dieId === displaced.dieId)!.held = false;
  row[index] = { dieId };
  combat.rolls.find(roll => roll.dieId === dieId)!.held = true;
  return true;
}

export function unplaceDie(state: State, dieId: string): boolean {
  const combat = state.combat;
  if (state.phase !== 'battle' || combat?.phase !== 'roll' || !combat.formation) return false;
  const index = placementIndex(combat, dieId);
  if (index < 0 || combat.formation[index]?.locked) return false;
  combat.formation[index] = null;
  combat.rolls.find(roll => roll.dieId === dieId)!.held = false;
  return true;
}

function lockRoll(state: State, combat: Combat, rolls: Roll[]): void {
  if (combat.relicTurn) commitRelics(state, rolls.map(roll => ({ roll, face: rollFace(state, roll) })));
  combat.phase = 'play';
  for (const roll of rolls) roll.held = true;
}

export function commitRoll(state: State): boolean {
  const combat = state.combat;
  if (state.phase !== 'battle' || combat?.phase !== 'roll') return false;
  const row = combat.formation;
  if (row) {
    for (const roll of combat.rolls) {
      if (!roll.held) row[row.indexOf(null)] = { dieId: roll.dieId };
    }
  }
  lockRoll(state, combat, combat.rolls);
  if (row) {
    for (const placement of row) {
      if (!placement) continue;
      const roll = combat.rolls.find(candidate => candidate.dieId === placement.dieId)!;
      placement.locked = true;
      placement.shape = bareRollFace(state, roll, { skipSequence: true });
    }
  }
  return true;
}

export function canPlay(state: State, dieId: string, target: Target): boolean {
  const combat = state.combat;
  const roll = combat?.rolls.find(r => r.dieId === dieId);
  if (state.phase !== 'battle' || combat?.phase !== 'play' || !roll || roll.used) return false;
  const face = rollFace(state, roll);
  if (face.target === 'none' || face.target !== target.kind || slotLocked(combat, hazardSlot(combat, roll), face)) return false;
  if (target.kind === 'all') return combat.enemies.some(enemy => enemy.hp > 0
    && equipmentTargetAllows(state, equipmentPlayParts(face, roll), enemy));
  if (target.kind === 'enemy') return combat.enemies.some(enemy => enemy.id === target.id && enemy.hp > 0
    && equipmentTargetAllows(state, equipmentPlayParts(face, roll), enemy));
  if (target.kind === 'die') {
    const other = combat.rolls.find(candidate => candidate.dieId === target.id && candidate !== roll);
    if (!other) return false;
    if (hasEffect(face, 'recharge')) {
      const otherFace = rollFace(state, other);
      return other.used && otherFace.target !== 'none' && !slotLocked(combat, hazardSlot(combat, other), otherFace)
        && !combat.faceTurn?.recharged?.includes(other.dieId);
    }
    if (other.used) return false;
    if (hasEffect(face, 'fightBoost') || hasEffect(face, 'smith')) return true;
    const otherFace = rollFace(state, other);
    return !slotLocked(combat, hazardSlot(combat, other), otherFace)
      && otherFace.parts.some(part => part.kind === 'hit' || part.kind === 'guard');
  }
  return true;
}

function applyFace(state: State, roll: Roll, target: Target): void {
  const combat = state.combat!;
  const enemy = combat.enemies.find(e => target.kind === 'enemy' && e.id === target.id);
  const die = combat.rolls.find(r => target.kind === 'die' && r.dieId === target.id);
  const index = hazardSlot(combat, roll);
  const times = isHasted(state, roll.dieId) ? 2 : 1;
  const face = rollFace(state, roll);
  const hazards = slotHazards(combat, index, face);
  roll.used = true;
  if (index >= 0 && damageSelf(state, combat, playHazardDamage(combat, index, roll.dieId, face))) return;
  const unmultiplied = effectiveParts(face, roll.boost);
  const primaryPips = unmultiplied[0].value;
  const parts = equipmentPlayParts(face, roll);
  const guarded = combat.relicTurn ? combat.enemies.filter(enemy => enemy.guard > 0) : [];
  const rampageTargets = hasEffect(face, 'rampage') && (target.kind === 'all' || enemy)
    ? combat.enemies.filter(candidate => candidate.hp > 0 && (target.kind === 'all' || candidate === enemy)) : [];
  let burned = false;
  for (let repeat = 0; repeat < times; repeat++) {
    // The payload repeats on the chosen target. Costs and sequence history count the die once.
    const applied = target.kind === 'all' ? applyToAll(state, roll, parts) : applyParts(state, roll, parts, enemy, die);
    burned ||= applied;
    if (state.phase !== 'battle') return;
  }
  if (resolveEquipmentUse(state, roll, face, parts, enemy, die)) return;
  if (state.variant === 'pool') {
    const turn = combat.faceTurn ??= {};
    turn.lastTarget = target.id ?? target.kind;
    if (rampageTargets.some(candidate => candidate.hp === 0) && !hasEffect(face, 'exhaust') && !hasEffect(face, 'exert')) {
      roll.used = false;
    }
  }
  if (parts.some(part => part.kind === 'clearBurn')) combat.burn = 0;
  const frenzy = combat.frenzy;
  if (frenzy) {
    const spender = parts.find(part => part.kind === 'frenzySpend' || part.kind === 'frenzyAll');
    if (spender) combat.frenzy = frenzy - frenzyCost(spender, frenzy);
  }
  if (parts.some(part => part.kind === 'exhaust')) {
    (combat.exhausted ??= {})[slotKey(roll.dieId, roll.slot)] = combat.turn;
  }
  const pips = mainPips({ parts });
  afterRelicFace(state, roll.slot, pips, parts, guarded);
  combat.sequence = {
    pips: [...recentPips(combat).slice(-1), primaryPips],
    burnPlays: (combat.sequence?.burnPlays ?? 0) + Number(burned),
    lastBurn: burned,
  };
  combat.previous = pips;
  const growth = face.parts.find(part => part.kind === 'growth');
  if (growth) {
    const key = slotKey(roll.dieId, roll.slot);
    combat.grown[key] = (combat.grown[key] ?? 0) + growth.value;
  }
  if (index >= 0) {
    applySlotAfterUse(combat, index, roll, hazards);
    const next = combat.formation?.[index + 1];
    if (next && face.parts.some(part => part.kind === 'haste' && part.active)) next.hasted = true;
  }
}

function equipmentPlayParts(face: Face, roll: Roll): readonly Part[] {
  const parts = effectiveParts(face, roll.boost);
  const multiplier = Math.max(...parts.map(matchMultiplier));
  return multiplier === 1 ? parts : parts.map(part => PIPS.includes(part.kind) ? { ...part, value: part.value * multiplier } : part);
}

function equipmentTargetAllows(state: State, parts: readonly Part[], target: Enemy): boolean {
  const has = (kind: Part['kind']) => parts.some(part => part.kind === kind);
  if (has('picky') && target.hp !== mainPips({ parts })) return false;
  if (has('stun') && target.hp > state.hp) return false;
  const heavy = has('heavy');
  const eliminate = has('eliminate');
  if (!heavy && !eliminate) return true;
  return !state.combat!.enemies.some(enemy => enemy.hp > 0
    && ((heavy && enemy.hp > target.hp) || (eliminate && enemy.hp < target.hp)));
}

function equipmentTargetMultiplier(state: State, traits: readonly Part[], target?: Enemy, ally?: Roll): number {
  const has = (kind: Part['kind']) => traits.some(part => part.kind === kind);
  const hp = target ? target.hp : state.hp;
  const maxHp = target ? target.maxHp : state.maxHp;
  const guard = target ? target.guard : state.combat!.guard;
  const conditions = [
    has('engage') && hp === maxHp,
    has('terminalTarget') && hp === 1,
    has('wham') && guard > 0,
    has('pristine') && state.hp === state.maxHp,
    !!target && has('cruel') && target.hp * 2 <= target.maxHp,
    has('focus') && state.combat!.faceTurn?.lastTarget === (target?.id ?? ally?.dieId ?? 'self'),
    has('ego') && !target,
    !!target && has('duel') && state.combat!.intents.some(intent => intent.owner === target.id && intent.move === 'hit'),
    !!target && has('lowerHp') && target.hp < state.hp,
    !!target && has('higherHp') && target.hp > state.hp,
    !!target && has('sameHp') && target.hp === state.hp,
  ];
  return (has('treble') ? 3 : 2) ** conditions.filter(Boolean).length;
}

function cleanseEquipmentHazards(combat: Combat, dieId: string, value: number): void {
  combat.burn = Math.max(0, (combat.burn ?? 0) - value);
  if (combat.pain?.[dieId]) combat.pain[dieId] = Math.max(0, combat.pain[dieId] - value);
  const hazards = combat.faceHazards?.[dieId];
  if (!hazards) return;
  let petrified = value;
  let corrupted = value;
  for (const slot of SLOTS) {
    const hazard = hazards[slot];
    if (hazard?.kind === 'petrified' && petrified > 0) {
      delete hazards[slot];
      petrified--;
    } else if (hazard?.kind === 'corrupted' && corrupted > 0) {
      const cleared = Math.min(hazard.value, corrupted);
      corrupted -= cleared;
      if (cleared === hazard.value) delete hazards[slot];
      else hazards[slot] = { ...hazard, value: hazard.value - cleared };
    }
  }
}

function resolveEquipmentUse(state: State, roll: Roll, face: Face, parts: readonly Part[],
  enemy?: Enemy, allied?: Roll, automatic = false): boolean {
  if (state.variant !== 'pool') return false;
  const combat = state.combat!;
  const gear = combat.equipment ??= {};
  const pips = Math.max(0, pipPart({ ...face, parts })?.value ?? 0);
  if (!automatic) {
    const used = gear.usedThisTurn ??= [];
    if (!used.includes(roll.dieId)) used.push(roll.dieId);
    gear.previousKeywords = parts.filter(part => equipmentKeyword(part.kind)).map(({ kind, value, count }) =>
      ({ kind, value, ...(count === undefined ? {} : { count }) }));
    const maxUses = hasEffect(face, 'quadUse') ? 4 : hasEffect(face, 'doubleUse') ? 2 : 1;
    if (maxUses > 1 && !hasEffect(face, 'exhaust') && !hasEffect(face, 'exert')) {
      const uses = gear.uses ??= {};
      uses[roll.dieId] = (uses[roll.dieId] ?? 0) + 1;
      if (uses[roll.dieId] < maxUses) roll.used = false;
    }
  }
  if (hasEffect(face, 'rite')) for (const other of combat.rolls) {
    if (other.dieId !== roll.dieId) other.used = true;
  }
  if (hasEffect(face, 'cleanse') && pips) cleanseEquipmentHazards(combat, roll.dieId, pips);
  if (hasEffect(face, 'undergrowth') && !automatic) {
    const key = slotKey(roll.dieId, OPPOSITE[roll.slot]);
    combat.grown[key] = (combat.grown[key] ?? 0) + 1;
  }
  if (hasEffect(face, 'decay') && !automatic) {
    const key = slotKey(roll.dieId, roll.slot);
    combat.grown[key] = (combat.grown[key] ?? 0) - 1;
  }
  if (hasEffect(face, 'lead')) {
    const buffs = gear.lead ??= {};
    for (const other of state.dice) {
      if (other.id !== roll.dieId) buffs[other.id] = (buffs[other.id] ?? 0) + pips;
    }
  }
  if (hasEffect(face, 'duplicate')) {
    const duplicates = gear.duplicate ??= {};
    const original = equippedFaces(state, state.dice.find(die => die.id === roll.dieId)!, faceFor)[roll.slot];
    const copy = { ...original, parts: original.parts.filter(part => part.kind !== 'duplicate') };
    if (copy.target !== 'none') for (const other of state.dice) {
      if (other.id !== roll.dieId) duplicates[other.id] = copy;
    }
  }
  if (allied) {
    const boost = parts.find(part => part.kind === 'fightBoost');
    if (boost) {
      const buffs = gear.fightBoost ??= {};
      buffs[allied.dieId] = (buffs[allied.dieId] ?? 0) + pips;
    }
  }
  return hasEffect(face, 'gearPain') && damageSelf(state, combat, pips);
}

const AIMED = ['hit', 'seep', 'vulnerable', 'weak', 'burn', 'fullHealth', 'stun', 'inflictPain'];

/** An all-enemies face hits every living enemy; its self effects (block, exert...) apply once. */
function applyToAll(state: State, roll: Roll, parts: readonly Part[]): boolean {
  const aimed = parts.filter(part => AIMED.includes(part.kind));
  let burned = false;
  const targets = state.combat!.enemies.filter(enemy => enemy.hp > 0 && equipmentTargetAllows(state, parts, enemy));
  for (const enemy of targets) burned = applyParts(state, roll, aimed, enemy, undefined, parts) || burned;
  return applyParts(state, roll, parts.filter(part => !AIMED.includes(part.kind)), undefined, undefined, parts) || burned;
}

function damageAfterBlock(target: { guard: number }, damage: number): number {
  const blocked = Math.min(target.guard, damage);
  target.guard -= blocked;
  return damage - blocked;
}

function applyParts(state: State, roll: Roll, parts: readonly Part[], enemy: Enemy | undefined, die: Roll | undefined, traits = parts): boolean {
  const combat = state.combat!;
  const fullHealth = enemy && enemy.hp === enemy.maxHp && traits.some(part => part.kind === 'fullHealth');
  const multiplier = state.variant === 'pool' ? equipmentTargetMultiplier(state, traits, enemy, die) : 1;
  const fullHealthBonus = fullHealth ? (traits.some(part => part.kind === 'treble') ? 3 : 2) : 1;
  let burned = false;
  for (const part of linkFacePips(parts, pipPart({ target: 'none', parts: traits })?.value)) {
    const value = part.linkedPips ? part.value * multiplier * fullHealthBonus : part.value;
    if (part.kind === 'hit' && enemy) {
      const pips = part.value * multiplier * fullHealthBonus;
      // Vulnerable: +50% damage, rounded down.
      const damage = enemy.vulnerable > 0 ? Math.floor(pips * 1.5) : pips;
      for (let i = 0; i < (part.count ?? 1); i++) {
        enemy.hp = Math.max(0, enemy.hp - damageAfterBlock(enemy, damage));
      }
    } else if (part.kind === 'guard') {
      combat.guard += (part.linkedPips ? value : part.value * multiplier) + equipmentPassives(state).blockBonus;
    } else if (part.kind === 'rerollGain') {
      const rerolls = part.value * multiplier;
      if (combat.phase === 'roll') combat.rerolls += rerolls;
      else {
        const equipment = combat.equipment ??= {};
        equipment.carriedRerolls = (equipment.carriedRerolls ?? 0) + rerolls;
      }
    } else if (part.kind === 'heal') {
      state.hp = Math.min(state.maxHp, state.hp + part.value);
    } else if (part.kind === 'selfBurn' && part.value > 0) {
      combat.burn = (combat.burn ?? 0) + part.value;
      burned = true;
    } else if (part.kind === 'burn' && part.value > 0 && enemy && enemy.hp > 0) {
      enemy.burn = (enemy.burn ?? 0) + part.value;
      burned = true;
    } else if (part.kind === 'seep' && enemy && enemy.hp > 0) {
      enemy.seep += value;
    } else if (part.kind === 'vulnerable' && enemy && enemy.hp > 0) {
      enemy.vulnerable += value;
    } else if (part.kind === 'weak' && enemy && enemy.hp > 0) {
      enemy.weak += part.value;
    } else if (part.kind === 'exert') {
      combat.exerted[roll.dieId] = combat.turn + 1;
    } else if (part.kind === 'boost' && die) {
      die.boost += part.value;
    } else if (part.kind === 'ward') {
      combat.ward = Math.min(8, combat.ward + part.value);
    } else if (part.kind === 'stun' && enemy && enemy.hp > 0) {
      const turn = combat.faceTurn ??= {};
      (turn.stunned ??= []).push(enemy.id);
    } else if (part.kind === 'dodge') {
      (combat.faceTurn ??= {}).dodging = true;
    } else if (part.kind === 'selfHit') {
      if (damageSelf(state, combat, value * multiplier)) return burned;
    } else if (part.kind === 'purge') {
      cleanseEquipmentHazards(combat, roll.dieId, value * multiplier);
    } else if (part.kind === 'smith' && die) {
      const turn = combat.faceTurn ??= {};
      const smith = turn.smith ??= {};
      smith[die.dieId] = (smith[die.dieId] ?? 0) + value;
    } else if (part.kind === 'recharge' && die && die.used) {
      die.used = false;
      if (combat.equipment?.uses) delete combat.equipment.uses[die.dieId];
      const turn = combat.faceTurn ??= {};
      (turn.recharged ??= []).push(die.dieId);
    } else if (part.kind === 'repel') {
      const attackers = new Set(intentValues(combat).filter(intent => intent.active && intent.move === 'hit').map(intent => intent.owner));
      for (const attacker of combat.enemies) {
        if (attackers.has(attacker.id)) attacker.hp = Math.max(0, attacker.hp - damageAfterBlock(attacker, value));
      }
    } else if (part.kind === 'inflictPain' && enemy && enemy.hp > 0) {
      const pain = (combat.faceTurn ??= {}).enemyPain ??= {};
      pain[enemy.id] = (pain[enemy.id] ?? 0) + value;
    }
  }
  return burned;
}

export function actionPreview(state: State, dieId: string, target: Target): (Combat & { playerHp: number }) | null {
  if (!canPlay(state, dieId, target)) return null;
  const combat = structuredClone(state.combat!);
  const forecast = { ...state, combat };
  applyFace(forecast, combat.rolls.find(roll => roll.dieId === dieId)!, target);
  return Object.assign(combat, { playerHp: forecast.hp });
}

export function play(state: State, dieId: string, target: Target): boolean {
  if (!canPlay(state, dieId, target)) return false;
  const combat = state.combat!;
  applyFace(state, combat.rolls.find(roll => roll.dieId === dieId)!, target);
  finishIfCleared(state, combat);
  return true;
}

export function intentValues(combat: Combat): (Intent & { active: boolean; pain?: number })[] {
  const power = new Map(combat.enemies.map(enemy => [enemy.id, enemy.power]));
  const hp = new Map(combat.enemies.map(enemy => [enemy.id, enemy.hp]));
  const guard = new Map<string, number>(); // Enemy Block clears before enemies act.
  const turn = combat.faceTurn;
  const compass = compassTarget(combat);
  const weak = new Map(combat.enemies.map(enemy => [enemy.id, enemy.weak > 0 || enemy === compass]));
  return combat.intents.map(intent => {
    const health = hp.get(intent.owner) ?? 0;
    const eligible = health > 0 && !turn?.stunned?.includes(intent.owner);
    const pain = eligible ? turn?.enemyPain?.[intent.owner] ?? 0 : 0;
    const blocked = Math.min(guard.get(intent.owner) ?? 0, pain);
    if (pain) {
      hp.set(intent.owner, health - pain + blocked);
      guard.set(intent.owner, (guard.get(intent.owner) ?? 0) - blocked);
    }
    const active = eligible && (hp.get(intent.owner) ?? 0) > 0;
    const livePower = power.get(intent.owner) ?? 0;
    if (active && intent.move === 'power') power.set(intent.owner, Math.min(2, livePower + intent.value));
    if (active && intent.move === 'guard') guard.set(intent.owner, (guard.get(intent.owner) ?? 0) + intent.value);
    // Weak: -50% damage dealt, rounded down.
    const value = intent.move === 'hit'
      ? turn?.dodging ? 0 : Math.floor((intent.value + livePower) * (weak.get(intent.owner) ? .5 : 1)) : intent.value;
    return { ...intent, value, active, ...(pain ? { pain } : {}) };
  });
}

export function incoming(combat: Combat): number {
  return intentValues(combat).reduce((total, intent) => total + (intent.active && intent.move === 'hit' ? intent.value : 0), 0);
}

function damagePlayer(state: State, combat: Combat, damage: number, firstHit: boolean): boolean {
  if (firstHit && damage > 0 && combat.frenzy !== undefined) combat.frenzy++;
  const hpDamage = damageAfterBlock(combat, damage);
  state.hp = Math.max(0, state.hp - hpDamage);
  relicsOnHpDamage(state, hpDamage);
  if (state.hp > 0) return false;
  state.phase = 'defeat';
  return true;
}

function damageSelf(state: State, combat: Combat, amount: number): boolean {
  if (!amount) return false;
  const first = !combat.selfDamageTaken;
  if (combat.frenzy !== undefined) combat.selfDamageTaken = true;
  return damagePlayer(state, combat, amount, first);
}

export function endTurn(state: State): boolean {
  const combat = state.combat;
  const room = currentRoom(state);
  if (state.phase !== 'battle' || combat?.phase !== 'play' || room.type !== 'battle') return false;
  if (state.variant === 'pool') {
    for (const roll of combat.rolls) {
      if (roll.used || !hasEffect(rollFace(state, roll), 'mandatory') || !canPlay(state, roll.dieId, { kind: 'self' })) continue;
      play(state, roll.dieId, { kind: 'self' });
      if (state.phase !== 'battle') return true;
    }
  }
  endRelicTurn(state, combat);
  const burn = combat.burn ?? 0;
  if (burn > 0) {
    const lethal = damageSelf(state, combat, burn);
    combat.burn = burn - 1;
    if (lethal) return true;
  }
  for (const enemy of combat.enemies) enemy.guard = 0;
  let hitByEnemy = false;
  for (const intent of intentValues(combat)) {
    if (!intent.active && !intent.pain) continue;
    const enemy = combat.enemies.find(e => e.id === intent.owner)!;
    if (intent.pain) enemy.hp = Math.max(0, enemy.hp - damageAfterBlock(enemy, intent.pain));
    if (!intent.active || enemy.hp === 0) continue;
    if (intent.move === 'hit') {
      if (damagePlayer(state, combat, intent.value, !hitByEnemy)) return true;
      hitByEnemy ||= intent.value > 0;
    } else if (intent.move === 'guard') {
      enemy.guard += intent.value;
    } else if (intent.move === 'power') {
      enemy.power = Math.min(2, enemy.power + intent.value);
    }
    if (!combat.faceTurn?.dodging) for (const hazard of intentHazards(intent)) applyDirectHazard(combat, hazard);
  }
  for (const enemy of combat.enemies) {
    if (enemy.hp > 0 && enemy.burn) {
      enemy.hp = Math.max(0, enemy.hp - damageAfterBlock(enemy, enemy.burn));
      enemy.burn--;
    }
    enemy.hp = Math.max(0, enemy.hp - enemy.seep);
    enemy.seep = Math.max(0, enemy.seep - 1);
    enemy.vulnerable = Math.max(0, enemy.vulnerable - 1);
    enemy.weak = Math.max(0, enemy.weak - 1);
  }
  if (combat.enemies.every(enemy => enemy.hp <= 0)) finishFight(state);
  else {
    startTurn(state, room, combat);
    finishIfCleared(state, combat);
  }
  return true;
}

function isRewardItem(state: State, id: string): boolean {
  const character = ITEMS[id]?.rewardCharacter;
  return character === state.character || (state.variant === 'pool' && character === 'orden');
}

const rewardItemIds = (state: State) => Object.keys(ITEMS).filter(id => isRewardItem(state, id));
const ordinaryItems = (state: State) => rewardItemIds(state).filter(id => ITEMS[id].rarity !== 'rare');
const ordinaryRelics = (state: State) => Object.keys(RELICS).filter(id => isMarketRarity(RELICS[id].rarity) && !state.relics?.includes(id));

function isRareOffer(offer: Offer): boolean {
  return (offer.kind === 'item' && ITEMS[offer.id]?.rarity === 'rare')
    || (offer.kind === 'relic' && RELICS[offer.id]?.rarity === 'rare');
}

function itemOffers(state: State, count: number, rich = false): Offer[] {
  const remaining = ordinaryItems(state);
  const offers: Offer[] = [];
  while (offers.length < count && remaining.length) {
    const chance = pick(state, 100);
    const rarity = chance < (rich ? 100 : 35) ? 'uncommon' : 'common';
    const matching = remaining.filter(id => ITEMS[id].rarity === rarity);
    const available = matching.length ? matching : remaining;
    const id = available[pick(state, available.length)];
    offers.push({ kind: 'item', id });
    remaining.splice(remaining.indexOf(id), 1);
  }
  return offers;
}

const SHOP_PRICES = {
  common: { relic: 36, item: 21 },
  uncommon: { relic: 51, item: 30 },
};

function isMarketRarity(rarity: Rarity | 'starter'): rarity is keyof typeof SHOP_PRICES {
  return rarity === 'common' || rarity === 'uncommon';
}

function priceFor(kind: 'item' | 'relic', id: string): number {
  const rarity = (kind === 'item' ? ITEMS[id] : RELICS[id]).rarity;
  return isMarketRarity(rarity) ? SHOP_PRICES[rarity][kind] : 0;
}

function drawStock(state: State, pool: string[], catalogue: Record<string, { rarity: string }>, rarity: string): string | undefined {
  const matching = pool.filter(id => catalogue[id].rarity === rarity);
  const available = matching.length ? matching : pool;
  if (!available.length) return undefined;
  const id = available[pick(state, available.length)];
  pool.splice(pool.indexOf(id), 1);
  return id;
}

/** Preserve a saved visit and replace only rare offers the player had not taken yet. */
function replaceRareOffers(saved: State): State {
  const state = { ...saved };
  const shopping = currentRoom(state).type === 'shop';
  const unlisted = (ids: string[], kind: 'item' | 'relic') =>
    ids.filter(id => !saved.offers.some(offer => offer.kind === kind && offer.id === id));
  const items = unlisted(ordinaryItems(state), 'item');
  const relics = unlisted(ordinaryRelics(state), 'relic');
  state.offers = saved.offers.flatMap(offer => {
    if (offer.kind === 'item' && isRareOffer(offer)) {
      const id = drawStock(state, items, ITEMS, shopping ? 'common' : 'uncommon');
      return id ? [{ kind: 'item', id, ...(shopping ? { price: priceFor('item', id) } : {}) }] : [];
    }
    if (offer.kind === 'relic' && isRareOffer(offer)) {
      const id = drawStock(state, relics, RELICS, 'common');
      return id ? [{ kind: 'relic', id, price: priceFor('relic', id) }] : [];
    }
    return [offer];
  });
  return state;
}
const COPY_TIERS: readonly (readonly Slot[])[] = [['left'], ['center'], ['top', 'bottom'], ['right', 'far']];

function canCopy(die: Die, from: Slot, to: Slot): boolean {
  if (from === to) return false;
  const source = faceFor(die, from);
  const target = faceFor(die, to);
  return source.target !== 'none'
    && (source.target !== target.target || source.salvage !== target.salvage
      || JSON.stringify(source.parts) !== JSON.stringify(target.parts));
}

function faceCopyStock(state: State): FaceCopyOffer | undefined {
  const pairs = COPY_TIERS.flatMap((sources, index) => [-2, -1, 1, 2].flatMap(jumps =>
    sources.flatMap(from => (COPY_TIERS[index + jumps] ?? []).map(to => ({ from, to, jumps })))),
  ).filter(({ from, to }) => state.dice.some(die => canCopy(die, from, to)));
  if (!pairs.length) return undefined;
  const direction = pick(state, 10) < 9 ? 1 : -1;
  const jumps = pick(state, 4) < 3 ? 1 : 2;
  const preferred = pairs.filter(pair => Math.sign(pair.jumps) === direction);
  const matching = preferred.filter(pair => Math.abs(pair.jumps) === jumps);
  const available = matching.length ? matching : preferred.length ? preferred : pairs;
  const { from, to } = available[pick(state, available.length)];
  return { kind: 'faceCopy', from, to, price: 23 };
}

const SHOP_DIE_PRICE = 30;
const removalPrice = (removals: number) => 75 + 25 * removals;

function poolShopOffers(state: State): Offer[] {
  const removals = state.poolShop?.removals ?? 0;
  state.poolShop = { removals, stocked: true };
  const available = [...DISCOVERY_DICE];
  const dice: Offer[] = [];
  while (dice.length < 3 && available.length) {
    const [id] = available.splice(pick(state, available.length), 1);
    dice.push({ kind: 'add', id, price: SHOP_DIE_PRICE });
  }
  return [...dice, { kind: 'remove', price: removalPrice(removals) }];
}

function shopStock(state: State): Offer[] {
  const rarities = ['common', 'uncommon', 'common'];
  const relicPool = ordinaryRelics(state);
  const relics = rarities.flatMap(rarity => {
    const id = drawStock(state, relicPool, RELICS, rarity);
    return id ? [{ kind: 'relic' as const, id, price: priceFor('relic', id) }] : [];
  });
  if (state.variant === 'pool') return [...relics, ...poolShopOffers(state)];
  const itemPool = ordinaryItems(state);
  const items = rarities.flatMap(rarity => {
    const id = drawStock(state, itemPool, ITEMS, rarity);
    return id ? [{ kind: 'item' as const, id, price: priceFor('item', id) }] : [];
  });
  const copy = faceCopyStock(state);
  return [...relics, ...items, ...(copy ? [copy] : [])];
}

function discovery(state: State, exclude = ''): string {
  const preferred = state.variant === 'pool' ? DISCOVERY_DICE.filter(id => id !== exclude) : [];
  if (preferred.length) return preferred[pick(state, preferred.length)];
  const hero = CHARACTERS.find(c => c.id === state.character)!;
  const choices = [...new Set([...LEGACY_DISCOVERIES, ...hero.starterDice])].filter(id => id !== exclude);
  return choices[pick(state, choices.length)];
}

function workshopOffers(state: State): Offer[] {
  return [{ kind: 'transform', id: discovery(state) }, { kind: 'remove' }];
}

/** Gold ranges by encounter rank. */
export const GOLD_RANGE = { normal: [10, 20], elite: [25, 35], boss: [95, 105] } as const;

function diceOffers(state: State): Offer[] {
  const first = discovery(state);
  return [{ kind: 'add', id: first }, { kind: 'add', id: discovery(state, first) }];
}

function finishFight(state: State): void {
  const room = currentRoom(state);
  if (room.type !== 'battle') return;
  const [low, high] = GOLD_RANGE[room.rank];
  state.combatRewards = { gold: low + pick(state, high - low + 1) };
  if (state.variant === 'pool') {
    state.offers = diceOffers(state);
    if (room.rank === 'elite') {
      const owned = new Set(ownedEquipment(state));
      const available = Object.keys(EQUIPMENT).filter(id => !owned.has(id));
      if (available.length) state.combatRewards.equipment = available[pick(state, available.length)];
    }
  } else if (room.rank === 'boss') {
    const rareItems = rewardItemIds(state).filter(id => ITEMS[id].rarity === 'rare');
    state.offers = rareItems.length ? [{ kind: 'item', id: rareItems[pick(state, rareItems.length)] }] : [];
  } else {
    state.offers = itemOffers(state, 3, room.rank === 'elite');
  }
  if (room.rank === 'boss') {
    const relic = randomRelic(state, 'rare');
    if (relic) state.combatRewards.relic = relic;
    if (state.map && state.map.turn < BOSS_TURNS[2]) state.hp = state.maxHp;
  }
  state.phase = 'reward';
}

export function collectCombatReward(state: State, kind: keyof CombatRewards): boolean {
  const rewards = state.combatRewards;
  if (state.phase !== 'reward' || !rewards) return false;
  if (kind === 'gold') {
    if (!rewards.gold) return false;
    state.gold += rewards.gold;
    delete rewards.gold;
  } else if (kind === 'equipment') {
    const room = currentRoom(state);
    const id = rewards.equipment;
    if (state.variant !== 'pool' || room.type !== 'battle' || room.rank !== 'elite'
      || !id || !equipmentFor(id) || ownedEquipment(state).includes(id)) return false;
    const inventory = state.equipment ??= { owned: [], unread: false };
    inventory.owned.push(id);
    inventory.unread = true;
    delete rewards.equipment;
  } else {
    if (!rewards.relic || state.relics?.includes(rewards.relic)) return false;
    (state.relics ??= []).push(rewards.relic);
    delete rewards.relic;
  }
  return true;
}

export function skipCombatChoice(state: State): boolean {
  if (state.phase !== 'reward' || !state.combatRewards || !state.offers.length) return false;
  state.offers = [];
  return true;
}

export function offerTargets(state: State, offer: Offer): Die[] {
  if (offer.kind === 'item') return state.dice.filter(die => state.variant === 'fixed' || !die.item);
  if (offer.kind === 'faceCopy') return state.dice.filter(die => canCopy(die, offer.from, offer.to));
  if (offer.kind === 'remove') return state.dice.length > 5 ? state.dice : [];
  if (offer.kind === 'transform') return state.dice.filter(die => die.template !== offer.id);
  if (offer.kind === 'upgrade') return state.dice.filter(die => SLOTS.some(slot => previewUpgrade(die, slot, offer)));
  return [];
}

export interface UpgradeTarget { dieId: string; slot: Slot }

/** The face the upgrade would produce on that slot, or null when the keyword does not fit it. */
export function previewUpgrade(die: Die, slot: Slot, offer: Offer): Face | null {
  if (offer.kind !== 'upgrade') return null;
  return addKeywordToFace(faceFor(die, slot), offer.keyword, offer.x) ?? null;
}

export function upgradeTargets(state: State, offer: Offer): UpgradeTarget[] {
  return state.dice.flatMap(die => SLOTS.filter(slot => previewUpgrade(die, slot, offer)).map(slot => ({ dieId: die.id, slot })));
}

export function previewDie(state: State, offer: Offer, die: Die): Die | null {
  if (!offerTargets(state, offer).includes(die)) return null;
  if (offer.kind === 'transform') return { ...die, template: offer.id };
  if (offer.kind !== 'item' && offer.kind !== 'faceCopy') return null;
  const imprints = { ...die.imprints };
  const upgrades: NonNullable<Die['upgrades']> = { ...die.upgrades };
  const copies = { ...die.copies };
  if (offer.kind === 'faceCopy') {
    copies[offer.to] = snapshotFace(die, offer.from);
    delete imprints[offer.to];
    delete upgrades[offer.to];
    return { ...die, imprints, upgrades, copies };
  }
  for (const slot of SLOTS) {
    if (!ITEMS[offer.id].edits[slot]) continue;
    imprints[slot] = offer.id;
    delete upgrades[slot]; // a replaced face loses the upgrades it had
    delete copies[slot];
  }
  return { ...die, imprints, upgrades, ...(die.copies ? { copies } : {}), item: state.variant === 'pool' ? offer.id : undefined };
}

function randomRelic(state: State, rarity: Rarity): string | undefined {
  const ids = Object.keys(RELICS).filter(id => RELICS[id].rarity === rarity && !state.relics?.includes(id));
  return ids.length ? ids[pick(state, ids.length)] : undefined;
}

function prepareEventOffer(state: State, choice: EventChoice): Offer | undefined {
  const effect = choice.effect;
  switch (effect.kind) {
    case 'heal': return { kind: 'restore', amount: effect.amount };
    case 'gold': return { kind: 'gold', amount: effect.amount };
    case 'upgrade': return { kind: 'upgrade', ...CAMP_UPGRADES[pick(state, CAMP_UPGRADES.length)] };
    case 'copy': {
      const copy = faceCopyStock(state);
      return copy && { ...copy, price: 0 };
    }
    case 'item': {
      const ids = rewardItemIds(state).filter(id => ITEMS[id].rarity === effect.rarity);
      return ids.length ? { kind: 'item', id: ids[pick(state, ids.length)] } : undefined;
    }
    case 'relic': {
      const id = randomRelic(state, effect.rarity);
      return id ? { kind: 'relic', id, price: 0 } : undefined;
    }
  }
}

export function eventChoiceFor(state: State, index: number): EventChoice | undefined {
  const active = state.map?.active;
  return active?.kind === 'event' ? EVENTS[active.id].choices[active.choiceIndexes[index]] : undefined;
}

export function canTakeEventOffer(state: State, index: number): boolean {
  const choice = eventChoiceFor(state, index);
  const offer = state.offers[index];
  if (!choice || !offer || (choice.gold ?? 0) > state.gold || (choice.hp ?? 0) >= state.hp) return false;
  if (offer.kind === 'item' || offer.kind === 'faceCopy' || offer.kind === 'upgrade') return offerTargets(state, offer).length > 0;
  return offer.kind !== 'relic' || !state.relics?.includes(offer.id);
}

export function chooseOffer(state: State, index: number, dieId?: string, slot?: Slot): boolean {
  if (state.phase !== 'reward') return false;
  const offer = state.offers[index];
  const room = currentRoom(state);
  const bossReward = room.type === 'battle' && room.rank === 'boss';
  if (!offer || (isRareOffer(offer) && !(bossReward && state.combatRewards))) return false;
  if (state.combatRewards) {
    if (room.type !== 'battle' || offer.kind !== (state.variant === 'pool' ? 'add' : 'item')
      || !applyReward(state, offer, dieId, slot)) return false;
    return skipCombatChoice(state);
  }
  if (room.type === 'shop') return buyOffer(state, index, offer, dieId);
  if (state.variant === 'pool' && room.type === 'camp' && offer.kind !== 'heal') return false;
  const event = eventChoiceFor(state, index);
  if (event && !canTakeEventOffer(state, index)) return false;
  if (!event && (offer.kind === 'gold' || offer.kind === 'restore' || offer.kind === 'relic' || offer.kind === 'faceCopy')) return false;
  if (!applyReward(state, offer, dieId, slot)) return false;
  if (event) {
    state.hp -= event.hp ?? 0;
    state.gold -= event.gold ?? 0;
  }
  return advance(state);
}

function applyReward(state: State, offer: Offer, dieId?: string, slot?: Slot): boolean {
  if (offer.kind === 'gold') {
    state.gold += offer.amount;
  } else if (offer.kind === 'restore') {
    state.hp = Math.min(state.maxHp, state.hp + offer.amount);
  } else if (offer.kind === 'relic') {
    (state.relics ??= []).push(offer.id);
  } else if (offer.kind === 'heal') {
    state.hp = Math.min(state.maxHp, state.hp + CAMP_HEAL);
  } else if (offer.kind === 'add') {
    state.dice.push(newDie(offer.id, state.nextDie++));
  } else if (offer.kind === 'upgrade') {
    const die = state.dice.find(d => d.id === dieId);
    if (!die || !slot || !previewUpgrade(die, slot, offer)) return false;
    die.upgrades ??= {};
    (die.upgrades[slot] ??= []).push({ keyword: offer.keyword, ...(offer.x !== undefined ? { x: offer.x } : {}) });
  } else {
    const die = offerTargets(state, offer).find(die => die.id === dieId);
    if (!die) return false;
    const replace = state.dice.indexOf(die);
    if (offer.kind === 'remove') state.dice.splice(replace, 1);
    else state.dice[replace] = previewDie(state, offer, die)!;
  }
  return true;
}

function buyOffer(state: State, index: number, offer: Offer, dieId?: string): boolean {
  if (!('price' in offer) || offer.price === undefined || !Number.isInteger(offer.price)
    || offer.price <= 0 || offer.price > state.gold) return false;
  if (offer.kind === 'relic') {
    if (!RELICS[offer.id] || RELICS[offer.id].rarity === 'starter' || state.relics?.includes(offer.id)) return false;
    (state.relics ??= []).push(offer.id);
  } else if (offer.kind === 'add' || offer.kind === 'remove') {
    const shop = state.poolShop;
    if (state.variant !== 'pool' || !shop?.stocked) return false;
    if (offer.kind === 'add' ? !DICE[offer.id] || offer.price !== SHOP_DIE_PRICE
      : offer.price !== removalPrice(shop.removals)) return false;
    if (!applyReward(state, offer, dieId)) return false;
    if (offer.kind === 'remove') shop.removals++;
  } else {
    if (state.variant === 'pool' || (offer.kind === 'item' && !isRewardItem(state, offer.id))) return false;
    const dieIndex = state.dice.findIndex(die => die.id === dieId);
    if (dieIndex < 0) return false;
    const result = previewDie(state, offer, state.dice[dieIndex]);
    if (!result) return false;
    state.dice[dieIndex] = result;
  }
  state.gold -= offer.price;
  state.offers.splice(index, 1);
  return true;
}

export function advance(state: State): boolean {
  if (state.phase !== 'reward') return false;
  if (state.poolShop) delete state.poolShop.stocked;
  if (state.combatRewards) {
    delete state.combatRewards;
    const room = currentRoom(state);
    if (room.type === 'battle' && room.rank === 'boss'
      && (state.map ? state.map.turn === BOSS_TURNS[2] : state.room === ROOMS.length - 1)) {
      state.phase = 'victory';
      state.offers = [];
      return true;
    }
  }
  if (state.map) {
    state.phase = 'map';
    state.map.active = null;
    state.combat = null;
    state.offers = [];
    delete state.bossSpoils;
    revealTreasureWave(state.map);
    return true;
  }
  if (state.room + 1 >= ROOMS.length) return false;
  state.room++;
  enterRoom(state);
  return true;
}


import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DICE, DISCOVERY_DICE, POOL_STARTER_DICE, ROOMS } from '../src/content.ts';
import { actionPreview, advance, canPlay, chooseOffer, commitRoll, endTurn, incoming, newLinearRun, play, reroll, restoreSave, rollFace, setHold } from '../src/game.ts';
import { SLOTS } from '../src/model.ts';
import type { Slot } from '../src/model.ts';
import { POOL_DISCOVERY_PROFILES, POOL_NET } from '../src/pool-dice.ts';
import { POOL_DICE_TOLERANCE, poolFaceScore } from '../scripts/pool-dice-value.ts';

const template = (id: string) => 'die_pool_kit_' + id;
function fight(...profiles: [string, Slot][]) {
  const state = newLinearRun('pool', 231);
  const combat = state.combat!;
  profiles.forEach(([kit, slot], index) => {
    const roll = combat.rolls[index];
    assert(DICE[template(kit)]);
    state.dice.find(die => die.id === roll.dieId)!.template = template(kit);
    roll.slot = slot;
  });
  return { state, combat, ids: combat.rolls.map(roll => roll.dieId), enemy: combat.enemies[0] };
}

test('Pool discoveries are complete eligible six-face profiles within the starter-relative score tolerance', () => {
  assert.equal(POOL_STARTER_DICE.length, 10);
  for (const id of new Set(POOL_STARTER_DICE)) {
    assert.deepEqual(POOL_NET.map(slot => poolFaceScore(DICE[id].faces[slot])), [4, 3, 2, 2, 1, 0]);
  }
  assert.equal(DISCOVERY_DICE.length, 41);
  for (const [index, profile] of POOL_DISCOVERY_PROFILES.entries()) {
    assert.equal(profile.id, DISCOVERY_DICE[index]);
    assert.equal(profile.faces.length, 6);
    const points = Object.values(DICE[profile.id].faces).reduce((sum, face) => sum + poolFaceScore(face), 0);
    assert(Math.abs(points - 24) <= POOL_DICE_TOLERANCE + 1e-6, profile.id);
  }
});

test('older Pool battles migrate two base rerolls while preserving the old bag, equipped item and spent rolls', () => {
  const old = newLinearRun('pool', 20);
  old.dice.splice(5);
  old.nextDie = 5;
  old.phase = 'reward';
  old.room = -1;
  assert(advance(old));
  old.equipment = { owned: ['center-stamp'], unread: true };
  old.dice[0].equipment = ['center-stamp', null];
  old.dice[1].template = 'die_pool_breakwater';
  old.combat!.rerolls = 3; // Three base, plus two bonuses, minus two already spent.
  delete old.combat!.baseRerolls;
  assert(setHold(old, old.combat!.rolls[0].dieId, true));
  const migrated = restoreSave(structuredClone(old), 'pool', true)!;
  assert.equal(migrated.combat!.baseRerolls, 2);
  assert.equal(migrated.combat!.rerolls, 2);
  assert.deepEqual(migrated.combat!.rolls, old.combat!.rolls);
  assert.deepEqual(migrated.dice, old.dice);
  assert.deepEqual(migrated.equipment, old.equipment);
  assert.deepEqual(restoreSave(structuredClone(migrated), 'pool', true), migrated);
});

test('old Pool shop and reward offers remain claimable while fresh offers use the new catalogue', () => {
  const { state } = fight();
  const shopIndex = ROOMS.findIndex(room => room.type === 'shop');
  state.phase = 'reward';
  state.room = shopIndex - 1;
  assert(advance(state));
  const stock = state.offers.filter(offer => offer.kind === 'add');
  assert.equal(stock.length, 3);
  assert(stock.every(offer => DISCOVERY_DICE.includes(offer.id)));
  const index = state.offers.findIndex(offer => offer.kind === 'add');
  state.offers[index] = { ...stock[0], id: 'die_pool_hook' };
  state.gold = 30;
  const oldShop = restoreSave(structuredClone(state), 'pool', true)!;
  assert(chooseOffer(oldShop, index));
  assert.equal(oldShop.dice.at(-1)?.template, 'die_pool_hook');

  state.phase = 'reward';
  state.room = 0;
  delete state.poolShop;
  state.combatRewards = { gold: 10 };
  state.offers = [{ kind: 'add', id: 'die_pool_torch' }];
  const oldReward = restoreSave(structuredClone(state), 'pool', true)!;
  assert(chooseOffer(oldReward, 0));
  assert.equal(oldReward.dice.at(-1)?.template, 'die_pool_torch');
});

test('unequipped Stun and Dodge update attack previews and resolve to the same incoming damage', () => {
  const { state, combat, ids, enemy } = fight(['gate_ram', 'right'], ['fume_vial', 'center']);
  const other = combat.enemies[1];
  combat.intents = [{ owner: enemy.id, move: 'hit', value: 4 }, { owner: other.id, move: 'hit', value: 2 }];
  const hp = state.hp;
  other.hp = hp + 1;
  assert(commitRoll(state));
  const target = { kind: 'enemy', id: enemy.id } as const;
  assert(!canPlay(state, ids[0], { kind: 'enemy', id: other.id }));
  assert.equal(incoming(combat), 6);
  const preview = actionPreview(state, ids[0], target)!;
  assert.equal(incoming(preview), 2);
  assert(play(state, ids[0], target));
  assert.equal(incoming(combat), 2);
  assert(play(state, ids[1], { kind: 'self' }));
  assert.equal(incoming(combat), 0);
  assert(endTurn(state));
  assert.equal(state.hp, hp);
  assert.equal(combat.faceTurn, undefined);
});

test('Rampage, four uses and Recharge work on native dice without equipment', () => {
  const { state, combat, ids, enemy } = fight(['kiln_fist', 'top'], ['hidden_mechanism', 'center'], ['muster_bell', 'left']);
  const other = combat.enemies[1];
  enemy.hp = 1;
  other.hp = 100;
  assert(commitRoll(state));
  assert(play(state, ids[0], { kind: 'enemy', id: enemy.id }));
  assert(!combat.rolls[0].used);
  assert(play(state, ids[0], { kind: 'enemy', id: other.id }));
  assert(combat.rolls[0].used);
  const target = { kind: 'enemy', id: other.id } as const;
  for (let i = 0; i < 4; i++) assert(play(state, ids[1], target));
  assert(!play(state, ids[1], target));
  assert(play(state, ids[2], { kind: 'die', id: ids[1] }));
  assert(!combat.rolls[1].used);
  assert(play(state, ids[1], target));
});

test('Inflicted Pain can cancel an attack in the forecast, and a mandatory face resolves before enemies', () => {
  const { state, combat, ids, enemy } = fight(['hidden_mechanism', 'left'], ['kindling', 'top']);
  const amount = rollFace(state, combat.rolls[0]).parts[0].value;
  enemy.hp = amount + 1;
  combat.intents = [{ owner: enemy.id, move: 'hit', value: 8 }];
  assert(commitRoll(state));
  const target = { kind: 'enemy', id: enemy.id } as const;
  assert.equal(incoming(actionPreview(state, ids[0], target)!), 0);
  assert(play(state, ids[0], target));
  assert.equal(incoming(combat), 0);
  const hp = state.hp;
  assert(endTurn(state));
  assert.equal(enemy.hp, 0);
  assert.equal(state.hp, hp - 3);
});

test('a native self-damage Cantrip lands as an ordinary roll and damages the player', () => {
  const { state, combat } = fight(['tumbling_knives', 'right']);
  const roll = combat.rolls[0];
  const native = state.dice.find(die => die.id === roll.dieId)!;
  const slot = SLOTS.find(slot => DICE[native.template].faces[slot].parts.some(part => part.kind === 'selfHit'))!;
  assert(slot);
  for (const unrolled of combat.rolls.slice(1)) assert(setHold(state, unrolled.dieId, true));
  const index = SLOTS.indexOf(slot);
  let seed = 0;
  while (Math.floor(((Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296 * SLOTS.length) !== index) seed++;
  state.combatRng = seed;
  const hp = state.hp;
  assert(reroll(state));
  assert.equal(roll.slot, slot);
  assert(state.hp < hp);
  assert(combat.events.some(event => event.includes('self damage')));
});

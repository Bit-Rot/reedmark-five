
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DICE, DISCOVERY_DICE, POOL_STARTER_DICE, ROOMS } from '../src/content.ts';
import { actionPreview, advance, canPlay, chooseOffer, collectCombatReward, commitRoll, endTurn, faceFor, facesFor, newLinearRun, play, reroll, restoreSave, rollFace, willReroll } from '../src/game.ts';
import { SLOTS } from '../src/model.ts';
import type { State } from '../src/model.ts';
import { EQUIPMENT } from '../src/pool-equipment-data.ts';
import { equipmentPassives, hasEffect, looseEquipment, markEquipmentSeen, moveEquipment, reorderBag } from '../src/pool-equipment.ts';

const elite = ROOMS.findIndex(room => room.type === 'battle' && room.rank === 'elite');
const shop = ROOMS.findIndex(room => room.type === 'shop');
const equipmentIds = Object.keys(EQUIPMENT);

function enter(state: State, room: number): void {
  state.room = room - 1;
  state.phase = 'reward';
  delete state.combatRewards;
  assert(advance(state));
}

function win(state: State): void {
  assert(commitRoll(state));
  for (const enemy of state.combat!.enemies) enemy.hp = 0;
  assert(endTurn(state));
  assert.equal(state.phase, 'reward');
}

function fiveDieRun(seed: number): State {
  const state = newLinearRun('pool', seed);
  state.dice.splice(5);
  state.nextDie = 5;
  enter(state, 0);
  return state;
}

function inventory(state: State, ...ids: string[]): void {
  state.equipment = { owned: ids, unread: false };
}

test('the catalogue has unique entries, valid face operations, and no removed mechanics', () => {
  assert.equal(new Set(Object.values(EQUIPMENT).map(item => item.source)).size, equipmentIds.length);
  assert.equal(new Set(Object.values(EQUIPMENT).map(item => item.name)).size, equipmentIds.length);
  assert.equal(equipmentIds.length, 77);
  const state = newLinearRun('pool', 123);
  win(state);
  inventory(state, ...equipmentIds);
  const die = state.dice[0];
  for (const [id, item] of Object.entries(EQUIPMENT)) {
    assert(item.description.length > 6 && item.edits.length > 0, id);
    assert([2, 3, 4, 5].includes(item.tier));
    for (const edit of item.edits) {
      assert(edit.slots?.every(slot => SLOTS.includes(slot)) ?? true);
      if (edit.kind === 'replace') assert(edit.faces.length > 0, id);
    }
    assert(moveEquipment(state, id, { dieId: die.id, slot: 0 }));
    const faces = facesFor(die, state);
    for (const face of Object.values(faces)) {
      assert(face.parts.length > 0 && face.parts.every(part => Number.isFinite(part.value) && part.value >= 0), id);
      assert(!hasEffect(face, 'heal'), id);
    }
  }
  for (const id of [...POOL_STARTER_DICE, ...DISCOVERY_DICE]) {
    assert(Object.values(DICE[id].faces).every(face => !hasEffect(face, 'heal')), id);
  }
});

test('elite equipment is a separate seeded reward, owned items are excluded, and old saves restore', () => {
  const initial = newLinearRun('pool', 122);
  assert(restoreSave(JSON.parse(JSON.stringify(initial)), 'pool', true));
  win(initial);
  assert.equal(initial.combatRewards?.equipment, undefined);
  enter(initial, elite);
  const twin = structuredClone(initial);
  win(initial);
  win(twin);
  const id = initial.combatRewards?.equipment;
  assert(id && EQUIPMENT[id]);
  assert.deepEqual(twin.combatRewards, initial.combatRewards);
  assert(initial.combatRewards?.gold && initial.offers.every(offer => offer.kind === 'add'));
  const restored = restoreSave(JSON.parse(JSON.stringify(initial)), 'pool', true)!;
  assert.equal(restored.combatRewards?.equipment, id);
  assert(collectCombatReward(restored, 'equipment'));
  assert(!collectCombatReward(restored, 'equipment'));
  assert.deepEqual(restored.equipment, { owned: [id], unread: true });
  assert(restoreSave(JSON.parse(JSON.stringify(restored)), 'pool', true)?.equipment?.unread);
  assert(markEquipmentSeen(restored));
  assert(!markEquipmentSeen(restored));

  inventory(restored, ...equipmentIds.filter(candidate => candidate !== id));
  assert(moveEquipment(restored, restored.equipment!.owned[0], { dieId: 'd0', slot: 0 }));
  enter(restored, elite);
  win(restored);
  assert.equal(restored.combatRewards?.equipment, id);
  assert(collectCombatReward(restored, 'equipment'));
  enter(restored, elite);
  win(restored);
  assert.equal(restored.combatRewards?.equipment, undefined);
  assert(restored.combatRewards?.gold && restored.offers.length === 2);

  const fixed = newLinearRun('fixed', 122);
  enter(fixed, elite);
  win(fixed);
  assert.equal(fixed.combatRewards?.equipment, undefined);
  assert(fixed.offers.every(offer => offer.kind === 'item'));
});

test('slots are ordered, swapping and removal are reversible, and neighboring dice wrap', () => {
  const state = newLinearRun('pool', 20);
  win(state);
  inventory(state, 'center-stamp', 'gate-slab', 'upper-template', 'keen-file');
  const [die, other] = state.dice;
  const last = state.dice.at(-1)!;
  assert.notDeepEqual(faceFor(last, 'center'), faceFor(die, 'center'));
  assert(moveEquipment(state, 'upper-template', { dieId: die.id, slot: 0 }));
  assert.deepEqual(facesFor(die, state).center, faceFor(last, 'center'));
  assert(reorderBag(state, die.id, 1));
  assert.deepEqual(facesFor(die, state).center, faceFor(other, 'center'));
  assert(moveEquipment(state, 'gate-slab', { dieId: other.id, slot: 0 }));
  assert.deepEqual(facesFor(die, state).center, faceFor(other, 'center'));
  assert(moveEquipment(state, 'gate-slab', { dieId: die.id, slot: 0 }));
  assert.deepEqual(other.equipment, ['upper-template', null]);
  assert(moveEquipment(state, 'center-stamp', { dieId: die.id, slot: 1 }));
  assert.equal(facesFor(die, state).left.parts[0].value, 10);
  assert(moveEquipment(state, 'gate-slab', { dieId: die.id, slot: 1 }));
  assert.deepEqual(facesFor(die, state).left, faceFor(die, 'center'));
  assert(moveEquipment(state, 'keen-file', { dieId: die.id, slot: 1 }));
  assert(looseEquipment(state).includes('gate-slab'));
  assert(moveEquipment(state, 'center-stamp'));
  assert(moveEquipment(state, 'keen-file'));
  assert.deepEqual(facesFor(die, state).left, faceFor(die, 'left'));
  enter(state, shop);
  state.gold = 150;
  assert(chooseOffer(state, state.offers.findIndex(offer => offer.kind === 'add')));
  assert(chooseOffer(state, state.offers.findIndex(offer => offer.kind === 'remove'), other.id));
  assert(looseEquipment(state).includes('upper-template'));
  assert.deepEqual(restoreSave(JSON.parse(JSON.stringify(state)), 'pool', true), state);
  assert.equal(newLinearRun('pool', 20).equipment, undefined);
});

test('the combat lock is enforced and Sticky rerolls neither change nor activate held faces', () => {
  const state = fiveDieRun(20);
  win(state);
  inventory(state, 'ratchet-wheel', 'spring-needles');
  assert(moveEquipment(state, 'ratchet-wheel', { dieId: 'd0', slot: 0 }));
  // Slot order protects Sticky from the replacement by putting the needles first.
  assert(moveEquipment(state, 'spring-needles', { dieId: 'd0', slot: 0 }));
  assert(moveEquipment(state, 'ratchet-wheel', { dieId: 'd0', slot: 1 }));
  assert.equal(equipmentPassives(state).extraRerolls, 1);
  enter(state, elite);
  const persistent = state.combat!.rolls.find(roll => roll.dieId === 'd0')!;
  persistent.slot = 'top';
  assert.equal(state.combat!.rerolls, 3);
  assert(hasEffect(rollFace(state, persistent), 'cantrip'));
  assert(!willReroll(state, persistent));
  assert(!moveEquipment(state, 'ratchet-wheel'));
  assert(!reorderBag(state, 'd0', 1));
  assert(reroll(state));
  assert.equal(persistent.slot, 'top');
  assert.equal(state.combat!.events.length, 0);
  for (const roll of state.combat!.rolls) if (roll !== persistent) roll.held = true;
  assert(!reroll(state));
  assert.equal(state.combat!.rerolls, 2);
  for (const roll of state.combat!.rolls) roll.held = false;
  assert(commitRoll(state));
  assert(!moveEquipment(state, 'spring-needles'));
  assert(!reorderBag(state, 'd0', 1));
});

test('Cleave preview and play affect every living enemy and leave a dead enemy alone', () => {
  const state = newLinearRun('pool', 221);
  win(state);
  inventory(state, 'scattershot');
  assert(moveEquipment(state, 'scattershot', { dieId: 'd0', slot: 0 }));
  enter(state, 0);
  const combat = state.combat!;
  const die = combat.rolls.find(roll => roll.dieId === 'd0')!;
  die.slot = 'right';
  assert.equal(rollFace(state, die).target, 'all');
  assert(combat.enemies.length > 1);
  combat.enemies[0].hp = 0;
  const hp = combat.enemies.map(enemy => enemy.hp);
  assert(commitRoll(state));
  const target = { kind: 'all' } as const;
  const preview = actionPreview(state, die.dieId, target)!;
  assert.deepEqual(combat.enemies.map(enemy => enemy.hp), hp);
  assert(play(state, die.dieId, target));
  const expected = hp.map(value => Math.max(0, value - 1));
  assert.deepEqual(preview.enemies.map(enemy => enemy.hp), expected);
  assert.deepEqual(combat.enemies.map(enemy => enemy.hp), expected);
});

test('new action hooks spend dice, carry Block, and grant an extra use without firing the roll again', () => {
  const state = fiveDieRun(511);
  win(state);
  inventory(state, 'sleeve-blade', 'interlocking-scales', 'levy-cup');
  assert(moveEquipment(state, 'sleeve-blade', { dieId: 'd0', slot: 0 }));
  assert(moveEquipment(state, 'interlocking-scales', { dieId: 'd1', slot: 0 }));
  assert(moveEquipment(state, 'levy-cup', { dieId: 'd1', slot: 1 }));
  enter(state, 0);
  const combat = state.combat!;
  combat.rolls.find(roll => roll.dieId === 'd0')!.slot = 'far';
  combat.rolls.find(roll => roll.dieId === 'd1')!.slot = 'center';
  const target = { kind: 'enemy', id: combat.enemies[0].id } as const;
  assert(commitRoll(state));
  assert(play(state, 'd0', target));
  assert(canPlay(state, 'd0', target));
  assert(play(state, 'd0', target));
  assert(!canPlay(state, 'd0', target));
  const before = combat.enemies[0].hp;
  assert(play(state, 'd1', target));
  assert.equal(combat.enemies[0].hp, Math.max(0, before - 7));
  assert(combat.rolls.every(roll => roll.used));
  combat.guard = 17;
  combat.intents = [];
  assert(endTurn(state));
  assert.equal(combat.guard, 17);
});

test('borrowed equipment follows bag order without copying ownership and respects Stasis', () => {
  const state = newLinearRun('pool', 89);
  win(state);
  inventory(state, 'resonant-prism', 'rime-case', 'outer-mold', 'garrison-kit');
  assert(moveEquipment(state, 'rime-case', { dieId: 'd0', slot: 0 }));
  assert(moveEquipment(state, 'resonant-prism', { dieId: 'd0', slot: 1 }));
  assert(moveEquipment(state, 'outer-mold', { dieId: 'd1', slot: 0 }));
  assert(moveEquipment(state, 'garrison-kit', { dieId: 'd2', slot: 0 }));
  const die = state.dice[0];
  assert.equal(facesFor(die, state).top.target, faceFor(die, 'top').target);
  assert(moveEquipment(state, 'rime-case'));
  assert.equal(facesFor(die, state).top.parts[0].value, 2);
  assert(reorderBag(state, 'd2', -1));
  assert.equal(facesFor(die, state).top.target, 'none');
  assert.deepEqual(looseEquipment(state), ['rime-case']);
});

test('target modifiers, Pain and equipment previews resolve the same outcomes', () => {
  const state = fiveDieRun(121);
  win(state);
  inventory(state, 'barbed-setting', 'duelist-trigger');
  assert(moveEquipment(state, 'barbed-setting', { dieId: 'd0', slot: 0 }));
  assert(moveEquipment(state, 'duelist-trigger', { dieId: 'd0', slot: 1 }));
  enter(state, 0);
  const combat = state.combat!;
  const roll = combat.rolls.find(roll => roll.dieId === 'd0')!;
  roll.slot = 'left';
  const enemy = combat.enemies[0];
  enemy.hp = enemy.maxHp = 30;
  combat.intents = [{ owner: enemy.id, move: 'hit', value: 2 }];
  const pips = rollFace(state, roll).parts[0].value;
  const hp = state.hp;
  combat.guard = 2;
  assert(commitRoll(state));
  const target = { kind: 'enemy', id: enemy.id } as const;
  const preview = actionPreview(state, roll.dieId, target)!;
  assert.equal(preview.enemies[0].hp, 30 - pips * 2);
  assert.equal(preview.playerHp, hp - (pips - 2));
  assert(play(state, roll.dieId, target));
  assert.equal(combat.enemies[0].hp, preview.enemies[0].hp);
  assert.equal(combat.guard, preview.guard);
  assert.equal(state.hp, preview.playerHp);
});

test('a manual reroll effect saves its reroll for the next turn', () => {
  const state = fiveDieRun(12);
  win(state);
  inventory(state, 'eccentric-coil');
  assert(moveEquipment(state, 'eccentric-coil', { dieId: 'd0', slot: 0 }));
  enter(state, 0);
  const combat = state.combat!;
  combat.rolls.find(roll => roll.dieId === 'd0')!.slot = 'center';
  const current = combat.rerolls;
  assert(commitRoll(state));
  assert(play(state, 'd0', { kind: 'self' }));
  assert.equal(combat.rerolls, current);
  assert.equal(combat.equipment?.carriedRerolls, 1);
  combat.intents = [];
  assert(endTurn(state));
  assert.equal(combat.equipment?.carriedRerolls, undefined);
  const activated = combat.rolls.some(roll => roll.dieId === 'd0' && roll.slot === 'center');
  assert.equal(combat.rerolls, 3 + Number(activated));
});

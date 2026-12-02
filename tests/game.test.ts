import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DATA, DICE, DISCOVERY_DICE, ITEMS, RELICS, ROOMS } from '../src/content.ts';
import { actionPreview, advance, canPlay, chooseOffer, collectCombatReward, commitRoll, endTurn, faceFor, facesFor, incoming, newLinearRun as newRun, newRun as newCampaignRun, offerTargets, play, reroll, restoreSave, setHold } from '../src/game.ts';

test('fixed rolls five, holds through two rerolls, and commits once', () => {
  const s = newRun('fixed', 231);
  const c = s.combat!;
  assert.equal(s.dice.length, 5);
  assert.equal(c.intents.length, 5);
  const first = c.rolls[0];
  const slot = first.slot;
  assert(setHold(s, first.dieId, true));
  assert(reroll(s));
  assert(reroll(s));
  assert.equal(first.slot, slot);
  assert.equal(reroll(s), false);
  assert(commitRoll(s));
  assert(c.rolls.every(roll => roll.held));
  assert.equal(setHold(s, first.dieId, false), false);
  assert.equal(commitRoll(s), false);
});

test('Dice Pool starts every hero with five basic dice and only a rightmost blank on each', () => {
  for (const hero of ['barbarian', 'thief', 'moth']) {
    const state = newCampaignRun('pool', 231, hero);
    assert.equal(state.dice.length, 5);
    assert.equal(state.nextDie, 5);
    assert.deepEqual(offerTargets(state, { kind: 'remove' }), []);
    for (const die of state.dice) {
      assert(!DISCOVERY_DICE.includes(die.template));
      const { far, ...usable } = facesFor(die);
      assert.deepEqual(far.parts, [{ kind: 'blank', value: 0 }]);
      assert.equal(far.target, 'none');
      for (const face of Object.values(usable)) {
        assert.equal(face.parts.length, 1);
        assert(face.parts[0].kind === 'hit' || face.parts[0].kind === 'guard');
        assert(face.parts[0].value > 0);
      }
    }
  }
});

test('Dice Pool still starts each turn with three rerolls', () => {
  const state = newRun('pool', 231);
  assert.equal(state.combat?.rerolls, 3);
  assert.equal(newRun('pool', 231, 'orden').character, state.character);
  assert(reroll(state) && reroll(state) && reroll(state));
  assert.equal(reroll(state), false);
});

test('Fixed Five saves preserve spent rerolls, holds, and an earned Pocket Spring reroll', () => {
  const state = newRun('fixed', 231);
  const combat = state.combat!;
  state.relics = ['pocket-spring'];
  combat.turn = 3;
  combat.rerolls = 3; // The old three base rerolls plus one bonus, after spending one.
  delete combat.baseRerolls;
  assert(setHold(state, combat.rolls[0].dieId, true));

  const migrated = restoreSave(state, 'fixed', true)!;
  assert.equal(migrated.combat?.rerolls, 2);
  assert.deepEqual(migrated.combat?.rolls, combat.rolls);
  assert.equal(combat.rerolls, 3);
  assert.equal(restoreSave(structuredClone(migrated), 'fixed', true)?.combat?.rerolls, 2);
});

test('invalid targets preserve state and killing an enemy cancels its intents', () => {
  const s = newRun('fixed', 231);
  const c = s.combat!;
  c.rolls[0].slot = 'left';
  c.enemies[0].hp = 1;
  c.intents[0] = { owner: c.enemies[0].id, move: 'hit', value: 4 };
  assert(commitRoll(s));
  const snapshot = structuredClone(s);
  assert.equal(play(s, 'd0', { kind: 'self' }), false);
  assert.deepEqual(s, snapshot);
  const target = { kind: 'enemy', id: c.enemies[0].id } as const;
  const preview = actionPreview(s, 'd0', target)!;
  assert(incoming(preview) < incoming(c));
  assert.equal(c.enemies[0].hp, 1);
  assert(play(s, 'd0', target));
  assert.equal(c.enemies[0].hp, 0);
  assert.equal(incoming(c), incoming(preview));
  assert.equal(canPlay(s, 'd0', { kind: 'enemy', id: c.enemies[1].id }), false);
});

test('no authored imprint or die face heals the player', () => {
  for (const [id, item] of Object.entries(ITEMS)) {
    for (const [slot, face] of Object.entries(item.edits)) {
      assert(!face.parts.some(part => part.kind === 'heal'), id + ' ' + slot);
    }
  }
  for (const [id, die] of Object.entries(DICE)) {
    for (const [slot, face] of Object.entries(die.faces)) {
      assert(!face.parts.some(part => part.kind === 'heal'), id + ' ' + slot);
    }
  }
});

test('fixed imprints overwrite only overlapping faces', () => {
  const s = newRun('fixed', 231);
  s.phase = 'reward';
  s.offers = [{ kind: 'item', id: 'sea' }];
  assert(chooseOffer(s, 0, 'd0'));
  s.phase = 'reward';
  s.offers = [{ kind: 'item', id: 'clove' }];
  assert(chooseOffer(s, 0, 'd0'));
  const die = s.dice[0];
  assert.equal(s.dice.length, 5);
  assert.equal(faceFor(die, 'top'), ITEMS.sea.edits.top);
  assert.equal(faceFor(die, 'bottom'), ITEMS.clove.edits.bottom);
  assert.equal(die.item, undefined);
});

test('pool imprints are single-use and persist through transformation', () => {
  const s = newRun('pool', 231);
  s.phase = 'reward';
  s.offers = [{ kind: 'item', id: 'sea' }];
  assert(chooseOffer(s, 0, 'd0'));
  s.phase = 'reward';
  const item = { kind: 'item', id: 'clove' } as const;
  s.offers = [item];
  assert(!offerTargets(s, item).some(die => die.id === 'd0'));
  assert.equal(chooseOffer(s, 0, 'd0'), false);
  s.offers = [{ kind: 'transform', id: 'die_dagger' }];
  assert(chooseOffer(s, 0, 'd0'));
  assert.equal(s.dice[0].template, 'die_dagger');
  assert.equal(s.dice[0].item, 'sea');
  assert.equal(faceFor(s.dice[0], 'bottom'), ITEMS.sea.edits.bottom);
});

test('Pool redraws all five starters and uses every die before refilling an expanded bag', () => {
  const s = newRun('pool', 462);
  s.hp = 1000;
  const first = new Set(s.combat!.rolls.map(roll => roll.dieId));
  assert.equal(first.size, 5);
  assert.equal(s.combat!.bag.length, 0);
  assert(commitRoll(s) && endTurn(s));
  assert.deepEqual(new Set(s.combat!.rolls.map(roll => roll.dieId)), first);

  s.phase = 'reward';
  s.offers = [{ kind: 'add', id: DISCOVERY_DICE[0] }];
  assert(chooseOffer(s, 0));
  assert.equal(s.dice.length, 6);
  for (let i = 0; i < 10; i++) {
    const combat = s.combat!;
    const ids = combat.rolls.map(roll => roll.dieId);
    const undrawn = [...combat.bag];
    assert.equal(new Set(ids).size, 5);
    assert(commitRoll(s) && endTurn(s));
    assert(undrawn.every(id => combat.rolls.some(roll => roll.dieId === id)));
  }
});

test('matched seeds share enemy dice across variants and valid saves round-trip', () => {
  const a = newRun('fixed', 44);
  const b = newRun('pool', 44);
  assert.deepEqual(a.combat!.intents, b.combat!.intents);
  assert.deepEqual(newRun('fixed', 44), a);
  assert.deepEqual(JSON.parse(JSON.stringify(b)), b);
});

test('battle, Workshop and Shop draw from the selected hero and include Orden in Dice Pool', () => {
  for (const character of ['barbarian', 'thief', 'moth']) {
    const pool = DATA.items.filter(item => item.rewardCharacter === character);
    assert(pool.length >= 3);
    assert.deepEqual(new Set(pool.map(item => item.rarity)), new Set(['common', 'uncommon', 'rare']));
    for (const variant of ['fixed', 'pool'] as const) {
      const eligible = new Set(DATA.items.filter(item => item.rewardCharacter === character
        || (variant === 'pool' && item.rewardCharacter === 'orden')).map(item => item.id));
      for (let seed = 1; seed <= 10; seed++) {
        for (const [index, room] of ROOMS.entries()) {
          if (room.type === 'camp' || (room.type === 'battle' && room.rank === 'boss')) continue;
          const state = newRun(variant, seed, character);
          state.room = index - 1;
          state.phase = 'reward';
          assert(advance(state));
          if (state.combat) {
            state.combat.intents = [];
            for (const enemy of state.combat.enemies) enemy.seep = enemy.hp;
            assert(commitRoll(state));
            assert(endTurn(state));
          }
          assert.equal(state.phase, 'reward');
          const ids = state.offers.flatMap(offer => offer.kind === 'item' ? [offer.id] : []);
          assert.equal(ids.length, variant === 'fixed' || room.type === 'shop' ? 3 : 0);
          if (variant === 'pool' && room.type === 'battle') {
            assert.deepEqual(state.offers.map(offer => offer.kind), ['add', 'add']);
          }
          assert.equal(new Set(ids).size, ids.length);
          assert(ids.every(id => eligible.has(id)), `${character} received ${ids.join(', ')}`);
          assert(ids.every(id => ITEMS[id].rarity !== 'rare'));
        }
      }
    }
  }
});

test('all five rare Orden imprints can drop for Orden in Fixed Five', () => {
  const seen = new Set<string>();
  const expected = Object.keys(ITEMS).filter(id => ITEMS[id].rewardCharacter === 'orden' && ITEMS[id].rarity === 'rare');
  for (let seed = 1; seed <= 80; seed++) {
    const state = newRun('fixed', Math.imul(seed, 0x9e3779b1) >>> 0, 'orden');
    state.phase = 'reward';
    state.room = ROOMS.length - 2;
    assert(advance(state));
    const combat = state.combat!;
    combat.intents = [];
    combat.enemies[0].seep = combat.enemies[0].hp;
    assert(commitRoll(state) && endTurn(state));
    const offer = state.offers[0];
    assert(offer.kind === 'item' && ITEMS[offer.id].rewardCharacter === 'orden');
    seen.add(offer.id);
  }
  assert.deepEqual([...seen].sort(), expected.sort());
});

test('the final boss opens the reward screen before the run ends', () => {
  for (const variant of ['fixed', 'pool'] as const) {
    const state = newRun(variant, 231, 'moth');
    state.phase = 'reward';
    state.room = ROOMS.length - 2;
    assert(advance(state));
    const combat = state.combat!;
    combat.intents = [];
    combat.enemies[0].seep = combat.enemies[0].hp;
    assert(commitRoll(state) && endTurn(state));
    assert.equal(state.phase, 'reward');
    const relic = state.combatRewards!.relic!;
    assert.equal(RELICS[relic].rarity, 'rare');
    assert.equal(state.gold, 0);
    assert(!state.relics?.includes(relic));
    assert(collectCombatReward(state, 'gold') && collectCombatReward(state, 'relic'));
    assert(state.relics?.includes(relic));
    if (variant === 'fixed') {
      const offer = state.offers[0];
      assert(offer.kind === 'item' && ITEMS[offer.id].rewardCharacter === 'moth' && ITEMS[offer.id].rarity === 'rare');
    } else assert.deepEqual(state.offers.map(offer => offer.kind), ['add', 'add']);
    assert(chooseOffer(state, 0, state.dice[0].id));
    assert.equal(state.phase, 'reward');
    assert.deepEqual(state.offers, []);
    assert(advance(state));
    assert.equal(state.phase, 'victory');
  }
});

import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { BOSS_IDS, CAMPAIGN_FIGHTS, ENCOUNTER_POOLS, EVENTS, nextEncounter, nextEvent } from '../src/campaign-content.ts';
import { BOSS_TURNS, CENTER, CHEST_TURNS, MOUNTAIN_COUNT, bossDue, createCampaign, distance, explorationDistance, frontier, neighbors, revealTreasureWave, visibleTile } from '../src/campaign-map.ts';
import { DISCOVERY_DICE, ITEMS, RELICS } from '../src/content.ts';
import { advance, canTakeEventOffer, chooseOffer, collectCombatReward, commitRoll, currentRoom, endTurn, explore, isSave, newLinearRun, newRun, restoreSave, skipCombatChoice, startBoss } from '../src/game.ts';
import type { State } from '../src/model.ts';

function finishCombat(state: State): void {
  if (state.phase !== 'battle') return;
  state.combat!.intents = [];
  for (const enemy of state.combat!.enemies) enemy.seep = enemy.hp;
  assert(commitRoll(state) && endTurn(state));
}

function skipRoom(state: State): void {
  finishCombat(state);
  if (state.phase === 'reward') assert(advance(state));
}

test('radius six varies its opening and service placement while keeping the board connected', () => {
  let sawAdjacentServices = false;
  let sawUnevenShops = false;
  let sawMountainDetour = false;
  const openingCounts = new Set<number>();
  for (let seed = 0; seed < 64; seed++) {
    const map = createCampaign(Math.imul(seed, 0x9e3779b1));
    const reachable = frontier(map);
    const paths = explorationDistance(map);
    const tiles = map.tiles.filter(tile => tile.id !== CENTER);
    assert.equal(tiles.length, 126);
    assert.equal(new Set(tiles.map(tile => tile.id)).size, 126);
    const count = (kind: string) => tiles.filter(tile => tile.kind === kind).length;
    assert.deepEqual(['normal', 'event', 'elite', 'camp', 'shop', 'mountain'].map(count), [54, 38, 12, 10, 6, MOUNTAIN_COUNT]);
    assert.equal(reachable.size, 6);
    const events = tiles.filter(tile => reachable.has(tile.id) && tile.kind === 'event').length;
    assert(events >= 2 && events <= 4);
    openingCounts.add(events);
    assert.equal(paths.size, map.tiles.length - MOUNTAIN_COUNT);
    const earlyServices = tiles.filter(tile => (paths.get(tile.id) ?? Infinity) <= 3);
    assert(earlyServices.filter(tile => tile.kind === 'camp').length >= 2);
    assert(earlyServices.some(tile => tile.kind === 'shop'));
    assert(earlyServices.some(tile => tile.kind === 'elite'));
    const shopsBySector = Array.from({ length: 6 }, (_, sector) =>
      tiles.filter(tile => tile.sector === sector && tile.kind === 'shop').length);
    sawUnevenShops ||= shopsBySector.includes(0) && shopsBySector.some(n => n >= 2);
    const services = new Set(tiles.filter(tile => ['shop', 'camp', 'elite'].includes(tile.kind)).map(tile => tile.id));
    for (const tile of tiles) {
      const shown = visibleTile(tile, reachable);
      if (!reachable.has(tile.id) && (tile.kind === 'normal' || tile.kind === 'event')) assert.equal(shown, 'unknown');
      if (tile.kind === 'mountain') {
        assert.equal(shown, 'mountain');
        assert(!reachable.has(tile.id) && !paths.has(tile.id));
      } else {
        sawMountainDetour ||= paths.get(tile.id)! > distance(tile);
      }
      if (services.has(tile.id)) sawAdjacentServices ||= neighbors(tile).some(neighbor => services.has(neighbor));
    }
  }
  assert.deepEqual([...openingCounts].sort(), [2, 3, 4]);
  assert(sawAdjacentServices && sawUnevenShops && sawMountainDetour);
});

test('a mountain stays impassable after exploring next to it and reloading', () => {
  const state = newRun('fixed', 31);
  const map = state.map!;
  const mountain = map.tiles.find(tile => tile.kind === 'mountain' && distance(tile) === 2);
  assert(mountain);
  const step = neighbors(mountain).find(id => frontier(map).has(id));
  assert(step && explore(state, step));
  skipRoom(state);
  const restored = restoreSave(JSON.parse(JSON.stringify(state)), 'fixed')!;
  assert(!frontier(restored.map!).has(mountain.id));
  assert(!explorationDistance(restored.map!).has(mountain.id));
  assert.equal(explore(restored, mountain.id), false);
  assert.equal(restored.map!.turn, 1);
});

for (const variant of ['fixed', 'pool'] as const) test(variant + ' uses 45 hexes, drops three waves, and fully heals after the first two bosses', () => {
  const state = newRun(variant, 231, 'moth');
  const map = state.map!;
  assert.equal(state.phase, 'map');
  assert.equal(explore(state, CENTER), false);
  for (let turn = 1; turn <= 48; turn++) {
    assert.equal(map.turn, turn - 1);
    assert.equal(restoreSave(JSON.parse(JSON.stringify(state)), variant)?.map?.turn, map.turn);
    if (CHEST_TURNS.some(t => t === turn)) {
      const drops = map.tiles.filter(tile => tile.chest !== undefined);
      assert.equal(drops.length, 3);
      const paths = explorationDistance(map);
      const explored = map.tiles.filter(tile => tile.visited);
      assert(drops.every(tile => paths.get(tile.id)! >= 3 && paths.get(tile.id)! <= 5
        && explored.every(other => distance(tile, other) >= 3)));
      assert(drops.every((tile, i) => drops.slice(i + 1).every(other => distance(tile, other) >= 3)));
    }
    const reachable = frontier(map);
    const target = map.tiles.find(tile => reachable.has(tile.id))!;
    assert(target);
    if (BOSS_TURNS.some(t => t === turn)) {
      assert(bossDue(map));
      assert.equal(explore(state, target.id), false);
      const last = map.last;
      assert(startBoss(state));
      assert.equal(map.last, last);
      assert(map.tiles.every(tile => tile.chest === undefined));
      assert.equal(currentRoom(state).name, CAMPAIGN_FIGHTS[BOSS_IDS[turn / 16 - 1]].name);
      state.hp = 19;
      finishCombat(state);
      assert.equal(state.phase, 'reward');
      assert.equal(state.hp, turn === 48 ? 19 : state.maxHp);
      const relic = state.combatRewards!.relic!;
      assert.equal(RELICS[relic].rarity, 'rare');
      assert(!state.relics?.includes(relic));
      assert(collectCombatReward(state, 'gold') && collectCombatReward(state, 'relic'));
      const restored = restoreSave(JSON.parse(JSON.stringify(state)), variant)!;
      assert.deepEqual(restored.combatRewards, {});
      assert(restored.relics?.includes(relic));
      assert(!collectCombatReward(restored, 'gold') && !collectCombatReward(restored, 'relic'));
      if (variant === 'fixed') {
        const item = restored.offers[0];
        assert(item.kind === 'item' && ITEMS[item.id].rarity === 'rare');
      } else assert.deepEqual(restored.offers.map(offer => offer.kind), ['add', 'add']);
      if (turn === 16) {
        assert(chooseOffer(state, 0, state.dice[0].id));
        assert.equal(state.phase, 'reward');
        assert.deepEqual(state.offers, []);
        if (variant === 'fixed') assert(Object.keys(state.dice[0].imprints).length);
        else assert.equal(state.dice.length, 11);
      }
      assert(advance(state));
    } else {
      assert.equal(startBoss(state), false);
      assert(explore(state, target.id));
      assert.equal(explore(state, target.id), false);
      const room = currentRoom(state);
      finishCombat(state);
      if (room.type === 'battle') assert(state.offers.length > 0);
      for (const offer of state.offers) {
        if (offer.kind === 'relic') assert.notEqual(RELICS[offer.id].rarity, 'rare');
        if (offer.kind === 'item') assert.notEqual(ITEMS[offer.id].rarity, 'rare');
      }
      assert(advance(state));
      assert.equal(explore(state, target.id), false);
    }
  }
  assert.equal(map.tiles.filter(tile => tile.visited).length, 46);
  assert.equal(state.phase, 'victory');
  assert.equal(isSave(JSON.parse(JSON.stringify(state)), variant), true);
});

test('Dice Pool rewards add discoveries and rest sites only heal', () => {
  const state = newRun('pool', 231);
  const map = state.map!;
  const fight = map.tiles.find(tile => tile.kind === 'normal' && frontier(map).has(tile.id))!;
  assert(explore(state, fight.id));
  const combat = state.combat!;
  assert.equal(combat.rolls.length, 5);
  assert.equal(combat.intents.length, combat.enemies.length);
  assert(combat.intents.every(intent => intent.dieRoll));
  assert.equal(restoreSave(JSON.parse(JSON.stringify(state)), 'pool')?.combat?.formation?.length, 5);
  finishCombat(state);
  const discoveries = state.offers.flatMap(offer => offer.kind === 'add' ? [offer.id] : []);
  assert.equal(new Set(discoveries).size, 2);
  assert(discoveries.every(id => DISCOVERY_DICE.includes(id)));
  assert(chooseOffer(state, 0));
  assert.equal(state.dice.length, 11);
  const acquired = state.dice.at(-1)!;
  assert.equal(acquired.template, discoveries[0]);
  assert.equal(state.phase, 'reward');
  assert(!chooseOffer(state, 0));
  assert(advance(state));

  const tile = map.tiles.find(tile => frontier(map).has(tile.id))!;
  tile.kind = 'camp';
  assert(explore(state, tile.id));
  assert.deepEqual(state.offers, [{ kind: 'heal' }]);
  const old = structuredClone(state);
  old.offers.push({ kind: 'upgrade', keyword: 'cleave' }, { kind: 'transform', id: discoveries[1] }, { kind: 'remove' });
  for (const index of [1, 2, 3]) assert(!chooseOffer(old, index, acquired.id, 'left'));
  const restored = restoreSave(JSON.parse(JSON.stringify(old)), 'pool')!;
  assert.deepEqual(restored.offers, [{ kind: 'heal' }]);
  assert.equal(old.offers.length, 4);

  state.hp = 23;
  assert(chooseOffer(state, 0));
  assert.equal(state.hp, 33);
  assert.equal(state.phase, 'map');
  restored.hp = restored.maxHp - 4;
  assert(chooseOffer(restored, 0));
  assert.equal(restored.hp, restored.maxHp);
  assert.deepEqual(restored.dice, state.dice);
});

test('older combat reward saves keep paid gold and replace Pool imprint offers with dice', () => {
  const state = newRun('pool', 231);
  const map = state.map!;
  const fight = map.tiles.find(tile => tile.kind === 'normal' && frontier(map).has(tile.id))!;
  assert(explore(state, fight.id));
  finishCombat(state);
  state.gold = state.combatRewards!.gold!;
  delete state.combatRewards;
  state.offers.splice(1, 0, { kind: 'item', id: 'chitin' });

  const restored = restoreSave(JSON.parse(JSON.stringify(state)), 'pool')!;
  assert.deepEqual(restored.combatRewards, {});
  assert.deepEqual(restored.offers.map(offer => offer.kind), ['add', 'add']);
  assert.equal(restored.gold, state.gold);
  assert(!collectCombatReward(restored, 'gold'));
  assert(skipCombatChoice(restored));
  assert.equal(restored.phase, 'reward');
  assert.equal(restored.dice.length, 10);
  assert(!skipCombatChoice(restored));
  assert(advance(restored));
  assert.equal(restored.phase, 'map');
});

test('a chest wave uses only legal tiles when fewer than three fit', () => {
  const map = createCampaign(231);
  map.turn = 4;
  const paths = explorationDistance(map);
  const legal = map.tiles.filter(tile => distance(tile) === 3 && paths.get(tile.id) === 3).slice(0, 2);
  assert.equal(legal.length, 2);
  const tooClose = map.tiles.find(tile => paths.get(tile.id) === 1)!;
  const tooFar = map.tiles.find(tile => paths.get(tile.id) === 6)!;
  for (const tile of map.tiles) {
    if (!tile.visited && (tile.kind === 'normal' || tile.kind === 'event')) tile.kind = 'camp';
  }
  for (const tile of [...legal, tooClose, tooFar]) tile.kind = 'normal';

  revealTreasureWave(map);
  assert.deepEqual(map.tiles.filter(tile => tile.chest !== undefined), legal);
  assert.equal(map.wave, 1);
  revealTreasureWave(map);
  assert.equal(map.tiles.filter(tile => tile.chest !== undefined).length, 2);
});

test('treasure stays put through reload and grants gold and an unowned relic once', () => {
  let state = newRun('fixed', 31);
  while (state.map!.turn < 4) {
    assert(explore(state, [...frontier(state.map!)][0]));
    skipRoom(state);
  }
  const beforeDrops = state.map!.tiles.filter(tile => tile.chest !== undefined).map(tile => tile.id);
  state = restoreSave(JSON.parse(JSON.stringify(state)), 'fixed')!;
  assert.deepEqual(state.map!.tiles.filter(tile => tile.chest !== undefined).map(tile => tile.id), beforeDrops);
  while (currentRoom(state).type !== 'treasure') {
    const map = state.map!;
    const currentFrontier = frontier(map);
    const costs = explorationDistance(map);
    const chest = map.tiles.filter(tile => tile.chest !== undefined).sort((a, b) => costs.get(a.id)! - costs.get(b.id)!)[0];
    const toChest = explorationDistance({ ...map, tiles: map.tiles.map(tile => ({ ...tile, visited: tile.id === chest.id })) });
    const candidate = map.tiles.find(tile => currentFrontier.has(tile.id) && toChest.get(tile.id) === costs.get(chest.id)! - 1);
    assert(candidate);
    const gold = state.gold;
    assert(explore(state, candidate.id));
    if (map.active?.kind !== 'treasure') { skipRoom(state); continue; }
    assert(map.active.gold >= 10 && map.active.gold <= 15);
    assert.equal(state.gold, gold + map.active.gold);
    assert(map.active.relic && state.relics?.includes(map.active.relic));
    const saved = restoreSave(JSON.parse(JSON.stringify(state)), 'fixed')!;
    assert.equal(saved.gold, state.gold);
    assert.deepEqual(saved.relics, state.relics);
    assert(advance(saved));
    assert.equal(explore(saved, candidate.id), false);
  }
});

test('a targeted event validates its cost and die before applying anything', () => {
  const state = newRun('fixed', 19);
  const map = state.map!;
  map.eventBag = ['mirror'];
  const open = map.tiles.find(tile => tile.kind === 'event' && frontier(map).has(tile.id))!;
  assert(explore(state, open.id));
  assert.equal(currentRoom(state).name, 'Broken Mirror');
  assert.equal(state.offers[0].kind, 'faceCopy');
  state.hp = 5;
  assert.equal(canTakeEventOffer(state, 0), false);
  state.hp = 20;
  const saved = JSON.stringify(state);
  assert.equal(chooseOffer(state, 0, 'missing'), false);
  assert.equal(JSON.stringify(state), saved);
  assert(state.dice.some(die => chooseOffer(state, 0, die.id)));
  assert.equal(state.hp, 15);
  assert.equal(state.phase, 'map');
  assert.equal(map.turn, 1);
  assert(state.dice.some(die => Object.keys(die.copies ?? {}).length === 1));
});

test('encounter and event bags have enough variety and use existing sprite assets', () => {
  const map = createCampaign(231);
  for (const [cycle, pool] of ENCOUNTER_POOLS.entries()) {
    assert.equal(pool.normal.length, 10);
    assert.equal(pool.elite.length, 3);
    const normals = pool.normal.map(() => nextEncounter(map, cycle, 'normal'));
    assert.equal(new Set(normals).size, 10);
    assert.notEqual(nextEncounter(map, cycle, 'normal'), normals.at(-1));
    const elites = pool.elite.map(() => nextEncounter(map, cycle, 'elite'));
    assert.equal(new Set(elites).size, 3);
  }
  const events = Object.keys(EVENTS).map(() => nextEvent(map));
  assert.equal(new Set(events).size, 15);
  assert.notEqual(nextEvent(map), events.at(-1));
  for (const fight of Object.values(CAMPAIGN_FIGHTS)) {
    assert(fight.enemies.length >= 2 && fight.enemies.length <= 4);
    for (const dice of [fight.dice, fight.phaseTwo ?? fight.dice]) {
      assert.deepEqual(dice.map(die => die.owner), fight.enemies.map((_, index) => index));
      assert(dice.every(die => die.faces.length === 6));
    }
    for (const enemy of fight.enemies) assert(existsSync('src/art/' + enemy.sprite + '.webp'));
  }
  assert.equal(restoreSave(newLinearRun('fixed', 231), 'fixed'), null);
  assert.equal(restoreSave(newLinearRun('pool', 231), 'pool'), null);
  assert.equal(restoreSave(newRun('pool', 231), 'pool')?.phase, 'map');
  assert.deepEqual(newRun('fixed', 231), newRun('fixed', 231));
});

test('only shield specialists roll Block in the campaign', () => {
  const specialists = new Set(['warden', 'reedback', 'ford-matron', 'floodgate-keeper']);
  for (const fight of Object.values(CAMPAIGN_FIGHTS)) {
    for (const dice of [fight.dice, ...(fight.phaseTwo ? [fight.phaseTwo] : [])]) {
      for (const die of dice) {
        const enemy = fight.enemies[die.owner];
        assert.equal(die.faces.some(([move]) => move === 'guard'), specialists.has(enemy.sprite),
          fight.name + ' / ' + enemy.name);
      }
    }
  }
});

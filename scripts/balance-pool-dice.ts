
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { DICE, POOL_STARTER_DICE } from '../src/content-data.ts';
import { compilePoolFace, POOL_FACE_TAGS, POOL_NET } from '../src/pool-dice.ts';
import type { PoolDieProfile, PoolFaceAction, PoolFaceProfile, PoolFaceTag } from '../src/pool-dice.ts';
import { POOL_DICE_TOLERANCE, poolFaceScore, scorePrecision } from './pool-dice-value.ts';

interface SourceFace {
  template: string;
  action: string;
  pips: number | null;
  tags: string[];
  group: boolean;
  everyone: boolean;
}
interface SourceKit {
  source: string;
  file: string;
  line: number;
  changesFaces: boolean;
  faces: (SourceFace | null)[];
}
const names: Record<string, string> = {
  Fighter: 'Causeway Blade', Brigand: 'Tollkeeper', Lazy: 'Counterweight', Ruffian: 'Riot Spur',
  Brute: 'Gate Ram', Gladiator: 'Opening Guard', Soldier: 'Rank Steel', Whirl: 'Windwheel',
  Scrapper: 'Platebreaker', Sinew: 'Rivet Chain', Brawler: 'Kiln Fist', Leader: 'Muster Bell',
  Veteran: 'Old Standard', Bash: 'Lock Hammer', Captain: 'Ford Marshal', Wanderer: 'Waystone',
  Scoundrel: 'Broken Compass', Clumsy: 'Brittle Blade', Gambler: 'Fortune Cut', Rogue: 'Adder Step',
  Ninja: 'Veil Needle', Juggler: 'Tumbling Knives', Ludus: 'Sixfold Edge', Dancer: 'Turning Heel',
  Fencer: 'Spire Point', Agent: 'Hidden Mechanism', Defender: 'Ditch Guard', Buckle: 'Buried Plate',
  Knight: 'Armored Oath', Armorer: 'Rivet Smith', Bard: 'River Chime', Guardian: 'Floodgate',
  Warden: 'Wall Patrol', Stalwart: 'Iron Watch', Tinder: 'Kindling', Reflection: 'Hollow Mirror',
  Housecat: 'Rooftop Claws', Coffin: 'Spike Case', Alien: 'Far Loom', Tainted: 'Fume Vial', Luggage: 'Ballast Box',
};
const tones: Record<string, string> = { Yellow: 'rust', Orange: 'sand', Grey: 'blue', Red: 'rust', Blue: 'blue', Green: 'jade' };
const actions: Record<string, PoolFaceAction> = {
  blank: 'blank', damage: 'damage', shield: 'block', reroll: 'reroll', stun: 'stun',
  dodge: 'dodge', recharge: 'recharge', selfDamage: 'selfDamage',
};
const directKeywords: Record<string, PoolFaceAction> = {
  poison: 'poison', damage: 'damage', shield: 'block', cleanse: 'cleanse',
};
const blank: PoolFaceProfile = { action: 'blank', pips: 0 };
const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);
const value = (face: PoolFaceProfile) => poolFaceScore(compilePoolFace(face));

function convert(face: SourceFace | null): PoolFaceProfile | string {
  if (!face) return blank;
  if (face.everyone) return 'Targets allies and enemies';
  const direct = face.action === 'keyword' && face.tags.length === 1;
  const action = direct ? directKeywords[face.tags[0]] : actions[face.action];
  const tags = direct ? [] : face.tags;
  const invalid = tags.filter(tag => !Object.hasOwn(POOL_FACE_TAGS, tag));
  if (!action || invalid.length) {
    return [!action ? face.action : '', ...invalid].filter(Boolean).join(', ');
  }
  return {
    action, pips: face.pips ?? 0,
    ...(tags.length ? { tags: tags as PoolFaceTag[] } : {}),
    ...(face.group && action === 'damage' ? { all: true } : {}),
  };
}

interface Choice {
  face: PoolFaceProfile;
  score: number;
}
function tunable(face: PoolFaceProfile): boolean {
  return (face.action === 'damage' || face.action === 'block') && !face.tags?.includes('echo');
}
function choices(face: PoolFaceProfile, cap: number): Choice[] {
  const limit = tunable(face) ? cap : face.action === 'poison' ? 3 : face.action === 'cleanse' ? 5 : 0;
  const pips = limit ? Array.from({ length: limit }, (_, index) => index + 1) : [face.pips];
  return pips.map(pips => ({ face: { ...face, pips }, score: value({ ...face, pips }) }));
}

function closestAllocation(faces: PoolFaceProfile[], budget: number, cap: number): Choice[] | undefined {
  const options = faces.map(face => choices(face, cap));
  const sourceValues = faces.map(value);
  const sourceTotal = sum(sourceValues);
  const targetSplit = sourceValues.map(score => sourceTotal ? budget * score / sourceTotal : 0);
  const minSuffix: number[] = [0];
  const maxSuffix: number[] = [0];
  for (const list of [...options].reverse()) {
    minSuffix.unshift(minSuffix[0] + Math.min(...list.map(entry => entry.score)));
    maxSuffix.unshift(maxSuffix[0] + Math.max(...list.map(entry => entry.score)));
  }
  const min = budget - POOL_DICE_TOLERANCE - 1e-6;
  const max = budget + POOL_DICE_TOLERANCE + 1e-6;
  let best: Choice[] | undefined;
  let shapeError = Infinity;
  let budgetError = Infinity;
  const path: Choice[] = [];
  function visit(index: number, total: number, shape: number): void {
    if (total + maxSuffix[index] < min || total + minSuffix[index] > max || shape > shapeError) return;
    if (index === options.length) {
      const gap = Math.abs(scorePrecision(total - budget));
      if (shape < shapeError || (shape === shapeError && gap < budgetError)) {
        best = [...path];
        shapeError = shape;
        budgetError = gap;
      }
      return;
    }
    for (const option of options[index]) {
      path.push(option);
      visit(index + 1, total + option.score, scorePrecision(shape + Math.abs(option.score - targetSplit[index])));
      path.pop();
    }
  }
  visit(0, 0, 0);
  return best;
}

const starters = [...new Set(POOL_STARTER_DICE)].map(id => {
  const values = POOL_NET.map(slot => poolFaceScore(DICE[id].faces[slot]));
  return { id, name: DICE[id].name, values, total: sum(values), copies: POOL_STARTER_DICE.filter(die => die === id).length };
});
const budget = 2 * sum(starters.map(die => die.total * die.copies)) / POOL_STARTER_DICE.length;
const kits = JSON.parse(readFileSync(0, 'utf8')) as SourceKit[];
const coveragePath = process.argv.find(argument => argument.startsWith('--coverage='))?.slice('--coverage='.length);
if (coveragePath) {
  type CoverageSlot = { template: string | null; sourcePips: number | null; action: string; sourceKeywords: string[]; grants: string[] };
  const reference = JSON.parse(readFileSync(coveragePath, 'utf8')) as { hero: string; slots: CoverageSlot[] }[];
  const byHero = new Map(reference.map(kit => [kit.hero, kit.slots]));
  assert.equal(byHero.size, kits.length);
  for (const kit of kits) {
    const other = byHero.get(kit.source);
    assert(other?.length === POOL_NET.length, 'Missing Cinderbound kit: ' + kit.source);
    for (const [index, face] of kit.faces.entries()) {
      const slot: CoverageSlot = other[index];
      assert.deepEqual([face?.template ?? null, face?.pips ?? null, face?.action ?? 'blank', face?.tags ?? []],
        [slot.template, slot.sourcePips, slot.action, [...new Set([...slot.sourceKeywords, ...slot.grants])].sort()],
        kit.source + ' ' + POOL_NET[index]);
    }
  }
}
assert.equal(new Set(kits.map(kit => kit.source)).size, kits.length, 'Duplicate source kit');
assert(kits.length > 100, 'Incomplete source inventory');
const catalogue: PoolDieProfile[] = [];
const allocated: string[] = [];
const excluded: string[] = [];
for (const kit of kits) {
  assert.equal(kit.faces.length, 6, kit.source);
  const faces = kit.faces.map(convert);
  const invalid = faces.flatMap((face, index) => typeof face === 'string' ? [POOL_NET[index] + ': ' + face] : []);
  if (kit.changesFaces) invalid.push('Character passive changes the face layout');
  const sourceRef = kit.source + ' (' + kit.file + ':' + kit.line + ')';
  if (invalid.length) {
    excluded.push('| ' + sourceRef + ' | ' + invalid.join(', ') + ' |');
    continue;
  }
  const playable = faces as PoolFaceProfile[];
  // A larger integer cap cannot help after any scalable face alone exceeds the whole budget.
  const ceilings = playable.filter(tunable).map(face => {
    const one = value({ ...face, pips: 1 });
    const step = value({ ...face, pips: 2 }) - one;
    assert(step > 0, 'Unbounded pip search for ' + kit.source);
    return Math.ceil(1 + (budget + POOL_DICE_TOLERANCE - one) / step);
  });
  const lastCap = Math.max(9, ...ceilings);
  let cap = 9;
  let result = closestAllocation(playable, budget, cap);
  while (!result && cap < lastCap) {
    cap++;
    result = closestAllocation(playable, budget, cap);
  }
  if (!result) {
    excluded.push('| ' + sourceRef + ' | No pip allocation reaches the target without changing fixed effects or the layout. |');
    continue;
  }
  const name = names[kit.source];
  assert(name, 'Supply an original name for ' + kit.source);
  const id = 'die_pool_kit_' + name.toLowerCase().replace(/ /g, '_');
  const tone = tones[/HeroTypeBlob(\w+)\.java/.exec(kit.file)?.[1] ?? ''] ?? 'sand';
  catalogue.push({ id, name, tone, faces: result.map(({ face }) => face) });
  const total = scorePrecision(sum(result.map(({ score }) => score)));
  allocated.push('| ' + [sourceRef, name,
    ...result.map(({ face, score }) => face.pips + ' / ' + score),
    total, scorePrecision(total - budget), cap === 9 ? '—' : cap,
  ].join(' | ') + ' |');
}

const headers = ['Left', 'Center', 'Top', 'Bottom', 'Right', 'Far right'];
const report = [
  '# Pool Dice Balance', '',
  'Each cell lists printed pips and expected points. Scores are based on Cinderbound’s face model with shared Block, all-enemy Cleave, and Pool’s activation rules.',
  'Discovery target is **' + budget + ' points per die**, within **±' + POOL_DICE_TOLERANCE + '**. Standard Damage and Block cap is nine pips.',
  'All ' + kits.length + ' standalone authored source kits were screened. ' + catalogue.length + ' passed and ' + excluded.length + ' were excluded.',
  'Source names and locations identify audit entries. The playable catalogue uses original Reedmark names and existing Reedmark effect visuals.',
  '', '## Starter bag', '',
  '| Die | Copies | ' + headers.join(' | ') + ' | Total | Mean per roll |',
  '| --- | ---: | ' + headers.map(() => '---:').join(' | ') + ' | ---: | ---: |',
  ...starters.map(die => '| ' + [die.name, die.copies, ...die.values.map(score => score + ' / ' + score), die.total, die.total / 6].join(' | ') + ' |'),
  '', '## Reproduce the report', '',
  '`python scripts/read-pool-kits.py "<SnD Reference path>" | npm run balance:pool`',
  '', 'Pass `-- --check` to verify the checked-in outputs, or `-- --coverage=<path>` to compare the extracted faces with Cinderbound’s coverage JSON.',
  '', '## Discovery dice', '',
  '| Source kit | Reedmark die | ' + headers.join(' | ') + ' | Total | Gap | Cap exception |',
  '| --- | --- | ' + headers.map(() => '---:').join(' | ') + ' | ---: | ---: | ---: |',
  ...allocated, '', '## Excluded kits', '', '| Source kit | Reason |', '| --- | --- |', ...excluded, '',
].join('\n');

const outputs = new Map([
  ['src/pool-dice.json', JSON.stringify(catalogue, null, 2) + '\n'],
  ['docs/Pool Dice Balance.md', report],
]);
for (const [path, text] of outputs) {
  if (process.argv.includes('--check')) assert.equal(readFileSync(path, 'utf8').replace(/\r\n/g, '\n'), text, path + ' is out of date');
  else writeFileSync(path, text);
}
console.log(catalogue.length + ' balanced dice from ' + kits.length + ' source kits');

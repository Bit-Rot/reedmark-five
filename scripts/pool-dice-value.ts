
import type { Face, Kind } from '../src/model.ts';

/** Cinderbound's face model, evaluated against Pool's shared player and enemy intents. */
export const POOL_DICE_TOLERANCE = 0.75;
export const scorePrecision = (value: number) => Math.round(value * 1e6) / 1e6;

const expectedPips: Partial<Record<Kind, number>> = { steel: 1.45, bloodlust: .8, era: 1.4, defy: 1.5 };
const conditional: Partial<Record<Kind, number>> = {
  engage: .35, cruel: .25, pristine: .4, pair: .25, chain: .35, focus: .25, inspired: .28, trio: .3,
};
const perActivation: Partial<Record<Kind, number>> = {
  growth: .8, decay: -.8, copycat: 1.2, duplicate: 2.2, rampage: 1.3, shifter: .75,
  mandatory: -.25, stasis: -.15, sticky: -.25,
};
const fixedActions: Partial<Record<Kind, number>> = { recharge: 4, stun: 3, dodge: 4 };
const primaryRates: Partial<Record<Kind, number>> = { hit: 1, guard: 1, seep: 1.6, purge: 1, rerollGain: 3, selfHit: -1 };
const known = new Set<Kind>([
  'blank', 'hit', 'guard', 'rerollGain', 'stun', 'dodge', 'recharge', 'selfHit', 'seep', 'purge',
  'gearPain', 'cantrip', 'exhaust', 'growth', 'heavy', 'cleanse', 'steel', 'exert', 'copycat',
  'doubleUse', 'engage', 'bloodlust', 'duplicate', 'decay', 'chain', 'era', 'vulnerable', 'pair',
  'shifter', 'echo', 'pristine', 'stasis', 'sticky', 'trio', 'inspired', 'smith', 'repel', 'rampage',
  'cruel', 'focus', 'mandatory', 'quadUse', 'defy', 'inflictPain',
]);

export function poolFaceScore(face: Face): number {
  const [primary, ...extras] = face.parts;
  for (const part of face.parts) {
    if (!known.has(part.kind)) throw new Error('Unscored Pool effect: ' + part.kind);
  }
  if (face.target === 'none') return 0;
  const effects = new Set(extras.map(part => part.kind));
  const sum = (weights: Partial<Record<Kind, number>>) =>
    [...effects].reduce((value, kind) => value + (weights[kind] ?? 0), 0);
  const printed = effects.has('echo') ? 2.5 : primary.value;
  const pips = (printed + sum(expectedPips)) * Math.min(2.5, 1 + sum(conditional));
  const precision = effects.has('heavy') ? .95 : 1;
  const breadth = face.target === 'all' ? 1.65 : 1;
  const hit = primary.kind === 'hit' || primary.kind === 'seep';
  const targetRate = (hit ? (primaryRates[primary.kind] ?? 0) : 0) + sum({ seep: 1.3, vulnerable: .75 });
  const untargetedRate = (hit ? 0 : (primaryRates[primary.kind] ?? 0))
    + sum({ guard: .8, cleanse: .65, smith: .8, repel: .55 });
  const flat = (fixedActions[primary.kind] ?? 0) + sum({ repel: .45, inflictPain: 1.3 });
  // Self damage is paid once, including on a Cleave. Pips blocked by the player still consume Block.
  const pain = effects.has('gearPain') ? printed * .65 : 0;
  const single = effects.has('exhaust') && !effects.has('stasis');
  const exert = effects.has('exert');
  const manual = single || exert ? 1 : effects.has('quadUse') ? 2.8 : effects.has('doubleUse') ? 1.7 : 1;
  const auto = effects.has('cantrip') && !single && !exert ? 1 : 0;
  const availability = (single ? .82 : 1) * (exert ? .82 : 1);
  let persistent = sum(perActivation);
  if (single || effects.has('stasis')) {
    if (effects.has('growth')) persistent -= perActivation.growth!;
    if (effects.has('decay')) persistent -= perActivation.decay!;
  }
  return scorePrecision(Math.max(0, (manual + auto) * availability
    * (targetRate * pips * precision * breadth + untargetedRate * pips + flat + persistent - pain)));
}

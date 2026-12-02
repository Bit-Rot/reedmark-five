
import definitions from './pool-dice.json' with { type: 'json' };
import type { DieDefinition, Face, Kind, Part, Slot } from './model.ts';

/** Source layout order as printed on the die net. */
export const POOL_NET = ['left', 'center', 'top', 'bottom', 'right', 'far'] as const;
export type PoolFaceAction = 'blank' | 'damage' | 'block' | 'reroll' | 'stun' | 'dodge' | 'recharge' | 'selfDamage' | 'poison' | 'cleanse';
export const POOL_FACE_TAGS = {
  cleave: 'cleave',
  pain: 'gearPain',
  selfShield: 'guard',
  cantrip: 'cantrip',
  singleUse: 'exhaust',
  growth: 'growth',
  heavy: 'heavy',
  cleanse: 'cleanse',
  poison: 'seep',
  steel: 'steel',
  exert: 'exert',
  copycat: 'copycat',
  doubleUse: 'doubleUse',
  engage: 'engage',
  bloodlust: 'bloodlust',
  duplicate: 'duplicate',
  decay: 'decay',
  chain: 'chain',
  era: 'era',
  vulnerable: 'vulnerable',
  pair: 'pair',
  shifter: 'shifter',
  echo: 'echo',
  pristine: 'pristine',
  stasis: 'stasis',
  sticky: 'sticky',
  trio: 'trio',
  inspired: 'inspired',
  smith: 'smith',
  repel: 'repel',
  rampage: 'rampage',
  cruel: 'cruel',
  focus: 'focus',
  mandatory: 'mandatory',
  quadUse: 'quadUse',
  defy: 'defy',
  inflictPain: 'inflictPain',
} as const satisfies Record<string, Kind | 'cleave'>;
export type PoolFaceTag = keyof typeof POOL_FACE_TAGS;
export interface PoolFaceProfile {
  action: PoolFaceAction;
  pips: number;
  tags?: readonly PoolFaceTag[];
  all?: true;
}
export interface PoolDieProfile {
  id: string;
  name: string;
  tone: string;
  faces: readonly PoolFaceProfile[];
}

const baselines: Record<PoolFaceAction, readonly [Kind, Face['target']]> = {
  blank: ['blank', 'none'],
  damage: ['hit', 'enemy'],
  block: ['guard', 'self'],
  reroll: ['rerollGain', 'self'],
  stun: ['stun', 'enemy'],
  dodge: ['dodge', 'self'],
  recharge: ['recharge', 'die'],
  selfDamage: ['selfHit', 'self'],
  poison: ['seep', 'enemy'],
  cleanse: ['purge', 'self'],
};
const scalesWithPips = new Set<Kind>(['guard', 'seep', 'vulnerable', 'smith', 'repel', 'inflictPain']);

export function compilePoolFace(profile: PoolFaceProfile): Face {
  const [kind, baseTarget] = baselines[profile.action];
  const parts: Part[] = [{ kind, value: profile.pips }];
  const tags = profile.tags ?? [];
  const target = tags.includes('smith') ? 'die'
    : baseTarget === 'enemy' && (profile.all || tags.includes('cleave')) ? 'all' : baseTarget;
  for (const tag of tags) {
    if (tag === 'cleave') continue;
    const effect = POOL_FACE_TAGS[tag];
    if (scalesWithPips.has(effect)) parts.push({ kind: effect, value: profile.pips, linkedPips: true });
    else parts.push({ kind: effect, value: tag === 'growth' ? 1 : 0 });
  }
  return { target, parts };
}

export function linkFacePips(parts: readonly Part[], pips = parts[0]?.value ?? 0): readonly Part[] {
  return parts.some(part => part.linkedPips)
    ? parts.map(part => part.linkedPips ? { ...part, value: pips } : part) : parts;
}

export const POOL_DISCOVERY_PROFILES = definitions as readonly PoolDieProfile[];
export const POOL_DISCOVERIES: Readonly<Record<string, DieDefinition>> = Object.fromEntries(POOL_DISCOVERY_PROFILES.map(profile => [
  profile.id,
  {
    name: profile.name, tone: profile.tone,
    faces: Object.fromEntries(POOL_NET.map((slot, index) => [slot, { ...compilePoolFace(profile.faces[index]), id: profile.id + '_' + slot }])) as Record<Slot, Face>,
  },
]));

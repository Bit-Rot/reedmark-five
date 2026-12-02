
export const POOL_DIE_EFFECTS = {
  stun: ['Stun', '✴', 'Cancel this enemy’s remaining actions this turn. The enemy must have no more HP than you.'],
  dodge: ['Dodge', '↝', 'Avoid attacks and direct hazards against you at the end of this turn.'],
  rampage: ['Rampage', '⚔', 'Use this die again if its attack defeats an enemy.'],
  recharge: ['Recharge', '↺', 'Refresh another spent die. A die can receive Recharge once per turn.'],
  selfHit: ['Self hit', '✢', 'Deal damage to yourself. Block absorbs the damage.'],
  mandatory: ['Mandatory', '!', 'If this face can still be played, it activates when you end your turn.'],
  quadUse: ['Four uses', 'Ⅳ', 'You can play this face four times in a turn.'],
  focus: ['Focus', '◎', 'Double the pips if the last die you played targeted the same target.'],
  pristine: ['Pristine', '◇', 'Double the pips while you are at full HP.'],
  cruel: ['Cruel', '▼', 'Double the pips against an enemy at half HP or lower.'],
  defy: ['Defy', '⬟', 'Add one pip per point of incoming attack damage.'],
  smith: ['Smith', '✚', 'Add that many Damage and Block pips to the chosen die’s faces this turn.'],
  repel: ['Repel', '✧', 'Deal that much damage to each enemy preparing an attack.'],
  inflictPain: ['Inflict Pain', '✢', 'This enemy takes that much damage each time it acts this turn. Block absorbs the damage.'],
  purge: ['Cleanse', '✧', 'Clear that much Burn, enemy-applied Pain, Corruption, and Petrify.'],
} as const;
export type PoolDieEffect = keyof typeof POOL_DIE_EFFECTS;
export const POOL_DIE_FLAGS: readonly PoolDieEffect[] = [
  'stun', 'dodge', 'rampage', 'recharge', 'mandatory', 'quadUse', 'focus', 'pristine', 'cruel', 'defy',
];


import type { Face, Part, Slot } from './model.ts';

export const EQUIPMENT_KEYWORDS = {
  sticky: ['Sticky', '⏸', 'This face cannot be rerolled.'],
  stasis: ['Stasis', '◆', 'Later equipment and face replacements cannot change this face.'],
  treble: ['Treble', '×3', 'This face’s double-pip keyword bonuses triple its pips instead.'],
  heavy: ['Heavy', '▲', 'Can only target a living enemy tied for the most HP.'],
  eliminate: ['Finisher', '▼', 'Can only target a living enemy tied for the least HP.'],
  picky: ['Exact strike', '=', 'The enemy must have HP equal to this face’s Damage pips.'],
  rerollGain: ['Reroll', '↻', 'Gain rerolls immediately on a roll, or for the next turn if played after Commit.'],
  patient: ['Patient', '◷', 'Double this face’s pips if this die did not act last turn.'],
  undergrowth: ['Opposite growth', '↔', 'After playing, add 1 pip to the opposite face for the rest of the fight.'],
  copycat: ['Copycat', '≋', 'Borrow compatible keywords from the last die you played this turn.'],
  bloodlust: ['Bloodlust', '✦', 'Add 1 pip per living enemy below its maximum HP.'],
  rite: ['Rite', '✧', 'Spend the other unspent dice in the row and add 1 pip for each one spent.'],
  cleanse: ['Cleanse', '✧', 'Clear Burn, enemy-applied Pain, Corruption, and Petrify. The face’s pips determine how much it clears.'],
  enduring: ['Enduring', '◈', 'Keep this face’s keywords when an item replaces it.'],
  wham: ['Against Block', '⬟', 'Double the pips against a target with Block.'],
  decay: ['Decay', '↓', 'After playing, this face loses 1 pip for the rest of the fight.'],
  steel: ['Steel', '⬟', 'Add 1 pip for every point of Block you currently have.'],
  duplicate: ['Duplicate', '▣', 'Copy this face onto other dice for this turn.'],
  terminalTarget: ['At one HP', 'Ⅰ', 'Double the pips against a target with exactly 1 HP.'],
  era: ['Era', '◷', 'Add 1 pip for each turn that has elapsed in this fight.'],
  doubleUse: ['Double use', 'Ⅱ', 'You can play this face twice in a turn.'],
  duel: ['Duel', '⚔', 'Double damage against an enemy preparing an attack.'],
  sameHp: ['Matched HP', '=', 'Double damage against an enemy with the same HP as you.'],
  lowerHp: ['Lower HP', '▼', 'Double damage against an enemy with less HP than you.'],
  higherHp: ['Higher HP', '▲', 'Double damage against an enemy with more HP than you.'],
  dogma: ['Keep effect', '◆', 'A face replacement changes the pips only.'],
  shifter: ['Shifting', '✥', 'Gain a different compatible keyword each turn.'],
  hoard: ['Hoard', '▦', 'Add 1 pip per unequipped item.'],
  lead: ['Lead', '➜', 'Add this face’s pips to other dice’s Damage faces for the rest of the turn.'],
  chain: ['Chain', '⛓', 'Double the pips if this face shares a keyword with the last die you played.'],
  fightBoost: ['Hone', '✚', 'Gain Block and add that many Damage and Block pips to the chosen die’s faces for the fight.'],
  gearPain: ['Pain', '✢', 'Take this face’s pips as damage after it activates. Block absorbs the damage.'],
  ego: ['Self bonus', '⬟', 'Double the pips when this face targets you.'],
  engage: ['Full HP target', '✦', 'Double the pips against a target at full HP.'],
} as const;

export type EquipmentKeyword = keyof typeof EQUIPMENT_KEYWORDS;
type Selector = {
  slots?: readonly Slot[];
  match?: 'damage' | 'basicDamage' | 'blank' | 'enemy';
  minPips?: number;
  pips?: number;
};
type Keyword = Exclude<EquipmentKeyword, 'rerollGain'> | 'cantrip' | 'exhaust' | 'growth' | 'trio';
export type EquipmentPassive = 'keepBlock' | 'blockBonus' | 'startBlock' | 'extraRerolls';
export type EquipmentEdit = Selector & (
  | { kind: 'edit'; delta?: number | readonly number[]; add?: readonly Keyword[]; remove?: 'all' | 'harmful' }
  | { kind: 'replace'; faces: readonly Face[]; when?: 'evenTurn' }
  | { kind: 'copy'; from: Slot }
  | { kind: 'neighbor'; offset: -1 | 1 }
  | { kind: 'flip' }
  | { kind: 'passive'; effect: EquipmentPassive; value: number }
  | { kind: 'crowdBlock' }
  | { kind: 'borrowGear' }
);

interface Equipment {
  tier: 2 | 3 | 4 | 5;
  source: string;
  name: string;
  description: string;
  icon: 'hit' | 'guard' | 'cleave' | 'cantrip' | 'growth' | 'salvage' | 'boost' | EquipmentKeyword;
  edits: readonly EquipmentEdit[];
}

const row = ['left', 'center', 'right', 'far'] as const;
const wings = ['top', 'bottom'] as const;
const column = ['top', 'center', 'bottom'] as const;
const leftTwo = ['left', 'center'] as const;
const rightTwo = ['right', 'far'] as const;
const rightThree = ['center', 'right', 'far'] as const;
const indexed = ['left', 'center', 'top', 'bottom', 'right', 'far'] as const;

const edit = (selector: Selector, effects: Pick<Extract<EquipmentEdit, { kind: 'edit' }>, 'add' | 'delta' | 'remove'>): EquipmentEdit => ({
  kind: 'edit', ...selector, ...effects,
});
const add = (slots: readonly Slot[], ...keywords: Keyword[]) => edit({ slots }, { add: keywords });
const replace = (slots: readonly Slot[], ...faces: Face[]): EquipmentEdit => ({ kind: 'replace', slots, faces });
const copy = (from: Slot, slots: readonly Slot[]): EquipmentEdit => ({ kind: 'copy', slots, from });
const passive = (effect: EquipmentPassive, value: number): EquipmentEdit => ({ kind: 'passive', effect, value });
const keywordParts = (...keywords: Keyword[]): Part[] => keywords.map(kind => ({ kind, value: kind === 'growth' ? 1 : 0 }));
const hit = (value: number, ...keywords: Keyword[]): Face => ({ target: 'enemy', parts: [{ kind: 'hit', value }, ...keywordParts(...keywords)] });
const guard = (value: number, ...keywords: Keyword[]): Face => ({ target: 'self', parts: [{ kind: 'guard', value }, ...keywordParts(...keywords)] });
const blank: Face = { target: 'none', parts: [{ kind: 'blank', value: 0 }] };
const reroll: Face = { target: 'self', parts: [{ kind: 'rerollGain', value: 1 }, ...keywordParts('cantrip')] };
const poison: Face = { target: 'enemy', parts: [{ kind: 'hit', value: 2 }, { kind: 'seep', value: 2 }] };
const hook: Face = { target: 'enemy', parts: [{ kind: 'hit', value: 1 }, { kind: 'vulnerable', value: 1 }] };
const cleave: Face = { ...hit(1), target: 'all' };

function item(
  tier: Equipment['tier'], source: string, name: string, icon: Equipment['icon'], description: string, ...edits: EquipmentEdit[]
): Equipment {
  return { tier, source, name, description, icon, edits };
}

export const EQUIPMENT: Readonly<Record<string, Equipment>> = Object.freeze({
  'gauging-pin': item(2, 'Needle', 'Gauging Pin', 'picky', 'Add 2 pips to targeted attacks. Their target must have exactly that much HP.',
    edit({ match: 'enemy' }, { add: ['picky'], delta: 2 })),
  'frost-clasp': item(2, 'Ice Cube', 'Frost Clasp', 'stasis', 'Keep the left face safe from later item edits and face replacements.',
    add(['left'], 'stasis')),
  'garrison-kit': item(2, 'Worn Arms', 'Garrison Kit', 'guard', 'Put 2 Damage on top and 2 Block on bottom.',
    replace(wings, hit(2), guard(2))),
  'turned-plate': item(2, 'Origami', 'Turned Plate', 'duplicate', 'Swap every face with the one across from it.', { kind: 'flip' }),
  'skewed-counterweight': item(2, 'Ace of Spades', 'Skewed Counterweight', 'hit', 'Add 2 pips to the left face and subtract 2 from the other faces.',
    edit({ slots: indexed }, { delta: [2, -2, -2, -2, -2, -2] })),
  'outer-band': item(2, 'Citrine Ring', 'Outer Band', 'boost', 'Add 1 pip to the far-right face.', edit({ slots: ['far'] }, { delta: 1 })),
  'quarry-maul': item(2, 'Big Hammer', 'Quarry Maul', 'heavy', 'Put a 5-Damage Heavy attack on the left and blank the center.',
    replace(leftTwo, hit(5, 'heavy'), blank)),
  'spring-needles': item(2, 'Twin Daggers', 'Spring Needles', 'cantrip', 'Put a 1-Damage Cantrip on top and bottom.',
    replace(wings, hit(1, 'cantrip'))),
  'center-stamp': item(2, 'Peaked Cap', 'Center Stamp', 'duplicate', 'Copy the center face onto the left.', copy('center', ['left'])),
  'cracking-mallet': item(2, 'Clumsy Hammer', 'Cracking Mallet', 'eliminate',
    'Put a 5-Damage attack on top that can only target an enemy tied for the least HP and the most HP.', replace(['top'], hit(5, 'heavy', 'eliminate'))),
  'gate-slab': item(2, 'Tower Shield', 'Gate Slab', 'guard', 'Put 10 Block in the center.', replace(['center'], guard(10))),
  'eccentric-coil': item(2, 'Square Wheel', 'Eccentric Coil', 'rerollGain', 'The center gains a reroll and Cantrip. Blank the two right faces.',
    replace(rightThree, reroll, blank, blank)),
  'barbed-coil': item(2, 'Silver Imp', 'Barbed Coil', 'gearPain', 'Top and bottom gain a reroll, Cantrip, and Pain.',
    replace(wings, { ...reroll, parts: [...reroll.parts, ...keywordParts('gearPain')] })),
  'friable-grips': item(2, 'Wandify', 'Friable Grips', 'boost', 'Add 1 pip to the two right faces. Playing either blanks it for the fight.',
    edit({ slots: rightTwo }, { add: ['exhaust'], delta: 1 })),
  'outer-mold': item(2, 'Leather Gloves', 'Outer Mold', 'duplicate', 'Copy the far-right face onto the top and bottom.',
    copy('far', wings)),
  'triple-notch': item(2, 'Clef', 'Triple Notch', 'treble', 'Double-pip keyword bonuses triple the pips on the two left faces.',
    add(leftTwo, 'treble')),
  'interlocking-scales': item(2, 'Quicksilver', 'Interlocking Scales', 'guard', 'Keep unspent Block from one turn to the next.',
    passive('keepBlock', 1)),
  'crooked-weight': item(2, 'Clover', 'Crooked Weight', 'boost', 'Add 1 pip to the left face and subtract 2 from the center.',
    edit({ slots: leftTwo }, { delta: [1, -2] })),
  'padded-wrap': item(2, 'Duvet', 'Padded Wrap', 'patient', 'Double the pips of the center and two right faces if this die did not act last turn.',
    add(rightThree, 'patient')),
  'rooted-burr': item(2, 'Wild Seeds', 'Rooted Burr', 'undergrowth', 'After either left face is played, add 1 pip to its opposite face for the fight.',
    add(leftTwo, 'undergrowth')),

  'side-stamp': item(3, 'Kilt', 'Side Stamp', 'duplicate', 'Copy the right face onto the far right.', copy('right', ['far'])),
  'crown-mold': item(3, 'Polearm', 'Crown Mold', 'duplicate', 'Replace every Damage face with a copy of the top face.',
    { kind: 'copy', match: 'damage', from: 'top' }),
  'mirror-knife': item(3, 'Flickering Blade', 'Mirror Knife', 'copycat', 'Put a 1-Damage Copycat attack on the far right.',
    replace(['far'], hit(1, 'copycat'))),
  'gouged-buckler': item(3, 'Buckler', 'Gouged Buckler', 'bloodlust', 'Put 3 Block in the center. Add 1 Block for each wounded living enemy.',
    replace(['center'], guard(3, 'bloodlust'))),
  'tribute-bell': item(3, 'Incense', 'Tribute Bell', 'rite', 'Playing the top face spends the other unplayed dice and adds 1 pip for each.',
    add(['top'], 'rite')),
  'washstone': item(3, 'Juice', 'Washstone', 'cleanse', 'The left face clears negative effects from you and this die based on its pips.',
    add(['left'], 'cleanse')),
  'etched-lining': item(3, 'Ash', 'Etched Lining', 'enduring', 'The center and right faces keep their keywords when replaced.',
    add(['center', 'right'], 'enduring')),
  'grip-tacks': item(3, 'Lead Boots', 'Grip Tacks', 'sticky', 'Add 1 pip to each pip face. This die cannot be rerolled.',
    edit({}, { delta: 1, add: ['sticky'] })),
  'riveted-crest': item(3, 'Iron Pendant', 'Riveted Crest', 'guard', 'Each time you gain Block from a face, gain 1 extra Block.',
    passive('blockBonus', 1)),
  'keen-file': item(3, 'Whetstone', 'Keen File', 'hit', 'Add 1 pip to plain, single-hit Damage faces.',
    edit({ match: 'basicDamage' }, { delta: 1 })),
  'upper-template': item(3, 'Ladder', 'Upper Template', 'duplicate', 'Copy the previous die’s permanent center face into this die’s center.',
    { kind: 'neighbor', slots: ['center'], offset: -1 }),
  'shield-lure': item(3, 'Magnet', 'Shield Lure', 'wham', 'Double the pips on the two right faces when their target has Block.',
    add(rightTwo, 'wham')),
  'root-rot': item(3, 'Smelly Manure', 'Root Rot', 'growth', 'Top and bottom gain a pip after each play. The four horizontal faces lose a pip after each play.',
    add(wings, 'growth'), add(row, 'decay')),
  'third-beat': item(3, 'Three of a Kind', 'Third Beat', 'growth', 'The far-right face triples its pips if the last two dice had matching pips.',
    add(['far'], 'trio')),
  'lower-template': item(3, 'Diving Suit', 'Lower Template', 'duplicate', 'Copy the two permanent right faces from the next die into the matching slots.',
    { kind: 'neighbor', slots: rightTwo, offset: 1 }),
  'watch-verse': item(3, 'Poem', 'Watch Verse', 'cantrip', 'Put 1 Block with Cantrip on top, 1 Block in the center, and 1 Damage with Cantrip on bottom.',
    replace(column, guard(1, 'cantrip'), guard(1), hit(1, 'cantrip'))),
  'echo-plating': item(3, 'Aegis', 'Echo Plating', 'steel', 'Put 1 Block and Steel in the center. When played, copy that face onto the other dice this turn.',
    replace(['center'], guard(1, 'steel', 'duplicate'))),
  'last-notch': item(3, 'Relic', 'Last Notch', 'terminalTarget', 'Double face pips against a target with exactly 1 HP.',
    edit({}, { add: ['terminalTarget'] })),
  'alternating-hunt': item(3, 'Full Moon', 'Alternating Hunt', 'cleave', 'On even turns, left and center deal 3 and 1 Damage, right and far right deal 3 and 1 Damage, and top and bottom deal 4 Damage. The 1-Damage faces hit every enemy.',
    { kind: 'replace', slots: ['top', 'bottom', 'left', 'right', 'center', 'far'], faces: [hit(4), hit(4), hit(3), hit(3), cleave, cleave], when: 'evenTurn' }),
  'spent-fuse': item(3, 'Dynamo', 'Spent Fuse', 'era', 'The two right faces gain 1 pip per elapsed turn. Playing either blanks it for the fight.',
    add(rightTwo, 'exhaust', 'era')),

  'river-steel': item(4, 'Shortsword', 'River Steel', 'hit', 'Put 2 Damage on the two right faces.', replace(rightTwo, hit(2))),
  'sleeve-blade': item(4, 'Wristblade', 'Sleeve Blade', 'doubleUse', 'Fill blank faces with 1-Damage attacks that can be played twice in a turn.',
    { kind: 'replace', match: 'blank', faces: [hit(1, 'doubleUse')] }),
  'watch-plate': item(4, 'Enchanted Shield', 'Watch Plate', 'guard', 'Gain 1 Block at the start of each turn.',
    passive('startBlock', 1)),
  'barbed-hook': item(4, 'Harpoon', 'Barbed Hook', 'hit', 'Put 1 Damage and 1 Vulnerable on the far-right face.', replace(['far'], hook)),
  'scattershot': item(4, 'Splitting Arrows', 'Scattershot', 'cleave', 'Put a 1-Damage attack that hits every enemy on both right faces.',
    replace(rightTwo, cleave)),
  'venom-setting': item(4, 'Hissing Ring', 'Venom Setting', 'hit', 'Put 2 Damage and 2 Poison in the center.', replace(['center'], poison)),
  'barbed-setting': item(4, 'Demon Eye', 'Barbed Setting', 'gearPain', 'Add 2 pips and Pain to the left face.',
    edit({ slots: ['left'] }, { add: ['gearPain'], delta: 2 })),
  'duelist-trigger': item(4, 'Duelling Pistol', 'Duelist’s Trigger', 'duel', 'The left face deals double damage to an enemy preparing an attack.',
    add(['left'], 'duel')),
  'trailing-spur': item(4, 'Updog', 'Trailing Spur', 'lowerHp', 'The top face deals double damage to enemies with less HP than you.',
    add(['top'], 'lowerHp')),
  'quick-lacquer': item(4, 'Ink Bottle', 'Quick Lacquer', 'cantrip', 'Fill blanks with 1 Block and Cantrip.',
    { kind: 'replace', match: 'blank', faces: [guard(1, 'cantrip')] }),
  'smoothing-stone': item(4, 'Eyepatch', 'Smoothing Stone', 'cleanse', 'Strip keywords from the left face.',
    edit({ slots: ['left'] }, { remove: 'all' })),
  'tempered-lining': item(4, 'Inner Strength', 'Tempered Lining', 'cleanse', 'Strip harmful keywords from all faces.',
    edit({}, { remove: 'harmful' })),
  'amber-seed': item(4, 'Glowing Egg', 'Amber Seed', 'growth', 'The left face gains 1 pip after each play for the rest of the fight.',
    add(['left'], 'growth')),
  'slow-winding-spring': item(4, 'Cocoon', 'Slow-Winding Spring', 'era', 'Subtract 1 pip from each pip face, then add 1 for every elapsed turn.',
    edit({}, { add: ['era'], delta: -1 })),
  'shoulder-weight': item(4, 'Pauldron', 'Shoulder Weight', 'boost', 'Add 2 pips to the top face and subtract 2 from the bottom.',
    edit({ slots: wings }, { delta: [2, -2] })),
  'tumbling-cog': item(4, 'Gizmo', 'Tumbling Cog', 'shifter', 'The two right faces gain a shifting keyword each turn.',
    add(rightTwo, 'shifter')),

  'crown-stamp': item(5, 'Dragonhide Gloves', 'Crown Stamp', 'duplicate', 'Copy the center face to the top and bottom.', copy('center', wings)),
  'ratchet-wheel': item(5, 'Cracked Wheel', 'Ratchet Wheel', 'sticky', 'Gain one extra reroll each turn. This die cannot be rerolled.',
    edit({}, { add: ['sticky'] }), passive('extraRerolls', 1)),
  'splintered-grip': item(5, 'Wand Grips', 'Splintered Grip', 'boost', 'Add 2 pips to the left face. Playing it blanks it for the fight.',
    edit({ slots: ['left'] }, { delta: 2, add: ['exhaust'] })),
  'balance-spur': item(5, 'Poodle', 'Balance Spur', 'sameHp', 'Attacks on the middle column deal double damage to enemies with the same HP as you.',
    add(column, 'sameHp')),
  'fixed-etching': item(5, 'Decree', 'Fixed Etching', 'dogma', 'Face replacements change this die’s pips and keep its effects.',
    edit({}, { add: ['dogma'] })),
  'rime-case': item(5, 'Crystallise', 'Rime Case', 'stasis', 'Keep all six faces safe from later item edits and face replacements.',
    edit({}, { add: ['stasis'] })),
  'fourfold-edge': item(5, 'Longsword', 'Fourfold Edge', 'hit', 'Put 3 Damage on all four horizontal faces.', replace(row, hit(3))),
  'shelter-chime': item(5, 'Enchanted Harp', 'Shelter Chime', 'guard', 'Put 2 shared Block in the center.', replace(['center'], guard(2))),
  'three-mark-stone': item(5, 'Ordinary Triangle', 'Three-Mark Stone', 'boost', 'Give 3-pip faces one extra pip.',
    edit({ pips: 3 }, { delta: 1 })),
  'opening-lens': item(5, 'Monocle', 'Opening Lens', 'engage', 'The center face doubles its pips against a target at full HP.',
    add(['center'], 'engage')),
  'rinsing-glyph': item(5, 'Glyph of Purity', 'Rinsing Glyph', 'cleanse', 'Playing the top or bottom face clears negative effects from you and this die based on its pips.',
    add(wings, 'cleanse')),
  'siege-latch': item(5, 'Door', 'Siege Latch', 'guard', 'Add 2 pips to Block faces while at least four enemies are alive.',
    { kind: 'crowdBlock' }),
  'resonant-prism': item(5, 'Polished Emerald', 'Resonant Prism', 'duplicate', 'Borrow the effects of tier 2–4 items equipped on other dice.',
    { kind: 'borrowGear' }),
  'stash-key': item(5, 'Treasure Chest', 'Stash Key', 'hoard', 'The left face adds 1 pip per loose item in the bag. Playing it blanks it for the fight.',
    add(['left'], 'hoard', 'exhaust')),
  'defiant-spur': item(5, 'Sling', 'Defiant Spur', 'higherHp', 'The bottom face deals double damage to enemies with more HP than you.',
    add(['bottom'], 'higherHp')),
  'rally-spike': item(5, 'Sceptre', 'Rally Spike', 'lead', 'Put 1 Damage on the left. Playing it adds its pips to the other dice’s attacks this turn.',
    replace(['left'], hit(1, 'lead'))),
  'paired-links': item(5, 'Nunchaku', 'Paired Links', 'chain', 'The top and bottom double their pips if they share a keyword with the last die played.',
    add(wings, 'chain')),
  'headlong-spark': item(5, 'Early Grave', 'Headlong Spark', 'cantrip', 'Faces with at least 3 pips gain Cantrip and Pain.',
    edit({ minPips: 3 }, { add: ['gearPain', 'cantrip'] })),
  'uneven-current': item(5, 'Water', 'Uneven Current', 'boost', 'From left to far right, adjust the four horizontal faces by +1, −1, +1, and −1.',
    edit({ slots: row }, { delta: [1, -1, 1, -1] })),
  'levy-cup': item(5, 'Cauldron', 'Levy Cup', 'rite', 'Add 1 pip to the center. Playing that face spends the other unplayed dice and adds 1 pip for each.',
    edit({ slots: ['center'] }, { delta: 1, add: ['rite'] })),
  'honing-rod': item(5, 'Enhance Wand', 'Honing Rod', 'fightBoost', 'The top grants 1 Block and gives another die +1 Damage and Block pip on its faces for the fight. The top blanks after use.',
    replace(['top'], { target: 'die', parts: [{ kind: 'guard', value: 1 }, { kind: 'fightBoost', value: 0 }, ...keywordParts('exhaust')] })),
});

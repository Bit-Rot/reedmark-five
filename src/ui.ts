import { DICE, ITEMS } from './content.ts';
import { EFFECTS, effectDescription, effectUrl, faceEffects, faceImageUrl, modifierAmount, showsEffectAmount } from './effects.ts';
import type { EffectKey } from './effects.ts';
import { combatFaceFor, effectiveParts, faceFor } from './game.ts';
import { SLOTS } from './model.ts';
import type { Die, Face, Part, State } from './model.ts';

type Child = HTMLElement | string | null | undefined;

export function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  for (const child of children) if (child !== null && child !== undefined) node.append(child);
  return node;
}

export function button(className: string, action: string, label: string, ...children: Child[]): HTMLButtonElement {
  const node = element('button', className, ...children);
  node.type = 'button';
  node.dataset.action = action;
  node.setAttribute('aria-label', label);
  node.dataset.focus = action;
  return node;
}

export function caption(value: string): HTMLElement {
  return element('span', 'eyebrow', value);
}

function amount(part: Part): string {
  if (!showsEffectAmount(part.kind)) return modifierAmount(part);
  return `${part.value}${part.count && part.count > 1 ? `×${part.count}` : ''}`;
}

export function faceText(face: Face, boost = 0): string {
  const parts = effectiveParts(face, boost).map(part => `${amount(part)} ${EFFECTS[part.kind].name}`.trim()).join(', ');
  const text = face.target === 'all' ? `${parts}, all enemies` : parts;
  return face.salvage ? `${text}, reroll for ${face.salvage} Block` : text;
}

/** An effect icon; `image` (a face image path) replaces the effect's own icon when given. */
/** How each camp upgrade is shown to the player. */
export const UPGRADE_INFO: Record<string, { name: string; effect: EffectKey; text: string }> = {
  cantrip: { name: 'Cantrip', effect: 'cantrip', text: 'Fires by itself when rolled, and the die can still be played.' },
  selfShield: { name: 'Self shield', effect: 'guard', text: 'Also gain Block equal to the damage.' },
  inspired: { name: 'Inspired', effect: 'inspired', text: 'Doubled if the die played just before had more pips.' },
  growth: { name: 'Growth', effect: 'growth', text: 'Gains pips each time it is played, for the rest of the fight.' },
  weak: { name: 'Weak', effect: 'weak', text: 'Also makes the enemy Weak.' },
  vulnerable: { name: 'Vulnerable', effect: 'vulnerable', text: 'Also makes the enemy Vulnerable.' },
  cleave: { name: 'Cleave', effect: 'cleave', text: 'Hits every enemy, with no target to pick.' },
};

export function upgradeLabel(upgrade: { keyword: string; x?: number }): string {
  const info = UPGRADE_INFO[upgrade.keyword];
  return `${info?.name ?? upgrade.keyword}${upgrade.x !== undefined ? ` ${upgrade.x}` : ''}`;
}

export function effectIcon(kind: EffectKey, image?: string): HTMLElement {
  const url = image ? faceImageUrl(image) : effectUrl(kind);
  const effect = EFFECTS[kind];
  const node = element('span', `effect-icon effect-icon--${kind}`);
  node.style.setProperty('--effect-color', effect.color);
  node.setAttribute('aria-hidden', 'true');
  if (url) {
    const img = element('img');
    img.alt = '';
    img.draggable = false;
    img.addEventListener('error', () => img.replaceWith(effect.symbol), { once: true });
    img.src = url;
    node.append(img);
  } else {
    node.textContent = effect.symbol;
  }
  return node;
}

type ChipStyle = 'icons' | 'labels';

export function effectChip(kind: EffectKey, value: number | string, image?: string, style: ChipStyle = 'icons'): HTMLElement {
  const label = style === 'labels' ? element('span', 'chip-label', `${value} ${EFFECTS[kind].name}`.trim()) : String(value);
  return element('span', `chip chip--${kind}`, effectIcon(kind, image), label);
}

function faceChip(part: Part, image?: string, style?: ChipStyle): HTMLElement {
  const chip = effectChip(part.kind, amount(part), image, style);
  if (part.active) chip.classList.add('is-ready');
  return chip;
}

export function chips(face: Face, boost = 0, style: ChipStyle = 'icons'): HTMLElement {
  const row = element('span', 'chips');
  effectiveParts(face, boost).forEach((part, i) => row.append(faceChip(part, i === 0 ? face.image : undefined, style)));
  if (face.target === 'all') row.append(effectChip('cleave', '', undefined, style));
  if (face.salvage) row.append(effectChip('salvage', face.salvage, undefined, style));
  row.setAttribute('aria-hidden', 'true');
  return row;
}

export function faceEmblem(face: Face): HTMLElement {
  const [primary, ...rest] = face.parts;
  const emblem = element('span', 'face-emblem', effectIcon(primary.kind, face.image), element('span', 'face-amount', amount(primary)));
  const extra = element('span', 'face-extra');
  for (const part of rest) extra.append(faceChip(part));
  if (face.target === 'all') extra.append(effectChip('cleave', ''));
  if (face.salvage) extra.append(effectChip('salvage', face.salvage));
  if (extra.childElementCount) emblem.append(extra);
  emblem.setAttribute('aria-hidden', 'true');
  return emblem;
}

interface FaceHint {
  face: Face;
  boost: number;
  before?: Face;
}

const hints = new WeakMap<HTMLElement, FaceHint>();

export function helpOn(node: HTMLElement, face: Face, boost = 0, before?: Face): void {
  node.dataset.faceHelp = 'true';
  hints.set(node, { face, boost, before });
}

const slotNames = { left: 'Left', center: 'Center', right: 'Right', far: 'Far right', top: 'Top', bottom: 'Bottom' };

export function faceNet(die: Die, result?: Die, interactive = false, battle?: State): HTMLElement {
  const grid = element('div', 'face-net');
  grid.setAttribute('aria-label', 'Die faces');
  for (const slot of SLOTS) {
    const before = battle ? combatFaceFor(battle, die, slot) : faceFor(die, slot);
    const after = result ? (battle ? combatFaceFor(battle, result, slot) : faceFor(result, slot)) : before;
    const changed = !!result && JSON.stringify(before) !== JSON.stringify(after);
    const tile = element('span', `net-tile net-tile--${slot}${changed ? ' is-changed' : ''}`, faceEmblem(after));
    tile.dataset.slot = slot;
    tile.setAttribute('aria-label', `${slotNames[slot]}, ${faceText(after)}`);
    if (interactive) tile.tabIndex = 0;
    helpOn(tile, after, 0, changed ? before : undefined);
    grid.append(tile);
  }
  return grid;
}

export function itemNet(itemId: string, interactive = false): HTMLElement {
  const item = ITEMS[itemId];
  const grid = element('div', 'face-net item-net');
  for (const slot of SLOTS) {
    const face = item.edits[slot];
    const tile = element('span', `net-tile net-tile--${slot}${face ? ' is-changed' : ' is-empty'}`, face ? faceEmblem(face) : '·');
    tile.dataset.slot = slot;
    if (face) {
      tile.setAttribute('aria-label', `${slotNames[slot]}, ${faceText(face)}`);
      if (interactive) tile.tabIndex = 0;
      helpOn(tile, face);
    } else tile.setAttribute('aria-hidden', 'true');
    grid.append(tile);
  }
  return grid;
}

function hintAt(target: EventTarget | null): HTMLElement | null {
  return target instanceof Element ? target.closest<HTMLElement>('[data-face-help]') : null;
}

export class FaceTooltips {
  private active: HTMLElement | null = null;
  private panel = element('aside', 'face-tooltip');

  constructor(private root: HTMLElement, private suppressed: () => boolean) {
    this.panel.id = 'reedmark-face-tooltip';
    this.panel.setAttribute('role', 'tooltip');
    const touchOnly = matchMedia('(pointer: coarse) and (any-hover: none)');
    const isTouchPointer = (event: PointerEvent) => event.pointerType === 'touch' || event.pointerType === 'pen';
    let input: 'pointer' | 'touch' | 'keyboard' = touchOnly.matches ? 'touch' : 'pointer';
    const showHint = (anchor: HTMLElement | null) => {
      if (input === 'touch' && anchor?.hasAttribute('data-die')) this.hide();
      else this.show(anchor);
    };
    root.addEventListener('pointerdown', event => {
      input = isTouchPointer(event) || touchOnly.matches ? 'touch' : 'pointer';
      if (input === 'touch') this.hide();
    }, true);
    document.addEventListener('keydown', () => { input = 'keyboard'; }, true);
    root.addEventListener('pointermove', event => {
      if (input === 'keyboard' && !isTouchPointer(event) && (event.movementX || event.movementY)) {
        input = 'pointer';
        showHint(hintAt(event.target));
      }
    });
    // Closing an inspection can reveal the canvas under a stationary pointer.
    // Keep the keyboard focus hint until the pointer actually moves.
    root.addEventListener('pointerover', event => {
      if (input !== 'keyboard' && !isTouchPointer(event)) showHint(hintAt(event.target));
    });
    root.addEventListener('pointerout', event => {
      if (input !== 'keyboard' && !isTouchPointer(event) && hintAt(event.target) !== hintAt(event.relatedTarget)) {
        showHint(hintAt(event.relatedTarget));
      }
    });
    root.addEventListener('focusin', event => showHint(hintAt(event.target)));
    root.addEventListener('focusout', event => {
      if (hintAt(event.target) !== hintAt(event.relatedTarget)) showHint(hintAt(event.relatedTarget));
    });
    root.addEventListener('click', event => {
      const focus = hintAt(event.target);
      if (!focus || focus.classList.contains('net-tile')
        || (focus.hasAttribute('data-die') && focus.closest('[data-formation]'))) showHint(focus);
    });
    root.addEventListener('scroll', () => this.hide(), { capture: true, passive: true });
    window.addEventListener('resize', () => this.hide(), { passive: true });
    window.addEventListener('blur', () => this.hide());
  }

  hide(): void {
    this.active?.removeAttribute('aria-describedby');
    this.active = null;
    this.panel.remove();
  }

  private show(anchor: HTMLElement | null): void {
    if (!anchor || !anchor.isConnected || this.suppressed()) {
      this.hide();
      return;
    }
    if (this.active === anchor) return;
    this.hide();
    const hint = hints.get(anchor);
    if (!hint) return;
    const { face, boost, before } = hint;
    const definitions = element('dl', 'effect-definitions');
    for (const kind of faceEffects(face)) {
      const effect = EFFECTS[kind];
      definitions.append(element('div', 'effect-definition',
        element('dt', '', effectIcon(kind), effect.name), element('dd', '', effectDescription(kind, face.parts.find(part => part.kind === kind)))));
    }
    this.panel.replaceChildren(
      element('strong', 'face-tooltip-heading', faceText(face, boost)),
      ...(before ? [element('p', 'face-tooltip-before', `Before · ${faceText(before)}`)] : []),
      definitions,
    );
    const layout = anchor.closest('.die-inspection');
    const host = layout instanceof HTMLDialogElement ? layout : this.root;
    host.append(this.panel);
    this.active = anchor;
    anchor.setAttribute('aria-describedby', this.panel.id);
    if (layout) {
      const card = layout.getBoundingClientRect();
      const { width, height } = this.panel.getBoundingClientRect();
      const gutter = 10;
      const x = card.right + width + 2 * gutter <= innerWidth ? card.right + gutter
        : card.left >= width + 2 * gutter ? card.left - width - gutter : null;
      if (x !== null) {
        const top = Math.max(gutter, Math.min(card.top, innerHeight - height - gutter));
        this.panel.style.left = `${x}px`;
        this.panel.style.top = `${top}px`;
        return;
      }
      positionFloater(this.panel, card, true);
      return;
    }
    positionFloater(this.panel, anchor.getBoundingClientRect(), true);
  }
}

export function positionFloater(panel: HTMLElement, anchor: DOMRect, above = false): void {
  const bounds = panel.getBoundingClientRect();
  const margin = 10;
  const x = Math.max(margin, Math.min(innerWidth - bounds.width - margin, anchor.left + (anchor.width - bounds.width) / 2));
  const top = anchor.top - bounds.height - margin;
  const bottom = anchor.bottom + margin;
  const y = above && top >= margin ? top : bottom + bounds.height <= innerHeight - margin ? bottom
    : top >= margin ? top : Math.max(margin, innerHeight - bounds.height - margin);
  panel.style.left = `${x}px`;
  panel.style.top = `${y}px`;
}

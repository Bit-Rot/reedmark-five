
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { newLinearRun, placeDie, rollFace } from '../../src/game.ts';
import type { State } from '../../src/model.ts';

const socket = (page: Page, index: number) => page.locator('[data-socket="' + index + '"]');
const die = (page: Page, id: string) => page.locator('button[data-die="' + id + '"]');
const saveKey = (s: State) => 'reedmark:' + (s.variant === 'pool' ? 'pool:v2' : 'fixed:v1');

async function load(page: Page, state: State): Promise<void> {
  await page.addInitScript(({ key, state }) => localStorage.setItem(key, JSON.stringify(state)), { key: saveKey(state), state });
  await page.goto('/?route=linear&mode=' + state.variant);
  await expect(page.getByRole('button', { name: 'Commit dice' })).toHaveAttribute('aria-keyshortcuts', 'E');
}

async function saved(page: Page, state: State): Promise<State> {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key)!), saveKey(state));
}

for (const [label, variant, hero] of [
  ['Fixed Five', 'fixed', 'barbarian'], ['Orden', 'fixed', 'orden'], ['Dice Pool', 'pool', 'barbarian'],
] as const) {
  test(label + ' supports number keys, R to reroll and E to commit', async ({ page }) => {
    const state = newLinearRun(variant, 231, hero);
    const combat = state.combat!;
    combat.intents = [];
    const third = combat.rolls[2];
    const baseRerolls = combat.rerolls;
    state.dice.find(item => item.id === third.dieId)!.template = variant === 'pool' ? 'die_pool_shield' : 'die_shield';
    third.slot = 'left';
    const pips = rollFace(state, third).parts[0].value;
    await load(page, state);
    await page.locator('button[data-actor="gnat-a"]').focus();
    const reroll = page.getByRole('button', { name: 'Reroll, ' + baseRerolls + ' left' });
    await expect(reroll).toHaveAttribute('aria-keyshortcuts', 'R');

    const ledger = page.locator('.hud button[data-action="ledger"]');
    await ledger.click();
    await page.keyboard.press('r');
    await page.keyboard.press('e');
    await expect(page.getByRole('button', { name: 'Close dice' })).toBeVisible();
    await page.getByRole('button', { name: 'Close dice' }).click();
    await expect(reroll).toBeVisible();

    const heldIndex = combat.formation ? 0 : 2;
    await page.keyboard.press('3');
    const held = socket(page, heldIndex).locator(die(page, third.dieId));
    await expect(held).toBeVisible();
    await page.keyboard.press('3');
    await expect(held).toHaveCount(0);
    await page.keyboard.press('3');
    await expect(held).toBeVisible();

    await page.keyboard.press('r');
    await expect(page.getByRole('button', { name: 'Reroll, ' + (baseRerolls - 1) + ' left' })).toBeVisible();
    await expect(held).toBeVisible();
    await page.keyboard.press('E');
    await expect(page.getByRole('button', { name: 'End turn' })).toBeVisible();
    await page.keyboard.press('Numpad' + (heldIndex + 1));
    await expect(held).toHaveCount(0);
    expect((await saved(page, state)).combat!.guard).toBe(pips);
    await page.keyboard.press('r');
    await page.keyboard.press('e');
    expect((await saved(page, state)).combat!.turn).toBe(1);
  });
}

test('Orden toggles the last unlocked slot regardless of the die’s draw number', async ({ page }) => {
  const state = newLinearRun('fixed', 231, 'orden');
  const combat = state.combat!;
  const loose = combat.rolls[2];
  combat.rolls.filter(roll => roll !== loose).forEach((roll, index) => expect(placeDie(state, roll.dieId, index)).toBe(true));
  await load(page, state);
  await page.keyboard.press('r');
  await expect(die(page, loose.dieId)).toHaveAttribute('aria-keyshortcuts', '5');
  await page.keyboard.press('5');
  const last = socket(page, 4).locator(die(page, loose.dieId));
  await expect(last).toBeVisible();
  await page.keyboard.press('5');
  await expect(last).toHaveCount(0);
});

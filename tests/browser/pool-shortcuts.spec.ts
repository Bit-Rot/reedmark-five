
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { commitRoll, newLinearRun, placeDie } from '../../src/game.ts';
import type { State } from '../../src/model.ts';

const key = 'reedmark:pool:v2';
async function load(page: Page, state: State) {
  await page.addInitScript(({ key, state }) => localStorage.setItem(key, JSON.stringify(state)), { key, state });
  await page.goto('/?mode=pool&route=linear');
}

const die = (page: Page, id: string) => page.locator('button[data-die="' + id + '"]');
const slot = (page: Page, index: number) => page.locator('[data-socket="' + index + '"]');
const saved = (page: Page) => page.evaluate(key => JSON.parse(localStorage.getItem(key)!) as State, key);

test('Pool number keys follow draw order during rolling and slot numbers after Commit', async ({ page }) => {
  const state = newLinearRun('pool', 231);
  const [first, second, third] = state.combat!.rolls;
  state.dice.find(item => item.id === first.dieId)!.template = 'die_pool_shield';
  state.dice.find(item => item.id === second.dieId)!.template = 'die_pool_sword';
  first.slot = second.slot = 'left';
  await load(page, state);

  await expect(die(page, first.dieId)).toHaveAttribute('aria-keyshortcuts', '1');
  await page.keyboard.press('3');
  await expect(slot(page, 0).locator(die(page, third.dieId))).toBeVisible();
  await page.keyboard.press('3');
  await expect(die(page, third.dieId)).toHaveClass(/stage-cube/);

  await page.keyboard.press('1');
  await expect(slot(page, 0).locator(die(page, first.dieId))).toBeVisible();
  await die(page, first.dieId).focus();
  await page.keyboard.press('Shift+5');
  const held = slot(page, 4).locator(die(page, first.dieId));
  await expect(held).toBeVisible();
  await expect(held).toHaveAttribute('aria-keyshortcuts', '1');
  await page.keyboard.press('1');
  await expect(held).toHaveCount(0);
  await expect(die(page, first.dieId)).toHaveClass(/stage-cube/);

  await page.getByRole('button', { name: 'View dice bag' }).click();
  await page.keyboard.press('1');
  await page.getByRole('button', { name: 'Close dice' }).click();
  await expect(die(page, first.dieId)).toHaveClass(/stage-cube/);
  await page.keyboard.press('1');
  await page.keyboard.press('2');
  await die(page, second.dieId).focus();
  await page.keyboard.press('Shift+4');
  await expect(slot(page, 3).locator(die(page, second.dieId))).toBeVisible();
  const reroll = page.getByRole('button', { name: 'Reroll, 2 left' });
  await reroll.click();
  await page.keyboard.press('1');
  await expect(slot(page, 0).locator(die(page, first.dieId))).toHaveAttribute('aria-disabled', 'true');
  await page.getByRole('button', { name: 'Reroll, 1 left' }).click();
  await expect(page.getByRole('button', { name: 'Reroll, 0 left' })).toBeDisabled();
  await page.getByRole('button', { name: 'Commit dice' }).click();

  await page.keyboard.press('1');
  await expect(slot(page, 0)).toHaveAttribute('aria-label', 'Slot 1, spent');
  expect((await saved(page)).combat?.guard).toBe(4);
  await page.keyboard.press('4');
  const enemy = page.locator('button[data-actor="gnat-a"]');
  await expect(enemy).toHaveClass(/is-legal/);
  await enemy.click();
  await expect(slot(page, 3)).toHaveAttribute('aria-label', 'Slot 4, spent');
  await expect(enemy).toContainText('3/7');
});

test('keyboard Recharge can target a spent die and gives it another play', async ({ page }) => {
  const state = newLinearRun('pool', 32);
  const [attack, charge] = state.combat!.rolls;
  state.dice.find(die => die.id === attack.dieId)!.template = 'die_pool_sword';
  state.dice.find(die => die.id === charge.dieId)!.template = 'die_pool_kit_muster_bell';
  attack.slot = 'top';
  charge.slot = 'left';
  expect(commitRoll(state)).toBe(true);
  await load(page, state);
  await expect(die(page, attack.dieId)).toHaveAttribute('aria-keyshortcuts', '1');
  await page.keyboard.press('1');
  const enemy = page.locator('button[data-actor="gnat-a"]');
  await expect(enemy).toHaveClass(/is-legal/);
  await enemy.click();
  await expect(slot(page, 0)).toHaveAttribute('aria-label', 'Slot 1, spent');
  await page.keyboard.press('2');
  await expect(die(page, attack.dieId)).toHaveClass(/is-legal/);
  await page.keyboard.press('1');
  await expect(slot(page, 0)).toHaveAttribute('aria-label', 'Slot 1, committed');
  await expect(slot(page, 1)).toHaveAttribute('aria-label', 'Slot 2, spent');
});

test('the last unlocked slot toggles the loose die regardless of draw order or focus', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const state = newLinearRun('pool', 231);
  const combat = state.combat!;
  const loose = combat.rolls[2];
  state.dice.find(die => die.id === loose.dieId)!.template = 'die_pool_shield';
  state.combatRng = 0; // Reroll the loose die to its 3-Block center.
  combat.rolls.filter(roll => roll !== loose).forEach((roll, index) => expect(placeDie(state, roll.dieId, index)).toBe(true));
  await load(page, state);
  const board = page.locator('#interface');
  await expect(board).toHaveAttribute('data-rolling', 'false');
  await page.getByRole('button', { name: 'Reroll, 2 left' }).click();
  await expect(board).toHaveAttribute('data-rolling', 'false');
  const enemy = page.locator('button[data-actor="gnat-a"]');
  await enemy.focus();
  await expect(die(page, loose.dieId)).toHaveAttribute('aria-keyshortcuts', '5');

  await page.keyboard.press('5');
  const last = slot(page, 4).locator(die(page, loose.dieId));
  await expect(last).toBeVisible();
  await expect(last).toHaveAttribute('aria-keyshortcuts', '5');
  await page.keyboard.press('Numpad5');
  await expect(last).toHaveCount(0);
  await expect(die(page, loose.dieId)).toHaveClass(/stage-cube/);
  await page.keyboard.press('5');
  await expect(last).toBeVisible();

  await page.getByRole('button', { name: 'Commit dice' }).click();
  await expect(slot(page, 4)).toHaveAttribute('aria-label', 'Slot 5, committed');
  await enemy.focus();
  await page.keyboard.press('Numpad5');
  await expect(slot(page, 4)).toHaveAttribute('aria-label', 'Slot 5, spent');
  expect((await saved(page)).combat?.guard).toBe(3);
});

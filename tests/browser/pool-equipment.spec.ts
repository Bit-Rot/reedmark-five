
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { ROOMS } from '../../src/content.ts';
import { advance, commitRoll, endTurn, newLinearRun } from '../../src/game.ts';
import { EQUIPMENT } from '../../src/pool-equipment-data.ts';
import type { State } from '../../src/model.ts';

const BAG = 'reedmark:pool:v2';
const SOURCE = 'center-stamp';
const ITEM = EQUIPMENT[SOURCE];

function eliteReward(): State {
  const room = ROOMS.findIndex(entry => entry.type === 'battle' && entry.rank === 'elite');
  const state = newLinearRun('pool', 1123);
  state.phase = 'reward';
  state.room = room - 1;
  if (!advance(state) || !commitRoll(state)) throw new Error('Bad elite fixture');
  for (const enemy of state.combat!.enemies) enemy.hp = 0;
  if (!endTurn(state) || !state.combatRewards?.equipment) throw new Error('Missing elite reward');
  state.combatRewards.equipment = SOURCE;
  return state;
}

async function load(page: Page, state: State) {
  await page.addInitScript(({ key, state }) => {
    if (sessionStorage.getItem('gear-fixture')) return;
    localStorage.setItem(key, JSON.stringify(state));
    sessionStorage.setItem('gear-fixture', 'loaded');
  }, { key: BAG, state });
  await page.goto('/?mode=pool&route=linear');
}

async function center(node: Locator) {
  await node.scrollIntoViewIfNeeded();
  const box = await node.boundingBox();
  if (!box) throw new Error('Missing drag target');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

const bag = (page: Page) => page.getByRole('button', { name: /^View dice bag/ });
const item = (page: Page) => page.locator('[data-equipment="' + SOURCE + '"]');
const loose = (page: Page) => page.locator('[data-equip-loose]');
const firstSlot = (page: Page) => page.locator('[data-equip-slot="0"]');

test('the elite reward collects once, the badge persists, and a mouse drag updates the die layout', async ({ page }) => {
  await load(page, eliteReward());
  await expect(page.getByRole('dialog', { name: 'Combat rewards' })).toBeVisible();
  await page.getByRole('button', { name: 'Collect ' + ITEM.name }).click();
  await expect(page.getByRole('button', { name: 'Collect ' + ITEM.name })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Choose a die' })).toBeVisible();
  await expect(bag(page).locator('.equipment-dot')).toBeVisible();
  await page.reload();
  await expect(bag(page)).toHaveAccessibleName('View dice bag, new equipment');
  await bag(page).click();
  await expect(bag(page)).toHaveAccessibleName('View dice bag');
  const from = await center(item(page));
  const to = await center(firstSlot(page));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
  await expect(firstSlot(page)).toHaveAccessibleName('Slot 1, ' + ITEM.name);
  await expect(page.locator('.placement-detail [data-slot="left"]')).toHaveAttribute('aria-label', /3 Damage/);
  await expect(page.getByRole('dialog', { name: ITEM.name })).toHaveCount(0);

  await item(page).focus();
  await page.keyboard.press('Enter');
  const details = page.getByRole('dialog', { name: ITEM.name });
  await expect(details).toContainText(ITEM.description);
  await details.getByRole('button', { name: 'Unequip item' }).focus();
  await page.keyboard.press('Enter');
  await expect(loose(page).locator('[data-equipment]')).toHaveCount(1);
  await item(page).focus();
  await page.keyboard.press('Enter');
  await details.getByLabel('Destination').selectOption('d0#1');
  await details.getByRole('button', { name: 'Equip item' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-equip-slot="1"]')).toHaveAccessibleName('Slot 2, ' + ITEM.name);
  await page.reload();
  await bag(page).click();
  await expect(page.locator('[data-equip-slot="1"]')).toHaveAccessibleName('Slot 2, ' + ITEM.name);
});

test('a touch drag equips and removes items, while a tap opens a description', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  try {
    const page = await context.newPage();
    await load(page, eliteReward());
    await page.getByRole('button', { name: 'Collect ' + ITEM.name }).tap();
    await bag(page).tap();
    const session = await context.newCDPSession(page);
    async function drag(from: Locator, to: Locator) {
      const a = await center(from);
      const b = await center(to);
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a] });
      for (let i = 1; i <= 6; i++) {
        await session.send('Input.dispatchTouchEvent', {
          type: 'touchMove', touchPoints: [{ x: a.x + (b.x - a.x) * i / 6, y: a.y + (b.y - a.y) * i / 6 }],
        });
      }
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    await drag(item(page), firstSlot(page));
    await expect(firstSlot(page)).toHaveAccessibleName('Slot 1, ' + ITEM.name);
    await item(page).tap();
    const popup = page.getByRole('dialog', { name: ITEM.name });
    await expect(popup).toContainText(ITEM.description);
    await popup.getByRole('button', { name: 'Close item description' }).tap();
    await drag(item(page), loose(page));
    await expect(loose(page).locator('[data-equipment]')).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  } finally {
    await context.close();
  }
});

test('the bag is read-only in a fight but equipment descriptions still open', async ({ page }) => {
  const state = newLinearRun('pool', 22);
  state.equipment = { owned: [SOURCE], unread: false };
  state.dice[0].equipment = [SOURCE, null];
  await load(page, state);
  await bag(page).click();
  await expect(page.getByText('Equipment is locked during combat.')).toBeVisible();
  await expect(page.locator('[data-equip-draggable]')).toHaveCount(0);
  await item(page).click();
  await expect(page.getByRole('dialog', { name: ITEM.name })).toContainText(ITEM.description);
  await expect(page.getByRole('button', { name: 'Unequip item' })).toHaveCount(0);
});

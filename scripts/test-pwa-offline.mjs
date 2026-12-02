import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { getChromiumLaunchOptions } from './lib/playwright-browser.mjs';

const baseUrl = new URL(process.env.BASE_URL ?? 'http://127.0.0.1:4173/');
const { id: cardId, name: cardName } = (await import('../public/cards.json', { with: { type: 'json' } })).default[0];
const browser = await chromium.launch(getChromiumLaunchOptions());

try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  const card = page.locator(`[data-card-open="${cardId}"]`);

  await page.goto(new URL('#/', baseUrl).href);
  const input = page.locator('[aria-label="搜尋卡牌"]');
  await card.waitFor({ state: 'visible' });
  await input.fill(cardName);
  await page.waitForFunction(() => globalThis.document.querySelectorAll('[data-card-open]').length === 1);
  await card.waitFor({ state: 'visible' });
  const firstSearchReadyMs = await page.evaluate(() => Math.round(performance.now()));

  // Wait for installation, then go offline before the next navigation.
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  const precache = await page.evaluate(async () => {
    const names = (await globalThis.caches.keys()).filter((name) => name.includes('precache'));
    let entries = 0;
    let bytes = 0;
    for (const name of names) {
      const cache = await globalThis.caches.open(name);
      for (const key of await cache.keys()) {
        const body = await cache.match(key);
        if (!body) continue;
        entries++;
        bytes += (await body.arrayBuffer()).byteLength;
      }
    }
    return { entries, bytes };
  });
  assert.ok(precache.entries > 0 && precache.bytes > 0);

  await context.setOffline(true);
  await page.reload();
  await card.waitFor({ state: 'visible' });
  await input.fill(cardName);
  await page.waitForFunction(() => globalThis.document.querySelectorAll('[data-card-open]').length === 1);
  await card.waitFor({ state: 'visible' });
  await page.goto(new URL('#/deck', baseUrl).href);
  await page.getByRole('heading', { name: '可選卡牌池', exact: true }).waitFor();
  const add = page.locator('.deck-pool-section button[aria-label^="加入 "]:enabled').first();
  const label = await add.getAttribute('aria-label');
  assert.ok(label);
  await add.click();
  await page.getByRole('button', { name: '確定', exact: true }).click();
  await page.getByRole('button', { name: /我的牌組/ }).click();
  const addedCard = label.slice('加入 '.length, -' 到牌組'.length);
  await page.getByRole('button', { name: `查看 ${addedCard} 詳情`, exact: true }).waitFor();
  console.log(JSON.stringify({ firstSearchReadyMs, precache, offlineCardSearch: true, offlineDeckEdit: true }));
} finally {
  await browser.close();
}

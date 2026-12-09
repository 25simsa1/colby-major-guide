import { test, expect } from '@playwright/test';

const PAGES = ['/', '/plan.html', '/programs.html', '/requirements.html', '/privacy.html', '/resources.html'];

/* an invented student, in the shape of a Workday unofficial transcript */
const TRANSCRIPT = `Unofficial Transcript
Program of Study: Computer Science Major
Period Start Date Sep 3, 2025 Fall 2025 Period End Date Dec 15, 2025
Course Credits Grade Grade Points Quality Points Repeat
CS 231 - Data Structures and Algorithms 4.00 A 4.00 16.00
EC 133 - Principles of Microeconomics 4.00 B+ 3.30 13.20
Cumulative GPA 3.900 Cumulative Credits Earned 8.00 Cumulative Quality Points Earned 29.20
`;

/* fail on any script error or blocked request, including CSP violations */
test.beforeEach(async ({ page }, info) => {
  const errors = [];
  const skippedFade = /ViewTransition opt-in disabled/;
  page.on('pageerror', (e) => { if (!skippedFade.test(e.message)) errors.push(e.message); });
  /* Chrome skips the page cross-fade, and says so, when a click lands before the old
     page has finished its first render; the navigation itself still happens */
  page.on('console', (m) => { if (m.type() === 'error' && !skippedFade.test(m.text())) errors.push(m.text()); });
  info.errors = errors;
});
test.afterEach(async ({}, info) => {
  expect(info.errors, 'console errors').toEqual([]);
});

for (const path of PAGES) {
  test(`${path} loads and fits the screen`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('footer.colophon')).toContainText('unofficial student project');
    await expect(page.locator('footer.colophon a', { hasText: 'Send feedback' })).toHaveAttribute('href', /docs.google.com\/forms/);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, 'page scrolls sideways').toBeLessThanOrEqual(0);
  });
}

test('hero points to the transcript upload and Your plan', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.cta__btn')).toHaveAttribute('href', /plan\.html/);
  await page.locator('.cta__btn').click();
  await expect(page).toHaveURL(/plan\.html/);
  await expect(page.locator('#tx-file')).toBeAttached();
});

test('map draws every program and search opens one', async ({ page }) => {
  await page.goto('/');
  await page.locator('#map').scrollIntoViewIfNeeded();
  expect(await page.locator('#chart .dot').count()).toBeGreaterThan(90);
  await page.locator('#find').fill('Economics');
  await page.locator('#find-list [role="option"]').first().click();
  await expect(page.locator('#readout-panel')).toBeVisible();
  await expect(page.locator('#readout')).toContainText('Economics');
});

test('a transcript is read in the browser and its courses are kept', async ({ page }) => {
  await page.goto('/plan.html');
  await page.locator('#tx-file').setInputFiles({ name: 'transcript.txt', mimeType: 'text/plain', buffer: Buffer.from(TRANSCRIPT) });
  await expect(page.locator('#tx-out')).toContainText('Computer Science');
  await page.locator('[data-tx="use"]').click();
  const taken = await page.evaluate(() => JSON.parse(localStorage.getItem('colbymajorguide.taken') || '[]'));
  expect(taken).toEqual(expect.arrayContaining(['CS 231', 'EC 133']));
});

test('privacy page deletes everything the site saved', async ({ page }) => {
  await page.goto('/privacy.html');
  await page.evaluate(() => { localStorage.setItem('colbymajorguide.taken', '["CS 231"]'); localStorage.setItem('other', 'keep'); });
  await page.locator('#wipe').click();
  await expect(page.locator('#wipe-out')).toContainText('deleted');
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['other']);
});

test('search suggestions sit above an open program card', async ({ page }) => {
  await page.goto('/');
  await page.locator('#map').scrollIntoViewIfNeeded();
  await page.locator('#find').fill('Economics');
  await page.locator('#find-list [role="option"]').first().click();
  await expect(page.locator('#readout-panel')).toBeVisible();
  await page.locator('#find').fill('Biology');
  const option = page.locator('#find-list [role="option"]').first();
  await expect(option).toBeVisible();
  const onTop = await option.evaluate((li) => {
    const r = li.getBoundingClientRect();
    return li.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  });
  expect(onTop, 'suggestion covered by the program card').toBe(true);
});

test('opening a program card keeps its row in place, with the card below it', async ({ page }) => {
  await page.goto('/programs.html');
  const rows = page.locator('.entry[data-open]');
  await rows.nth(0).click();                                  // a long card opens near the top
  const row = rows.nth(4);
  await row.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 200));
  const before = (await row.boundingBox()).y;
  await row.click();                                          // closes the card above, opens this one
  await expect(row).toHaveAttribute('aria-expanded', 'true');
  expect(Math.abs((await row.boundingBox()).y - before), 'row jumped').toBeLessThan(4);
  const card = page.locator('.entry__card');
  expect((await card.boundingBox()).y).toBeGreaterThan(before);
});

/* Every program whose size reads exactly "N courses" must count N. When a catalogue
   update changes a route, fix the route's wording (see README, "Keeping the data up to
   date") rather than adding to this list. */
const COUNT_EXCEPTIONS = {
  ptdic: 'the catalogue says 11 courses but lists 10',
};
test('every program counts the number of courses its size states', async ({ page }) => {
  await page.goto('/plan.html');
  const rows = await page.evaluate(() => window.CMG.programs.map((p) => ({
    id: p.id, size: p.size, total: window.CMG.progressFor(p.id, [], () => null).total,
  })));
  const wrong = rows.filter((r) => {
    const m = /^(\d+) courses\b/.exec(r.size.replace(/<[^>]+>/g, ''));
    return m && +m[1] !== r.total && !COUNT_EXCEPTIONS[r.id];
  }).map((r) => `${r.id}: counts ${r.total}, size says "${r.size}"`);
  expect(wrong).toEqual([]);
});

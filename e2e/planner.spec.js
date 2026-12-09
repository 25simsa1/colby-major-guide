import { test, expect } from '@playwright/test';
test('planner: past terms locked, taken courses and JanPlan misfits refused, seminar blocks, course-name hovers', async ({ page }) => {
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('colbymajorguide.taken', JSON.stringify(['CS 151','MA 121','EC 133','CS 231']));
    localStorage.setItem('colbymajorguide.history', JSON.stringify({ y1f: ['CS 151','MA 121'], y1s: ['EC 133'] }));
    localStorage.setItem('colbymajorguide.plan', JSON.stringify({ year: '2028', programs: ['cs','gov'], reqs: {} }));
  });
  await page.goto('/plan.html');
  // year 1 is done and locked
  await expect(page.locator('.pyear--done')).toContainText('Year 1');
  await expect(page.locator('.pterm[data-term^="y1"]')).toHaveCount(0);
  // transcript course is locked, manual one removable
  await expect(page.locator('.mycourse__lock')).toHaveCount(3);
  await expect(page.locator('[data-uncourse="CS 231"]')).toHaveCount(1);
  // hover in course list
  await page.locator('.mycourse__code[data-title]').first().hover();
  await expect(page.locator('.code-tip')).toBeVisible();
  // picker for JanPlan: CS 232 not allowed, taken course disabled
  await page.click('[data-add="y2j"]');
  await page.fill('#pick-find', 'CS 23');
  await expect(page.locator('[data-pick="CS 232"]')).toBeDisabled();
  await expect(page.locator('[data-pick="CS 231"]')).toBeDisabled();
  await expect(page.locator('[data-pick="CS 231"]')).toContainText('already taken');
  await page.fill('#pick-find', 'MA 120');
  await expect(page.locator('[data-pick="MA 120"]')).toBeEnabled();
  await page.click('[data-pick="MA 120"]');
  await page.click('#pick-close');
  await expect(page.locator('.pterm[data-term="y2j"] [data-code="MA 120"]')).toHaveCount(1);
  // arm a bank item and click JanPlan -> refused with message
  const bankChip = page.locator('.pbank [data-bank]').filter({ hasNotText: 'Any' }).first();
  const code = await bankChip.getAttribute('data-bank');
  await bankChip.click();
  await page.locator('.pterm[data-term="y2j"] header').click();
  await expect(page.locator('#planner-msg')).toContainText('JanPlan');
  await expect(page.locator('.pterm[data-term="y2j"] [data-code="' + code + '"]')).toHaveCount(0);
  // grid chip hover
  await page.locator('.pterm[data-term="y2j"] [data-code="MA 120"]').hover();
  await expect(page.locator('.code-tip')).toContainText('MA 120');
  // rec term select has no year-1 terms
  await page.evaluate(() => document.getElementById('rec-go').click());
  await expect(page.locator('#rec-term option[value^="y1"]')).toHaveCount(0);
  // a seminar block for Government, placed into fall of year 4
  const sem = page.locator('.pbank [data-bank]', { hasText: 'seminar' });
  await expect(sem).toHaveText('A 400-level GO seminar');
  await sem.click();
  await page.locator('.pterm[data-term="y4f"] header').click();
  await expect(page.locator('.pterm[data-term="y4f"]')).toContainText('A 400-level GO seminar');
  expect(errs).toEqual([]);
});

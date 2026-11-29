import { test, expect } from 'playwright/test';
import { dashboardMotionServer } from './fixtures/dashboardMotionServer.mjs';
let preview;
test.beforeAll(async () => { preview = await dashboardMotionServer(); });
test.afterAll(async () => { await preview?.server.close(); });

for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
  test(`navigation, disclosures and dialogs remain usable at ${viewport.width}px`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize(viewport);
    await page.goto(preview.baseURL);
    await expect(page.locator('#role-select')).toHaveAttribute('data-value', 'frontend');
    for (const name of ['History', 'AI Coach', 'Practice Again', 'My Progress', 'Interview Prep', 'History']) {
      await page.getByRole('tab', { name, exact: true }).click();
      await expect(page.getByRole('tabpanel')).toHaveCount(1);
      await expect(page.getByRole('tab', { name, exact: true })).toHaveAttribute('aria-selected', 'true');
    }
    await expect(page.locator('.db-nav-indicator')).toHaveCount(1);
    const older = page.locator('#db-history-older');
    const toggle = page.getByRole('button', { name: 'Show 3 older sessions' });
    await expect(older).toHaveAttribute('inert', '');
    await toggle.click();
    await expect(older).toHaveAttribute('aria-hidden', 'false');
    await expect(older).not.toHaveAttribute('inert');
    await page.getByRole('button', { name: 'Show fewer sessions' }).click();
    await expect(older).toHaveAttribute('inert', '');
    await page.getByRole('tab', { name: 'History', exact: true }).press('ArrowLeft');
    await expect(page.getByRole('tab', { name: 'My Progress', exact: true })).toBeFocused();
    const avatar = page.getByRole('button', { name: 'Open profile settings' }).filter({ visible: true });
    await avatar.click();
    await expect(page.getByRole('dialog', { name: 'Profile Settings' })).toBeVisible();
    await page.getByRole('button', { name: 'Close profile settings' }).press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('button', { name: 'Sign Out', exact: true }).filter({ visible: true }).click();
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('tab', { name: 'Interview Prep', exact: true }).click();
    await expect.poll(() => page.locator('.db-nav-indicator').evaluate(el => {
      const highlight = el.getBoundingClientRect();
      const selected = el.closest('button').getBoundingClientRect();
      return Math.abs(highlight.top - selected.top) + Math.abs(highlight.left - selected.left);
    })).toBeLessThan(0.5);
    await page.screenshot({ path: `test-results/dashboard-motion-${viewport.width}.png`, fullPage: true, animations: 'disabled' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });

  test(`app review is submitted once from profile settings at ${viewport.width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize(viewport);
    const mobileViewport = viewport.width === 390;
    await page.emulateMedia({ reducedMotion: mobileViewport ? 'reduce' : 'no-preference' });
    let appReview;
    let attempts = 0;
    await page.route('**/api/users/motion-preview', route => route.fulfill({ json: {
      user: { role: 'frontend', appReview },
      hasCompletedDiagnostic: true,
    } }));
    await page.route('**/api/users/app-review', route => {
      attempts++;
      expect(route.request().method()).toBe('POST');
      expect(route.request().headers().authorization).toBe('Bearer synthetic-token');
      expect(route.request().postDataJSON()).toEqual({
        firebaseUid: 'motion-preview', rating: 5, comment: 'Helpful interview practice.',
      });
      if (appReview) return route.fulfill({ status: 409 });
      if (mobileViewport || attempts > 1) {
        appReview = { rating: 5, comment: 'Helpful interview practice.', submittedAt: new Date().toISOString() };
      }
      if (attempts === 1) return route.fulfill({ status: 500 });
      return route.fulfill({ status: 201, json: { message: 'Review submitted.' } });
    });
    await page.goto(preview.baseURL);
    const avatar = page.getByRole('button', { name: 'Open profile settings' }).filter({ visible: true });
    await avatar.click();
    const dialog = page.getByRole('dialog', { name: 'Profile Settings' });
    const form = dialog.getByRole('form', { name: 'Rate ITerview' });
    const comment = form.getByRole('textbox');
    const submit = form.getByRole('button', { name: 'Submit review' });
    const threeStars = form.getByRole('radio', { name: '3 stars' });
    await threeStars.hover();
    await expect(form.locator('[data-preview]')).toHaveCount(3);
    await expect(threeStars).not.toBeChecked();
    await form.getByRole('radio', { name: '4 stars' }).press('ArrowRight');
    await expect(form.getByRole('radio', { name: '5 stars' })).toBeChecked();
    await expect(form.locator('[data-preview]')).toHaveCount(0);
    await expect(form.locator('input:checked + svg')).toHaveCSS('animation-name', mobileViewport ? 'none' : 'db-review-star-pop');
    const draft = '  Helpful interview practice.  ';
    await comment.fill(draft);
    await expect(comment).toHaveAccessibleDescription(`${draft.length} / 500 characters`);
    const meterFill = form.locator('.db-profile-review__meter > span');
    const meterDuration = await meterFill.evaluate(el => parseFloat(getComputedStyle(el).transitionDuration));
    if (mobileViewport) expect(meterDuration).toBeLessThan(0.01);
    else expect(meterDuration).toBeGreaterThan(0.1);
    await expect.poll(() => meterFill.evaluate(el => new DOMMatrix(getComputedStyle(el).transform).a)).toBeCloseTo(draft.length / 500, 3);
    await submit.scrollIntoViewIfNeeded();
    await dialog.screenshot({ path: testInfo.outputPath('profile-app-review.png'), animations: 'disabled' });
    await submit.click();
    await expect(form.getByRole('alert')).toContainText('Please try again');
    await expect(comment).toHaveValue(draft);
    await submit.click();
    const notice = dialog.getByRole('status');
    await expect(notice).toHaveText(mobileViewport ? 'Your review has already been submitted.' : 'Thanks for reviewing ITerview!');
    await expect(notice).toBeFocused();
    await expect(form).toHaveCount(0);

    await dialog.getByRole('button', { name: 'Close profile settings' }).click();
    await avatar.click();
    await expect(dialog.getByRole('button', { name: 'Save changes' })).toBeVisible();
    await expect(form).toHaveCount(0);
    await page.reload();
    await expect(page.locator('#role-select')).toHaveAttribute('data-value', 'frontend');
    await avatar.click();
    await expect(dialog.getByRole('button', { name: 'Save changes' })).toBeVisible();
    await expect(form).toHaveCount(0);
    expect(attempts).toBe(2);
  });
}

test('reduced motion keeps reveals instant and native dialog dismissal functional', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`${preview.baseURL}?fresh=1`);
  const role = page.getByRole('combobox', { name: 'Target role' });
  await role.click();
  await expect(page.getByRole('listbox')).toBeVisible();
  await role.press('Escape');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await page.getByRole('tab', { name: 'History', exact: true }).click();
  expect(await page.getByRole('tabpanel').evaluate(el => el.getAnimations().length)).toBe(0);
  await page.getByRole('button', { name: 'Sign Out', exact: true }).filter({ visible: true }).click();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Sign Out', exact: true }).filter({ visible: true })).toBeFocused();
});

import { expect, test } from 'playwright/test';
import { createServer } from 'vite';
import { createRequire } from 'node:module';
import { mock } from 'node:test';
import { fileURLToPath } from 'node:url';

const backendRequire = createRequire(new URL('../../backend/server.js', import.meta.url));
const express = backendRequire('express');
const User = backendRequire('./models/User');
const appReviewRoutes = backendRequire('./routes/appReviewRoutes');
const userRoutes = backendRequire('./routes/userRoutes');
const testReviewer = { uid: 'test-user', email: 'student2026-0679@spcba.edu.ph' };

let server;
let landingUrl;

test.beforeAll(async () => {
  const api = express();
  api.use('/api/app-reviews', appReviewRoutes);
  api.use('/api/users', express.json(), (req, _res, next) => {
    req.auth = testReviewer;
    next();
  }, userRoutes);

  server = await createServer({
    root: fileURLToPath(new URL('../', import.meta.url)),
    server: { host: '127.0.0.1', port: 0 },
    plugins: [{ name: 'test-app-reviews', configureServer: (vite) => { vite.middlewares.use(api); } }],
  });
  await server.listen();
  landingUrl = `http://127.0.0.1:${server.httpServer.address().port}/landing`;
});

test.afterAll(async () => {
  await server?.close();
});

for (const [width, reducedMotion] of [[1440, 'no-preference'], [390, 'reduce']]) {
  test(`the student testimonial at ${width}px with motion set to ${reducedMotion}`, async ({ page }, testInfo) => {
    const comment = 'Speaking my answers out loud helped me notice where I could be clearer. The examples made it easier to practice again.';
    await page.setViewportSize({ width, height: 850 });
    await page.emulateMedia({ reducedMotion });
    await page.route('**/api/app-reviews', (route) => route.fulfill({
      json: { reviews: [{ id: 'review-1', rating: 4, comment, participantId: '0679' }] },
    }));
    await page.goto(landingUrl);

    const section = page.getByRole('region', { name: 'Feedback from the students' });
    const carousel = section.getByRole('group', { name: 'Student reviews' });
    const card = section.getByRole('figure');
    await expect(card).toHaveCount(1);
    await expect(carousel).toHaveCSS('opacity', reducedMotion === 'reduce' ? '1' : '0');
    await carousel.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect(carousel).toHaveCSS('opacity', '1');
    await expect(card.getByRole('img', { name: '4 out of 5 stars' })).toBeVisible();
    await expect(card.locator('svg[fill="var(--amber)"]')).toHaveCount(4);
    await expect(card.locator('blockquote')).toHaveText(`“${comment}”`);
    await expect(card.locator('figcaption')).toHaveText('0679 Student');
    await expect(section.getByRole('button')).toHaveCount(0);
    await section.screenshot({ path: testInfo.outputPath('feedback.png') });
  });
}

test('the landing page omits feedback until a review is available', async ({ page }) => {
  await page.route('**/api/app-reviews', (route) => route.fulfill({ json: { reviews: [] } }));
  const request = page.waitForResponse('**/api/app-reviews');
  await page.goto(landingUrl);
  await request;
  await expect(page.getByRole('region', { name: 'Feedback from the students' })).toHaveCount(0);
  await expect(page.getByText('Sample reviews', { exact: false })).toHaveCount(0);
});

test('a live submission joins the loop without moving someone reading an older review', async ({ page }, testInfo) => {
  const existing = { _id: 'older-review', email: 'another0234@spcba.edu.ph', appReview: { rating: 4, comment: 'The exercises gave me a clear way to practice.' } };
  const earliest = { _id: 'earliest-review', email: 'early0245@spcba.edu.ph', appReview: { rating: 5, comment: 'I could practice before my interview.' } };
  const reviews = [existing, earliest];
  const read = mock.method(User, 'find', () => ({ sort: () => ({ lean: async () => reviews }) }));
  const write = mock.method(User, 'updateOne', async ({ firebaseUid }, { $set: { appReview } }) => {
    expect(firebaseUid).toBe(testReviewer.uid);
    reviews.unshift({ _id: 'new-review', email: testReviewer.email, appReview });
    return { matchedCount: 1 };
  });
  try {
    await page.setViewportSize({ width: 390, height: 850 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const stream = page.waitForResponse('**/api/app-reviews/events');
    await page.goto(landingUrl);
    expect((await stream).headers()['content-type']).toContain('text/event-stream');
    const section = page.getByRole('region', { name: 'Feedback from the students' });
    const carousel = section.getByRole('group', { name: 'Student reviews' });
    const cards = section.getByRole('figure');
    const track = section.getByRole('group', { name: 'Review cards' });
    await expect(cards).toHaveCount(2);
    await section.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await track.press('ArrowLeft');
    await expect(cards.last()).toBeInViewport({ ratio: 0.99 });

    const comment = 'The interview feedback helped me explain my next answer more clearly.';
    const response = await page.request.post(new URL('/api/users/app-review', landingUrl).href, {
      data: { rating: 5, comment },
    });
    expect(response.status()).toBe(201);
    await expect(section.locator('[data-review-id] blockquote')).toHaveText([
      `“${comment}”`, `“${existing.appReview.comment}”`, `“${earliest.appReview.comment}”`,
    ]);
    const [newCard, olderCard, earliestCard] = await cards.all();
    await expect(carousel).toHaveCSS('opacity', '1');
    await expect(earliestCard).toBeInViewport({ ratio: 0.99 });
    await track.press('ArrowRight');
    await expect(newCard).toBeInViewport({ ratio: 1 });
    await expect(newCard.locator('figcaption')).toHaveText('0679 Student');
    await section.screenshot({ path: testInfo.outputPath('live-feedback-mobile.png') });
    await track.press('ArrowRight');
    await expect(olderCard).toBeInViewport({ ratio: 1 });
  } finally {
    read.mock.restore();
    write.mock.restore();
  }
});

test('desktop feedback fits one row and supports keyboard navigation', async ({ page }, testInfo) => {
  const reviews = Array.from({ length: 4 }, (_, index) => ({
    id: `review-${index}`,
    rating: 5,
    comment: [
      'I could practice speaking before the interview.',
      'The examples made it easier to try again.',
      'The AI feedback helped me explain my answers more clearly.',
      'I recommend it to anyone preparing for their first technical interview.',
    ][index],
    participantId: `067${index}`,
  }));
  await page.setViewportSize({ width: 1440, height: 850 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/app-reviews', (route) => route.fulfill({ json: { reviews } }));
  await page.goto(landingUrl);

  const section = page.getByRole('region', { name: 'Feedback from the students' });
  const carousel = section.getByRole('group', { name: 'Student reviews' });
  const track = section.getByRole('group', { name: 'Review cards' });
  const cards = track.getByRole('figure');
  await section.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(carousel).toHaveCSS('opacity', '1');
  await expect(cards.nth(2)).toBeInViewport({ ratio: 1 });
  await expect(cards.last()).not.toBeInViewport();
  expect((await cards.first().boundingBox()).y).toBe((await cards.last().boundingBox()).y);
  await expect(section.getByRole('button')).toHaveCount(0);
  await section.screenshot({ path: testInfo.outputPath('feedback-carousel-desktop.png') });

  await track.press('ArrowLeft');
  await expect(cards.last()).toBeInViewport({ ratio: 0.99 });
  await track.press('ArrowRight');
  await expect(cards.first()).toBeInViewport({ ratio: 0.99 });
  await track.press('ArrowRight');
  await expect(cards.last()).toBeInViewport({ ratio: 0.99 });
  await expect(cards.first()).not.toBeInViewport();
});

test('the mobile carousel glides and wraps without a click, including on hover', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.clock.install();
  await page.route('**/api/app-reviews', (route) => route.fulfill({ json: { reviews: [
    { id: 'review-1', rating: 5, comment: 'Great practice.' },
    { id: 'review-2', rating: 4, comment: 'Helpful examples.' },
  ] } }));
  await page.goto(landingUrl);

  const carousel = page.getByRole('group', { name: 'Student reviews' });
  const track = carousel.getByRole('group', { name: 'Review cards' });
  await carousel.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(carousel).toHaveCSS('opacity', '1');
  await track.hover();
  const readPosition = () => track.evaluate((element) => element.scrollLeft);
  const initialPosition = await readPosition();
  await page.clock.runFor(500);
  expect(await readPosition()).toBeGreaterThan(initialPosition + 10);
  await expect(carousel.getByRole('button')).toHaveCount(0);

  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await expect(track).not.toBeInViewport();
  await page.clock.runFor(200);
  const { start, end } = await track.evaluate((element) => {
    const start = element.querySelector('[data-review-id]').offsetLeft;
    const end = element.children[4].offsetLeft;
    element.scrollLeft = end - 18;
    return { start, end };
  });
  await page.clock.runFor(300);
  expect(await readPosition()).toBeCloseTo(end - 18, 0);
  await carousel.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await page.clock.runFor(1000);
  await expect.poll(readPosition).toBeLessThan(start + 100);
  expect(await readPosition()).toBeGreaterThanOrEqual(start);

  await track.focus();
  await page.clock.runFor(200);
  const manualPosition = await readPosition();
  await page.clock.runFor(500);
  expect(await readPosition()).toBe(manualPosition);
  await track.press('ArrowLeft');
  await expect(carousel.getByRole('figure').last()).toBeInViewport({ ratio: 0.99 });
  await track.evaluate((element) => element.blur());
  const resumedPosition = await readPosition();
  await page.clock.runFor(500);
  expect(await readPosition()).toBeGreaterThan(resumedPosition + 10);

  await track.dispatchEvent('pointerdown', { pointerType: 'touch' });
  await expect(track).not.toHaveAttribute('data-autoplay');
  await page.clock.fastForward(3500);
  await expect(track).toHaveAttribute('data-autoplay', 'true');
});

test('an open landing page refreshes automatically when the event stream is unavailable', async ({ page }) => {
  const reviews = [];
  await page.route('**/api/app-reviews/events', (route) => route.abort());
  await page.route('**/api/app-reviews', (route) => route.fulfill({ json: { reviews } }));
  await page.clock.install();
  const initial = page.waitForResponse('**/api/app-reviews');
  await page.goto(landingUrl);
  await initial;
  const section = page.getByRole('region', { name: 'Feedback from the students' });
  await expect(section).toHaveCount(0);

  reviews.push({ id: 'new-review', rating: 5, comment: 'Helpful practice.', participantId: '0679' });
  await page.clock.fastForward(30_000);
  await expect(section.locator('blockquote')).toHaveText('“Helpful practice.”');
});

const assert = require('node:assert/strict');
const { test } = require('node:test');
const User = require('../models/User');
const router = require('../routes/appReviewRoutes');

const listReviews = router.stack.find((layer) => layer.route?.path === '/').route.stack[0].handle;

test('public app reviews are listed newest first with only their public fields', async (t) => {
  const users = [
    { _id: 'second-user', email: 'student2026-0679@spcba.edu.ph', appReview: { rating: 4, comment: 'Helpful practice.' } },
    { _id: 'first-user', email: 'student79@spcba.edu.ph', appReview: { rating: 5, comment: 'Great exercises.' } },
  ];
  const sort = t.mock.fn(() => ({ lean: async () => users }));
  t.mock.method(User, 'find', (filter, projection) => {
    assert.deepEqual(filter, { 'appReview.submittedAt': { $type: 'date' } });
    assert.deepEqual(projection, { email: 1, 'appReview.rating': 1, 'appReview.comment': 1 });
    return { sort };
  });

  const res = { set: t.mock.fn(), json: (body) => body };
  const { reviews } = await listReviews({}, res);
  assert.deepEqual(sort.mock.calls[0].arguments, [{ 'appReview.submittedAt': -1, _id: -1 }]);
  assert.deepEqual(res.set.mock.calls[0].arguments, ['Cache-Control', 'no-store']);
  assert.match(reviews[0].id, /^[a-f0-9]{24}$/);
  assert.notEqual(reviews[0].id, reviews[1].id);
  assert.deepEqual(reviews, [
    { id: reviews[0].id, rating: 4, comment: 'Helpful practice.', participantId: '0679' },
    { id: reviews[1].id, rating: 5, comment: 'Great exercises.', participantId: null },
  ]);
  assert.deepEqual(await listReviews({}, res), { reviews });
});

test('the public review route returns an empty list until a review exists', async (t) => {
  t.mock.method(User, 'find', () => ({ sort: () => ({ lean: async () => [] }) }));
  assert.deepEqual(await listReviews({}, { set: () => {}, json: (body) => body }), { reviews: [] });
});

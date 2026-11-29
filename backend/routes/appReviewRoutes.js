const { createHash } = require('node:crypto');
const express = require('express');
const User = require('../models/User');
const appReviewEvents = require('../services/appReviewEvents');
const getResearchParticipantId = require('../utils/researchParticipantId');

const router = express.Router();

router.get('/', async (req, res) => {
  try {
    const users = await User.find(
      { 'appReview.submittedAt': { $type: 'date' } },
      { email: 1, 'appReview.rating': 1, 'appReview.comment': 1 }
    ).sort({ 'appReview.submittedAt': -1, _id: -1 }).lean();

    res.set('Cache-Control', 'no-store');
    return res.json({
      reviews: users.map(({ _id, email, appReview }) => ({
        id: createHash('sha256').update(`app-review:${_id}`).digest('hex').slice(0, 24),
        rating: appReview.rating,
        comment: appReview.comment,
        participantId: getResearchParticipantId(email),
      })),
    });
  } catch {
    console.error('Error loading app reviews');
    return res.status(500).json({ message: 'Could not load app reviews.' });
  }
});

router.get('/events', (_req, res) => {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    'X-Accel-Buffering': 'no',
  });

  const write = (message) => {
    if (!res.destroyed && !res.writableEnded && !res.writableNeedDrain) res.write(message);
  };
  const notify = () => write('event: reviews-changed\ndata: {}\n\n');
  const heartbeat = setInterval(() => write(': keep-alive\n\n'), 25_000);
  appReviewEvents.on('submitted', notify);
  res.on('close', () => {
    clearInterval(heartbeat);
    appReviewEvents.off('submitted', notify);
  });
  res.flushHeaders();
  res.write(': connected\n\n');
});

module.exports = router;

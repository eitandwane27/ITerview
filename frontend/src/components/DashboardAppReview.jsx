import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Star } from 'lucide-react';
import { authenticatedFetch } from '../utils/authenticatedApi';

const ratings = [1, 2, 3, 4, 5];
const maxCommentLength = 500;

export default function DashboardAppReview({ userUid, submitted, onSubmitted }) {
  const [rating, setRating] = useState(0);
  const [previewRating, setPreviewRating] = useState(0);
  const [comment, setComment] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const noticeRef = useRef(null);

  useEffect(() => {
    if (notice) noticeRef.current?.focus();
  }, [notice]);

  async function handleSubmit(event) {
    event.preventDefault();
    if (isSubmitting || submitted) return;
    const trimmedComment = comment.trim();
    if (!trimmedComment) {
      setError('Share a few words about your experience before submitting.');
      return;
    }

    setError('');
    setIsSubmitting(true);
    try {
      const response = await authenticatedFetch('/api/users/app-review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ firebaseUid: userUid, rating, comment: trimmedComment }),
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok && response.status !== 409) throw new Error('Review submission failed');
      setNotice(response.ok ? 'Thanks for reviewing ITerview!' : 'Your review has already been submitted.');
      onSubmitted(userUid);
    } catch {
      setError('Couldn’t submit your review. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  }

  if (notice) {
    return <p className="db-profile-review__notice" ref={noticeRef} role="status" tabIndex={-1}>{notice}</p>;
  }
  if (submitted) return null;

  return (
    <form className="db-profile-review" aria-labelledby="db-app-review-title" onSubmit={handleSubmit}>
      <h3 id="db-app-review-title">Rate ITerview</h3>
      <fieldset>
        <legend className="db-modal__label">Overall rating</legend>
        <div
          className="db-profile-review__stars"
          data-previewing={previewRating > 0 || undefined}
          onPointerLeave={() => setPreviewRating(0)}
        >
          {ratings.map((value) => (
            <label
              className="db-profile-review__star"
              key={value}
              data-filled={value <= rating || undefined}
              data-preview={value <= previewRating || undefined}
              onPointerEnter={(event) => {
                if (event.pointerType === 'mouse' && !isSubmitting) setPreviewRating(value);
              }}
            >
              <input
                type="radio"
                name="app-rating"
                value={value}
                aria-label={`${value} ${value === 1 ? 'star' : 'stars'}`}
                checked={rating === value}
                onClick={() => setPreviewRating(0)}
                onChange={() => {
                  setRating(value);
                  setPreviewRating(0);
                }}
                disabled={isSubmitting}
                required
              />
              <Star size={24} aria-hidden="true" />
            </label>
          ))}
        </div>
      </fieldset>
      <div className="db-modal__field">
        <label className="db-modal__label" htmlFor="db-app-review-comment">What would you say about ITerview?</label>
        <textarea
          id="db-app-review-comment"
          className="db-modal__input"
          aria-describedby="db-app-review-length"
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          maxLength={maxCommentLength}
          rows={3}
          disabled={isSubmitting}
          required
        />
        <div className="db-profile-review__length">
          <span className="db-profile-review__meter" aria-hidden="true">
            <span style={{ '--db-review-length': comment.length / maxCommentLength }} />
          </span>
          <span id="db-app-review-length">{comment.length} / {maxCommentLength} characters</span>
        </div>
      </div>
      <p className="db-profile-prep-note" id="db-app-review-note">
        Your review will appear on the ITerview landing page with your four-digit participant ID if available.
        Once submitted, it’s final.
      </p>
      {error && <p className="db-form-error" role="alert"><AlertCircle size={15} aria-hidden="true" />{error}</p>}
      <button className="db-btn-secondary" type="submit" aria-describedby="db-app-review-note" disabled={isSubmitting}>
        {isSubmitting ? 'Submitting…' : 'Submit review'}
      </button>
    </form>
  );
}

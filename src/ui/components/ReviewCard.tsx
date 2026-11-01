import { useEffect, useRef, useState } from 'react';
import { recordAsk, recordRated, recordThread, shouldAsk } from '@/src/review/prompt';
import { REVIEW_URL, getReviewState, updateReviewState } from '@/src/review/store';
import { StarIcon } from './icons';

/**
 * The rating ask, at the end of a Thread or a Story list — whichever the Reader
 * reaches first. It counts as asked once it has actually scrolled into view.
 * Only a Thread (`onThread`) counts towards becoming eligible.
 */
export function ReviewCard({ onThread = false }: { onThread?: boolean }) {
  const [show, setShow] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const counted = useRef(false);

  useEffect(() => {
    if (!REVIEW_URL) return;
    let live = true;
    (onThread ? updateReviewState((s) => recordThread(s, Date.now())) : getReviewState())
      .then((s) => live && setShow(shouldAsk(s, Date.now())))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [onThread]);

  useEffect(() => {
    const el = ref.current;
    if (!show || !el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting || counted.current) return;
        counted.current = true;
        io.disconnect();
        updateReviewState((s) => recordAsk(s, Date.now())).catch(() => {});
      },
      { threshold: 0.6 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [show]);

  if (!show || !REVIEW_URL) return null;

  const cta = (
    <a
      className="ehn-review-cta"
      href={REVIEW_URL}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => {
        setShow(false);
        updateReviewState(recordRated).catch(() => {});
      }}
    >
      Rate it
    </a>
  );

  // In a Thread: a quiet footer, so it closes the discussion rather than
  // posing as one more item in it.
  if (onThread) {
    return (
      <div className="ehn-review-foot" ref={ref} role="region" aria-label="Rate Easy for Hacker News">
        <span>Enjoying Easy for Hacker News?</span>
        {cta}
      </div>
    );
  }

  // In a Story list: dressed as one more Story row.
  return (
    <div className="ehn-story ehn-review" ref={ref} role="region" aria-label="Rate Easy for Hacker News">
      <span className="ehn-rank">
        <StarIcon />
      </span>
      <div className="ehn-story-main">
        <div className="ehn-story-title">Enjoying Easy for Hacker News?</div>
        <div className="ehn-meta">
          <span>A rating on the Chrome Web Store helps other readers find it</span>
        </div>
      </div>
      {cta}
    </div>
  );
}

import { storage } from '#imports';
import { INITIAL_REVIEW_STATE, type ReviewState } from './prompt';

/**
 * Where a rating goes: the store's own "write your review" form (signed-out
 * readers pass through Google sign-in first). Chrome Web Store only: there is
 * no Firefox listing to link to, so on Firefox every rating link stays hidden.
 */
export const REVIEW_URL: string | null = import.meta.env.FIREFOX
  ? null
  : 'https://chromewebstore.google.com/detail/easy-for-hacker-news/lchfcbigmcnnllgpiifdmpfpbbkfkjie/reviews/my-review';

/** Local, not sync: it changes on every Thread opened (see ADR-0002). */
const reviewItem = storage.defineItem<ReviewState>('local:reviewPrompt', {
  fallback: INITIAL_REVIEW_STATE,
});

export async function getReviewState(): Promise<ReviewState> {
  return { ...INITIAL_REVIEW_STATE, ...(await reviewItem.getValue()) };
}

export async function updateReviewState(
  fn: (s: ReviewState) => ReviewState,
): Promise<ReviewState> {
  const next = fn(await getReviewState());
  await reviewItem.setValue(next);
  return next;
}

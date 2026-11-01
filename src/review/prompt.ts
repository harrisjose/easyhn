/**
 * When to ask the Reader for a store rating.
 *
 * Asked only once the Reader has plainly kept using easyhn, never on first run,
 * and at most twice ever. A sighting counts as an ask whether or not they click
 * anything — scrolling past the card is an answer too.
 *
 * Nothing in here may import `#imports`, so it stays testable outside the
 * extension runtime. The storage adapter lives in ./store.
 */

export interface ReviewState {
  /** Unix ms of the first Thread opened with this logic installed. */
  firstSeen: number | null;
  /** Threads opened. */
  threads: number;
  /** Distinct local days on which a Thread was opened. */
  days: number;
  /** The local day (YYYY-MM-DD) last counted in `days`. */
  lastDay: string | null;
  /** Times the card has been seen. */
  asks: number;
  /** Unix ms of the last sighting. */
  lastAsked: number | null;
  /** Clicked through to the store; never ask again. */
  rated: boolean;
}

export const INITIAL_REVIEW_STATE: ReviewState = {
  firstSeen: null,
  threads: 0,
  days: 0,
  lastDay: null,
  asks: 0,
  lastAsked: null,
  rated: false,
};

const DAY = 24 * 60 * 60 * 1000;

export const RULES = {
  minThreads: 15,
  minDays: 3,
  minAge: 7 * DAY,
  gap: 30 * DAY,
  maxAsks: 2,
};

function localDay(now: number): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

export function recordThread(s: ReviewState, now: number): ReviewState {
  const day = localDay(now);
  return {
    ...s,
    firstSeen: s.firstSeen ?? now,
    threads: s.threads + 1,
    days: day === s.lastDay ? s.days : s.days + 1,
    lastDay: day,
  };
}

export function shouldAsk(s: ReviewState, now: number): boolean {
  if (s.rated || s.asks >= RULES.maxAsks || s.firstSeen == null) return false;
  if (s.threads < RULES.minThreads || s.days < RULES.minDays) return false;
  if (now - s.firstSeen < RULES.minAge) return false;
  return s.lastAsked == null || now - s.lastAsked >= RULES.gap;
}

export function recordAsk(s: ReviewState, now: number): ReviewState {
  return { ...s, asks: s.asks + 1, lastAsked: now };
}

export function recordRated(s: ReviewState): ReviewState {
  return { ...s, rated: true };
}

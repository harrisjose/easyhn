// Refresh the HN HTML fixtures used by parse.test.ts.
// Usage: pnpm test:fixtures
//
// Also run daily by .github/workflows/live-hn.yml, so the parser tests see
// HN's current markup and not only what it looked like at the last refresh.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const UA = 'Mozilla/5.0';
const dir = new URL('./fixtures/', import.meta.url);

// HN's robots.txt asks for 30s between requests, and answers a plain "Sorry"
// to clients that go faster.
const CRAWL_DELAY = 30_000;
const RETRY_DELAYS = [60_000, 120_000];
let lastRequest = 0;

/**
 * Fetch an HN page, pacing requests and retrying when rate-limited. Throws
 * when HN won't serve the page, so a blocked fetch is reported as a fetch
 * failure and never reaches the parser tests as a "markup change".
 */
async function get(path: string): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    const wait = lastRequest + CRAWL_DELAY - Date.now();
    if (wait > 0) await sleep(wait);
    lastRequest = Date.now();

    const { status, body } = curl(`https://news.ycombinator.com/${path}`);
    if (status === 200 && body.includes('<html')) return body;

    const why = `${status} ${body.trim().slice(0, 40)}`;
    if (attempt >= RETRY_DELAYS.length) {
      throw new Error(`HN refused /${path} after ${attempt + 1} tries (${why})`);
    }
    console.log(`/${path}: ${why}; retrying in ${RETRY_DELAYS[attempt] / 1000}s`);
    await sleep(RETRY_DELAYS[attempt]);
  }
}

/**
 * Node's own fetch gets a 419 "Sorry" on /item pages however its headers are
 * set, while curl with the same User-Agent is served normally, so HN seems to
 * tell the two apart below HTTP. curl ships on macOS and GitHub's runners.
 */
function curl(url: string): { status: number; body: string } {
  const out = execFileSync('curl', ['-sS', '-A', UA, '-w', '\\n%{http_code}', url], {
    encoding: 'utf8',
    maxBuffer: 50 * 1024 * 1024,
  });
  const cut = out.lastIndexOf('\n');
  return { status: Number(out.slice(cut + 1)), body: out.slice(0, cut) };
}

const save = (file: string, text: string) => writeFileSync(new URL(file, dir), text);

const news = await get('news');
save('news.html', news);

const itemId = news.match(/item\?id=(\d+)/)?.[1];
if (!itemId) throw new Error('could not find an item id on the front page');
save('itemid.txt', itemId);
const item = await get(`item?id=${itemId}`);
save('item.html', item);
save('user.html', await get('user?id=pg'));
// pg rarely comments any more; dang's comments page is never empty.
save('threads.html', await get('threads?id=dang'));

// A comment from that thread, fetched as its own /item page — the permalink
// shape, which HN renders completely differently from a story. Prefer one that
// has replies, so the fixture also covers parsing the subtree below it.
const commentId = pickComment(item);
if (!commentId) throw new Error(`no comments on item ${itemId} to permalink`);
save('commentid.txt', commentId);
save('comment.html', await get(`item?id=${commentId}`));

console.log(`Fixtures refreshed (item ${itemId}, comment ${commentId}).`);

/** A comment with at least one reply (its successor is indented deeper). */
function pickComment(html: string): string | undefined {
  const rows = [...html.matchAll(/comtr['"] id=['"](\d+)['"][\s\S]*?indent=['"](\d+)['"]/g)].map(
    (m) => ({ id: m[1], indent: Number(m[2]) }),
  );
  const parent = rows.find((row, i) => rows[i + 1] && rows[i + 1].indent > row.indent);
  return (parent ?? rows[0])?.id;
}

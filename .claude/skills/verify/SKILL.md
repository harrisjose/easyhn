---
name: verify
description: Run easyhn in the dev browser, check a change on real Hacker News pages, and capture screenshots as evidence. Use after changing UI or behaviour, before saying it works, and when asked for screenshots.
---

# Verify easyhn

Drive the dev browser with `scripts/cdp.mjs` (no extra dependencies). Every command is documented in its header. Write evidence to `.verify/`, which is gitignored.

## Start

1. `pnpm compile && pnpm test`: type check, then parser, ledger and rule tests. These need no browser.
2. Start the dev browser in the background: `tail -f /dev/null | pnpm dev`. The `tail` keeps stdin open so WXT doesn't exit. Wait for `Opened browser`. It opens a Chrome window on Harris's screen, using a dedicated profile under `.wxt/chrome-profile` that stays logged in to HN.
3. `node scripts/cdp.mjs ready`. The dev build sometimes fails to register its content script, which leaves HN untouched. This command registers it. Run it again after every code change: otherwise Chrome keeps serving the older build.

## Look at a page

- `node scripts/cdp.mjs nav <url>`, wait about 3 seconds, then `node scripts/cdp.mjs shot .verify/NAME.png`. Shots are 1280×800 at 2x. Add `x,y,w,h` to crop, and read the crop rather than the full shot.
- `node scripts/cdp.mjs eval '<js>'` runs in the HN tab. easyhn renders inside the `easyhn-root` shadow root, so query with `document.querySelector("easyhn-root").shadowRoot.querySelector(...)`.
- To find a short thread: on `/news`, collect the `item?id=` links from the shadow root.
- The popup: `node scripts/cdp.mjs popup .verify/popup.png`.

## Set up state

`node scripts/cdp.mjs ext-eval '<js>'` runs in an extension page, where `chrome.storage` is available.

- Settings: `chrome.storage.sync`, key `settings`. To test dark mode, spread the existing value and change `theme`. Don't replace the whole object.
- Visits: `chrome.storage.local`, key `visits`.
- Rating ask: `chrome.storage.local`, key `reviewPrompt`. To make the card due, set `{ firstSeen: Date.now() - 10*864e5, threads: 20, days: 5, lastDay: null, asks: 0, lastAsked: null, rated: false }`, then open a thread and scroll to the bottom. Seeing the card uses up one ask, so reseed before each shot.

Note what you change, and put it back afterwards (for example `theme`). Remove keys you added.

## Limits

- Only Chrome is driven. For Firefox, check `pnpm build:firefox` succeeds. Look in the browser only when the change is Firefox-specific.
- Posting a comment or voting acts on Harris's real HN account. Don't do either without asking.

## Finish

Stop the dev server task. Keep `.verify/` evidence until it's no longer useful.

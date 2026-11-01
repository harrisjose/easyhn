// Drive the WXT dev browser over CDP (it's launched with
// --remote-debugging-port=9222, see wxt.config.ts). Zero deps — uses Node's
// built-in WebSocket (Node 22+).
//
//   node scripts/cdp.mjs ready                (re)load the current content script;
//                                             run again after each code change
//   node scripts/cdp.mjs nav <url>            navigate the HN tab (or first tab)
//   node scripts/cdp.mjs shot <out.png>       screenshot at 1280×800 CSS px
//   node scripts/cdp.mjs eval '<expression>'  evaluate JS in the HN tab
//   node scripts/cdp.mjs ext-eval '<expr>'    evaluate JS in an extension page
//                                             (chrome.storage etc. are in scope)
//   node scripts/cdp.mjs popup <out.png>      screenshot the toolbar popup

import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const PORT = process.env.CDP_PORT ?? 9222;

// Chrome derives an unpacked extension's id from its absolute path: the first
// 32 hex digits of its SHA-256, each mapped 0-f -> a-p.
function devExtensionId() {
  const hex = createHash('sha256').update(resolve('.output/chrome-mv3-dev')).digest('hex');
  return [...hex.slice(0, 32)].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
}

/** Open an extension page in a throwaway tab, run `fn` against it, close it. */
async function withExtensionPage(path, fn) {
  const url = `chrome-extension://${devExtensionId()}/${path}`;
  const res = await fetch(`http://localhost:${PORT}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' });
  const tab = await res.json();
  const cdp = await connect(tab.webSocketDebuggerUrl);
  try {
    await new Promise((r) => setTimeout(r, 600));
    return await fn(cdp);
  } finally {
    cdp.close();
    await fetch(`http://localhost:${PORT}/json/close/${tab.id}`);
  }
}

async function evaluate(cdp, expression) {
  const { result, exceptionDetails } = await cdp.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
}

async function pickTarget() {
  const list = await (await fetch(`http://localhost:${PORT}/json/list`)).json();
  const pages = list.filter((t) => t.type === 'page' && !t.url.startsWith('devtools://'));
  return pages.find((t) => t.url.includes('ycombinator')) ?? pages[0];
}

async function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = () => rej(new Error('WebSocket connect failed'));
  });
  let nextId = 0;
  const pending = new Map();
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
  };
  return {
    send(method, params = {}) {
      const id = ++nextId;
      ws.send(JSON.stringify({ id, method, params }));
      return new Promise((res, rej) =>
        pending.set(id, (m) => (m.error ? rej(new Error(m.error.message)) : res(m.result))),
      );
    },
    close: () => ws.close(),
  };
}

const [, , cmd, arg] = process.argv;

// The dev build registers its content script at runtime, when the background
// connects to the dev server. That handshake sometimes never happens, leaving
// HN untouched; register the script ourselves so the page can be checked.
if (cmd === 'ready') {
  try {
    await fetch(`http://localhost:${PORT}/json/version`);
  } catch {
    console.error('No dev browser on port ' + PORT + ' — run `pnpm dev` first.');
    process.exit(1);
  }
  const state = await withExtensionPage('popup.html', (cdp) =>
    evaluate(
      cdp,
      // Always re-register: Chrome keeps the script it registered, so a stale
      // registration would keep serving the build from before your change.
      `chrome.scripting.unregisterContentScripts().then(async () => {
        await chrome.scripting.registerContentScripts([{ id: 'hn', matches: ['*://news.ycombinator.com/*'],
          js: ['content-scripts/hn.js'], css: [], runAt: 'document_start' }]);
        return 'registered';
      })`,
    ),
  );
  console.log(`content script ${state}`);
  process.exit(0);
}

if (cmd === 'ext-eval') {
  const value = await withExtensionPage('popup.html', (cdp) => evaluate(cdp, arg));
  console.log(JSON.stringify(value, null, 2));
  process.exit(0);
}
if (cmd === 'popup') {
  await withExtensionPage('popup.html', async (cdp) => {
    const { width, height } = await evaluate(
      cdp,
      '(() => { const r = document.querySelector(".ehn-popup").getBoundingClientRect(); return { width: Math.ceil(r.right), height: Math.ceil(r.bottom) }; })()',
    );
    const { data } = await cdp.send('Page.captureScreenshot', {
      format: 'png',
      clip: { x: 0, y: 0, width, height, scale: 2 },
    });
    writeFileSync(arg, Buffer.from(data, 'base64'));
  });
  console.log(`wrote ${arg}`);
  process.exit(0);
}

const target = await pickTarget();
if (!target) {
  console.error('No page target found — is `pnpm dev` running?');
  process.exit(1);
}
const cdp = await connect(target.webSocketDebuggerUrl);

if (cmd === 'nav') {
  await cdp.send('Page.navigate', { url: arg });
  console.log(`navigating ${target.id} -> ${arg}`);
} else if (cmd === 'shot') {
  // Keep store captures at their final aspect ratio. Device emulation is scoped
  // to this CDP session, so it must happen in the same command as the shot.
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1280,
    height: 800,
    deviceScaleFactor: 2,
    mobile: false,
  });
  await new Promise((resolve) => setTimeout(resolve, 200));
  // Optional 3rd arg: "x,y,w,h" clip region (CSS px, viewport-relative) for a zoomed crop.
  const clipArg = process.argv[4];
  const params = { format: 'png' };
  if (clipArg) {
    // Relative to the visible viewport; the clip itself is in page coordinates.
    const [x, y, width, height] = clipArg.split(',').map(Number);
    const scrollY = await evaluate(cdp, 'window.scrollY');
    params.clip = { x, y: y + scrollY, width, height, scale: 3 };
  }
  const { data } = await cdp.send('Page.captureScreenshot', params);
  writeFileSync(arg, Buffer.from(data, 'base64'));
  console.log(`wrote ${arg}`);
} else if (cmd === 'eval') {
  const { result } = await cdp.send('Runtime.evaluate', {
    expression: arg,
    returnByValue: true,
    awaitPromise: true,
  });
  console.log(JSON.stringify(result.value, null, 2));
} else {
  console.error('usage: node scripts/cdp.mjs nav|shot|eval <arg>');
  process.exit(1);
}
cdp.close();

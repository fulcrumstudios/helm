import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VIDEO_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(VIDEO_DIR, '..');
const OUT_DIR = path.join(VIDEO_DIR, 'public', 'ui');
const PORT = 5189;
const BASE_URL = `http://localhost:${PORT}/`;

function findChromeExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Chrome/Edge executable not found.');
}

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // keep polling
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for Vite dev server at ${url}`);
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  console.log(`Starting temporary Vite server on port ${PORT}...`);
  const viteProc = spawn(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['vite', '--port', String(PORT), '--strictPort'],
    {
      cwd: REPO_ROOT,
      stdio: 'pipe',
      shell: process.platform === 'win32',
    }
  );

  let browser;
  try {
    await waitForServer(BASE_URL);
    console.log('Vite ready. Launching headless Chrome (2x retina)...');

    browser = await puppeteer.launch({
      executablePath: findChromeExecutable(),
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--font-render-hinting=none'],
    });

    const page = await browser.newPage();
    page.on('pageerror', (err) => console.error('[PAGEERROR]', err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') console.error('[CONSOLE ERROR]', msg.text());
    });
    // Exact 16:9 viewport matching PoolDeck's 1440px max container @ 2x DPR = 2880x1620 crystal-clear source frames
    await page.setViewport({ width: 1440, height: 810, deviceScaleFactor: 2 });

    // Intercept local agy-bridge endpoints for deterministic, crisp Coach Chat rendering
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      const url = req.url();
      if (url.startsWith('http://127.0.0.1:47321/health')) {
        req.respond({
          status: 200,
          contentType: 'application/json',
          headers: { 'Access-Control-Allow-Origin': '*' },
          body: JSON.stringify({
            ok: true,
            service: 'pooldeck-agy-bridge',
            version: '1.1.0',
            chatSupported: true,
          }),
        });
        return;
      }
      if (url.startsWith('http://127.0.0.1:47321/agy-chat')) {
        if (req.method() === 'OPTIONS') {
          req.respond({
            status: 204,
            headers: {
              'Access-Control-Allow-Origin': '*',
              'Access-Control-Allow-Methods': 'POST, OPTIONS',
              'Access-Control-Allow-Headers': 'Content-Type',
            },
          });
          return;
        }
        const replyMarkdown = [
          'You have **22,600 Google Flow credits** (90% untouched) resetting in **9 days** — here is the highest-impact way to put them to work on **PoolDeck** right now:',
          '',
          '1. **Make a 60-second launch video in Google Flow (Veo + Nano Banana 3):** Turn your live PoolDeck dashboard frames into a sleek 3D product reveal and short explainer video for GitHub, X, and YouTube.',
          '2. **Batch social thumbnails & custom icons:** Generate crisp 16:9 previews and visuals in Flow without spending a single percent of your 5-hour Gemini App chat pool.',
          '',
          'Uses monthly Flow credits that auto-reset on day 18 anyway — zero extra API spend.',
        ].join('\n');

        req.respond({
          status: 200,
          contentType: 'application/json',
          headers: { 'Access-Control-Allow-Origin': '*' },
          body: JSON.stringify({
            ok: true,
            conversationId: 'demo-explainer-conv',
            model: 'gemini-4-hydrogen-medium',
            response: replyMarkdown,
            totalTokens: 642,
          }),
        });
        return;
      }
      req.continue();
    });

    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    // Load Ultra 20x demo workspace first so Zustand builds the exact current v5 schema
    const demoBtn = await page.waitForSelector('button');
    if (demoBtn) {
      await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('button'));
        const target = btns.find((b) => /Explore Sample Ultra 20x Demo/i.test(b.textContent || ''));
        target?.click();
      });
    }
    await new Promise((r) => setTimeout(r, 400));

    // Polish persisted state for public video: remove yellow "Sample Demo Data" warning,
    // show crisp Live Verified (agy CLI) badges and realistic balances, zero personal info
    await page.evaluate(() => {
      const raw = localStorage.getItem('pooldeck-google-ai-v1');
      if (!raw) return;
      const parsed = JSON.parse(raw);
      const st = parsed.state;
      const nowIso = new Date().toISOString();
      st.isDemoData = false;
      st.onboarded = true;
      st.advisorConfig.engine = 'antigravity_cli';
      st.advisorConfig.agyModel = 'gemini-4-hydrogen-medium';
      st.pools['antigravity'].primaryRemainingPct = 78;
      st.pools['antigravity'].weeklyRemainingPct = 71;
      st.pools['antigravity'].verifiedSource = 'agy_cli_live';
      st.pools['antigravity'].lastVerifiedAt = nowIso;
      st.pools['antigravity-partner'].primaryRemainingPct = 100;
      st.pools['antigravity-partner'].weeklyRemainingPct = 100;
      st.pools['antigravity-partner'].verifiedSource = 'agy_cli_live';
      st.pools['antigravity-partner'].lastVerifiedAt = nowIso;
      st.pools['google-flow'].used = 2400; // 22,600 / 25,000 (90% left -> bright COLD pool in heatmap!)
      st.githubContext = {
        username: 'pooldeck-dev',
        lastSyncedAt: nowIso,
        repos: [
          {
            id: 101,
            name: 'pooldeck',
            fullName: 'fulcrumstudios/pooldeck',
            description: 'PoolDeck — 100% client-side Google AI usage pool & load-balancing dashboard',
            language: 'TypeScript',
            topics: ['react', 'gemini', 'dashboard'],
            stars: 42,
            isPrivate: false,
            pushedAt: nowIso,
            htmlUrl: 'https://github.com/fulcrumstudios/pooldeck',
            homepage: 'https://pooldeck.fulcrumstudios.dev/',
            readmeExcerpt: 'PoolDeck visualizes and load-balances all 11 Google AI subscription usage pools.',
            includedInContext: true,
          },
        ],
      };
      localStorage.setItem('pooldeck-google-ai-v1', JSON.stringify(parsed));
    });

    await page.reload({ waitUntil: 'networkidle0' });
    await page.evaluate(() => document.fonts.ready);
    await new Promise((r) => setTimeout(r, 400));

    // 1. Clean 6-card Pool Deck
    await page.screenshot({ path: path.join(OUT_DIR, '01-pool-deck.png') });
    console.log('Captured 01-pool-deck.png');

    // 2. Focus search bar empty
    await page.click('#feature-finder-search');
    await new Promise((r) => setTimeout(r, 150));
    await page.screenshot({ path: path.join(OUT_DIR, '02-task-router-empty.png') });
    console.log('Captured 02-task-router-empty.png');

    // 3. Type "generate game icons" -> Task Router emerald recommendation card
    await page.type('#feature-finder-search', 'generate game icons', { delay: 10 });
    await new Promise((r) => setTimeout(r, 300));
    await page.screenshot({ path: path.join(OUT_DIR, '03-task-router-icons.png') });
    console.log('Captured 03-task-router-icons.png');

    // Clear search
    await page.evaluate(() => {
      const clearBtn = document.querySelector('button[aria-label="Clear feature filter"]');
      if (clearBtn instanceof HTMLElement) clearBtn.click();
    });
    await new Promise((r) => setTimeout(r, 200));

    // 4. Open AI Optimizer -> 2x4 Heatmap + Burn-Rate Sparkline
    const clickedOpt = await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('nav button')).find((b) =>
        /AI Optimizer/i.test(b.textContent || '')
      );
      if (btn instanceof HTMLElement) {
        btn.click();
        return true;
      }
      return false;
    });
    console.log('Clicked AI Optimizer nav:', clickedOpt);
    await page.waitForFunction(
      () => document.body.innerText.includes('Subscription Load-Balance Monitor'),
      { timeout: 15000 }
    );
    await new Promise((r) => setTimeout(r, 450));
    await page.screenshot({ path: path.join(OUT_DIR, '04-optimizer-heatmap.png') });
    console.log('Captured 04-optimizer-heatmap.png');

    // 5. Click Flow Credits tile in heatmap to show Cold Pool Explorer
    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        /Flow Credits/i.test(b.textContent || '') && /left/i.test(b.textContent || '')
      );
      btn?.click();
    });
    await new Promise((r) => setTimeout(r, 300));
    await page.screenshot({ path: path.join(OUT_DIR, '05-optimizer-flow-selected.png') });
    console.log('Captured 05-optimizer-flow-selected.png');

    // 6. Switch to Coach Chat & ask the Flow Credits question (gets clean intercepted answer rendered natively!)
    await page.evaluate(() => {
      const tab = Array.from(document.querySelectorAll('button[role="tab"]')).find((b) =>
        /Coach Chat/i.test(b.textContent || '')
      );
      tab?.click();
    });
    await page.waitForSelector('#advisor-prompt-input', { timeout: 5000 });
    await new Promise((r) => setTimeout(r, 250));
    await page.click('#advisor-prompt-input');
    await page.type(
      '#advisor-prompt-input',
      "I haven't touched my Google Flow credits — what could I use them for on my project?",
      { delay: 5 }
    );
    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        /Ask Antigravity|Ask Gemini/i.test(b.textContent || '')
      );
      btn?.click();
    });
    await page.waitForFunction(
      () => document.body.innerText.includes('Make a 60-second launch video'),
      { timeout: 8000 }
    );
    await new Promise((r) => setTimeout(r, 400));
    await page.screenshot({ path: path.join(OUT_DIR, '06-coach-chat-flow.png') });
    console.log('Captured 06-coach-chat-flow.png');

    // 7. Return to Pool Deck and capture Sync PC & Phone Instant QR modal
    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        /^Pool Deck$/i.test((b.textContent || '').trim())
      );
      btn?.click();
    });
    await new Promise((r) => setTimeout(r, 250));
    await page.click('button[aria-label="Sync PC and Phone"]');
    await page.waitForSelector('div[role="dialog"]', { timeout: 5000 });
    await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        /Instant QR/i.test(b.textContent || '')
      );
      btn?.click();
    });
    await page.waitForFunction(
      () => {
        const img = document.querySelector('img[alt*="QR code carrying"]');
        return img && img.complete && img.naturalWidth > 0;
      },
      { timeout: 8000 }
    );
    await new Promise((r) => setTimeout(r, 300));
    await page.screenshot({ path: path.join(OUT_DIR, '07-phone-sync-qr.png') });
    console.log('Captured 07-phone-sync-qr.png');

    // Close modal, resize to 390x844 @ 2x for clean Phone frame
    await page.click('button[aria-label="Close sync modal"]');
    await new Promise((r) => setTimeout(r, 150));
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
    await new Promise((r) => setTimeout(r, 350));
    await page.screenshot({ path: path.join(OUT_DIR, '08-mobile-deck.png') });
    console.log('Captured 08-mobile-deck.png');

    console.log('All 8 retina UI frames captured cleanly!');
  } finally {
    if (browser) await browser.close();
    if (viteProc && !viteProc.killed) {
      if (process.platform === 'win32') {
        spawn('taskkill', ['/pid', String(viteProc.pid), '/f', '/t']);
      } else {
        viteProc.kill('SIGTERM');
      }
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

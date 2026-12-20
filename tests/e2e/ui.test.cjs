// Browser tests of the web UI against the simulator (tests/e2e/simulator.py).
//
//   node --test tests/e2e/          (needs: python with sonosyt's dependencies,
//                                    Playwright with Chromium, ffmpeg for the video tests)
//
// Each test opens a fresh page on a fresh simulator, so tests never see each
// other's queue or library.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..', '..');
const PYTHON = process.env.PYTHON || (fs.existsSync(path.join(ROOT, '.venv/bin/python')) ? path.join(ROOT, '.venv/bin/python') : 'python3');
let browser;

// A short test video for the video tests (without ffmpeg they are skipped). Made at
// load time, because whether a test is skipped is decided when the file is read.
const video = (() => {
  try {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sonosyt-video-')), 'test.webm');
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=10:d=30',
      '-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '150k', file]);
    return file;
  } catch (e) { return null; }
})();

function freePort() {
  return new Promise((resolve) => {
    const srv = net.createServer().listen(0, '127.0.0.1', () => { const { port } = srv.address(); srv.close(() => resolve(port)); });
  });
}

async function startSimulator() {
  const port = await freePort();
  const cache = fs.mkdtempSync(path.join(os.tmpdir(), 'sonosyt-e2e-'));
  const args = [path.join(__dirname, 'simulator.py'), String(port), cache, ...(video ? [video] : [])];
  const proc = spawn(PYTHON, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  proc.stderr.on('data', (d) => { output += d; });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('simulator did not start:\n' + output)), 20000);
    proc.stdout.on('data', (d) => { if (String(d).includes('simulator on')) { clearTimeout(timer); resolve(); } });
    proc.on('exit', (code) => reject(new Error(`simulator exited (${code}):\n${output}`)));
  });
  return { base: `http://127.0.0.1:${port}`, stop: () => proc.kill() };
}

// A page on its own simulator; collects script errors, which every test checks at the end.
async function open(t, { width = 412, height = 870, scheme = 'dark', app = false, settings } = {}) {
  const sim = await startSimulator();
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, colorScheme: scheme });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|vibrate/.test(m.text())) errors.push(m.text()); });
  await page.route(/^https:\/\//, (r) => r.abort());   // no internet in tests
  if (settings) await page.addInitScript((s) => localStorage.setItem('settings', JSON.stringify(s)), settings);
  if (app) {
    await page.addInitScript(() => {
      window.__app = [];
      window.SonosytApp = new Proxy({}, { get: (_, name) => (...args) => window.__app.push([name, ...args]) });
    });
  }
  await page.goto(sim.base + '/');
  await page.waitForSelector('#speaker option', { state: 'attached' });
  t.after(async () => { await context.close(); sim.stop(); });
  const log = async () => (await (await page.request.get(sim.base + '/_log')).json());
  const play = (ids) => page.request.post(sim.base + '/api/play', { data: { speaker: 'Wohnzimmer', ids } });
  return { page, errors, log, play, base: sim.base };
}

const noErrors = (errors) => assert.deepEqual(errors, [], 'no script errors');

before(async () => { browser = await chromium.launch(); });
after(() => browser && browser.close());

test('start screen loads with charts and no errors', async (t) => {
  const { page, errors } = await open(t);
  await page.waitForSelector('#chartBox:not([hidden]) #charts .card');
  assert.equal(await page.textContent('#chartTitle'), 'Top-Songs Deutschland');
  assert.ok(await page.isHidden('#welcome'));
  noErrors(errors);
});

test('music search shows top hit, songs and videos; the filter shows all videos', async (t) => {
  const { page, errors } = await open(t);
  await page.click('#tabs [data-tab=search]');
  await page.fill('#q', 'fred again live');   // "live": the long set belongs in the results too
  await page.press('#q', 'Enter');
  await page.waitForSelector('#results .track');
  assert.deepEqual(await page.locator('#results .section-head').allTextContents(), ['Songs', 'Videos und Sets']);
  assert.equal(await page.textContent('.top-hit b'), 'Fred again..');
  assert.ok((await page.locator('#results .title').allTextContents()).includes('Rooftop Live'), 'titles are cleaned up');
  await page.click('#musicOnly');
  await page.waitForFunction(() => !document.querySelector('#results .section-head'));
  noErrors(errors);
});

test('playing a result fills the mini player, with ring and time left', async (t) => {
  const { page, errors, log } = await open(t);
  await page.click('#tabs [data-tab=search]');
  await page.fill('#q', 'fred');
  await page.press('#q', 'Enter');
  await page.click(':nth-match(#results .track .main, 1)');
  await page.waitForFunction(() => document.getElementById('nowTitle').textContent === 'Delilah');
  assert.match(await page.textContent('#nowSub'), /noch \d+:\d+ · Fred again\.\./);
  assert.ok(await page.isVisible('#toggle .ring'));
  assert.deepEqual((await log()).find((e) => e[0] === 'enqueue'), ['enqueue', 'now', ['bbbbbbbbbbb']]);
  noErrors(errors);
});

test('long set: chapters in the player, next jumps to the next chapter', async (t) => {
  const { page, errors, log, play } = await open(t);
  await play(['aaaaaaaaaaa']);
  await page.click('#nowMeta');
  await page.waitForSelector('#npChapter:not([hidden])');
  assert.match(await page.textContent('#npChapterText'), /^Kapitel 1\/8 · Intro$/);
  await page.waitForFunction(() => document.querySelectorAll('#seekMarks i').length === 7);
  await page.click('[data-action=next]');
  await page.waitForFunction(() => /Marea/.test(document.getElementById('toast').textContent));
  assert.deepEqual((await log()).at(-1), ['control', 'seek', 600]);
  noErrors(errors);
});

test('rooms are grouped from the player after "Übernehmen"', async (t) => {
  const { page, errors, log, play } = await open(t);
  await play(['bbbbbbbbbbb']);
  await page.click('#nowMeta');
  await page.click('#npRoomsBtn');
  await page.waitForSelector('#roomSheet .room-row');
  assert.ok(await page.isDisabled('#applyRooms'));
  await page.click('#roomSheet .room-row:has-text("Küche") .head');
  await page.click('#applyRooms');
  await page.waitForFunction(() => /Spielt gemeinsam/.test(document.getElementById('toast').textContent));
  assert.ok((await log()).some((e) => e[0] === 'group' && e[1] === 'Küche' && e[2] === true));
  noErrors(errors);
});

test('lyrics take the place of the cover and give it back', async (t) => {
  const { page, errors, play } = await open(t);
  await play(['bbbbbbbbbbb']);
  await page.click('#nowMeta');
  await page.click('#npLyrics');
  await page.waitForSelector('#npLyricsView .lyric');
  assert.ok(await page.evaluate(() => document.getElementById('player').classList.contains('lyrics-mode')));
  await page.click('#npLyricsClose');
  assert.equal(await page.evaluate(() => document.getElementById('lyricsBody').parentElement.id), 'lyricsSheet');
  noErrors(errors);
});

test('video goes full screen through the app, and back leaves it', { skip: !video && 'needs ffmpeg' }, async (t) => {
  const { page, errors, play } = await open(t, { app: true });
  await play(['ccccccccccc']);
  await page.click('#nowMeta');
  await page.waitForFunction(() => document.getElementById('player').classList.contains('video-ready'), null, { timeout: 15000 });
  // Upright, the buttons below the video play and skip: on the video only the full-screen button.
  assert.ok(await page.isVisible('#vcFull'), 'full-screen button on the video');
  assert.ok(await page.isHidden('#vcPlay') && await page.isHidden('#vcSeek'), 'no second play button and seek bar');
  await page.click('#npVideo', { position: { x: 60, y: 40 } });   // a tap on the video goes full screen
  assert.ok(await page.evaluate(() => document.getElementById('player').classList.contains('fullscreen')));
  assert.deepEqual(await page.evaluate(() => window.__app.filter((c) => c[0] === 'setFullscreen')), [['setFullscreen', true]]);
  const box = await page.locator('#npVideo').boundingBox();
  assert.deepEqual([box.width, box.height].map(Math.round), [412, 870], 'the video fills the whole screen');
  await page.click('#npVideo', { position: { x: 100, y: 100 } });   // full screen: a tap shows all controls
  await page.waitForSelector('#vidControls.show');
  assert.ok(await page.isVisible('#vcPlay') && await page.isVisible('#vcSeek'));
  await page.goBack();
  await page.waitForFunction(() => !document.getElementById('player').classList.contains('fullscreen'));
  assert.ok(await page.evaluate(() => document.getElementById('player').classList.contains('expanded')), 'still in the player');
  assert.ok(await page.evaluate(() => window.__app.some((c) => c[0] === 'setVideoShowing' && c[1] === true)),
    'the app knows a video shows, for picture-in-picture');
  await page.evaluate(() => window.sonosytPip(true));   // the app shrank into a small window
  const small = await page.locator('#npVideo').boundingBox();
  assert.deepEqual([small.width, small.height].map(Math.round), [412, 870], 'only the video in picture-in-picture');
  await page.evaluate(() => window.sonosytPip(false));
  noErrors(errors);
});

test('voice search: the words from the app are searched', async (t) => {
  const { page, errors } = await open(t, { app: true });
  await page.click('#tabs [data-tab=search]');
  assert.ok(await page.isVisible('#voice'), 'microphone shown in the app');
  await page.click('#voice');
  assert.ok(await page.evaluate(() => window.__app.some((c) => c[0] === 'startVoiceSearch')));
  await page.evaluate(() => window.sonosytVoiceResult('fred'));
  assert.equal(await page.inputValue('#q'), 'fred');
  await page.waitForSelector('#results .track');
  await page.click('#voice');
  await page.evaluate(() => window.sonosytVoiceResult(false));   // no speech recognition on the phone
  await page.waitForSelector('#toast.show.error');
  noErrors(errors);
});

test('settings: update check reports app and server', async (t) => {
  const { page, errors } = await open(t);
  await page.click('#openSettings');
  await page.click('#checkUpdates');
  await page.waitForFunction(() => document.querySelectorAll('#updRows .upd-row').length > 0);
  assert.match(await page.textContent('#updRows'), /Server.*0\.2\.99 verfügbar/);
  noErrors(errors);
});

test('small phone: the full-screen player fits without scrolling', async (t) => {
  const { page, errors, play } = await open(t, { width: 360, height: 600 });
  await play(['aaaaaaaaaaa']);
  await page.click('#nowMeta');
  await page.waitForTimeout(800);
  const fits = await page.evaluate(() => { const p = document.getElementById('player'); return p.scrollHeight <= p.clientHeight + 1; });
  assert.ok(fits);
  noErrors(errors);
});

test('landscape phone: the video fills the screen and a tap shows its controls', { skip: !video && 'needs ffmpeg' }, async (t) => {
  const { page, errors, log, play } = await open(t, { width: 762, height: 340 });
  await play(['ccccccccccc']);
  await page.click('#nowMeta');
  await page.waitForFunction(() => document.getElementById('player').classList.contains('video-ready'), null, { timeout: 15000 });
  const box = await page.locator('#npVideo').boundingBox();
  assert.deepEqual([box.width, box.height].map(Math.round), [762, 340]);
  await page.click('#npVideo', { position: { x: 100, y: 100 } });
  await page.waitForSelector('#vidControls.show');
  await page.click('#vcNext');
  await page.waitForTimeout(400);
  assert.ok((await log()).some((e) => e[0] === 'control' && e[1] === 'next'));
  noErrors(errors);
});

test('wide screen: the player stays open as a column', async (t) => {
  const { page, errors, play } = await open(t, { width: 1280, height: 800, scheme: 'light' });
  await play(['bbbbbbbbbbb']);
  await page.waitForTimeout(800);
  const box = await page.locator('#player').boundingBox();
  assert.equal(Math.round(box.width), 400);
  assert.ok(await page.evaluate(() => document.body.classList.contains('docked')));
  noErrors(errors);
});

// ---- the rest of the app: queue, library, alarms, presets, settings, artists -------------------

async function searchFor(page, term) {
  await page.click('#tabs [data-tab=search]');
  await page.fill('#q', term);
  await page.press('#q', 'Enter');
  await page.waitForSelector('#results .track');
}

async function menuOf(page, n, item) {
  await page.click(`:nth-match(#results .track, ${n}) button[aria-label^="Weitere"]`);
  await page.click(`#menuItems .menu-item:has-text("${item}")`);
}

const toastSays = (page, re) => page.waitForFunction((src) => new RegExp(src).test(document.getElementById('toast').textContent), re.source);

test('queue: shows what is queued and plays a chosen entry', async (t) => {
  const { page, errors, log, play } = await open(t);
  await play(['bbbbbbbbbbb', 'ccccccccccc']);
  await page.click('#nowMeta');
  await page.click('#npQueue');
  await page.waitForFunction(() => document.querySelectorAll('#queue li').length === 2);
  await page.click('#queue li:nth-child(2) .main');
  await page.waitForFunction(() => document.getElementById('sheet').hidden || true);
  await page.waitForTimeout(500);
  assert.ok((await log()).some((e) => e[0] === 'control' && e[1] === 'play_index' && e[2] === 1));
  noErrors(errors);
});

test('playlist and favourite from the track menu end up in the library', async (t) => {
  const { page, errors } = await open(t);
  await searchFor(page, 'fred');
  await menuOf(page, 1, 'Zu den Favoriten');
  await menuOf(page, 1, 'Zu einer Playlist');
  await page.fill('#plName', 'Abendrunde');
  await page.press('#plName', 'Enter');
  await toastSays(page, /Abendrunde/);
  await page.click('#tabs [data-tab=library]');
  await page.click('[data-lib=playlists]');
  await page.waitForSelector('#libList :text("Abendrunde")');
  await page.click('[data-lib=favorites]');
  assert.deepEqual(await page.locator('#libList .title').allTextContents(), ['Delilah']);
  noErrors(errors);
});

test('alarm: a new alarm is saved on the server', async (t) => {
  const { page, errors, base } = await open(t);
  await searchFor(page, 'fred');
  await menuOf(page, 1, 'Zu den Favoriten');
  await page.click('#openSettings');
  await page.click('#addAlarm');
  await page.fill('#alTime', '06:45');
  await page.click('#alSave');
  await page.waitForSelector('#alarmList .alarm-row');
  const alarms = await (await page.request.get(base + '/api/alarms')).json();
  assert.equal(alarms.length, 1);
  assert.equal(alarms[0].time, '06:45');
  noErrors(errors);
});

test('preset: saved with a name and shown on the start screen', async (t) => {
  const { page, errors } = await open(t);
  await searchFor(page, 'fred');
  await menuOf(page, 1, 'Zu den Favoriten');
  await page.click('#tabs [data-tab=home]');
  await page.click('#presets .preset-intro');
  await page.fill('#prName', 'Abendessen');
  await page.click('#prSave');
  await page.waitForSelector('#presets .preset:has-text("Abendessen")');
  noErrors(errors);
});

test('settings: the light theme is applied and kept after a reload', async (t) => {
  const { page, errors } = await open(t);
  await page.click('#openSettings');
  await page.click('[data-set=theme] [data-v=light]');
  assert.equal(await page.getAttribute('html', 'data-theme'), 'light');
  await page.reload();
  await page.waitForSelector('#speaker option', { state: 'attached' });
  assert.equal(await page.getAttribute('html', 'data-theme'), 'light');
  noErrors(errors);
});

test('artist page from the menu; following puts the artist in the library', async (t) => {
  const { page, errors } = await open(t);
  await searchFor(page, 'fred');
  await menuOf(page, 1, 'Mehr von');
  await page.waitForSelector('#followArtist:visible');
  assert.equal(await page.textContent('#count'), 'Fred again..');
  await page.click('#followArtist');
  await toastSays(page, /Du folgst/);
  await page.click('#tabs [data-tab=library]');
  await page.click('[data-lib=artists]');
  assert.deepEqual(await page.locator('#libList .artist-row span:last-child').allTextContents(), ['Fred again..']);
  noErrors(errors);
});

test('YouTube account: a file without a sign-in is refused with an explanation', async (t) => {
  const { page, errors } = await open(t);
  await page.click('#openSettings');
  await page.click('#openYt');
  await page.fill('#ytText', 'keine Anmeldung');
  await page.click('#ytSave');
  await toastSays(page, /keine YouTube-Anmeldung/);
  noErrors(errors);
});

test('keyboard: n plays the next track, space pauses', async (t) => {
  const { page, errors, log, play } = await open(t);
  await play(['bbbbbbbbbbb', 'ccccccccccc']);
  await page.waitForFunction(() => document.getElementById('nowTitle').textContent === 'Delilah');
  await page.keyboard.press('n');
  await page.keyboard.press(' ');
  await page.waitForTimeout(600);
  const actions = (await log()).filter((e) => e[0] === 'control').map((e) => e[1]);
  assert.ok(actions.includes('next') && actions.includes('pause'), actions.join());
  noErrors(errors);
});

test('settings: the self test lists every step', async (t) => {
  const { page, errors } = await open(t);
  await page.click('#openSettings');
  await page.click('#runSelfTest');
  await page.waitForSelector('#selfTest .check-line');
  const lines = await page.locator('#selfTest .check-line span').allTextContents();
  assert.ok(lines[0].startsWith('YouTube-Suche'), lines.join(' | '));
  assert.ok(lines.some((l) => l.startsWith('Lautsprecher Wohnzimmer')));
  assert.equal(await page.textContent('#selfTest .check-summary'), 'Alles in Ordnung.');
  noErrors(errors);
});

test('library backup is downloaded and restored', async (t) => {
  const { page, errors } = await open(t);
  await searchFor(page, 'fred');
  await menuOf(page, 1, 'Zu den Favoriten');
  await page.click('#openSettings');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#backupLibrary')]);
  assert.match(download.suggestedFilename(), /^sonosyt-bibliothek-\d{4}-\d{2}-\d{2}\.json$/);
  const file = await download.path();
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).favorites.length, 1);
  await page.evaluate(() => fetch('/api/favorite', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: 'bbbbbbbbbbb', favorite: false }) }));
  await page.click('#restoreLibrary');                 // first tap: warning
  await toastSays(page, /noch einmal tippen/);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#restoreLibrary')]);
  await chooser.setFiles(file);
  await toastSays(page, /Wiederhergestellt: 1 Favoriten/);
  noErrors(errors);
});

test('a second device takes over settings and search history', async (t) => {
  const { page, errors, base } = await open(t);
  await page.click('#openSettings');
  await page.click('[data-set=theme] [data-v=light]');
  await page.click('[data-close]:visible');
  await searchFor(page, 'boiler room');
  await page.waitForTimeout(1200);   // changes reach the server a moment later
  const tablet = await browser.newContext({ viewport: { width: 800, height: 1000 } });
  t.after(() => tablet.close());
  const other = await tablet.newPage();
  await other.route(/^https:\/\//, (r) => r.abort());
  await other.goto(base + '/');
  await other.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'light');
  await other.click('#tabs [data-tab=search]');
  assert.ok((await other.locator('#recent').textContent()).includes('boiler room'));
  noErrors(errors);
});

// ---- accessibility: axe-core finds nothing on the main screens, in both themes ----------------

for (const scheme of ['dark', 'light']) {
  test(`accessibility (${scheme}): no axe-core findings on the main screens`, async (t) => {
    const axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
    const { page, errors, play } = await open(t, { scheme, settings: { theme: scheme } });
    await play(['bbbbbbbbbbb', 'ccccccccccc']);
    await page.reload();
    await page.waitForSelector('#speaker option', { state: 'attached' });
    const findings = [];
    const audit = async (screen) => {
      await page.waitForTimeout(900);   // after fade-in animations, which would distort colours
      await page.addScriptTag({ content: axe });
      const found = await page.evaluate(async () => (await window.axe.run(document)).violations
        .map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', ')}`));
      findings.push(...found.map((f) => `${screen} – ${f}`));
    };
    await audit('Start');
    await searchFor(page, 'fred');
    await audit('Suche');
    await page.click('#tabs [data-tab=library]');
    await audit('Bibliothek');
    await page.click('#tabs [data-tab=rooms]');
    await audit('Räume');
    await page.click('#nowMeta');
    await audit('Player');
    await page.click('#npQueue');
    await audit('Warteschlange');
    await page.goBack();
    await page.goBack();
    await page.click('#openSettings');
    await audit('Einstellungen');
    assert.deepEqual(findings, []);
    noErrors(errors);
  });
}

// MIDNIGHT GLOBE 紹介動画を、本物のアプリ画面を撮影して生成する。
//
// 仕組み:
//   1. MG_RECORD=1 でビルドし、録画用フック (window.__mgRecord) を有効化
//      （通常ビルドではフックは無効で、公開版には含まれない）
//   2. ヘッドレスChromeでアプリを開き、フックで表示時刻・回転・ズーム・
//      設定を台本どおりに動かしながら CDP screencast で撮影
//   3. 映像は仮想時計を1フレームずつ進める決定的ステップ撮影で
//      滑らかな30fpsにし、音声は別パスで実時間再生してアプリ本物の
//      音 (BGM・カウントダウン音・チャイム) を録音、ffmpeg で合成
//
// 使い方:
//   npm i -D puppeteer-core   # 初回のみ (.npmrc で Takumi Guard 経由)
//   node tools/make-intro-video.mjs [出力パス]
//
// Chrome の場所は環境変数 CHROME_PATH で指定できる。未指定なら
// 一般的なパスと puppeteer のキャッシュから探す。
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv[2] || join(root, 'media', 'midnight-globe-intro.mp4');
const W = 1280, H = 720, FPS = 30;
const DURATION = 31; // seconds

async function loadPuppeteer() {
  try {
    return (await import('puppeteer-core')).default;
  } catch {
    const candidates = [
      process.env.PUPPETEER_CORE_PATH,
      join(root, 'node_modules', 'puppeteer-core'),
      join(homedir(), 'workspace', 'shot-tool', 'node_modules', 'puppeteer-core'),
    ].filter(Boolean);
    const require = createRequire(import.meta.url);
    for (const c of candidates) {
      if (existsSync(c)) return require(c);
    }
    throw new Error('puppeteer-core が見つかりません。npm i -D puppeteer-core を実行してください');
  }
}

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);
  for (const c of candidates) if (existsSync(c)) return c;
  const caches = [
    join(homedir(), '.cache', 'puppeteer'),
    join(homedir(), 'workspace', 'shot-tool', 'chrome-headless-shell'),
  ];
  for (const cache of caches) {
    if (!existsSync(cache)) continue;
    const stack = [cache];
    while (stack.length) {
      const dir = stack.pop();
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) stack.push(p);
        else if (/^(chrome|chrome-headless-shell|Chromium)$/.test(e.name)) return p;
      }
    }
  }
  throw new Error('Chrome が見つかりません。CHROME_PATH で指定してください');
}

// ---------- 台本 ----------
// 表示時刻はフックで固定するので、撮影日によらず同じ映像になる。
const T = {
  normal: Date.UTC(2026, 11, 14, 11, 0, 0),        // 東京 20:00
  tokyoMidnight: Date.UTC(2026, 11, 14, 14, 59, 53), // 東京 23:59:53
  newYear: Date.UTC(2026, 11, 31, 14, 59, 57),      // 東京 12/31 23:59:57
};
const CAPTIONS = [
  [2.6, 'MIDNIGHT GLOBE', '世界の0時カウントダウン'],
  [4.4, 'タイムゾーンごとの時刻を引出線で表示', '回転する地球と、約100都市・36の時間帯'],
  [10.4, '0時が近づくと、その地域へフォーカス', '10秒前から大きなカウントダウン'],
  [17.6, '普段の0時は静かに 00:00', ''],
  [20.4, 'そして新年の0時は…', ''],
  [23.8, '新年は花火でお祝い', ''],
  [27.2, '外部時刻APIで補正 / スマホ・PC・全画面対応', 'sharkpp.github.io/midnight-globe'],
];

async function main() {
  const puppeteer = await loadPuppeteer();
  const chrome = findChrome();
  mkdirSync(dirname(out), { recursive: true });
  const tmp = join(root, '.intro-video-tmp');
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });

  // 録画用ビルド → 撮影 → 通常ビルドに戻す
  execFileSync('node', ['tools/build.mjs'], {
    cwd: root, env: { ...process.env, MG_RECORD: '1', APP_VERSION: 'canary' },
    stdio: 'inherit',
  });
  try {
    const browser = await puppeteer.launch({
      executablePath: chrome,
      args: ['--no-sandbox', `--window-size=${W},${H}`,
        '--autoplay-policy=no-user-gesture-required'],
    });
    const page = await browser.newPage();
    await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
    // 時刻同期APIは現在時刻で応答させ、「同期済み」表示にする
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      if (req.url().includes('timeapi.io')) {
        const iso = new Date().toISOString().slice(0, 23);
        req.respond({
          status: 200, contentType: 'application/json',
          headers: { 'Access-Control-Allow-Origin': '*' },
          body: JSON.stringify({ dateTime: iso }),
        }).catch(() => {});
      } else {
        req.continue().catch(() => {});
      }
    });
    await page.goto(pathToFileURL(join(root, 'index.html')).href,
      { waitUntil: 'load', timeout: 30000 });
    await page.waitForFunction(() => window.__mgRecord, { timeout: 10000 });
    await new Promise((r) => setTimeout(r, 1200)); // 同期表示を安定させる

    const setupCaption = async (pg) => {
      await pg.evaluate(() => {
        const cap = document.createElement('div');
        cap.id = 'intro-caption';
        cap.style.cssText = [
          'position:fixed', 'left:50%', 'bottom:34px', 'transform:translateX(-50%)',
          'z-index:9999', 'text-align:center', 'pointer-events:none',
          'background:rgba(2,12,26,.82)', 'border:1px solid rgba(56,189,248,.45)',
          'border-radius:14px', 'padding:14px 34px', 'opacity:0',
          'font-family:sans-serif',
          'box-shadow:0 0 24px rgba(34,211,238,.25)',
        ].join(';');
        cap.innerHTML = '<div id="intro-cap-main" style="color:#e2f3ff;' +
          'font-size:31px;white-space:nowrap;font-weight:700;letter-spacing:.04em"></div>' +
          '<div id="intro-cap-sub" style="color:#7d9bb5;font-size:20px;' +
          'white-space:nowrap;margin-top:4px"></div>';
        document.body.appendChild(cap);
        window.__setCaption = (main, sub, alpha) => {
          document.getElementById('intro-cap-main').textContent = main;
          document.getElementById('intro-cap-sub').textContent = sub || '';
          cap.style.opacity = String(alpha);
        };
      });
    };
    const hookOf = (pg) => (fn, ...args) => pg.evaluate(
      (f, a) => window.__mgRecord[f](...a), fn, args);
    const captionAt = (t) => {
      for (const [start, main, sub] of CAPTIONS) {
        const end = start + 3.6;
        if (t >= start && t <= end) {
          const alpha = Math.min(1, (t - start) / 0.4, (end - t) / 0.4);
          return [main, sub, Math.max(0, alpha)];
        }
      }
      return ['', '', 0];
    };
    const sceneActions = (pg) => {
      const hook = hookOf(pg);
      return [
        [10.0, async () => {
          await hook('setTime', T.tokyoMidnight);
          await hook('setSettings', { rotationSpeed: 1.6 });
        }],
        [19.6, async () => {
          await hook('clearCelebration');
          await hook('setTime', T.newYear);
        }],
        [26.8, async () => {
          await hook('clearCelebration');
          await hook('setTime', T.normal);
          await hook('setCenter', 100, 16);
          await hook('setSettings', { rotationSpeed: 6 });
          await pg.evaluate(() => {
            const b = document.getElementById('settings-button');
            if (b) b.click();
          });
        }],
      ];
    };
    const initialState = async (pg) => {
      const hook = hookOf(pg);
      await hook('setTime', T.normal);
      await hook('setCenter', -30, 16);
      // 音・BGM・演出最大はアプリのデフォルトのまま使う
      await hook('setSettings', { rotationSpeed: 9 });
    };

    // ---- Pass 1: 映像 (仮想時計ステップ撮影で滑らかな30fps) ----
    await setupCaption(page);
    await initialState(page);
    const hook = hookOf(page);
    await hook('replayIntro');
    await hook('beginStepping');
    const actions = sceneActions(page);
    let actionIdx = 0;
    const totalFrames = DURATION * FPS;
    for (let i = 0; i < totalFrames; i++) {
      const t = i / FPS;
      while (actionIdx < actions.length && actions[actionIdx][0] <= t) {
        await actions[actionIdx][1]();
        actionIdx++;
      }
      const [main, sub, alpha] = captionAt(t);
      await page.evaluate(([m, s, a, dt]) => {
        window.__setCaption(m, s, a);
        window.__mgRecord.step(dt);
      }, [main, sub, alpha, 1000 / FPS]);
      await page.screenshot({
        path: join(tmp, `f${String(i).padStart(5, '0')}.jpg`),
        type: 'jpeg', quality: 90,
      });
      if (i % (FPS * 5) === 0) console.log(`video frame ${i}/${totalFrames}`);
    }
    await hook('endStepping');
    await page.close();
    console.log(`captured ${totalFrames} frames at ${FPS}fps`);

    // ---- Pass 2: 音声 (実時間再生でアプリ本物の音を録音) ----
    const audioPage = await browser.newPage();
    await audioPage.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
    await audioPage.setRequestInterception(true);
    audioPage.on('request', (req) => {
      if (req.url().includes('timeapi.io')) {
        req.respond({
          status: 200, contentType: 'application/json',
          headers: { 'Access-Control-Allow-Origin': '*' },
          body: JSON.stringify({ dateTime: new Date().toISOString().slice(0, 23) }),
        }).catch(() => {});
      } else {
        req.continue().catch(() => {});
      }
    });
    await audioPage.goto(pathToFileURL(join(root, 'index.html')).href,
      { waitUntil: 'load', timeout: 30000 });
    await audioPage.waitForFunction(() => window.__mgRecord, { timeout: 10000 });
    await initialState(audioPage);
    await audioPage.evaluate(() => {
      window.__mgRecord.startAudio();
      const stream = window.__mgRecord.audioStream();
      window.__recChunks = [];
      window.__recorder = new MediaRecorder(stream);
      window.__recorder.ondataavailable = (e) => window.__recChunks.push(e.data);
      window.__recorder.start(250);
    });
    const audioActions = sceneActions(audioPage);
    const t0 = Date.now();
    for (const [t, fn] of audioActions) {
      const wait = t0 + t * 1000 - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      await fn().catch((e) => console.error('audio action failed', t, e.message));
    }
    const remain = t0 + DURATION * 1000 - Date.now();
    if (remain > 0) await new Promise((r) => setTimeout(r, remain));
    const audioB64 = await audioPage.evaluate(async () => {
      const done = new Promise((resolve) => {
        window.__recorder.onstop = resolve;
      });
      window.__recorder.stop();
      await done;
      const blob = new Blob(window.__recChunks, { type: 'audio/webm' });
      const buf = await blob.arrayBuffer();
      let bin = '';
      const bytes = new Uint8Array(buf);
      for (let i = 0; i < bytes.length; i += 8192) {
        bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
      }
      return btoa(bin);
    });
    writeFileSync(join(tmp, 'audio.webm'), Buffer.from(audioB64, 'base64'));
    await browser.close();
    console.log('recorded app audio');

    // フレーム列 + 音声 → mp4
    await new Promise((resolve, reject) => {
      const ff = spawn('ffmpeg', [
        '-y', '-v', 'error',
        '-framerate', String(FPS), '-i', join(tmp, 'f%05d.jpg'),
        '-i', join(tmp, 'audio.webm'),
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '19',
        '-preset', 'medium', '-c:a', 'aac', '-b:a', '128k',
        '-t', String(DURATION), '-movflags', '+faststart', out,
      ], { stdio: 'inherit' });
      ff.on('close', (code) => code === 0 ? resolve() : reject(new Error('ffmpeg ' + code)));
    });
    console.log('done:', out);
  } finally {
    // 通常ビルドに戻す (フック無効)
    execFileSync('node', ['tools/build.mjs'], { cwd: root, stdio: 'inherit' });
    rmSync(tmp, { recursive: true, force: true });
  }
}

main().catch((e) => { console.error(e); process.exit(1); });

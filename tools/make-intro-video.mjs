// MIDNIGHT GLOBE 紹介動画を、本物のアプリ画面を撮影して生成する。
//
// 仕組み:
//   1. MG_RECORD=1 でビルドし、録画用フック (window.__mgRecord) を有効化
//      （通常ビルドではフックは無効で、公開版には含まれない）
//   2. ヘッドレスChromeでアプリを開き、フックで表示時刻・回転・ズーム・
//      設定を台本どおりに動かしながら CDP screencast で撮影
//   3. キャプションをオーバーレイし、合成音声と一緒に ffmpeg で mp4 化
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

// ---------- 音声合成 (環境音・ビープ・チャイム・花火) ----------
function synthAudio(path) {
  const sr = 44100, n = DURATION * sr;
  const s = new Float64Array(n);
  const tone = (start, dur, freq, vol, decay) => {
    const s0 = Math.floor(start * sr);
    for (let i = 0; i < dur * sr && s0 + i < n; i++) {
      const t = i / sr;
      s[s0 + i] += vol * Math.sin(2 * Math.PI * freq * t) * Math.exp(-decay * t);
    }
  };
  for (const freq of [110, 164.81, 196, 261.63]) {
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const env = 0.05 * (0.6 + 0.4 * Math.sin(2 * Math.PI * 0.05 * t + freq));
      s[i] += env * Math.min(1, t / 2, (DURATION - t) / 2) *
        Math.sin(2 * Math.PI * freq * t);
    }
  }
  // カウントダウン (10〜16秒: 7..1 / 20〜22秒: 3..1) と 0時チャイム
  for (let k = 0; k < 7; k++) tone(10 + k, 0.18, k >= 4 ? 880 : 587.33, 0.22, 8);
  for (let k = 0; k < 3; k++) tone(20 + k, 0.18, 880, 0.22, 8);
  for (const [f, d] of [[1318.5, 0], [1568, 0.12], [2093, 0.24]]) {
    tone(17 + d, 1.6, f, 0.2, 2.2);
    tone(23 + d, 1.8, f, 0.2, 2.0);
  }
  let seed = 3;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let b = 0; b < 9; b++) {
    const s0 = Math.floor((23.2 + b * 0.45) * sr);
    for (let i = 0; i < 0.5 * sr && s0 + i < n; i++) {
      s[s0 + i] += 0.1 * (rand() * 2 - 1) * Math.exp(-7 * (i / sr));
    }
  }
  let peak = 0;
  for (const v of s) peak = Math.max(peak, Math.abs(v));
  const scale = 0.89 / peak;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s[i] * scale)) * 32767), 44 + i * 2);
  }
  writeFileSync(path, buf);
}

// ---------- 台本 ----------
// 表示時刻はフックで固定するので、撮影日によらず同じ映像になる。
const T = {
  normal: Date.UTC(2026, 11, 14, 11, 0, 0),        // 東京 20:00
  tokyoMidnight: Date.UTC(2026, 11, 14, 14, 59, 53), // 東京 23:59:53
  newYear: Date.UTC(2026, 11, 31, 14, 59, 57),      // 東京 12/31 23:59:57
};
const CAPTIONS = [
  [0.4, 'MIDNIGHT GLOBE', '世界の0時カウントダウン'],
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
      args: ['--no-sandbox', `--window-size=${W},${H}`],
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

    await page.evaluate(() => {
      const cap = document.createElement('div');
      cap.id = 'intro-caption';
      cap.style.cssText = [
        'position:fixed', 'left:50%', 'bottom:34px', 'transform:translateX(-50%)',
        'z-index:9999', 'text-align:center', 'pointer-events:none',
        'background:rgba(2,12,26,.82)', 'border:1px solid rgba(56,189,248,.45)',
        'border-radius:14px', 'padding:14px 34px', 'opacity:0',
        'transition:opacity .5s ease', 'font-family:sans-serif',
        'box-shadow:0 0 24px rgba(34,211,238,.25)',
      ].join(';');
      cap.innerHTML = '<div id="intro-cap-main" style="color:#e2f3ff;' +
        'font-size:31px;white-space:nowrap;font-weight:700;letter-spacing:.04em"></div>' +
        '<div id="intro-cap-sub" style="color:#7d9bb5;font-size:22px;' +
        'margin-top:4px"></div>';
      document.body.appendChild(cap);
      window.__setCaption = (main, sub) => {
        document.getElementById('intro-cap-main').textContent = main;
        document.getElementById('intro-cap-sub').textContent = sub || '';
        cap.style.opacity = main ? '1' : '0';
      };
    });

    const hook = (fn, ...args) => page.evaluate(
      (f, a) => window.__mgRecord[f](...a), fn, args);

    // 初期状態: 通常時刻、ゆっくり回転
    await hook('setTime', T.normal);
    await hook('setCenter', -30, 16);
    await hook('setSettings', { rotationSpeed: 9, sound: false, effects: 'max' });

    const actions = [];
    for (const [t, main, sub] of CAPTIONS) {
      actions.push([t, () => page.evaluate(
        (m, s) => window.__setCaption(m, s), main, sub)]);
      actions.push([t + 3.6, () => page.evaluate((m) => {
        if (document.getElementById('intro-cap-main').textContent === m) {
          window.__setCaption('', '');
        }
      }, main)]);
    }
    actions.push([10.0, async () => {
      await hook('setTime', T.tokyoMidnight);
      await hook('setSettings', { rotationSpeed: 1.6 });
    }]);
    actions.push([19.6, async () => {
      await hook('clearCelebration');
      await hook('setTime', T.newYear);
    }]);
    actions.push([26.8, async () => {
      await hook('clearCelebration');
      await hook('setTime', T.normal);
      await hook('setCenter', 100, 16);
      await hook('setSettings', { rotationSpeed: 6 });
      await page.evaluate(() => {
        const b = document.getElementById('settings-button');
        if (b) b.click();
      });
    }]);
    actions.sort((a, b) => a[0] - b[0]);

    // 撮影開始
    const client = await page.createCDPSession();
    const frames = [];
    client.on('Page.screencastFrame', (ev) => {
      frames.push({ ts: ev.metadata.timestamp, data: ev.data });
      client.send('Page.screencastFrameAck', { sessionId: ev.sessionId })
        .catch(() => {});
    });
    await client.send('Page.startScreencast', {
      format: 'jpeg', quality: 90, maxWidth: W, maxHeight: H, everyNthFrame: 1,
    });
    const t0 = Date.now();
    for (const [t, fn] of actions) {
      const wait = t0 + t * 1000 - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      await fn().catch((e) => console.error('action failed', t, e.message));
    }
    const remain = t0 + DURATION * 1000 - Date.now();
    if (remain > 0) await new Promise((r) => setTimeout(r, remain));
    await client.send('Page.stopScreencast').catch(() => {});
    await browser.close();
    console.log(`captured ${frames.length} frames`);
    if (frames.length < FPS * 10) throw new Error('フレームが少なすぎます');

    // フレーム列 + 音声 → mp4
    const list = [];
    frames.forEach((f, i) => {
      const name = `f${String(i).padStart(5, '0')}.jpg`;
      writeFileSync(join(tmp, name), Buffer.from(f.data, 'base64'));
      const dur = i + 1 < frames.length
        ? Math.max(1 / FPS, frames[i + 1].ts - f.ts) : 1 / FPS;
      list.push(`file '${name}'\nduration ${dur.toFixed(4)}`);
    });
    list.push(`file 'f${String(frames.length - 1).padStart(5, '0')}.jpg'`);
    writeFileSync(join(tmp, 'frames.txt'), list.join('\n'));
    synthAudio(join(tmp, 'audio.wav'));
    await new Promise((resolve, reject) => {
      const ff = spawn('ffmpeg', [
        '-y', '-v', 'error',
        '-f', 'concat', '-safe', '0', '-i', join(tmp, 'frames.txt'),
        '-i', join(tmp, 'audio.wav'),
        '-vf', `fps=${FPS},scale=${W}:${H}`,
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

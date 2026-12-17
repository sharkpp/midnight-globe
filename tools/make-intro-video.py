#!/usr/bin/env python3
"""MIDNIGHT GLOBE 紹介動画をプログラムで生成する。

地球のドット描画はアプリ本体と同じ陸地データ (src/land-data.js) を使い、
全フレームを Pillow で描画して ffmpeg で H.264 mp4 にエンコードする。
音声（環境音パッド・カウントダウンのビープ・新年のチャイム）も合成する。

使い方:
    python3 tools/make-intro-video.py [出力パス]
    # 既定の出力: media/midnight-globe-intro.mp4

必要なもの: Python 3 + Pillow、ffmpeg、日本語フォント
(Noto Sans CJK があれば使う。なければ DejaVu にフォールバックし、
 日本語キャプションは文字化けするので注意)
"""
import base64
import math
import os
import random
import re
import struct
import subprocess
import sys
import wave

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
W, H, FPS = 1280, 720, 30
DURATION = 28.0
ACCENT = (34, 211, 238)
TEXT = (226, 243, 255)
MUTED = (125, 155, 181)
GOLD = (250, 204, 21)
BG = (2, 6, 23)

FONT_CANDIDATES = [
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
]
MONO_CANDIDATES = [
    "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
]


def font(size, mono=False):
    for path in (MONO_CANDIDATES if mono else FONT_CANDIDATES):
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


# ---------- 陸地ドット (src/land-data.js と同じデータ) ----------
def load_land():
    src = open(os.path.join(ROOT, "src/land-data.js")).read()
    rows = re.findall(r'"([A-Za-z0-9+/=]{20,})"', src)
    dots = []
    for r, row in enumerate(rows):
        bits = base64.b64decode(row)
        lat = 84 - r * 1.4
        for c in range(257):
            if bits[c // 8] >> (7 - c % 8) & 1:
                dots.append((lat, -180 + c * 1.4))
    return dots


LAND = load_land()
random.seed(42)
STARS = [(random.uniform(0, W), random.uniform(0, H), random.uniform(0.3, 1.0))
         for _ in range(220)]

# ラベル表示用の代表都市 (名前, 緯度, 経度, UTCオフセット)
CITIES = [
    ("東京", 35.7, 139.7, 9), ("北京", 39.9, 116.4, 8),
    ("バンコク", 13.8, 100.5, 7), ("デリー", 28.6, 77.2, 5.5),
    ("ドバイ", 25.2, 55.3, 4), ("モスクワ", 55.8, 37.6, 3),
    ("パリ", 48.9, 2.4, 1), ("ロンドン", 51.5, -0.1, 0),
    ("ニューヨーク", 40.7, -74.0, -5), ("ロサンゼルス", 34.1, -118.2, -8),
    ("ホノルル", 21.3, -157.8, -10), ("シドニー", -33.9, 151.2, 11),
    ("オークランド", -36.8, 174.8, 13),
]


def project(lat, lon, center_lon, tilt=0.18):
    """正射投影。戻り値 (x, y, depth)。depth>0 が手前。"""
    la, lo = math.radians(lat), math.radians(lon - center_lon)
    x = math.cos(la) * math.sin(lo)
    y = math.sin(la) * math.cos(tilt) - math.cos(la) * math.cos(lo) * math.sin(tilt)
    z = math.sin(la) * math.sin(tilt) + math.cos(la) * math.cos(lo) * math.cos(tilt)
    return x, y, z


def draw_globe(d, cx, cy, radius, center_lon, highlight_lon=None):
    # 大気グローと円盤
    for i in range(5, 0, -1):
        r = radius + i * 7
        d.ellipse([cx - r, cy - r, cx + r, cy + r],
                  outline=(14, 60 + i * 8, 90 + i * 10))
    d.ellipse([cx - radius, cy - radius, cx + radius, cy + radius],
              fill=(4, 18, 38), outline=(56, 189, 248), width=2)
    # 緯線
    for lat in range(-60, 61, 30):
        pts = []
        for lon in range(-180, 181, 4):
            x, y, z = project(lat, lon + center_lon, center_lon)
            if z > 0.02:
                pts.append((cx + x * radius, cy - y * radius))
        if len(pts) > 1:
            d.line(pts, fill=(20, 70, 100))
    # 陸地ドット
    dot = max(2, int(radius / 110))
    for lat, lon in LAND:
        x, y, z = project(lat, lon, center_lon)
        if z <= 0.03:
            continue
        px, py = cx + x * radius, cy - y * radius
        near = highlight_lon is not None and abs((lon - highlight_lon + 540) % 360 - 180) < 7.5
        col = GOLD if near else (int(40 + 60 * z), int(150 + 80 * z), int(190 + 60 * z))
        d.ellipse([px - dot, py - dot, px + dot, py + dot], fill=col)


def draw_labels(d, cx, cy, radius, center_lon, utc_seconds):
    placed = []
    for name, lat, lon, off in CITIES:
        x, y, z = project(lat, lon, center_lon)
        if z < 0.25:
            continue
        px, py = cx + x * radius, cy - y * radius
        side = 1 if x >= 0 else -1
        lx = px + side * (radius * 0.28 + 30)
        ly = py
        if any(abs(ly - p) < 46 and (lx - q) * side > -170 for q, p in placed):
            continue
        placed.append((lx, ly))
        local = (utc_seconds + off * 3600) % 86400
        hh, mm, ss = int(local // 3600), int(local % 3600 // 60), int(local % 60)
        label = f"UTC{off:+g}  {hh:02d}:{mm:02d}:{ss:02d}"
        d.line([px, py, lx, ly], fill=(56, 140, 170))
        d.ellipse([px - 3, py - 3, px + 3, py + 3], fill=ACCENT)
        tw = 190
        bx = lx if side > 0 else lx - tw
        bx = max(8, min(W - tw - 8, bx))
        d.rounded_rectangle([bx, ly - 24, bx + tw, ly + 24], 8,
                            fill=(3, 20, 36), outline=(30, 90, 120))
        d.text((bx + 10, ly - 20), label, font=font(17, mono=True), fill=ACCENT)
        d.text((bx + 10, ly + 3), name, font=font(15), fill=TEXT)


def caption(d, main, sub=None, alpha=1.0):
    if alpha <= 0:
        return
    f = font(40)
    tw = d.textlength(main, font=f)
    x, y = (W - tw) / 2, H - 118
    d.rounded_rectangle([x - 26, y - 14, x + tw + 26, y + (92 if sub else 58)],
                        14, fill=(2, 12, 26))
    d.text((x, y), main, font=f, fill=tuple(int(c * alpha) for c in TEXT))
    if sub:
        f2 = font(24)
        tw2 = d.textlength(sub, font=f2)
        d.text(((W - tw2) / 2, y + 52), sub, font=f2,
               fill=tuple(int(c * alpha) for c in MUTED))


def fade(t, start, end, edge=0.5):
    if t < start or t > end:
        return 0.0
    return min(1.0, (t - start) / edge, (end - t) / edge)


def ease(x):
    return x * x * (3 - 2 * x)


# 花火パーティクル (決定的に生成)
FW = []
random.seed(7)
for burst in range(9):
    bx, by = random.uniform(180, W - 180), random.uniform(110, 330)
    hue = random.choice([GOLD, ACCENT, (244, 114, 182), (167, 243, 208)])
    parts = []
    for _ in range(46):
        ang, spd = random.uniform(0, 2 * math.pi), random.uniform(60, 230)
        parts.append((math.cos(ang) * spd, math.sin(ang) * spd))
    FW.append((17.6 + burst * 0.55, bx, by, hue, parts))


def draw_fireworks(d, t):
    for start, bx, by, hue, parts in FW:
        age = t - start
        if age < 0 or age > 1.7:
            continue
        a = max(0.0, 1 - age / 1.7)
        for vx, vy in parts:
            px = bx + vx * age
            py = by + vy * age + 130 * age * age
            r = 3 if age < 0.4 else 2
            d.ellipse([px - r, py - r, px + r, py + r],
                      fill=tuple(int(c * a) for c in hue))


def render_frame(t):
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    for sx, sy, sb in STARS:
        c = int(90 * sb * (0.7 + 0.3 * math.sin(t * 2 + sx)))
        d.point((sx, sy), fill=(c, c + 20, c + 40))

    # シーン構成: タイトル(0-4) ラベル(4-10) フォーカス+カウントダウン(10-17)
    #             0時+新年花火(17-23) 機能+URL(23-28)
    if t < 10:
        center = 60 + t * 14
        radius = 235 + 45 * ease(min(1, t / 4)) if t < 4.2 else 280
        cx, cy = W / 2, 400 if t < 4.2 else 330
        draw_globe(d, cx, cy, radius, center)
        if t >= 3.6:
            draw_labels(d, cx, cy, radius, center, 11 * 3600 + t)
    elif t < 23:
        # 東京 (139.7) へ寄せて拡大
        k = ease(min(1, (t - 10) / 3))
        center = 60 + 10 * 14 + (139.7 - 200) * k + max(0, t - 13) * 1.2
        radius = 280 + 130 * k
        cx, cy = W / 2 - 190 * k, 330
        hl = 139.7 if t >= 12 else None
        draw_globe(d, cx, cy, radius, center, highlight_lon=hl)
        if t < 17:
            # NEXT MIDNIGHT パネル風
            px, py = 880, 210
            d.rounded_rectangle([px, py, px + 330, py + 240], 16,
                                fill=(3, 20, 36), outline=(30, 90, 120), width=2)
            d.text((px + 24, py + 18), "NEXT MIDNIGHT", font=font(20, mono=True),
                   fill=MUTED)
            remain = max(0.0, 17 - t)
            d.text((px + 24, py + 52), "UTC+9 の0時まで", font=font(24), fill=TEXT)
            d.text((px + 24, py + 92),
                   f"00:00:{int(remain):02d}", font=font(58, mono=True), fill=TEXT)
            d.text((px + 24, py + 168), "東京 23:59:5%d" % (10 - int(remain) % 10),
                   font=font(22), fill=ACCENT)
            if remain <= 5.05:
                n = int(math.ceil(remain))
                f = font(190, mono=True)
                s = str(n)
                tw = d.textlength(s, font=f)
                d.text(((W - tw) / 2, 120), s, font=f, fill=(255, 255, 255))
        else:
            draw_fireworks(d, t)
            if t < 18.2:
                f = font(120, mono=True)
                s = "00:00"
                tw = d.textlength(s, font=f)
                d.text(((W - tw) / 2, 90), s, font=f, fill=(255, 255, 255))
            a = fade(t, 18.0, 23.2, 0.8)
            if a > 0:
                f = font(64, mono=True)
                s = "HAPPY NEW YEAR"
                tw = d.textlength(s, font=f)
                d.text(((W - tw) / 2, 96), s, font=f,
                       fill=tuple(int(c * a) for c in GOLD))
    else:
        center = 139.7 + (t - 23) * 10
        draw_globe(d, 330, 360, 240, center)
        a = fade(t, 23.2, 28.0, 0.6)
        lines = [
            ("外部時刻APIで補正", "PCの時計に頼らない正確な0時"),
            ("スマホ・PC・全画面対応", "縦横レイアウト自動切替"),
            ("設定は保存・UIは隠せる", "サイネージ表示にも"),
        ]
        for i, (main, sub) in enumerate(lines):
            la = fade(t, 23.4 + i * 0.5, 28.0, 0.5)
            if la <= 0:
                continue
            y = 170 + i * 105
            tri = tuple(int(c * la) for c in ACCENT)
            d.polygon([(640, y + 8), (640, y + 34), (662, y + 21)], fill=tri)
            d.text((676, y), main, font=font(36),
                   fill=tuple(int(c * la) for c in TEXT))
            d.text((676, y + 48), sub, font=font(23),
                   fill=tuple(int(c * la) for c in MUTED))
        if a > 0:
            f = font(30, mono=True)
            s = "sharkpp.github.io/midnight-globe"
            tw = d.textlength(s, font=f)
            d.text(((W - tw) / 2, H - 74), s, font=f,
                   fill=tuple(int(c * a) for c in ACCENT))

    # タイトルとキャプション
    a = fade(t, 0.3, 4.2, 0.8)
    if a > 0:
        f = font(76, mono=True)
        s = "MIDNIGHT GLOBE"
        tw = d.textlength(s, font=f)
        d.rounded_rectangle([(W - tw) / 2 - 30, 38, (W + tw) / 2 + 30, 196],
                            16, fill=(2, 10, 22))
        d.text(((W - tw) / 2, 52), s, font=f,
               fill=tuple(int(c * a) for c in TEXT))
        f2 = font(34)
        s2 = "世界の0時カウントダウン"
        tw2 = d.textlength(s2, font=f2)
        d.text(((W - tw2) / 2, 148), s2, font=f2,
               fill=tuple(int(c * a) for c in ACCENT))
    caption(d, "タイムゾーンごとの時刻を引出線で表示",
            "回転する地球と、約100都市・36の時間帯", fade(t, 4.4, 9.8))
    caption(d, "0時が近づくと、その地域へフォーカス",
            "10秒前から大きなカウントダウン", fade(t, 10.4, 16.6))
    caption(d, "新年の0時は花火でお祝い",
            "普段の0時は静かに 00:00", fade(t, 18.4, 22.8))
    return img


# ---------- 音声合成 ----------
def synth_audio(path):
    sr = 44100
    n = int(DURATION * sr)
    samples = [0.0] * n

    def add_tone(start, dur, freq, vol, decay=3.0):
        s0 = int(start * sr)
        for i in range(int(dur * sr)):
            if s0 + i >= n:
                break
            tt = i / sr
            samples[s0 + i] += vol * math.sin(2 * math.pi * freq * tt) * math.exp(-decay * tt)

    # 環境パッド (Am7 風の和音をゆっくり)
    for freq in (110.0, 164.81, 196.0, 261.63):
        for i in range(n):
            tt = i / sr
            env = 0.05 * (0.6 + 0.4 * math.sin(2 * math.pi * 0.05 * tt + freq))
            fade_in = min(1.0, tt / 2)
            fade_out = min(1.0, (DURATION - tt) / 2)
            samples[i] += env * fade_in * fade_out * math.sin(2 * math.pi * freq * tt)
    # カウントダウンビープ (12〜16秒 = 5..1) と 0時チャイム
    for k in range(5):
        add_tone(12.0 + k, 0.18, 880, 0.22, decay=8)
    for freq, delay in ((1318.5, 0), (1568.0, 0.12), (2093.0, 0.24)):
        add_tone(17.0 + delay, 1.6, freq, 0.20, decay=2.2)
    # 花火の破裂音っぽいノイズ
    random.seed(3)
    for start, *_ in FW:
        s0 = int(start * sr)
        for i in range(int(0.5 * sr)):
            if s0 + i >= n:
                break
            tt = i / sr
            samples[s0 + i] += 0.10 * (random.random() * 2 - 1) * math.exp(-7 * tt)

    peak = max(1e-6, max(abs(s) for s in samples))
    scale = 0.89 / peak
    with wave.open(path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(b"".join(
            struct.pack("<h", int(max(-1, min(1, s * scale)) * 32767))
            for s in samples))


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        ROOT, "media", "midnight-globe-intro.mp4")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    audio = out + ".wav"
    synth_audio(audio)

    cmd = [
        "ffmpeg", "-y", "-v", "error",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
        "-r", str(FPS), "-i", "-",
        "-i", audio,
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "19",
        "-preset", "medium", "-c:a", "aac", "-b:a", "128k",
        "-shortest", "-movflags", "+faststart", out,
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    total = int(DURATION * FPS)
    for i in range(total):
        proc.stdin.write(render_frame(i / FPS).tobytes())
        if i % (FPS * 4) == 0:
            print(f"\rframe {i}/{total}", end="", flush=True)
    proc.stdin.close()
    proc.wait()
    os.remove(audio)
    print(f"\ndone: {out} ({os.path.getsize(out) / 1e6:.1f} MB)")
    if proc.returncode != 0:
        sys.exit(proc.returncode)


if __name__ == "__main__":
    main()

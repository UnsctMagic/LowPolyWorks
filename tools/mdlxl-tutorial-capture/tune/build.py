# Cuts the owner's own screen recording of XFER > Tune into the guide's six clips.
# Only the parts where a control is used well are kept; the rest is left out (see README.md).
# Each clip: the kept pieces of the recording, the From/Animations list cropped off, scaled to 1600x934, 25 fps, the standard green ring +
# crosshair drawn on each control when it is introduced, muted H.264. Writes the MP4s and the card into
# the site's tutorials folder and the clip timings into <work>/manifest.json for encode.mjs-style indexing.
# Usage: python -I build.py [clip ...]
import json, math, os, shutil, subprocess, sys, hashlib
from PIL import Image, ImageDraw

SRC = os.environ.get('LPW_SOURCE', r'D:/Codex/sharex-recording-mod-20261111/ShareX 21 Recording Mod/ShareX/Screenshots/2026-12/MDLxL_ziQPjpzIJC.mp4')
WORK = os.environ.get('LPW_WORK', 'D:/Claude/tmp/tune-tut/work')
SITE = os.environ.get('LPW_SITE', 'D:/Claude/LowPolyWorks-tune-tutorial/dist/mdlxl/tutorials')
FFMPEG = 'D:/Claude/MDLxL/electron/ffmpeg/ffmpeg.exe'
FPS, W, H = 25, 1600, 934
# The From / Animations list on the left (x < 226) and the file tabs at the bottom (y > 988) are cropped off so the
# controls show bigger; Tune does not use that list (it only feeds Take from).
CX, CW, CH = 226, 1694, 988
K = W / CW  # recording pixels -> clip pixels

# Control centres in the recording (1920x1008).
# List rows are wide; their ring sits on the row's name.
TUNE, RESULT_ANIM = (398, 146), (1100, 870)
PART = {'Head': (1664, 217), 'Chest': (1665, 241), 'Left arm': (1672, 289), 'Right arm': (1676, 313)}
SLIDER_X = 1782
ARM = {'Motion': 468, 'Raise': 537, 'Turn': 561, 'Roll': 585, 'Elbow': 609}
BODY = {'Motion': 442, 'Lean': 510, 'Tilt': 534, 'Turn': 558}
LEFT_VIEW, RIGHT_VIEW, SAVE = (260, 190), (960, 190), (1872, 958)
arm = lambda n: (SLIDER_X, ARM[n])
body = lambda n: (SLIDER_X, BODY[n])

# name: kept pieces of the recording (seconds) and pings (start, end, centre, label), in recording time.
CLIPS = {
  # In Tune the result view's dropdown picks the animation to edit (From / Animations only feed Take from).
  'tune-open': {'keep': [(0.0, 4.5)], 'pings': [(0.0, 2.0, TUNE, 'Tune'), (2.2, 4.4, RESULT_ANIM, 'result animation')]},
  'tune-limb': {'keep': [(3.0, 14.8)], 'pings': [
    (3.0, 4.4, PART['Right arm'], 'Right arm'), (4.4, 5.9, arm('Elbow'), 'Elbow'), (7.0, 8.5, arm('Turn'), 'Turn'),
    (10.0, 11.5, arm('Roll'), 'Roll'), (12.4, 13.9, arm('Raise'), 'Raise')]},
  'tune-body': {'keep': [(35.6, 37.0), (40.8, 44.6), (51.2, 56.7)], 'pings': [
    (35.6, 37.0, PART['Chest'], 'Chest'), (40.8, 42.3, body('Tilt'), 'Tilt'), (51.2, 52.5, PART['Head'], 'Head'),
    (52.5, 54.0, body('Lean'), 'Lean'), (54.6, 56.1, body('Tilt'), 'Tilt')]},
  'tune-other-arm': {'keep': [(59.8, 66.2), (68.3, 70.8)], 'pings': [
    (59.8, 61.0, PART['Left arm'], 'Left arm'), (61.0, 62.5, arm('Roll'), 'Roll'), (63.9, 65.4, arm('Elbow'), 'Elbow'),
    (68.3, 69.8, arm('Turn'), 'Turn')]},
  'tune-motion': {'keep': [(70.8, 77.4)], 'pings': [
    (70.9, 72.4, arm('Motion'), 'Motion'), (73.8, 75.2, PART['Right arm'], 'Right arm'), (75.3, 76.8, arm('Motion'), 'Motion')]},
  'tune-save': {'keep': [(77.4, 81.4), (86.0, 88.6)], 'pings': [
    (77.4, 78.9, LEFT_VIEW, 'This model'), (78.9, 80.4, RIGHT_VIEW, 'result view'), (86.0, 87.3, SAVE, 'Save')]},
}
CARD = ('tune-save', 3.4)  # clip and second of the card picture (960x504), after the last view ring


def ping_layer(cx, cy, age_ms):
  """The standard ring + crosshair (recorder.cjs s.ping): 80 px box for a 96 unit viewBox, dark 6 / green 3 strokes."""
  u = 80 / 96  # same pixel size as the recorded guides, which are also 1600 wide
  r = 27 + 5 * math.sin((age_ms % 1600) / 75)
  S = 4; size = 120; img = Image.new('RGBA', (size * S, size * S), (0, 0, 0, 0)); d = ImageDraw.Draw(img)
  c = size * S / 2
  def stroke(width, color):
    w = max(1, round(width * u * S)); rr = r * u * S
    d.ellipse((c - rr, c - rr, c + rr, c + rr), outline=color, width=w)
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
      a, b = (r - 7) * u * S, (r + 11) * u * S
      d.line((c + dx * a, c + dy * a, c + dx * b, c + dy * b), fill=color, width=w)
  stroke(6, (0, 0x18, 0x07, 255)); stroke(3, (0x30, 0xff, 0x70, 255))
  return img.resize((size, size), Image.LANCZOS), (round(cx - size / 2), round(cy - size / 2))


def build(name, spec):
  work = os.path.join(WORK, name); shutil.rmtree(work, ignore_errors=True); os.makedirs(work)
  out_frames, pings_out = [], []
  for i, (a, b) in enumerate(spec['keep']):
    raw = os.path.join(work, f'raw{i}'); os.makedirs(raw)
    subprocess.run([FFMPEG, '-hide_banner', '-loglevel', 'error', '-ss', f'{a:.3f}', '-i', SRC, '-t', f'{b - a:.3f}', '-an',
                    '-vf', f'fps={FPS},crop={CW}:{CH}:{CX}:0,scale={W}:{H}:flags=lanczos', '-q:v', '1', raw + '/%05d.jpg'], check=True)
    files = sorted(os.listdir(raw))
    for n, f in enumerate(files):
      out_frames.append((os.path.join(raw, f), a + n / FPS))
  enc = os.path.join(work, 'enc'); os.makedirs(enc)
  for n, (f, t) in enumerate(out_frames):
    im = Image.open(f).convert('RGBA')
    for (p0, p1, (x, y), label) in spec['pings']:
      if p0 <= t < p1:
        layer, (px, py) = ping_layer((x - CX) * K, y * K, (t - p0) * 1000)
        # A ring near the frame edge is clipped there.
        layer = layer.crop((max(0, -px), max(0, -py), layer.width, layer.height))
        im.alpha_composite(layer, (max(0, px), max(0, py)))
    im.convert('RGB').save(os.path.join(enc, f'{n:05d}.jpg'), quality=97)
  # Ping frames in clip time (for the record and the playback review).
  for (p0, p1, (x, y), label) in spec['pings']:
    fr = [n for n, (_, t) in enumerate(out_frames) if p0 <= t < p1]
    pings_out.append({'label': label, 'startFrame': fr[0], 'endFrame': fr[-1] + 1, 'x': round((x - CX) * K, 1), 'y': round(y * K, 1)})
  mp4 = os.path.join(SITE, name + '.mp4')
  subprocess.run([FFMPEG, '-hide_banner', '-loglevel', 'error', '-y', '-framerate', str(FPS), '-i', enc + '/%05d.jpg',
                  '-vf', 'format=yuv420p', '-c:v', 'libopenh264', '-b:v', '2500k', '-g', '50', '-movflags', '+faststart', '-an', mp4], check=True)
  card = None
  if CARD[0] == name:
    n = round(CARD[1] * FPS); card = os.path.join(SITE, 'tune-card.png')
    Image.open(os.path.join(enc, f'{n:05d}.jpg')).crop((3, 165, 1326, 859)).resize((960, 504), Image.LANCZOS).convert('RGB') \
      .quantize(256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG).save(card, optimize=True)
  shutil.rmtree(work)
  return {'frames': len(out_frames), 'keep': spec['keep'], 'pings': pings_out, 'bytes': os.path.getsize(mp4),
          'sha16': hashlib.sha256(open(mp4, 'rb').read()).hexdigest()[:16], 'card': bool(card)}


if __name__ == '__main__':
  only = sys.argv[1:] or list(CLIPS)
  os.makedirs(WORK, exist_ok=True)
  mf = os.path.join(WORK, 'manifest.json')
  manifest = json.load(open(mf)) if os.path.exists(mf) else {}
  for name in only:
    manifest[name] = build(name, CLIPS[name])
    print(f"{name}: {manifest[name]['frames']} frames, {manifest[name]['bytes'] // 1024} KB")
  json.dump(manifest, open(mf, 'w'), indent=1)

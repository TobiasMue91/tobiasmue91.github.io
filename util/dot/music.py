"""Step 2: the soundtrack, synthesised. 120 beats a minute, so a second is two beats and a bar two seconds.

The dot plays the tune: every time it is hit (each cut of plan.json) it sounds the next note of one melody, over a
band that joins in piece by piece. Needs numpy and scipy.  python util/dot/music.py -> build/soundtrack.wav
"""
import json
from pathlib import Path
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, fftconvolve, sosfilt

HERE = Path(__file__).parent
PLAN = json.loads((HERE / 'plan.json').read_text())
SR, DUR = 48000, PLAN['length']
N = int(SR * DUR)
rng = np.random.default_rng(7)
bus = {k: np.zeros((2, N)) for k in ('drums', 'music', 'ball', 'fx')}

secs = lambda s: int(s * SR)
time = lambda s: np.arange(secs(s)) / SR
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
filt = lambda x, f, kind, o=2: sosfilt(butter(o, f, kind, fs=SR, output='sos'), x)
noise = lambda n: rng.uniform(-1, 1, n)


def put(where, t, x, gain=1.0, pan=0.0):
    i = secs(t)
    if i >= N or i < 0:
        return
    x = x[:N - i] * gain
    bus[where][0, i:i + len(x)] += x * np.cos((pan + 1) * np.pi / 4)
    bus[where][1, i:i + len(x)] += x * np.sin((pan + 1) * np.pi / 4)


def kick():
    t = time(.4)
    return np.sin(2 * np.pi * (48 * t + 150 / 32 * (1 - np.exp(-32 * t)))) * np.exp(-t * 8.5) + filt(noise(len(t)), 3000, 'high') * np.exp(-t * 260) * .25


def clap():
    t = time(.25)
    e = sum(np.exp(-np.maximum(t - d, 0) * 90) * (t >= d) for d in (0, .011, .022)) * .4 + np.exp(-t * 22) * .5
    return filt(noise(len(t)), [900, 5200], 'band') * e


def hat(d=.05):
    t = time(d * 4)
    return filt(noise(len(t)), 7500, 'high') * np.exp(-t / d)


def tok(m, strong=1.0):
    """The dot is hit: a struck wooden bar with a rubbery thump under it."""
    t = time(1.1)
    f = hz(m)
    bar = np.sin(2 * np.pi * f * t) * np.exp(-t * 5) + .4 * np.sin(2 * np.pi * 3.93 * f * t) * np.exp(-t * 18) + .15 * np.sin(2 * np.pi * 9.2 * f * t) * np.exp(-t * 45)
    return bar * .8 + strong * .7 * np.sin(2 * np.pi * (90 * t + 3 * (1 - np.exp(-40 * t)))) * np.exp(-t * 16)


def saw(f, t):
    return sum(np.sin(2 * np.pi * f * k * t + k) / k for k in range(1, max(2, int(9000 / f)))) * .6


def bass(m, d):
    t = time(d)
    return np.tanh(1.6 * filt(saw(hz(m), t), 420, 'low') + .8 * np.sin(2 * np.pi * hz(m) * t)) * np.minimum(1, t * 200) * np.minimum(1, (d - t) * 60)


def stab(ms, d=.22, bright=2600):
    t = time(d + .25)
    x = sum(saw(hz(m) * (1 + c), t) for m in ms for c in (-.003, .003))
    return filt(x, bright, 'low') * np.minimum(1, t * 300) * np.exp(-t / d * 1.6) / len(ms)


def pad(ms, d):
    t = time(d)
    x = sum(saw(hz(m) * (1 + c), t) for m in ms for c in (-.004, .001, .005))
    return filt(x, 1100, 'low') * np.minimum(1, t * 2.5) * np.minimum(1, (d - t) * 3) / len(ms)


def riser(d):
    t = time(d)
    x = noise(len(t)) * (t / d) ** 2.5
    return filt(x, 1200, 'high') * .6 + np.sin(2 * np.pi * np.cumsum(200 + 1000 * (t / d) ** 2) / SR) * (t / d) ** 3 * .3


def boom():
    t = time(2.2)
    return np.sin(2 * np.pi * (38 * t + 60 / 9 * (1 - np.exp(-9 * t)))) * np.exp(-t * 2.2) + filt(noise(len(t)), 700, 'low') * np.exp(-t * 5) * .5


def swish(d, up=True):
    t = time(d)
    e = np.sin(np.pi * t / d) ** 2
    return filt(noise(len(t)), [500, 4500], 'band') * e * (t / d if up else 1)


# F  G  Am  C : one bar each
CHORDS = [(41, [65, 69, 72, 76]), (43, [67, 71, 74, 79]), (45, [64, 69, 72, 76]), (48, [64, 67, 72, 79])]
chord = lambda t: CHORDS[int((t - PLAN['games']) // 2) % 4]
G, BURST, WALL, FALL, LAND = (PLAN[k] for k in ('games', 'burst', 'wall', 'collapse', 'land'))

# ---- before the first cut: the dot alone
put('ball', .2, tok(76, .3), .5)
for i in range(13):
    put('fx', .75 + i * .045, hat(.008), .22, rng.uniform(-.3, .3))
for i in range(23):
    put('fx', 2.06 + i * .022, hat(.006), .18, rng.uniform(-.3, .3))
put('ball', 1.35, tok(72, .3), .4)
put('fx', 1.98, swish(.4), .25)
for t, m, v in ((2.5, 72, .75), (2.875, 74, .5), (3.125, 76, .35)):
    put('ball', t, tok(m), v)
put('fx', 3.0, riser(1.0), .3)
put('music', 0, pad([53, 60, 65], 4.0), .10)

# ---- the tune: one note a cut
TUNE = [84, 79, 81, 76, 79, 83, 86, 84, 81, 79, 76, 79, 84]
t = G
for s, m in zip(PLAN['shots'], TUNE):
    root, notes = chord(t)
    m = min((n + 12 * o for n in notes for o in (0, 1, 2)), key=lambda n: (abs(n - m), n))  # the nearest note of the chord
    put('ball', t, tok(m), .95)
    put('ball', t, tok(m + 12, 0), .3)
    put('fx', t + s['len'] - .28, swish(.28), .30)
    t += s['len']
step = (WALL - BURST) / len(PLAN['stills'])
for i, m in enumerate([72, 74, 76, 79, 81, 84, 86, 88]):
    put('ball', BURST + i * step, tok(m), .9)
    put('drums', BURST + i * step, clap(), .25 + .05 * i)
put('fx', BURST, riser(WALL - BURST), .38)

# ---- the band
for beat in range(int((BURST - G) * 2)):
    t = G + beat / 2
    root, notes = chord(t)
    put('drums', t, kick(), .95)
    if beat % 2:
        put('drums', t, clap(), .5)
    if beat >= 4:
        put('drums', t + .25, hat(.05), .28, .25)
    if beat >= 12:
        for q in (0, .125, .375):
            put('drums', t + q, hat(.02), .14, -.25)
    for q, o in ((0, 0), (.25, 12)) if beat % 4 != 3 else ((0, 0), (.125, 0), (.25, 12), (.375, 7)):
        put('music', t + q, bass(root - 0 + (o if o != 12 else 0), .2 if q else .22), .34)
    if beat >= 3:
        put('music', t + .25, stab(notes), .30, .3 if beat % 2 else -.3)
for bar in range(int((BURST - G) // 2) + 1):
    root, notes = chord(G + bar * 2)
    put('music', G + bar * 2, pad(notes, min(2.05, BURST - G - bar * 2 + .05)), .13)
for i in range(16):
    put('drums', BURST + i / 8, kick(), .3 + .03 * i)

# ---- the wall opens, and everything falls back into one dot
put('fx', WALL, boom(), .9)
put('drums', WALL, clap(), .7)
put('music', WALL, pad([41, 53, 60, 65, 69, 72, 76], FALL - WALL), .42)
for beat in range(4):
    put('drums', WALL + beat / 2, kick(), .8)
    put('drums', WALL + beat / 2 + .25, hat(.05), .25, .2)
for i, m in enumerate([77, 81, 84, 88, 89, 93, 96, 100] * 2):
    put('ball', WALL + i / 8, tok(m, 0), .28 * (1 - i / 22), np.sin(i) * .7)
put('ball', WALL + .75, tok(77), .6)
put('ball', WALL + 1, tok(81), .6)
rev = (riser(.95) + swish(.95) * .8)
put('fx', FALL - .95, rev, .55)

# ---- the end card
put('fx', FALL, boom(), .8)
put('ball', FALL, tok(60), .9)
for i in range(11):
    put('fx', FALL + .5 + i * .045, tok(72 + [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24][i], 0), .16, -.5 + i / 11)
put('fx', FALL + .5, swish(.9), .22)
put('ball', LAND, tok(84), 1.0)
put('ball', LAND + .375, tok(79), .6)
put('ball', LAND + .625, tok(76), .4)
put('fx', LAND, boom(), .4)
put('drums', LAND, clap(), .35)
put('music', LAND, pad([48, 55, 60, 64, 67, 72], DUR - LAND), .42)
put('ball', LAND + 1.0, tok(72), .35)

# ---- mix
n = secs(1.8)
ir = np.stack([filt(noise(n), 6000, 'low') * np.exp(-np.arange(n) / SR * 3.6) for _ in range(2)])
ir /= np.sqrt((ir ** 2).sum(axis=1, keepdims=True))
send = bus['ball'] * .5 + bus['fx'] * .4 + bus['music'] * .25 + bus['drums'] * .05
wet = np.stack([fftconvolve(send[c], ir[c])[:N] for c in range(2)])
env = filt(np.abs(bus['drums'][0]), 18, 'low', 1)
duck = 1 - .45 * np.clip(env / env.max() * 2.2, 0, 1)
mix = bus['drums'] * .85 + bus['music'] * duck * 1.5 + bus['ball'] * .9 + bus['fx'] * .7 + wet * .45
mix = filt(mix, 32, 'high')
mix = np.tanh(mix * .95)
mix[:, -secs(.9):] *= np.linspace(1, 0, secs(.9)) ** 1.5
mix *= .74 / np.abs(mix).max()
(HERE / 'build').mkdir(exist_ok=True)
wavfile.write(HERE / 'build' / 'soundtrack.wav', SR, (mix.T * 32767).astype(np.int16))
print(f'soundtrack: {DUR} s, rms {20 * np.log10(np.sqrt((mix ** 2).mean())):.1f} dBFS')
for a in range(0, int(DUR), 4):
    print(f'  {a:2d}-{a + 4} s', *(f'{k} {20 * np.log10(1e-5 + np.sqrt((v[:, a * SR:(a + 4) * SR] ** 2).mean())):.0f}' for k, v in bus.items()))

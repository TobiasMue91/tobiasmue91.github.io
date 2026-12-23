"""Step 2: the soundtrack, made from nothing -> build/soundtrack.wav

    python util/reddit/music.py

150 BPM, F minor: a beat is 24 frames of the film. plan.json names the parts by beat (`music`), says where the cuts are and
which of them hit; every hit is heard. The pops of the planet are the page's own (util/quick/film.mjs planet)."""
import json
from pathlib import Path
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

HERE = Path(__file__).parent
plan = json.loads((HERE / 'plan.json').read_text())
R, B = 48000, 60 / plan['bpm']
M = plan['music']
N = int((plan['beats'] * B + .05) * R)
rng = np.random.default_rng(2023)
drums, tonal, fx = (np.zeros((N, 2)) for _ in range(3))
duck = np.ones(N)


def t(s): return np.arange(int(s * R)) / R
def hz(n): return 440 * 2 ** ((n - 69) / 12)
def filt(x, f, kind='low', o=2): return sosfilt(butter(o, f, kind, fs=R, output='sos'), x)
def saw(f, s, ph=0): return 2 * ((f * t(s) + ph) % 1) - 1


def put(bus, x, beat, g=1.0, pan=0.0):
    a = int(round(beat * B * R))
    n = min(len(x), N - a)
    if n > 0:
        bus[a:a + n, 0] += x[:n] * g * min(1, 1 - pan)
        bus[a:a + n, 1] += x[:n] * g * min(1, 1 + pan)


T = t(.42)
KICK = np.sin(2 * np.pi * (47 * T + 190 / 38 * (1 - np.exp(-38 * T)))) * np.exp(-6.5 * T) + .35 * rng.normal(size=len(T)) * np.exp(-420 * T)
KICK = np.tanh(KICK * 2.2)
T = t(.3)
SNARE = np.tanh(1.8 * (filt(rng.normal(size=len(T)), [900, 9000], 'band') * np.exp(-15 * T) + .8 * np.sin(2 * np.pi * (185 * T + 60 / 40 * (1 - np.exp(-40 * T)))) * np.exp(-20 * T)))
HAT = filt(rng.normal(size=int(.06 * R)), 8000, 'high') * np.exp(-75 * t(.06))
OPEN = filt(rng.normal(size=int(.22 * R)), 7000, 'high') * np.exp(-15 * t(.22))
T = t(1.7)
BOOM = np.tanh(1.7 * np.sin(2 * np.pi * (34 * T + 85 / 9 * (1 - np.exp(-9 * T)))) * np.exp(-2.4 * T)) + .3 * filt(rng.normal(size=len(T)), 3500) * np.exp(-7 * T)
CRASH = filt(rng.normal(size=int(1.8 * R)), 4500, 'high') * np.exp(-3 * t(1.8))


def kick(beat, g=1.0):
    put(drums, KICK, beat, .95 * g)
    a = int(beat * B * R)
    n = min(int(.24 * R), N - a)
    if n > 0:
        duck[a:a + n] = np.minimum(duck[a:a + n], 1 - .8 * g * (1 - np.linspace(0, 1, n) ** .7))


def stab(beat, notes, s=.3, g=.2, cut=3800):
    x = sum(saw(hz(n) * d, s, i * .37) for i, n in enumerate(notes) for d in (.994, 1, 1.007)) / len(notes)
    env = np.minimum(1, t(s) * 300) * np.exp(-t(s) * 7)
    y = filt(x, cut) * env
    put(tonal, y, beat, g, -.25)
    put(tonal, np.roll(y, 380), beat, g, .25)


def bass(beat, note, s, g=.42, wob=0):
    x = saw(hz(note), s) + .7 * saw(hz(note) * 1.006, s, .3) + .9 * np.sign(np.sin(2 * np.pi * hz(note) * t(s)))
    lo, hi = filt(x, 260), filt(x, 1900)
    k = .5 + .5 * np.cos(2 * np.pi * t(s) / (B / wob)) if wob else np.exp(-t(s) * 9)
    y = np.tanh(1.5 * (lo + (hi - lo) * k)) * np.minimum(1, np.minimum(t(s) * 400, (s - t(s)) * 120))
    put(tonal, y, beat, g)


def riser(a, b, g=.4):
    s = (b - a) * B
    k = t(s) / s
    x = rng.normal(size=len(k))
    x = filt(x, 1200, 'high') * k ** 2.2 + .5 * np.sin(2 * np.pi * np.cumsum(180 * 2 ** (k * 3.2)) / R) * k ** 1.6
    put(fx, x * np.minimum(1, (s - t(s)) * 60), a, g)


def roll(a, b):
    x = a
    while x < b - .01:
        k = (x - a) / (b - a)
        put(drums, SNARE, x, .18 + .4 * k)
        x += .5 if k < .5 else .25 if k < .8 else .125


ROOTS = [29, 29, 32, 27]                                    # F F Ab Eb, a bar each
CHORD = {29: (53, 56, 60, 65), 32: (56, 60, 63, 68), 27: (51, 55, 58, 63), 25: (53, 56, 61, 65)}
RIFF = [0, .75, 1.5, 2, 2.75, 3.5]
LEAD = [77, 80, 84, 80, 77, 75, 72, 75, 77, 80, 84, 87, 84, 80, 77, 75]


def groove(a, b, full=True):
    for q in np.arange(a, b, .25):
        r, bar = (q - a) % 4, int((q - a) // 4)
        root = ROOTS[bar % 4]
        if q % 1 == 0:
            kick(q)
            if (q - a) % 2 == 1:
                put(drums, SNARE, q, .75)
        put(drums, OPEN if q % 1 == .5 else HAT, q, .34 if q % 1 == .5 else .16 + .08 * rng.random(), .3 * (-1) ** int(q * 4))
        if r in RIFF:
            stab(q, CHORD[root], .28, .27 if full else .18)
        if full and q % 1 != 0:
            bass(q, root + (12 if q % 1 == .75 else 0), B * .25, .4)
        if full and (bar // 2) % 2 == 1:
            n = LEAD[int((q - a) * 4) % 16]
            put(tonal, filt(np.sign(np.sin(2 * np.pi * hz(n) * t(.09))), 5200) * np.exp(-t(.09) * 26), q, .1, .4 * (-1) ** int(q * 4))


# the parts
a, b = M['hits']                                            # two beats a picture: boom, and a growl under it
for k, q in enumerate(range(a, b, 2)):
    put(fx, BOOM, q, .95)
    kick(q)
    stab(q, CHORD[ROOTS[k % 4]], .6, .34, 5200)
    bass(q, ROOTS[k % 4], B * 1.9, .42, 2 if k % 2 else 3)
    put(drums, SNARE, q + 1, .8)
    for h in (.5, 1.5, 1.75):
        put(drums, HAT, q + h, .3)
a, b = M['rush']
groove(a, b, False)
riser(a, b, .3)
roll(b - 4, b)
def cheap(a, b, g=.22):                                    # one square wave, as cheap as the first game
    for i, n in enumerate([72, 72, 79, 77, 76, 72, 67]):
        put(fx, np.sign(np.sin(2 * np.pi * hz(n) * t(.085))) * .5, a + i * (b - a) / 8, g)


cheap(*M['old'])                                            # everything stops
a, b = M['lift']
for q in np.arange(a, b, 1):
    kick(q, .8)
    stab(q, CHORD[25 if q - a < 2 else 27], .5, .22, 2500 + 900 * (q - a))
riser(a, b - .5, .55)                                       # half a beat of air, or the drop drowns in its own run-up
roll(a, b - .5)
groove(*M['drop'])
a, b = M['fill']                                            # a cut every half beat, and every one is struck
for i, q in enumerate(np.arange(a, b, .5)):
    kick(q, .95)
    put(drums, SNARE, q, .5 + .05 * i)
    stab(q, [n + (0, 0, 3, 3, 5, 5, 7, 7)[i] for n in CHORD[29]], .24, .3, 3000 + 500 * i)
    put(drums, HAT, q + .25, .25)
riser(a, b - .5, .3)
a, b = M['wall']                                            # two numbers, two blows
groove(a, b)
a, b = M['joke']                                            # not all of them good: the cheap tune again, over a bare pulse
cheap(a, b, .26)
for q in range(a, b):
    put(drums, KICK, q, .5)
riser(b - 2, b - .5, .4)
roll(b - 1.5, b - .5)
a, b = M['planet']                                          # and on in full until the last bubble goes
groove(a, b)
q = M['pop']
put(fx, BOOM, q, 1)
kick(q)
riser(q, M['end'] - .4, .4)
q = M['end']
put(fx, BOOM, q, 1.2)
put(fx, CRASH, q, .3)
kick(q)
for i, n in enumerate((41, 53, 60, 65, 68, 72)):
    s = (plan['beats'] - q) * B
    put(tonal, filt(sum(saw(hz(n) * d, s) for d in (.995, 1.005)), 2600) * np.exp(-t(s) * 1.1), q, .11, (i - 2.5) / 6)
for q in (M['drop'][0], M['wall'][0], M['wall'][0] + 2, M['planet'][0]):
    put(fx, BOOM, q, .9)
    put(fx, CRASH, q, .28)
for q in range(M['drop'][0] + 4, M['drop'][1], 4):
    put(fx, BOOM, q, .5)
    put(fx, CRASH, q, .14)

mix = drums + fx + tonal * duck[:, None]
# the popping of the planet
rate, sound = wavfile.read(HERE / '../quick/build/shots/planet/sound.wav')
at = 0
for c in plan['cuts']:
    if c['shot'] == 'planet':
        v = c.get('speed', 1)
        d = sound.astype(float)[int(c['from'] / 60 * R):][:int(c['beats'] * B * R * v)][::v] / 32768
        d *= np.minimum(1, np.minimum(np.arange(len(d)) / 400, (len(d) - np.arange(len(d))) / 2000))[:, None]
        for i in (0, 1):
            put(mix, d[:, i], at, .9, 2 * i - 1)
    at += c['beats']
mix = np.tanh(mix * 1.05)
mix *= .5 / np.abs(mix).max()                             # about -12 LUFS; full scale would be -7 and clip once encoded
fade = int(.5 * R)
mix[-fade:] *= np.linspace(1, 0, fade)[:, None]
(HERE / 'build').mkdir(exist_ok=True)
wavfile.write(HERE / 'build/soundtrack.wav', R, (mix * 32767).astype(np.int16))
print(f'{N / R:.1f} s')
for x in range(0, plan['beats'], 8):
    w = mix[int(x * B * R):int((x + 8) * B * R)]
    print(f'beat {x:3d}  {20 * np.log10(np.sqrt((w ** 2).mean()) + 1e-9):6.1f} dB')

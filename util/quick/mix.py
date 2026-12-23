"""Step 3: puts the music, the pages' own sounds and the clicks together -> build/soundtrack.wav

    python util/quick/mix.py           # python util/quick/mix.py reddit: reddit.json -> build/reddit.wav

How loud each page is, is in GAIN; clicks, keys and tabs are Bubble Break's sounds from the shot "kit"."""
import json
import sys
from pathlib import Path
import numpy as np
from scipy.io import wavfile

HERE = Path(__file__).parent
BUILD = HERE / 'build'
RATE = 48000
GAIN = {'bubbles': 1.0, 'bubbles2': .8, 'dig': .8, 'curl': .9, 'cat': 1.8, 'timber': 2.2, 'fugue': 1.4, 'planet': 1.0, 'redshift': .5}
NAME = sys.argv[1] if len(sys.argv) > 1 else 'plan'
plan = json.loads((HERE / f'{NAME}.json').read_text())
starts, t = [], 0
for cut in plan['cuts']:
    starts.append(t)
    t += cut['secs']
mix = np.zeros((int((t + .1) * RATE), 2))


def read(path):
    rate, d = wavfile.read(path)
    assert rate == RATE
    return d.astype(float) / 32768


def put(sound, at, gain=1.0):
    a = int(round(at * RATE))
    n = min(len(sound), len(mix) - a)
    if n > 0:
        mix[a:a + n] += sound[:n] * gain


def faded(sound, begin, end):
    s = sound.copy()
    b, e = int(begin * RATE), int(end * RATE)
    if b:
        s[:b] *= np.linspace(0, 1, b)[:, None]
    if e:
        s[-e:] *= np.linspace(1, 0, e)[:, None]
    return s


# the music: the page plays its first bar .15 s after it wakes up
for part in plan['music']:
    m = read(BUILD / (part['name'] + '.wav'))[int(.15 * RATE):]
    if 'till' in part:
        m = faded(m[:int((part['till'] - part['at'] + .5) * RATE)], 0, .5)
    put(m, part['at'], .9)

kit = read(BUILD / 'shots/kit/sound.wav')
pick = lambda i, secs=.5: faded(kit[int(i * RATE):int((i + secs) * RATE)], 0, .05)
CLICK, KEY, TAB = pick(1), pick(2, .2), pick(4, .5)

for cut, at in zip(plan['cuts'], starts):
    folder = BUILD / 'shots' / cut['shot']
    skip = cut.get('from', 0)
    snd = read(folder / 'sound.wav')[skip * RATE // 60:]
    # a page may ring on a little after it has gone
    snd = faded(snd[:int((cut['secs'] + .12) * RATE)], .004, .12)
    put(snd, at, GAIN.get(cut['shot'], .7))
    if at:
        put(TAB, at, .5 if cut['secs'] > 1 else .35)
    if cut.get('ptr') != 0 and np.abs(snd).max() < .001:
        mouse = json.loads((folder / 'shot.json').read_text())['mouse'][skip:]
        for n in range(1, len(mouse)):
            if mouse[n][2] and not mouse[n - 1][2]:
                put(CLICK, at + n / 60, .8)
    for key in cut.get('keys', []):  # first frame, how many, frames between
        for i in range(key[1]):
            put(KEY, at + (key[0] + i * key[2]) / 60, .5 + .3 * (i * 7 % 5) / 5)
# the tabs go one after the other
for i in range(16):
    put(CLICK, plan['shut']['at'] + plan['shut']['secs'] * .85 * i / 16, .28)

peak = np.abs(mix).max()
# lean on the loud moments, then bring the whole to about the same loudness as other videos
rms = np.sqrt((mix ** 2).mean())
drive = .15 / rms
mix = np.tanh(mix * drive * 1.1) / 1.1
mix *= min(1, .89 / np.abs(mix).max())
wavfile.write(BUILD / ('soundtrack.wav' if NAME == 'plan' else NAME + '.wav'), RATE, (mix * 32767).astype(np.int16))
print(f'{len(mix) / RATE:.1f} s, peak before {peak:.2f}, drive {drive:.2f}')
for i in range(0, int(t), 4):
    w = mix[i * RATE:(i + 4) * RATE]
    print(f'{i:3d} s  {20 * np.log10(np.sqrt((w ** 2).mean()) + 1e-9):6.1f} dB')

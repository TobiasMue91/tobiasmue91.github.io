"""Step 2 of the Synonym Finder data: data/synonyms.txt and data/synonyms_more.txt for tools/synonym_finder.html.

    mkdir src && cd src
    curl -LO https://en-word.net/static/english-wordnet-2024.zip && unzip -d oewn english-wordnet-2024.zip
    curl -L -o moby.txt https://raw.githubusercontent.com/words/moby/master/words.txt
    curl -LO https://conceptnet.s3.amazonaws.com/downloads/2019/numberbatch/numberbatch-en-19.08.txt.gz
    (step 1, wiktionary.py, writes kai.jsonl)
    pip install numpy wordfreq
    python util/synonyms/build.py src               # about two minutes on four cores
    python util/synonyms/build.py src --show happy  # print what a few words would get, write nothing

Where it comes from: the meanings are Open English WordNet 2024's (CC BY 4.0), and where that lacks a word,
Wiktionary's (CC BY-SA 4.0). A synonym is only ever a word that WordNet, Wiktionary or the Moby Thesaurus (public
domain) lists for the headword; none is invented by a model. What the word vectors (ConceptNet Numberbatch, CC BY-SA
4.0) do is sort: which meaning of the headword a listed word belongs to, and how close it is. The data files are
CC BY-SA 4.0, as Wiktionary asks.
"""
import argparse, gzip, json, math, os, pickle, re, sys
from collections import defaultdict
from multiprocessing import Pool
import numpy as np
from wordfreq import zipf_frequency

FILES = {'noun': 'n', 'verb': 'v', 'adj': 'a', 'adv': 'r'}
POS = {'n': 'n', 'v': 'v', 'a': 'a', 's': 'a', 'r': 'r'}
WPOS = {'noun': 'n', 'verb': 'v', 'adj': 'a', 'adv': 'r', 'intj': 'i', 'prep': 'p', 'conj': 'p', 'prep_phrase': 'r', 'phrase': 'i'}
ORDER = 'navrpi'
OK = re.compile(r"^[a-z][a-z'\- éèêàâçñöüï]*$")
# marks of a word itself, from Wiktionary's sense labels
INFORMAL = {'informal', 'slang', 'colloquial', 'Internet'}
OLD = {'archaic', 'obsolete', 'dated'}
FORMAL = {'formal', 'literary', 'poetic'}
RARE = {'rare', 'uncommon', 'nonstandard', 'dialectal', 'Scotland', 'Northern-England', 'Ireland', 'humorous', 'nonce-word', 'misspelling'}
SLUR = {'slur', 'offensive', 'ethnic'}
VULGAR = {'vulgar'}


OBJECT = {8, 9, 10, 11, 14, 15, 16, 17, 18, 19, 20, 21, 24, 25, 30, 31}   # WordNet's verb frames that take an object


def zipf(w):
    return zipf_frequency(w, 'en')


def load(src, cache):
    if cache and os.path.exists(cache):
        return pickle.load(open(cache, 'rb'))
    d = os.path.join(src, 'oewn', 'oewn2024')
    syn, cnt, members = {}, {}, defaultdict(list)
    keycount = {}
    for line in open(os.path.join(d, 'cntlist.rev'), encoding='utf-8'):
        k, _, c = line.split()
        keycount[k] = int(c)
    proper = set()
    for name, p in FILES.items():
        for line in open(os.path.join(d, 'data.' + name), encoding='utf-8'):
            if not re.match(r'\d{8} ', line):
                continue
            body, _, gloss = line.partition(' | ')
            f = body.split()
            n = int(f[3], 16)
            raw = [f[4 + 2 * i].split('(')[0].replace('_', ' ') for i in range(n)]
            i = 4 + 2 * n
            ptrs = []
            for j in range(int(f[i])):
                sym, off, tp, st = f[i + 1 + 4 * j:i + 5 + 4 * j]
                ptrs.append((sym, POS[tp] + off, int(st[:2], 16) - 1, int(st[2:], 16) - 1))
            inst = any(s[0] == '@i' for s in ptrs)
            frames = set()
            if p == 'v':
                at = i + 1 + 4 * int(f[i])
                frames = {'t' if int(f[at + 2 + 3 * j]) in OBJECT else 'i' for j in range(int(f[at]) if at < len(f) else 0)}
                if any(int(f[at + 2 + 3 * j]) == 26 for j in range(int(f[at]) if at < len(f) else 0)): frames.add('c')   # shows that ...
            syn[p + f[0]] = dict(l=[w for w in raw], g=gloss.strip(), p=ptrs, inst=inst, f=frames)
    for line in open(os.path.join(d, 'index.sense'), encoding='utf-8'):
        key, off, sn, _ = line.split()
        lemma, rest = key.rsplit('%', 1)
        p = {'1': 'n', '2': 'v', '3': 'a', '4': 'r', '5': 'a'}[rest[0]]
        w = lemma.replace('_', ' ')
        members[w].append((p, int(sn), p + off, keycount.get(key, 0)))
    for w in members:
        members[w].sort(key=lambda m: (m[0], -m[3], m[1]))
    moby = {}
    for line in open(os.path.join(src, 'moby.txt'), encoding='utf-8'):
        f = line.strip().split(',')
        moby[f[0].lower()] = [x for x in f[1:] if x == x.lower()]
    wik = defaultdict(list)
    for line in open(os.path.join(src, 'kai.jsonl'), encoding='utf-8'):
        w, p, sy, an, senses, forms = json.loads(line)
        if p in WPOS and OK.match(w):
            wik[w].append((WPOS[p], sy, an, senses, forms))
    wik = {w: e for w, e in wik.items() if w in members or zipf(w) >= 1.3 or any(len(x[4]) for x in e) and zipf(w) > 0}
    vocab = set(members) | set(moby) | set(wik) | {x for m in moby.values() for x in m}
    names, V = [], []
    with gzip.open(os.path.join(src, 'numberbatch-en-19.08.txt.gz'), 'rt') as fh:
        fh.readline()
        for line in fh:
            w, _, r = line.partition(' ')
            w = w.replace('_', ' ')
            if w in vocab:
                names.append(w)
                V.append(np.fromstring(r, sep=' ', dtype=np.float32))
    V = np.array(V)
    V /= np.linalg.norm(V, axis=1, keepdims=True) + 1e-9
    data = (syn, dict(members), moby, wik, {w: i for i, w in enumerate(names)}, V)
    if cache:
        pickle.dump(data, open(cache, 'wb'), protocol=4)
    return data


def setup(data):
    global syn, members, moby, wik, VI, V, mark, wpos, blocked, slur, anyslur, derog
    syn, members, moby, wik, VI, V = data
    mark, wpos, blocked, slur, anyslur, derog = {}, {}, set(), set(), set(), set()
    for w, es in wik.items():
        ps, first = set(), True
        used = sum(m[3] for m in members.get(w, ()))
        for p, sy, an, senses, forms in es:
            live = [s for s in senses if 'form-of' not in s[1]]
            if live and not all(set(s[1]) & (OLD | {'rare', 'misspelling'}) for s in live):
                ps.add(p)
            if not live:
                continue
            tags = [set(s[1]) for s in live]
            n = len(tags)
            def most(kind):
                return sum(1 for t in tags if t & kind) * 2 > n or (tags[0] & kind and n <= 3)
            m = ''
            if most(OLD): m = 'o'
            elif most(INFORMAL) and zipf(w) < 5: m = 'i'
            elif most(FORMAL): m = 'f'
            elif most(RARE): m = 'r'
            mark.setdefault((w, p), m if m != 'o' or zipf(w) < 3.9 else '')   # the first entry is the common word
            if any(t & SLUR for t in tags):
                anyslur.add(w)
            # only what the word means first: "they", "good" and "come" have a sense like that far down
            if first and tags[0] & SLUR and used < 3:
                slur.add(w)
            if first and tags[0] & VULGAR and used < 3 or VULGAR_WORD.search(w):
                blocked.add(w)
            if first and tags[0] & {'derogatory'}: derog.add(w)
            first = False
        wpos[w] = ps


    slur.update(ALWAYS | {'white man', 'transvestite'})
    for w in set(wik) | set(members):
        if ALWAYS & set(re.split(r'[ \-]', w)): slur.add(w)


# Words Moby (1911 Roget and later) uses freely and a stranger should not be handed as a synonym
ALWAYS = set('''negro negress mulatto half-breed halfcaste half-caste mongoloid retard retarded crippled spastic nigger nigga
faggot fag dyke tranny kike spic chink gook wop dago coon darky darkie squaw redskin injun gypsy gyp heathen savage-race cripple
deaf-mute mongol papist chinaman oriental sodomite pederast nance nancy homo whitey colored coloured hebe'''.split())
VULGAR_WORD = re.compile(r'\b(\w*fuck\w*|\w*shit\w*|cunts?|arse\w*|ass|asses|asshole\w*|dick|cocks?|pussy|tits?|whor\w+|whore|slut\w*|piss\w*|crap\w*|bitch\w*|cum)\b')

_vec = {}
STOP = set('a an the of or and to in on for with by from at as is be that which not one\'s something someone being having used very so very more most especially'.split())
def vec(w):
    v = _vec.get(w)
    if v is None:
        if w in VI:
            v = V[VI[w]]
        else:
            parts = [V[VI[x]] for x in re.split(r"[ \-]", w) if x in VI and x not in STOP]
            v = np.mean(parts, axis=0) if parts else np.zeros(300, np.float32)
            n = np.linalg.norm(v)
            v = v / n * .78 if n else v   # a phrase put together from its words is a little less sure
        _vec[w] = v
    return v


def gloss_vec(g):
    parts = [V[VI[x]] for x in re.findall(r"[a-z\-]{3,}", g.lower()) if x in VI and x not in STOP]
    if not parts:
        return np.zeros(300, np.float32)
    v = np.mean(parts, axis=0)
    return v / (np.linalg.norm(v) + 1e-9)


def short(g):
    """The first clause of a definition, without examples and brackets, for the line above a meaning."""
    g = g.split('"')[0].replace('anabundance', 'an abundance')
    if not re.sub(r'\([^)]*\)|\W', '', g): g = re.sub(r'[()]', '', g) or 'in general use'
    g = re.sub(r'\s*\([^)]*\)', '', g).strip()
    g = re.sub(r'^(Often followed by [^:]*: )?(To|to) ', '', g)
    g = re.split(r';|:\s*$', g)[0].strip().rstrip(' ,.:')
    if len(g) > 60:
        cut = re.split(r', (?:with|usually|especially|such as|as in|typically)\b', g)[0]
        if len(cut) > 18: g = cut
    if len(g) > 90:
        cut = re.split(r', (?:especially|usually|such as|as |often|or |and )|\. ', g)[0]
        g = cut if 20 < len(cut) <= 100 else g[:88].rsplit(' ', 1)[0].rstrip(' ,') + '…'
    g = g or 'in general use'
    return g[:1].lower() + g[1:] if g[1:2].islower() or g[1:2] == ' ' and g[0] == 'A' else g


_poss = {}
def poss(w):
    """The parts of speech a word is current in: a tenth of its use at least, where WordNet counted it."""
    r = _poss.get(w)
    if r is None:
        c = defaultdict(float)
        for m in members.get(w, ()): c[m[0]] += m[3] + .3
        t = sum(c.values())
        r = _poss[w] = {p for p, x in c.items() if x >= .1 * t} if c else wpos.get(w, set())
    return r


def spelling(w):
    """One key for the British and the American spelling of a word."""
    w = re.sub(r'is(e|ed|es|ing|ation|ations|er)\b', r'iz\1', w)
    w = re.sub(r'yse', 'yze', w).replace('our', 'or').replace('ae', 'e').replace('ll', 'l')
    return re.sub(r'tre\b', 'ter', w).replace('-', '').replace(' ', '')


PEOPLE = re.compile(r'\b(person|people|someone|somebody|man|woman|men|women|boy|girl|child|member|native|inhabitant|homosexual|gay|lesbian|race|ethnic|jew|jewish|black|disab\w*|mental\w*|sexual\w*)\b', re.I)


def forms_of(w):
    return {w, w + 's', w + 'es', w + 'ed', w + 'd', w + 'ing', w + 'ly', w.replace('-', ' '), w.replace(' ', '-'), w.replace('-', ''), w.replace(' ', '')}


GRADE = (.62, .45)   # closeness from which a word counts as very close, close; below: related

# A few phrases writers look up that none of the sources gives synonyms for, written by hand
HAND = {
    'a lot of': ('a', 'a large number or amount of', 'many|much|plenty of|numerous|lots of', 'countless|a great deal of|a wealth of|loads of|heaps of|a host of'),
    'lots of': ('a', 'a large number or amount of', 'many|much|plenty of|numerous|a lot of', 'countless|a great deal of|loads of|heaps of|a host of'),
    'as well as': ('p', 'in addition to', 'in addition to|along with|together with|and', 'besides|not only|plus|coupled with'),
    'such as': ('p', 'for example', 'like|including|for example|for instance', 'namely|say|as'),
    'come up with': ('v', 'produce an idea or a plan', 'devise|think of|conceive|think up', 'invent|create|dream up|propose|suggest|formulate|hit on|produce'),
    'deal with': ('v', 'take action on something', 'handle|address|tackle|manage|attend to', 'cope with|see to|sort out|take care of|resolve'),
    'responsible for': ('a', 'having the duty of dealing with', 'in charge of|accountable for|answerable for', 'managing|leading|overseeing|running|handling|heading|at the head of|entrusted with'),
    'due to': ('p', 'because of', 'because of|owing to|on account of|as a result of', 'thanks to|caused by|by reason of|through'),
    'if': ('p', 'on the condition that', 'provided that|on condition that|as long as|assuming that', 'in case|supposing|given that|in the event that|whether'),
    'in order to': ('p', 'with the purpose of', 'to|so as to', 'with a view to|with the aim of'),
}

def seldom(w, p):
    """Is the word hardly ever this part of speech (to evidence, to quest)?"""
    c = [(m[3], m[0]) for m in members.get(w, ())]
    every = sum(n for n, _ in c)
    if every >= 3: return sum(n for n, q in c if q == p) < .12 * every
    return bool(wik.get(w)) and wik[w][0][0] != p and not any(n for n, q in c if q == p)


# Words a source lists that nobody would put there
WRONG = {'run': ['walk', 'manoeuvre', 'lam', 'guide', 'draw'], 'good': ['well'], 'show': ['evidence', 'testify'], 'happy': ['gay', 'well-wishing'], 'ask for': ['ask out', 'ask round', 'ask in', 'quest'], 'beneficial': ['nice', 'pleasant']}
# and words that are plainly right where the sources are thin
RIGHT = {('run', 'direct or control'): ['manage', 'oversee', 'direct'], ('show', 'provide evidence for'): ['demonstrate', 'indicate', 'reveal', 'prove']}
SAID = re.compile(r"[a-z-]+((, or | or |, )[a-z-]+)*")
PLAIN = set('be become make do have cause get go put give take not being having made causing marked tending'.split())


def entry(h):
    if h in HAND:
        p, g, one, two = HAND[h]
        return [(p, g, [(w, .8 - i / 100) for i, w in enumerate(one.split('|'))] + [(w, .55 - i / 100) for i, w in enumerate(two.split('|'))], 1, True)]
    return found(h)


def found(h):
    """[(pos, gloss, [(word, closeness)])] for a headword, meanings in the order they are used."""
    hv = vec(h)
    out = []
    ms = members.get(h, [])
    wn_pos = {m[0] for m in ms}
    total = sum(m[3] for m in ms) or 1
    w_ant = {a for p, sy, an, senses, _ in wik.get(h, []) for a in an} | {a for e in wik.get(h, []) for s in e[3] for a in s[3]}
    pos_list = [p for p in ORDER if p in wn_pos or p in {e[0] for e in wik.get(h, [])}]
    bad = forms_of(h)
    for p in pos_list:
        senses = []   # dict(g, sure: {word: score}, near: {word: score}, c, v)
        ants = set(w_ant)
        for _, sn, key, c in [m for m in ms if m[0] == p]:
            s = syn[key]
            if s['inst']:
                continue
            sure = {x: 1.0 for x in s['l'] if x.lower() != h}
            near = {}
            me = [x.lower() for x in s['l']].index(h) if h in [x.lower() for x in s['l']] else 0
            for sym, t, a, b in s['p']:
                if t not in syn: continue
                T = syn[t]
                if sym == '!':
                    ants.update(T['l'])
                    for sy2, t2, *_ in T['p']:
                        if sy2 == '&': ants.update(syn[t2]['l'])
                elif sym == '&':
                    for x in T['l']: near[x] = max(near.get(x, 0), .75)
                    for sy2, t2, *_ in T['p']:
                        if sy2 == '&' and t2 != key:
                            for x in syn[t2]['l']: near.setdefault(x, .4)
                        elif sy2 == '!': ants.update(syn[t2]['l'])
                elif sym in ('@', '~') and p in 'nv':
                    for x in T['l']: near[x] = max(near.get(x, 0), .3 if sym == '~' else .35)
                elif sym in ('^', '$'):
                    for x in T['l']: near[x] = max(near.get(x, 0), .35)
            senses.append(dict(g=short(s['g']), sure=sure, near=near, c=c, wn=True, f=set(s['f']), gv=gloss_vec(s['g'].split('"')[0])))
        pool = defaultdict(float)     # candidates with no meaning attached: Moby, Wiktionary's entry-wide lists
        for e in wik.get(h, []):
            if e[0] != p: continue
            if wn_pos and p not in wn_pos and all(set(x[1]) & (INFORMAL | OLD | RARE | {'form-of'}) for x in e[3]): continue
            for w, sense, tags, source in e[1]:
                if w: pool[w] = max(pool[w], .6 if not source else .45)
            for s in e[3]:
                live = not set(s[1]) & (OLD | {'rare', 'form-of', 'obsolete'})
                got = [(w, .8 if not src else .5) for w, _, tg, src in s[2] if w and not set(tg) & {'obsolete', 'archaic', 'rare', 'misspelling'}]
                if not senses or not any(x['wn'] for x in senses):
                    if live and got:
                        senses.append(dict(g=short(s[0]), sure=dict(got), near={}, c=0, wn=False, f={'t', 'i'}, gv=gloss_vec(s[0])))
                else:
                    if not got: continue
                    # tie Wiktionary's meaning to the nearest WordNet one, or keep it as one of its own
                    gv = gloss_vec(s[0]); cv = sum(vec(w) for w, _ in got[:12]); cv = cv / (np.linalg.norm(cv) + 1e-9)
                    best, bs = None, 0
                    for x in senses:
                        if not x['wn']: continue
                        o = len(set(x['sure']) & {w for w, _ in got})
                        mv = sum((vec(w) for w in x['sure']), np.zeros(300, np.float32)); mv = mv / (np.linalg.norm(mv) + 1e-9)
                        q = .5 * float(gv @ x['gv']) + .35 * float(cv @ (mv if x['sure'] else x['gv'])) + .15 * min(o, 2)
                        if q > bs: best, bs = x, q
                    if best is not None and bs > .42:
                        for w, k in got:
                            best['near'][w] = max(best['near'].get(w, 0), k)
                    elif live and sum(1 for w, _ in got if zipf(w) >= 2) >= 1:
                        senses.append(dict(g=short(s[0]), sure=dict(got), near={}, c=0, wn=False, f={'t', 'i'}, gv=gv))
                    else:
                        for w, k in got: pool[w] = max(pool[w], .5)
        backed = {w for w, k in pool.items()}   # Wiktionary lists it for this word
        for s in senses: backed |= {w for w, k in s['near'].items() if k >= .5} | set(s['sure'])   # or WordNet puts them together
        for w in moby.get(h, ()):
            pool[w] = pool[w] + .25 if w in pool else .3
            if h in moby.get(w, ()): pool[w] += .1
        if not senses:
            continue
        # ---- closeness, and the meaning each candidate belongs to
        def allowed(w, own=False, g=''):
            lw = w.lower()
            if w != lw or not OK.match(w) or w in bad or w in ants or len(w) < 2: return False
            if w in slur or (w in blocked and h not in blocked): return False
            if (w in anyslur or (w in derog and h not in derog)) and PEOPLE.search(g): return False
            if mark.get((w, p)) == 'i' and re.search(r'[ \-]', w) and w not in members and w not in moby: return False
            if p == 'a' and w.endswith('er') and any(len(b) > 2 and any(m[0] == 'a' for m in members.get(b, ())) for b in (w[:-2], w[:-1], w[:-3] if w[-3:-2] == w[-4:-3] else '', w[:-3] + 'y')): return False   # bigger is no synonym of big
            z = zipf(w)
            if z < (1.7 if ' ' not in w and '-' not in w else 1.2): return False
            if mark.get((w, p)) in ('o', 'r') and z < 2.6: return False
            if re.match(r'(most|more|least|less)[ \-]', w) or len(w.split()) > 3 or re.search(r"\b(one|someone|somebody|something)('s)?\b|oneself", w) and ' ' in w: return False   # no drop-in
            if ' ' in w and w not in members and w not in moby and pool.get(w, 0) < .6 and not own: return False
            if not own and h in re.split(r"[ \-]", w): return False
            P = poss(w)
            if p in P or (own and p in {m[0] for m in members.get(w, ())}): return True
            if p == 'a' and 'r' in P and re.match(r'(in|on|at|over|out|up|beyond|above|under) ', w): return True
            return bool(P) and p in 'pi'
        for s in senses:
            mem = [vec(w) for w in s['sure']]
            sv = sum(mem) if mem else np.zeros(300, np.float32)
            n = np.linalg.norm(sv); sv = sv / n if n else sv
            s['v'] = sv if n else None
            s['t'] = (1.0 * (sv if n else 0) + .7 * s['gv'] + .2 * hv)
            s['t'] = s['t'] / (np.linalg.norm(s['t']) + 1e-9)
            s['w'] = {}
        prior = [math.log1p(s['c']) for s in senses]
        top = max(prior) or 1
        for i, s in enumerate(senses):
            s['prior'] = .06 * prior[i] / top + (.03 if i == 0 else 0) - (.03 if not s['wn'] else 0)
            for d, k0 in ((s['sure'], 1), (s['near'], 0)):
                for w, k in d.items():
                    if not allowed(w, k0, s['g']): continue
                    if p == 'n' and k == .3 and w not in pool: continue   # a kind of the thing, not another word for it
                    c = float(vec(w) @ hv); t = float(vec(w) @ s['t'])
                    m = 1 if w in pool else 0
                    q = .40 * c + .30 * t + .20 * k + .10 * m + .08 * min(1, max(0, (zipf(w) - 2) / 2))
                    if k0: q = max(q, .42)
                    elif k < .5 and q < .42: continue
                    elif q < .33: continue
                    s['w'][w] = max(s['w'].get(w, 0), q)
        placed = {w for s in senses for w in s['w']}
        for w, k in pool.items():
            if w in placed or not allowed(w): continue
            v = vec(w); c = float(v @ hv)
            aff = [float(v @ s['t']) + s['prior'] for s in senses]
            i = int(np.argmax(aff)); t = float(v @ senses[i]['t'])
            q = .40 * c + .30 * t + .20 * k + .10 * (k > .5) + .08 * min(1, max(0, (zipf(w) - 2) / 2))
            if q >= (.37 if w in backed else .41) and (c > .22 or k >= .6) and not ((w in anyslur or (w in derog and h not in derog)) and PEOPLE.search(senses[i]['g'])):
                senses[i]['w'][w] = q
                if i and w in backed:   # about as much at home in the main meaning: it stands there, too
                    j, s = 0, senses[0]
                    if aff[j] > aff[i] - (.09 if p == 'a' else .03) and c > .4: s['w'][w] = .40 * c + .30 * float(v @ s['t']) + .20 * k + .10 * (k > .5) + .08 * min(1, max(0, (zipf(w) - 2) / 2))
        # a word WordNet files under one meaning does not also turn up under its neighbours as a near miss
        home = {w for s in senses if s['wn'] for w in s['sure']}
        for s in senses:
            for w in [w for w in s['w'] if w in home and w not in s['sure']]:
                if ' ' in w or max(s['near'].get(w, 0), pool.get(w, 0)) < .4: del s['w'][w]
        # ---- meanings that cannot be told apart become one
        senses = [s for s in senses if s['w']]
        merged = []
        for s in sorted(senses, key=lambda s: (-s['c'], not s['wn'])):
            hit = None
            for m in merged:
                a, b = set(s['w']), set(m['w'])
                core = {w for w in s['sure'] if w in s['w']}
                o = len(a & b) / min(len(a), len(b))
                if (o >= .6 and min(len(a), len(b)) > 2) or float(s['t'] @ m['t']) > .86 or (core and core <= b and (not s['c'] or len(a) < 3)):
                    hit = m; break
            if hit:
                for w, q in s['w'].items(): hit['w'][w] = max(hit['w'].get(w, 0), q)
                hit['c'] += s['c']
                hit['f'] |= s['f']
            else:
                merged.append(s)
        # and so do meanings whose foremost words are mostly the same (important: of great value, of extreme importance)
        head = lambda s: {w for w, _ in sorted(((w, q) for w, q in s['w'].items() if w in backed), key=lambda x: -x[1])[:6]}
        again, merged = merged, []
        for s in again:
            a = head(s)
            hit = next((m for m in merged if p in 'ar' and len(a & head(m)) >= max(2, .33 * min(len(a), len(head(m))))), None)
            if hit:
                for w, q in s['w'].items(): hit['w'][w] = max(hit['w'].get(w, 0), q)
                hit['c'] += s['c']; hit['f'] |= s['f']
            else: merged.append(s)
        for m in merged:
            # among words about as close, the ones people use come first, and one word before a phrase
            for w in m['w']:
                m['w'][w] += .05 * max(-2.4, min(1, (zipf(w) - 3.2) / (1.5 if zipf(w) > 3.2 else .6))) - ((.2 if p == 'v' else .09) if ' ' in w and ' ' not in h else 0) - (.1 if p == 'v' and seldom(w, p) else 0)
            # very close is said only of a word a dictionary ties to this one, not of one that only the old Moby list has
            for w in m['w']:
                if w not in backed: m['w'][w] = min(m['w'][w] - .04, GRADE[0] - .01)
            # a definition that is only a list of words, such as "direct or control", vouches for them itself
            if p in 'va' and SAID.fullmatch(m['g']):
                for w in re.split(r', or | or |, ', m['g']):
                    if w != h and w not in PLAIN and allowed(w, 1, m['g']): m['w'][w] = max(m['w'].get(w, 0), GRADE[0] + .02)
            for w in WRONG.get(h, ()): m['w'].pop(w, None)
            for i, w in enumerate(RIGHT.get((h, m['g']), ())): m['w'][w] = GRADE[0] + .3 - i / 50
            ws = sorted(m['w'].items(), key=lambda x: -x[1])
            keep, tail, seen = [], 0, {}
            for w, q in ws:      # favourable beside favorable says nothing: the commoner spelling stands for both
                k = spelling(w)
                if k not in seen or zipf(w) > zipf(seen[k]): seen[k] = w
            hk = spelling(h)
            for w, q in ws:
                if seen[spelling(w)] != w or spelling(w) == hk: continue
                if q < GRADE[1]:
                    tail += 1
                    if tail > 10: break
                keep.append((w, q))
            other = [x for x in keep if h not in re.split(r'[ -]', x[0])]
            if len(other) > 1 or p == 'v' and other: keep = other     # run away says little about run
            one = next((x for x in keep if ' ' not in x[0] and x[1] >= GRADE[0]), None)
            if one and ' ' in keep[0][0] and ' ' not in h:      # a plain word leads, not an idiom
                keep.remove(one); keep.insert(0, (one[0], max(one[1], keep[0][1])))
            code = ('C' if 'c' in m['f'] else {('t',): 'V', ('i',): 'W'}.get(tuple(m['f']), 'v')) if p == 'v' else p
            if keep: out.append((code, m['g'], keep[:36], m['c'], m['wn']))
    # the part of speech people mean most comes first
    pc = defaultdict(float)
    for p, g, ws, c, wn in out:
        pc['v' if p in 'VWC' else p] += c + (.3 if wn else 0) + min(len(ws), 30) / 100
    kind = lambda s: 'v' if s[0] in 'VWC' else s[0]
    out.sort(key=lambda s: (-pc[kind(s)], kind(s), -(math.log1p(s[3]) + .8 * math.log1p(sum(q >= GRADE[1] for _, q in s[2])) - (0 if s[4] else .7))))
    final, per = [], defaultdict(int)
    for s in out:
        best = s[2][0][1]
        if per[kind(s)] >= 1 and s[3] == 0 and len(s[2]) == 1 and best < .5: continue
        if per[kind(s)] >= 9: continue
        per[kind(s)] += 1
        final.append(s)
    return final


# ---- inflection: the page has the same rules (inflect() in its core); only what they get wrong is stored
VOWEL = 'aeiou'
def rule(w, f):
    """The regular form of a word: f is s (plural, he runs), d (past), n (participle), g (-ing)."""
    y = w[-1] == 'y' and len(w) > 1 and w[-2] not in VOWEL
    if f == 's':
        if y: return w[:-1] + 'ies'
        return w + ('es' if re.search(r'(s|x|z|ch|sh)$', w) else 's')
    e = w[-1] == 'e'
    double = bool(re.search(r'^[^aeiou]*(qu)?[aeiouy][bcdfgklmnprstvz]$', w)) and len(w) > 2
    if f in 'dn':
        if y: return w[:-1] + 'ied'
        return w + ('d' if e else w[-1] + 'ed' if double else 'ed')
    if w.endswith('ie'): return w[:-2] + 'ying'
    return (w[:-1] if e and not re.search(r'(ee|oe|ye)$', w) else w + w[-1] if double else w) + 'ing'


BAD_FORM = {'archaic', 'obsolete', 'nonstandard', 'dialectal', 'rare', 'humorous', 'dated', 'proscribed', 'Scotland', 'slang', 'uncommon', 'alternative', 'informal', 'error-unrecognized-form', 'misspelling', 'poetic'}
UNCOUNTABLE = set('advice information furniture equipment homework luggage baggage evidence knowledge research traffic weather progress news music luck money help assistance aid support trouble happiness joy sadness anger work labor information intelligence data software hardware jewelry clothing housework rubbish garbage trash stuff permission courage patience violence'.split()) - set('data work labor joy trouble aid support intelligence'.split())
def irregular(w):
    """{pos: forms that differ from the rule} e.g. go -> {v: ['', 'went', 'gone', '']}; a noun with no plural -> {n: ['-']}."""
    out = {}
    if ' ' in w or '-' in w: return out
    if w in UNCOUNTABLE: out['n'] = ['-']
    if w == 'be': return {'v': ['is', 'was', 'been', 'being']}
    nouns = [s for e in wik.get(w, []) if e[0] == 'n' for s in e[3] if 'form-of' not in s[1]]
    plural = any('plural' in t for e in wik.get(w, []) if e[0] == 'n' for _, t in e[4])
    for p, _, _, senses, forms in wik.get(w, []):
        if p not in 'vn' or p in out or p == 'n' and w in UNCOUNTABLE or (members.get(w) and p not in {m[0] for m in members[w]}): continue
        if not any(not set(s[1]) & {'obsolete', 'archaic', 'rare', 'dialectal'} for s in senses): continue
        got = {}
        for f, tags in forms:
            t = set(tags)
            if t & BAD_FORM or not OK.match(f): continue
            if p == 'n' and 'plural' in t: k = 's'
            elif p == 'v' and 'participle' in t and 'past' in t: k = 'n'
            elif p == 'v' and 'past' in t: k = 'd'
            elif p == 'v' and 'participle' in t: k = 'g'
            elif p == 'v' and 'third-person' in t: k = 's'
            else: continue
            got.setdefault(k, []).append(f)
            if k == 'd' and 'participle' not in t: got.setdefault('n?', []).append(f)
        if p == 'n' and not got:
            if not plural and nouns and all('uncountable' in s[1] and 'countable' not in s[1] for s in nouns): out['n'] = ['-']
            continue
        row = []
        for k in ('s' if p == 'n' else 'sdng'):
            fs = got.get(k) or (got.get('n?') if k == 'n' else None)
            best = max(fs, key=zipf) if fs else ''
            row.append('' if not best or best == rule(w, k) or (fs and rule(w, k) in fs and zipf(rule(w, k)) > zipf(best) - .15) else best)
        if any(row): out[p] = row
    return out


FIRST = 7000      # headwords in the first file, the ones people look up; the rest follows in the second
ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
def varint(n):
    out = [ALPHA[n & 31]]
    n >>= 5
    while n:
        out.append(ALPHA[32 + (n & 31)])
        n >>= 5
    return ''.join(reversed(out))


def job(h):
    return h, entry(h)


def write(src):
    """Tab-separated lines, in both files:
      W <tab> words joined by |, each with one digit in front: 1 informal, 2 formal, 3 old-fashioned, +4 if it is an
              everyday word (Zipf 3.7 or more). A word's place in the list is its number; the second file goes on counting.
      X <tab> word <tab> v|n <tab> forms, joined by |, that the spelling rules get wrong ('' where they are right, - for none)
      H <tab> headword <tab> how often WordNet's corpus has it <tab> meaning <tab> meaning ...
              (V a verb with an object, W one without, C one that takes a clause with that, v either)
              a meaning is <pos><very close>.<close>.<related>:<definition>, the word numbers as base-32 varints
    A definition =N repeats the N-th definition of the file.
    """
    heads = {w for w in set(members) | set(wik) | set(HAND) if w in HAND or OK.match(w) and w not in slur and len(w) > 1
             and zipf(w) >= ((1.7 if w in moby or any(m[3] for m in members.get(w, ())) else 2.2) if ' ' not in w and '-' not in w else 3.3) and len(w.split()) <= 4
             and (' ' not in w or w in moby or any(m[0] != 'n' for m in members.get(w, ()))
                  or sum(len(e[1]) + sum(len(s[2]) for s in e[3]) for e in wik.get(w, [])) > 1)}
    heads = sorted(heads, key=lambda w: (-zipf(w), w))
    print(len(heads), 'candidates')
    with Pool(os.cpu_count()) as pool:
        done = [(h, e) for h, e in pool.imap(job, heads, chunksize=64) if e]
    done = [(h, e) for h, e in done if any(q >= GRADE[1] for s in e for _, q in s[2])]
    done.sort(key=lambda x: (-zipf(x[0]) + (.8 if ' ' in x[0] else 0), x[0]))
    done = done[:FIRST] + [(h, [(p, g if len(g) <= 72 else g[:70].rsplit(' ', 1)[0].rstrip(' ,…') + '…', [x for i, x in enumerate(ws) if i < 14 and (x[1] >= GRADE[1] or i < 5)], c, wn) for p, g, ws, c, wn in e[:5]]) for h, e in done[FIRST:]]
    dest = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'data')
    num, total = {}, 0
    for name, part in (('synonyms.txt', done[:FIRST]), ('synonyms_more.txt', done[FIRST:])):
        new = {w for h, e in part for s in e for w, _ in s[2]} - set(num)
        use = defaultdict(int)
        for h, e in part:
            for s in e:
                for w, _ in s[2]: use[w] += 1
        words = sorted(new, key=lambda w: (-use[w], w))
        pos_of = {w: 'v' if s[0] in 'VWC' else s[0] for h, e in part for s in e for w, _ in s[2]}
        for w in words: num[w] = len(num)
        lines = ['W\t' + '|'.join(str({'i': 1, 'f': 2, 'o': 3}.get(mark.get((w, pos_of[w])), 0) + (4 if zipf(w) >= 3.7 else 0)) + w for w in words)]
        lex = set(words) | {h for h, _ in part}
        single = {x for w in lex for x in ([w] if ' ' not in w else w.split()[:1] + w.split()[-1:])}
        for w in sorted(single):
            for p, row in irregular(w).items():
                lines.append(f'X\t{w}\t{p}\t' + '|'.join(row))
        defs = {}
        for h, e in part:
            cells = []
            for p, g, ws, c, wn in e:
                bands = ['', '', '']
                for w, q in ws: bands[0 if q >= GRADE[0] else 1 if q >= GRADE[1] else 2] += varint(num[w])
                g = g.replace('\t', ' ')
                d = g
                if g in defs: d = '=' + str(defs[g])
                else: defs[g] = len(defs)
                cells.append(p + '.'.join(bands) + ':' + d)
            tc = sum(m[3] for m in members.get(h, ()))
            lines.append(f'H\t{h}\t{tc}\t' + '\t'.join(cells))
        path = os.path.join(dest, name)
        body = '#synonyms\t' + json.dumps(dict(source='Open English WordNet 2024 (CC BY 4.0), Wiktionary (CC BY-SA 4.0), Moby Thesaurus (public domain), ConceptNet Numberbatch 19.08 (CC BY-SA 4.0)', licence='CC BY-SA 4.0')) + '\n' + '\n'.join(lines) + '\n'
        open(path, 'w', encoding='utf-8').write(body)
        print(name, len(part), 'headwords', len(words), 'new words', len(body), 'bytes', len(gzip.compress(body.encode())), 'gzipped')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src')
    ap.add_argument('--cache')
    ap.add_argument('--show', nargs='*')
    a = ap.parse_args()
    setup(load(a.src, a.cache))
    if a.show:
        for h in a.show:
            print('=====', h)
            for p, g, ws, c, wn in entry(h):
                gr = [[w + {'': '', 'i': '°', 'f': '^', 'o': '†', 'r': '~'}[mark.get((w, p), '')] for w, q in ws if lo <= q < hi] for lo, hi in ((GRADE[0], 9), (GRADE[1], GRADE[0]), (0, GRADE[1]))]
                print(f'  [{p}] {g} ({c}{"" if wn else ", wikt"})')
                for n, x in zip('123', gr):
                    if x: print('     ', n, ', '.join(x))
        return
    write(a.src)


if __name__ == '__main__':
    main()

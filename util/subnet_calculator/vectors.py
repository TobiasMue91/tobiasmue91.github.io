"""Writes test/subnet_calculator.vectors.json: expected answers from Python's ipaddress module,
an implementation independent of the page's core, for test/subnet_calculator.mjs.

    python util/subnet_calculator/vectors.py
"""
import ipaddress, json, random, os

rnd = random.Random(20261211)
out = {'v4': [], 'v6': [], 'ranges4': [], 'ranges6': [], 'fmt6': []}

def r4():
    k = rnd.random()
    if k < .2: return rnd.choice([0, 2**32 - 1, 0x0A000001, 0xC0A80101, 0xAC10FFFF, 0x7F000001])
    return rnd.getrandbits(32)

def r6():
    k = rnd.random()
    v = rnd.getrandbits(128)
    if k < .5:  # zero runs of random length and position, the hard cases for :: placement
        g = [(v >> (16 * i)) & 0xffff for i in range(8)]
        for _ in range(rnd.randint(1, 3)):
            a = rnd.randrange(8); b = min(8, a + rnd.randint(1, 5))
            for i in range(a, b): g[i] = 0
        if rnd.random() < .3: g[rnd.randrange(8)] = rnd.randint(1, 15)
        v = sum(x << (16 * i) for i, x in enumerate(g))
    return v

for _ in range(3000):
    a = r4(); p = rnd.randint(0, 32)
    n = ipaddress.IPv4Network((a, p), strict=False)
    out['v4'].append({'a': str(ipaddress.IPv4Address(a)), 'p': p, 'net': str(n.network_address),
                      'bc': str(n.broadcast_address), 'mask': str(n.netmask), 'wild': str(n.hostmask),
                      'total': str(n.num_addresses)})
for _ in range(3000):
    a = r6(); p = rnd.randint(0, 128)
    if (a >> 32) == 0xffff: continue  # ipaddress prints mapped addresses in hex; RFC 5952 s5 says dotted
    n = ipaddress.IPv6Network((a, p), strict=False)
    last = n.broadcast_address
    out['v6'].append({'a': ipaddress.IPv6Address(a).exploded, 'p': p, 'net': n.network_address.compressed,
                      'last': last.compressed if (int(last) >> 32) != 0xffff else None, 'total': str(n.num_addresses)})
    out['fmt6'].append([ipaddress.IPv6Address(a).exploded, ipaddress.IPv6Address(a).compressed])
for fam, key, gen in [(4, 'ranges4', r4), (6, 'ranges6', r6)]:
    for _ in range(800):
        a, b = sorted([gen(), gen()])
        if rnd.random() < .5:  # short ranges are the common case
            b = min(a + rnd.randint(0, 5000), 2 ** (32 if fam == 4 else 128) - 1)
        A = ipaddress.ip_address(a) if fam == 4 else ipaddress.IPv6Address(a)
        B = ipaddress.ip_address(b) if fam == 4 else ipaddress.IPv6Address(b)
        if fam == 4: A, B = ipaddress.IPv4Address(a), ipaddress.IPv4Address(b)
        blocks = [str(x) if fam == 4 else x.network_address.exploded + '/' + str(x.prefixlen)
                  for x in ipaddress.summarize_address_range(A, B)]
        out[key].append({'a': str(A) if fam == 4 else A.exploded, 'b': str(B) if fam == 4 else B.exploded, 'blocks': blocks})

path = os.path.join(os.path.dirname(__file__), '..', '..', 'test', 'subnet_calculator.vectors.json')
with open(path, 'w') as f: json.dump(out, f, separators=(',', ':'))
print('wrote', path, {k: len(v) for k, v in out.items()})

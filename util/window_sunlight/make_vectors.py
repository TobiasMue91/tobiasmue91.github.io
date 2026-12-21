#!/usr/bin/env python3
"""
Write test/window_sunlight.vectors.json, what test/window_sunlight.mjs checks the sun against. Nothing in it comes
from the page's own code:

  position  apparent azimuth and true altitude from pvlib's port of NREL's Solar Position Algorithm (Reda and
            Andreas, 2003; good to 0.0003 degrees), 1950 to 2100, both hemispheres, poles and tropics
  usno      sunrise and sunset from the US Naval Observatory's API (aa.usno.navy.mil/api/rstt/oneday)

    pip install pvlib && python util/window_sunlight/make_vectors.py
"""
import json
import random
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from pvlib import spa

OUT = Path(__file__).resolve().parent.parent.parent / 'test' / 'window_sunlight.vectors.json'
PLACES = [('Berlin', 52.52, 13.40, 1), ('New York', 40.71, -74.01, -5), ('Sydney', -33.87, 151.21, 10), ('Quito', -0.22, -78.52, -5),
          ('Reykjavik', 64.15, -21.94, 0), ('Tromso', 69.65, 18.96, 1), ('Mumbai', 19.07, 72.88, 5.5), ('Ushuaia', -54.80, -68.30, -3)]
DAYS = ['2026-01-15', '2026-03-20', '2026-06-21', '2026-09-23', '2026-12-21', '2028-02-29']


def positions():
    rnd, rows = random.Random(7), []
    for _ in range(1500):
        t = rnd.randrange(-631152000, 4102444800)      # 1950 .. 2100
        lat, lon = round(rnd.uniform(-89, 89), 3), round(rnd.uniform(-180, 180), 3)
        year = 1970 + t / 31556952
        dt = float(spa.calculate_deltat(year, 6)) if year < 2026 else 69.2
        r = spa.solar_position(np.array([float(t)]), lat, lon, 0, 1013.25, 12, dt, 0.5667, numthreads=1)
        rows.append([t, lat, lon, round(float(r[4][0]), 4), round(float(r[3][0]), 4)])    # azimuth, altitude without refraction
    return rows


def usno(job):
    (name, lat, lon, tz), day = job
    url = f'https://aa.usno.navy.mil/api/rstt/oneday?date={day}&coords={lat},{lon}&tz={tz}'
    with urllib.request.urlopen(url, timeout=40) as f:
        data = json.load(f)['properties']['data']['sundata']
    get = lambda k: next((p['time'][:5] for p in data if p['phen'] == k), None)
    return {'place': name, 'lat': lat, 'lon': lon, 'tz': tz, 'day': day, 'rise': get('Rise'), 'set': get('Set')}


if __name__ == '__main__':
    with ThreadPoolExecutor(4) as pool:
        sun = list(pool.map(usno, [(p, d) for p in PLACES for d in DAYS]))
    OUT.write_text(json.dumps({'position': positions(), 'usno': sun}, separators=(',', ':')) + '\n')
    print(len(sun), 'USNO days ->', OUT)

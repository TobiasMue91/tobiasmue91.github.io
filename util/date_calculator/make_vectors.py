"""Re-make test/date_calculator.vectors.json: independent answers for tools/date_calculator.html.

Every value comes from a library that shares no code with the page:
  Python's datetime        day counts, weekdays, ISO weeks, day of year
  dateutil.relativedelta   the years/months/days breakdown and adding months/years (clamped to month end)
  numpy.busday_count       working days in [start, end) with a weekmask and holidays
  numpy.busday_offset      adding working days, rolled the way Excel's WORKDAY does it
  holidays (PyPI)          the public holiday tables for US federal, England & Wales, Scotland, Northern Ireland and Germany

    pip install holidays python-dateutil numpy
    python util/date_calculator/make_vectors.py
"""
import datetime as dt
import json
import os
import random

import holidays
import numpy as np
from dateutil.relativedelta import relativedelta

OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'test', 'date_calculator.vectors.json')
rng = random.Random(20261204)
D = dt.date
CAL = {'US': dict(country='US'), 'UK': dict(country='GB', subdiv='ENG'), 'SCT': dict(country='GB', subdiv='SCT'),
       'NI': dict(country='GB', subdiv='NIR'), 'DE': dict(country='DE')}
YEARS = range(1991, 2061)


def table(code):
    kw = CAL[code]
    h = holidays.country_holidays(kw['country'], subdiv=kw.get('subdiv'), years=list(range(1990, 2062)))
    return sorted(h.keys())


TABLES = {c: table(c) for c in CAL}


def rand_date(lo=D(1, 1, 1), hi=D(9999, 12, 31)):
    return lo + dt.timedelta(days=rng.randrange((hi - lo).days + 1))


def near_month_end():
    y = rng.randrange(1, 10000)
    m = rng.randrange(1, 13)
    last = (D(y, m, 28) + dt.timedelta(days=4)).replace(day=1) - dt.timedelta(days=1)
    return last - dt.timedelta(days=rng.randrange(4))


out = {'pairs': [], 'addMonths': [], 'workdays': [], 'addWorkdays': [], 'days': [], 'holidays': {}}

# day arithmetic and the calendar breakdown, across the whole range and around month ends and leap days
for i in range(2000):
    kind = i % 4
    if kind == 0:
        a, b = rand_date(), rand_date()
    elif kind == 1:
        a = rand_date(D(1900, 1, 1), D(2100, 12, 31))
        b = a + dt.timedelta(days=rng.randrange(-800, 800))
    elif kind == 2:
        a, b = near_month_end(), near_month_end()
    else:
        a = rand_date(D(1, 3, 1), D(9998, 1, 1))
        a = a.replace(month=2, day=28 if rng.random() < .5 else 1)
        b = a + dt.timedelta(days=rng.randrange(0, 3000))
    if b > D(9999, 12, 30):
        b = D(9999, 12, 30)
    lo, hi = min(a, b), max(a, b)
    rd = relativedelta(hi, lo)
    rd1 = relativedelta(hi + dt.timedelta(days=1), lo)
    out['pairs'].append([a.isoformat(), b.isoformat(), (b - a).days,
                         [rd.years, rd.months, rd.days], [rd1.years, rd1.months, rd1.days]])

for i in range(1500):
    a = near_month_end() if i % 2 else rand_date()
    k = rng.randrange(-600, 601) if i % 3 else rng.randrange(-30, 31) * 12
    try:
        r = a + relativedelta(months=k)
    except (ValueError, OverflowError):
        continue
    if not (D(1, 1, 1) <= r <= D(9999, 12, 31)):
        continue
    out['addMonths'].append([a.isoformat(), k, r.isoformat()])

for i in range(800):
    n = rand_date()
    iy, iw, _ = n.isocalendar()
    out['days'].append([n.isoformat(), (n.weekday() + 1) % 7, n.timetuple().tm_yday, iy, iw])

MASKS = {'satsun': ([True, False, False, False, False, False, True], '1111100'),
         'frisat': ([False, False, False, False, False, True, True], '1111001'),
         'sun': ([True, False, False, False, False, False, False], '1111110'),
         'none': ([False] * 7, '1111111')}

for i in range(1500):
    code = [None, 'US', 'UK', 'DE'][i % 4]
    mask = ['satsun', 'satsun', 'frisat', 'sun', 'none'][rng.randrange(5)] if code is None else 'satsun'
    a = rand_date(D(1991, 1, 1), D(2060, 12, 31))
    b = a + dt.timedelta(days=rng.choice([rng.randrange(0, 15), rng.randrange(0, 120), rng.randrange(0, 4000)]))
    if b > D(2060, 12, 31):
        b = D(2060, 12, 31)
    hol = [h for h in TABLES[code] if a <= h <= b] if code else []
    c0 = int(np.busday_count(a, b, weekmask=MASKS[mask][1], holidays=hol))
    c1 = int(np.busday_count(a, b + dt.timedelta(days=1), weekmask=MASKS[mask][1], holidays=hol))
    out['workdays'].append([a.isoformat(), b.isoformat(), mask, code, c0, c1])

for i in range(1500):
    code = [None, 'US', 'UK', 'DE'][i % 4]
    mask = ['satsun', 'frisat', 'sun'][rng.randrange(3)] if code is None else 'satsun'
    a = rand_date(D(1992, 1, 1), D(2058, 12, 31))
    k = rng.choice([rng.randrange(-10, 11), rng.randrange(-300, 301), rng.randrange(-5000, 5001)])
    hol = TABLES[code] if code else []
    roll = 'backward' if k > 0 else 'forward'
    if k == 0:
        r = a
    else:
        r = np.busday_offset(a, k, roll=roll, weekmask=MASKS[mask][1], holidays=hol).astype(object)
    if not (D(1991, 1, 1) <= r <= D(2060, 12, 31)):
        continue
    out['addWorkdays'].append([a.isoformat(), k, mask, code, r.isoformat()])

for code in CAL:
    out['holidays'][code] = {str(y): [h.isoformat() for h in TABLES[code] if h.year == y and h.weekday() < 5]
                             for y in YEARS}

with open(OUT, 'w') as f:
    json.dump(out, f, separators=(',', ':'))
print('wrote', OUT, {k: len(v) for k, v in out.items()})

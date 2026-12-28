#!/usr/bin/env python3
"""Writes test/printable_calendar.vectors.json: what another program says about the days on a calendar.

    pip install holidays python-dateutil
    python util/printable_calendar/make_vectors.py

  holidays  public holidays of every country and region tools/printable_calendar.html offers, from the `holidays` package
  weeks     ISO 8601 week of 1 January, 4 January and 31 December for 1900-2200, from datetime
  easter    Easter Sunday for 1900-2200, from dateutil
  matariki  Matariki, set by the New Zealand parliament until 2052, from the `holidays` package

Run it after a new version of the package, then `npm run test:printcal`: a day the page and the package see differently is
printed, and is either a mistake of one of the two or belongs into EXPLAINED in the suite, with its reason. The package does
not know the days Switzerland's cantons keep apart, so Switzerland is left out here and held to a list in the suite.
"""
import json
import pathlib
from datetime import date

import holidays
from dateutil.easter import easter

AU = 'ACT NSW NT QLD SA TAS VIC WA'.split()
DE = 'BW BY BE BB HB HH HE MV NI NW RP SL SN ST SH TH'.split()
CA = 'AB BC MB NB NL NS NT NU ON PE QC SK YT'.split()
PLACES = {'GB': ['ENG', 'SCT', 'NIR'], 'AU': AU, 'DE': ['-', *DE], 'CA': ['-', *CA], 'FR': ['-', 'AM']}
ALONE = 'US IE NZ ZA AT BE NL LU ES PT IT DK SE NO FI PL CZ HU HR SI MX BR CO'.split()
YEARS = range(2026, 2037)

table = {}
for land in [*PLACES, *ALONE]:
    for place in PLACES.get(land, ['-']):
        more = {'categories': ('government',)} if (land, place) == ('CA', '-') else {}
        sub = None if place == '-' else {'AM': '57'}.get(place, place)
        table[f'{land}/{place}'] = [' '.join(sorted(f'{d:%m%d}' for d in holidays.country_holidays(land, subdiv=sub, years=y, **more) if d.year == y)) for y in YEARS]

out = {
    'made by': f'util/printable_calendar/make_vectors.py, holidays {holidays.__version__}',
    'from': YEARS[0],
    'holidays': table,
    'weeks': ' '.join(''.join(f'{date(y, m, d).isocalendar()[1]:02d}' for m, d in ((1, 1), (1, 4), (12, 31))) for y in range(1900, 2201)),
    'easter': ' '.join(f'{easter(y):%m%d}' for y in range(1900, 2201)),
    'matariki': ' '.join(f'{d:%m%d}' for y in range(2026, 2053) for d, n in holidays.country_holidays('NZ', years=y).items() if 'Matariki' in n),
}
path = pathlib.Path(__file__).resolve().parents[2] / 'test' / 'printable_calendar.vectors.json'
path.write_text(json.dumps(out, indent=1, ensure_ascii=False) + '\n', encoding='utf-8')
print(path, path.stat().st_size, 'bytes')

#!/usr/bin/env python3
"""Traces the outlines of tools/animal_size_comparison.html from PhyloPic, a few from Wikimedia Commons, and finds the line each is measured by.

    python util/animal_size/trace.py --lines                 after a change of a measure in animals.txt; no download
    python util/animal_size/trace.py "Red Panda"             trace one anew (its picture is named in outlines.json)
    python util/animal_size/trace.py "Aardvark" <uuid>       a new animal, or another picture for an old one
    python util/animal_size/trace.py "Utahraptor" copy.png   from Commons: a saved copy of the file named in COMMONS below, at least 500 px wide
    then: node util/animal_size/build.mjs && npm run test:animalsize

To add an animal: find its picture on https://www.phylopic.org/ (the uuid is in the address), standing or seen from the side, all
feet on the ground, the mouth shut; write its line in animals.txt; run the third form. --lines prints the size of each outline as it
comes out of its one measurement: compare it with what is published, a wrong picture shows there. Animals face left and lie level:
FLIP and TURN below. Many kinds have no picture on PhyloPic; Commons has size charts and old plates (their page there says author and
licence; COMMONS says where in the picture the animal is). Never take a related species instead. A picture under CC BY is credited on the page and in the saved picture; anything -NC, -ND or -SA is refused.

Needs: potrace (apt), pip install pillow numpy scipy scikit-image
"""
import io, json, os, re, subprocess, sys, tempfile, urllib.request
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter
from scipy import ndimage as nd

HERE = os.path.dirname(os.path.abspath(__file__))
ANIMALS, OUT = os.path.join(HERE, 'animals.txt'), os.path.join(HERE, 'outlines.json')
Image.MAX_IMAGE_PIXELS = None

FLIP = set(('Wolf,Walrus,Elephant Seal,Shrimp,Hippo,Camel,Grizzly Bear,Leopard,Jaguar,Cheetah,Gorilla,Chimpanzee,Horse,Zebra,Cow,Deer,Kangaroo,Sheep,Panda,Red Panda,Beaver,Meerkat,Hedgehog,Mouse,Rat,Frog,Snail,Ladybug,Ant,Cockroach,Fly,Scorpion,Ostrich,Swan,Peacock,Parrot,Turkey,Goose,Bluebird,Crocodile,Snake,Python,Dire Wolf,Moa,Elephant Bird,Sauropod,Giraffe,'
            'Snow Leopard,Lynx,Honey Badger,Baboon,Musk Ox,Tapir,Wombat,Tasmanian Devil,Lemur,River Otter,Ferret,Jackal,Fennec,Arctic Fox,Macaque,Giant Otter,Opossum,Tiger Shark,Bull Shark,Greenland Shark,Dugong,Megatherium,Harpy Eagle,Hercules Beetle,Yak,Great Dane,Piranha,Bowhead Whale,Barracuda,Nautilus,Horseshoe Crab,Raven,Peregrine Falcon,Toucan,Sparrow,Vulture,Barn Owl,Blue Jay,Woodpecker,Crane,Pigeon,Little Penguin,Black Caiman,Bullfrog,Poison Frog,Bed Bug,Albertosaurus,Yutyrannus,Styracosaurus,Anomalocaris,Kronosaurus,Deinotherium,Columbian Mammoth,Cave Lion,Cave Bear').split(','))
TURN = {'Anaconda': 90, 'Titanoboa': 90, 'Axolotl': -24, 'Crocodile': 19, 'Fin Whale': -3, 'Greenland Shark': -10, 'Piranha': -17, **dict.fromkeys(('Green Turtle,Leatherback Turtle,Beetle,Goliath Beetle,Cricket,Spider,Tarantula,Nile Crocodile,Praying Mantis,Centipede,Hornet,Termite,Tick,Bumblebee,'
        'Louse,Millipede,Stag Beetle,Huntsman Spider,Bullet Ant,Rhinoceros Beetle,Jaekelopterus,Trilobite').split(','), 90)}
# hair and rough edges smoothed, by a blur of this share of the length
SMOOTH = {'Giraffe': .004, 'Horse': .006, 'Hippo': .007, 'Camel': .006, 'Sunfish': .005, 'African Elephant': .004, 'Chimpanzee': .004, 'Beetle': .002, 'Goliath Beetle': .002, 'Tarantula': .002, 'Rooster': .002, 'Hedgehog': .002, 'Dire Wolf': .002, 'Moose': .002, 'Human': .0015,
          **dict.fromkeys('Donkey,Llama,Kiwi,Squirrel,Hyena,German Shepherd,Dog,Flea,Dodo,Wolf,Skunk,Emu'.split(','), .003)}
FAINT = {'Fly': 20, 'Meganeura': 30, 'Cockroach': 50, 'Cricket': 50, 'Bee': 40}                    # see-through wings and feelers count as well
CLOSE = {'Meganeura': .012, 'Fly': .006}                                                           # gaps between the veins of a wing
HOLES = {'Butterfly'}                                                                              # its pattern is kept
LARGEST = {'Sloth', 'Therizinosaurus', 'Hammerhead Shark', 'Lobster', 'Giant Salamander'}                              # without the branch, the scale bar, the label
CROP = {'Hamster': (0, 0, .79, 1), 'Therizinosaurus': (0, 0, 1, .985)}
ERASE = {'Budgie': [(-.1, .46), (.285, .472), (.30, .52), (.36, .56), (.41, .575), (.41, .60), (.30, .70), (.30, 1.1), (.90, 1.1), (.90, .70), (.755, .615), (.785, .56), (1.1, .5), (1.1, 1.2), (-.1, 1.2)],   # its perch
         'Mouse': [(.84, 1.1), (.84, .84), (1.1, .80), (1.1, 1.1)],                                 # the tip of its tail, which hung below its feet
         'African Elephant': [(-.1, .36), (.036, .36), (.036, .54), (-.1, .54)],                    # the tip of a tusk that looks like a horn on its trunk
         'Kangaroo': [(-.1, .592), (.083, .598), (.10, .66), (.112, .72), (.118, .752), (-.1, .78)]}  # the young one in its pouch
THIN = set(('Jellyfish,Shrimp,Cockroach,Ant,Mosquito,Spider,Cricket,Dragonfly,Meganeura,Tarantula,Diplodocus,Microbe,Japanese Spider Crab,Stingray,Praying Mantis,Stick Insect,Centipede,Tick,'
           'Black Widow,Huntsman Spider,Lion\'s Mane Jellyfish,Grasshopper,Wasp').split(','))
LONG = {'Human': 1500, 'Butterfly': 4200, 'Microbe': 2600}                                         # characters of path allowed, else 2100

# From Wikimedia Commons: the file, its author, its licence, the species, and the part of the picture the animal is in (left, top, right, bottom). There it is
# what the background, a colour that reaches in from the edge, leaves over; or, with a colour, what has that colour; or, with points around it, what lies between them.
# 'open': a gap that does not reach the edge stays a gap.
COMMONS = {
    'Utahraptor': ('Utahraptor size.png', 'PaleoNeolitic', 'CC0', 'Utahraptor ostrommaysi', (.6, .3, 1, .855), (222, 107, 77)),
    'Pachycephalosaurus': ('Pachycephalosaurus wyomingensis size chart.png', 'Megaraptor-The-Allo', 'CC0', 'Pachycephalosaurus wyomingensis', (.125, .28, .92, .81), (110, 78, 58)),
    'Deinosuchus': ('Deinosuchus skeletal.png', 'LiterallyMiguel', 'CC BY 4.0', 'Deinosuchus', (0, .531, 1, .935), None),
    'Megatherium': ('Megatherium size comparison.png', 'Renato Lopes', 'CC BY 4.0', 'Megatherium americanum', (0, 0, .885, 1), None),
    'Colossal Squid': ('Colossal squid size comparison.png', 'Middle East birds study', 'CC0', 'Mesonychoteuthis hamiltoni', (0, .4, 1, 1), None),
    'Fin Whale': ('Balaenoptera physalus size comparison for Wikipedia.png', 'ChrisTheWhaleKing & Frederique Lucas', 'CC0', 'Balaenoptera physalus', (.38, .52, 1, .72), None),
    'Atlas Moth': ('Attacus atlas ill.png', 'Pieter Cramer', 'public domain', 'Attacus atlas', None, None),
    'Sea Lion': ('640x427-california-sea-lion.png', 'NOAA Fisheries', 'public domain', 'Zalophus californianus', None, None),
    'Chihuahua': ('Chihuahua2 (PSF).jpg', 'Pearson Scott Foresman', 'public domain', 'Canis lupus familiaris', None, '''.205 .115 .215 .08 .25 .01 .262 .045 .262 .10 .27 .13
        .285 .11 .295 .08 .325 .075 .315 .10 .308 .15 .31 .23 .32 .28 .335 .345 .39 .352 .48 .34 .56 .315 .64 .30 .72 .315 .78 .345 .84 .375 .90 .385 .93 .365 .935 .32 .915 .28 .93 .275 .96 .30 .975 .34 .97 .40
        .945 .435 .90 .447 .85 .435 .815 .41 .83 .46 .825 .51 .805 .57 .79 .635 .815 .665 .845 .695 .838 .76 .835 .84 .835 .875 .79 .875 .755 .86 .765 .84 .795 .83 .795 .76 .79 .71 .75 .685 .705 .65 .685 .70 .685 .77
        .675 .797 .625 .80 .605 .785 .615 .765 .65 .745 .645 .69 .625 .64 .605 .60 .595 .56 .55 .595 .50 .64 .44 .67 .365 .69 .362 .75 .355 .83 .345 .90 .335 .955 .26 .957 .243 .945 .26 .92 .29 .90 .29 .80 .282 .72
        .262 .70 .258 .75 .257 .82 .265 .86 .25 .89 .21 .89 .17 .895 .135 .885 .145 .87 .195 .85 .205 .80 .195 .72 .18 .66 .165 .61 .145 .57 .135 .50 .13 .42 .135 .36 .125 .325 .08 .305 .03 .29 .02 .265 .03 .24
        .005 .22 .01 .20 .05 .19 .09 .165 .10 .145 .15 .135 .20 .13'''),
    'Harpy Eagle': ('Britannica Harpy.png', 'Butterworth and Heath', 'public domain', 'Harpia harpyja', None, '''.45 .032 .50 .025 .545 .03 .60 .045 .65 .022 .715 .012 .70 .028 .752 .03 .72 .062 .712 .09 .716 .13 .71 .16 .708 .20 .712 .245 .745 .265
        .765 .295 .776 .34 .772 .39 .765 .43 .752 .475 .728 .51 .70 .525 .675 .56 .64 .59 .615 .605 .618 .64 .60 .658 .578 .67 .545 .676 .535 .668 .56 .66 .565 .648 .545 .645 .522 .648 .545 .63 .54 .61 .505 .65
        .51 .69 .55 .705 .58 .73 .583 .762 .572 .762 .565 .742 .53 .732 .48 .735 .452 .745 .447 .79 .425 .775 .42 .745 .435 .72 .455 .70 .40 .73 .40 .80 .398 .90 .39 .975 .35 .99 .325 .985 .31 .96 .30 .90 .30 .80
        .27 .815 .235 .79 .21 .75 .195 .70 .195 .66 .21 .60 .225 .54 .25 .48 .28 .43 .32 .385 .365 .345 .42 .31 .47 .275 .505 .25 .52 .235 .512 .21 .50 .18 .505 .14 .50 .10 .505 .075 .48 .055'''),
    'Swordfish': ('FMIB 41858 Swordfish--Adult (Xiphias gladius Linnaeus).jpeg', 'Freshwater and Marine Image Bank', 'public domain', 'Xiphias gladius', None, '''.055 .475 .18 .462 .31 .457 .34 .435 .38 .385 .405 .35 .423 .335
        .435 .255 .45 .19 .475 .125 .505 .09 .508 .095 .485 .15 .475 .21 .478 .265 .488 .315 .50 .335 .55 .35 .61 .385 .66 .42 .70 .455 .715 .462 .722 .44 .73 .438 .727 .465 .757 .495 .78 .46 .80 .40 .83 .33 .86 .28
        .892 .272 .87 .31 .845 .37 .825 .44 .822 .51 .828 .58 .845 .66 .87 .735 .885 .755 .86 .765 .83 .74 .80 .67 .775 .59 .76 .555 .73 .57 .73 .595 .722 .60 .705 .585 .66 .605 .643 .61 .645 .67 .66 .73 .67 .745
        .65 .745 .625 .70 .61 .632 .56 .645 .51 .66 .465 .662 .46 .67 .475 .75 .495 .83 .51 .88 .49 .87 .465 .81 .445 .73 .43 .655 .40 .635 .35 .60 .32 .57 .30 .54 .33 .547 .36 .548 .335 .515 .312 .49 .20 .485'''),
    'Moray Eel': ('FMIB 42390 Gymnothorax flavimarginatus (Ruppell) Type of thalassopterus Jenkins.jpeg', 'Freshwater and Marine Image Bank', 'public domain', 'Gymnothorax flavimarginatus', None, '''.075 .375 .10 .34 .14 .30 .20 .272
        .27 .262 .30 .24 .36 .222 .45 .215 .52 .213 .62 .22 .70 .23 .76 .248 .81 .27 .85 .30 .885 .35 .91 .40 .93 .47 .937 .54 .935 .62 .92 .68 .90 .73 .87 .77 .84 .81 .80 .84 .74 .852 .68 .845 .60 .83 .50 .805
        .42 .79 .34 .783 .30 .765 .288 .735 .30 .71 .35 .68 .42 .645 .50 .625 .60 .617 .70 .62 .80 .62 .86 .61 .88 .58 .875 .54 .85 .50 .82 .475 .79 .465 .77 .448 .70 .445 .55 .45 .40 .452 .25 .455 .13 .452
        .09 .44 .077 .42 .08 .405 .145 .405 .14 .398 .085 .395'''),
    'Yak': ('Cambridge Natural History Mammalia Fig 168.jpg', 'The Cambridge Natural History', 'public domain', 'Bos grunniens', None, '''.63 .045 .67 .05 .70 .068 .715 .058 .73 .07 .77 .09 .80 .115 .825 .15 .845 .18 .855 .225 .85 .255
        .862 .28 .875 .25 .88 .215 .872 .18 .855 .148 .832 .125 .86 .138 .848 .098 .868 .12 .885 .165 .896 .195 .905 .19 .92 .19 .945 .21 .952 .24 .955 .30 .96 .37 .967 .43 .972 .46 .96 .485 .94 .49 .92 .475 .91 .455 .85 .455
        .83 .44 .78 .435 .745 .445 .72 .465 .715 .50 .70 .545 .69 .60 .675 .64 .655 .66 .65 .69 .652 .72 .67 .745 .69 .775 .688 .79 .66 .79 .637 .785 .625 .76 .62 .70 .605 .695 .60 .73 .607 .76 .625 .78 .633 .80 .625 .81
        .595 .805 .57 .80 .565 .765 .565 .70 .555 .65 .53 .635 .51 .62 .50 .66 .485 .705 .47 .74 .45 .76 .41 .755 .37 .735 .35 .70 .325 .665 .305 .625 .295 .60 .288 .64 .27 .68 .245 .70 .215 .70 .21 .735 .22 .77 .238 .80
        .243 .825 .235 .833 .205 .83 .195 .80 .17 .80 .148 .785 .143 .755 .133 .735 .135 .705 .12 .745 .09 .75 .06 .745 .045 .75 .035 .72 .04 .62 .033 .56 .04 .48 .045 .38 .06 .31 .10 .265 .125 .25 .155 .195 .18 .165
        .22 .16 .25 .137 .30 .128 .36 .135 .42 .142 .48 .135 .53 .115 .56 .09 .59 .06'''),
    'Great Dane': ('Great Dane (PSF).png', 'Pearson Scott Foresman', 'public domain', 'Canis familiaris', None, '''.80 .018 .795 .05 .77 .09 .757 .115 .725 .145 .70 .18 .675 .225 .655 .275 .64 .30 .60 .325 .575 .342 .50 .347 .40 .348
        .34 .355 .28 .38 .24 .40 .205 .43 .185 .46 .165 .55 .145 .64 .115 .70 .08 .73 .03 .738 .03 .752 .06 .757 .10 .745 .145 .70 .165 .65 .174 .62 .172 .70 .15 .755 .12 .795 .088 .82 .095 .86 .093 .92 .085 .945 .095 .975
        .115 .982 .163 .977 .16 .955 .14 .93 .135 .87 .145 .835 .152 .87 .155 .92 .17 .935 .20 .94 .213 .935 .21 .905 .195 .895 .175 .89 .17 .85 .18 .80 .22 .755 .25 .70 .28 .655 .295 .62 .32 .58 .345 .56 .36 .55 .42 .548
        .48 .553 .53 .585 .58 .61 .65 .632 .665 .66 .66 .70 .668 .78 .672 .85 .668 .885 .678 .90 .682 .93 .70 .945 .73 .96 .755 .963 .78 .955 .77 .92 .745 .91 .722 .88 .725 .82 .728 .72 .737 .61 .755 .58 .77 .535 .782 .49
        .778 .42 .78 .34 .79 .285 .805 .255 .825 .247 .845 .26 .865 .28 .885 .278 .91 .283 .93 .27 .94 .245 .957 .222 .945 .205 .91 .18 .88 .165 .877 .145 .85 .115 .83 .098 .835 .06 .828 .025 .818 .015 .82 .045 .814 .075
        .811 .045'''),
    'Piranha': ('Serrasalmus nattereri.jpg', 'Ltshears', 'public domain', 'Pygocentrus nattereri', None, '''.922 .72 .93 .752 .905 .772 .93 .785 .92 .81 .89 .83 .84 .85 .80 .865 .75 .875 .70 .88 .65 .87 .60 .855 .55 .838 .51 .825 .455 .845 .48 .815
        .44 .79 .40 .77 .38 .765 .365 .79 .335 .82 .30 .83 .285 .825 .29 .78 .275 .72 .265 .65 .262 .58 .262 .52 .25 .485 .235 .468 .20 .465 .15 .49 .10 .505 .03 .512 .06 .465 .10 .40 .14 .36 .15 .33 .17 .30 .185 .265 .20 .20
        .22 .18 .24 .115 .248 .12 .265 .18 .272 .23 .27 .30 .285 .355 .30 .372 .305 .34 .325 .325 .34 .335 .35 .35 .365 .362 .40 .372 .38 .34 .39 .31 .41 .28 .45 .24 .49 .22 .53 .205 .545 .225 .55 .25 .565 .265 .575 .30
        .58 .325 .578 .345 .61 .345 .65 .36 .70 .385 .75 .42 .80 .46 .85 .52 .89 .58 .915 .65'''),
    'Hercules Beetle': ('Dynastes hercules by Drury 1777.jpg', 'Dru Drury', 'public domain', 'Dynastes hercules', None, 'open'),
}


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'silhouette-check/1.0'}), timeout=60).read()


def picture(uuid):
    """The PhyloPic image and what its licence asks for."""
    links = json.loads(get(f'https://api.phylopic.org/images/{uuid}'))
    attribution, links = links.get('attribution'), links['_links']
    lic = links['license']['href']
    if re.search(r'-(nc|nd|sa)', lic): sys.exit(f'{uuid}: {lic} cannot be used here')
    im = Image.open(io.BytesIO(get(links['rasterFiles'][0]['href']))).convert('RGBA')
    im.thumbnail((2048, 2048))
    return im, dict(phylopic=uuid, by=attribution or links['contributor']['title'], licence='CC BY ' + lic.split('/by/')[1].split('/')[0] if '/by/' in lic else 'CC0' if 'zero' in lic else 'public domain', taxon=links['self']['title'])


def commons(id, copy):
    """The animal out of a saved copy of the file on Commons, and what its licence asks for."""
    name, by, licence, taxon, part, how = COMMONS[id]
    im = Image.open(copy).convert('RGBA'); w, h = im.size
    if part: im = im.crop((round(part[0] * w), round(part[1] * h), round(part[2] * w), round(part[3] * h))); w, h = im.size
    white = Image.new('RGBA', im.size, 'white'); white.alpha_composite(im); a = np.asarray(white)[..., :3].astype(int)
    if isinstance(how, str) and how != 'open':
        n = [float(v) for v in how.split()]; m = Image.new('L', (w * 4, h * 4), 0); ImageDraw.Draw(m).polygon([(x * w * 4, y * h * 4) for x, y in zip(n[::2], n[1::2])], fill=255)
        im = m; m = np.asarray(m) > 127
    else:
        if how == 'open': m = a.min(-1) < 215
        elif how: m = np.abs(a - how).sum(-1) < 60
        else:
            back = np.pad(a.min(-1) > 236, 1, constant_values=True); lb, _ = nd.label(back); m = (lb != lb[0, 0])[1:-1, 1:-1]
        m = nd.binary_fill_holes(nd.binary_closing(np.pad(m, 4), iterations=2))[4:-4, 4:-4] if isinstance(how, tuple) else m if how else nd.binary_fill_holes(m)
        if how == 'open': gap, n = nd.label(~m); size = nd.sum(~m, gap, range(n + 1)); m = m | (size[gap] < .03 * m.sum())
        lb, n = nd.label(m); m = lb == 1 + int(np.argmax(nd.sum(m, lb, range(1, n + 1))))
    out = Image.new('RGBA', im.size, 'black'); out.putalpha(Image.fromarray((m * 255).astype('uint8')))
    return out, dict(commons=name, by=by, licence=licence, taxon=taxon)


def box(m):
    return m.crop(m.point(lambda v: 255 * (v > 127)).getbbox())


def silhouette(id, im):
    """Black on white, facing left, lying level, without what does not belong to the animal."""
    small = max(im.size) < 1000
    if small:
        g = 1500 / max(im.size)
        im = im.resize((round(im.width * g), round(im.height * g)), Image.BICUBIC).filter(ImageFilter.GaussianBlur(g * .55))
    a = np.asarray(im)
    m = a[..., 3].astype(int) > FAINT.get(id, 110)
    if id in HOLES: m &= a[..., :3].mean(-1) < 150
    m = Image.fromarray((m * 255).astype('uint8'))
    if id in FLIP: m = m.transpose(Image.FLIP_LEFT_RIGHT)
    if id in TURN: m = m.rotate(TURN[id], expand=True, resample=Image.BICUBIC)
    m = box(m)
    if id in CROP: w, h = m.size; l, t, r, b = CROP[id]; m = box(m.crop((int(l * w), int(t * h), int(r * w), int(b * h))))
    if id in ERASE: w, h = m.size; m = m.copy(); ImageDraw.Draw(m).polygon([(x * w, y * h) for x, y in ERASE[id]], fill=0); m = box(m)
    if id in CLOSE:
        r = int(CLOSE[id] * max(m.size)); y, x = np.ogrid[-r:r + 1, -r:r + 1]
        m = box(Image.fromarray((nd.binary_fill_holes(nd.binary_closing(np.pad(np.asarray(m) > 127, r * 2), x * x + y * y <= r * r)) * 255).astype('uint8')))
    if id in SMOOTH and not small:
        p = 8; w, h = m.size; q = Image.new('L', (w + 2 * p, h + 2 * p), 0); q.paste(m, (p, p))
        m = box(q.filter(ImageFilter.GaussianBlur(SMOOTH[id] * max(w, h))).point(lambda v: 255 * (v > 118)))
    if id in LARGEST:
        a = np.asarray(m) > 127; lb, n = nd.label(a)
        m = box(Image.fromarray(((lb == 1 + int(np.argmax(nd.sum(a, lb, range(1, n + 1))))) * 255).astype('uint8')))
    return m


def path(id, m, sizes=((900, .8), (760, 1.0), (640, 1.0), (540, 1.1), (460, 1.2), (400, 1.2), (340, 1.2), (290, 1.2), (240, 1.2))):
    """potrace, then whole numbers in a box whose longer side is the first of the sizes that gives a short enough path."""
    for side, tol in sizes:
        f = side / max(m.size); w, h = max(2, round(m.width * f)) * 2, max(2, round(m.height * f)) * 2
        s = (m.filter(ImageFilter.GaussianBlur(.45 / f)) if f < 1 else m).resize((w, h), Image.LANCZOS)
        pad = Image.new('L', (w + 4, h + 4), 0); pad.paste(s, (2, 2))
        with tempfile.TemporaryDirectory() as tmp:
            pbm = os.path.join(tmp, 'a.pbm'); pad.point(lambda v: 0 if v > (104 if id in THIN else 124) else 255).convert('1').save(pbm)
            svg = subprocess.run(['potrace', '-s', '-a', '1.2', '-O', str(tol * 2), '-t', '30', '-o', '-', pbm], capture_output=True, text=True, check=True).stdout
        d, k = whole(svg, side / max(w, h), side, id in HOLES), side / max(w, h)
        if len(d) <= LONG.get(id, 2100): break
    return snug(dict(w=round(w * k), h=round(h * k), d=d))


def whole(svg, k, side, holes):
    tx, ty, sx, sy = map(float, re.search(r'translate\(([\d.]+),([\d.]+)\) scale\(([\d.-]+),([\d.-]+)\)', svg).groups())
    q = lambda p: (round((tx + sx * p[0] - 2) * k), round((ty + sy * p[1] - 2) * k))
    subs = []
    for d in re.findall(r'<path d="([^"]+)"', svg):
        tk = re.findall(r'[MmLlCcZz]|-?\d+', d); i = 0; c = (0, 0); cmd = None
        while i < len(tk):
            if tk[i].isalpha(): cmd = tk[i]; i += 1
            if cmd in 'Zz': subs[-1].append(('z', [])); c = start; continue
            pts = []
            for _ in range(3 if cmd in 'Cc' else 1):
                p = (int(tk[i]), int(tk[i + 1])); i += 2; pts.append((c[0] + p[0], c[1] + p[1]) if cmd.islower() else p)
            c = pts[-1]; Q = [q(p) for p in pts]
            if cmd in 'Mm': start = c; last = Q[0]; subs.append([('M', list(last))]); cmd = 'l' if cmd == 'm' else 'L'; continue
            if len({last, *Q}) == 1: continue
            nums = []; origin = last
            for p in Q: nums += [p[0] - origin[0], p[1] - origin[1]]
            subs[-1].append((cmd.lower(), nums)); last = Q[-1]
    def area(sub):
        x, y = x0, y0 = sub[0][1]; a = 0
        for _, r in sub[1:]:
            if r: a += x * (y + r[-1]) - (x + r[-2]) * y; x += r[-2]; y += r[-1]
        return (a + x * y0 - x0 * y) / 2
    big = max(map(area, subs), key=abs); out = last = ''
    for sub in subs:
        a = area(sub)
        if abs(a) < side * side * .00006 or (a * big < 0 and not holes and abs(a) < abs(big) * .004): continue
        for c, nums in sub:
            t = '' if c == last and c not in 'Mz' else c
            for n in nums: t += str(n) if n < 0 or (t and not t[-1].isdigit()) else ' ' + str(n)
            out += t; last = c
    return out


def flat(d, n=8):
    subs = []; tk = re.findall(r'[A-Za-z]|-?\d+', d); i = 0; x = y = 0
    while i < len(tk):
        if tk[i].isalpha(): cmd = tk[i]; i += 1
        if cmd == 'z': x, y = subs[-1][0]; continue
        if cmd == 'M': x, y = float(tk[i]), float(tk[i + 1]); i += 2; subs.append([(x, y)]); cmd = 'l'
        elif cmd == 'l': x += float(tk[i]); y += float(tk[i + 1]); i += 2; subs[-1].append((x, y))
        else:
            a = [float(v) for v in tk[i:i + 6]]; i += 6; P = [(x, y), (x + a[0], y + a[1]), (x + a[2], y + a[3]), (x + a[4], y + a[5])]
            for t in (k / n for k in range(1, n + 1)): u = 1 - t; subs[-1].append(tuple(u ** 3 * P[0][j] + 3 * u * u * t * P[1][j] + 3 * u * t * t * P[2][j] + t ** 3 * P[3][j] for j in (0, 1)))
            x, y = P[3]
    return subs


def snug(p):
    """A feeler lost in tracing leaves an empty margin: back into a box that fits."""
    q = np.array([c for s in flat(p['d']) for c in s]); (x0, y0), (x1, y1) = q.min(0), q.max(0)
    if max(x0, p['w'] - x1, y0, p['h'] - y1) < 8: return p
    dx, dy = round(x0), round(y0)
    move = lambda m: f"M{int(m[1]) - dx}{'' if int(m[2]) < dy else ' '}{int(m[2]) - dy}"
    return dict(d=re.sub(r'M(-?\d+) ?(-?\d+)', move, p['d']), w=round(x1) - dx, h=round(y1) - dy)


def mask(p, s=1.0, pad=0):
    size = (int(p['w'] * s) + 2 * pad + 1, int(p['h'] * s) + 2 * pad + 1); m = Image.new('L', size, 0)
    for sub in flat(p['d']):
        if len(sub) > 2: l = Image.new('L', size, 0); ImageDraw.Draw(l).polygon([(x * s + pad, y * s + pad) for x, y in sub], fill=255); m = ImageChops.difference(m, l)
    return m


def bow(a, c, b, n=16):
    return [tuple((1 - t) ** 2 * a[j] + 2 * t * (1 - t) * c[j] + t * t * b[j] for j in (0, 1)) for t in [k / n for k in range(n + 1)]]


def canvas(p, s, pad):
    m = mask(p, s, pad); return m, ImageDraw.Draw(m), lambda x, y: (pad + x * p['w'] * s, pad + y * p['h'] * s)


def whale(p):
    """The picture has no flipper: 3 m of one, hanging back."""
    m, d, f = canvas(p, 2, 300)
    d.polygon([f(*q) for q in bow((.225, .85), (.27, 1.16), (.345, 1.40)) + bow((.345, 1.40), (.325, 1.12), (.285, .9))], fill=255)
    return path('Blue Whale', box(m), ((900, .8),))


def unicorn(horse):
    m, d, f = canvas(horse, 3, 500)
    d.polygon([f(.077, .10), f(.099, .066), f(-.012, -.165)], fill=255)
    return path('Unicorn', box(m), ((700, .8),))


def dragon(b):
    """A Brachiosaurus with wings, horns, a crest and a spade at the end of its tail."""
    m, d, f = canvas(b, 2.4, 1300)
    def wing(S, W, tips, R, bend=.34):
        pts = bow(S, ((S[0] + W[0]) / 2 - .02, (S[1] + W[1]) / 2 + .06), W, 14) + bow(W, ((W[0] + tips[0][0]) / 2, min(W[1], tips[0][1]) - .03), tips[0], 14)
        for a, c in zip(tips, tips[1:] + [R]): x, y = (a[0] + c[0]) / 2, (a[1] + c[1]) / 2; pts += bow(a, (x + (W[0] - x) * bend, y + (W[1] - y) * bend), c, 14)
        d.polygon([f(*p) for p in pts], fill=255); d.polygon([f(W[0] - .012, W[1] + .02), f(W[0] + .012, W[1]), f(W[0] - .022, W[1] - .07)], fill=255)
    wing((.31, .56), (.355, .02), [(.63, -.33), (.70, -.02), (.68, .23)], (.50, .60))
    wing((.285, .56), (.265, .05), [(.40, -.40), (.52, -.16), (.52, .1)], (.42, .56))
    for q in ([(.045, .005), (.075, .025), (.135, -.075)], [(.025, .004), (.052, 0), (.10, -.10)], [(.975, .865), (.985, .80), (1.075, .905), (.955, .955), (.985, .895)]): d.polygon([f(*p) for p in q], fill=255)
    body = np.asarray(mask(b, 2.4, 1300)) > 127
    for x in (.07 + i * .034 for i in range(24)):
        c = int(f(x, 0)[0]); ys = np.nonzero(body[:, c])[0]
        if len(ys) and not .27 < x < .52: k, y = 1 if x < .3 else .8 * (1 - (x - .3) * .9), ys[0]; d.polygon([(c - 18, y + 14), (c + 22, y + 22), (c + 26 * k + 6, y - 30 * k)], fill=255)
    return path('Dragon', box(m), ((900, .8),))


def line(id, measure, p):
    """The measured line on the outline: its length in units of the path (u) and its points as shares of the box."""
    how, w, h = measure.split('=')[0], p['w'], p['h']; t, n = how[0], [float(x) for x in re.findall(r'\d*\.?\d+', how[1:].replace('-', ' '))]
    if t == 'W': return w, [(0, .5), (1, .5)]
    if t == 'H': return h, [(.5, 0), (.5, 1)]
    if t == 'X': return (n[1] - n[0]) * w, [(n[0], .5), (n[1], .5)]
    if t == 'Y': return (n[1] - n[0]) * h, [(.5, n[0]), (.5, n[1])]
    if t == 'S':
        X = n[0] * w; top = min(a[1] + (b[1] - a[1]) * (X - a[0]) / (b[0] - a[0]) for s in flat(p['d']) for a, b in zip(s, s[1:] + s[:1]) if (a[0] - X) * (b[0] - X) <= 0 and a[0] != b[0])
        return h - top, [(n[0], top / h), (n[0], 1)]
    A, B = (n[0] * w, n[1] * h), (n[2] * w, n[3] * h)
    if t == 'L': return float(np.hypot(A[0] - B[0], A[1] - B[1])), [(n[0], n[1]), (n[2], n[3])]
    if t != 'P': sys.exit(f'{id}: measure {measure}')
    # P: along the middle of the body
    from skimage.graph import route_through_array
    from skimage.morphology import skeletonize
    s = 1000 / max(w, h); m = np.asarray(mask(p, s, 4)) > 127; bone = skeletonize(m); ys, xs = np.nonzero(bone)
    near = lambda q: min(zip(ys, xs), key=lambda c: (c[1] - 4 - q[0] * s) ** 2 + (c[0] - 4 - q[1] * s) ** 2)
    way = np.array(route_through_array(np.where(bone, 1, np.where(m, 40, 1e6)), near(A), near(B), fully_connected=True, geometric=True)[0], float)
    q = np.vstack([[A[1] * s + 4, A[0] * s + 4], nd.uniform_filter1d(way, 25, axis=0)[::12], [B[1] * s + 4, B[0] * s + 4]])
    return float(np.hypot(*np.diff(q, axis=0).T).sum()) / s, [((x - 4) / s / w, (y - 4) / s / h) for y, x in q]


def main(args):
    rows = [[c.strip() for c in l.rstrip('\n').split(' | ')] for l in open(ANIMALS, encoding='utf-8') if l.strip() and l[0] != '#']
    out = json.load(open(OUT, encoding='utf-8')) if os.path.exists(OUT) else {}
    if not args: sys.exit(__doc__)
    if args[0] != '--lines':
        id = args[0]
        if id not in [r[0] for r in rows]: sys.exit(f'{id}: write its line in animals.txt first')
        if id in ('Unicorn', 'Dragon'): out[id] = dict(composed=out[id]['composed'], **(unicorn(out['Horse']) if id == 'Unicorn' else dragon(out['Sauropod'])))
        else:
            im, meta = commons(id, args[1]) if id in COMMONS else picture(args[1] if len(args) > 1 else out[id]['phylopic']); p = path(id, silhouette(id, im))
            out[id] = {**meta, **(whale(p) if id == 'Blue Whale' else p)}
    final = {}
    for id, _, _, _, measure, *_ in rows:
        o = out[id]; u, pts = line(id, measure, o); m = float(measure.split('=')[1]) / u
        final[id] = {'w': o['w'], 'h': o['h'], 'u': round(u, 1), 'line': [[round(x, 3), round(y, 3)] for x, y in pts], **{k: o[k] for k in ('phylopic', 'commons', 'by', 'licence', 'taxon', 'composed') if k in o}, 'd': o['d']}
        if args[0] in ('--lines', id): print(f"{id}: {measure} makes it {o['w'] * m:.3g} x {o['h'] * m:.3g} m")
    with open(OUT, 'w', encoding='utf-8') as f: f.write('{\n' + ',\n'.join(json.dumps(k) + ': ' + json.dumps(v, separators=(',', ':'), ensure_ascii=False) for k, v in final.items()) + '\n}\n')


if __name__ == '__main__': main(sys.argv[1:])

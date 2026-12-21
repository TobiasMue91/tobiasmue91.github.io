"""Builds test/mojibake_fixer.vectors.json, the test vectors for tools/mojibake_fixer.html.

Every garbled string in it is garbled by CPython's own codecs, so the page's tables are checked against an
implementation that was not written for this site:

  legit    text in 30-odd languages and scripts, plus shapes that fool mojibake detectors, which must come back unchanged
  bridge   each corpus line as UTF-8 bytes read through one of eleven single-byte tables (the commonest mojibake)
  double   the same read through Windows-1252 twice and three times, and through Windows-1251 then Windows-1252
  remap    whole texts written in one single-byte table and read through another (Ïðèâåò, рТЙЧЕФ, Za¿ó³æ)
  c1       Windows-1252 text read as Latin-1, so its curly quotes became C1 control characters
  ftfy     optional: the real-world cases from ftfy's test suite (Apache-2.0, (c) Robyn Speer), with ftfy's expected
           output; pass the path to ftfy's tests/test_cases.json as the second argument to include them
           (pip download ftfy --no-binary :all: --no-deps, then unpack).

    python util/mojibake_fixer/make_vectors.py test/mojibake_fixer.vectors.json [path/to/ftfy/tests/test_cases.json]
"""
import json
import sys

CORPUS = {
    'en': ["It’s a “quoted” word — and an ellipsis…", "Price: £5, €10 or ¥300 • 20 °C", "Smart quotes ‘like this’ and a dash – here."],
    'fr': ["L’été dernier, à Paris, nous avons mangé des crêpes déjà froides.", "Où est la bibliothèque ? Voilà, c’est ça !", "Noël approche : œuvre, cœur, naïveté, façade."],
    'de': ["Grüße aus München! Die Straße ist schön.", "Äpfel, Öl und Übermut kosten 3,50 €.", "Fußgängerübergänge sind gefährlich."],
    'es': ["¿Dónde está el niño? ¡Qué año tan extraño!", "La señora pidió una canción en español."],
    'pt': ["A educação é a base da nação, não é?", "Coração, informação e às vezes ações."],
    'it': ["Perché la città è così bella? Più tardi.", "Caffè, però già lì."],
    'nl': ["Één café, twee ideeën, drie geïnteresseerden."],
    'sv': ["Räksmörgås och blåbär på ön."],
    'da': ["Rødgrød med fløde, æble og ål."],
    'is': ["Þjóðin og ævintýrið í Reykjavík."],
    'pl': ["Zażółć gęślą jaźń. Łódź jest piękna.", "Proszę, dziękuję, przepraszam — śnieg w grudniu."],
    'cs': ["Příliš žluťoučký kůň úpěl ďábelské ódy.", "Čeština a slovenčina jsou si blízké."],
    'hu': ["Árvíztűrő tükörfúrógép és őszibarack."],
    'ro': ["Știință, țară și învățământ în România."],
    'tr': ["İstanbul’da ağır şehir hayatı, çok güzel öğrenci.", "Şişli ve Üsküdar arasında ığdır."],
    'lt': ["Šiaip įdomu, kaip įsivaizduoji. Visų pirma."],
    'lv': ["Šveices baņķieri gaida konkrētus investīciju projektus."],
    'ru': ["Привет, как дела? Всё хорошо, спасибо.", "Мы долго говорили о погоде, работе и новых книгах.", "Москва — столица России."],
    'uk': ["Їжак з’їв ґудзик і щастя в Україні."],
    'bg': ["Българският език е красив и богат."],
    'sr': ["Ћирилица и ђак, џеп и љубав."],
    'el': ["Καλημέρα κόσμε, τι κάνεις σήμερα;", "Ελληνικά γράμματα: αβγδεζηθ."],
    'he': ["שלום עולם, מה שלומך?"],
    'ar': ["مرحبا بالعالم، كيف حالك؟"],
    'zh': ["中文测试，你好世界。", "我们今天去北京吃烤鸭。"],
    'ja': ["こんにちは、世界。日本語のテキストです。", "カタカナとひらがな、漢字。"],
    'ko': ["안녕하세요, 세계. 한국어입니다."],
    'th': ["ภาษาไทยเป็นภาษาที่สวยงาม"],
    'hi': ["नमस्ते दुनिया, आप कैसे हैं?"],
    'vi': ["Tiếng Việt có nhiều dấu thanh: mới, nhất, được."],
    'emoji': ["Party time 🎉😀👍 and ❤️ hearts", "Weather: ☀️ 🌧️ ⛄ — 100% ✓"],
    'math': ["x² + y³ = z½ · π ≈ 3.14 ± 0.01 × 2 ÷ 4", "√2 ≠ ∞, ∑ and ∫ and ≤ ≥"],
    'symbols': ["© 2024 Brand™ ® — § 12 ¶ 3", "→ ← ↑ ↓ ★ ☆ ♫ ♥ ✔ ✘"],
}

# Correct text that looks like mojibake to a careless detector: every one of these fooled a draft of the page.
LEGIT_EXTRA = [
    "NESTLÉ® requiere personal", "Offering 5×£35 pin ups", "ESSE CARA AI QUEM É¿", "!YO SÉ¡", "a radius of 10 Å—",
    "AHÅ™, the new sofa", "NICIODATĂ™", "(-1/2)! = √π", "├┤a┼┐a┼┐a", "2012—∞", "Join ZZAJÉ’s list",
    "There are a lot of Ã’s in mojibake text", "Straße» und «Gasse»", "MISUT\u00a0AJIKKO", "OK??:(   `¬´    ):", "Ō¬o",
    "Connect with Āø on Facebook", "iPhone USB-C 3×4 x²", "SÃO PAULO e IRMÃ", "", " ", "\n\n", "plain ascii only",
    "tab\tand\r\nnewlines", "\ufffd already lost \ufffd", "Ünïcödé façade résumé naïve coöperate", "ÀÉÎÕÜ àéîõü",
    "Ça va? À bientôt. É verdade.", "日本 中国 한국", "100 µm, 5 mΩ, 3 Å", "МОСКВА — СТОЛИЦА РОССИИ",
    "Съешь же ещё этих мягких французских булок, да выпей чаю.",
]

BRIDGES = ['cp1252', 'cp1250', 'cp1251', 'mac_roman', 'iso8859_2', 'cp1257', 'cp1254', 'cp1253', 'cp437', 'cp866', 'koi8_r']
REMAPS = [('ru', 'cp1251', 'cp1252'), ('uk', 'cp1251', 'cp1252'), ('bg', 'cp1251', 'cp1252'), ('pl', 'cp1250', 'cp1252'),
          ('cs', 'cp1250', 'cp1252'), ('el', 'cp1253', 'cp1252'), ('ru', 'koi8_r', 'cp1251'), ('ru', 'cp866', 'cp1251'),
          ('ru', 'cp1251', 'koi8_r'), ('ru', 'koi8_r', 'cp1252')]

# More prose for the code-page swaps alone: a whole message in cp1251 read as cp1252 also holds a few byte runs that
# another table can read as UTF-8, and a short set of vectors once missed that.
REMAP_EXTRA = {
    'ru': ["Привет! Встреча перенесена на пятницу, в 15:00. Пожалуйста, подтвердите.",
           "Добрый день! Счёт № 1234 оплачен, товар будет отправлен завтра.",
           "Уважаемые коллеги, отчёт за третий квартал во вложении.",
           "Съешь же ещё этих мягких французских булок, да выпей чаю."],
    'uk': ["Доброго ранку! Зустріч відбудеться в четвер о дев’ятій."],
    'bg': ["Здравейте, изпращам ви договора за подпис до петък."],
    'el': ["Γεια σας, η συνάντηση μεταφέρθηκε για την Παρασκευή στις 3."],
}

def sloppy_decode(data, enc):
    """Decode like a browser does: a byte the table has no character for becomes the C1 control of the same number."""
    out = []
    for x in data:
        try:
            out.append(bytes([x]).decode(enc))
        except UnicodeDecodeError:
            out.append(chr(x))
    return ''.join(out)


def as_1252(text):
    return sloppy_decode(text.encode('utf-8'), 'cp1252')


def main(out_path, ftfy_path=None):
    vec = {'legit': [t for ts in CORPUS.values() for t in ts] + LEGIT_EXTRA, 'bridge': [], 'double': [], 'remap': [], 'c1': []}
    for lang, texts in CORPUS.items():
        for t in texts:
            for enc in BRIDGES:
                vec['bridge'].append({'lang': lang, 'enc': enc, 'in': sloppy_decode(t.encode('utf-8'), enc), 'want': t})
            twice = as_1252(as_1252(t))
            vec['double'].append({'lang': lang, 'steps': 2, 'in': twice, 'want': t})
            vec['double'].append({'lang': lang, 'steps': 3, 'in': as_1252(twice), 'want': t})
            vec['double'].append({'lang': lang, 'steps': 2, 'note': 'cp1251 then cp1252',
                                  'in': as_1252(sloppy_decode(t.encode('utf-8'), 'cp1251')), 'want': t})
    for lang, written, read in REMAPS:
        for t in CORPUS[lang] + REMAP_EXTRA.get(lang, []):
            try:
                data = t.encode(written)
            except UnicodeEncodeError:
                continue
            vec['remap'].append({'lang': lang, 'from': written, 'to': read, 'in': sloppy_decode(data, read), 'want': t})
    for lang in ['en', 'fr']:
        for t in CORPUS[lang]:
            vec['c1'].append({'lang': lang, 'in': t.encode('cp1252').decode('latin-1'), 'want': t})
    if ftfy_path:
        cases = json.load(open(ftfy_path, encoding='utf-8'))
        vec['ftfy'] = [{'label': c['label'], 'in': c['original'], 'want': c.get('fixed-encoding', c['fixed']),
                        'ftfyExpects': c['expect']} for c in cases]
    json.dump(vec, open(out_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    print({k: len(v) for k, v in vec.items()})


if __name__ == '__main__':
    main(*sys.argv[1:])

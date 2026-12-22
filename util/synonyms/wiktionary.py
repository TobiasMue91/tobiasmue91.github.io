"""Step 1 of the Synonym Finder data: cut the English Wiktionary (3 GB of JSON lines, extracted by
kaikki.org) down to what build.py needs, one line per entry:
    [word, part of speech, synonyms, antonyms, [[gloss, tags, synonyms, antonyms], ...], [[form, tags], ...]]

    curl -s --compressed https://kaikki.org/dictionary/English/kaikki.org-dictionary-English.jsonl \
      | python util/synonyms/wiktionary.py kai.jsonl
"""
import sys,json

KEEP={'past','participle','present','third-person','singular','plural','comparative','superlative','gerund'}
out=open(sys.argv[1],'w')
def L(x): return [[s.get('word'),s.get('sense',''),s.get('tags',[]),s.get('source','')] for s in x]
for l in sys.stdin.buffer:
    try: d=json.loads(l)
    except Exception: continue
    w,p=d.get('word'),d.get('pos')
    if p not in('noun','verb','adj','adv','intj','phrase','prep_phrase','prep','conj','pron','det','particle'): continue
    ss=[]
    for s in d.get('senses',[]):
        t=s.get('tags',[])
        ss.append([(s.get('glosses') or [''])[-1][:160],[x for x in t],L(s.get('synonyms',[])),[x.get('word') for x in s.get('antonyms',[])]])
    if ss and all('form-of' in s[1] for s in ss): continue
    forms=[[f['form'],f.get('tags',[])] for f in d.get('forms',[]) if f.get('form') and set(f.get('tags',[]))&KEEP and ' ' not in f['form'].replace(w,'')][:12]
    out.write(json.dumps([w,p,L(d.get('synonyms',[])),[x.get('word') for x in d.get('antonyms',[])],ss,forms],ensure_ascii=False)+'\n')
out.close()

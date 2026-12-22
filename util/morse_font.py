# Builds the font "Morse Tape" that tools/morse_code_translator.html embeds: . - / space, and the round pair (bullet, minus).
# A dot is 1 unit wide, a dash 3, 1 between signs, 3 between letters, so Morse stays readable as plain text.
#   pip install fonttools brotli; python util/morse_font.py out.woff2   then put its base64 into the page's @font-face
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
import sys
U=172; K=0.5523
def pill(x,w,y,U=U):
    from fontTools.pens.cu2quPen import Cu2QuPen
    g=TTGlyphPen(None); p=Cu2QuPen(g,1,reverse_direction=True); r=U/2; c=r*K; x0,x1=x+r,x+w-r
    p.moveTo((x0,y-r)); 
    if x1>x0: p.lineTo((x1,y-r))
    p.curveTo((x1+c,y-r),(x1+r,y-c),(x1+r,y)); p.curveTo((x1+r,y+c),(x1+c,y+r),(x1,y+r))
    if x1>x0: p.lineTo((x0,y+r))
    p.curveTo((x0-c,y+r),(x0-r,y+c),(x0-r,y)); p.curveTo((x0-r,y-c),(x0-c,y-r),(x0,y-r)); p.closePath(); return g.glyph()
def slash():
    p=TTGlyphPen(None); p.moveTo((60,-90)); p.lineTo((330,720)); p.lineTo((410,720)); p.lineTo((140,-90)); p.closePath(); return p.glyph()
e=TTGlyphPen(None).glyph(); M=300
G={'.notdef':(e,500),'space':(e,2*U),'period':(pill(U/2,U,M),2*U),'hyphen':(pill(U/2,3*U,M),4*U),'slash':(slash(),470),'bullet':(pill(U*.3,U*1.4,M,U*1.4),2*U),'minus':(pill(U/2,3*U,M),4*U)}
fb=FontBuilder(1000,isTTF=True); fb.setupGlyphOrder(list(G)); fb.setupCharacterMap({32:'space',0xa0:'space',46:'period',45:'hyphen',47:'slash',0x2022:'bullet',0x2212:'minus',**dict.fromkeys((0xb7,0x2027,0x2219,0x22c5),'period'),**dict.fromkeys((0x2010,0x2011,0x2012,0x2013),'hyphen')})
fb.setupGlyf({k:v[0] for k,v in G.items()}); t=fb.font['glyf']; fb.setupHorizontalMetrics({k:(int(v[1]),getattr(t[k],'xMin',0) or 0) for k,v in G.items()})
fb.setupHorizontalHeader(ascent=930,descent=-260); fb.setupNameTable({'familyName':'Morse Tape','styleName':'Regular'}); fb.setupOS2(sTypoAscender=930,sTypoDescender=-260,usWinAscent=930,usWinDescent=260); fb.setupPost()
fb.font.flavor='woff2'; fb.save(sys.argv[1])

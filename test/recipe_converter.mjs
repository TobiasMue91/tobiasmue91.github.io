// npm run test:recipe_converter — Node 20+, no browser or server.
// Checks the DOM-free core of tools/recipe_converter.html: reading amounts as people paste them, scaling,
// measures a cook owns (1 cup + 2 tbsp, never 1.125 cups), metric and US conversion, temperatures and servings.
// Volumes and masses are exact (NIST Handbook 44: US cup 236.5882365 ml, oz 28.349523125 g, lb 453.59237 g);
// cup-to-gram weights are King Arthur Baking's chart (kingarthurbaking.com/learn/ingredient-weight-chart).
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const file=process.env.PAGE||new URL('../tools/recipe_converter.html',import.meta.url);
const html=readFileSync(file,'utf8');
const core=html.split('<script id="core">')[1].split('</script>')[0];
const C=Function(core+';return {convertRecipe,parseRecipe,parseFactor,factorText,readNumber,usVolume,fToC,cToF,TSP,TBSP,CUP}')();
let n=0;
const conv=(line,factor,units='keep',measures='us')=>C.convertRecipe(line,{factor,units,measures}).text;
const fails=[];
function eq(line,factor,units,want,measures){n++;const got=conv(line,factor,units,measures);if(got!==want)fails.push(`${line} ×${+factor.toFixed(3)} ${units}${measures?' '+measures:''}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);}

// numbers as people type them
const nums=[['1',1],['1 1/2',1.5],['1½',1.5],['1 ½',1.5],['½',.5],['1⁄2',.5],['1,5',1.5],['0,125',.125],['1,250',1250],
  ['.5',.5],['2.25',2.25],['1-1/2',1.5],['10',10],['⅛',.125],['3/4',.75],['12 3/4',12.75]];
for(const [s,v] of nums){n++;assert.ok(Math.abs(C.readNumber(s,0).v-v)<1e-12,s);}
n++;assert.equal(C.readNumber('1/0',0),null);
n++;assert.equal(C.readNumber('abc',0),null);

// keep units: scaled and tidied into measures that exist
const keep=[
  ['3/4 cup sugar',1.5,'1 cup + 2 tbsp sugar'],
  ['1 tbsp oil',.5,'1½ tsp oil'],
  ['1 cup flour',.25,'¼ cup flour'],
  ['1/4 cup milk',.5,'2 tbsp milk'],
  ['1 tsp salt',3,'1 tbsp salt'],
  ['2 tsp vanilla',1.5,'1 tbsp vanilla'],
  ['1/3 cup oil',.5,'2 tbsp + 2 tsp oil'],
  ['1 cup water',3,'3 cups water'],
  ['1 1/2 cups flour',1.5,'2¼ cups flour'],
  ['2 1/4 cups all-purpose flour',1.5,'3⅓ cups all-purpose flour'],
  ['1/8 tsp cayenne',.5,'a pinch of cayenne'],['1/8 tsp of nutmeg',.5,'a pinch of nutmeg'],
  ['½ tsp salt',1.5,'¾ tsp salt'],
  ['1 T sugar',2,'2 tbsp sugar'],
  ['1 t salt',2,'2 tsp salt'],
  ['1 c. sugar',2,'2 cups sugar'],
  ['1 cup + 2 tbsp flour',2,'2¼ cups flour'],
  ['2-3 cups milk',2,'4–6 cups milk'],
  ['2 to 3 eggs',.5,'1–1½ eggs'],
  ['1 cup (120 g) flour',1.5,'1½ cups (180 g) flour'],
  ['250 g butter',1.5,'375 g butter'],
  ['1,5 l milk',1.5,'2.25 L milk'],
  ['750 g flour',2,'1.5 kg flour'],
  ['1 kg potatoes',.25,'250 g potatoes'],
  ['7 g yeast',1.5,'10.5 g yeast'],
  ['2 dl cream',2,'4 dl cream'],
  ['1 lb 4 oz beef',.5,'10 oz beef'],
  ['1 1/2 lb pork',.5,'¾ lb pork'],
  ['12 oz chocolate',2,'1½ lb chocolate'],
  ['2 (14.5-ounce) cans tomatoes',2,'4 cans (14½ oz each) tomatoes'],
  ['2 x 400 g tins chickpeas',.5,'1 tin (400 g) chickpeas'],
  ['2 x 400 g tins chickpeas',2,'4 tins (400 g each) chickpeas'],
  ['2 (14.5-ounce) cans tomatoes',.5,'1 can (14½ oz) tomatoes'],
  ['1 heaping tbsp flour',2,'2 heaping tbsp flour'],
  ['0 cups flour',2,'0 cups flour']
];
for(const [l,f,w] of keep)eq(l,f,'keep',w);

// counted things agree with their new number
const counts=[['1 egg',2,'2 eggs'],['2 onions, diced',.5,'1 onion, diced'],['3 eggs',1/3,'1 egg'],['1 bay leaf',2,'2 bay leaves'],
  ['1 large potato',2,'2 large potatoes'],['3 cloves garlic',2/3,'2 cloves garlic'],['2 cloves garlic',.5,'1 clove garlic'],
  ['an egg',2,'2 eggs'],['a lemon, juiced',2,'2 lemons, juiced'],['One onion',2,'2 onions'],['4 tomatoes',.5,'2 tomatoes'],
  ['2 large eggs + 1 egg yolk',2,'4 large eggs + 2 egg yolks'],['2 large eggs + 1 egg yolk',1.5,'3 large eggs + 2 egg yolks'],['2 eggs + 1 egg white',.5,'1 egg + 1 egg white'],['3 carrots, plus 1 for garnish',2,'6 carrots, plus 2 for garnish'],
  ['1 egg',1.5,'1½ eggs (beat 2, use ¾)'],['2 egg yolks',.75,'1½ egg yolks (beat 2, use ¾)'],['3 eggs',.5,'1½ eggs (beat 2, use ¾)'],['a pinch of salt',3,'3 pinches of salt'],['9 lasagna sheets',2/3,'6 lasagna sheets']];
for(const [l,f,w] of counts)eq(l,f,'keep',w);

// lines that are not amounts stay exactly as written
for(const l of ['Salt to taste','A few sprigs thyme','For the sauce:','INGREDIENTS:','','   ','1. Preheat the oven to 350°F',
  'One of the best cakes I have ever made trust me','1/0 cup sugar','Bake for 25 minutes']){n++;assert.equal(conv(l,2),l,l);}
n++;assert.equal(conv('2 cups\n\n1 egg',2),'4 cups\n\n2 eggs');
n++;assert.equal(conv('a\r\nb',2),'a\nb');

// metric: weights for dry goods (King Arthur), ml for liquids, spoons stay spoons, °F to °C
const metric=[
  ['1 cup flour',1,'120 g flour'],['1 1/2 cups flour',1,'180 g flour'],['3/4 cup sugar',1,'150 g sugar'],
  ['1 cup packed brown sugar',1,'215 g packed brown sugar'],['1 cup powdered sugar',1,'115 g powdered sugar'],
  ['1 cup (2 sticks) unsalted butter',1,'225 g unsalted butter'],['2 tbsp butter',1,'28 g butter'],['1 stick butter',1,'115 g butter'],
  ['1 stick cinnamon',1,'1 stick cinnamon'],['1/2 cup cocoa powder',1,'42 g cocoa powder'],['1 cup rolled oats',1,'89 g rolled oats'],
  ['1 cup chocolate chips',1,'170 g chocolate chips'],['1 cup honey',1,'335 g honey'],['2 cups shredded mozzarella cheese',1,'225 g shredded mozzarella cheese'],
  ['2 cups milk',1,'470 ml milk'],['5 cups milk',1,'1.2 L milk'],['1/4 cup oil',1,'60 ml oil'],['1 cup coconut milk',1,'240 ml coconut milk'],
  ['1 cup sugar snap peas',1,'240 ml sugar snap peas'],['1 cup cooked rice',1,'240 ml cooked rice'],['2 cups buttermilk',1,'470 ml buttermilk'],
  ['8 oz milk',1,'240 ml milk'],['8 fl oz cream',1,'240 ml cream'],['1 lb ground beef',1,'455 g ground beef'],['2 pounds potatoes',1,'905 g potatoes'],
  ['1 lb 4 oz ground beef',1,'565 g ground beef'],['½ tsp salt',1,'½ tsp (3 g) salt'],['1 tbsp sugar',1,'1 tbsp (12.5 g) sugar'],['1 tablespoon white sugar',.5,'1½ tsp (6 g) white sugar'],
  ['3 1/2 teaspoons baking powder',.5,'1¾ tsp (7 g) baking powder'],['2 tbsp olive oil',1,'2 tbsp olive oil'],['1 tsp vanilla extract',1,'1 tsp vanilla extract'],['6 tbsp sugar',1,'74 g sugar'],
  ['1 cup (120 g) flour',2,'240 g flour'],['250 g flour',1,'250 g flour'],['1 quart stock',1,'950 ml stock'],['1 gallon water',1,'3.8 L water'],
  ['2 (14.5-ounce) cans crushed tomatoes',2/3,'550 g (1⅓ cans of 410 g) crushed tomatoes'],
  ['1 cup milk, heated to 110°F',1,'240 ml milk, heated to 43°C'],
  ['Preheat oven to 350°F',1,'Preheat oven to 180°C'],['Bake at 350 F for 25 minutes',1,'Bake at 180°C for 25 minutes'],
  ['Bake at 400 degrees F',1,'Bake at 200°C'],['350°F (175°C)',1,'350°F (175°C)'],['Cook to 240°F',1,'Cook to 116°C'],
  ['Grease a 9x13-inch dish',1,'Grease a 23×33 cm dish'],['Grease a 9x13-inch dish',2/3,'Grease a 19×27 cm (was 23×33 cm) dish'],
  ['Use a 23 cm springform tin',.5,'Use a 16 cm (was 23 cm) springform tin'],['1 (9-inch) pie crust',1,'1 (23 cm) pie crust'],
  ['2-3 cups milk',2,'950 ml – 1.4 L milk']
];
for(const [l,f,w] of metric)eq(l,f,'metric',w);

// US: cups for what is measured in cups (King Arthur), ounces and pounds otherwise, °C to °F
const us=[
  ['250 g flour',1,'2 cups + 1 tbsp flour'],['500 ml water',1,'2 cups + 2 tbsp water'],['240 ml milk',1,'1 cup milk'],
  ['5 ml vanilla',1,'1 tsp vanilla'],['15 ml soy sauce',1,'1 tbsp soy sauce'],['100 g sugar',1,'½ cup sugar'],['1 kg potatoes',1,'2¼ lb potatoes'],
  ['200 g dark chocolate',1,'7 oz dark chocolate'],['190 g (1½ cups) flour',1,'1½ cups flour'],['1 kg 200 g flour',1,'10 cups flour'],
  ['7 g instant yeast',1,'2¼ tsp instant yeast'],['5 g baking powder',1,'1¼ tsp baking powder'],['1 l milk',1,'4¼ cups milk'],
  ['125 g butter',1,'½ cup + 1 tbsp butter'],['1 tsp baking soda',1,'1 tsp baking soda'],['2 cups flour',1,'2 cups flour'],
  ['Bake at 180°C',1,'Bake at 350°F'],['Bake 25 min at 200°C (180°C fan)',1,'Bake 25 min at 400°F (350°F fan)'],
  ['Freeze at -18°C',1,'Freeze at 0°F'],['Heat to 118°C',1,'Heat to 244°F'],['a 23 cm tin',1,'a 9-inch tin'],['20x30 cm dish',1,'8×12-inch dish']
];
for(const [l,f,w] of us)eq(l,f,'us',w);

eq('Grease a 9×13-inch dish',1.5,'keep','Grease an 11×16-inch (was 9×13-inch) dish');
eq('Bake 25 minutes in a 9-inch round cake pan',.5,'keep','Bake 25 minutes in a 6½-inch (was 9-inch) round cake pan');
n++;assert.match(C.convertRecipe('Grease a 9x13-inch pan',{factor:.5,units:'keep'}).lines[0].note,/same depth/);
n++;assert.equal(C.convertRecipe('Grease a 9x13-inch pan',{factor:1,units:'keep'}).lines[0].note,null);

eq('▢ 1 ½ lbs boneless chicken breasts (about 2 large)',1.5,'metric','1 kg boneless chicken breasts (about 3 large)');
eq('3 apples (about 1 pound)',1.5,'metric','4½ apples (about 680 g)');
eq('▢ salt',1,'keep','salt');

{const r=C.convertRecipe('1 cup spinach, chopped\nJump to Recipe · Print Recipe\n1 cup flour',{factor:1,units:'metric',measures:'us'});
n++;assert.equal(r.text,'240 ml spinach, chopped\n120 g flour');n++;assert.deepEqual(r.noWeight,['spinach']);n++;assert.equal(r.dropped,1);}

// measures: Australian tablespoon is 20 ml, metric cup 250 ml
eq('1 cup flour',1,'metric','125 g flour','metric');
eq('1 cup milk',1,'metric','250 ml milk','au');
eq('1 tbsp honey',1,'us','1 tbsp + 1 tsp honey','au');
eq('1 pint milk',1,'metric','570 ml milk','uk');
eq('1 pint milk',1,'metric','470 ml milk','us');

if(fails.length){console.error(fails.join('\n'));process.exit(1);}

// every kitchen fit is within 4.5% of the exact amount; below a tablespoon spoon sets only offer quarters
for(let ml=0.6;ml<5000;ml*=1.07){
  const parts=C.usVolume(ml);const tot=parts.reduce((t,p)=>t+p.v*(p.unit==='cup'?C.CUP:p.unit==='tbsp'?C.TBSP:C.TSP),0);
  n++;assert.ok(Math.abs(tot-ml)/ml<=(ml<C.TSP?.34:ml<C.TBSP?.13:.045),`${ml} ml -> ${JSON.stringify(parts)}`);
}
// temperatures
for(const [f,c] of [[350,180],[325,160],[375,190],[400,200],[425,220],[450,230],[212,100],[32,0],[110,43]]){n++;assert.equal(C.fToC(f),c,f+'F');}
for(const [c,f] of [[180,350],[160,325],[200,400],[220,425],[100,212],[-18,0],[0,32],[37,99]]){n++;assert.equal(C.cToF(c),f,c+'C');}

// servings
const sv=[['Serves 4',4,'Serves 6'],['Servings: 4',4,'Servings: 6'],['Makes 24 cookies',24,'Makes 36 cookies'],['Yield: 2 loaves',2,'Yield: 3 loaves'],
  ["Grandma's Lasagne (serves 6-8)",6,"Grandma's Lasagne (serves 9–12)"],['For 4 people',4,'For 6 people'],['4 servings',4,'6 servings'],['Makes about 3 dozen',3,'Makes about 4½ dozen']];
for(const [l,s,w] of sv){n++;assert.equal(C.parseRecipe(l).servings,s,l);eq(l,1.5,'keep',w);}
n++;assert.equal(C.parseRecipe('For the sauce:').servings,null);
eq('Serves 6-8',2/3,'keep','Serves 4–5');
eq('Makes 1 loaf',2,'keep','Makes 2 loaves');

// factors typed by hand
for(const [s,v] of [['2',2],['1.5',1.5],['1,5',1.5],['x2',2],['×3',3],['1/2',.5],['50%',.5],['2½',2.5]]){n++;assert.equal(C.parseFactor(s),v,s);}
for(const s of ['0','-1','abc','','1/0']){n++;assert.equal(C.parseFactor(s),null,s);}
for(const [f,t] of [[1.5,'×1½'],[2,'×2'],[2/3,'×⅔'],[.5,'×½'],[1.17,'×1.17']]){n++;assert.equal(C.factorText(f),t);}

// a thousand times the usual list stays fast and complete
const big=Array.from({length:15000},(_,i)=>['2 cups flour','1 tsp salt','3 eggs','Salt to taste'][i%4]).join('\n');
const t0=performance.now();const out=C.convertRecipe(big,{factor:1.5,units:'metric',measures:'us'});const ms=performance.now()-t0;
n++;assert.equal(out.lines.length,15000);
n++;assert.ok(ms<1500,`15000 lines took ${ms|0} ms`);
console.log(`recipe_converter: ${n} checks passed (15000 lines in ${ms|0} ms)`);

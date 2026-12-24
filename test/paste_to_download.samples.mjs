// Pasted texts and the ending each should get, for test/paste_to_download.mjs. Several endings joined by / are all right.
// `own` was written together with the detector. `unseen` was written by somebody who had not seen it: the first version got 163 of its 169, the
// page before the remake 87. A new kind of text goes into `own`; leave `unseen` alone, or it stops measuring anything.
export const own = [
['txt','Dear Anna,\nThank you for your letter, it made me very happy.\nBest wishes, Tom'],
['txt','Hi Ben,\n\nmeet at 5, ok?\n\nThanks, Lea'],
['txt','Milk\nBread\nEggs'],
['txt','- Milk\n- Bread\n- Eggs'],
['txt','- Milk\n- Bread\n- Eggs and butter\n- Cheese'],
['txt','Name: Anna Miller\nPhone: 555 1234\nCity: Boston\nNote: call after six'],
['txt','To: tom@example.com\nFrom: anna@example.com\nSubject: Lunch\n\nSee you at noon.'],
['txt','10:15 Anna: hi\n10:16 Tom: hello\n10:17 Anna: how are you?'],
['txt','From the beginning, he wanted to select a gift from the shop.'],
['txt','Select the best option from the list and send it back.'],
['txt','https://example.com/a?b=1&c=2'],
['txt','A single line of text'],
['txt','Roses are red;\nViolets are blue;'],
['txt','Ingredients:\n2 eggs\n200 g flour\nMethod:\nMix. Bake.'],
['txt','I love <3 this, and a < b > c'],
['txt','Chapter 1\n---\nIt was a dark night.'],
['txt','1. Wake up\n2. Coffee\n3. Work'],
['txt','npm install express\nnpm start'],
['txt','2026-12-24 10:00:01 INFO server started\n2026-12-24 10:00:02 WARN slow query, 3 s'],
['json','{"a":1,"b":[1,2,3]}'],['json','[1,2,3]'],['json','{\n  "name": "x",\n  "ok": true\n}'],
['html','<!DOCTYPE html>\n<html><body><h1>Hi</h1></body></html>'],['html','<p>Hello <b>you</b></p>'],['html','<div class="a"><a href="#">x</a></div>'],['html','<h1>Title</h1>'],
['svg','<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle r="4"/></svg>'],
['svg','<svg xmlns="http://www.w3.org/2000/svg"><style>.a{fill:red}</style><a href="#"><path d="M0 0"/></a></svg>'],
['svg','<?xml version="1.0"?>\n<!-- made with x -->\n<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>'],
['xml','<?xml version="1.0" encoding="UTF-8"?>\n<note><to>Tove</to><body>x</body></note>'],['xml','<note><to>Tove</to><from>Jani</from></note>'],
['xml','<?xml version="1.0"?>\n<rss version="2.0"><channel><title>N</title><link>http://a</link><item><link>b</link></item></channel></rss>'],
['css','a { color: red; }'],['css','.btn{padding:8px 12px;border-radius:4px}'],['css',':root {\n  --main: #333;\n}\nbody { margin: 0 }'],['css','@media (max-width: 600px) {\n  .a { display: none; }\n}'],['css','.card:hover > p {\n  transform: scale(1.1);\n}'],
['js','const a = () => 1;'],['js','function add(a, b) {\n  return a + b;\n}'],['js','console.log("hi");'],['js','let x = 5;\nif (x === 5) {\n  alert(x);\n}'],["js","import React from 'react';\nexport default function App() { return null; }"],['js','fetch("/api").then(r => r.json()).then(d => console.log(d));'],['js','$(document).ready(function() {\n  $(".a").hide();\n});'],
['js','const s = { color: "red" };\nfunction go() { el.style.color = s.color; }'],
['js','const el = document.createElement("div");\nel.innerHTML = "<span>hi</span><p>x</p>";\ndocument.body.append(el);'],
['ts','interface User {\n  id: number;\n  name: string;\n}'],['ts','const x: number = 5;\nfunction f(a: string): void {}'],
['py','def f(x):\n    return x + 1'],['py','import os\nprint(os.getcwd())'],['py','print("Hello")'],['py','for i in range(10):\n    print(i)'],['py','x = [1, 2, 3]\nfor v in x:\n    print(v)'],
['py','class A:\n    def __init__(self):\n        self.x = 1'],
['py','html = """<div><p>Hi</p></div>"""\ndef render():\n    return html'],
['sql','SELECT * FROM users WHERE id = 1;'],['sql','SELECT name,\n       age\nFROM users\nORDER BY age;'],['sql','-- users\nCREATE TABLE users (id INT, name TEXT);'],['sql','WITH a AS (SELECT 1)\nSELECT * FROM a;'],['sql',"insert into t values (1, 'a');"],
['yaml','version: 3\nservices:\n  web:\n    image: nginx\n    ports:\n      - "80:80"'],['yaml','a: 1\nb: 2'],['yaml','name: CI\non: [push]\njobs:\n  build:\n    runs-on: ubuntu-latest'],['yaml','---\ntitle: x\nlist:\n  - a\n  - b'],
['yaml','env:\n  A: ${{ secrets.X }}\n  B: 2\nrun: go'],
['md','# Title\n\nSome text with **bold**.\n\n- one\n- two'],['md','## Install\n\n```bash\nnpm i\n```\n'],['md','| a | b |\n|---|---|\n| 1 | 2 |'],['md','See [the docs](https://x.y) for more.\n\n> quoted'],['md','---\ntitle: Post\ndate: 2026-01-01\n---\n\n# Hello\n\nText.'],['md','# Title\n\nJust one paragraph.'],
['md','# Guide\n\n```python\nimport os\ndef f():\n    pass\n```\n\nThen run it.'],
['md','# Doc\n\n```html\n<div><p>x</p></div>\n```\n'],
['csv','name,age,city\nAnna,30,Boston\nTom,25,Berlin'],['csv','name;age\nAnna;30\nTom;25'],['csv','id,name\n1,"Miller, Anna"\n2,"Smith, Tom"'],['csv','date,amount\n2026-01-01,5.00\n2026-01-02,7.50'],
['tsv','a\tb\n1\t2\n3\t4'],['tsv','Name\tAge\tCity\nAnna\t30\tBoston\nTom\t\tBerlin'],
['sh','#!/bin/bash\necho hi'],['php','<?php\necho "hi";\n?>'],['php','<?php $a = 1; ?>\n<div><p><?= $a ?></p></div>'],
['java','public class Main {\n  public static void main(String[] args) {\n    System.out.println("Hi");\n  }\n}'],
['cpp/c','#include <stdio.h>\nint main() {\n  printf("hi");\n  return 0;\n}'],
['cs','using System;\nclass P {\n  static void Main() { Console.WriteLine("Hi"); }\n}'],
['go','package main\n\nimport "fmt"\n\nfunc main() {\n  fmt.Println("hi")\n}'],
['rs','fn main() {\n    let x = 5;\n    println!("{}", x);\n}'],
['ini','[core]\neditor = vim\n[user]\nname = Anna'],['ics','BEGIN:VCALENDAR\nVERSION:2.0\nEND:VCALENDAR'],['vcf','BEGIN:VCARD\nVERSION:3.0\nFN:Anna\nEND:VCARD'],
['srt','1\n00:00:01,000 --> 00:00:02,000\nHello, you\n\n2\n00:00:03,000 --> 00:00:04,000\nBye, you'],
];

export const unseen = [
  ['txt', `Hi Margaret,

thanks for getting back to me so quickly. Thursday at 10 works fine, I'll book the small room on the second floor.

Could you bring the signed copy of the lease? We still need it for the file.

Best,
Tom`],

  ['txt', `Dear Sir or Madam,

I am writing to complain about the delivery of my order no. 4471-B, which arrived on 3 March with two of the six glasses broken. I reported this by telephone the same day and was told that a replacement would be sent within a week. It is now the 28th and I have received neither the glasses nor an answer to my two emails.

Please either send the replacement by 10 April or refund the full amount of £48.50.

Yours faithfully,

H. Pemberton
14 Orchard Lane
Ludlow
SY8 2QT`],

  ['txt', `[14:02] Jonas: are we still on for tonight?
[14:05] Priya: yes!! 7pm at mine
[14:05] Priya: bring snacks
[14:11] Jonas: crisps or something proper
[14:12] Priya: both :D
[14:12] Mel: i'm gonna be 20 min late, train
[14:15] Jonas: classic mel`],

  ['txt', `12/05/2025, 18:43 - Dad: Did you get home ok?
12/05/2025, 18:51 - Lena: yes just walked in
12/05/2025, 18:51 - Lena: <Media omitted>
12/05/2025, 18:52 - Dad: 👍
12/05/2025, 18:52 - Dad: Mum says call her tomorrow`],

  ['txt', `milk
eggs
bread (the seeded one)
butter
2 lemons
washing up liquid
cat food!!`],

  ['txt', `- tent
- sleeping bags x3
- gas stove + spare cartridge
- torch
- plasters
- wine
- corkscrew (!!)`],

  ['txt', `Banana Bread

3 ripe bananas
75 g melted butter
150 g sugar
1 egg, beaten
1 tsp vanilla
1 tsp baking soda
pinch of salt
190 g flour

Heat the oven to 175°C. Mash the bananas and stir in the butter. Mix in the sugar, egg and vanilla. Sprinkle the baking soda and salt over the mixture, then add the flour last. Pour into a buttered 10x20 cm tin and bake for 1 hour. Cool on a rack.`],

  ['txt', `The rain has left the garden bright,
each leaf a cup that holds the sky;
a blackbird tries the evening light
and lets the last of it go by.

I meant to call. I meant to write.
The kettle clicked, the day was gone.
The window keeps a square of light
for someone who is moving on.`],

  ['txt', `Müller & Söhne GmbH
z. Hd. Frau Annette Krause
Industriestraße 17a
70565 Stuttgart
Germany`],

  ['txt', `Name: Alice Brown
Date of birth: 14.06.1988
Policy number: 88-201-4437
Phone: 0161 496 0721
Doctor: Dr Patel
Allergies: penicillin, nuts`],

  ['txt', `Flight: LH 2478
From: Munich (MUC) Terminal 2
To: Manchester (MAN)
Departure: Fri 14 Nov, 16:05
Arrival: 17:15 local time
Seat: 21C
Booking code: X7KQ2M

Check-in closes 40 minutes before departure. Hand luggage: 1 piece, max. 8 kg.`],

  ['txt', `1. Turn off the water at the main valve.
2. Unscrew the old tap from below.
3. Clean the seating surface.
4. Put in the new seal, then the new tap.
5. Tighten by hand first, then a quarter turn with the wrench.
6. Open the valve slowly and check for drips.`],

  ['txt', `INVOICE 2025-0317

Date: 17 March 2025
Bill to: Greenfield Nursery, 8 Mill Road, Exeter

Garden maintenance, 12 hrs @ £28.00 ........ £336.00
Green waste disposal ....................... £45.00
                                    Total    £381.00

Payment due within 14 days.
Sort code 00-00-00  Account 12345678`],

  ['txt', `[Verse 1]
Got a suitcase full of postcards that I never sent
Got a drawer of foreign coins I never spent
And the radio is playing something slow

[Chorus]
Oh, take me down to the harbour
Take me down where the lights go low
Oh, take me down to the harbour
I've got nowhere else to go

[Verse 2]
There's a ticket in my pocket for the morning train`],

  ['txt', `Meeting 6 Feb, 9:30
Present: Karin, Ömer, Steve, Ada (remote)

Budget - Karin says we are 4k over, needs decision by end of month
Website - new photos still missing. Ömer asks the photographer again
Summer party - 12 July or 19 July? Steve sends round a poll

Next meeting: 20 Feb, same time`],

  ['txt', `Cut & blow dry 42.00
Colour from 65.00
Highlights (half head) 78.00
Highlights (full head) 110.00
Fringe trim 8.00
Children under 12 18.50`],

  ['txt', `The city council voted on Tuesday to close the old bridge to cars from the beginning of May, ending a dispute that has lasted almost four years. Pedestrians, cyclists and buses will still be able to cross. "This is not the end of the discussion, but it is a decision," said the mayor after the vote, which passed by 23 to 19. Shop owners on the east bank had warned of falling sales; a report commissioned by the city estimated the loss at between 2 and 5 percent.`],

  ['txt', `"If you want to import a habit from another class of people, first select one that costs you nothing, then return to it every day; its function will become clear to you, or it will not, and in that case let it go." - my grandfather, more or less`],

  ['txt', `Please select a seat from the list where possible. If you return the form late, we cannot guarantee that your class will run. Import duties are not included.`],

  ['txt', `let me know if this works for you, if not we can try another day. const is a word I never understood in that lesson, neither was function or var. can you explain it again on friday?`],

  ['txt', `$ ping -c 3 example.com
PING example.com (93.184.215.14) 56(84) bytes of data.
64 bytes from 93.184.215.14: icmp_seq=1 ttl=56 time=11.6 ms
64 bytes from 93.184.215.14: icmp_seq=2 ttl=56 time=11.9 ms
64 bytes from 93.184.215.14: icmp_seq=3 ttl=56 time=11.5 ms

--- example.com ping statistics ---
3 packets transmitted, 3 received, 0% packet loss, time 2003ms
rtt min/avg/max/mdev = 11.523/11.671/11.902/0.165 ms`],

  ['txt', `total 48
drwxr-xr-x  6 sam sam 4096 Jan 12 09:14 .
drwxr-xr-x 21 sam sam 4096 Jan 10 18:02 ..
-rw-r--r--  1 sam sam  220 Jan 10 18:02 .gitignore
drwxr-xr-x  8 sam sam 4096 Jan 12 09:14 .git
-rw-r--r--  1 sam sam 1071 Jan 10 18:02 LICENSE
-rwxr-xr-x  1 sam sam  843 Jan 12 09:11 build.sh
drwxr-xr-x  2 sam sam 4096 Jan 11 22:40 src`],

  ['txt/log', `2025-02-11 08:14:02,331 INFO  [main] Application started in 4.21 seconds
2025-02-11 08:14:07,902 INFO  [http-1] GET /health 200 3ms
2025-02-11 08:15:44,118 WARN  [http-3] Slow query (1840 ms): SELECT * FROM orders WHERE status = 'open'
2025-02-11 08:16:01,554 ERROR [http-2] Unhandled exception
java.lang.NullPointerException: Cannot invoke "String.length()" because "name" is null
\tat com.example.shop.OrderService.create(OrderService.java:87)
\tat com.example.shop.OrderController.post(OrderController.java:41)
2025-02-11 08:16:02,007 INFO  [http-2] POST /orders 500 12ms`],

  ['txt/log', `192.0.2.44 - - [03/Apr/2025:06:25:24 +0000] "GET / HTTP/1.1" 200 5316 "-" "Mozilla/5.0 (X11; Linux x86_64)"
192.0.2.44 - - [03/Apr/2025:06:25:24 +0000] "GET /style.css HTTP/1.1" 200 1822 "https://example.org/" "Mozilla/5.0 (X11; Linux x86_64)"
198.51.100.7 - - [03/Apr/2025:06:27:51 +0000] "POST /wp-login.php HTTP/1.1" 404 162 "-" "curl/8.4.0"`],

  ['txt', `Traceback (most recent call last):
  File "/home/user/app/main.py", line 42, in <module>
    run(sys.argv[1])
  File "/home/user/app/main.py", line 17, in run
    data = json.load(f)
  File "/usr/lib/python3.11/json/__init__.py", line 293, in load
    return loads(fp.read(),
json.decoder.JSONDecodeError: Expecting value: line 1 column 1 (char 0)`],

  ['txt', `Side A
1. Slow Morning (3:42)
2. Paper Boats (4:10)
3. Hold the Line, Please (2:58)
4. Aunt Edna's Car (5:21)

Side B
5. Lighthouse (3:33)
6. Nobody's Tuesday (4:47)
7. Out (0:59)`],

  ['txt', `Fleetwood Mac - Dreams
The Cure - Just Like Heaven
Nina Simone - Feeling Good
Kraftwerk - Das Model
ABBA - The Winner Takes It All
Talking Heads - This Must Be the Place`],

  ['txt', `Sandra Whitlock
Senior Account Manager
Bright & Partners Ltd

T +44 20 7946 0958
M +44 7700 900123
sandra.whitlock@example.com
www.example.com`],

  ['txt/url', `https://www.example.com/recipes/2024/11/lentil-soup?utm_source=newsletter&page=2#comments`],

  ['txt', `https://en.wikipedia.org/wiki/Lighthouse
https://www.example.org/opening-hours
https://maps.example.com/?q=52.52,13.405`],

  ['txt', `Hello`],

  ['txt', `serendipity`],

  ['txt', `+49 30 901820
+49 89 2180-0
0044 161 496 0000
(555) 010-4477`],

  ['txt', `48291`],

  ['txt', `Liebe Nachbarn,

am Samstag, den 14. Juni, feiern wir ab 18 Uhr im Hof meinen 40. Geburtstag. Es könnte etwas lauter werden – wir bemühen uns, ab 23 Uhr die Musik leiser zu drehen. Wer Lust hat, kommt einfach vorbei: Für Getränke ist gesorgt, über Salate und Kuchen freuen wir uns.

Herzliche Grüße
Jana & Tobi (3. OG links)`],

  ['txt', `Einkaufszettel: Mehl, Zucker, Hefe; Käse (Gouda, Bergkäse); Äpfel; Brot; Spülmittel; Zahnpasta; Batterien AA; Geschenkpapier; Blumen für Oma`],

  ['txt', `Bonjour Monsieur Lefèvre,

Je vous confirme notre rendez-vous de mardi prochain à 14 h 30 dans nos bureaux, 12 rue des Lilas. Merci d'apporter une pièce d'identité ainsi que vos trois derniers bulletins de salaire.

En cas d'empêchement, n'hésitez pas à m'appeler au 01 99 00 12 34.

Cordialement,
Claire Dubois`],

  ['txt', `Hola Marta: ¿qué tal? Te escribo porque el sábado hacemos una barbacoa en casa de mis padres y nos encantaría que vinieras. Empezamos a las dos, más o menos. Trae bañador, que hay piscina. ¡Un beso!`],

  ['txt', `Здравствуйте, Ирина Сергеевна!

Напоминаю, что собрание жильцов состоится в четверг в 19:00 в холле первого этажа. Повестка дня: ремонт крыши, выбор старшего по подъезду, разное.

С уважением,
Павел`],

  ['txt', `お世話になっております。
先日ご依頼いただいた見積書をお送りいたします。
ご不明な点がございましたら、お気軽にお問い合わせください。

よろしくお願いいたします。
田中`],

  ['txt', `مرحبا أحمد،
شكرا على رسالتك. سنلتقي يوم الأحد الساعة الخامسة أمام المكتبة. لا تنس أن تحضر الكتاب معك.
تحياتي،
ليلى`],

  ['txt', `For the soup you need carrots, celery, onions, leeks, garlic, thyme, bay leaves, peppercorns, and salt; for the bread flour, yeast, water, olive oil, and more salt; for the dessert pears, honey, walnuts, cream, and, if you like it, a drop of brandy.`],

  ['txt', `Ann, Bob, Carla and Dev take the first car, Ed, Fay, Gus and Hanna the second.
Leave at 8, coffee stop at 10, arrival about 12, lunch at 1.
Bring boots, a coat, a towel, some cash.`],

  ['txt', `Things to ask the doctor
---
how long do I take the tablets
can I drive
is the rash normal
---
next appointment: 9 Sept 11:20`],

  ['txt', `The door closed behind her and the corridor was dark again.

***

Three weeks later, in a hotel room in Trieste, Martin opened the envelope.

"You should have told me," he said to nobody.

***

It snowed on the day of the funeral.`],

  ['txt', `Finally finished the wall 🎉 four coats of paint and one ruined jumper later... #diy #homeoffice #neveragain #weekendproject @paintshopleeds`],

  ['txt', `#1 is mine, #2 belongs to Kira, #3 nobody knows. Please write your name on your box!!`],

  ['txt', `Dear <first name>,

thank you for your application as <position>. We would like to invite you to an interview on <date> at <time>. Please confirm by replying to <jobs@example.com>.

Kind regards,
<your name>`],

  ['txt', `From: Peter Hall <peter.hall@example.com>
Sent: Monday, 2 June 2025 08:41
To: Office <office@example.com>
Cc: Nadia Rossi <n.rossi@example.com>
Subject: RE: Keys for the storage room

Morning all,

the keys are at reception. Please sign the list when you take them.

Peter

> Does anybody know where the storage room keys are?
> I need the projector for 9:30.
>
> Nadia`],

  ['txt', `lol no :-) he said "maybe" >.< and then left ^^ see u later <3`],

  ['txt', `24.12. Heiligabend bei Mama, 16 Uhr
25.12. Mittagessen bei Schwiegereltern
26.12. frei!
31.12. Silvester bei Micha, Raclette mitbringen
06.01. wieder Arbeit`],

  ['txt', `Mon 7:00-15:30
Tue 7:00-15:30
Wed off
Thu 13:00-21:00
Fri 13:00-21:00
Sat 9:00-14:00 (every other week)`],

  ['txt', `TO DO
[x] pay electricity
[x] call landlord
[ ] renew passport
[ ] birthday present for Finn (Lego? book?)
[ ] dentist`],

  ['txt', `* please ring twice, the bell is weak *
* parcels to no. 12 if we are out *
* beware of the goose *`],

  ['txt', `Q: Can I bring my dog?
A: Yes, on a lead, but not into the café.

Q: Is there parking?
A: About 40 spaces, £3 a day. Coins only!

Q: What if it rains?
A: Bring a coat :)`],

  ['txt', `Wi-Fi: Guesthouse_2G
Password: sunny-Garden-42
Heating: turn knob to 3; if cold, ring Mr. Bauer
Bins: Tuesday = paper; Friday = rest
Checkout: 11:00`],

  ['txt', `ich habe mir das nochmal überlegt und finde, wir sollten den klassischen weg gehen. also erst die wohnung kündigen, dann das neue angebot annehmen. was meinst du? ruf mich an wenn du zeit hast, egal wann`],

  ['txt', `ACT ONE

A kitchen. Morning. ELSIE is at the table; FRANK stands by the window.

FRANK: It's still there.

ELSIE: Of course it's still there. Where would it go?

FRANK (after a pause): I thought perhaps it was ours.`],

  ['md', `# tinyqueue

A very small priority queue for the browser and Node.

## Install

\`\`\`sh
npm install tinyqueue
\`\`\`

## Usage

\`\`\`js
import TinyQueue from 'tinyqueue';

const queue = new TinyQueue([7, 5, 10]);
queue.push(3);
console.log(queue.pop()); // 3
\`\`\`

## License

MIT
`],

  ['md', `# Weather Station

![build](https://img.shields.io/badge/build-passing-green) [![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Reads a BME280 over I²C and draws the last 24 hours on an e-paper display.

- **Low power**: about 3 months on two AA cells
- **No cloud**: data stays on the SD card
- Works with the ESP32 and the Pico W

See [docs/wiring.md](docs/wiring.md) for the wiring.`],

  ['md', `Great question! Here's a quick overview of the main differences:

### 1. Fixed-rate mortgage
- **Predictable** monthly payments
- Usually a slightly *higher* starting rate

### 2. Variable-rate mortgage
- Payments can go **up or down**
- Often cheaper at first

**Bottom line:** if you plan to stay longer than five years, fixed is usually the safer choice.

Would you like me to run the numbers for your case?`],

  ['md', `You can reverse a string in Python with slicing:

\`\`\`python
def reverse(text: str) -> str:
    return text[::-1]

print(reverse("hello"))  # olleh
\`\`\`

**How it works**

- \`text[start:stop:step]\` takes a slice
- a \`step\` of \`-1\` walks backwards

If you need to handle emoji with modifiers, use the \`grapheme\` package instead.`],

  ['md', `| Plan | Price | Storage | Support |
|------|------:|:-------:|---------|
| Free | €0 | 1 GB | Forum |
| Plus | €5 | 50 GB | Email |
| Pro | €12 | 500 GB | Email + phone |`],

  ['md', `Here is the comparison you asked for:

| Feature | SQLite | PostgreSQL |
| --- | --- | --- |
| Server needed | No | Yes |
| Concurrent writers | One | Many |
| Good for | Apps, tests | Web services |

In short, **start with SQLite** and move when you have more than one writer.`],

  ['md', `---
title: "Three days in Porto"
date: 2024-09-18
tags: [travel, portugal]
draft: false
---

We arrived late, and the city was still awake.

## Day one

The [Livraria Lello](https://example.com/lello) opens at nine. Go at nine.

![The staircase](/img/lello.jpg)`],

  ['md', `# Changelog

All notable changes to this project will be documented in this file.

## [1.4.0] - 2025-03-02
### Added
- Dark mode
- \`--json\` flag for the \`list\` command

### Fixed
- Crash when the config file is empty (#212)

## [1.3.1] - 2025-01-19
### Fixed
- Wrong exit code on timeout`],

  ['md', `## Zutaten

- 500 g Mehl
- 1 Würfel Hefe
- 250 ml lauwarme Milch
- 80 g Zucker

## Zubereitung

1. Hefe in der Milch auflösen.
2. Alles zu einem glatten Teig kneten.
3. **Eine Stunde** gehen lassen.
4. Bei 180 °C etwa 35 Minuten backen.

> Tipp: Schmeckt am nächsten Tag getoastet am besten.`],

  ['md', `Natürlich! Hier ist ein Vorschlag für deine Bewerbung:

**Betreff: Bewerbung als Erzieherin**

Sehr geehrte Frau Lindner,

mit großem Interesse habe ich Ihre Anzeige gelesen. ...

---

**Ein paar Tipps dazu:**

* Nenne ein *konkretes* Beispiel aus deiner Praxis
* Halte dich an **eine Seite**
* Lass jemanden Korrektur lesen`],

  ['md', `- [x] Set up repo
- [x] Add CI
- [ ] Write docs for \`parse()\`
- [ ] Publish to npm
  - [ ] bump version
  - [ ] tag release`],

  ['md', `To centre a div, use flexbox:

\`\`\`css
.parent {
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 100vh;
}
\`\`\`

and the markup:

\`\`\`html
<div class="parent">
  <div class="child">Hi</div>
</div>
\`\`\`

That's it. No \`margin: 0 auto\` needed.`],

  ['md', `## What does this PR do?

Moves the date parsing out of \`utils.ts\` into its own module, so that the worker does not have to load \`lodash\`.

## How to test

1. \`npm ci\`
2. \`npm test -- dates\`
3. Open \`/calendar\` and switch to a week with a DST change

Closes #381`],

  ['md', `# Lecture 4: Photosynthesis

**Light reactions** take place in the *thylakoid membrane*

- water is split -> O2
- ATP and NADPH are made

**Calvin cycle** takes place in the *stroma*

- CO2 is fixed by RuBisCO
- 3 turns = 1 G3P

## Exam questions
1. Where does the oxygen come from?
2. Why are leaves green?`],

  ['md', `> The best time to plant a tree was twenty years ago.
> The second best time is now.

I keep coming back to this one. More in my [reading notes](https://example.com/notes) and in *The Overstory*.`],

  ['md', `### Steps to reproduce

1. Open the settings
2. Click **Export**
3. Choose *CSV*

### Expected

A file is downloaded.

### Actual

Nothing happens. The console says:

\`\`\`
Uncaught TypeError: Cannot read properties of undefined (reading 'map')
    at exportRows (export.js:41:18)
\`\`\``],

  ['md', `Run these three commands:

\`\`\`bash
sudo apt update
sudo apt install -y nginx
sudo systemctl enable --now nginx
\`\`\`

Then open \`http://localhost\` in your browser. You should see the **Welcome to nginx!** page.`],

  ['md', `**Monday**
- Oatmeal with berries
- Lentil salad
- Salmon, potatoes, broccoli

**Tuesday**
- Yoghurt and nuts
- Leftover salmon wrap
- Vegetable curry

**Wednesday**
- Scrambled eggs
- Tomato soup
- Pasta al limone`],

  ['md', `# API

## \`GET /v1/users/{id}\`

Returns one user.

| Parameter | Type | Description |
|---|---|---|
| \`id\` | string | The user's id |

**Response**

\`\`\`json
{
  "id": "u_123",
  "name": "Ada"
}
\`\`\`

**Errors:** \`404\` if the user does not exist.`],

  ['md', `Title of the report
===================

Summary
-------

Sales rose by *four percent*, costs by **two**. See the [full table][1].

[1]: https://example.com/table`],

  ['md', `# Notes on the garden
Sow the beans after the last frost. Peas can go in now.

Water in the *morning*, never at noon.

# Next year
Fewer courgettes. **Far** fewer courgettes.`],

  ['md', `Voici un résumé en trois points :

1. **Le contexte** : l'entreprise perd des clients depuis 2022.
2. **Le problème** : le service après-vente est trop lent.
3. **La solution** : une équipe dédiée et un délai de réponse de *24 heures*.

### Prochaines étapes
- Valider le budget
- Recruter deux personnes`],

  ['md/txt', `- Talk to the *bank* about the loan
- Ask Jo for the **2023** figures
- Read the contract again`],

  ['md', `<p align="center">
  <img src="logo.svg" width="120" alt="Pebble logo">
</p>

# Pebble

> A static site generator in 300 lines.

## Quick start

\`\`\`console
$ npx pebble new my-site
$ cd my-site
$ npx pebble serve
\`\`\`

## Why?

Because the others need a book.`],

  ['md', `The area of a circle is given by $A = \\pi r^2$.

## Example

For $r = 3$:

$$
A = \\pi \\cdot 3^2 \\approx 28.27
$$

So the pizza with a **30 cm** diameter has more than *twice* the area of the 20 cm one.`],

  ['csv', `id,name,email,signup_date
1,Ada Lovelace,ada@example.com,2024-01-15
2,Alan Turing,alan@example.com,2024-02-03
3,Grace Hopper,grace@example.com,2024-02-28
4,Edsger Dijkstra,edsger@example.com,2024-03-11
`],

  ['csv', `Datum;Beschreibung;Betrag;Saldo
01.03.2025;Miete;-850,00;1.240,55
03.03.2025;REWE Markt;-47,82;1.192,73
05.03.2025;Gehalt;2.380,00;3.572,73
07.03.2025;"Stadtwerke; Abschlag März";-96,00;3.476,73`],

  ['csv', `"Title","Author","Year","Notes"
"The Left Hand of Darkness","Le Guin, Ursula K.","1969","reread, twice"
"Solaris","Lem, Stanisław","1961",""
"Kindred","Butler, Octavia E.","1979","from ""the box"" in the attic"`],

  ['csv', `sku,description,price,stock
A-100,"Desk lamp, black",29.90,14
A-101,"Desk lamp, white",29.90,0
B-220,"Cable, 2 m",4.50,230
C-009,"Bulb E27 ""warm""",3.20,88`],

  ['csv', `Artikel;Menge;Preis
Schrauben 4x40;200;7,99
Dübel 8 mm;100;4,49
Holzleim;1;5,25`],

  ['csv', `time,temp,humidity
0,21.4,45
10,21.6,45
20,21.9,44
30,22.3,43
40,22.4,43
50,22.4,42`],

  ['csv', `Name,Address,Comment
Smith,"12 High Street
Leeds
LS1 4AB","rings twice"
Jones,"3 Park View
York","no comment, really"`],

  ['csv', `First Name,Last Name,Team,Q1,Q2,Q3,Q4
Mia,Berger,North,120,135,128,150
Noah,Fischer,South,98,,110,121
Ella,Novak,North,143,150,149,162
,,Total,361,285,387,433`],

  ['csv', `country,capital,population
Norway,Oslo,5550203
Peru,Lima,34049588
Kenya,Nairobi,55100586`],

  ['csv', `Nom;Prénom;Ville;Âge
Martin;Élodie;Nîmes;34
Bernard;Loïc;Brest;41
Petit;Zoé;Orléans;29`],

  ['tsv', `Product\tJan\tFeb\tMar
Tea\t1,204\t1,310\t1,122
Coffee\t3,980\t4,015\t4,230
Cocoa\t610\t595\t402`],

  ['tsv', `Name\tTelefon\tBemerkung
Anna Schulz\t030 1234567\t
Bernd Vogel\t\tnur per Mail
Cem Yılmaz\t0171 9990001\tab 18 Uhr
`],

  ['tsv', `Task\tOwner\tNotes
Venue\tRosa\t"Call before noon
ask for Mr. Dean"
Catering\tIvo\tvegetarian option
Music\t\t"DJ or band?
Budget 500"`],

  ['tsv', `Rank\tTeam\tP\tW\tD\tL\tPts
1\tRovers\t10\t8\t1\t1\t25
2\tUnited\t10\t7\t2\t1\t23
3\tAthletic\t10\t5\t3\t2\t18
4\tTown\t10\t2\t2\t6\t8`],

  ['tsv', `12\t14,50\t174,00
3\t99,90\t299,70
25\t0,89\t22,25`],

  ['tsv', `Datum\tKunde\tBetrag\tBezahlt
02.01.2025\tMeier KG\t1.250,00 €\tja
09.01.2025\tHuber & Co\t380,00 €\tnein
15.01.2025\tLange\t72,50 €\tja`],

  ['tsv', `Order No.\tCustomer\tShip date\tCarrier\tStatus`],

  ['tsv', `Monday\tTuesday\tWednesday\tThursday\tFriday
Maths\tEnglish\tMaths\tBiology\tArt
Maths\tHistory\tPE\tBiology\tArt
\tLunch\tLunch\tLunch\t
French\tMusic\tPE\tEnglish\t`],

  ['tsv', `Element\tSymbol\tAtomic number\tMelting point
Iron\tFe\t26\t1538 °C
Copper\tCu\t29\t1085 °C
Tin\tSn\t50\t232 °C
Lead\tPb\t82\t327 °C`],

  ['tsv', `url\tclicks\timpressions
https://example.com/\t812\t10233
https://example.com/about, us\t14\t901
https://example.com/pricing\t233\t4120`],

  ['js', `const debounce = (fn, ms = 200) => {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
};`],

  ['js', `document.querySelectorAll('.tab').forEach(tab => tab.addEventListener('click', () => tab.classList.toggle('active')));`],

  ['js', `      if (!item) return;
      item.count += 1;
      total = total + item.price;
      render();
    }

    function remove(id) {
      cart = cart.filter(i => i.id !== id);
      localStorage.setItem('cart', JSON.stringify(cart));
      render();
    }`],

  ['js', `const express = require('express');
const { Pool } = require('pg');

const app = express();
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

app.use(express.json());

// list all open orders
app.get('/orders', async (req, res) => {
  const { rows } = await pool.query(
    \`SELECT id, customer, total
       FROM orders
      WHERE status = $1
      ORDER BY created_at DESC\`,
    ['open']
  );
  res.json(rows);
});

app.get('/', (req, res) => {
  res.send('<!DOCTYPE html><html><body><h1>Orders</h1></body></html>');
});

app.listen(3000, () => console.log('listening on 3000'));
`],

  ['js/jsx', `import { useState } from 'react';

export default function Counter({ start = 0 }) {
  const [n, setN] = useState(start);
  return (
    <div className="counter">
      <p>{n} clicks</p>
      <button onClick={() => setN(n + 1)}>+1</button>
    </div>
  );
}`],

  ['ts', `export interface User {
  id: number;
  name: string;
  email?: string;
  roles: ReadonlyArray<'admin' | 'editor' | 'guest'>;
}`],

  ['ts', `import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class ProductService {
  private readonly base = '/api/products';

  constructor(private http: HttpClient) {}

  list(page: number = 1): Observable<Product[]> {
    return this.http.get<Product[]>(\`\${this.base}?page=\${page}\`);
  }
}`],

  ['ts', `function groupBy<T, K extends string>(items: T[], key: (item: T) => K): Record<K, T[]> {
  return items.reduce((acc, item) => {
    (acc[key(item)] ||= []).push(item);
    return acc;
  }, {} as Record<K, T[]>);
}`],

  ['py', `#!/usr/bin/env python3
"""Resize every photo in a folder."""
import sys
from pathlib import Path

from PIL import Image

MAX = 1600


def shrink(path: Path) -> None:
    with Image.open(path) as im:
        im.thumbnail((MAX, MAX))
        im.save(path.with_suffix(".small.jpg"), quality=85)


if __name__ == "__main__":
    folder = Path(sys.argv[1] if len(sys.argv) > 1 else ".")
    for p in sorted(folder.glob("*.jpg")):
        print(f"{p.name} ...")
        shrink(p)
`],

  ['py', `import pandas as pd
df = pd.read_csv("sales.csv", sep=";")
print(df.groupby("region")["amount"].sum())`],

  ['py', `    def total(self):
        # net amount, without shipping
        s = 0
        for line in self.lines:
            if line.cancelled:
                continue
            s += line.qty * line.price
        return round(s, 2)`],

  ['py', `def fetch_users(conn, city):
    sql = """
        SELECT id, name
        FROM users
        WHERE city = %s
        ORDER BY name;
    """
    with conn.cursor() as cur:
        cur.execute(sql, (city,))
        return cur.fetchall()`],

  ['py', `for i in range(1, 101):
    print("Fizz" * (i % 3 == 0) + "Buzz" * (i % 5 == 0) or i)`],

  ['css', `.card {
  padding: 1rem;
  border-radius: 8px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, .15);
}

.card:hover { transform: translateY(-2px); }

@media (max-width: 600px) {
  .card { padding: .5rem; }
}`],

  ['css', `:root {
  --bg: #fdf6e3;
  --ink: #222;
}
body { background: var(--bg); color: var(--ink); font: 16px/1.5 system-ui, sans-serif; }`],

  ['css', `a:hover{color:#c00;text-decoration:none}`],

  ['scss', `$accent: #e4572e;

@mixin focus-ring($color: $accent) {
  outline: 2px solid $color;
  outline-offset: 2px;
}

.button {
  background: $accent;
  color: white;

  &:hover { background: darken($accent, 8%); }
  &:focus-visible { @include focus-ring; }

  // the small one in the toolbar
  &--small {
    padding: 2px 6px;
  }
}`],

  ['html', `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Stopwatch</title>
  <style>
    body { display: grid; place-items: center; height: 100vh; font-family: monospace; }
    #t { font-size: 5rem; }
  </style>
</head>
<body>
  <div id="t">0.0</div>
  <button id="go">Start</button>
  <script>
    let start = 0, timer = null;
    document.getElementById('go').onclick = () => {
      if (timer) { clearInterval(timer); timer = null; return; }
      start = performance.now();
      timer = setInterval(() => {
        document.getElementById('t').textContent = ((performance.now() - start) / 1000).toFixed(1);
      }, 100);
    };
  </script>
</body>
</html>
`],

  ['html', `<ul class="nav">
  <li><a href="/">Home</a></li>
  <li><a href="/shop" class="active">Shop</a></li>
  <li><a href="/contact">Contact</a></li>
</ul>`],

  ['html', `<iframe width="560" height="315" src="https://www.example.com/embed/abc123" title="Video player" frameborder="0" allowfullscreen></iframe>`],

  ['html', `<p>Hello <strong>world</strong>, this is a <a href="https://example.com">link</a>.</p>
<p>And a second paragraph&nbsp;&ndash; with an entity.</p>`],

  ['json', `{
  "name": "my-app",
  "version": "0.3.0",
  "private": true,
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "lint": "eslint . --ext .js,.ts"
  },
  "dependencies": {
    "vue": "^3.4.21"
  }
}
`],

  ['json', `{"status":"ok","count":2,"items":[{"id":17,"title":"Blue mug","tags":["kitchen","sale"],"price":7.5},{"id":18,"title":"Tea towel \\"Oslo\\"","tags":[],"price":null}],"next":false}`],

  ['json', `[
  { "lat": 52.5200, "lng": 13.4050, "label": "Berlin" },
  { "lat": 48.1351, "lng": 11.5820, "label": "München" }
]`],

  ['json', `["red", "green", "blue"]`],

  ['xml', `<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0">
  <modelVersion>4.0.0</modelVersion>
  <groupId>com.example</groupId>
  <artifactId>demo</artifactId>
  <version>1.0-SNAPSHOT</version>
  <dependencies>
    <dependency>
      <groupId>junit</groupId>
      <artifactId>junit</artifactId>
      <version>4.13.2</version>
      <scope>test</scope>
    </dependency>
  </dependencies>
</project>`],

  ['xml', `<order id="8812">
  <customer>Greta Lind</customer>
  <item sku="K-12" qty="2">Kettle</item>
  <item sku="M-04" qty="6">Mug</item>
  <paid/>
</order>`],

  ['svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg>`],

  ['svg', `<?xml version="1.0" encoding="utf-8"?>
<!-- Generator: Some Drawing App 24.1 -->
<svg version="1.1" xmlns="http://www.w3.org/2000/svg" x="0px" y="0px" width="200" height="100">
  <style type="text/css">
    .st0{fill:#FFCC00;}
  </style>
  <rect class="st0" width="200" height="100"/>
  <text x="20" y="60" font-size="32">Hi</text>
</svg>`],

  ['sql', `SELECT c.name, COUNT(o.id) AS orders, SUM(o.total) AS revenue
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id
WHERE o.created_at >= '2024-01-01'
GROUP BY c.name
HAVING SUM(o.total) > 1000
ORDER BY revenue DESC
LIMIT 20;`],

  ['sql', `-- schema for the booking table
CREATE TABLE IF NOT EXISTS bookings (
  id          SERIAL PRIMARY KEY,
  room_id     INTEGER NOT NULL REFERENCES rooms(id),
  guest       VARCHAR(120) NOT NULL,
  starts_on   DATE NOT NULL,
  ends_on     DATE NOT NULL,
  CHECK (ends_on > starts_on)
);

INSERT INTO bookings (room_id, guest, starts_on, ends_on) VALUES
  (1, 'O''Brien', '2025-06-01', '2025-06-04'),
  (2, 'Sato', '2025-06-02', '2025-06-09');
`],

  ['sql', `update users set active = 0 where last_login < '2023-01-01';`],

  ['yaml/yml', `services:
  web:
    image: nginx:1.27
    ports:
      - "8080:80"
    volumes:
      - ./html:/usr/share/nginx/html:ro
    depends_on:
      - db
  db:
    image: postgres:16
    environment:
      POSTGRES_PASSWORD: example
    volumes:
      - data:/var/lib/postgresql/data

volumes:
  data:`],

  ['yaml/yml', `name: CI
on:
  push:
    branches: [main]
  pull_request:

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - run: npm ci
      - run: |
          npm test
          echo "done: $GITHUB_SHA"`],

  ['yaml/yml', `apiVersion: apps/v1
kind: Deployment
metadata:
  name: api
  labels:
    app: api
spec:
  replicas: 3
  selector:
    matchLabels:
      app: api
  template:
    metadata:
      labels:
        app: api
    spec:
      containers:
        - name: api
          image: registry.example.com/api:1.8.2
          ports:
            - containerPort: 8080
---
apiVersion: v1
kind: Service
metadata:
  name: api
spec:
  selector:
    app: api
  ports:
    - port: 80
      targetPort: 8080`],

  ['yaml/yml', `# site settings
title: My little blog
baseurl: ""
theme: minima
plugins:
  - jekyll-feed
  - jekyll-seo-tag
paginate: 10`],

  ['sh', `#!/bin/bash
set -euo pipefail

BACKUP_DIR="/var/backups/db"
STAMP=$(date +%Y-%m-%d)

mkdir -p "$BACKUP_DIR"
pg_dump shop | gzip > "$BACKUP_DIR/shop-$STAMP.sql.gz"

# keep two weeks
find "$BACKUP_DIR" -name '*.sql.gz' -mtime +14 -delete

if [ -n "\${SLACK_URL:-}" ]; then
  curl -s -X POST -d '{"text":"backup done"}' "$SLACK_URL"
fi
`],

  ['sh', `for f in *.wav; do
  ffmpeg -i "$f" -b:a 192k "\${f%.wav}.mp3"
done`],

  ['sh/txt', `sudo apt-get update
sudo apt-get install -y git curl
git clone https://github.com/example/dotfiles.git ~/.dotfiles
cd ~/.dotfiles && ./install.sh`],

  ['php', `<?php

namespace App\\Http\\Controllers;

use App\\Models\\Post;
use Illuminate\\Http\\Request;

class PostController extends Controller
{
    public function store(Request $request)
    {
        $data = $request->validate([
            'title' => 'required|max:255',
            'body'  => 'required',
        ]);

        Post::create($data);

        return redirect()->route('posts.index');
    }
}`],

  ['php', `<html>
<body>
<h1>Guestbook</h1>
<?php foreach ($entries as $e): ?>
  <p><b><?= htmlspecialchars($e['name']) ?></b>: <?= htmlspecialchars($e['text']) ?></p>
<?php endforeach; ?>
</body>
</html>`],

  ['java', `package com.example.bank;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

public class Account {
    private final String iban;
    private BigDecimal balance = BigDecimal.ZERO;
    private final List<String> log = new ArrayList<>();

    public Account(String iban) {
        this.iban = iban;
    }

    public void deposit(BigDecimal amount) {
        if (amount.signum() <= 0) {
            throw new IllegalArgumentException("amount must be positive");
        }
        balance = balance.add(amount);
        log.add("deposit " + amount);
    }

    @Override
    public String toString() {
        return iban + ": " + balance;
    }
}`],

  ['java', `public static void main(String[] args) {
    Scanner in = new Scanner(System.in);
    System.out.print("Your name: ");
    System.out.println("Hello " + in.nextLine());
}`],

  ['c', `#include <stdio.h>
#include <stdlib.h>

int main(int argc, char *argv[])
{
    int n = argc > 1 ? atoi(argv[1]) : 10;
    int a = 0, b = 1;

    for (int i = 0; i < n; i++) {
        printf("%d\\n", a);
        int t = a + b;
        a = b;
        b = t;
    }
    return 0;
}`],

  ['c', `struct node *list_push(struct node *head, int value)
{
    struct node *n = malloc(sizeof(*n));
    if (!n)
        return NULL;
    n->value = value;
    n->next = head;
    return n;
}`],

  ['cpp', `#include <iostream>
#include <vector>
#include <algorithm>

int main() {
    std::vector<int> v{5, 3, 9, 1};
    std::sort(v.begin(), v.end());
    for (const auto& x : v) std::cout << x << ' ';
    std::cout << std::endl;
}`],

  ['cpp', `template <typename T>
class Stack {
public:
    void push(const T& value) { data_.push_back(value); }
    T pop() {
        T top = data_.back();
        data_.pop_back();
        return top;
    }
    bool empty() const { return data_.empty(); }

private:
    std::vector<T> data_;
};`],

  ['cs', `using System;
using System.Linq;

namespace Demo
{
    class Program
    {
        static void Main(string[] args)
        {
            var words = Console.ReadLine().Split(' ');
            foreach (var g in words.GroupBy(w => w.Length).OrderBy(g => g.Key))
            {
                Console.WriteLine($"{g.Key}: {string.Join(", ", g)}");
            }
        }
    }
}`],

  ['cs', `public class Player : MonoBehaviour
{
    [SerializeField] private float speed = 5f;
    public int Health { get; private set; } = 100;

    void Update()
    {
        float x = Input.GetAxis("Horizontal");
        transform.Translate(Vector3.right * x * speed * Time.deltaTime);
    }
}`],

  ['go', `package main

import (
\t"fmt"
\t"log"
\t"net/http"
)

func main() {
\thttp.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
\t\tfmt.Fprintf(w, "Hello, %s!", r.URL.Path[1:])
\t})
\tlog.Fatal(http.ListenAndServe(":8080", nil))
}
`],

  ['go', `func (s *Store) Get(id string) (*Item, error) {
\ts.mu.RLock()
\tdefer s.mu.RUnlock()
\titem, ok := s.items[id]
\tif !ok {
\t\treturn nil, fmt.Errorf("item %q not found", id)
\t}
\treturn item, nil
}`],

  ['rs', `use std::collections::HashMap;
use std::io::{self, BufRead};

fn main() {
    let mut counts: HashMap<String, usize> = HashMap::new();
    for line in io::stdin().lock().lines() {
        let line = line.unwrap();
        for word in line.split_whitespace() {
            *counts.entry(word.to_lowercase()).or_insert(0) += 1;
        }
    }
    println!("{:?}", counts);
}`],

  ['rs', `impl Shape for Circle {
    fn area(&self) -> f64 {
        std::f64::consts::PI * self.r * self.r
    }
}`],

  ['rb', `class Invoice < ApplicationRecord
  belongs_to :customer
  has_many :lines, dependent: :destroy

  validates :number, presence: true, uniqueness: true

  def total
    lines.sum { |l| l.quantity * l.price }
  end
end`],

  ['rb', `require 'json'

names = JSON.parse(File.read('people.json')).map { |p| p['name'] }
names.sort.each_with_index do |name, i|
  puts "#{i + 1}. #{name}"
end`],

  ['toml', `[package]
name = "wordcount"
version = "0.1.0"
edition = "2021"

[dependencies]
clap = { version = "4.5", features = ["derive"] }
serde = "1"

[[bin]]
name = "wc2"
path = "src/main.rs"`],

  ['ini', `; player settings
[Display]
Width=1920
Height=1080
Fullscreen=1

[Audio]
Volume=80
Device=default`],

  ['ini/conf', `[Unit]
Description=Photo sync
After=network-online.target

[Service]
ExecStart=/usr/local/bin/photosync --watch /srv/photos
Restart=on-failure

[Install]
WantedBy=multi-user.target`],

  ['ics', `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Example Corp//Calendar//EN
BEGIN:VEVENT
UID:20250612T090000-1@example.com
DTSTAMP:20250601T120000Z
DTSTART:20250612T090000Z
DTEND:20250612T100000Z
SUMMARY:Dentist
LOCATION:14 Station Road
END:VEVENT
END:VCALENDAR
`],

  ['vcf', `BEGIN:VCARD
VERSION:3.0
N:Okafor;Chidi;;;
FN:Chidi Okafor
ORG:Example Ltd
TEL;TYPE=CELL:+44 7700 900456
EMAIL:chidi@example.com
END:VCARD`],

  ['srt', `1
00:00:01,200 --> 00:00:03,800
Did you hear that?

2
00:00:04,100 --> 00:00:06,000
<i>It's only the wind.</i>

3
00:00:07,450 --> 00:00:09,900
The wind doesn't knock.`],

  ['vtt', `WEBVTT

00:00.000 --> 00:02.500
Welcome back to the workshop.

00:02.500 --> 00:06.000 align:start
Today we build a small shelf.`],

  ['diff/patch', `diff --git a/src/app.js b/src/app.js
index 3f1c2ab..9be04d1 100644
--- a/src/app.js
+++ b/src/app.js
@@ -12,7 +12,7 @@ function load(url) {
   return fetch(url)
     .then(r => {
-      if (r.status !== 200) throw new Error('failed');
+      if (!r.ok) throw new Error('HTTP ' + r.status);
       return r.json();
     });
 }`],

  ['diff/patch', `--- config.old.yml\t2025-01-04 10:12:44.000000000 +0100
+++ config.yml\t2025-01-05 09:01:13.000000000 +0100
@@ -1,4 +1,5 @@
 title: Blog
-theme: minima
+theme: hacker
+lang: en
 paginate: 10
 plugins:`],

  ['tex', `\\documentclass[11pt,a4paper]{article}
\\usepackage[utf8]{inputenc}
\\usepackage{amsmath}

\\title{On Falling Toast}
\\author{A. Baker}

\\begin{document}
\\maketitle

\\section{Introduction}
Toast lands butter side down with probability $p > 0.5$ \\cite{matthews}.

\\begin{equation}
  t = \\sqrt{\\frac{2h}{g}}
\\end{equation}

% TODO: add the figure
\\end{document}`],

  ['tex', `\\begin{itemize}
  \\item First, assume that $n$ is even.
  \\item Then $n = 2k$ for some $k \\in \\mathbb{Z}$.
  \\item Hence $n^2 = 4k^2$ is divisible by \\textbf{four}.
\\end{itemize}`],
];

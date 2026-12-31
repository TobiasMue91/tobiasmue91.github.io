# Cul-de-Slash: where the work stands (temporary folder, goes before the pull request)

`games/cul_de_slash.html` is packed from these parts by `mk.sh` (it holds paths of a scratchpad: copy this folder to `<scratchpad>/src`, adjust the paths in
`mk.sh` and `shot.mjs`, serve the scratchpad on 8098 and the repository on 8099). Edit the parts, not the page.

Done: the whole game from title to ending and second summer; bots finish every build tried; a save survives a reload in mid-fight (desktop, phone).
First critic: first impression 6.5, clarity 4.5, art direction 7, phone 5.5, feel 5. Since then: foes keep 1.4 m away and apart, captions wait for the end of a
fight, a red mark at the edge for a striker out of sight, bins with a dark inside, a throat with ladder and bicycle in the garage, a dragon with neck and wings,
crayon creeping over the street on the title screen, the drawing glides in on a phone. Not shown to a critic yet.

Still to do
- the sleeve is one piece with the weapon: in an overhead swing it points up, with the umbrella its open end shows. Make it a mesh of its own, aimed at an elbow.
- films of: climb, last blow, ending, second summer, plain eyes, mirror, workshop, errands, gates, secrets, sideways phone; reload on the climb, on top, after the end
- a second critic round (at most four in all), every score at least 8 or say so
- every sound offline (peaks, energy under 150 Hz); frame time at every step of imagination; does the resolution come back
- fonts (`util/fonts.py`), og:image number, suite in `test/`, the site's page suites, registration as CLAUDE.md lists it, merge main, pull request
- report honestly: bots need 25 to 55 minutes, 90 to 120 for a person is not proven; pieces that measured weaker than a third: boom, broom (plain), cloth.b,
  counter, edge, glove.a, gust, kick, past, quarrel, shade.b, sword.a, towel, towel.b (measure again, the distances have changed)

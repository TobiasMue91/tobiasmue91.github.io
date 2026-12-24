// Homepage e2e (index.html + arcade.js). Promises:
// - the page loads with no console.error and no uncaught exception;
// - the search box filters the library cards (#cards a.cab) to entries matching the query;
// - its first hits open right under it, in the order of search.js, and work from the keyboard;
// - the showcase has six places, each showing the next game of its list in data/home.json every day by the visitor's calendar,
//   changing at midnight; each tile opens its own game, its pictures exist, no other game's picture is loaded, and the clips
//   come only after the page has loaded, can be paused for good and never start with reduced motion;
// - the showcase, the search and the first tools are on the first screen, on a phone (held sideways, too), a tablet and a laptop;
// - "All games" and the shortcuts under the search set the library's filters; "Five minutes to kill" is the list in data/home.json;
// - Random opens games only;
// - "Last used" is absent until a page was opened from here, then there on the next visit, and can be cleared;
// - every entry stands in one category, the three switches for games add up, and links to the old kinds and tags still filter;
// - every card links to a page that exists (HTTP 200), one card per entry in data/*.json;
// - the footer links statically (in the served HTML, not built by JS) to games/ and tools/,
//   and those hub pages link to every entry, because that is the path crawlers take.
// Run: npx http-server -p 8099, then npx cypress run --config baseUrl=http://localhost:8099
// The desktop search is hidden at <=1000px, so the viewport is set wider than that.

const QUERY = 'sudoku';

// With a date the page believes it is that moment, for the showcase of another day.
function visitHome(moment) {
    cy.visit('/', {
        onBeforeLoad(win) {
            cy.stub(win.console, 'error').as('consoleError');
            if (moment) {
                const Real = win.Date;
                win.Date = class extends Real {
                    constructor(...a) { super(...(a.length ? a : [moment])); }
                    static now() { return moment; }
                };
            }
        },
    });
    cy.get('#cards a.cab').should('have.length.greaterThan', 0);
}

describe('Homepage', () => {
    beforeEach(() => {
        cy.viewport(1280, 900);
    });

    afterEach(() => {
        cy.get('@consoleError').then((stub) => {
            const calls = stub.getCalls().map((c) => c.args.map(String).join(' '));
            expect(calls, 'console.error calls').to.deep.equal([]);
        });
    });

    it('search filters the cards', () => {
        visitHome();
        cy.get('#cards a.cab').its('length').then((before) => {
            cy.get('#srch').type(QUERY);
            cy.get('#cards a.cab').should(($cabs) => {
                expect($cabs.length).to.be.greaterThan(0);
                expect($cabs.length).to.be.lessThan(before);
            });
        });
        cy.get('#browseTotal').invoke('text').then((total) => {
            cy.get('#cards a.cab').should('have.length', Number(total));
        });
        cy.get('#cards a.cab:visible').should('have.length.greaterThan', 0);
        // The cards are what search.js finds in the data, in its order.
        cy.request('data/games.json').then(({ body: games }) => {
            cy.request('data/tools.json').then(({ body: tools }) => {
                cy.window().then((win) => {
                    const expected = win.CatalogueSearch.find([...games, ...tools], QUERY).list.map((x) => `${x.id}.html`);
                    cy.get('#cards a.cab').then(($cabs) => {
                        expect($cabs.map((i, a) => a.getAttribute('href').split('/').pop()).get()).to.deep.equal(expected);
                    });
                });
            });
        });
        cy.get('#srch').clear();
        cy.get('#cards a.cab').should('have.length.greaterThan', 100);
    });

    it('a category filters the cards, and the switches narrow the games down', () => {
        visitHome();
        cy.request('data/categories.json').then(({ body: categories }) => {
            cy.request('data/games.json').then(({ body: games }) => {
                cy.request('data/tools.json').then(({ body: tools }) => {
                    // One place for everything: the counts beside the categories add up to the catalogue.
                    cy.get('#kindList [data-kind]').should(($li) => {
                        expect($li.map((i, li) => li.dataset.kind).get()).to.deep.equal([...categories.games, ...categories.tools].map((c) => c.id));
                        const n = $li.map((i, li) => Number(li.querySelector('.n').textContent)).get();
                        expect(n.reduce((a, b) => a + b)).to.equal(games.length + tools.length);
                    });
                    cy.get('#kindList [data-kind="puzzle-logic"]').click();
                    cy.get('#cards a.cab').should('have.length', games.filter((x) => x.category === 'puzzle-logic').length);
                    cy.location('search').should('equal', '?kind=puzzle-logic');
                    cy.get('#playList [data-play="daily"]').click();
                    cy.location('search').should('equal', '?kind=puzzle-logic&play=daily');
                    cy.window().then((win) => {
                        const daily = win.Daily.GAMES.map((g) => g.id);
                        cy.get('#cards a.cab').should('have.length', games.filter((x) => x.category === 'puzzle-logic' && daily.includes(x.id)).length);
                    });
                    cy.get('#playList [data-play="ai"]').click();
                    cy.get('#kindList [data-kind="puzzle-logic"]').click();
                    cy.get('#playList [data-play="daily"]').click();
                    cy.get('#cards a.cab').should('have.length', games.filter((x) => x.aiPowered).length);
                    cy.get('#filterBannerClear').click();
                    cy.location('search').should('equal', '');
                    // Tools have no such switches.
                    cy.get('#typeList [data-type="tool"]').click();
                    cy.get('#playList').should('not.be.visible');
                    cy.get('#kindList [data-kind]').should('have.length', categories.tools.length);
                    // The folded list of all tools names the same categories.
                    cy.get('#ledger .ledger-row').should(($rows) => {
                        const names = Object.fromEntries(categories.tools.map((c) => [c.id, c.name]));
                        const shown = Object.fromEntries($rows.map((i, a) => [[a.getAttribute('href').split('/').pop().replace('.html', ''), a.querySelector('.c').textContent]]).get());
                        expect(shown).to.deep.equal(Object.fromEntries(tools.map((x) => [x.id, names[x.category]])));
                    });
                });
            });
        });
    });

    it('links to the old kinds and tags still filter as before', () => {
        cy.request('data/games.json').then(({ body: games }) => {
            cy.request('data/tools.json').then(({ body: tools }) => {
                const all = [...games, ...tools];
                [
                    ['?type=game&kind=card', games.filter((x) => (x.categories || []).includes('card'))],
                    ['?kind=converter', all.filter((x) => (x.categories || []).includes('converter'))],
                    ['?type=game&tag=multiplayer', games.filter((x) => x.tags.includes('multiplayer'))],
                    ['?tag=retro', all.filter((x) => x.tags.includes('retro'))],
                ].forEach(([address, expected]) => {
                    cy.visit('/' + address, { onBeforeLoad(win) { cy.stub(win.console, 'error').as('consoleError'); } });
                    cy.get('#cards a.cab').should('have.length', expected.length);
                    cy.get('#filterBanner').should('be.visible');
                    cy.location('search').should('equal', address);
                });
            });
        });
        // The old sections of games/ and tools/ still have a place to land.
        cy.request('games/').its('body').should('contain', 'id="puzzle"').and('contain', 'id="multiplayer"');
        cy.request('tools/').its('body').should('contain', 'id="developer"').and('contain', 'id="more"');
    });

    it('hits open under the search box and work from the keyboard', () => {
        visitHome();
        cy.get('#hits').should('not.be.visible');
        cy.get('#srch').type('pdf');
        cy.get('#hits a.hit').should('have.length.greaterThan', 3);
        cy.request('data/games.json').then(({ body: games }) => {
            cy.request('data/tools.json').then(({ body: tools }) => {
                cy.window().then((win) => {
                    const expected = win.CatalogueSearch.find([...games, ...tools], 'pdf').list.map((x) => `${x.id}.html`);
                    cy.get('#hits a.hit:not(.all)').then(($hits) => {
                        const shown = $hits.map((i, a) => a.getAttribute('href').split('/').pop()).get();
                        expect(shown).to.deep.equal(expected.slice(0, shown.length));
                    });
                });
            });
        });
        cy.get('#srch').type('{downArrow}{downArrow}').should('have.attr', 'aria-activedescendant', 'hit1');
        cy.get('#hit1').should('have.attr', 'aria-selected', 'true');
        cy.get('#srch').type('{esc}').should('have.value', 'pdf').and('have.attr', 'aria-expanded', 'false');
        cy.get('#hits').should('not.be.visible');
    });

    it('the showcase opens its own games', () => {
        cy.request('data/home.json').then(({ body: home }) => {
            expect(home.showcase).to.have.length(6);
            // ten minutes before and after a midnight, and a day in summer time
            [[2026, 11, 25, 23, 50], [2026, 11, 26, 0, 10], [2027, 6, 1, 0, 10]].forEach((when) => {
                visitHome(new Date(...when).getTime());
                const day = Date.UTC(when[0], when[1], when[2]) / 864e5;
                const ids = home.showcase.map(({ games }) => games[day % games.length].id);
                cy.get('#featured a[data-clip]').then(($tiles) => {
                    expect($tiles.map((i, a) => a.getAttribute('href')).get()).to.deep.equal(ids.map((id) => `games/${id}.html`));
                });
                cy.window().then((win) => {
                    const loaded = win.performance.getEntriesByType('resource').map((r) => r.name).filter((n) => /img\/showcase\//.test(n));
                    expect(loaded.filter((n) => !ids.some((id) => n.includes(`/${id}.`) || n.includes(`/${id}_s.`)))).to.deep.equal([]);
                });
            });
            home.showcase.forEach(({ games }, i) => games.forEach(({ id }) => {
                (i ? ['_s.webp', '_s.webm', '_s.mp4'] : ['_s.webp', '.webp', '.webm', '.mp4']).forEach((file) => {
                    cy.request({ method: 'HEAD', url: `img/showcase/${id}${file}` }).its('status').should('equal', 200);
                });
            }));
        });
        // The served page holds stills only; the big clip is added by the script and can be stopped, also for the next visit.
        cy.request('/').its('body').should('not.contain', '<video');
        cy.get('#featured .big video').should('exist');
        cy.get('.show-stop').click().should('have.attr', 'aria-label', 'Play the previews');
        cy.get('#featured .big video').should(($v) => expect($v[0].paused).to.equal(true));
        visitHome();
        cy.get('.show-stop').should('have.attr', 'aria-label', 'Play the previews');
        cy.get('#featured video').should('not.exist');
    });

    it('the showcase, the search and the first tools share the first screen', () => {
        [[1440, 900], [1024, 768], [768, 954], [390, 664], [844, 340]].forEach(([width, height], i) => {
            cy.viewport(width, height);
            visitHome(Date.UTC(2026, 11, 26 + i, 12)); // the five games of the big place, one each
            ['#featured .big a', '#featured .all a', '#find .find-box', '.tasks.tool a'].forEach((part) => {
                cy.get(part).first().should(($el) => {
                    const box = $el[0].getBoundingClientRect();
                    expect(box.bottom, `${part} at ${width} x ${height}`).to.be.at.most(height);
                    expect(box.right).to.be.at.most(width);
                    expect(box.height).to.be.above(30);
                });
            });
            cy.document().should((doc) => expect(doc.documentElement.scrollWidth).to.be.at.most(width));
        });
    });

    it('the showcase stands still for reduced motion', () => {
        cy.visit('/', {
            onBeforeLoad(win) {
                cy.stub(win.console, 'error').as('consoleError');
                const real = win.matchMedia.bind(win);
                win.matchMedia = (q) => (/reduced-motion/.test(q)
                    ? { matches: true, media: q, addEventListener() {}, removeEventListener() {} } : real(q));
            },
        });
        cy.get('#cards a.cab').should('have.length.greaterThan', 0);
        cy.wait(1500);
        cy.get('#featured video').should('not.exist');
        cy.get('.show-stop').should('not.be.visible');
    });

    it('the ways in set the filters', () => {
        visitHome();
        cy.get('#featured .all a').click();
        cy.location('search').should('equal', '?type=game');
        cy.request('data/games.json').then(({ body: games }) => {
            cy.get('#cards a.cab').should('have.length', games.length);
            cy.contains('.tasks a', 'Cards & board games').click();
            cy.location('search').should('equal', '?type=game&kind=cards-board-dice');
            cy.get('#cards a.cab').should('have.length', games.filter((x) => x.category === 'cards-board-dice').length);
        });
        // Every shortcut leads to something.
        cy.get('.tasks [data-go]').each(($a) => {
            cy.wrap($a).click();
            cy.get('#cards a.cab').should('have.length.greaterThan', 0);
        });
    });

    it('five minutes to kill is the hand-picked list, in its order', () => {
        visitHome();
        cy.contains('.tasks a', 'Five minutes to kill').click();
        cy.location('search').should('equal', '?type=game&list=five-minutes');
        cy.request('data/home.json').then(({ body: home }) => {
            cy.get('#cards a.cab').should(($cabs) => {
                expect($cabs.map((i, a) => a.getAttribute('href').split('/').pop()).get()).to.deep.equal(home.five_minutes.map((id) => `${id}.html`));
            });
        });
        // The filter it replaces still answers its old address.
        cy.visit('/?type=game&tag=fast-paced', { onBeforeLoad(win) { cy.stub(win.console, 'error').as('consoleError'); } });
        cy.request('data/games.json').then(({ body: games }) => {
            cy.get('#cards a.cab').should('have.length', games.filter((x) => x.tags.includes('fast-paced')).length);
        });
    });

    it('random opens games only', () => {
        visitHome();
        cy.window().then((win) => {
            cy.stub(win, 'open').as('open');
        });
        for (let i = 0; i < 12; i++) cy.get('#luckyBtn').click();
        cy.get('@open').should((open) => {
            open.getCalls().forEach((c) => expect(c.args[0]).to.contain('/games/'));
            expect(open.callCount).to.equal(12);
        });
    });

    it('last used appears once something was opened, and can be cleared', () => {
        visitHome();
        cy.get('#recent').should('not.be.visible');
        cy.get('#cards a.cab').first().then(($a) => {
            // Followed by the site's own listeners only: the test stays on this page.
            $a[0].ownerDocument.addEventListener('click', (e) => e.preventDefault());
            const file = $a.attr('href').split('/').pop();
            cy.wrap($a).click();
            visitHome();
            cy.get('#recentList a').should('be.visible').and('have.length', 1)
                .invoke('attr', 'href').should('contain', file);
        });
        cy.get('#recentClear').click();
        cy.get('#recent').should('not.be.visible');
        visitHome();
        cy.get('#recent').should('not.be.visible');
    });

    it('every card links to an existing page', () => {
        visitHome();
        cy.request('data/games.json').then(({ body: games }) => {
            cy.request('data/tools.json').then(({ body: tools }) => {
                cy.get('#cards a.cab').should('have.length', games.length + tools.length);
            });
        });
        cy.get('#cards a.cab').then(($cabs) => {
            const hrefs = [...new Set($cabs.map((i, a) => a.getAttribute('href')).get())];
            expect(hrefs.every(Boolean), 'every card has an href').to.equal(true);
            hrefs.forEach((href) => {
                cy.request({ url: href, failOnStatusCode: false }).then((res) => {
                    expect(res.status, href).to.equal(200);
                });
            });
        });
    });

    it('footer links statically to games/ and tools/, which list every entry', () => {
        visitHome();
        cy.request('/').then(({ body }) => {
            const doc = new DOMParser().parseFromString(body, 'text/html');
            const footer = [...doc.querySelectorAll('footer a')].map((a) => a.getAttribute('href'));
            expect(footer, 'footer links in the served HTML').to.include.members(['games/', 'tools/']);
        });
        [['games/', 'data/games.json', 'games/'], ['tools/', 'data/tools.json', 'tools/']].forEach(([hub, json, dir]) => {
            cy.request(json).then(({ body: entries }) => {
                cy.request(hub).then(({ status, body }) => {
                    expect(status, hub).to.equal(200);
                    const doc = new DOMParser().parseFromString(body, 'text/html');
                    const files = new Set([...doc.querySelectorAll('a[href]')]
                        .map((a) => a.getAttribute('href').split(/[?#]/)[0].split('/').pop()));
                    const missing = entries.filter((x) => !files.has(`${x.id}.html`)).map((x) => dir + x.id);
                    expect(missing, `entries ${hub} does not link`).to.deep.equal([]);
                });
            });
        });
    });
});

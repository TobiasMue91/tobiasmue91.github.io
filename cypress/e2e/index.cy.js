// Homepage e2e (index.html + arcade.js). Promises:
// - the page loads with no console.error and no uncaught exception;
// - the search box filters the library cards (#cards a.cab) to entries matching the query;
// - every card links to a page that exists (HTTP 200), one card per entry in data/*.json;
// - the footer links statically (in the served HTML, not built by JS) to games/ and tools/,
//   and those hub pages link to every entry, because that is the path crawlers take.
// Run: npx http-server -p 8099, then npx cypress run --config baseUrl=http://localhost:8099
// The desktop search is hidden at <=1000px, so the viewport is set wider than that.

const QUERY = 'sudoku';

function visitHome() {
    cy.visit('/', {
        onBeforeLoad(win) {
            cy.stub(win.console, 'error').as('consoleError');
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

    it('a kind filters the cards', () => {
        visitHome();
        cy.get('#kindList [data-kind="puzzle"]').click();
        cy.request('data/games.json').then(({ body: games }) => {
            cy.request('data/tools.json').then(({ body: tools }) => {
                const expected = [...games, ...tools].filter((x) => x.categories.includes('puzzle')).length;
                cy.get('#cards a.cab').should('have.length', expected);
            });
        });
        cy.location('search').should('contain', 'kind=puzzle');
        cy.get('#filterBannerClear').click();
        cy.location('search').should('equal', '');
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

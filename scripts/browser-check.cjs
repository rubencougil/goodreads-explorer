const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { test, before, after } = require('node:test');
const { chromium } = require('playwright');

const publicDir = path.join(__dirname, '..', 'public');
const contentTypes = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
let browser;
let server;
let baseUrl;
const fixture = {
  profile: { displayName: '<img src=x onerror="window.injected=true">' },
  library: {
    lastSyncedAt: '2026-02-01T00:00:00Z',
    books: Array.from({ length: 53 }, (_, index) => ({
      title: index === 0 ? '<img src=x onerror="window.injected=true">' : `Book ${index}`,
      author: 'Writer',
      rating: index === 0 ? null : 4,
      averageRating: 4.2,
      pages: 200,
      year: '2000',
      dateRead: index % 2 ? '2026-02-01' : '2025-12-01',
      exclusiveShelf: index === 0 ? 'currently-reading' : 'read',
      bookshelves: ['fiction'],
      url: index === 0 ? 'javascript:alert(1)' : 'https://www.goodreads.com/book/show/123',
      authorUrl: 'javascript:alert(1)',
      coverUrl: ''
    }))
  }
};
const topFixture = {
  library: {
    books: [
      ...Array.from({ length: 12 }, (_, index) => ({
        bookId: `book-${index + 1}`,
        title: `Lectura ${String(index + 1).padStart(2, '0')}`,
        author: 'Autora Álvarez',
        year: '1897',
        dateRead: '2026-01-01',
        coverUrl: `https://covers.test/${index + 1}.svg`
      })),
      { bookId: 'old', title: 'Publicado en 2026 pero leído antes', year: '2026', dateRead: '2025-12-31' },
      { bookId: 'undated', title: 'Sin fecha de lectura', year: '2026', dateAdded: '2026-01-01' }
    ]
  }
};
const coverSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="200" height="300" fill="#00635d"/><path d="M25 25h150v250H25z" fill="none" stroke="#d9bc83" stroke-width="3"/><text x="100" y="140" fill="#f4f1ea" text-anchor="middle" font-family="serif" font-size="24">Una lectura</text></svg>';

before(async () => {
  server = http.createServer(async (request, response) => {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    const file = path.resolve(publicDir, `.${pathname === '/' ? '/index.html' : pathname}`);
    if (!file.startsWith(`${publicDir}${path.sep}`)) {
      response.writeHead(403).end();
      return;
    }
    try {
      const content = await readFile(file);
      response.writeHead(200, { 'Content-Type': contentTypes[path.extname(file)] || 'application/octet-stream' }).end(content);
    } catch (error) {
      response.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  if (server) {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

async function createPage(t, viewport = { width: 390, height: 844 }) {
  const context = await browser.newContext({ viewport, timezoneId: 'Pacific/Honolulu' });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, [], 'No uncaught browser errors'));
  await page.route('**/data/library.json', (route) => route.fulfill({ json: fixture }));
  return page;
}

async function createTopPage(t, viewport = { width: 1440, height: 1000 }) {
  const page = await createPage(t, viewport);
  await page.route('**/data/library.json', (route) => route.fulfill({ json: topFixture }));
  await page.route('https://covers.test/**', (route) => route.fulfill({
    contentType: 'image/svg+xml', headers: { 'Access-Control-Allow-Origin': '*' }, body: coverSvg
  }));
  return page;
}

async function addTopBooks(page, count) {
  for (let index = 0; index < count; index++) {
    await page.locator('#top-candidates button:not(:disabled)').first().click();
  }
}

async function waitForTopImage(page) {
  await page.waitForFunction(() => !document.getElementById('top-download').disabled);
}

async function downloadTop(page, width, height, filename) {
  const pending = page.waitForEvent('download');
  await page.locator('#top-download').click();
  const download = await pending;
  assert.equal(download.suggestedFilename(), filename);
  const jpeg = await readFile(await download.path());
  assert.equal(jpeg.readUInt16BE(0), 0xffd8, 'The downloaded file is a JPEG');
  const dimensions = await page.evaluate(async (base64) => {
    const response = await fetch(`data:image/jpeg;base64,${base64}`);
    const bitmap = await createImageBitmap(await response.blob());
    const dimensions = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return dimensions;
  }, jpeg.toString('base64'));
  assert.deepEqual(dimensions, { width, height });
}

for (const [name, viewport, pageSize] of [
  ['mobile', { width: 390, height: 844 }, 12],
  ['desktop', { width: 1440, height: 1000 }, 24]
]) {
  test(`${name}: filters, batch loading, literal titles and safe links`, async (t) => {
    const page = await createPage(t, viewport);
    await page.goto(baseUrl);
    await page.locator('.book-card:not(.is-skeleton)').first().waitFor();
    assert.equal(await page.locator('.book-card').count(), pageSize);
    const card = page.locator('.book-card').filter({ hasText: '<img src=x' });
    assert.equal(await card.locator('.book-title').textContent(), fixture.library.books[0].title);
    assert.equal(await card.locator('.book-title img').count(), 0);
    assert.equal(await card.locator('.your-rating').textContent(), 'Tu nota: Sin nota');
    assert.equal(await page.locator('a[href^="javascript:"]').count(), 0);
    assert.equal(await page.evaluate(() => window.injected), undefined);
    assert.equal(await card.locator('.book-cover-link').getAttribute('aria-label'), `Ver ${fixture.library.books[0].title} en Goodreads`);
    if (name === 'mobile') {
      const search = await page.locator('#search-input').boundingBox();
      const results = await page.locator('#results').boundingBox();
      assert.ok(search.y < results.y && search.y < viewport.height, 'Search precedes results and is visible');
      await page.locator('#filters-toggle').click();
      assert.equal(await page.locator('#filters-toggle').getAttribute('aria-expanded'), 'true');
    }
    await page.locator('#search-input').fill('no match');
    await page.locator('#empty-state').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#load-more').isVisible(), false);
    await page.locator('#search-input').fill('');
    await page.locator('#read-year-filter').selectOption('2025');
    assert.equal(await page.locator('#results-meta').textContent(), '27 de 53 libros');
    await page.locator('#read-year-filter').selectOption('all');
    await page.evaluate(() => loadObserver?.disconnect());
    await page.locator('#load-more-button').dispatchEvent('click');
    assert.equal(await page.locator('.book-card').count(), pageSize * 2);
    assert.equal(await page.locator('#results').getAttribute('aria-busy'), null);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  });
}

test('statistics include empty months, UTC years, and accessible keyboard tooltips', async (t) => {
  const page = await createPage(t);
  await page.goto(`${baseUrl}/stats.html`);
  await page.locator('.timeline-hitbox').first().waitFor();
  assert.equal(await page.locator('#stats-books').textContent(), '53');
  assert.equal(await page.locator('.timeline-hitbox').count(), 3);
  assert.equal(await page.locator('.timeline-hitbox').nth(1).getAttribute('data-value'), '0');
  assert.match(await page.locator('#year-list').textContent(), /2026/);
  const point = page.locator('.timeline-hitbox').first();
  assert.match(await point.getAttribute('aria-label'), /2025: 27 libros/);
  await point.focus();
  await page.locator('.timeline-tooltip').waitFor({ state: 'visible' });
  await point.press('Escape');
  assert.equal(await page.locator('.timeline-tooltip').isVisible(), false);
  const panels = await page.locator('.stats-grid > .panel').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().toJSON()));
  assert.ok(panels[2].y >= panels[1].bottom, 'Statistics stack vertically on mobile');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
});

test('automatic scrolling appends books without replacing the existing cards', async (t) => {
  const page = await createPage(t);
  await page.goto(baseUrl);
  await page.locator('.book-card:not(.is-skeleton)').first().waitFor();
  await page.locator('.book-card').first().evaluate((node) => { node.dataset.original = 'true'; });
  await page.locator('#load-more').scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelectorAll('.book-card').length >= 24);
  assert.equal(await page.locator('.book-card').first().getAttribute('data-original'), 'true');
});

test('search stays available with collapsed filters and clearing restores every control', async (t) => {
  const page = await createPage(t, { width: 768, height: 900 });
  await page.goto(baseUrl);
  await page.locator('.book-card:not(.is-skeleton)').first().waitFor();
  assert.equal(await page.locator('#filter-panel').isVisible(), false);
  assert.equal(await page.locator('#search-input').isVisible(), true);
  await page.locator('#filters-toggle').click();
  assert.equal(await page.locator('#shelf-filter').evaluate((node) => node === document.activeElement), true);
  await page.keyboard.press('Tab');
  assert.equal(await page.locator('#status-filter').evaluate((node) => node === document.activeElement), true);
  for (const [id, value] of [
    ['shelf-filter', 'fiction'], ['status-filter', 'read'], ['rating-filter', '4'],
    ['year-filter', '2000'], ['read-year-filter', '2025'], ['sort-by', 'title-asc']
  ]) {
    await page.locator(`#${id}`).selectOption(value);
  }
  await page.locator('#search-input').fill('Book 2');
  await page.locator('#clear-filters').click();
  assert.equal(await page.locator('#results-meta').textContent(), '53 de 53 libros');
  assert.equal(await page.locator('#search-input').inputValue(), '');
  assert.equal(await page.locator('#sort-by').inputValue(), 'date-read-desc');
  for (const id of ['shelf-filter', 'status-filter', 'year-filter', 'read-year-filter']) {
    assert.equal(await page.locator(`#${id}`).inputValue(), 'all');
  }
  assert.equal(await page.locator('#rating-filter').inputValue(), '0');
  assert.equal(await page.locator('#search-input').evaluate((node) => node === document.activeElement), true);
  await page.locator('#read-year-filter').focus();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#filter-panel').isVisible(), false);
  assert.equal(await page.locator('#filters-toggle').getAttribute('aria-expanded'), 'false');
  assert.equal(await page.locator('#filters-toggle').evaluate((node) => node === document.activeElement), true);
  await page.locator('#search-input').fill('no match');
  await page.locator('#clear-empty-filters').click();
  assert.equal(await page.locator('#empty-state').isVisible(), false);
  assert.equal(await page.locator('#results-meta').textContent(), '53 de 53 libros');
});

test('filter controls work during a pending library load and keep their open state', async (t) => {
  const page = await createPage(t);
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await page.route('**/data/library.json', async (route) => {
    await gate;
    await route.fulfill({ json: fixture });
  });
  try {
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await page.locator('#filters-toggle').click();
    assert.equal(await page.locator('#filter-panel').isVisible(), true);
    assert.equal(await page.locator('#shelf-filter').evaluate((node) => node === document.activeElement), true);
  } finally {
    release();
    await page.waitForFunction(() => document.getElementById('results').getAttribute('aria-busy') === null);
  }
  assert.equal(await page.locator('#filter-panel').isVisible(), true);
  await page.locator('#rating-filter').focus();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#filter-panel').waitFor({ state: 'hidden' });
  assert.equal(await page.locator('#filters-toggle').evaluate((node) => node === document.activeElement), true);
});

test('mobile navigation opens, closes accessibly and follows the selected page', async (t) => {
  const page = await createPage(t);
  await page.goto(baseUrl);
  const toggle = page.locator('#nav-menu-toggle');
  const navigation = page.locator('#top-nav');
  assert.equal(await navigation.isVisible(), false);
  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  assert.equal(await navigation.isVisible(), true);
  await navigation.locator('a').last().focus();
  await page.keyboard.press('Escape');
  assert.equal(await navigation.isVisible(), false);
  assert.equal(await toggle.evaluate((node) => node === document.activeElement), true);
  await toggle.click();
  await page.locator('h1').click();
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  await toggle.click();
  await navigation.getByRole('link', { name: 'Estadísticas' }).click();
  await page.waitForURL('**/stats.html');
  assert.equal(await navigation.isVisible(), false);
  assert.equal(await navigation.locator('[aria-current="page"]').textContent(), 'Estadísticas');
});

test('desktop headers stay aligned across pages and short screens can reach all filters', async (t) => {
  const page = await createPage(t, { width: 1024, height: 600 });
  const positions = [];
  for (const pathname of ['/', '/stats.html', '/sync.html', '/top.html']) {
    await page.goto(`${baseUrl}${pathname}`);
    positions.push(await page.locator('#top-nav').boundingBox());
    assert.equal(await page.locator('#nav-menu-toggle').isVisible(), false);
  }
  for (const position of positions.slice(1)) assert.deepEqual(position, positions[0]);
  await page.goto(baseUrl);
  await page.locator('.book-card:not(.is-skeleton)').first().waitFor();
  await page.locator('#clear-filters').scrollIntoViewIfNeeded();
  const clear = await page.locator('#clear-filters').boundingBox();
  assert.ok(clear.y >= 72 && clear.y + clear.height <= 600, 'All sidebar controls are reachable below the sticky header');
});

test('the best reading year is computed across the full history, not just the visible twelve years', async (t) => {
  const page = await createPage(t);
  const books = Array.from({ length: 33 }, (_, index) => ({
    ...fixture.library.books[1],
    dateRead: `${index < 20 ? 2000 : 2001 + index}-01-01`
  }));
  await page.route('**/data/library.json', (route) => route.fulfill({ json: { library: { books } } }));
  await page.goto(`${baseUrl}/stats.html`);
  const bestYear = page.locator('.summary-chip').filter({ hasText: 'Año más lector' });
  await bestYear.waitFor();
  assert.match(await bestYear.textContent(), /2000 · 20/);
  assert.equal(await page.locator('#year-list .bar-row').count(), 12);
});

test('all pages fit narrow phone, tablet and desktop widths', async (t) => {
  const page = await createPage(t);
  for (const width of [320, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const pathname of ['/', '/stats.html', '/sync.html', '/top.html']) {
      await page.goto(`${baseUrl}${pathname}`);
      await page.waitForFunction(() => {
        const results = document.querySelector('#results');
        return results ? results.getAttribute('aria-busy') === null
          : document.querySelector('#stats-books')?.textContent === '53'
            || document.querySelector('#sync-summary')?.getAttribute('aria-busy') === null
            || document.querySelector('#top-editor')?.getAttribute('aria-busy') === 'false';
      });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true,
        `${pathname} must not overflow at ${width}px`);
    }
  }
});

test('an empty library is not treated as a loading failure on any page', async (t) => {
  const page = await createPage(t);
  await page.route('**/data/library.json', (route) => route.fulfill({ json: { library: { books: [] } } }));
  await page.goto(baseUrl);
  await page.locator('#empty-state').waitFor({ state: 'visible' });
  assert.equal(await page.locator('#error-state').isVisible(), false);
  await page.goto(`${baseUrl}/stats.html`);
  await page.waitForFunction(() => document.querySelector('#stats-books').textContent === '0');
  assert.equal(await page.locator('.timeline-hitbox').count(), 0);
  assert.equal(await page.locator('#retry-button').isVisible(), false);
  await page.goto(`${baseUrl}/sync.html`);
  await page.waitForFunction(() => document.querySelector('#sync-summary').getAttribute('aria-busy') === null);
  assert.match(await page.locator('#sync-summary').textContent(), /Libros0/);
  assert.equal(await page.locator('#retry-button').isVisible(), false);
  await page.goto(`${baseUrl}/top.html`);
  await page.waitForFunction(() => document.querySelector('#top-editor').getAttribute('aria-busy') === 'false');
  assert.match(await page.locator('#top-load-status').textContent(), /No hay libros con fecha de finalización/);
  assert.equal(await page.locator('#top-year').isDisabled(), true);
  assert.equal(await page.locator('#top-download').isDisabled(), true);
  assert.equal(await page.locator('#top-retry').isVisible(), false);
});

test('delayed data does not cause large mobile layout shifts', async (t) => {
  const page = await createPage(t, { width: 412, height: 823 });
  await page.addInitScript(() => {
    window.layoutShiftScore = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (!entry.hadRecentInput) {
          window.layoutShiftScore += entry.value;
        }
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });
  await page.route('**/data/library.json', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    await route.fulfill({ json: { ...fixture, profile: { displayName: 'Mi biblioteca' } } });
  });
  for (const pathname of ['/', '/stats.html', '/sync.html', '/top.html']) {
    await page.goto(`${baseUrl}${pathname}`);
    await page.waitForFunction(() => {
      const target = document.querySelector('#results, #summary-chips, #sync-summary, #top-editor');
      return target.getAttribute('aria-busy') === null || target.getAttribute('aria-busy') === 'false';
    });
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.ok(await page.evaluate(() => window.layoutShiftScore < 0.1), `${pathname} must remain stable while loading`);
  }
});

for (const pathname of ['/', '/stats.html', '/sync.html', '/top.html']) {
  test(`${pathname}: failed and malformed data expose a recoverable error`, async (t) => {
    const page = await createPage(t);
    let mode = 'http-error';
    await page.route('**/data/library.json', (route) => {
      if (mode === 'http-error') {
        return route.fulfill({ status: 503, body: 'Unavailable' });
      }
      return route.fulfill({ json: mode === 'malformed' ? { library: {} } : fixture });
    });
    await page.goto(`${baseUrl}${pathname}`);
    const retry = page.locator(pathname === '/top.html' ? '#top-retry' : '#retry-button');
    await retry.waitFor({ state: 'visible' });
    mode = 'malformed';
    await retry.click();
    await page.getByText(/Los datos de la biblioteca no son válidos/).waitFor();
    mode = 'valid';
    await retry.click();
    await retry.waitFor({ state: 'hidden' });
    if (pathname === '/sync.html') {
      await page.waitForFunction(() => document.querySelector('#sync-summary').getAttribute('aria-busy') === null);
    }
    const success = pathname === '/' ? '.book-card:not(.is-skeleton)' : pathname === '/stats.html' ? '.summary-chip'
      : pathname === '/top.html' ? '#top-candidates .top-candidate' : '#sync-summary .stack-item';
    await page.locator(success).first().waitFor();
    assert.equal(await page.evaluate(() => window.injected), undefined);
    if (pathname === '/sync.html') {
      assert.match(await page.locator('#sync-summary').textContent(), /<img src=x/);
      assert.equal(await page.locator('#sync-summary img').count(), 0);
    }
  });
}

test('failed resized covers retry the original and remain named when both requests fail', async (t) => {
  const page = await createPage(t);
  const original = 'https://m.media-amazon.com/images/S/compressed.photo.goodreads.com/books/1i/123.jpg';
  const requests = [];
  await page.route('**/data/library.json', (route) => route.fulfill({
    json: { library: { books: [{ ...fixture.library.books[1], coverUrl: original }] } }
  }));
  await page.route('https://m.media-amazon.com/**', (route) => {
    requests.push(route.request().url());
    return route.fulfill({ status: 404, body: '' });
  });
  await page.goto(baseUrl);
  await page.locator('.book-cover-fallback').waitFor({ state: 'visible' });
  assert.ok(requests.some((url) => /\._SX\d+_\.jpg$/.test(url)));
  assert.ok(requests.includes(original));
  assert.match(await page.locator('.book-cover-link').getAttribute('aria-label'), /Book 1/);
  assert.equal(await page.locator('.book-cover').isVisible(), false);
});

test('reading tops use finish years, manual order and separate persistent drafts', async (t) => {
  const page = await createTopPage(t);
  await page.goto(`${baseUrl}/top.html?year=2026`);
  await page.locator('#top-candidates button').first().waitFor();
  assert.equal(await page.locator('#top-candidates button').count(), 12);
  assert.equal(await page.locator('#top-title').textContent(), 'Mis mejores lecturas de 2026');
  assert.doesNotMatch(await page.locator('#top-candidates').textContent(), /Publicado en 2026|Sin fecha/);
  await page.locator('#top-search').fill('alvarez');
  assert.equal(await page.locator('#top-candidates button').count(), 12);
  await page.locator('#top-search').fill('lectura 01');
  assert.equal(await page.locator('#top-candidates button').count(), 1);
  await page.locator('#top-search').fill('');
  await addTopBooks(page, 5);
  assert.equal(await page.locator('#top-count').textContent(), '5 de 5 seleccionados');
  assert.equal(await page.locator('#top-candidates button:not(:disabled)').count(), 0);
  await page.getByRole('button', { name: 'Bajar Lectura 01', exact: true }).click();
  assert.match(await page.locator('.top-selected-title').first().textContent(), /Lectura 02/);
  await page.locator('#top-author').fill('Mi firma');
  await page.locator('#top-year').selectOption('2025');
  assert.equal(await page.locator('#top-candidates button').count(), 1);
  assert.equal(await page.locator('#top-selection li').count(), 0);
  assert.equal(await page.locator('#top-title').textContent(), 'Mis mejores lecturas de 2025');
  await page.locator('#top-year').selectOption('2026');
  await page.locator('#top-size').selectOption('10');
  assert.equal(await page.locator('#top-selection li').count(), 0);
  await page.locator('#top-size').selectOption('5');
  await page.reload();
  await page.locator('#top-selection li').first().waitFor();
  assert.equal(await page.locator('#top-selection li').count(), 5);
  assert.match(await page.locator('.top-selected-title').first().textContent(), /Lectura 02/);
  assert.equal(await page.locator('#top-author').inputValue(), 'Mi firma');
  await page.getByRole('button', { name: 'Quitar Lectura 02', exact: true }).click();
  assert.equal(await page.locator('#top-count').textContent(), '4 de 5 seleccionados');
  assert.equal(await page.locator('#top-download').isDisabled(), true);
});

test('reload keeps the selected reading year, top size, image format and draft', async (t) => {
  const page = await createTopPage(t);
  await page.goto(`${baseUrl}/top.html?year=2026`);
  await page.locator('#top-candidates button').first().waitFor();
  await page.locator('#top-size').selectOption('10');
  await addTopBooks(page, 3);
  await page.locator('#top-author').fill('Mi firma');
  await page.locator('#top-format').selectOption('x');
  await page.reload();
  await page.locator('#top-candidates button').first().waitFor();
  assert.equal(await page.locator('#top-size').inputValue(), '10');
  assert.equal(await page.locator('#top-format').inputValue(), 'x');
  assert.equal(await page.locator('#top-year').inputValue(), '2026');
  assert.equal(await page.locator('#top-selection li').count(), 3);
  assert.equal(await page.locator('#top-author').inputValue(), 'Mi firma');
  assert.equal(await page.locator('#top-canvas').getAttribute('width'), '1600');
});

test('reading top editor and preview share two desktop columns and stack on mobile', async (t) => {
  const page = await createTopPage(t);
  await page.goto(`${baseUrl}/top.html?year=2026`);
  await page.locator('#top-candidates button').first().waitFor();
  const editor = await page.locator('#top-editor').boundingBox();
  const preview = await page.locator('.top-preview-panel').boundingBox();
  assert.equal(preview.y, editor.y);
  assert.ok(preview.x >= editor.x + editor.width, 'The preview sits alongside the editor, not below it');
  const candidates = page.locator('#top-candidates');
  assert.equal(await candidates.evaluate((node) => node.scrollHeight > node.clientHeight), true);
  const before = await candidates.evaluate((node) => { node.scrollTop = node.scrollHeight; return node.scrollTop; });
  await candidates.locator('button').last().click();
  assert.equal(await candidates.evaluate((node) => node.scrollTop), before);
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileEditor = await page.locator('#top-editor').boundingBox();
  const mobilePreview = await page.locator('.top-preview-panel').boundingBox();
  assert.ok(mobilePreview.y >= mobileEditor.y + mobileEditor.height);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.setViewportSize({ width: 320, height: 844 });
  await page.locator('#nav-menu-toggle').click();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
});

test('both top sizes export actual JPGs in Story and X dimensions', async (t) => {
  const page = await createTopPage(t);
  await page.goto(`${baseUrl}/top.html?year=2026`);
  await page.locator('#top-candidates button').first().waitFor();
  for (const size of ['5', '10']) {
    await page.locator('#top-size').selectOption(size);
    await addTopBooks(page, Number(size));
    for (const format of ['story', 'x']) {
      await page.locator('#top-format').selectOption(format);
      await waitForTopImage(page);
      assert.equal(await page.locator('#top-share').isVisible(), false);
      await downloadTop(page, format === 'story' ? 1080 : 1600, format === 'story' ? 1920 : 1000,
        `mi-top-libros-${size}-2026-${format}.jpg`);
    }
  }
});

test('failed covers block incomplete exports and can be retried', async (t) => {
  const page = await createTopPage(t);
  let failing = true;
  await page.route('https://covers.test/**', (route) => route.fulfill({
    status: failing ? 404 : 200, contentType: 'image/svg+xml',
    headers: { 'Access-Control-Allow-Origin': '*' }, body: failing ? '' : coverSvg
  }));
  await page.goto(`${baseUrl}/top.html?year=2026`);
  await page.locator('#top-candidates button').first().waitFor();
  await addTopBooks(page, 5);
  await page.locator('#top-retry-images').waitFor({ state: 'visible' });
  assert.equal(await page.locator('#top-download').isDisabled(), true);
  failing = false;
  await page.locator('#top-retry-images').click();
  await waitForTopImage(page);
  assert.equal(await page.locator('#top-retry-images').isVisible(), false);
});

test('drafts discard ineligible or duplicate books and keep metadata literal', async (t) => {
  const page = await createTopPage(t);
  await page.addInitScript(() => {
    localStorage.setItem('gr-annual-top:v1:2026:5', JSON.stringify({
      selection: ['id:book-1', 'id:book-1', 'id:old', 'id:undated', 'missing'],
      author: '<img src=x onerror="window.injected=true">'
    }));
  });
  await page.goto(`${baseUrl}/top.html?year=2026`);
  await page.locator('#top-selection li').first().waitFor();
  assert.equal(await page.locator('#top-selection li').count(), 1);
  assert.equal(await page.evaluate(() => window.injected), undefined);
  assert.match(await page.locator('#top-author').inputValue(), /<img src=x/);
  await page.locator('#top-size').selectOption('10');
  await page.evaluate(() => localStorage.setItem('gr-annual-top:v1:2026:5', 'invalid JSON'));
  await page.locator('#top-size').selectOption('5');
  assert.equal(await page.locator('#top-selection li').count(), 0);
});

for (const mode of ['unavailable', 'full']) {
  test(`${mode} storage and missing covers still allow explicitly marked exports`, async (t) => {
    const page = await createTopPage(t);
    await page.addInitScript((mode) => {
      if (mode === 'unavailable') {
        Object.defineProperty(window, 'localStorage', { get() { throw new Error('Storage disabled'); } });
      } else {
        Storage.prototype.setItem = () => { throw new DOMException('Storage full', 'QuotaExceededError'); };
      }
    }, mode);
    await page.route('**/data/library.json', (route) => route.fulfill({
      json: { library: { books: [
        ...topFixture.library.books.slice(0, 5).map((book) => ({ ...book, coverUrl: '' })),
        topFixture.library.books.find((book) => book.bookId === 'old')
      ] } }
    }));
    await page.goto(`${baseUrl}/top.html?year=2026`);
    await page.locator('#top-candidates button').first().waitFor();
    await addTopBooks(page, 5);
    await waitForTopImage(page);
    assert.match(await page.locator('#top-export-status').textContent(), /5 libro.*sin portada/);
    assert.match(await page.locator('#top-draft-status').textContent(), /No se puede guardar/);
    await page.locator('#top-author').fill('Mi firma');
    await page.locator('#top-size').selectOption('10');
    await page.locator('#top-size').selectOption('5');
    await page.locator('#top-year').selectOption('2025');
    await page.locator('#top-year').selectOption('2026');
    assert.equal(await page.locator('#top-selection li').count(), 5);
    assert.equal(await page.locator('#top-author').inputValue(), 'Mi firma');
  });
}

test('native sharing sends the image and cancellation leaves the download available', async (t) => {
  const page = await createTopPage(t);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: () => true });
    Object.defineProperty(navigator, 'share', { value: async ({ files }) => {
      if (window.cancelShare) throw new DOMException('Cancelled', 'AbortError');
      window.sharedTop = { name: files[0].name, type: files[0].type, size: files[0].size };
    } });
  });
  await page.goto(`${baseUrl}/top.html?year=2026`);
  await page.locator('#top-candidates button').first().waitFor();
  await addTopBooks(page, 5);
  await waitForTopImage(page);
  await page.locator('#top-share').click();
  const file = await page.evaluate(() => window.sharedTop);
  assert.equal(file.name, 'mi-top-libros-5-2026-story.jpg');
  assert.equal(file.type, 'image/jpeg');
  assert.ok(file.size > 0);
  await page.evaluate(() => { window.cancelShare = true; });
  await page.locator('#top-share').click();
  assert.match(await page.locator('#top-export-status').textContent(), /cancelado/);
  assert.equal(await page.locator('#top-download').isDisabled(), false);
});

test('changing year while covers load never enables export of a stale selection', async (t) => {
  const page = await createTopPage(t);
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  t.after(() => release());
  await page.route('https://covers.test/**', async (route) => {
    await gate;
    await route.fulfill({ contentType: 'image/svg+xml', headers: { 'Access-Control-Allow-Origin': '*' }, body: coverSvg });
  });
  await page.goto(`${baseUrl}/top.html?year=2026`);
  await page.locator('#top-candidates button').first().waitFor();
  await addTopBooks(page, 5);
  const pending = page.waitForResponse('https://covers.test/5.svg');
  await page.locator('#top-year').selectOption('2025');
  release();
  await (await pending).finished();
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await page.locator('#top-selection li').count(), 0);
  assert.equal(await page.locator('#top-download').isDisabled(), true);
  assert.match(await page.locator('#top-export-status').textContent(), /Selecciona 5 libros/);
});

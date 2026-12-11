const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const context = vm.createContext({ window: {}, URL });
for (const file of ['static-data.js', 'top-data.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', file), 'utf8'), context);
}
const { prepareBooks, booksForYear, normalizeSearch, coverSources } = context.window.GoodreadsTopData;

test('annual tops use the finish year, never publication or added dates', () => {
  const books = prepareBooks([
    { title: 'Classic read this year', year: '1897', dateRead: '2026-01-01' },
    { title: 'Published this year, read earlier', year: '2026', dateRead: '2025-12-31' },
    { title: 'Only added this year', year: '2026', dateAdded: '2026-01-01' },
    { title: 'Broken finish date', dateRead: 'invalid' },
    { title: '', dateRead: '2026-01-01' }
  ]);
  assert.deepEqual(Array.from(booksForYear(books, '2026'), (book) => book.title), ['Classic read this year']);
  assert.deepEqual(Array.from(booksForYear(books, '2025'), (book) => book.title), ['Published this year, read earlier']);
  assert.equal(books.length, 2);
});

test('finish years use UTC consistently with the library and statistics', () => {
  const books = prepareBooks([{ title: 'Boundary', dateRead: '2026-01-01T00:30:00+02:00' }]);
  assert.equal(booksForYear(books, '2025').length, 1);
  assert.equal(booksForYear(books, '2026').length, 0);
});

test('stable book identities remove duplicate records but keep distinct editions', () => {
  const records = [
    { bookId: '1', title: 'Same title', author: 'Writer', dateRead: '' },
    { bookId: '1', title: 'Same title', author: 'Writer', dateRead: '2026-01-01' },
    { bookId: '1', title: 'Same title', author: 'Writer', dateRead: '2026-01-01' },
    { bookId: '2', title: 'Same title', author: 'Writer', dateRead: '2026-01-01' },
    { title: 'No ID', author: 'Writer', dateRead: '2026-01-01', url: 'https://www.goodreads.com/book/show/3' },
    { title: 'No ID', author: 'Writer', dateRead: '2026-01-01', url: 'https://www.goodreads.com/book/show/3' }
  ];
  assert.equal(prepareBooks(records).length, 3);
  const updated = prepareBooks(records.map((book) => ({ ...book, dateRead: '2025-12-01' })));
  assert.deepEqual(Array.from(updated, (book) => book.key), Array.from(prepareBooks(records), (book) => book.key));
});

test('candidate searches match author accents without changing displayed titles', () => {
  assert.equal(normalizeSearch('  ÁlVAREZ '), normalizeSearch('alvarez'));
  const title = '<img src=x onerror=alert(1)>';
  assert.equal(prepareBooks([{ title, dateRead: '2026-01-01', coverUrl: 'javascript:alert(1)' }])[0].title, title);
  assert.equal(prepareBooks([{ title, dateRead: '2026-01-01', coverUrl: 'javascript:alert(1)' }])[0].coverUrl, '');
});

test('cover loading retries resized, original and proxy URLs only for known public hosts', () => {
  const original = 'https://m.media-amazon.com/images/S/compressed.photo.goodreads.com/books/1/2._SY475_.jpg?test=1';
  const sources = Array.from(coverSources(original));
  assert.equal(sources[0], original.replace('._SY475_', '._SX600_'));
  assert.equal(sources[1], original);
  assert.equal(new URL(sources[2]).searchParams.get('url'), original);
  for (const url of ['http://127.0.0.1/cover.jpg', 'https://covers.test/cover.jpg', 'https://goodreads.com.example.test/cover.jpg']) {
    assert.deepEqual(Array.from(coverSources(url)), [url]);
  }
  assert.equal(coverSources('javascript:alert(1)').length, 0);
});

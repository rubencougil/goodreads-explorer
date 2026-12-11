window.GoodreadsTopData = (() => {
  const { parseDate, safeUrl } = window.GoodreadsData;

  function prepareBooks(records) {
    const seen = new Set();
    return records.flatMap((record) => {
      const title = String(record.title || '').trim();
      const author = String(record.author || '').trim();
      const finished = parseDate(record.dateRead);
      if (!title || !finished) return [];
      const id = String(record.bookId || '').trim();
      const url = safeUrl(record.url);
      const key = id ? `id:${id}` : url ? `url:${url}` : `book:${JSON.stringify([title, author, record.year || ''])}`;
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ key, title, author, readYear: String(finished.getUTCFullYear()), coverUrl: safeUrl(record.coverUrl) }];
    }).sort((a, b) => a.title.localeCompare(b.title, 'es', { sensitivity: 'base', numeric: true }) || a.author.localeCompare(b.author, 'es'));
  }

  function booksForYear(books, year) {
    return books.filter((book) => book.readYear === year);
  }

  function normalizeSearch(value) {
    return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleLowerCase('es');
  }

  function coverSources(value) {
    const original = safeUrl(value);
    if (!original) return [];
    const url = new URL(original);
    const sources = [];
    if (/(^|\.)media-amazon\.com$/.test(url.hostname)
      && /\/images\/S\/compressed\.photo\.goodreads\.com\/books\//.test(url.pathname)) {
      sources.push(original.replace(/(?:\._[^/]+_)?\.(jpg|jpeg|png)(?=\?|$)/i, '._SX600_.$1'));
    }
    sources.push(original);
    if (/(^|\.)(media-amazon\.com|ssl-images-amazon\.com|gr-assets\.com|goodreads\.com)$/.test(url.hostname)) {
      sources.push(`https://images.weserv.nl/?url=${encodeURIComponent(original)}&w=600&fit=inside&output=jpg`);
    }
    return [...new Set(sources)];
  }

  return { prepareBooks, booksForYear, normalizeSearch, coverSources };
})();

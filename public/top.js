(() => {
  const { loadLibrary } = window.GoodreadsData;
  const { prepareBooks, booksForYear, normalizeSearch, coverSources } = window.GoodreadsTopData;
  const element = (id) => document.getElementById(`top-${id}`);
  const year = element('year');
  const size = element('size');
  const author = element('author');
  const search = element('search');
  const format = element('format');
  const canvas = element('canvas');
  const download = element('download');
  const share = element('share');
  const retryImages = element('retry-images');
  const imageCache = new Map();
  const memoryDrafts = new Map();
  let library = [];
  let selection = [];
  let blob = null;
  let revision = 0;
  let busy = false;
  let storageUnavailable = false;

  function draftKey() {
    return `gr-annual-top:v1:${year.value}:${size.value}`;
  }

  function storage(operation) {
    try {
      return operation(window.localStorage);
    } catch (error) {
      if (!storageUnavailable) console.warn('No se puede guardar el top en este navegador.', error);
      storageUnavailable = true;
      return null;
    }
  }

  function save() {
    if (!year.value) return;
    const key = draftKey();
    const draft = { selection: [...selection], author: author.value };
    memoryDrafts.set(key, draft);
    storage((local) => local.setItem(key, JSON.stringify(draft)));
    element('draft-status').textContent = storageUnavailable
      ? 'No se puede guardar en el navegador. El borrador se conserva en esta pestaña; descarga tu imagen antes de cerrarla.'
      : 'Borrador guardado en este navegador para este año y tamaño.';
  }

  function annualBooks() {
    return booksForYear(library, year.value);
  }

  function selectedBooks() {
    const byKey = new Map(library.map((book) => [book.key, book]));
    return selection.map((key) => byKey.get(key)).filter(Boolean);
  }

  function restore() {
    let draft;
    const key = draftKey();
    const saved = storage((local) => local.getItem(key));
    try { draft = JSON.parse(saved); } catch { /* Ignore a damaged local draft. */ }
    if (storageUnavailable && memoryDrafts.has(key)) draft = memoryDrafts.get(key);
    const available = new Set(annualBooks().map((book) => book.key));
    selection = Array.isArray(draft?.selection)
      ? [...new Set(draft.selection)].filter((key) => available.has(key)).slice(0, Number(size.value)) : [];
    author.value = typeof draft?.author === 'string' ? draft.author.slice(0, 50) : '';
    search.value = '';
    element('candidates').scrollTop = 0;
    render();
  }

  function makeButton(text, label, action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'nav-button';
    button.textContent = text;
    button.setAttribute('aria-label', label);
    button.addEventListener('click', action);
    return button;
  }

  function renderCandidates() {
    const container = element('candidates');
    const scrollTop = container.scrollTop;
    container.replaceChildren();
    const query = normalizeSearch(search.value);
    const books = annualBooks().filter((book) => normalizeSearch(`${book.title} ${book.author}`).includes(query));
    if (!books.length) {
      const empty = document.createElement('p');
      empty.className = 'meta-text';
      empty.textContent = year.value
        ? 'No hay libros que coincidan. Prueba otro título o autor.'
        : 'No hay libros con fecha de finalización en esta biblioteca.';
      container.append(empty);
    }
    books.forEach((book, index) => {
      const row = document.createElement('div');
      row.className = 'top-candidate';
      const title = document.createElement('span');
      title.textContent = book.author ? `${book.title} · ${book.author}` : book.title;
      const added = selection.includes(book.key);
      const button = makeButton(added ? 'Añadido' : 'Añadir', `Añadir ${book.title}`, () => {
        if (selection.length >= Number(size.value) || selection.includes(book.key)) return;
        selection.push(book.key);
        render();
        const buttons = [...container.querySelectorAll('button')];
        const next = [...buttons.slice(index + 1), ...buttons.slice(0, index)].find((item) => !item.disabled);
        (next || search).focus({ preventScroll: true });
      });
      button.disabled = added || selection.length >= Number(size.value);
      row.append(title, button);
      container.append(row);
    });
    container.scrollTop = scrollTop;
  }

  function renderSelection(focus) {
    const list = element('selection');
    list.replaceChildren();
    selectedBooks().forEach((book, index) => {
      const row = document.createElement('li');
      const title = document.createElement('span');
      title.className = 'top-selected-title';
      title.textContent = `${String(index + 1).padStart(2, '0')} / ${book.title}`;
      const actions = document.createElement('div');
      actions.className = 'top-order-actions';
      for (const [direction, text, label] of [[-1, '↑', 'Subir'], [1, '↓', 'Bajar']]) {
        const button = makeButton(text, `${label} ${book.title}`, () => {
          const target = index + direction;
          [selection[index], selection[target]] = [selection[target], selection[index]];
          render({ key: book.key, direction: target === 0 ? 1 : target === selection.length - 1 ? -1 : direction });
        });
        button.disabled = index + direction < 0 || index + direction >= selection.length;
        button.dataset.key = book.key;
        button.dataset.direction = direction;
        actions.append(button);
      }
      actions.append(makeButton('Quitar', `Quitar ${book.title}`, () => {
        selection.splice(index, 1);
        render();
        const remaining = list.querySelectorAll('button:not(:disabled)');
        (remaining[Math.min(index * 3, remaining.length - 1)] || search).focus();
      }));
      row.append(title, actions);
      list.append(row);
    });
    if (focus) {
      [...list.querySelectorAll('button')].find((button) =>
        button.dataset.key === focus.key && Number(button.dataset.direction) === focus.direction)?.focus();
    }
  }

  function imageFrom(url) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      const timer = setTimeout(() => {
        image.onload = image.onerror = null;
        image.src = '';
        reject(new Error('Tiempo de espera agotado'));
      }, 10000);
      image.crossOrigin = 'anonymous';
      image.onload = () => { clearTimeout(timer); resolve(image); };
      image.onerror = () => { clearTimeout(timer); reject(new Error('Portada no disponible')); };
      image.src = url;
    });
  }

  function loadCover(book) {
    if (!book.coverUrl) return Promise.resolve(null);
    if (!imageCache.has(book.coverUrl)) {
      imageCache.set(book.coverUrl, (async () => {
        let lastError;
        for (const source of coverSources(book.coverUrl)) {
          try { return await imageFrom(source); } catch (error) { lastError = error; }
        }
        throw lastError;
      })().catch((error) => {
        imageCache.delete(book.coverUrl);
        throw error;
      }));
    }
    return imageCache.get(book.coverUrl);
  }

  function updateExportButtons() {
    download.disabled = !blob || busy;
    share.disabled = !blob || busy;
  }

  function canShare(file) {
    try {
      return typeof navigator.share === 'function' && typeof navigator.canShare === 'function'
        && navigator.canShare({ files: [file] });
    } catch {
      return false;
    }
  }

  async function paint() {
    const current = ++revision;
    blob = null;
    retryImages.hidden = true;
    share.hidden = true;
    updateExportButtons();
    const books = selectedBooks();
    const options = { format: format.value, size: Number(size.value), year: year.value, author: author.value, books, images: new Map() };
    const story = format.value === 'story';
    element('dimensions').textContent = story ? '1080 × 1920 px · Vertical 9:16' : '1600 × 1000 px · Horizontal 8:5';
    canvas.setAttribute('aria-label', `Top ${size.value} de libros leídos en ${year.value || 'el año elegido'}: ${books.map((book, index) => `${index + 1}. ${book.title}`).join('; ') || 'sin libros seleccionados'}`);
    window.topArtwork.draw(canvas, options);
    element('export-status').textContent = books.length === options.size
      ? 'Preparando las portadas...' : `Selecciona ${options.size} libros para descargar la imagen.`;
    const covers = await Promise.allSettled(books.map(loadCover));
    if (current !== revision) return;
    covers.forEach((result, index) => {
      if (result.status === 'fulfilled' && result.value) options.images.set(books[index].key, result.value);
    });
    window.topArtwork.draw(canvas, options);
    if (books.length !== options.size) return;
    if (covers.some((result) => result.status === 'rejected')) {
      element('export-status').textContent = 'No se han podido cargar todas las portadas. Reintenta para descargar la imagen completa.';
      retryImages.hidden = false;
      return;
    }
    try {
      const result = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.95));
      if (current !== revision) return;
      if (!result) throw new Error('No se pudo generar la imagen.');
      blob = result;
      share.hidden = !canShare(new File([blob], 'mi-top-libros.jpg', { type: blob.type }));
      const missing = books.filter((book) => !book.coverUrl).length;
      element('export-status').textContent = missing
        ? `Imagen lista. ${missing} libro(s) sin portada en la biblioteca se mostrarán con un marcador «Sin portada».`
        : 'Tu selección está lista para compartir.';
      updateExportButtons();
    } catch (error) {
      if (current !== revision) return;
      element('export-status').textContent = `No se pudo preparar la descarga: ${error.message}`;
      retryImages.hidden = false;
    }
  }

  function render(focus) {
    element('title').textContent = year.value ? `Mis mejores lecturas de ${year.value}` : 'Mis mejores lecturas del año';
    element('count').textContent = `${selection.length} de ${size.value} seleccionados`;
    renderCandidates();
    renderSelection(focus);
    save();
    paint();
  }

  function syncLocation() {
    if (!year.value) return;
    const url = new URL(location.href);
    url.searchParams.set('year', year.value);
    url.searchParams.set('size', size.value);
    url.searchParams.set('format', format.value);
    history.replaceState(history.state, '', url);
  }

  async function initialize() {
    element('editor').setAttribute('aria-busy', 'true');
    element('settings').disabled = true;
    element('retry').hidden = true;
    search.disabled = true;
    const status = element('load-status');
    status.setAttribute('role', 'status');
    status.textContent = 'Cargando biblioteca...';
    try {
      const payload = await loadLibrary();
      library = prepareBooks(payload.library.books);
      const years = [...new Set(library.map((book) => book.readYear))].sort((a, b) => Number(b) - Number(a));
      year.replaceChildren(...years.map((value) => new Option(value, value)));
      const requestedYear = new URLSearchParams(location.search).get('year');
      const currentYear = String(new Date().getFullYear());
      if (years.includes(requestedYear)) year.value = requestedYear;
      else if (years.includes(currentYear)) year.value = currentYear;
      element('settings').disabled = !years.length;
      search.disabled = !years.length;
      status.textContent = years.length
        ? 'Selecciona tus mejores lecturas de cada año, en el orden que tú quieras.'
        : 'No hay libros con fecha de finalización. Añade sus fechas de lectura en Goodreads y vuelve a sincronizar.';
      syncLocation();
      restore();
    } catch (error) {
      status.setAttribute('role', 'alert');
      status.textContent = error.message || 'No se pudo cargar la biblioteca.';
      element('retry').hidden = false;
    } finally {
      element('editor').setAttribute('aria-busy', 'false');
    }
  }

  year.addEventListener('change', () => {
    syncLocation();
    restore();
  });
  size.addEventListener('change', () => {
    syncLocation();
    restore();
  });
  search.addEventListener('input', () => { element('candidates').scrollTop = 0; renderCandidates(); });
  author.addEventListener('input', () => { save(); paint(); });
  format.addEventListener('change', () => { syncLocation(); paint(); });
  retryImages.addEventListener('click', paint);
  element('retry').addEventListener('click', initialize);
  download.addEventListener('click', () => {
    if (!blob || busy) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `mi-top-libros-${size.value}-${year.value}-${format.value}.jpg`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  });
  share.addEventListener('click', async () => {
    if (!blob || busy) return;
    const current = revision;
    const file = new File([blob], `mi-top-libros-${size.value}-${year.value}-${format.value}.jpg`, { type: blob.type });
    busy = true;
    updateExportButtons();
    try {
      await navigator.share({ files: [file] });
      if (current === revision) element('export-status').textContent = 'Imagen entregada al menú de compartir. Termina la publicación en la aplicación elegida.';
    } catch (error) {
      if (current === revision) element('export-status').textContent = error.name === 'AbortError'
        ? 'Has cancelado el envío. Tu imagen sigue lista para descargar o compartir.'
        : 'No se ha podido compartir desde este navegador. Descarga la imagen y súbela a la aplicación.';
    } finally {
      busy = false;
      updateExportButtons();
    }
  });
  const parameters = new URLSearchParams(location.search);
  if (['5', '10'].includes(parameters.get('size'))) size.value = parameters.get('size');
  if (['story', 'x'].includes(parameters.get('format'))) format.value = parameters.get('format');
  paint();
  initialize();
})();

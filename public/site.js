(() => {
  const toggle = document.getElementById('nav-menu-toggle');
  const navigation = document.getElementById('top-nav');
  if (!toggle || !navigation) return;

  function closeMenu() {
    navigation.classList.remove('is-open');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', 'Abrir menú');
  }

  toggle.addEventListener('click', () => {
    const expanded = navigation.classList.toggle('is-open');
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.setAttribute('aria-label', expanded ? 'Cerrar menú' : 'Abrir menú');
  });
  navigation.addEventListener('click', (event) => {
    if (event.target.closest('a')) closeMenu();
  });
  document.addEventListener('click', (event) => {
    if (!toggle.contains(event.target) && !navigation.contains(event.target)) closeMenu();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && navigation.classList.contains('is-open')) {
      event.preventDefault();
      closeMenu();
      toggle.focus();
    }
  });
})();

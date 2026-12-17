(() => {
  const nav = document.getElementById('bcNav'),
    menu = document.getElementById('navBurger');
  function menuOpen(open) {
    nav.classList.toggle('nav-open', open);
    menu.classList.toggle('open', open);
    menu.setAttribute('aria-expanded', String(open));
  }
  menu.onclick = () => menuOpen(!nav.classList.contains('nav-open'));
  nav
    .querySelectorAll('a, .lang-btn')
    .forEach((a) => a.addEventListener('click', () => menuOpen(false)));
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && nav.classList.contains('nav-open')) {
      menuOpen(false);
      menu.focus();
    }
  });
  document.addEventListener('pointerdown', (e) => {
    if (!nav.contains(e.target)) menuOpen(false);
  });
  nav.addEventListener('focusout', (e) => {
    if (e.relatedTarget && !nav.contains(e.relatedTarget)) menuOpen(false);
  });
  function scrollNav() {
    nav.classList.toggle('solid', window.scrollY > 40);
    if (window.scrollY > 48 && nav.classList.contains('photo-only')) {
      document
        .getElementById('hero')
        .dispatchEvent(new Event('restorecaption'));
    }
  }
  scrollNav();
  addEventListener('scroll', scrollNav, { passive: true });
  matchMedia('(max-width:1180px)').addEventListener('change', () =>
    menuOpen(false),
  );
})();
(() => {
  const q = new URLSearchParams(location.search);
  const home = document.getElementById('hero');
  const fromAgency = q.get('ref') === 'gms';
  const format = document.getElementById('or-format');
  const check = document.getElementById('or-check');

  const byLang = () => document.documentElement.lang === 'es';
  function update() {
    const es = byLang();
    document
      .querySelectorAll('#bcNav .lang-btn')
      .forEach((b) =>
        b.setAttribute(
          'aria-pressed',
          String(b.lang === document.documentElement.lang),
        ),
      );
    if (home) {
      document.querySelectorAll('a[href^="/owner-rides/"]').forEach((a) => {
        const u = new URL(a.href);
        u.searchParams.set('lang', es ? 'es' : 'en');
        if (fromAgency) u.searchParams.set('ref', 'gms');
        a.setAttribute('href', u.pathname + u.search + u.hash);
      });
      return;
    }
    document
      .querySelectorAll('a[href^="/#"],a[href^="/?lang="],a.nav-left')
      .forEach((a) => {
        const u = new URL(a.href);
        u.searchParams.set('lang', es ? 'es' : 'en');
        if (fromAgency) u.searchParams.set('ref', 'gms');
        a.setAttribute('href', u.pathname + u.search + u.hash);
      });
    const group = format.value === 'Group';
    document
      .querySelectorAll('a[data-ride]')
      .forEach((a) =>
        a.classList.toggle('chosen', a.dataset.ride === format.value),
      );
    document.getElementById('or-date-label').textContent = group
      ? es
        ? 'Fecha tentativa (opcional)'
        : 'Possible date (optional)'
      : es
        ? 'Fecha preferida'
        : 'Preferred date';
    document.getElementById('or-intent').textContent = group
      ? es
        ? 'Próxima salida grupal'
        : 'Next group ride'
      : es
        ? 'Salida privada'
        : 'Private ride';
    const opener = es ? 'Hola, ' : 'Hello, ';
    const lead = fromAgency
      ? es
        ? 'vengo de GMS. '
        : 'GMS referred me. '
      : '';
    const info = group
      ? es
        ? 'Quiero ir con mi side by side a la próxima salida grupal. ¿Me comparten fechas y precio por vehículo?'
        : 'I’d like to join the next group ride in my own side-by-side. Can you send me dates and the price per vehicle?'
      : es
        ? 'Me interesa una salida privada con mi propio side by side. ¿Qué rutas y precios por vehículo tienen?'
        : 'I’m interested in a private ride in my own side-by-side. Can you share routes and a quote per vehicle?';
    const service = check.checked
      ? es
        ? ' También quiero cotizar una revisión previa de mi Can-Am en GMS.'
        : ' Please include a quote for a pre-ride Can-Am inspection at GMS.'
      : '';
    document
      .querySelectorAll('a[data-owner-wa]')
      .forEach(
        (a) =>
          (a.href =
            'https://wa.me/525529007905?text=' +
            encodeURIComponent(opener + lead + info + service)),
      );
  }
  if (home) {
    home.addEventListener('languagechange', update);
    if (
      ['en', 'es'].includes(q.get('lang')) &&
      q.get('lang') !== document.documentElement.lang
    )
      setLang(q.get('lang'));
  } else {
    if (q.get('format') === 'group') format.value = 'Group';
    if (q.get('format') === 'private') format.value = 'Private';
    document.querySelectorAll('a[data-ride]').forEach((a) =>
      a.addEventListener('click', () => {
        format.value = a.dataset.ride;
        update();
      }),
    );
    document.querySelectorAll('[data-service]').forEach((a) =>
      a.addEventListener('click', () => {
        check.checked = true;
        update();
      }),
    );
    check.addEventListener('change', update);
    format.addEventListener('change', update);
    document.addEventListener('ownerlang', update);
  }
  update();
})();

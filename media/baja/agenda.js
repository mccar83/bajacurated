(() => {
  const root = document.getElementById('eventos');
  if (!root) return;
  const fold = root.querySelector('details');
  const body = root.querySelector('.agenda-body');
  const grid = root.querySelector('.agenda-grid'),
    intro = root.querySelector('.agenda-intro');
  const more = root.querySelector('.agenda-more'),
    nav = root.querySelector('.agenda-pages');
  const q = new URLSearchParams(location.search),
    pinned = q.get('ruta');
  const es = () => document.documentElement.lang === 'es';
  const tr = (a, b) => (es() ? a : b);
  let rows = [],
    state = 'loading',
    expanded = false,
    loaded = 0;
  function el(tag, cls, body) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (body !== undefined) node.textContent = body;
    return node;
  }
  function dateLabel(r) {
    if (!r.date) return tr('A solicitud', 'On request');
    return new Intl.DateTimeFormat(tr('es-MX', 'en-US'), {
      day: 'numeric',
      weekday: 'short',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    })
      .format(new Date(r.date + 'T12:00:00Z'))
      .replaceAll('.', '');
  }
  function message(name, date, full) {
    const gms =
      q.get('ref') === 'gms' ? tr(' Vengo de GMS.', ' GMS referred me.') : '';
    const when = date ? tr(' para el ', ' on ') + date : '';
    const msg = full
      ? tr(
          'Quiero entrar a la lista de espera de ',
          'I’d like to join the waitlist for ',
        )
      : tr('Me interesa la ruta ', 'I’m interested in the ride to ');
    const detail = name
      ? msg + name + when + '.'
      : tr(
          'Me gustaría recibir las próximas fechas de las salidas para dueños.',
          'Please send me the upcoming dates for owner rides.',
        );
    return (
      'https://wa.me/525529007905?text=' +
      encodeURIComponent(
        tr('Hola, Baja Curated.', 'Hi, Baja Curated.') + gms + ' ' + detail,
      )
    );
  }
  function action(label, href, name) {
    const a = el('a', 'agenda-link', label);
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    if (name)
      a.setAttribute('aria-label', label + ' · ' + name + ' · WhatsApp');
    const arrow = el('span');
    arrow.innerHTML =
      '<svg width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.75" viewBox="0 0 24 24"><path d="M4 20L20 4M6 4H20V18"/></svg>';
    arrow.setAttribute('aria-hidden', 'true');
    a.append(arrow);
    return a;
  }
  function card(r) {
    const title = (!es() && r.titleEn) || r.title;
    const copy = (!es() && r.descriptionEn) || r.description;
    const full = r.spots === 0;
    const item = el('article', 'agenda-card');
    const visual = el('div', 'agenda-photo');
    const img = el('img');
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    img.onerror = () => {
      img.onerror = null;
      img.src = '/media/baja/ruta.webp';
    };
    img.src = r.photo;
    const when = el(r.date ? 'time' : 'span', 'agenda-when', dateLabel(r));
    if (r.date) {
      when.dateTime = r.date;
      when.classList.add('fixed-day');
    }
    visual.append(img, when);
    const details = el('div', 'agenda-info');
    const info = [
      r.time && r.time + ' h',
      r.location,
      r.km && r.km + ' km',
      r.hours && r.hours + ' h',
      {
        easy: tr('Fácil', 'Easy'),
        moderate: tr('Intermedia', 'Intermediate'),
        advanced: tr('Avanzada', 'Advanced'),
      }[r.level],
    ].filter(Boolean);
    details.append(el('h3', '', title));
    if (info.length) details.append(el('p', 'agenda-data', info.join('  ·  ')));
    if (copy) details.append(el('p', 'agenda-desc', copy));
    const body = el('div', 'agenda-bottom');
    if (r.price != null || r.spots != null) {
      const prices = el('div', 'agenda-facts');
      if (r.price != null)
        prices.append(
          el(
            'span',
            '',
            r.price === 0
              ? tr('Sin costo', 'Free')
              : r.currency +
                  ' $' +
                  r.price.toLocaleString('en-US') +
                  tr(' por vehículo', ' per vehicle'),
          ),
        );
      if (r.spots != null)
        prices.append(
          el(
            'span',
            full ? 'is-full' : '',
            full
              ? tr('Cupo lleno', 'Sold out')
              : r.spots +
                  (r.spots === 1
                    ? tr(' lugar', ' spot')
                    : tr(' lugares', ' spots')),
          ),
        );
      body.append(prices);
    }
    const label = full
      ? tr('Lista de espera', 'Join waitlist')
      : r.date
        ? tr('Solicitar lugar', 'Request a spot')
        : tr('Consultar fechas', 'Ask for dates');
    body.append(
      action(
        label,
        message(
          title,
          r.date ? dateLabel(r) + (r.time ? ' · ' + r.time : '') : '',
          full,
        ),
        title,
      ),
    );
    details.append(body);
    item.append(visual, details);
    return item;
  }
  function render() {
    if (!fold.open) return;
    body.classList.toggle('agenda-empty', !rows.length);
    let list = rows.slice();
    const selected = list.findIndex((item) => item.id === pinned);
    if (selected > 0) list.unshift(list.splice(selected, 1)[0]);
    root.setAttribute('aria-busy', String(state === 'loading'));
    grid.replaceChildren();
    nav.hidden = list.length <= 3;
    if (!nav.hidden)
      more.textContent = expanded
        ? tr('Ver menos', 'Show less')
        : tr('Ver todas las rutas', 'View all rides') +
          ' (' +
          list.length +
          ')';
    more.setAttribute('aria-expanded', String(expanded));
    if (state === 'loading') {
      intro.textContent = tr('Consultando la agenda…', 'Loading rides…');
      return;
    }
    if (!list.length) {
      intro.textContent =
        state === 'error'
          ? tr(
              'Consulta las fechas directamente con el equipo.',
              'Ask our team about available dates.',
            )
          : tr(
              'Aún no hay fechas confirmadas.',
              'No dates have been confirmed yet.',
            );
      grid.append(
        action(tr('Preguntar por WhatsApp', 'Ask on WhatsApp'), message()),
      );
      return;
    }
    intro.textContent = list.some((r) => r.date)
      ? tr(
          'Horarios de Los Cabos. Confirma tu lugar con el equipo por WhatsApp.',
          'All times are local to Los Cabos. Confirm your spot with our team on WhatsApp.',
        )
      : tr(
          'Elige una ruta y consulta las fechas por WhatsApp.',
          'Pick a route and ask us about dates on WhatsApp.',
        );
    if (pinned && selected === -1)
      intro.textContent = tr(
        'Esta salida ya no está disponible. Explora otras rutas.',
        'This ride is no longer available. Explore other routes.',
      );
    for (const row of expanded ? list : list.slice(0, 3))
      grid.append(card(row));
  }
  let fetching = false;
  async function refresh() {
    if (fetching) return;
    fetching = true;
    try {
      const res = await fetch('/api/rutas', {
        cache: 'no-store',
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) throw Error();
      rows = (await res.json()).rows;
      state = 'ready';
      loaded = Date.now();
    } catch {
      state = 'error';
      rows = [];
    }
    fetching = false;
    render();
    if (
      fold.open &&
      rows.length &&
      location.hash === '#eventos' &&
      root.getBoundingClientRect().top > 100 &&
      root.getBoundingClientRect().top < innerHeight
    ) {
      root.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
  }
  more.addEventListener('click', () => {
    expanded = !expanded;
    render();
    if (!expanded) root.scrollIntoView({ block: 'start' });
    else grid.children[3]?.querySelector('a')?.focus();
  });
  document.getElementById('hero')?.addEventListener('languagechange', render);
  document.addEventListener('ownerlang', render);
  function openFromLink() {
    fold.open = true;
  }
  document.querySelectorAll('a[href="#eventos"]').forEach((a) =>
    a.addEventListener('click', (e) => {
      if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) openFromLink();
    }),
  );
  window.addEventListener('hashchange', () => {
    if (location.hash === '#eventos') openFromLink();
    else fold.open = false;
  });
  fold.addEventListener('toggle', () => {
    if (!fold.open) return;
    render();
    if (Date.now() - loaded > 30000) refresh();
  });
  document.addEventListener('visibilitychange', () => {
    if (fold.open && !document.hidden && Date.now() - loaded > 30000) refresh();
  });
  if (location.hash === '#eventos') openFromLink();
})();

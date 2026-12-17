(() => {
  'use strict';
  const root = $('view-events');
  const images = ['ruta', 'mar', 'sierra', 'desierto', 'noche', 'convoy'].map(
    (i) => '/media/baja/' + i + '.webp',
  );
  const numberFields = ['price', 'spots', 'km', 'hours'];
  const labels = {
    published: 'Publicado',
    draft: 'Borrador',
    past: 'Pasado',
    full: 'Cupo lleno',
  };
  let schedule = null,
    busy = false,
    loadId = 0;
  root.innerHTML = `
    <div class="ev-top">
      <div><p>Publica en la portada y en Salidas para dueños.</p>
      <a href="/?lang=es#eventos" target="_blank" rel="noopener">Ver agenda pública</a></div>
      <button type="button" class="ev-primary" id="ev-new" disabled>+ Nueva ruta</button>
    </div>
    <div class="ev-tools"><select aria-label="Filtrar eventos" id="ev-filter">
      <option value="all">Todos los eventos</option><option value="live">Visibles en el sitio</option><option value="draft">Borradores</option><option value="past">Pasados</option>
    </select><button type="button" id="ev-refresh">Actualizar</button></div>
    <div id="ev-info" role="status"></div><div id="ev-list"></div>
    <dialog id="ev-edit" aria-labelledby="ev-heading">
      <form id="ev-form">
        <header><h2 id="ev-heading">Nueva ruta</h2><button type="button" id="ev-close" aria-label="Cerrar">×</button></header>
        <div class="ev-scroll">
         <div class="ev-grid">
          <label>Nombre de la ruta *<input name="title" required maxlength="80" placeholder="Ej. Palo Escopeta" autofocus></label>
          <label>Nombre en inglés<input name="titleEn" maxlength="80" placeholder="Opcional"></label>
          <label>Descripción<textarea name="description" maxlength="320" rows="3" placeholder="Qué van a recorrer y qué incluye"></textarea></label>
          <label>Descripción en inglés<textarea name="descriptionEn" maxlength="320" rows="3" placeholder="Opcional"></textarea></label>
          <small class="ev-all">Si dejas la traducción vacía, se usará el texto en español.</small>
          <label>Fecha de salida<input name="date" type="date"></label>
          <label>Hora de Los Cabos<input name="time" type="time"></label>
          <small class="ev-all">Sin fecha, la ruta aparece «A solicitud». Una vez pasada la salida se oculta del sitio y se conserva aquí.</small>
          <label>Punto de salida<input name="location" maxlength="90" placeholder="Localidad o punto de encuentro"></label>
          <label>Dificultad<select name="level"><option value="">Sin especificar</option><option value="easy">Fácil</option><option value="moderate">Intermedia</option><option value="advanced">Avanzada</option></select></label>
          <label>Distancia en km<input type="number" name="km" min="0.1" step="0.1" max="50000"></label>
          <label>Duración en horas<input type="number" name="hours" min="0.1" step="0.1" max="1000"></label>
          <label>Precio por vehículo<div class="ev-price"><input type="number" name="price" aria-label="Precio por vehículo" step="0.01" min="0" max="99999999" placeholder="Sin mostrar"><select name="currency" aria-label="Moneda"><option>MXN</option><option>USD</option></select></div></label>
          <label>Lugares disponibles<input type="number" name="spots" min="0" max="9999" step="1" placeholder="Sin mostrar"></label>
          <small class="ev-all">Actualiza el cupo manualmente. Con 0 lugares se ofrece lista de espera. Los mensajes de WhatsApp no descuentan lugares.</small>
          <div class="ev-all ev-image">
            <img id="ev-cover" alt="Vista previa de la foto">
            <div><label>Foto<select id="ev-preset"><option>Can-Am frente al mar</option><option>Costa</option><option>Sierra</option><option>Desierto</option><option>Noche</option><option>Convoy</option><option>Foto personalizada</option></select></label>
            <label>Subir imagen<input type="file" id="ev-upload" accept="image/jpeg,image/png,image/webp,image/avif"></label></div>
          </div>
          <label class="ev-all">URL de la imagen<input name="photo" id="ev-url" type="text" maxlength="1600" placeholder="https://…"></label>
          <label class="ev-all ev-check"><input type="checkbox" name="published"> Publicar en el sitio</label>
         </div>
        </div>
        <footer><div id="ev-error" role="alert"></div><div class="ev-actions"><button type="button" id="ev-cancel">Cancelar</button><button type="submit" id="ev-save" class="ev-primary">Guardar borrador</button></div></footer>
      </form>
    </dialog>`;
  const form = $('ev-form'),
    modal = $('ev-edit'),
    fields = form.elements;
  let editId = '',
    uploading = false;
  const text = (tag, cls, value) => {
    const e = document.createElement(tag);
    e.className = cls;
    e.textContent = value;
    return e;
  };
  async function call(body) {
    if (S.role !== 'admin') throw Error('Se requiere acceso de administrador.');
    const {
      data: { session },
    } = await sb.auth.getSession();
    if (!session?.access_token) throw Error('Vuelve a iniciar sesión.');
    const options = {
      cache: 'no-store',
      headers: {
        authorization: 'Bearer ' + session.access_token,
        apikey: SB_KEY,
      },
      signal: AbortSignal.timeout(20000),
    };
    if (body) {
      options.method = 'POST';
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify({ ...body, revision: schedule.revision });
    }
    const res = await fetch('/api/rutas?admin=1', options);
    const data = await res.json().catch(() => null);
    if (!res.ok || !Array.isArray(data?.rows))
      throw Error(
        data?.error || 'No se pudo cargar la agenda. Intenta de nuevo.',
      );
    return data;
  }
  function report(msg, error = false) {
    $('ev-info').textContent = msg;
    $('ev-info').classList.toggle('ev-fail', error);
  }
  function lock(v) {
    busy = v;
    $('ev-new').disabled = v || !schedule;
    $('ev-refresh').disabled = v;
    $('ev-save').disabled = v || uploading;
    $('ev-cancel').disabled = $('ev-close').disabled = v || uploading;
    for (const btn of root.querySelectorAll('#ev-list button'))
      btn.disabled = v;
  }
  function status(row) {
    return row.past
      ? 'past'
      : !row.published
        ? 'draft'
        : row.spots === 0
          ? 'full'
          : 'published';
  }
  function draw() {
    const list = $('ev-list');
    list.replaceChildren();
    if (!schedule) return;
    const filter = $('ev-filter').value;
    const rows = schedule.rows.filter(
      (r) =>
        filter === 'all' ||
        (filter === 'live' ? r.published && !r.past : status(r) === filter),
    );
    const sortKey = (r) => (r.date || '9999-12-31') + 'T' + (r.time || '23:59');
    rows.sort(
      (a, b) =>
        Number(a.past) - Number(b.past) ||
        (a.past ? -1 : 1) * sortKey(a).localeCompare(sortKey(b)),
    );
    if (!rows.length)
      list.append(text('p', 'ev-empty', 'No hay rutas en esta vista.'));
    for (const row of rows) {
      const item = text('article', 'ev-item', ''),
        left = text('div', 'ev-detail', '');
      const img = document.createElement('img');
      img.src = row.photo;
      img.alt = '';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      img.onerror = () => {
        img.onerror = null;
        img.src = images[0];
      };
      const state = status(row);
      left.append(
        text('span', 'ev-state ev-' + state, labels[state]),
        text('h3', '', row.title),
      );
      const date = row.date
        ? new Date(row.date + 'T12:00:00Z').toLocaleDateString('es-MX', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            timeZone: 'UTC',
          })
        : 'A solicitud';
      left.append(
        text(
          'p',
          '',
          [
            date,
            row.time,
            row.spots != null ? row.spots + ' lugares' : '',
            row.price != null
              ? row.currency + ' $' + row.price.toLocaleString('es-MX')
              : '',
          ]
            .filter(Boolean)
            .join(' · '),
        ),
      );
      const actions = text('div', 'ev-actions', '');
      const add = (label, fn, cls = '') => {
        const btn = text('button', cls, label);
        btn.type = 'button';
        btn.onclick = fn;
        actions.append(btn);
      };
      add('Editar', () => edit(row), 'ev-edit-btn');
      add('Duplicar', () =>
        edit({
          ...row,
          id: '',
          date: '',
          time: '',
          spots: null,
          published: false,
        }),
      );
      if (!row.past)
        add(row.published ? 'Ocultar' : 'Publicar', () =>
          save(
            {
              action: 'save',
              id: row.id,
              record: { ...row, published: !row.published },
            },
            row.published ? 'Ruta oculta.' : 'Ruta publicada.',
          ),
        );
      if (row.published && !row.past)
        add('Copiar enlace', async () => {
          const link =
            location.origin +
            '/?lang=es&ruta=' +
            encodeURIComponent(row.id) +
            '#eventos';
          try {
            await navigator.clipboard.writeText(link);
            report('Enlace copiado.');
          } catch {
            prompt('Copia el enlace de la ruta', link);
          }
        });
      add(
        'Eliminar',
        () => {
          if (
            confirm(
              '¿Eliminar «' +
                row.title +
                '» de la agenda? Puedes ocultarla si quieres conservarla.',
            )
          )
            save({ action: 'delete', id: row.id }, 'Ruta eliminada.');
        },
        'ev-danger',
      );
      item.append(img, left, actions);
      list.append(item);
    }
  }
  async function load() {
    if (busy || S.role !== 'admin') return;
    const seq = ++loadId;
    lock(true);
    report('Cargando agenda…');
    try {
      const result = await call();
      if (seq !== loadId) return;
      schedule = result;
      draw();
      report('');
    } catch (err) {
      if (seq === loadId) report(err.message, true);
    } finally {
      if (seq === loadId) lock(false);
    }
  }
  async function save(body, message) {
    if (busy || uploading || !schedule) return;
    const seq = ++loadId;
    lock(true);
    $('ev-error').textContent = '';
    report('Guardando…');
    try {
      const result = await call(body);
      if (seq !== loadId) return;
      schedule = result;
      if (modal.open) {
        modal.close();
        $('ev-filter').value = 'all';
      }
      draw();
      report(message);
    } catch (err) {
      if (seq !== loadId) return;
      report(err.message, true);
      if (modal.open) $('ev-error').textContent = err.message;
    } finally {
      if (seq === loadId) lock(false);
    }
  }
  function preview() {
    const url = fields.photo.value.trim(),
      i = images.indexOf(url);
    $('ev-preset').selectedIndex = i < 0 ? images.length : i;
    $('ev-cover').src = i >= 0 || /^https:\/\//i.test(url) ? url : images[0];
  }
  function updateSave() {
    $('ev-save').textContent = uploading
      ? 'Subiendo foto…'
      : fields.published.checked
        ? 'Guardar y publicar'
        : 'Guardar borrador';
  }
  function edit(row = {}) {
    if (busy || !schedule || S.role !== 'admin') return;
    editId = row.id || '';
    form.reset();
    for (const name of [
      'title',
      'titleEn',
      'description',
      'descriptionEn',
      'date',
      'time',
      'location',
      'level',
      ...numberFields,
    ]) {
      fields.namedItem(name).value = row[name] ?? '';
    }
    fields.currency.value = row.currency || 'MXN';
    fields.published.checked = !!row.published;
    fields.photo.value = row.photo || images[0];
    preview();
    updateSave();
    $('ev-heading').textContent = editId ? 'Editar ruta' : 'Nueva ruta';
    $('ev-error').textContent = '';
    modal.showModal();
    modal.querySelector('.ev-scroll').scrollTop = 0;
  }
  $('ev-new').onclick = () => edit();
  $('ev-refresh').onclick = load;
  $('ev-filter').onchange = draw;
  $('ev-close').onclick = $('ev-cancel').onclick = () => modal.close();
  modal.addEventListener('cancel', (e) => {
    if (busy || uploading) e.preventDefault();
  });
  fields.published.onchange = updateSave;
  fields.photo.onchange = preview;
  $('ev-preset').onchange = (e) => {
    fields.photo.value = images[e.target.selectedIndex] || '';
    preview();
    if (!fields.photo.value) fields.photo.focus();
  };
  $('ev-upload').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (
      !['image/jpeg', 'image/webp', 'image/png', 'image/avif'].includes(
        file.type,
      )
    ) {
      e.target.value = '';
      $('ev-error').textContent = 'Usa una foto JPG, WebP, PNG o AVIF.';
      return;
    }
    const prev = fields.photo.value;
    $('ev-error').textContent = '';
    uploading = true;
    $('ev-preset').disabled = true;
    lock(false);
    updateSave();
    try {
      await uploadImg(e.target, 'ev-url', 'ev-cover', 'rutas');
      preview();
    } catch {
      fields.photo.value = prev;
      $('ev-error').textContent = 'No se pudo subir la foto. Intenta de nuevo.';
    } finally {
      fields.photo.disabled =
        e.target.disabled =
        $('ev-preset').disabled =
        uploading =
          false;
      e.target.value = '';
      lock(false);
      updateSave();
    }
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    if (uploading || busy) return;
    const record = Object.fromEntries(new FormData(form));
    record.published = fields.published.checked;
    for (const n of numberFields)
      record[n] = record[n] === '' ? null : Number(record[n]);
    if (!record.title.trim()) {
      $('ev-error').textContent = 'Escribe el nombre de la ruta.';
      return;
    }
    if (!record.date && record.time) {
      $('ev-error').textContent =
        'Indica la fecha de la salida o borra la hora.';
      return;
    }
    save(
      { action: 'save', id: editId, record },
      record.published
        ? 'Ruta guardada. Las fechas pasadas se ocultan automáticamente.'
        : 'Borrador guardado.',
    );
  };
  window.bcEvents = {
    open() {
      if (document.documentElement.clientWidth <= 810)
        document
          .querySelector('.event-nav')
          .scrollIntoView({ block: 'nearest', inline: 'center' });
      load();
    },
    reset() {
      ++loadId;
      schedule = null;
      if (modal.open) modal.close();
      form.reset();
      draw();
      report('');
      lock(false);
    },
  };
})();

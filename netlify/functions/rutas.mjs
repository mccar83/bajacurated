import { getStore } from '@netlify/blobs';
import { randomUUID } from 'node:crypto';

export const config = { path: '/api/rutas' };
const project = 'https://tdcpxawarfgtgnfwdthh.supabase.co';
const key = 'agenda-v1';
const conflict =
  'La agenda cambió en otra sesión. Actualiza la lista antes de volver a guardar.';
const defaults = [
  [
    'palo-escopeta',
    'Palo Escopeta',
    'Palo Escopeta',
    'Por los caminos de la sierra de Baja California Sur.',
    'Follow the mountain trails of Baja California Sur.',
    'sierra',
  ],
  [
    'cabo-pulmo',
    'Cabo Pulmo',
    'Cabo Pulmo',
    'Recorre la Costa Este rumbo a Cabo Pulmo.',
    'Ride the East Cape coast toward Cabo Pulmo.',
    'mar',
  ],
  [
    'desierto',
    'Intro al desierto',
    'Desert intro',
    'Medio día por las brechas cerca de San José del Cabo.',
    'A half-day ride on the trails outside San José del Cabo.',
    'desierto',
  ],
].map(([id, title, titleEn, description, descriptionEn, photo]) => ({
  id,
  title,
  titleEn,
  description,
  descriptionEn,
  photo: '/media/baja/' + photo + '.webp',
  date: '',
  time: '',
  location: '',
  level: '',
  km: null,
  hours: null,
  spots: null,
  price: null,
  currency: 'MXN',
  published: false,
}));

function response(body, status = 200) {
  return Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex',
    },
  });
}
const fail = (status, error) => response({ error }, status);
async function admin(req) {
  // Verify the session remotely and use the caller's own database permissions.
  const authorization = req.headers.get('authorization') || '',
    apikey = req.headers.get('apikey') || '';
  if (!/^Bearer [\w.-]+$/i.test(authorization) || !apikey) return false;
  const get = (path) =>
    fetch(project + path, {
      headers: { authorization, apikey },
      redirect: 'error',
      signal: AbortSignal.timeout(7000),
    });
  const auth = await get('/auth/v1/user');
  if (!auth.ok) return false;
  const user = await auth.json();
  if (!user.id || !user.email || !user.email_confirmed_at || user.is_anonymous)
    return false;
  const query = new URLSearchParams({
    select: 'email,role',
    email: 'eq.' + user.email,
    limit: '1',
  });
  const roles = await get('/rest/v1/bc_admins?' + query);
  if (!roles.ok) return false;
  const [member] = await roles.json();
  return member?.role === 'admin' && member.email === user.email;
}

function localTime() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mazatlan',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute;
}
function clean(input, id) {
  const row = { id };
  const check = (ok, message) => {
    if (!ok) throw new Error(message);
  };
  for (const [field, max] of Object.entries({
    title: 80,
    titleEn: 80,
    description: 320,
    descriptionEn: 320,
    location: 90,
    date: 10,
    time: 5,
    level: 15,
    currency: 3,
    photo: 1600,
  })) {
    const v = input[field] ?? '';
    check(
      typeof v === 'string' && v.length <= max,
      'Revisa el texto y la longitud de los campos.',
    );
    row[field] = v.trim();
  }
  check(row.title, 'Escribe el nombre de la ruta.');
  check(
    ['', 'easy', 'moderate', 'advanced'].includes(row.level),
    'Selecciona el nivel.',
  );
  check(['MXN', 'USD'].includes(row.currency), 'Usa MXN o USD.');
  check(
    typeof input.published === 'boolean',
    'Revisa el estado de publicación.',
  );
  row.published = input.published;
  if (row.date) {
    const d = new Date(row.date + 'T12:00:00Z');
    check(
      /^\d{4}-\d{2}-\d{2}$/.test(row.date) &&
        Number.isFinite(+d) &&
        d.toISOString().slice(0, 10) === row.date,
      'Fecha inválida.',
    );
  }
  check(
    !row.time || (row.date && /^([01]\d|2[0-3]):[0-5]\d$/.test(row.time)),
    'Indica fecha y hora válidas.',
  );
  for (const [field, max, min] of [
    ['price', 99999999, 0],
    ['spots', 9999, 0],
    ['km', 50000, 0.1],
    ['hours', 1000, 0.1],
  ]) {
    const v = input[field] ?? null;
    check(
      v === null ||
        (Number.isFinite(v) &&
          v >= min &&
          v <= max &&
          (field !== 'spots' || Number.isInteger(v))),
      'Revisa precio, cupo, kilómetros y duración.',
    );
    row[field] = v;
  }
  if (!row.photo) row.photo = '/media/baja/ruta.webp';
  if (
    !/^\/media\/baja\/(mar|sierra|ruta|noche|convoy|desierto)\.webp$/.test(
      row.photo,
    )
  ) {
    check(URL.canParse(row.photo), 'Revisa la URL de la foto.');
    const u = new URL(row.photo);
    check(
      u.protocol === 'https:' && !u.username && !u.password,
      'La foto debe tener una URL HTTPS.',
    );
    row.photo = u.href;
  }
  return row;
}

function list(doc, all) {
  const now = localTime();
  const rows = doc.rows.map((r) => ({
    ...r,
    past: !!r.date && r.date + 'T' + (r.time || '23:59') < now,
  }));
  if (all) return { rows, revision: doc.revision };
  return {
    rows: rows
      .filter((r) => r.published && !r.past)
      .sort((a, b) =>
        ((a.date || '9999-12-31') + 'T' + (a.time || '23:59')).localeCompare(
          (b.date || '9999-12-31') + 'T' + (b.time || '23:59'),
        ),
      ),
  };
}

export default async function handler(req, context) {
  try {
    if (!['GET', 'POST'].includes(req.method))
      return fail(405, 'Método no permitido.');
    const write = req.method === 'POST',
      all = write || new URL(req.url).searchParams.get('admin') === '1';
    if (all && !(await admin(req)))
      return fail(
        403,
        'Se requiere una sesión de administrador de Baja Curated. Vuelve a iniciar sesión.',
      );
    const env = context.deploy?.context || 'production';
    const storage = getStore({
      name: env === 'production' ? 'bc-rutas' : 'bc-rutas-' + env,
      consistency: 'strong',
    });
    const current = await storage.getWithMetadata(key, { type: 'json' });
    // Initial editorial content is editable. An intentionally empty agenda stays empty.
    const doc = current?.data ?? { rows: defaults, revision: 'initial' };
    if (!write) return response(list(doc, all));
    if (!req.headers.get('content-type')?.startsWith('application/json'))
      return fail(415, 'Se requiere JSON.');
    const raw = await req.text();
    if (raw.length > 16000) return fail(413, 'Contenido demasiado largo.');
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return fail(400, 'Datos inválidos.');
    }
    if (!body || !['save', 'delete'].includes(body.action))
      return fail(400, 'Operación inválida.');
    if (body.revision !== doc.revision) return fail(409, conflict);
    const rows = doc.rows.slice();
    const index = rows.findIndex((r) => r.id === body.id);
    if ((body.id || body.action === 'delete') && index < 0)
      return fail(409, conflict);
    if (body.action === 'delete') rows.splice(index, 1);
    else {
      let row;
      try {
        row = clean(body.record || {}, body.id || randomUUID());
      } catch (e) {
        return fail(400, e.message);
      }
      if (index < 0) rows.push(row);
      else rows[index] = row;
    }
    const next = { rows, revision: randomUUID() };
    const saved = await storage.setJSON(
      key,
      next,
      current ? { onlyIfMatch: current.etag } : { onlyIfNew: true },
    );
    if (!saved.modified) return fail(409, conflict);
    return response(list(next, true));
  } catch (error) {
    console.error('Agenda error', error.name, error.status || '');
    return fail(503, 'No pudimos acceder a la agenda. Intenta de nuevo.');
  }
}

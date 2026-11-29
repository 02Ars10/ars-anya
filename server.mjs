const drinks = new Set(['Шампанское', 'Белое вино', 'Красное вино', 'Виски', 'Водка', 'Не пью алкоголь']);
const attendanceLabels = { yes: 'Да, с удовольствием', no: 'Не смогу' };
const privateHeaders = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const htmlHeaders = {
  ...privateHeaders,
  'Content-Type': 'text/html; charset=utf-8',
  'Content-Security-Policy': "default-src 'none'; style-src 'self'; base-uri 'none'; frame-ancestors 'none'",
};
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);
const json = (body, status = 200) => Response.json(body, { status, headers: privateHeaders });

function adminPage(content, status = 200) {
  return new Response(`<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Ответы гостей — Арсений и Анна</title><link rel="stylesheet" href="/admin.css"></head>
<body><main><a href="/">К приглашению</a><h1>Ответы гостей</h1>${content}</main></body></html>`, {
    status,
    headers: htmlHeaders,
  });
}

function listResponses(url) {
  const cursor = Number(url.searchParams.get('before') ?? Number.MAX_SAFE_INTEGER);
  if (!Number.isSafeInteger(cursor) || cursor < 1) return adminPage('<p>Страница ответов недоступна.</p>', 400);

  const results = database.prepare(
    'SELECT id, guest_name, attendance, companions, drinks, created_at FROM guest_responses WHERE id < ? ORDER BY id DESC LIMIT 101'
  ).all(cursor);
  const page = results.slice(0, 100);
  if (!page.length) return adminPage('<p>Ответов пока нет.</p>');

  const formatDate = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Moscow' });
  const rows = page.map((item) => `<tr>
    <td>${escapeHtml(item.guest_name)}</td>
    <td>${escapeHtml(attendanceLabels[item.attendance] ?? '—')}</td>
    <td>${escapeHtml(item.companions || '—')}</td>
    <td>${escapeHtml(JSON.parse(item.drinks).join(', ') || '—')}</td>
    <td><time datetime="${escapeHtml(item.created_at)}">${escapeHtml(formatDate.format(new Date(item.created_at)))}</time></td>
  </tr>`).join('');
  const more = results.length > page.length ? `<a href="/admin?before=${page.at(-1).id}">Более ранние ответы</a>` : '';
  return adminPage(`<div class="table-scroll"><table><thead><tr>
    <th>Имя и фамилия</th><th>Присутствие</th><th>Сопровождающие</th><th>Предпочтения</th><th>Дата и время (МСК)</th>
    </tr></thead><tbody>${rows}</tbody></table></div>${more}`);
}

async function saveResponse(request, url) {
  if (request.headers.get('Origin') !== url.origin) {
    return json({ error: 'Обновите страницу и попробуйте отправить ответ снова.' }, 403);
  }
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/x-www-form-urlencoded') {
    return json({ error: 'Не удалось прочитать ответ.' }, 415);
  }
  const reader = request.body?.getReader();
  if (!reader) return json({ error: 'Заполните имя и фамилию.' }, 400);

  let bytes = 0;
  let body = '';
  const decoder = new TextDecoder();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 8192) {
      await reader.cancel();
      return json({ error: 'Ответ слишком длинный.' }, 413);
    }
    body += decoder.decode(value, { stream: true });
  }
  const fields = new URLSearchParams(body + decoder.decode());
  const guestName = fields.get('guestName')?.trim() ?? '';
  const attendance = fields.get('attendance');
  const companions = fields.get('companions')?.trim() ?? '';
  const preferences = [...new Set(fields.getAll('drinks'))];
  const submissionId = fields.get('submissionId') ?? crypto.randomUUID();

  if (!guestName || guestName.length > 120 || companions.length > 300 || !/^[a-f0-9-]{36}$/i.test(submissionId)) {
    return json({ error: 'Проверьте имя, фамилию и поле для сопровождающих.' }, 400);
  }
  if (!Object.hasOwn(attendanceLabels, attendance)) {
    return json({ error: 'Укажите, планируете ли Вы присутствовать.' }, 400);
  }
  if (preferences.some((choice) => !drinks.has(choice)) ||
      (preferences.includes('Не пью алкоголь') && preferences.length > 1)) {
    return json({ error: 'Проверьте выбранные напитки.' }, 400);
  }

  database.prepare(
    'INSERT INTO guest_responses (submission_id, guest_name, attendance, companions, drinks) VALUES (?, ?, ?, ?, ?) ON CONFLICT(submission_id) DO NOTHING'
  ).run(submissionId, guestName, attendance, companions, JSON.stringify(preferences));
  return json({ ok: true }, 201);
}

function serveAsset(request, { type, body }) {
  const headers = new Headers({ ...privateHeaders, 'Content-Type': type });
  if (type !== 'video/mp4') return new Response(request.method === 'HEAD' ? null : body, { headers });

  headers.set('Accept-Ranges', 'bytes');
  headers.set('Content-Length', String(body.length));
  const range = request.headers.get('Range');
  if (request.method === 'HEAD' || !range) {
    return new Response(request.method === 'HEAD' ? null : body, { headers });
  }

  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  const first = match?.[1];
  const last = match?.[2];
  const start = first ? Number(first) : Math.max(0, body.length - Number(last));
  const end = first && last ? Math.min(Number(last), body.length - 1) : body.length - 1;
  if (!match || (!first && !last) || !Number.isSafeInteger(start) || start > end) {
    headers.set('Content-Range', `bytes */${body.length}`);
    headers.delete('Content-Length');
    return new Response(null, { status: 416, headers });
  }
  headers.set('Content-Range', `bytes ${start}-${end}/${body.length}`);
  headers.set('Content-Length', String(end - start + 1));
  return new Response(body.subarray(start, end + 1), { status: 206, headers });
}

import { createHash, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';

const port = Number(process.env.PORT || 8080);
const configuredURL = new URL(process.env.SITE_ORIGIN || `http://localhost:${port}`);
const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(configuredURL.hostname);
if (configuredURL.protocol !== 'https:' && !(loopback && configuredURL.protocol === 'http:')) {
  throw new Error('Set SITE_ORIGIN to the public HTTPS origin.');
}
if (configuredURL.pathname !== '/' || configuredURL.search || configuredURL.hash || configuredURL.username || configuredURL.password) {
  throw new Error('SITE_ORIGIN must be a scheme and host without a path, query, or credentials.');
}
const origin = configuredURL.origin;
const username = process.env.ADMIN_USER || 'admin';
const password = process.env.ADMIN_PASSWORD || '';
if (username.includes(':') || password.length < 16) {
  throw new Error('Set ADMIN_PASSWORD to a strong password of at least 16 characters. ADMIN_USER cannot contain a colon.');
}
const digest = (data) => createHash('sha256').update(data).digest();
const expectedAuth = digest(`${username}:${password}`);

process.umask(0o077);
const dataFile = resolve(process.env.DATABASE_PATH || 'data/guests.sqlite');
mkdirSync(dirname(dataFile), { recursive: true, mode: 0o700 });
const database = new DatabaseSync(dataFile);
database.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; BEGIN IMMEDIATE');
try {
  const current = database.prepare('PRAGMA user_version').get().user_version;
  const migrations = new URL('./migrations/', import.meta.url);
  const files = readdirSync(migrations).filter((file) => /^\d{4}_.*\.sql$/.test(file)).sort();
  for (const [index, filename] of files.entries()) {
    if (index >= current) database.exec(readFileSync(new URL(filename, migrations), 'utf8'));
  }
  if (current < files.length) database.exec(`PRAGMA user_version=${files.length}`);
  database.exec('COMMIT');
} catch (error) {
  database.exec('ROLLBACK');
  throw error;
}

const types = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  webp: 'image/webp',
  mp4: 'video/mp4',
};
const publicDir = new URL('./public/', import.meta.url);
const assets = new Map(readdirSync(publicDir, { withFileTypes: true })
  .filter((entry) => entry.isFile() && Object.hasOwn(types, entry.name.split('.').at(-1)))
  .map(({ name }) => [`/${name}`, {
    type: types[name.split('.').at(-1)], body: readFileSync(new URL(name, publicDir)),
  }]));

function authenticated(request) {
  const match = /^Basic ([A-Za-z0-9+/=]+)$/i.exec(request.headers.get('Authorization') || '');
  return Boolean(match && timingSafeEqual(digest(Buffer.from(match[1], 'base64')), expectedAuth));
}

async function handle(request) {
  const url = new URL(request.url);
  if (url.origin !== origin) return new Response(null, { status: 400 });

  if (url.pathname === '/api/rsvp') {
    if (request.method !== 'POST') return json({ error: 'Метод не поддерживается.' }, 405);
    return saveResponse(request, url);
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405 });
  }
  if (['/admin', '/admin/'].includes(url.pathname)) {
    if (!authenticated(request)) {
      return new Response('Введите логин и пароль администратора.', {
        status: 401,
        headers: {
          ...privateHeaders,
          'Content-Type': 'text/plain; charset=utf-8',
          'WWW-Authenticate': 'Basic realm="Wedding RSVP", charset="UTF-8"',
        },
      });
    }
    return listResponses(url);
  }
  const asset = assets.get(url.pathname === '/' ? '/index.html' : url.pathname);
  return asset ? serveAsset(request, asset) : new Response(null, { status: 404 });
}

const server = createServer(async (incoming, outgoing) => {
  try {
    const headers = new Headers();
    for (const [name, value] of Object.entries(incoming.headers)) {
      if (value) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
    }
    const method = incoming.method;
    const body = ['GET', 'HEAD'].includes(method) ? undefined : Readable.toWeb(incoming);
    const request = new Request(new URL(incoming.url, origin), {
      method, headers, body, ...(body ? { duplex: 'half' } : {}),
    });
    const response = await handle(request);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body && method !== 'HEAD') {
      Readable.fromWeb(response.body).on('error', () => outgoing.destroy()).pipe(outgoing);
    } else {
      outgoing.end();
    }
  } catch (error) {
    console.error('Request failed:', error.message);
    if (!outgoing.headersSent) {
      outgoing.writeHead(503, { ...privateHeaders, 'Content-Type': 'application/json; charset=utf-8' });
      outgoing.end(JSON.stringify({ error: 'Не удалось обработать запрос. Попробуйте ещё раз.' }));
    } else {
      outgoing.destroy();
    }
  }
});
server.listen(port, process.env.HOST || (loopback ? '127.0.0.1' : '0.0.0.0'), () => {
  console.log(`Wedding site listening on port ${port}`);
});

// POST /api/foto?id=i01&visit=v1&f=fecha  (cuerpo: JPEG) -> guarda en fotos-actuales/ y lo registra en la visita
// GET  /api/foto?name=i01-v1-123.jpg                    -> imagen
const L = require('./_lib');

const ID = /^[a-z]\d{1,16}$/;
const NAME = /^[a-z]\d{1,16}-v[123]-\d{10,14}\.jpg$/;

module.exports = async (req, res) => {
  try {
    if (!L.authorized(req)) return L.send(res, 401, { error: 'Contraseña incorrecta' });
    const url = new URL(req.url, 'http://x');

    if (req.method === 'GET') {
      const name = url.searchParams.get('name') || '';
      if (!NAME.test(name)) return L.send(res, 400, { error: 'nombre inválido' });
      const buf = await L.readPhoto(name).catch(() => null);
      if (!buf) return L.send(res, 404, { error: 'no existe' });
      res.statusCode = 200;
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
      return res.end(buf);
    }
    if (req.method !== 'POST') return L.send(res, 405, { error: 'Método no permitido' });

    const id = url.searchParams.get('id') || '';
    const visit = url.searchParams.get('visit') || '';
    const fecha = (url.searchParams.get('f') || '').slice(0, 40);
    if (!ID.test(id) || !['v1', 'v2', 'v3'].includes(visit)) return L.send(res, 400, { error: 'id o visita inválidos' });
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const buf = Buffer.concat(chunks);
    if (buf.length < 100 || buf[0] !== 0xff || buf[1] !== 0xd8) return L.send(res, 400, { error: 'Debe ser JPEG' });
    if (buf.length > 3.2 * 1024 * 1024) return L.send(res, 413, { error: 'Foto demasiado grande' });

    const name = `${id}-${visit}-${Date.now()}.jpg`;
    await L.savePhoto(name, buf, `Inspección: foto de ${id} (${visit})`);
    await L.updateData((d) => {
      const it = (d.items[id] = d.items[id] || { v: {} });
      const v = (it.v[visit] = it.v[visit] || {});
      v.fotos = [...(v.fotos || []), { n: name, f: fecha }];
      it.t = Date.now();
    }, `Inspección: registra foto de ${id} (${visit})`);
    return L.send(res, 200, { ok: true, name });
  } catch (e) {
    console.error(e);
    return L.send(res, 500, { error: e.message });
  }
};

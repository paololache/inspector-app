// POST /api/foto?id=i01   (cuerpo: JPEG binario)  -> { name }  guarda en fotos-actuales/
// GET  /api/foto?name=i01-123.jpg                  -> imagen
const L = require('./_lib');

const ID = /^[a-z]\d{1,16}$/;
const NAME = /^[a-z]\d{1,16}-\d{10,14}\.jpg$/;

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
    if (!ID.test(id)) return L.send(res, 400, { error: 'id inválido' });
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const buf = Buffer.concat(chunks);
    if (buf.length < 100 || buf[0] !== 0xff || buf[1] !== 0xd8) return L.send(res, 400, { error: 'Debe ser JPEG' });
    if (buf.length > 3.2 * 1024 * 1024) return L.send(res, 413, { error: 'Foto demasiado grande' });

    const name = `${id}-${Date.now()}.jpg`;
    await L.savePhoto(name, buf, `Inspección: foto actual de ${id}`);
    return L.send(res, 200, { ok: true, name });
  } catch (e) {
    console.error(e);
    return L.send(res, 500, { error: e.message });
  }
};

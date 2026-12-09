// GET  /api/datos  -> { items, extra }
// POST /api/datos  -> { op:'patch', id, patch:{est,lev,nota,foto,fecha} } | { op:'extra', item:{...} }
const L = require('./_lib');

const CAMPOS = { est: ['Bueno', 'Regular', 'Malo'], lev: ['Pendiente', 'Levantado', 'En discusión'] };
const txt = (v, max) => String(v ?? '').slice(0, max);
const ID = /^[a-z]\d{1,16}$/;

module.exports = async (req, res) => {
  try {
    if (!L.authorized(req)) return L.send(res, 401, { error: 'Contraseña incorrecta' });
    if (req.method === 'GET') return L.send(res, 200, await L.readData());
    if (req.method !== 'POST') return L.send(res, 405, { error: 'Método no permitido' });

    const b = await L.readJson(req);
    if (b.op === 'patch') {
      if (!ID.test(b.id || '')) return L.send(res, 400, { error: 'id inválido' });
      const p = b.patch || {}, clean = {};
      if (p.est !== undefined && CAMPOS.est.includes(p.est)) clean.est = p.est;
      if (p.lev !== undefined && CAMPOS.lev.includes(p.lev)) clean.lev = p.lev;
      if (p.nota !== undefined) clean.nota = txt(p.nota, 4000);
      if (p.fecha !== undefined) clean.fecha = txt(p.fecha, 40);
      if (p.foto !== undefined && /^[\w.-]+\.jpg$/.test(p.foto)) clean.foto = p.foto;
      const data = await L.updateData(
        (d) => { d.items[b.id] = { ...(d.items[b.id] || {}), ...clean, t: Date.now() }; },
        `Inspección: actualiza ${b.id}`
      );
      return L.send(res, 200, { ok: true, item: data.items[b.id] });
    }
    if (b.op === 'extra') {
      const i = b.item || {};
      const item = {
        id: ID.test(i.id || '') ? i.id : 'x' + Date.now(),
        amb: txt(i.amb, 80), el: txt(i.el, 160), obs: txt(i.obs, 2000),
        sev: ['Leve', 'Moderada', 'Alta', 'Ninguna'].includes(i.sev) ? i.sev : 'Leve',
        resp: ['Inquilino', 'Propietario', 'A definir'].includes(i.resp) ? i.resp : 'A definir',
        ft: '', est: 'Regular', cla: '', rec: '',
      };
      if (!item.amb || !item.el) return L.send(res, 400, { error: 'Faltan datos' });
      await L.updateData((d) => { d.extra = d.extra.filter((x) => x.id !== item.id).concat(item); }, `Inspección: nueva observación ${item.id}`);
      return L.send(res, 200, { ok: true, item });
    }
    return L.send(res, 400, { error: 'op inválida' });
  } catch (e) {
    console.error(e);
    return L.send(res, 500, { error: e.message });
  }
};

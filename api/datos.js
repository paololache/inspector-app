// GET  /api/datos  -> { items, extra }
// POST /api/datos  -> op: patch | delFoto | extra | delExtra
const L = require('./_lib');

const EST = ['Bueno', 'Regular', 'Malo'];
const LEV = ['Pendiente', 'Realizado', 'Levantado', 'En discusión'];
const VISITAS = ['v1', 'v2', 'v3'];
const txt = (v, max) => String(v ?? '').slice(0, max);
const ID = /^[a-z]\d{1,16}$/;
const FOTO = /^[a-z]\d{1,16}-v[123]-\d{10,14}\.jpg$/;

module.exports = async (req, res) => {
  try {
    if (!L.authorized(req)) return L.send(res, 401, { error: 'Contraseña incorrecta' });
    if (req.method === 'GET') return L.send(res, 200, await L.readData());
    if (req.method !== 'POST') return L.send(res, 405, { error: 'Método no permitido' });

    const b = await L.readJson(req);
    const visita = () => (VISITAS.includes(b.visit) ? b.visit : null);

    if (b.op === 'patch') {
      if (!ID.test(b.id || '') || !visita()) return L.send(res, 400, { error: 'id o visita inválidos' });
      const p = b.patch || {}, c = {};
      if (EST.includes(p.est)) c.est = p.est;
      if (LEV.includes(p.lev)) c.lev = p.lev;
      if (p.nota !== undefined) c.nota = txt(p.nota, 4000);
      if (p.notif !== undefined) c.notif = txt(p.notif, 80);
      if (p.rate === null) c.rate = null;
      else if (Number.isInteger(p.rate) && p.rate >= 0 && p.rate <= 5) c.rate = p.rate;
      await L.updateData((d) => {
        const it = (d.items[b.id] = d.items[b.id] || { v: {} });
        it.v[b.visit] = { fotos: [], ...(it.v[b.visit] || {}), ...c };
        it.t = Date.now();
      }, `Inspección: ${b.id} (${b.visit})`);
      return L.send(res, 200, { ok: true });
    }

    if (b.op === 'delFoto') {
      if (!ID.test(b.id || '') || !visita() || !FOTO.test(b.name || '')) return L.send(res, 400, { error: 'datos inválidos' });
      await L.updateData((d) => {
        const v = d.items[b.id]?.v?.[b.visit];
        if (v) v.fotos = (v.fotos || []).filter((f) => f.n !== b.name);
      }, `Inspección: quita foto de ${b.id}`);
      await L.deletePhoto(b.name).catch((e) => console.error(e));
      return L.send(res, 200, { ok: true });
    }

    if (b.op === 'extra') {
      const i = b.item || {};
      const item = {
        id: ID.test(i.id || '') ? i.id : 'x' + Date.now(),
        amb: txt(i.amb, 80).trim(), el: txt(i.el, 160).trim(), obs: txt(i.obs, 2000),
        sev: ['Leve', 'Moderada', 'Alta', 'Ninguna'].includes(i.sev) ? i.sev : 'Leve',
        resp: ['Inquilino', 'Propietario', 'A definir'].includes(i.resp) ? i.resp : 'A definir',
        ft: '', est: 'Regular', cla: '', rec: '',
      };
      if (!item.amb || !item.el) return L.send(res, 400, { error: 'Faltan datos' });
      await L.updateData((d) => { d.extra = d.extra.filter((x) => x.id !== item.id).concat(item); }, `Inspección: agrega ${item.id}`);
      return L.send(res, 200, { ok: true, item });
    }

    if (b.op === 'delExtra') {
      if (!/^x\d{1,16}$/.test(b.id || '')) return L.send(res, 400, { error: 'id inválido' });
      let fotos = [];
      await L.updateData((d) => {
        for (const v of Object.values(d.items[b.id]?.v || {})) fotos.push(...(v.fotos || []).map((f) => f.n));
        d.extra = d.extra.filter((x) => x.id !== b.id);
        delete d.items[b.id];
      }, `Inspección: elimina ${b.id}`);
      for (const n of fotos) if (FOTO.test(n)) await L.deletePhoto(n).catch(() => {});
      return L.send(res, 200, { ok: true });
    }
    return L.send(res, 400, { error: 'op inválida' });
  } catch (e) {
    console.error(e);
    return L.send(res, 500, { error: e.message });
  }
};

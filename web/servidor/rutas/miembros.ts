// Gestión de miembros, solo para administradores: listar, crear, activar/desactivar y cambiar rol.
// Al desactivar, se revocan en flespi las llaves vigentes de esa persona y se anulan sus sesiones.
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { obtenerBd } from '../bd.js';
import { publicarMiembros, revocarLlaves } from '../flespi.js';
import { json, leerJson, texto } from '../http.js';
import { miembroDe } from '../sesion.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const claveTemporal = () => randomUUID().replaceAll('-', '').slice(0, 14);

export async function miembros(req: Request): Promise<Response> {
  const bd = obtenerBd();
  const quien = await miembroDe(req, bd);
  if (!quien || quien.miembro.rol !== 'admin') return json({ error: 'Solo un administrador puede gestionar miembros.' }, 403);
  const yo = quien.miembro;
  const pedido = await leerJson(req);
  if (!pedido) return json({ error: 'JSON inválido' }, 400);
  const otro = texto(pedido.user_id, 36);
  try {
    switch (pedido.accion) {
      case 'listar': {
        const filas = await bd.consulta(
          'select user_id::text as user_id, nombre, rol, activo, creado from public.miembros order by creado');
        return json({ miembros: filas });
      }
      case 'crear': {
        const email = texto(pedido.email, 254).trim().toLowerCase(), nombre = texto(pedido.nombre, 41).trim();
        if (!/^\S+@\S+\.\S+$/.test(email) || !nombre || nombre.length > 40) return json({ error: 'Correo o nombre inválido.' }, 400);
        const [existe] = await bd.consulta('select 1 from public.usuarios where email = $1', [email]);
        if (existe) return json({ error: 'Ese correo ya tiene una cuenta.' }, 400);
        const id = randomUUID(), clave = claveTemporal();
        await bd.transaccion([
          { texto: 'insert into public.usuarios (id, email, clave_hash) values ($1, $2, $3)', params: [id, email, await bcrypt.hash(clave, 10)] },
          { texto: 'insert into public.miembros (user_id, nombre, rol) values ($1, $2, $3)', params: [id, nombre, pedido.rol === 'admin' ? 'admin' : 'miembro'] },
        ]);
        await publicarMiembros(bd);
        // La clave temporal se muestra una sola vez al admin para que se la entregue a la persona.
        return json({ user_id: id, clave_temporal: clave });
      }
      case 'activar':
      case 'desactivar': {
        if (!UUID.test(otro)) return json({ error: 'Falta el usuario.' }, 400);
        if (otro === yo.user_id) return json({ error: 'No puedes desactivarte a ti mismo.' }, 400);
        const activo = pedido.accion === 'activar';
        await bd.transaccion([
          { texto: 'update public.miembros set activo = $2 where user_id = $1', params: [otro, activo] },
          // Las sesiones abiertas de quien pierde el acceso dejan de valer, aunque luego lo reactiven.
          ...(activo ? [] : [{ texto: 'update public.usuarios set version_sesion = version_sesion + 1 where id = $1', params: [otro] }]),
        ]);
        const revocadas = activo ? 0 : await revocarLlaves(otro);
        await publicarMiembros(bd);
        return json({ ok: true, revocadas });
      }
      case 'rol': {
        if (!UUID.test(otro)) return json({ error: 'Falta el usuario.' }, 400);
        if (otro === yo.user_id) return json({ error: 'No puedes cambiar tu propio rol.' }, 400);
        await bd.consulta('update public.miembros set rol = $2 where user_id = $1', [otro, pedido.rol === 'admin' ? 'admin' : 'miembro']);
        return json({ ok: true });
      }
      default: return json({ error: 'Acción desconocida' }, 400);
    }
  } catch (e) {
    console.error(e);
    return json({ error: 'Error del servidor' }, 500);
  }
}

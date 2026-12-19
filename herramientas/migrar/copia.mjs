// Lógica de la copia Supabase → Neon, separada de la red para poder probarla (web/tests/migracion.test.ts).
// origen(sql) devuelve filas de Supabase; destino.consulta(texto, params) escribe en Neon.
// Se puede correr varias veces, también después del cambio: actualiza cuentas y miembros, y solo agrega el historial que falte.
import { randomBytes } from 'node:crypto';
import bcrypt from '../../web/node_modules/bcryptjs/index.js';

export const CONSULTAS = {
  cuentas: `select u.id::text as id, lower(u.email) as email, coalesce(u.encrypted_password, '') as clave_hash,
                   u.created_at as creado, m.nombre, m.rol, m.activo, m.creado as miembro_creado
              from auth.users u join public.miembros m on m.user_id = u.id order by m.creado`,
  sinMiembro: `select count(*)::int as n from auth.users u
                where not exists (select 1 from public.miembros m where m.user_id = u.id)`,
  totalHistorial: 'select count(*)::int as n from public.historial',
  historial: (desde, n) => `select id, ts, user_id, orden, resultado, motivo from public.historial
                              where id > ${Number(desde)} order by id limit ${Number(n)}`,
};

const LOTE = 500;
const SALTO = 1_000_000;
const esBcrypt = h => /^\$2[aby]\$\d\d\$.{53}$/.test(h);

/**
 * Copia cuentas (con su hash bcrypt, así nadie cambia de contraseña), miembros e historial.
 * Con probar=true solo cuenta lo que copiaría, sin escribir nada.
 */
export async function copiar({ origen, destino, probar = false, aviso = console.log }) {
  const [{ existe }] = await destino.consulta("select to_regclass('public.usuarios') is not null as existe");
  if (!existe) throw new Error('La base de Neon no tiene el esquema. Corre primero: node herramientas/migrar/crear-esquema.mjs');

  const cuentas = await origen(CONSULTAS.cuentas);
  const [{ n: sinMiembro }] = await origen(CONSULTAS.sinMiembro);
  const [{ n: totalHistorial }] = await origen(CONSULTAS.totalHistorial);
  aviso(`Supabase: ${cuentas.length} miembros con cuenta, ${totalHistorial} filas de historial` +
    (sinMiembro ? ` (${sinMiembro} cuenta(s) sin fila de miembro: no se copian, no podían usar el portón)` : ''));

  // Una cuenta sin contraseña bcrypt (p. ej. invitada por correo y nunca entró) recibe una clave temporal.
  const temporales = [];
  const filas = cuentas.map(c => {
    if (esBcrypt(c.clave_hash)) return c;
    const clave = randomBytes(9).toString('base64url');
    temporales.push({ email: c.email, nombre: c.nombre, clave });
    return { ...c, clave_hash: bcrypt.hashSync(clave, 10) };
  });
  if (probar) {
    aviso(`(prueba) se copiarían ${filas.length} cuentas; ${temporales.length} necesitarían clave temporal. No se escribió nada.`);
    return { cuentas: filas.length, temporales: temporales.map(t => t.email), historial: totalHistorial, escrito: false };
  }

  await destino.consulta(
    `insert into public.usuarios (id, email, clave_hash, creado)
       select id, email, clave_hash, creado from json_to_recordset($1::json) as x(id uuid, email text, clave_hash text, creado timestamptz)
     on conflict (id) do update set email = excluded.email, clave_hash = excluded.clave_hash`, [JSON.stringify(filas)]);
  await destino.consulta(
    `insert into public.miembros (user_id, nombre, rol, activo, creado)
       select id, nombre, rol, activo, miembro_creado from json_to_recordset($1::json)
         as x(id uuid, nombre text, rol text, activo boolean, miembro_creado timestamptz)
     on conflict (user_id) do update set nombre = excluded.nombre, rol = excluded.rol, activo = excluded.activo`, [JSON.stringify(filas)]);

  let desde = 0, copiadas = 0;
  for (;;) {
    const lote = await origen(CONSULTAS.historial(desde, LOTE));
    if (!lote.length) break;
    await destino.consulta(
      `insert into public.historial (id, ts, user_id, orden, resultado, motivo)
         select id, ts, user_id, orden, resultado, coalesce(motivo, '') from json_populate_recordset(null::public.historial, $1::json)
       on conflict (id) do nothing`, [JSON.stringify(lote)]);
    copiadas += lote.length;
    desde = Math.max(...lote.map(f => Number(f.id)));
  }
  // Los eventos que guarde Neon se numeran un millón más arriba que el último de Supabase. Así, si esta copia
  // vuelve a correr después de cambiar el webhook, lo que Supabase alcanzó a guardar entra sin chocar.
  await destino.consulta(
    `select setval(pg_get_serial_sequence('public.historial', 'id'),
       greatest((select last_value from public.historial_id_seq), (select coalesce(max(id), 1) from public.historial), $1::bigint + ${SALTO}))`,
    [desde]);

  const [neon] = await destino.consulta(
    `select (select count(*)::int from public.usuarios) as usuarios, (select count(*)::int from public.miembros) as miembros,
            (select count(*)::int from public.historial) as historial`);
  aviso(`Neon ahora: ${neon.usuarios} cuentas, ${neon.miembros} miembros, ${neon.historial} filas de historial (leídas de Supabase en esta pasada: ${copiadas}).`);
  for (const t of temporales) aviso(`  Clave temporal para ${t.nombre} <${t.email}>: ${t.clave}  (entrégasela; no se vuelve a mostrar)`);
  const ok = neon.miembros >= filas.length && neon.historial >= totalHistorial;
  if (!ok) aviso('ATENCIÓN: Neon tiene menos filas que Supabase. Revisa los mensajes de arriba antes de seguir.');
  return { cuentas: filas.length, temporales: temporales.map(t => t.email), historial: neon.historial, escrito: true, ok };
}

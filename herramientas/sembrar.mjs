// Crea las cuentas de prueba (Admin, Usuario A, Usuario B) en Neon y publica la lista de miembros en flespi.
// Uso: DATABASE_URL='postgresql://...' node herramientas/sembrar.mjs
// Las contraseñas se escriben SOLO en ~/.config/porton/cuentas.txt (chmod 600), nunca en el repo.
// Si la cuenta ya existe, le pone una contraseña nueva (sirve para recuperar el acceso de prueba).
import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { randomBytes, randomUUID } from 'node:crypto';
import bcrypt from '../web/node_modules/bcryptjs/index.js';
import { neon } from '../web/node_modules/@neondatabase/serverless/index.mjs';

if (!process.env.DATABASE_URL) { console.error('Falta DATABASE_URL (cadena de conexión de Neon).'); process.exit(1); }
const sql = neon(process.env.DATABASE_URL);
const dir = `${homedir()}/.config/porton`;
const leer = n => readFileSync(`${dir}/${n}`, 'utf8').trim();

const cuentas = [
  { email: 'admin@porton-iot.app', nombre: 'Admin', rol: 'admin' },
  { email: 'usuario.a@porton-iot.app', nombre: 'Usuario A', rol: 'miembro' },
  { email: 'usuario.b@porton-iot.app', nombre: 'Usuario B', rol: 'miembro' },
];
const lineas = [];
for (const c of cuentas) {
  const clave = randomBytes(9).toString('base64url'), hash = bcrypt.hashSync(clave, 10);
  const [{ id }] = await sql.query(
    `insert into public.usuarios (id, email, clave_hash) values ($1, $2, $3)
     on conflict (email) do update set clave_hash = excluded.clave_hash returning id::text as id`, [randomUUID(), c.email, hash]);
  await sql.query(
    `insert into public.miembros (user_id, nombre, rol, activo) values ($1, $2, $3, true)
     on conflict (user_id) do update set nombre = excluded.nombre, rol = excluded.rol, activo = true`, [id, c.nombre, c.rol]);
  lineas.push(`${c.nombre}\t${c.email}\t${clave}`);
}
writeFileSync(`${dir}/cuentas.txt`, lineas.join('\n') + '\n', { mode: 0o600 });

// Lista {id: nombre} retenida para el ESP32 y las apps.
const filas = await sql.query('select user_id::text as user_id, nombre from public.miembros where activo order by creado');
const r = await fetch('https://flespi.io/mqtt/messages', {
  method: 'POST',
  headers: { Authorization: `FlespiToken ${leer('flespi-master')}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ topic: 'porton/miembros', payload: JSON.stringify(Object.fromEntries(filas.map(m => [m.user_id, m.nombre]))), retained: true }),
});
console.log(`cuentas listas: ${lineas.length} (en ${dir}/cuentas.txt); miembros publicados: ${r.status}`);

// Copia Supabase → Neon con dos Postgres reales en memoria: uno imita a Supabase (auth.users) y otro es bd/esquema.sql.
import { PGlite } from '@electric-sql/pglite';
import bcrypt from 'bcryptjs';
import { beforeEach, expect, test } from 'vitest';
import { copiar } from '../../herramientas/migrar/copia.mjs';
import { ESQUEMA, IDS } from './servidor/ayuda';

const SUPABASE = `
  create schema auth;
  create table auth.users (id uuid primary key, email text, encrypted_password text, created_at timestamptz default now());
  create table public.miembros (user_id uuid primary key, nombre text, rol text, activo boolean, creado timestamptz default now());
  create table public.historial (id bigserial primary key, ts timestamptz default now(), user_id text, orden text, resultado text, motivo text default '');`;
const HASH = bcrypt.hashSync('la-de-siempre', 4).replace(/^\$2b\$/, '$2a$');

let supa: PGlite, neon: PGlite;
const origen = async (sql: string) => (await supa.query(sql)).rows;
const destino = () => ({ consulta: async (t: string, p: unknown[] = []) => (await neon.query(t, p)).rows });
const callado = () => {};

beforeEach(async () => {
  supa = new PGlite(); neon = new PGlite();
  await supa.exec(SUPABASE); await neon.exec(ESQUEMA);
  await supa.query(`insert into auth.users (id, email, encrypted_password) values
    ($1, 'Admin@Porton.test', $4), ($2, 'ana@porton.test', $4), ($3, 'invitada@porton.test', ''),
    ('00000000-0000-4000-8000-000000000fff', 'sin-miembro@porton.test', $4)`, [IDS.admin, IDS.ana, IDS.beto, HASH]);
  await supa.query(`insert into public.miembros (user_id, nombre, rol, activo) values
    ($1, 'Admin', 'admin', true), ($2, 'Ana', 'miembro', true), ($3, 'Beto', 'miembro', false)`, [IDS.admin, IDS.ana, IDS.beto]);
  for (let i = 0; i < 1203; i++) await supa.query("insert into public.historial (user_id, orden, resultado) values ($1, 'abrir', 'aceptada')", [IDS.ana]);
}, 60_000);

test('sin esquema en Neon no escribe nada y dice qué correr', async () => {
  const vacia = new PGlite();
  await expect(copiar({ origen, destino: { consulta: async (t: string) => (await vacia.query(t)).rows }, aviso: callado }))
    .rejects.toThrow(/crear-esquema/);
});
test('--probar solo cuenta', async () => {
  const r = await copiar({ origen, destino: destino(), probar: true, aviso: callado });
  expect(r).toMatchObject({ cuentas: 3, historial: 1203, escrito: false, temporales: ['invitada@porton.test'] });
  expect((await neon.query('select * from usuarios')).rows).toHaveLength(0);
});
test('copia cuentas con su hash, miembros y todo el historial', async () => {
  const r = await copiar({ origen, destino: destino(), aviso: callado });
  expect(r).toMatchObject({ cuentas: 3, historial: 1203, ok: true });
  const ana = (await neon.query<{ clave_hash: string; email: string }>('select email, clave_hash from usuarios where id = $1', [IDS.ana])).rows[0];
  expect(ana.clave_hash).toBe(HASH);
  expect(await bcrypt.compare('la-de-siempre', ana.clave_hash)).toBe(true);
  expect((await neon.query('select email from usuarios where id = $1', [IDS.admin])).rows[0]).toEqual({ email: 'admin@porton.test' });
  expect((await neon.query('select activo from miembros where user_id = $1', [IDS.beto])).rows[0]).toEqual({ activo: false });
  expect((await neon.query('select 1 from usuarios where email = $1', ['sin-miembro@porton.test'])).rows).toHaveLength(0);
  const ids = (await neon.query<{ min: number; max: number }>('select min(id)::int as min, max(id)::int as max from historial')).rows[0];
  expect(ids).toEqual({ min: 1, max: 1203 });
});
test('una cuenta sin contraseña recibe una clave temporal que sirve', async () => {
  const mensajes: string[] = [];
  await copiar({ origen, destino: destino(), aviso: m => mensajes.push(m) });
  const linea = mensajes.find(m => m.includes('invitada@porton.test'))!;
  const clave = linea.match(/: (\S+)\s+\(entrégasela/)![1];
  const { clave_hash } = (await neon.query<{ clave_hash: string }>('select clave_hash from usuarios where id = $1', [IDS.beto])).rows[0];
  expect(await bcrypt.compare(clave, clave_hash)).toBe(true);
});
test('después del cambio: no duplica, no choca con lo que el webhook ya guardó en Neon y trae lo que faltaba', async () => {
  await copiar({ origen, destino: destino(), aviso: callado });
  // El webhook ya apunta a Neon y guarda un evento; mientras tanto Supabase alcanzó a guardar otro.
  await neon.query("insert into historial (user_id, orden, resultado) values ('en-neon', 'abrir', 'aceptada')");
  await supa.query("insert into public.historial (user_id, orden, resultado) values ('en-supabase', 'cerrar', 'aceptada')");
  await supa.query("update public.miembros set nombre = 'Ana María' where user_id = $1", [IDS.ana]);
  const r = await copiar({ origen, destino: destino(), aviso: callado });
  expect(r.historial).toBe(1205);
  const quienes = (await neon.query<{ user_id: string }>("select user_id from historial where user_id like 'en-%' order by user_id")).rows;
  expect(quienes.map(q => q.user_id)).toEqual(['en-neon', 'en-supabase']);
  expect((await neon.query('select nombre from miembros where user_id = $1', [IDS.ana])).rows[0]).toEqual({ nombre: 'Ana María' });
  const otra = await copiar({ origen, destino: destino(), aviso: callado });
  expect(otra.historial).toBe(1205);
});

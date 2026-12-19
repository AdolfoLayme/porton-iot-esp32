// Crea en Neon las tablas, el rol de lectura y las reglas de bd/esquema.sql. Se corre una sola vez.
// Uso: DATABASE_URL='postgresql://...' node herramientas/migrar/crear-esquema.mjs
// (También se puede pegar bd/esquema.sql en el SQL Editor de la consola de Neon y darle Run.)
import { readFileSync } from 'node:fs';
import { Pool, neonConfig } from '../../web/node_modules/@neondatabase/serverless/index.mjs';

const url = process.env.DATABASE_URL;
if (!url) { console.error('Falta DATABASE_URL (cadena de conexión de Neon).'); process.exit(1); }
neonConfig.webSocketConstructor = globalThis.WebSocket;   // Node 22 ya trae WebSocket
const pool = new Pool({ connectionString: url });
try {
  const { rows: [{ existe }] } = await pool.query("select to_regclass('public.usuarios') is not null as existe");
  if (existe) { console.log('La base ya tiene el esquema del portón; no se tocó nada.'); process.exit(0); }
  // Sin parámetros, Postgres acepta varias sentencias en una sola consulta.
  await pool.query(readFileSync(new URL('../../bd/esquema.sql', import.meta.url), 'utf8'));
  const { rows } = await pool.query("select tablename from pg_tables where schemaname = 'public' order by 1");
  console.log(`Esquema creado: ${rows.map(r => r.tablename).join(', ')}.`);
} finally { await pool.end(); }

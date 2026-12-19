// Copia miembros (con sus contraseñas, como hash bcrypt) e historial de Supabase a Neon.
// No borra ni cambia nada en Supabase: solo lee. Se puede correr varias veces (la última, justo antes del cambio).
//
// Uso (desde la raíz del repo, con pnpm -C web install hecho):
//   SUPABASE_REF=abcd1234 DATABASE_URL='postgresql://...' node herramientas/migrar/copiar-datos.mjs --probar
//   SUPABASE_REF=abcd1234 DATABASE_URL='postgresql://...' node herramientas/migrar/copiar-datos.mjs
// El token personal de Supabase (sbp_...) se lee de SUPABASE_TOKEN o de ~/.config/porton/supabase-token.
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { neon } from '../../web/node_modules/@neondatabase/serverless/index.mjs';
import { copiar } from './copia.mjs';

const falta = n => { console.error(`Falta ${n}. Mira docs/migracion-neon.md.`); process.exit(1); };
const REF = process.env.SUPABASE_REF || falta('SUPABASE_REF (la parte antes de .supabase.co en la URL del proyecto)');
const URL_NEON = process.env.DATABASE_URL || falta('DATABASE_URL (cadena de conexión de Neon)');
const archivoToken = `${homedir()}/.config/porton/supabase-token`;
const TOKEN = process.env.SUPABASE_TOKEN || (existsSync(archivoToken) ? readFileSync(archivoToken, 'utf8').trim() : falta('SUPABASE_TOKEN'));

/** Lee de Supabase con la Management API (POST /v1/projects/{ref}/database/query). */
async function origen(query) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${REF}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  const cuerpo = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`Supabase respondió ${r.status}: ${JSON.stringify(cuerpo)}. ¿El proyecto está pausado o el token venció?`);
  return cuerpo;
}

const sql = neon(URL_NEON);
const destino = { consulta: (texto, params = []) => sql.query(texto, params) };
const r = await copiar({ origen, destino, probar: process.argv.includes('--probar') });
process.exit(r.escrito && !r.ok ? 1 : 0);

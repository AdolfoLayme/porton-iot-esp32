// Base real de Postgres en memoria (PGlite) con bd/esquema.sql, y flespi/Gemini simulados.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import bcrypt from 'bcryptjs';
import { vi } from 'vitest';
import { atender } from '../../servidor/app';
import { usarBd, type Bd, type Fila } from '../../servidor/bd';

export const ESQUEMA = readFileSync(new URL('../../../bd/esquema.sql', import.meta.url), 'utf8');
export const IDS = {
  admin: '00000000-0000-4000-8000-00000000000a',
  ana: '00000000-0000-4000-8000-0000000000a1',
  beto: '00000000-0000-4000-8000-0000000000b2',
};
export const CLAVE = 'clave-de-prueba-1';

export function bdDe(pg: PGlite): Bd {
  return {
    consulta: async <T>(texto: string, params: unknown[] = []) => (await pg.query(texto, params)).rows as T[],
    transaccion: pasos => pg.transaction(async tx => {
      const filas: Fila[][] = [];
      for (const p of pasos) filas.push((await tx.query(p.texto, p.params ?? [])).rows as Fila[]);
      return filas;
    }),
  };
}

/** Base nueva con Admin, Ana (miembro) y Beto (desactivado). Los hashes son $2a$ como los que guarda Supabase. */
export async function prepararBase(): Promise<PGlite> {
  const pg = new PGlite();
  await pg.exec(ESQUEMA);
  const hash = bcrypt.hashSync(CLAVE, 4).replace(/^\$2b\$/, '$2a$');
  for (const [id, email, nombre, rol, activo] of [
    [IDS.admin, 'admin@porton.test', 'Admin', 'admin', true],
    [IDS.ana, 'ana@porton.test', 'Ana', 'miembro', true],
    [IDS.beto, 'beto@porton.test', 'Beto', 'miembro', false],
  ] as const) {
    await pg.query('insert into usuarios (id, email, clave_hash) values ($1, $2, $3)', [id, email, hash]);
    await pg.query('insert into miembros (user_id, nombre, rol, activo) values ($1, $2, $3, $4)', [id, nombre, rol, activo]);
  }
  usarBd(bdDe(pg));
  return pg;
}

export function prepararEntorno() {
  process.env.SESION_SECRETO = 's'.repeat(40);
  process.env.FLESPI_MASTER = 'maestro-de-prueba';
  process.env.SECRETO_DISPOSITIVO = 'secreto-del-esp32';
  process.env.GEMINI_API_KEY = 'gemini-de-prueba';
}

export type Llamada = { url: string; metodo: string; cuerpo: unknown; cabeceras: Record<string, string> };
/** Simula flespi (tokens y mensajes) y Gemini. `gemini` decide qué responde cada modelo. */
export function simularRed(gemini: (modelo: string) => Response = () => new Response('{}', { status: 500 })) {
  const llamadas: Llamada[] = [];
  let tokens: { id: number; info: string }[] = [];
  let siguiente = 1;
  const resultado = (result: unknown) => new Response(JSON.stringify({ result }), { headers: { 'Content-Type': 'application/json' } });
  vi.stubGlobal('fetch', vi.fn(async (entrada: string | URL, init: RequestInit = {}) => {
    const url = String(entrada), metodo = init.method ?? 'GET';
    const cuerpo = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    llamadas.push({ url, metodo, cuerpo, cabeceras: Object.fromEntries(new Headers(init.headers).entries()) });
    if (url.startsWith('https://generativelanguage.googleapis.com/')) return gemini(url.split('/models/')[1].split(':')[0]);
    const ruta = url.replace('https://flespi.io', '');
    if (ruta.startsWith('/platform/tokens/all')) return resultado(tokens);
    if (ruta === '/platform/tokens' && metodo === 'POST') {
      const t = { id: siguiente++, info: cuerpo[0].info };
      tokens.push(t);
      return resultado([{ ...t, key: `llave-${t.id}` }]);
    }
    if (ruta.startsWith('/platform/tokens/') && metodo === 'DELETE') {
      const fuera = ruta.split('/').pop()!.split(',').map(Number);
      tokens = tokens.filter(t => !fuera.includes(t.id));
      return resultado([]);
    }
    if (ruta === '/mqtt/messages') return resultado([]);
    return new Response(JSON.stringify({ errors: [{ reason: 'ruta no simulada' }] }), { status: 404 });
  }));
  return { llamadas, tokens: () => tokens };
}

export async function pedir(ruta: string, cuerpo: unknown = {}, token?: string, cabeceras: Record<string, string> = {}) {
  const r = await atender(new Request(`https://porton.test/api?ruta=${ruta}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...cabeceras },
    body: typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo),
  }));
  return { estado: r.status, datos: await r.json() as Record<string, any> };
}

export async function entrarComo(email: string, clave = CLAVE): Promise<string> {
  const r = await pedir('entrar', { email, clave });
  if (r.estado !== 200) throw new Error(`no entró ${email}: ${JSON.stringify(r.datos)}`);
  return r.datos.token;
}

// Acceso a la base (Neon por HTTP). Las rutas solo ven esta interfaz: las pruebas la cambian por PGlite.
import { neon } from '@neondatabase/serverless';
import { requerido } from './entorno.js';

export type Fila = Record<string, unknown>;
export type Paso = { texto: string; params?: unknown[] };
export interface Bd {
  consulta<T = Fila>(texto: string, params?: unknown[]): Promise<T[]>;
  /** Varios pasos en una sola transacción; devuelve las filas de cada paso. */
  transaccion(pasos: Paso[]): Promise<Fila[][]>;
}

export function bdNeon(url: string): Bd {
  const sql = neon(url);
  return {
    consulta: async <T>(texto: string, params: unknown[] = []) => await sql.query(texto, params) as T[],
    transaccion: async pasos => await sql.transaction(pasos.map(p => sql.query(p.texto, p.params ?? []))) as Fila[][],
  };
}

let actual: Bd | null = null;
export const obtenerBd = (): Bd => actual ??= bdNeon(requerido('DATABASE_URL'));
/** Solo para pruebas. */
export const usarBd = (bd: Bd | null) => { actual = bd; };

/**
 * Lectura con las mismas reglas que en Supabase: rol porton_lector (sin permisos de escritura) y RLS,
 * con el usuario de la sesión en porton.usuario.
 */
export async function leerComo(bd: Bd, usuario: string, texto: string, params: unknown[] = []): Promise<Fila[]> {
  const r = await bd.transaccion([
    { texto: 'set local role porton_lector' },
    { texto: "select set_config('porton.usuario', $1, true)", params: [usuario] },
    { texto, params },
  ]);
  return r[2];
}

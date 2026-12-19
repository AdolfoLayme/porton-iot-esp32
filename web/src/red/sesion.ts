// Modo seguro: cuenta por invitación (funciones de Vercel + Neon) → llave MQTT temporal de flespi.
import type { Credencial } from './modos';

export type Rol = 'admin' | 'miembro';
export type Llave = Credencial & { rol: Rol; token: string; vence: number };
export type FilaHistorial = { ts: string; user_id: string; orden: string; resultado: string; motivo: string };
export type Miembro = { user_id: string; nombre: string; rol: Rol; activo: boolean };
type Sesion = { token: string; vence: number };

export const modoSeguro = import.meta.env.VITE_MODO !== 'abierto';
// Mismo dominio por defecto (/api en Vercel). En desarrollo se puede apuntar a otro despliegue.
const API = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').replace(/\/+$/, '');

/** Milisegundos hasta pedir la llave nueva: `margenMs` antes de que venza, nunca negativo. */
export const renovarAntesDe = (vence: number, margenMs: number, ahora = Date.now()) => Math.max(0, vence - margenMs - ahora);

// La sesión (30 días, se alarga sola) y la llave MQTT (1 h) se guardan para reabrir la app sin escribir la clave
// ni pasar por la función (06-dic: ~1–2 s menos al entrar). Misma confianza que tenía la sesión de Supabase.
const SESION = 'porton-sesion', LLAVE = 'porton-llave';
const borrar = (...claves: string[]) => { try { claves.forEach(c => localStorage.removeItem(c)); } catch { /* Almacenamiento opcional. */ } };
const guardar = (clave: string, valor: unknown) => { try { localStorage.setItem(clave, JSON.stringify(valor)); } catch { /* Almacenamiento opcional. */ } };
function leer<T>(clave: string): T | null {
  try { return JSON.parse(localStorage.getItem(clave) ?? 'null') as T | null; } catch { return null; }
}

/** Sesión guardada que todavía no vence; null si no hay. */
export function sesionVigente(ahora = Date.now()): Sesion | null {
  const s = leer<Sesion>(SESION);
  return s?.token && s.vence > ahora ? s : null;
}

async function llamar<T>(ruta: string, cuerpo: Record<string, unknown>, conSesion = true): Promise<T> {
  const cabeceras: Record<string, string> = { 'Content-Type': 'application/json' };
  if (conSesion) {
    const s = sesionVigente();
    if (!s) throw new Error('Tu sesión venció. Vuelve a entrar.');
    cabeceras.Authorization = `Bearer ${s.token}`;
  }
  let r: Response;
  try { r = await fetch(`${API}/api/${ruta}`, { method: 'POST', headers: cabeceras, body: JSON.stringify(cuerpo) }); }
  catch { throw new Error('No se pudo contactar al servidor.'); }
  const datos = await r.json().catch(() => null) as (T & { error?: string }) | null;
  if (!r.ok || !datos) throw new Error(datos?.error ?? 'No se pudo contactar al servidor.');
  return datos;
}

export async function entrar(email: string, clave: string): Promise<void> {
  borrar(SESION, LLAVE);
  const s = await llamar<Sesion>('entrar', { email, clave }, false);
  guardar(SESION, { token: s.token, vence: s.vence });
}
export async function haySesion(): Promise<boolean> { return !!sesionVigente(); }
export async function salir(): Promise<void> { borrar(SESION, LLAVE); }

export async function pedirLlave(): Promise<Llave> {
  const guardada = leer<Llave>(LLAVE);
  if (guardada?.token && guardada.vence - Date.now() > 10 * 60_000 && sesionVigente()) return guardada;
  const { sesion, ...r } = await llamar<{ token: string; vence: number; base: string; usuarioId: string; nombre: string; rol: Rol; url: string; sesion?: Sesion }>('llave-mqtt', {});
  if (sesion?.token) guardar(SESION, { token: sesion.token, vence: sesion.vence });
  const llave: Llave = { modo: 'seguro', ...r };
  guardar(LLAVE, llave);
  return llave;
}

export const gestionarMiembros = <T>(cuerpo: Record<string, unknown>) => llamar<T>('miembros', cuerpo);

export async function leerHistorial(limite = 50): Promise<FilaHistorial[]> {
  try { return (await llamar<{ filas: FilaHistorial[] }>('historial', { limite })).filas; }
  catch { throw new Error('No se pudo leer el historial.'); }
}

/** Orden libre por voz (texto o audio base64) → orden MQTT validada por la función `voz` (Gemini). */
export const entenderVoz = (cuerpo: { texto: string } | { audio: string; mime: string }) =>
  llamar<{ orden: string | null; respuesta: string | null }>('voz', cuerpo);

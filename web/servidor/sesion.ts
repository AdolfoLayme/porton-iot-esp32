// Sesiones propias (reemplazan a Supabase Auth): token firmado con HMAC-SHA256 (formato JWT HS256).
// El token solo dice quién es; en cada pedido se vuelve a mirar en la base si sigue siendo miembro activo.
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Bd } from './bd.js';
import { secretoSesion } from './entorno.js';

export const DURACION_SESION = 30 * 86_400_000;   // 30 días; se renueva sola al pedir la llave
export const RENOVAR_SI_QUEDAN = 15 * 86_400_000;
export type Rol = 'admin' | 'miembro';
export type Miembro = { user_id: string; nombre: string; rol: Rol; activo: boolean };
export type DatosSesion = { sub: string; v: number; iat: number; exp: number };

const b64 = (s: string) => Buffer.from(s).toString('base64url');
const CABEZA = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const firma = (datos: string, secreto: string) => createHmac('sha256', secreto).update(datos).digest();

export function firmarSesion(usuario: string, version: number, secreto = secretoSesion(), ahora = Date.now()) {
  const vence = ahora + DURACION_SESION;
  const datos: DatosSesion = { sub: usuario, v: version, iat: Math.floor(ahora / 1000), exp: Math.floor(vence / 1000) };
  const cuerpo = `${CABEZA}.${b64(JSON.stringify(datos))}`;
  return { token: `${cuerpo}.${firma(cuerpo, secreto).toString('base64url')}`, vence: datos.exp * 1000 };
}

/** Datos del token si la firma es nuestra y no venció; si no, null. */
export function verificarSesion(token: string, secreto = secretoSesion(), ahora = Date.now()): DatosSesion | null {
  const partes = token.split('.');
  if (partes.length !== 3 || partes[0] !== CABEZA) return null;
  const esperada = firma(`${partes[0]}.${partes[1]}`, secreto), dada = Buffer.from(partes[2], 'base64url');
  if (dada.length !== esperada.length || !timingSafeEqual(dada, esperada)) return null;
  let d: Partial<DatosSesion>;
  try { d = JSON.parse(Buffer.from(partes[1], 'base64url').toString('utf8')); } catch { return null; }
  if (typeof d.sub !== 'string' || !UUID.test(d.sub) || !Number.isInteger(d.v) || typeof d.exp !== 'number' || d.exp * 1000 <= ahora) return null;
  return d as DatosSesion;
}

/** Miembro activo dueño del token del encabezado Authorization; null si no vale, venció o ya no tiene acceso. */
export async function miembroDe(req: Request, bd: Bd): Promise<{ miembro: Miembro; sesion: DatosSesion } | null> {
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  const sesion = token ? verificarSesion(token) : null;
  if (!sesion) return null;
  const [fila] = await bd.consulta<Miembro & { version_sesion: number }>(
    `select m.user_id::text as user_id, m.nombre, m.rol, m.activo, u.version_sesion
       from public.miembros m join public.usuarios u on u.id = m.user_id where m.user_id = $1`, [sesion.sub]);
  if (!fila || !fila.activo || fila.version_sesion !== sesion.v) return null;
  return { miembro: { user_id: fila.user_id, nombre: fila.nombre, rol: fila.rol, activo: fila.activo }, sesion };
}

// Inicio de sesión con correo y contraseña. Solo entran cuentas creadas por un administrador.
import bcrypt from 'bcryptjs';
import { obtenerBd } from '../bd.js';
import { json, leerJson, texto } from '../http.js';
import { firmarSesion, type Rol } from '../sesion.js';

const MAX_INTENTOS = 5;   // fallidos por correo en 15 minutos
// Hash de una clave cualquiera: si el correo no existe se compara igual, para no revelar qué correos tienen cuenta.
const HASH_FALSO = '$2b$10$SDA7D/hokmwPxvU5o3vF4OetSAXBewh0GAH2i7yX/82Is3oiw6vmu';

type Cuenta = { id: string; clave_hash: string; version_sesion: number; nombre: string | null; rol: Rol | null; activo: boolean | null };

export async function entrar(req: Request): Promise<Response> {
  const cuerpo = await leerJson(req);
  const email = texto(cuerpo?.email, 254).trim().toLowerCase(), clave = texto(cuerpo?.clave, 200);
  if (!/^\S+@\S+\.\S+$/.test(email) || !clave) return json({ error: 'Escribe tu correo y tu contraseña.' }, 400);
  const bd = obtenerBd();
  const [{ n }] = await bd.consulta<{ n: number }>(
    "select count(*)::int as n from public.intentos_entrada where email = $1 and ts > now() - interval '15 minutes'", [email]);
  if (n >= MAX_INTENTOS) return json({ error: 'Demasiados intentos. Espera 15 minutos e inténtalo otra vez.' }, 429);
  const [c] = await bd.consulta<Cuenta>(
    `select u.id::text as id, u.clave_hash, u.version_sesion, m.nombre, m.rol, m.activo
       from public.usuarios u left join public.miembros m on m.user_id = u.id where u.email = $1`, [email]);
  const ok = await bcrypt.compare(clave, c?.clave_hash ?? HASH_FALSO);
  if (!c || !ok) {
    await bd.transaccion([
      { texto: 'insert into public.intentos_entrada (email) values ($1)', params: [email] },
      { texto: "delete from public.intentos_entrada where ts < now() - interval '1 day'" },
    ]);
    return json({ error: 'Correo o contraseña incorrectos.' }, 401);
  }
  if (!c.activo) return json({ error: 'Tu acceso al portón está desactivado. Pídele al administrador que lo active.' }, 403);
  await bd.consulta('delete from public.intentos_entrada where email = $1', [email]);
  const sesion = firmarSesion(c.id, c.version_sesion);
  return json({ ...sesion, usuario: { id: c.id, nombre: c.nombre, rol: c.rol } });
}

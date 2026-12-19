// Últimas órdenes del portón. Solo miembros activos: lo revisa la función y otra vez la base (RLS).
import { leerComo, obtenerBd } from '../bd.js';
import { json, leerJson } from '../http.js';
import { miembroDe } from '../sesion.js';

export async function historial(req: Request): Promise<Response> {
  const bd = obtenerBd();
  const quien = await miembroDe(req, bd);
  if (!quien) return json({ error: 'No eres miembro activo del portón.' }, 403);
  const pedido = await leerJson(req) ?? {};
  const limite = Math.max(1, Math.min(200, Math.trunc(Number(pedido.limite) || 50)));
  const filas = await leerComo(bd, quien.miembro.user_id,
    'select ts, user_id, orden, resultado, motivo from public.historial order by ts desc limit $1', [limite]);
  return json({ filas: filas.map(f => ({ ...f, ts: new Date(f.ts as string | Date).toISOString() })) });
}

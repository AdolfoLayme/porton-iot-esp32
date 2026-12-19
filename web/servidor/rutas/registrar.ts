// Guarda en el historial cada evento que publica el ESP32 en porton/evento.
// Lo llama el webhook de flespi con el secreto del dispositivo; nunca un navegador.
import { timingSafeEqual } from 'node:crypto';
import { obtenerBd } from '../bd.js';
import { requerido } from '../entorno.js';
import { json, leerJson, texto } from '../http.js';

function secretoValido(dado: string | null): boolean {
  const esperado = Buffer.from(requerido('SECRETO_DISPOSITIVO')), b = Buffer.from(dado ?? '');
  return b.length === esperado.length && timingSafeEqual(b, esperado);
}

export async function registrar(req: Request): Promise<Response> {
  if (!secretoValido(req.headers.get('x-secreto-dispositivo'))) return json({ error: 'No autorizado' }, 401);
  const e = await leerJson(req);
  if (!e) return json({ error: 'JSON inválido' }, 400);
  // ping/pong no son órdenes: no se guardan.
  if (texto(e.orden, 20).startsWith('ping')) return json({ ok: true, guardado: false });
  const fila = {
    user_id: texto(e.usuario, 40) || 'desconocido', orden: texto(e.orden, 20),
    resultado: texto(e.resultado, 20), motivo: texto(e.motivo, 120),
  };
  if (!fila.orden || !fila.resultado) return json({ error: 'Evento incompleto' }, 400);
  try {
    await obtenerBd().consulta('insert into public.historial (user_id, orden, resultado, motivo) values ($1, $2, $3, $4)',
      [fila.user_id, fila.orden, fila.resultado, fila.motivo]);
  } catch (err) { console.error(err); return json({ error: 'No se pudo guardar' }, 500); }
  return json({ ok: true, guardado: true });
}

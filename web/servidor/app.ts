// Una sola función de Vercel atiende todas las rutas /api/<ruta> (vercel.json las reescribe a /api?ruta=<ruta>).
// Vercel recomienda agrupar las rutas para que Fluid compute reutilice instancias.
import { json, preflight } from './http.js';
import { entrar } from './rutas/entrar.js';
import { historial } from './rutas/historial.js';
import { llaveMqtt } from './rutas/llave-mqtt.js';
import { miembros } from './rutas/miembros.js';
import { registrar } from './rutas/registrar.js';
import { voz } from './rutas/voz.js';

const RUTAS: Record<string, (req: Request) => Promise<Response>> = {
  entrar, historial, 'llave-mqtt': llaveMqtt, miembros, registrar, voz,
};

export async function atender(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return preflight();
  const url = new URL(req.url);
  const ruta = url.searchParams.get('ruta') ?? url.pathname.replace(/\/+$/, '').split('/').pop() ?? '';
  const manejar = Object.hasOwn(RUTAS, ruta) ? RUTAS[ruta] : undefined;
  if (!manejar) return json({ error: 'Ruta desconocida' }, 404);
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);
  try { return await manejar(req); } catch (e) {
    console.error(e);
    return json({ error: 'Error del servidor' }, 500);
  }
}

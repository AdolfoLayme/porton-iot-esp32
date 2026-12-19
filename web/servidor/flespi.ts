// Llaves MQTT temporales en flespi. El token maestro vive solo en el servidor (FLESPI_MASTER).
import type { Bd } from './bd.js';
import { requerido } from './entorno.js';

export const BASE = 'porton';
const FLESPI = 'https://flespi.io';

async function flespi(ruta: string, init: RequestInit = {}): Promise<unknown> {
  const r = await fetch(FLESPI + ruta, {
    ...init,
    headers: { Authorization: `FlespiToken ${requerido('FLESPI_MASTER')}`, 'Content-Type': 'application/json' },
  });
  const cuerpo = await r.json() as { result?: unknown; errors?: unknown };
  if (!r.ok || cuerpo.errors) throw new Error(`flespi ${r.status}: ${JSON.stringify(cuerpo.errors ?? cuerpo)}`);
  return cuerpo.result;
}

type Acl = { uri: 'mqtt'; topic: string; actions: ('publish' | 'subscribe')[] };
const pub = (topic: string): Acl => ({ uri: 'mqtt', topic, actions: ['publish'] });
const sub = (topic: string): Acl => ({ uri: 'mqtt', topic, actions: ['subscribe'] });

/** ACL de un usuario: solo publica en SU tema de órdenes; solo lee estado público y su pong. */
export const aclUsuario = (id: string): Acl[] => [
  pub(`${BASE}/cmd/${id}`),
  ...['estado', 'evento', 'online', 'miembros', `pong/${id}`].map(t => sub(`${BASE}/${t}`)),
];

const MAX_LLAVES = 3;   // por usuario (celular + PC + demo); flespi gratis admite 100 en total
export async function crearLlave(id: string, ttl = 3600): Promise<{ key: string; id: number }> {
  const todas = await flespi('/platform/tokens/all?fields=id,info') as { id: number; info: string }[];
  const suyas = todas.filter(t => t.info === `porton-${id}`).map(t => t.id).sort((a, b) => a - b);
  const sobran = suyas.slice(0, Math.max(0, suyas.length - (MAX_LLAVES - 1)));
  if (sobran.length) await flespi(`/platform/tokens/${sobran.join(',')}`, { method: 'DELETE' });
  const [t] = await flespi('/platform/tokens', {
    method: 'POST',
    body: JSON.stringify([{ info: `porton-${id}`, ttl, access: { type: 2, acl: aclUsuario(id) } }]),
  }) as { key: string; id: number }[];
  return t;
}

/** Revoca todas las llaves vigentes de un usuario (al desactivarlo). */
export async function revocarLlaves(id: string): Promise<number> {
  const todas = await flespi('/platform/tokens/all?fields=id,info') as { id: number; info: string }[];
  const suyas = todas.filter(t => t.info === `porton-${id}`).map(t => t.id);
  if (suyas.length) await flespi(`/platform/tokens/${suyas.join(',')}`, { method: 'DELETE' });
  return suyas.length;
}

/** Publica el mapa {id: nombre} retenido para que el ESP32 y las apps muestren nombres. */
export async function publicarMiembros(bd: Bd): Promise<void> {
  const filas = await bd.consulta<{ user_id: string; nombre: string }>(
    'select user_id::text as user_id, nombre from public.miembros where activo order by creado');
  const mapa = Object.fromEntries(filas.map(m => [m.user_id, m.nombre]));
  await flespi('/mqtt/messages', {
    method: 'POST',
    body: JSON.stringify({ topic: `${BASE}/miembros`, payload: JSON.stringify(mapa), retained: true }),
  });
}

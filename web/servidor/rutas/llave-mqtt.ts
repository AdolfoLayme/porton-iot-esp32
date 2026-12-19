// Entrega una llave MQTT temporal (1 h) solo a miembros activos. Sin llave no se puede ni conectar al broker.
import { obtenerBd } from '../bd.js';
import { BASE, crearLlave } from '../flespi.js';
import { json } from '../http.js';
import { firmarSesion, miembroDe, RENOVAR_SI_QUEDAN } from '../sesion.js';

const TTL = 3600;

export async function llaveMqtt(req: Request): Promise<Response> {
  const quien = await miembroDe(req, obtenerBd());
  if (!quien) return json({ error: 'No eres miembro activo del portón.' }, 403);
  const { miembro: m, sesion } = quien;
  try {
    const llave = await crearLlave(m.user_id, TTL);
    // Con la app abierta se pide una llave cada hora: ahí mismo se alarga la sesión si le quedan menos de 15 días.
    const renovada = sesion.exp * 1000 - Date.now() < RENOVAR_SI_QUEDAN ? firmarSesion(m.user_id, sesion.v) : undefined;
    return json({
      token: llave.key, vence: Date.now() + TTL * 1000, base: BASE,
      usuarioId: m.user_id, nombre: m.nombre, rol: m.rol, url: 'wss://mqtt.flespi.io:443',
      ...(renovada ? { sesion: renovada } : {}),
    });
  } catch (e) {
    console.error(e);
    return json({ error: 'No se pudo crear la llave. Intenta de nuevo.' }, 502);
  }
}

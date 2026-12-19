// Comprende una orden de voz libre ("déjalo entreabierto", audio de iPhone…) con Gemini y la devuelve
// como orden del portón. NO manda nada al portón: la app la envía con su propia llave (identidad por tema).
import { obtenerBd } from '../bd.js';
import { requerido } from '../entorno.js';
import { json, leerJson } from '../http.js';
import { miembroDe } from '../sesion.js';

// 06-dic: 3.5 y 3.1 flash-lite responden en <1 s y tienen cuotas separadas; 3.8-flash se colgó >80 s (queda último).
// Los 2.5 ya dan 404 ("no longer available"). Cada intento tiene 6 s como máximo.
const MODELOS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'];
const SISTEMA = `Eres el asistente de voz de un portón automático en Perú. Si el usuario pide mover el portón,
llama a mover_porton. "abre/ábrelo" = abrir; "cierra" = cerrar; "para/detente/alto" = parar;
un porcentaje o "a la mitad/un poco/entreabierto" = ir con porcentaje (mitad 50, un poco 25, entreabierto 20).
Si no es una orden del portón, no llames a la función y responde en una frase corta en español.`;
const HERRAMIENTA = {
  functionDeclarations: [{
    name: 'mover_porton',
    description: 'Mueve el portón automático.',
    parameters: {
      type: 'OBJECT',
      properties: {
        accion: { type: 'STRING', enum: ['abrir', 'cerrar', 'parar', 'ir'] },
        porcentaje: { type: 'INTEGER', description: 'Apertura 0-100, solo con accion=ir' },
      },
      required: ['accion'],
    },
  }],
};

type Parte = { text?: string; functionCall?: { name: string; args: { accion?: string; porcentaje?: number } } };

/** Traduce la llamada del modelo a la orden MQTT, validando rangos (nunca se confía en el modelo). */
export function aOrden(args: { accion?: string; porcentaje?: number }): string | null {
  if (args.accion === 'abrir' || args.accion === 'cerrar' || args.accion === 'parar') return args.accion;
  if (args.accion === 'ir' && Number.isFinite(args.porcentaje)) return `pos:${Math.max(0, Math.min(100, Math.round(args.porcentaje!)))}`;
  return null;
}

async function preguntar(modelo: string, partes: unknown[]): Promise<Parte[]> {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
    method: 'POST', signal: AbortSignal.timeout(6000),
    headers: { 'x-goog-api-key': requerido('GEMINI_API_KEY'), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SISTEMA }] },
      contents: [{ role: 'user', parts: partes }],
      tools: [HERRAMIENTA],
      generationConfig: { temperature: 0 },
    }),
  });
  if (!r.ok) throw new Error(`gemini ${modelo} ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const d = await r.json() as { candidates?: { content?: { parts?: Parte[] } }[] };
  return d.candidates?.[0]?.content?.parts ?? [];
}

export async function voz(req: Request): Promise<Response> {
  if (!await miembroDe(req, obtenerBd())) return json({ error: 'No eres miembro activo del portón.' }, 403);
  const cuerpo = await leerJson(req);
  if (!cuerpo) return json({ error: 'JSON inválido' }, 400);
  const texto = typeof cuerpo.texto === 'string' ? cuerpo.texto.slice(0, 300) : '';
  const audio = typeof cuerpo.audio === 'string' ? cuerpo.audio : '';
  if (!texto && !(audio && audio.length < 2_000_000)) return json({ error: 'Falta texto o audio (máx. ~1,5 MB).' }, 400);
  const mime = typeof cuerpo.mime === 'string' ? cuerpo.mime.slice(0, 60) : 'audio/webm';
  const partes = texto ? [{ text: texto }] : [{ inlineData: { mimeType: mime, data: audio } }, { text: 'Orden de voz del usuario.' }];
  for (const modelo of MODELOS) {
    try {
      const resp = await preguntar(modelo, partes);
      const llamada = resp.find(x => x.functionCall?.name === 'mover_porton')?.functionCall;
      const orden = llamada ? aOrden(llamada.args) : null;
      return json({ orden, respuesta: orden ? null : resp.find(x => x.text)?.text?.trim() ?? 'No entendí una orden para el portón.', modelo });
    } catch (e) { console.error(e); }
  }
  return json({ error: 'El asistente de voz no está disponible ahora. Usa los botones.' }, 502);
}

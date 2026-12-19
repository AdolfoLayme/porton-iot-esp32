// Respuestas JSON con CORS (la app y la casa 3D llaman con la sesión en el encabezado, sin cookies).
const cabeceras = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, x-secreto-dispositivo',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export const json = (cuerpo: unknown, estado = 200) =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { ...cabeceras, 'Content-Type': 'application/json' } });
export const preflight = () => new Response(null, { status: 204, headers: cabeceras });

/** Cuerpo JSON como objeto; null si no es JSON o no es un objeto. */
export async function leerJson(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const v = await req.json();
    return v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null;
  } catch { return null; }
}

export const texto = (v: unknown, max: number) => typeof v === 'string' ? v.slice(0, max) : '';

// Cron diario de Vercel (vercel.json): una consulta a Supabase para que el plan gratis no pause el proyecto
// por 7 días sin actividad (06-dic: estaba pausado y la app no podía entrar). URL y anon son públicas.
export default async function handler(req, res) {
  const r = await fetch(`${process.env.SUPABASE_URL}/rest/v1/historial?select=ts&limit=1`, {
    headers: { apikey: process.env.SUPABASE_ANON, Authorization: `Bearer ${process.env.SUPABASE_ANON}` },
  }).catch(() => null);
  // anon no puede leer historial: Postgres responde 42501. Igual es actividad real en la base, que es lo que cuenta.
  const cuerpo = r ? await r.json().catch(() => ({})) : {};
  const ok = r?.status === 200 || cuerpo.code === '42501';
  res.status(ok ? 200 : 502).json({ supabase: r?.status ?? 0, base: ok ? 'activa' : 'sin respuesta', cuando: new Date().toISOString() });
}

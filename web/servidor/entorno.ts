// Variables de entorno del servidor (Vercel → Settings → Environment Variables). Ver .env.ejemplo.
export function requerido(nombre: string): string {
  const valor = process.env[nombre];
  if (!valor) throw new Error(`Falta la variable de entorno ${nombre}.`);
  return valor;
}

/** Secreto con el que se firman las sesiones. Mínimo 32 caracteres para que no se pueda adivinar. */
export function secretoSesion(): string {
  const s = requerido('SESION_SECRETO');
  if (s.length < 32) throw new Error('SESION_SECRETO debe tener al menos 32 caracteres.');
  return s;
}

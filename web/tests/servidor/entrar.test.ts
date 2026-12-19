import { beforeEach, expect, test } from 'vitest';
import { verificarSesion } from '../../servidor/sesion';
import { CLAVE, IDS, pedir, prepararBase, prepararEntorno, simularRed } from './ayuda';

beforeEach(async () => { prepararEntorno(); simularRed(); await prepararBase(); });

test('entra con la misma contraseña de Supabase (hash bcrypt $2a$ copiado)', async () => {
  const r = await pedir('entrar', { email: 'ana@porton.test', clave: CLAVE });
  expect(r.estado).toBe(200);
  expect(r.datos.usuario).toEqual({ id: IDS.ana, nombre: 'Ana', rol: 'miembro' });
  expect(verificarSesion(r.datos.token)?.sub).toBe(IDS.ana);
  expect(r.datos.vence).toBeGreaterThan(Date.now() + 29 * 86_400_000);
});
test('el correo no distingue mayúsculas ni espacios', async () => {
  expect((await pedir('entrar', { email: '  ANA@Porton.Test ', clave: CLAVE })).estado).toBe(200);
});
test('clave incorrecta o correo inexistente dan el mismo error', async () => {
  const mala = await pedir('entrar', { email: 'ana@porton.test', clave: 'otra' });
  const nadie = await pedir('entrar', { email: 'nadie@porton.test', clave: CLAVE });
  expect([mala.estado, nadie.estado]).toEqual([401, 401]);
  expect(mala.datos.error).toBe(nadie.datos.error);
});
test('tras 5 intentos fallidos bloquea el correo, aunque la clave sea buena', async () => {
  for (let i = 0; i < 5; i++) expect((await pedir('entrar', { email: 'ana@porton.test', clave: 'mal' })).estado).toBe(401);
  expect((await pedir('entrar', { email: 'ana@porton.test', clave: CLAVE })).estado).toBe(429);
  expect((await pedir('entrar', { email: 'admin@porton.test', clave: CLAVE })).estado).toBe(200);
});
test('un miembro desactivado no entra', async () => {
  const r = await pedir('entrar', { email: 'beto@porton.test', clave: CLAVE });
  expect(r.estado).toBe(403);
  expect(r.datos.token).toBeUndefined();
});
test('pide correo y clave', async () => {
  expect((await pedir('entrar', { email: 'ana@porton.test' })).estado).toBe(400);
  expect((await pedir('entrar', 'no es json')).estado).toBe(400);
});

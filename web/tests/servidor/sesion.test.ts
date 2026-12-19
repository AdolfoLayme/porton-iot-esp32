import { expect, test } from 'vitest';
import { DURACION_SESION, firmarSesion, verificarSesion } from '../../servidor/sesion';

const SECRETO = 'x'.repeat(40), ID = '00000000-0000-4000-8000-0000000000a1';

test('una sesión firmada se verifica y trae usuario, versión y vencimiento', () => {
  const ahora = 1_800_000_000_000;
  const s = firmarSesion(ID, 3, SECRETO, ahora);
  expect(s.vence).toBe(Math.floor((ahora + DURACION_SESION) / 1000) * 1000);
  expect(verificarSesion(s.token, SECRETO, ahora)).toMatchObject({ sub: ID, v: 3 });
});
test('rechaza una sesión vencida', () => {
  const s = firmarSesion(ID, 1, SECRETO, 0);
  expect(verificarSesion(s.token, SECRETO, DURACION_SESION + 1000)).toBeNull();
});
test('rechaza una firma de otro secreto o datos cambiados', () => {
  const s = firmarSesion(ID, 1, SECRETO);
  expect(verificarSesion(s.token, 'y'.repeat(40))).toBeNull();
  const [cabeza, , firma] = s.token.split('.');
  const otro = Buffer.from(JSON.stringify({ sub: '00000000-0000-4000-8000-00000000000a', v: 1, iat: 0, exp: 9e9 })).toString('base64url');
  expect(verificarSesion(`${cabeza}.${otro}.${firma}`, SECRETO)).toBeNull();
});
test('rechaza basura y el truco de alg none', () => {
  expect(verificarSesion('', SECRETO)).toBeNull();
  expect(verificarSesion('a.b.c', SECRETO)).toBeNull();
  const ninguno = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const datos = Buffer.from(JSON.stringify({ sub: ID, v: 1, iat: 0, exp: 9e9 })).toString('base64url');
  expect(verificarSesion(`${ninguno}.${datos}.`, SECRETO)).toBeNull();
});

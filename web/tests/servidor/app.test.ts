import { beforeEach, expect, test } from 'vitest';
import { atender } from '../../servidor/app';
import { CLAVE, prepararBase, prepararEntorno, simularRed } from './ayuda';

beforeEach(async () => { prepararEntorno(); simularRed(); await prepararBase(); });

test('responde al preflight de CORS', async () => {
  const r = await atender(new Request('https://porton.test/api?ruta=llave-mqtt', { method: 'OPTIONS' }));
  expect(r.status).toBe(204);
  expect(r.headers.get('access-control-allow-headers')).toContain('authorization');
});
test('acepta la ruta por la reescritura (?ruta=) o por el camino /api/<ruta>', async () => {
  const cuerpo = JSON.stringify({ email: 'ana@porton.test', clave: CLAVE });
  const r = await atender(new Request('https://porton.test/api/entrar', { method: 'POST', body: cuerpo }));
  expect(r.status).toBe(200);
});
test('ruta desconocida 404, GET 405', async () => {
  expect((await atender(new Request('https://porton.test/api?ruta=constructor', { method: 'POST' }))).status).toBe(404);
  expect((await atender(new Request('https://porton.test/api?ruta=historial'))).status).toBe(405);
});
test('si falta una variable de entorno responde 500 sin mostrar detalles', async () => {
  delete process.env.SESION_SECRETO;
  const r = await atender(new Request('https://porton.test/api?ruta=entrar', { method: 'POST', body: JSON.stringify({ email: 'ana@porton.test', clave: CLAVE }) }));
  expect(r.status).toBe(500);
  expect(await r.json()).toEqual({ error: 'Error del servidor' });
});

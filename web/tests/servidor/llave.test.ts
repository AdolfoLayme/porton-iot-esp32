import { beforeEach, expect, test } from 'vitest';
import { firmarSesion, RENOVAR_SI_QUEDAN, DURACION_SESION } from '../../servidor/sesion';
import { entrarComo, IDS, pedir, prepararBase, prepararEntorno, simularRed } from './ayuda';

let red: ReturnType<typeof simularRed>;
beforeEach(async () => { prepararEntorno(); red = simularRed(); await prepararBase(); });

test('sin sesión no hay llave', async () => {
  expect((await pedir('llave-mqtt')).estado).toBe(403);
  expect((await pedir('llave-mqtt', {}, 'token.inventado.x')).estado).toBe(403);
  expect(red.llamadas).toHaveLength(0);
});
test('un miembro recibe una llave de 1 h que solo publica en su propio tema', async () => {
  const r = await pedir('llave-mqtt', {}, await entrarComo('ana@porton.test'));
  expect(r.estado).toBe(200);
  expect(r.datos).toMatchObject({ token: 'llave-1', base: 'porton', usuarioId: IDS.ana, nombre: 'Ana', rol: 'miembro', url: 'wss://mqtt.flespi.io:443' });
  expect(r.datos.vence - Date.now()).toBeGreaterThan(3_590_000);
  expect(r.datos.sesion).toBeUndefined();
  const alta = red.llamadas.find(l => l.metodo === 'POST' && l.url.endsWith('/platform/tokens'))!;
  expect(alta.cabeceras.authorization).toBe('FlespiToken maestro-de-prueba');
  const [token] = alta.cuerpo as { info: string; ttl: number; access: { acl: { topic: string; actions: string[] }[] } }[];
  expect(token.ttl).toBe(3600);
  expect(token.access.acl.filter(a => a.actions.includes('publish')).map(a => a.topic)).toEqual([`porton/cmd/${IDS.ana}`]);
});
test('guarda como máximo 3 llaves por persona', async () => {
  const token = await entrarComo('ana@porton.test');
  for (let i = 0; i < 5; i++) await pedir('llave-mqtt', {}, token);
  expect(red.tokens()).toHaveLength(3);
});
test('alarga la sesión cuando le quedan menos de 15 días', async () => {
  const vieja = firmarSesion(IDS.ana, 1, undefined, Date.now() - DURACION_SESION + RENOVAR_SI_QUEDAN - 60_000);
  const r = await pedir('llave-mqtt', {}, vieja.token);
  expect(r.estado).toBe(200);
  expect(r.datos.sesion.vence).toBeGreaterThan(Date.now() + 29 * 86_400_000);
});
test('si flespi falla responde 502 con un mensaje claro', async () => {
  const token = await entrarComo('ana@porton.test');
  process.env.FLESPI_MASTER = '';
  const r = await pedir('llave-mqtt', {}, token);
  expect(r.estado).toBe(502);
  expect(r.datos.error).toContain('No se pudo crear la llave');
});

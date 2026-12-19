import { beforeEach, expect, test } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { entrarComo, IDS, pedir, prepararBase, prepararEntorno, simularRed } from './ayuda';

let red: ReturnType<typeof simularRed>, pg: PGlite, admin: string;
beforeEach(async () => {
  prepararEntorno(); red = simularRed(); pg = await prepararBase();
  admin = await entrarComo('admin@porton.test');
});
const mapaPublicado = () => JSON.parse((red.llamadas.filter(l => l.url.endsWith('/mqtt/messages')).at(-1)!.cuerpo as { payload: string }).payload);

test('un miembro común no gestiona miembros', async () => {
  expect((await pedir('miembros', { accion: 'listar' }, await entrarComo('ana@porton.test'))).estado).toBe(403);
});
test('el admin lista a todos', async () => {
  const r = await pedir('miembros', { accion: 'listar' }, admin);
  expect(r.datos.miembros.map((m: { nombre: string }) => m.nombre)).toEqual(['Admin', 'Ana', 'Beto']);
});
test('crear: la persona entra con la clave temporal y aparece en el mapa de nombres', async () => {
  const r = await pedir('miembros', { accion: 'crear', email: 'Caro@Porton.test', nombre: ' Caro ', rol: 'miembro' }, admin);
  expect(r.estado).toBe(200);
  expect(r.datos.clave_temporal).toMatch(/^[0-9a-f]{14}$/);
  expect((await pedir('entrar', { email: 'caro@porton.test', clave: r.datos.clave_temporal })).estado).toBe(200);
  expect(mapaPublicado()[r.datos.user_id]).toBe('Caro');
  const dup = await pedir('miembros', { accion: 'crear', email: 'caro@porton.test', nombre: 'Otra' }, admin);
  expect(dup.estado).toBe(400);
});
test('crear valida correo y nombre', async () => {
  expect((await pedir('miembros', { accion: 'crear', email: 'malo', nombre: 'X' }, admin)).estado).toBe(400);
  expect((await pedir('miembros', { accion: 'crear', email: 'x@y.pe', nombre: 'n'.repeat(41) }, admin)).estado).toBe(400);
});
test('desactivar corta llaves y sesiones al instante; reactivar no revive la sesión vieja', async () => {
  const ana = await entrarComo('ana@porton.test');
  await pedir('llave-mqtt', {}, ana);
  const off = await pedir('miembros', { accion: 'desactivar', user_id: IDS.ana }, admin);
  expect(off.datos).toEqual({ ok: true, revocadas: 1 });
  expect(red.tokens()).toHaveLength(0);
  expect(mapaPublicado()[IDS.ana]).toBeUndefined();
  expect((await pedir('llave-mqtt', {}, ana)).estado).toBe(403);
  await pedir('miembros', { accion: 'activar', user_id: IDS.ana }, admin);
  expect((await pedir('llave-mqtt', {}, ana)).estado).toBe(403);
  expect((await pedir('llave-mqtt', {}, await entrarComo('ana@porton.test'))).estado).toBe(200);
});
test('el admin no puede desactivarse ni cambiarse el rol', async () => {
  expect((await pedir('miembros', { accion: 'desactivar', user_id: IDS.admin }, admin)).estado).toBe(400);
  expect((await pedir('miembros', { accion: 'rol', user_id: IDS.admin, rol: 'miembro' }, admin)).estado).toBe(400);
});
test('cambiar rol', async () => {
  expect((await pedir('miembros', { accion: 'rol', user_id: IDS.ana, rol: 'admin' }, admin)).datos).toEqual({ ok: true });
  expect((await pg.query<{ rol: string }>('select rol from miembros where user_id = $1', [IDS.ana])).rows[0].rol).toBe('admin');
  expect((await pedir('miembros', { accion: 'listar' }, await entrarComo('ana@porton.test'))).estado).toBe(200);
});
test('acción desconocida o JSON inválido', async () => {
  expect((await pedir('miembros', { accion: 'borrar' }, admin)).estado).toBe(400);
  expect((await pedir('miembros', 'x', admin)).estado).toBe(400);
});

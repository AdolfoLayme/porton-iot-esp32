import { beforeEach, expect, test } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { bdDe, entrarComo, IDS, pedir, prepararBase, prepararEntorno, simularRed } from './ayuda';
import { leerComo } from '../../servidor/bd';

let pg: PGlite;
const SECRETO = { 'x-secreto-dispositivo': 'secreto-del-esp32' };
beforeEach(async () => { prepararEntorno(); simularRed(); pg = await prepararBase(); });

test('el ESP32 (webhook de flespi) guarda eventos y los miembros los leen, del más nuevo al más viejo', async () => {
  for (const orden of ['abrir', 'cerrar']) {
    const r = await pedir('registrar', { usuario: IDS.ana, orden, resultado: 'aceptada', motivo: 'ok' }, undefined, SECRETO);
    expect(r.datos).toEqual({ ok: true, guardado: true });
  }
  const r = await pedir('historial', { limite: 10 }, await entrarComo('ana@porton.test'));
  expect(r.estado).toBe(200);
  expect(r.datos.filas.map((f: { orden: string }) => f.orden)).toEqual(['cerrar', 'abrir']);
  expect(r.datos.filas[0]).toMatchObject({ user_id: IDS.ana, resultado: 'aceptada', motivo: 'ok' });
  expect(new Date(r.datos.filas[0].ts).getTime()).toBeGreaterThan(0);
});
test('registrar exige el secreto del dispositivo', async () => {
  expect((await pedir('registrar', { orden: 'abrir', resultado: 'aceptada' })).estado).toBe(401);
  expect((await pedir('registrar', { orden: 'abrir', resultado: 'aceptada' }, undefined, { 'x-secreto-dispositivo': 'otro' })).estado).toBe(401);
  expect((await pg.query('select * from historial')).rows).toHaveLength(0);
});
test('registrar ignora ping y rechaza eventos incompletos; recorta textos largos', async () => {
  expect((await pedir('registrar', { orden: 'ping:1', resultado: 'x' }, undefined, SECRETO)).datos.guardado).toBe(false);
  expect((await pedir('registrar', { orden: 'abrir' }, undefined, SECRETO)).estado).toBe(400);
  await pedir('registrar', { orden: 'abrir', resultado: 'bloqueada', motivo: 'm'.repeat(500) }, undefined, SECRETO);
  const [fila] = (await pg.query<{ user_id: string; motivo: string }>('select user_id, motivo from historial')).rows;
  expect(fila.user_id).toBe('desconocido');
  expect(fila.motivo).toHaveLength(120);
});
test('sin sesión de miembro activo no hay historial', async () => {
  expect((await pedir('historial', {})).estado).toBe(403);
});
test('la base misma (RLS) solo deja leer a miembros activos y no deja escribir', async () => {
  await pg.query("insert into historial (user_id, orden, resultado) values ('x', 'abrir', 'aceptada')");
  const bd = bdDe(pg), sql = 'select count(*)::int as n from public.historial';
  expect((await leerComo(bd, IDS.ana, sql))[0].n).toBe(1);
  expect((await leerComo(bd, IDS.beto, sql))[0].n).toBe(0);
  expect((await leerComo(bd, '00000000-0000-4000-8000-000000000999', sql))[0].n).toBe(0);
  await expect(leerComo(bd, IDS.ana, "insert into public.historial (user_id, orden, resultado) values ('y', 'abrir', 'aceptada')")).rejects.toThrow(/permission denied/);
  await expect(leerComo(bd, IDS.admin, 'select * from public.usuarios')).rejects.toThrow(/permission denied/);
});
test('RLS en miembros: cada uno ve su fila, el admin ve a todos', async () => {
  const bd = bdDe(pg), sql = 'select nombre from public.miembros order by nombre';
  expect((await leerComo(bd, IDS.ana, sql)).map(f => f.nombre)).toEqual(['Ana']);
  expect((await leerComo(bd, IDS.admin, sql)).map(f => f.nombre)).toEqual(['Admin', 'Ana', 'Beto']);
});

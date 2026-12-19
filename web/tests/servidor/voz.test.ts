import { beforeEach, expect, test } from 'vitest';
import { aOrden } from '../../servidor/rutas/voz';
import { entrarComo, pedir, prepararBase, prepararEntorno, simularRed } from './ayuda';

const respuesta = (partes: unknown[]) => new Response(JSON.stringify({ candidates: [{ content: { parts: partes } }] }));
beforeEach(async () => { prepararEntorno(); await prepararBase(); });

test('aOrden valida lo que diga el modelo', () => {
  expect(aOrden({ accion: 'abrir' })).toBe('abrir');
  expect(aOrden({ accion: 'ir', porcentaje: 140 })).toBe('pos:100');
  expect(aOrden({ accion: 'ir', porcentaje: -3.4 })).toBe('pos:0');
  expect(aOrden({ accion: 'ir' })).toBeNull();
  expect(aOrden({ accion: 'borrar' })).toBeNull();
});
test('sin sesión no se llama a Gemini', async () => {
  const red = simularRed();
  expect((await pedir('voz', { texto: 'abre' })).estado).toBe(403);
  expect(red.llamadas).toHaveLength(0);
});
test('traduce una frase libre a una orden y salta al siguiente modelo si uno falla', async () => {
  const red = simularRed(modelo => modelo === 'gemini-3.5-flash-lite'
    ? new Response('cuota', { status: 429 })
    : respuesta([{ functionCall: { name: 'mover_porton', args: { accion: 'ir', porcentaje: 20 } } }]));
  const r = await pedir('voz', { texto: 'déjalo entreabierto' }, await entrarComo('ana@porton.test'));
  expect(r.datos).toEqual({ orden: 'pos:20', respuesta: null, modelo: 'gemini-3.1-flash-lite' });
  expect(red.llamadas[0].cabeceras['x-goog-api-key']).toBe('gemini-de-prueba');
});
test('si no es una orden devuelve la respuesta del modelo', async () => {
  simularRed(() => respuesta([{ text: ' Hola, ¿qué hago con el portón? ' }]));
  const r = await pedir('voz', { texto: 'hola' }, await entrarComo('ana@porton.test'));
  expect(r.datos).toMatchObject({ orden: null, respuesta: 'Hola, ¿qué hago con el portón?' });
});
test('si todos los modelos fallan responde 502; sin texto ni audio, 400', async () => {
  simularRed();
  const token = await entrarComo('ana@porton.test');
  expect((await pedir('voz', { texto: 'abre' }, token)).estado).toBe(502);
  expect((await pedir('voz', {}, token)).estado).toBe(400);
});

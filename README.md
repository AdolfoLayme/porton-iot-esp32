# Portón IoT con ESP32

Control de un portón batiente desde el celular, por voz o con botones físicos. Las reglas de seguridad corren en el propio ESP32, y el celular habla con la placa por MQTT cifrado. Proyecto del curso de Internet de las Cosas (UNAJMA, 2026).

[![Demo](https://img.shields.io/badge/demo-porton--iot.vercel.app-0f766e)](https://porton-iot.vercel.app)
[![Wokwi](https://img.shields.io/badge/simulación-Wokwi-6d28d9)](https://wokwi.com/projects/477415305503106049)
![ESP32](https://img.shields.io/badge/ESP32-Arduino-e7352c)
![TypeScript](https://img.shields.io/badge/web-TypeScript%20%2B%20Vite-3178c6)
![Pruebas](https://img.shields.io/badge/pruebas-12%20reglas%20%C2%B7%2092%20web-15803d)

<p align="center">
  <img src="docs/img/app_movil.png" alt="App en el celular" height="420">
  &nbsp;&nbsp;
  <img src="docs/img/app_escritorio.png" alt="Panel en escritorio con la casa en 3D" height="420">
</p>

## Qué hace

- **Abrir, cerrar, parar o llevar el portón a un porcentaje** desde la app (PWA), por voz en español o con los 3 botones de la fachada.
- **Solo entran usuarios invitados.** Cada sesión recibe una llave MQTT propia que vence a la hora y solo puede escribir en su tema.
- **Dos personas a la vez:** quien empezó el movimiento tiene el turno hasta que termine; la otra recibe "ocupado". PARAR gana siempre.
- **Sensor de obstáculo:** si hay algo en el paso, el portón no cierra (umbral configurable, 4 cm en la maqueta).
- **Estado en vivo** en la app, la pantalla LCD y los LEDs; vista 3D de la casa con el portón sincronizado.
- **Historial** de cada orden con usuario, resultado y motivo.

## Arquitectura

```mermaid
flowchart LR
  subgraph Cliente
    A[App PWA<br/>táctil · voz · 3D]
  end
  subgraph Nube
    F{{Función de Vercel<br/>login · llave-mqtt · historial}}
    S[(Neon<br/>Postgres · RLS)]
    B[[flespi<br/>broker MQTT]]
  end
  subgraph Casa
    E[ESP32 DevKitC<br/>reglas · servo · sensor]
  end
  A -- login por invitación · pide llave --> F
  F --- S
  F -- token con ACL y TTL 1 h --> A
  A -- WSS 443 --> B
  B <-- MQTTS 8883 + TLS --> E
  B -- webhook del historial --> F
```

1. El usuario inicia sesión (solo cuentas creadas por el admin) y pide una llave a `/api/llave-mqtt`.
2. La función crea en flespi un token que vence en 1 hora y solo permite publicar en `porton/cmd/<user_id>`.
3. La app manda la orden; el ESP32 la evalúa con sus reglas, mueve el servo y publica `estado`, `evento` y `online`.

Las claves maestras (flespi y la cadena de conexión de Neon) nunca llegan al navegador ni a la placa: viven como variables de entorno de Vercel. La app no habla con la base: todo pasa por la función.

El backend estaba en Supabase y se pasó a Neon porque el plan gratis de Supabase pausa los proyectos inactivos; Neon no ([guía de migración](docs/migracion-neon.md)).

## Hardware

| Componente | Pin ESP32 | Nota |
|---|---|---|
| Servo SG90 (180°) | GPIO 18 | Alimentación aparte (power bank), GND común |
| Sensor ultrasónico RCWL-9610A (compatible HC-SR04) | TRIG 5 · ECHO 19 | Va a 3V3, ECHO directo sin divisor |
| Botones Abrir · Cerrar · Parar | 32 · 33 · 25 | `INPUT_PULLUP`, antirrebote por software |
| LED verde · rojo | 27 · 26 | |
| LCD 1602 I2C | SDA 21 · SCL 22 | Dirección 0x27; la placa sigue funcionando si la LCD no responde |

Placa: **ESP32-DevKitC V4 de 38 pines**, el mismo modelo de la simulación (`wokwi/diagram.json`).

## Estructura

```
wokwi/        firmware: sketch.ino, reglas (porton_reglas.h), periféricos (fisica.h), red y MQTT (red_firmware.h)
web/          app PWA (Vite + TypeScript), voz, escena 3D con Three.js (casa.html, demo.html)
web/api/      la función de Vercel; su lógica está en web/servidor/ (login, llave-mqtt, miembros, historial, registrar, voz)
bd/           esquema de la base en Neon (Postgres) con RLS
supabase/     backend anterior; se borra cuando termine la migración (docs/migracion-neon.md)
pruebas/      pruebas en C++ de las reglas del portón, se corren en el PC
herramientas/ scripts: tokens del dispositivo, cuentas de prueba, pruebas de seguridad y migración a Neon
docs/         guía de la maqueta, investigación de voz y migración a Neon
```

## Puesta en marcha

### Firmware

```bash
cp wokwi/config.ejemplo.h wokwi/config.h   # WiFi, tema MQTT y token del dispositivo
mkdir sketch && cp wokwi/*.h wokwi/sketch.ino sketch/
arduino-cli compile --fqbn esp32:esp32:esp32 sketch
arduino-cli upload  --fqbn esp32:esp32:esp32:UploadSpeed=115200 -p /dev/ttyUSB0 sketch
```

Carga a 115200 baudios y con el positivo del servo desconectado; a velocidades más altas la carga se corta.

### Web

```bash
cp web/.env.ejemplo web/.env.local   # en local, VITE_API_URL puede apuntar a porton-iot.vercel.app
pnpm -C web install
pnpm -C web dev
```

### Backend

La web y la función se publican juntas en Vercel desde `web/`. Las variables (`DATABASE_URL`, `SESION_SECRETO`, `FLESPI_MASTER`, `SECRETO_DISPOSITIVO`, `GEMINI_API_KEY`) están explicadas en `web/.env.ejemplo` y van en Vercel → Settings → Environment Variables.

```bash
DATABASE_URL='postgresql://...' node herramientas/migrar/crear-esquema.mjs   # una sola vez: tablas y reglas en Neon
DATABASE_URL='postgresql://...' node herramientas/sembrar.mjs                # cuentas de prueba (opcional)
cd web && vercel deploy --prod
```

El webhook de flespi que guarda el historial llama a `https://porton-iot.vercel.app/api/registrar` con el encabezado `x-secreto-dispositivo`.

## Pruebas

```bash
bash pruebas/correr.sh    # 12/12 reglas: turnos, PARAR, obstáculo, inversión, órdenes repetidas
pnpm -C web test          # 92 pruebas: app, función de Vercel con Postgres en memoria (PGlite) y copia de datos
```

## Decisiones técnicas

- **Las reglas viven en la placa, no en la app.** Así un cliente modificado no puede saltarse el sensor ni el turno.
- **flespi como broker:** MQTT con TLS y ACL por token sin mantener servidor propio. Se midió 216 ms de ida y vuelta desde Perú; no justificaba migrar.
- **Llaves de 1 hora con ACL por usuario** en vez de una clave compartida: revocar a alguien es dejar de emitirle llaves.
- **Neon + una función de Vercel en vez de Supabase:** Neon no pausa proyectos gratis por inactividad, es el mismo Postgres (mismas tablas, ids y RLS) y la función vive junto a la web. Las contraseñas se guardan con el mismo hash bcrypt, así que nadie tiene que cambiarla.
- **Doble candado en la base:** la función lee el historial con el rol `porton_lector` (sin permisos de escritura) y RLS, igual que antes con Supabase; desactivar a alguien corta sus llaves y anula sus sesiones.
- **El sensor exige 3 lecturas válidas seguidas** para declarar obstáculo; descarta ecos menores a 120 µs (zona ciega de 2 cm).

## Autores

Trabajo en grupo del curso de Internet de las Cosas, Escuela de Ingeniería de Sistemas, Universidad Nacional José María Arguedas (Andahuaylas, Perú).

## Licencias de terceros

El modelo 3D del auto es "Range Rover" de IvOfficial ([Poly Pizza](https://poly.pizza/m/8zk4o6nALW)), licencia [CC-BY 3.0](https://creativecommons.org/licenses/by/3.0/). Los demás modelos y texturas son CC0.

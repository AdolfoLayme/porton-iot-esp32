# Portón IoT con ESP32

Control de un portón batiente desde el celular, por voz o con botones físicos. Las reglas de seguridad corren en el propio ESP32, y el celular habla con la placa por MQTT cifrado. Proyecto del curso de Internet de las Cosas (UNAJMA, 2026).

[![Demo](https://img.shields.io/badge/demo-porton--iot.vercel.app-0f766e)](https://porton-iot.vercel.app)
[![Wokwi](https://img.shields.io/badge/simulación-Wokwi-6d28d9)](https://wokwi.com/projects/477415305503106049)
![ESP32](https://img.shields.io/badge/ESP32-Arduino-e7352c)
![TypeScript](https://img.shields.io/badge/web-TypeScript%20%2B%20Vite-3178c6)
![Pruebas](https://img.shields.io/badge/pruebas-12%20reglas%20%C2%B7%2049%20web-15803d)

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
    S[(Supabase<br/>Auth · Postgres · RLS)]
    F{{Edge Function<br/>llave-mqtt}}
    B[[flespi<br/>broker MQTT]]
  end
  subgraph Casa
    E[ESP32 DevKitC<br/>reglas · servo · sensor]
  end
  A -- login por invitación --> S
  A -- pide llave --> F
  F -- token con ACL y TTL 1 h --> A
  A -- WSS 443 --> B
  B <-- MQTTS 8883 + TLS --> E
  E -- historial --> S
```

1. El usuario inicia sesión (solo cuentas invitadas) y pide una llave a `llave-mqtt`.
2. La función crea en flespi un token que vence en 1 hora y solo permite publicar en `porton/cmd/<user_id>`.
3. La app manda la orden; el ESP32 la evalúa con sus reglas, mueve el servo y publica `estado`, `evento` y `online`.

Las claves maestras (flespi y `service_role` de Supabase) nunca llegan al navegador ni a la placa: viven como secretos de las Edge Functions.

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
supabase/     migración SQL con RLS y Edge Functions: llave-mqtt, miembros, registrar, voz
pruebas/      pruebas en C++ de las reglas del portón, se corren en el PC
herramientas/ scripts de aprovisionamiento: tokens del dispositivo, usuarios y pruebas de seguridad
docs/         guía de armado de la maqueta e investigación de voz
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
cp web/.env.ejemplo web/.env.local   # URL y clave pública del proyecto
pnpm -C web install
pnpm -C web dev
```

### Backend

```bash
supabase db push
supabase functions deploy llave-mqtt miembros registrar voz
supabase secrets set FLESPI_MASTER=... GEMINI_API_KEY=...
```

## Pruebas

```bash
bash pruebas/correr.sh    # 12/12 reglas: turnos, PARAR, obstáculo, inversión, órdenes repetidas
pnpm -C web test          # 49 pruebas de la app
```

## Decisiones técnicas

- **Las reglas viven en la placa, no en la app.** Así un cliente modificado no puede saltarse el sensor ni el turno.
- **flespi como broker:** MQTT con TLS y ACL por token sin mantener servidor propio. Se midió 216 ms de ida y vuelta desde Perú; no justificaba migrar.
- **Llaves de 1 hora con ACL por usuario** en vez de una clave compartida: revocar a alguien es dejar de emitirle llaves.
- **El sensor exige 3 lecturas válidas seguidas** para declarar obstáculo; descarta ecos menores a 120 µs (zona ciega de 2 cm).

## Autores

Trabajo en grupo del curso de Internet de las Cosas, Escuela de Ingeniería de Sistemas, Universidad Nacional José María Arguedas (Andahuaylas, Perú).

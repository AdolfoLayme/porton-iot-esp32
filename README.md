# Portón IoT con ESP32

Proyecto del curso de Internet de las Cosas (UNAJMA, 2026). Es un portón batiente a escala que se abre y se cierra desde el celular, por voz o con tres botones en la fachada. La placa es un ESP32 y se comunica con la app por MQTT.

[![Demo](https://img.shields.io/badge/demo-porton--iot.vercel.app-0f766e)](https://porton-iot.vercel.app)
[![Casa 3D](https://img.shields.io/badge/casa%203D-ver%20en%20vivo-a35f00)](https://porton-iot.vercel.app/casa.html)
[![Wokwi](https://img.shields.io/badge/simulación-Wokwi-6d28d9)](https://wokwi.com/projects/477415305503106049)
![ESP32](https://img.shields.io/badge/ESP32-Arduino-e7352c)
![TypeScript](https://img.shields.io/badge/web-TypeScript%20%2B%20Vite-3178c6)

<p align="center">
  <img src="docs/img/app_movil.png" alt="App en el celular" height="420">
  &nbsp;&nbsp;
  <img src="docs/img/app_escritorio.png" alt="Panel en escritorio" height="420">
</p>

## Casa en 3D

Hicimos una casa en 3D con Three.js donde el portón se mueve igual que el de la maqueta, porque escucha los mismos mensajes MQTT. Cuando hay algo en el sensor, el auto se queda esperando en la entrada. Se puede ver sin iniciar sesión en **[porton-iot.vercel.app/casa.html](https://porton-iot.vercel.app/casa.html)**.

![Casa 3D con el portón](docs/img/casa_3d.jpg)

## Qué hace

- Abre, cierra, para o deja el portón en un porcentaje (por ejemplo, a la mitad).
- Se maneja desde la app, con frases en español o con los botones físicos.
- Solo entran las personas que el administrador invita. No hay registro abierto.
- Si dos personas mandan órdenes a la vez, la primera tiene el turno hasta que el portón termina de moverse. PARAR funciona siempre.
- Si el sensor ultrasónico detecta algo en el paso, el portón no cierra.
- El estado se ve en la app, en la pantalla LCD y en los LEDs.
- Cada orden queda en un historial con quién la mandó y qué pasó.

## Cómo está armado

```mermaid
flowchart LR
  A[App web<br/>botones · voz · 3D] -- inicia sesión y pide llave --> F{{Función en Vercel}}
  F --- S[(Neon<br/>Postgres)]
  A -- WSS --> B[[flespi<br/>broker MQTT]]
  B <-- MQTTS --> E[ESP32]
  B -- historial --> F
```

![Red del portón](docs/img/red_porton.png)

Cuando alguien inicia sesión, la función de Vercel le da una llave MQTT que dura una hora y que solo sirve para su propio tema (`porton/cmd/<id>`). Con esa llave la app le habla al broker, y el ESP32 revisa cada orden con sus reglas antes de mover el servo. Las claves maestras y la conexión a la base quedan en las variables de entorno de Vercel, nunca en el navegador ni en la placa.

La base de datos está en Neon (Postgres gratis). Tiene usuarios, miembros e historial, y la regla de que solo los miembros activos pueden leer el historial.

## Esquema

Este es el circuito completo armado en Wokwi. Se puede abrir y correr la simulación aquí: **[wokwi.com/projects/477415305503106049](https://wokwi.com/projects/477415305503106049)**.

![Esquema del circuito en Wokwi](docs/img/esquema_wokwi.png)

En la simulación el sensor es un HC-SR04 y los LEDs llevan su resistencia. En la maqueta usamos un RCWL-9610A, que es compatible y funciona a 3V3.

## Hardware

| Componente | Pin ESP32 | Nota |
|---|---|---|
| Servo SG90 | GPIO 18 | Con power bank aparte y GND común |
| Sensor ultrasónico RCWL-9610A | TRIG 5 · ECHO 19 | A 3V3, sin divisor |
| Botones Abrir · Cerrar · Parar | 32 · 33 · 25 | `INPUT_PULLUP` |
| LED verde · rojo | 27 · 26 | |
| LCD 1602 I2C | SDA 21 · SCL 22 | Dirección 0x27 |

Usamos un ESP32-DevKitC V4 de 38 pines, el mismo de la simulación en Wokwi (`wokwi/diagram.json`).

## Carpetas

```
wokwi/        firmware del ESP32 (sketch.ino y sus .h)
web/          app web, voz y escenas 3D (casa.html, demo.html)
web/api/      función de Vercel; el código está en web/servidor/
bd/           tablas de la base (esquema.sql)
pruebas/      pruebas en C++ de las reglas del portón
herramientas/ scripts para crear la base, cuentas de prueba y pruebas de seguridad
docs/         imágenes del README y la página con el diagrama de red
```

## Cómo correrlo

Firmware:

```bash
cp wokwi/config.ejemplo.h wokwi/config.h   # aquí van el WiFi y el token del dispositivo
mkdir sketch && cp wokwi/*.h wokwi/sketch.ino sketch/
arduino-cli compile --fqbn esp32:esp32:esp32 sketch
arduino-cli upload  --fqbn esp32:esp32:esp32:UploadSpeed=115200 -p /dev/ttyUSB0 sketch
```

Hay que cargarlo a 115200 y con el servo desconectado, si no la carga se corta.

Web:

```bash
cp web/.env.ejemplo web/.env.local
pnpm -C web install
pnpm -C web dev
```

Para publicar, la web y la función van juntas a Vercel desde `web/`. Las variables que necesita están en `web/.env.ejemplo`. La base se crea una sola vez con:

```bash
DATABASE_URL='postgresql://...' node herramientas/crear-esquema.mjs
```

## Pruebas

```bash
bash pruebas/correr.sh    # reglas del portón: turnos, PARAR, obstáculo
pnpm -C web test          # app y función de Vercel
```

## Algunas decisiones

- Las reglas están en la placa y no en la app, para que nadie pueda saltarse el sensor con una app modificada.
- Usamos flespi como broker porque da MQTT con TLS y permisos por token sin tener un servidor propio. Desde Perú responde en unos 216 ms.
- Cada usuario tiene su propia llave de una hora. Para quitarle el acceso a alguien basta con desactivarlo: se borran sus llaves y se cierran sus sesiones.
- El sensor necesita 3 lecturas seguidas para marcar obstáculo, así no se activa con un eco suelto.

## Autores

Trabajo en grupo del curso de Internet de las Cosas, Escuela Profesional de Ingeniería de Sistemas, Universidad Nacional José María Arguedas (Andahuaylas, Perú).

El modelo 3D del auto es "Range Rover" de IvOfficial ([Poly Pizza](https://poly.pizza/m/8zk4o6nALW)), con licencia [CC-BY 3.0](https://creativecommons.org/licenses/by/3.0/).

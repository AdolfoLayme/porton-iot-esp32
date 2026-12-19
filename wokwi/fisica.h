#pragma once
#include <ESP32Servo.h>
#include <LiquidCrystal_I2C.h>
const int PIN_SERVO = 18, PIN_TRIG = 5, PIN_ECHO = 19;
const int PIN_BTN_ABRIR = 32, PIN_BTN_CERRAR = 33, PIN_BTN_PARAR = 25;
const int PIN_LED_VERDE = 27, PIN_LED_ROJO = 26;
Servo servo;
LiquidCrystal_I2C lcd(0x27, 16, 2);
int angulo = ANGULO_CERRADO, objetivo = ANGULO_CERRADO;
float distancia = 400;
bool obstaculo = false, verde = false, rojo = false, cambio = true, lcdOk = false;
uint32_t tPaso = 0, tSensor = 0, tPublica = 0, tPausa = 0, pausaMs = 0;
int porcentaje(int grados) { return (grados - ANGULO_CERRADO) * 100 / (ANGULO_ABIERTO - ANGULO_CERRADO); }
const char* estadoActual() {
  if (angulo != objetivo && millis() - tPausa < pausaMs) return "pausa";
  if (objetivo > angulo) return ANGULO_ABIERTO > ANGULO_CERRADO ? "abriendo" : "cerrando";
  if (objetivo < angulo) return ANGULO_ABIERTO > ANGULO_CERRADO ? "cerrando" : "abriendo";
  return angulo == ANGULO_CERRADO ? "cerrado" : (angulo == ANGULO_ABIERTO ? "abierto" : "detenido");
}
float medirDistancia() {
  digitalWrite(PIN_TRIG, LOW); delayMicroseconds(2);
  // Disparo de 20 us: la hoja del RCWL-9610 pide "más de 10 us" y 10 justos queda al límite.
  digitalWrite(PIN_TRIG, HIGH); delayMicroseconds(20); digitalWrite(PIN_TRIG, LOW);
  long us = pulseIn(PIN_ECHO, HIGH, 25000);
  if (!us) return 400;
  // El sensor tiene 2 cm de zona ciega: un eco más corto es ruido (06-dic: daba "0 cm" y obstáculos falsos).
  return us < 120 ? -1 : us / 58.0f;
}
// Antirrebote: un cambio cuenta solo si dura `msMin` seguidos. En la maqueta real los botones rebotan
// y los cables largos captan ruido del servo y del WiFi (06-dic: 10 "parar" por segundo sin apretar,
// y CERRAR/ABRIR falsos al encender). Los primeros 5 s después de encender no se lee ningún botón.
bool apretado(int pin, bool& antes, uint32_t msMin) {
  static uint32_t tIgual[40] = {};
  bool ahora = digitalRead(pin) == LOW;
  if (millis() < 5000 || ahora == antes) { tIgual[pin] = millis(); return false; }
  if (millis() - tIgual[pin] < (ahora ? msMin : 30)) return false;
  antes = ahora; return ahora;
}
bool lcdResponde() { Wire.beginTransmission(0x27); return Wire.endTransmission() == 0; }
void iniciarFisica() {
  pinMode(PIN_BTN_ABRIR, INPUT_PULLUP); pinMode(PIN_BTN_CERRAR, INPUT_PULLUP);
  pinMode(PIN_BTN_PARAR, INPUT_PULLUP); pinMode(PIN_TRIG, OUTPUT); pinMode(PIN_ECHO, INPUT_PULLDOWN);   // ECHO suelto no queda flotando
  pinMode(PIN_LED_VERDE, OUTPUT); pinMode(PIN_LED_ROJO, OUTPUT);
  servo.attach(PIN_SERVO, 500, 2400); servo.write(angulo);
  // Sin LCD cada escritura espera el timeout de I2C: el loop se frenaba 13 s por publicación (06-dic).
  // Timeout corto y solo se escribe si el LCD responde (ver publicarEstado).
  Wire.begin(); Wire.setTimeOut(10);
  lcdOk = lcdResponde();
  if (lcdOk) { lcd.init(); lcd.backlight(); }
  // Las mochilas I2C vienen con PCF8574T (0x27) o PCF8574AT (0x3F): avisa por serie cuál responde.
  for (uint8_t dir : {0x27, 0x3F}) {
    Wire.beginTransmission(dir);
    Serial.printf("LCD 0x%02X: %s\n", dir, Wire.endTransmission() == 0 ? "responde" : "no responde");
  }
}

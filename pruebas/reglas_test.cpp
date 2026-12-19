#include "porton_reglas.h"
#include <cassert>
#include <cstdio>

void parar_gana_siempre() {
  Reglas r; r.decidir({"A", Orden::Abrir, 0, 1000}, 30, 30, false);
  auto d = r.decidir({"B", Orden::Parar, 0, 1100}, 40, 100, false);
  assert(d.resultado == Resultado::Aceptada && d.objetivoPct == 40);
  assert(!r.turno() && !std::strcmp(d.motivo, "parar gana siempre"));
}
void obstaculo_bloquea_cerrar() {
  Reglas r;
  assert(r.decidir({"A", Orden::Cerrar, 0, 1000}, 50, 50, true).resultado == Resultado::Bloqueada);
  assert(r.decidir({"A", Orden::Abrir, 0, 1400}, 50, 50, true).resultado == Resultado::Aceptada);
}
void turno_rechaza_a_otro() {
  Reglas r; char usuario[] = "A";
  r.decidir({usuario, Orden::Abrir, 0, 1000}, 30, 30, false); usuario[0] = 'Z';
  assert(r.decidir({"B", Orden::Cerrar, 0, 1400}, 40, 100, false).resultado == Resultado::Ocupado);
  assert(!std::strcmp(r.turno(), "A"));
}
void turno_permite_al_duenio() {
  Reglas r; r.decidir({"A", Orden::Abrir, 0, 1000}, 30, 30, false);
  auto d = r.decidir({"A", Orden::Cerrar, 0, 1400}, 40, 100, false);
  assert(d.resultado == Resultado::Aceptada && d.esperarMs == 400);
}
void quieto_cualquiera_manda() {
  Reglas r; r.decidir({"A", Orden::Abrir, 0, 1000}, 30, 30, false); r.finMovimiento();
  assert(r.decidir({"B", Orden::Cerrar, 0, 1400}, 100, 100, false).resultado == Resultado::Aceptada);
}
void antirrebote_mismo_usuario() {
  Reglas r; r.decidir({"A", Orden::Abrir, 0, 1000}, 30, 30, false);
  assert(r.decidir({"A", Orden::Abrir, 0, 1200}, 40, 100, false).resultado == Resultado::Ignorada);
  assert(r.decidir({"B", Orden::Cerrar, 0, 1250}, 40, 100, false).resultado == Resultado::Ocupado);
  assert(r.decidir({"A", Orden::Cerrar, 0, 1400}, 40, 100, false).resultado == Resultado::Aceptada);
  assert(r.decidir({"A", Orden::Parar, 0, 1401}, 40, 100, false).resultado == Resultado::Aceptada);
}
void ir_a_pct_acota() {
  Reglas r;
  assert(r.decidir({"A", Orden::Ir, 150, 1000}, 30, 30, false).objetivoPct == 100);
  assert(r.decidir({"A", Orden::Ir, -5, 1400}, 40, 100, false).objetivoPct == 0);
}

// Casos reales (06-dic): la orden que ya está cumplida o en curso no se "acepta": se dice por qué.
static bool es(const Decision& d, Resultado r, const char* motivo) { return d.resultado == r && !std::strcmp(d.motivo, motivo); }
void ya_cumplidas() {
  Reglas r;
  assert(es(r.decidir({"A", Orden::Abrir, 0, 1000}, 100, 100, false), Resultado::Ignorada, "ya está abierto"));
  assert(es(r.decidir({"A", Orden::Cerrar, 0, 2000}, 0, 0, false), Resultado::Ignorada, "ya está cerrado"));
  assert(es(r.decidir({"A", Orden::Ir, 50, 3000}, 50, 50, false), Resultado::Ignorada, "ya está en esa posición"));
  assert(es(r.decidir({"A", Orden::Ir, 100, 4000}, 100, 100, false), Resultado::Ignorada, "ya está abierto"));
  assert(!r.turno());
}
void ya_en_curso() {
  Reglas r;
  assert(es(r.decidir({"A", Orden::Abrir, 0, 1000}, 40, 100, false), Resultado::Ignorada, "ya se está abriendo"));
  assert(es(r.decidir({"A", Orden::Cerrar, 0, 2000}, 60, 0, false), Resultado::Ignorada, "ya se está cerrando"));
}
void parar_quieto_sigue_parando() {
  Reglas r;
  auto d = r.decidir({"A", Orden::Parar, 0, 1000}, 40, 40, false);   // PARAR nunca deja de aplicarse
  assert(es(d, Resultado::Aceptada, "ya está detenido") && d.objetivoPct == 40);
  assert(es(r.decidir({"A", Orden::Parar, 0, 2000}, 40, 100, false), Resultado::Aceptada, "parar gana siempre"));
}
void obstaculo_con_portón_quieto() {
  Reglas r;
  assert(es(r.decidir({"A", Orden::Cerrar, 0, 1000}, 100, 100, true), Resultado::Bloqueada, "bloqueado por obstáculo"));
  assert(es(r.decidir({"A", Orden::Abrir, 0, 2000}, 100, 100, true), Resultado::Ignorada, "ya está abierto"));
  assert(es(r.decidir({"A", Orden::Cerrar, 0, 3000}, 0, 0, true), Resultado::Ignorada, "ya está cerrado"));
  assert(r.decidir({"A", Orden::Abrir, 0, 4000}, 0, 0, true).resultado == Resultado::Aceptada);   // abrir sí, con obstáculo
}
void invertir_y_retomar() {
  Reglas r;
  auto d = r.decidir({"A", Orden::Abrir, 0, 1000}, 60, 0, false);   // cerrando → abrir: invierte con pausa
  assert(d.resultado == Resultado::Aceptada && d.objetivoPct == 100 && d.esperarMs == 400);
  r.finMovimiento();
  assert(r.decidir({"B", Orden::Abrir, 0, 2000}, 40, 40, false).resultado == Resultado::Aceptada);   // detenido → abrir
}
int main() {
  parar_gana_siempre(); obstaculo_bloquea_cerrar(); turno_rechaza_a_otro();
  turno_permite_al_duenio(); quieto_cualquiera_manda(); antirrebote_mismo_usuario(); ir_a_pct_acota();
  ya_cumplidas(); ya_en_curso(); parar_quieto_sigue_parando(); obstaculo_con_portón_quieto(); invertir_y_retomar();
  std::puts("12/12 reglas OK");
}

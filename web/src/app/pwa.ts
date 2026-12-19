import { elemento } from './dom';
interface InvitacionInstalar extends Event { prompt(): Promise<void>; }
export function prepararPwa() {
  if ('serviceWorker' in navigator && import.meta.env.PROD)
  {
    // Si llega una versión nueva del service worker, recarga una vez para mostrarla.
    const habia = !!navigator.serviceWorker.controller; let recargado = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (habia && !recargado) { recargado = true; location.reload(); } });
    void navigator.serviceWorker.register('/sw.js', {updateViaCache: 'none'}).then(r => r.update()).catch(() => { /* La app funciona sin instalación. */ });
    vigilarVersion();
  }
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault(); const boton = elemento<HTMLButtonElement>('instalar'); boton.hidden = false;
    boton.onclick = () => { void (e as InvitacionInstalar).prompt(); boton.hidden = true; };
  });
}

/** Versión publicada (armazon.json cambia en cada despliegue). La app abierta o en segundo plano la compara al volver
 *  y cada 5 min; si cambió avisa y recarga sola, sin reinstalar (06-dic). */
function vigilarVersion() {
  const leer = () => fetch('/armazon.json', {cache: 'no-store'}).then(r => r.json()).then((m: {version: string}) => m.version);
  let actual: string | null = null, avisado = false;
  const revisar = async () => {
    if (avisado || document.visibilityState !== 'visible') return;
    const v = await leer().catch(() => null);
    if (!v) return;
    if (actual === null) { actual = v; return; }
    if (v === actual) return;
    avisado = true;
    const aviso = Object.assign(document.createElement('div'), {className: 'aviso-version', role: 'status', textContent: 'Nueva versión: actualizando…'});
    document.body.append(aviso);
    setTimeout(() => location.reload(), 1500);
  };
  void revisar();
  document.addEventListener('visibilitychange', () => void revisar());
  setInterval(() => void revisar(), 5 * 60_000);
}

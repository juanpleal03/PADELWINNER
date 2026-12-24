// Datos del equipo. Con Supabase configurado en config.json solo se descargan con la clave del equipo.
// Sin configurar (en tu ordenador) se leen de la carpeta datos/ y las alineaciones se quedan en el navegador.
const RECUERDO = 'padelwinner.clave';
let sb = null, temporada = '', alineaciones = {};
const claveLocal = j => `padelwinner.alineacion.${temporada}.${j}`;
const local = { leer: k => { try { return localStorage.getItem(k); } catch { return null; } },
  poner: (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } },
  quitar: k => { try { localStorage.removeItem(k); } catch { /* nada que quitar */ } } };

async function llamar(funcion, cuerpo) {
  const cabeceras = { apikey: sb.clave, 'Content-Type': 'application/json' };
  if (sb.clave.startsWith('eyJ')) cabeceras.Authorization = `Bearer ${sb.clave}`; // claves antiguas de Supabase
  const r = await fetch(`${sb.url}/rest/v1/rpc/${funcion}`, { method: 'POST', headers: cabeceras, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

export const compartido = () => sb !== null;
export const claveGuardada = () => local.leer(RECUERDO);
export const salir = () => local.quitar(RECUERDO);
export function configurar(cfg) { temporada = cfg.temporada; sb = cfg.supabase?.url ? cfg.supabase : null; }

// Devuelve { estado: 'ok' | 'clave' | 'bloqueado', liga, informes, apodos }.
export async function entrar(clave) {
  if (!sb) {
    const [liga, informes] = await Promise.all(['liga', 'informes'].map(async f => {
      const r = await fetch(`datos/${f}.json`, { cache: 'no-cache' }); if (!r.ok) throw new Error(f); return r.json(); }));
    return { estado: 'ok', liga, informes, apodos: {} };
  }
  const r = await llamar('entrar', { p_clave: clave, p_temporada: temporada });
  if (r.estado === 'ok') { local.poner(RECUERDO, clave); alineaciones = r.alineaciones; }
  else if (r.estado === 'clave') salir();
  return r;
}
export function leer(jornada) {
  if (sb) return alineaciones[jornada] ?? null;
  try { return JSON.parse(local.leer(claveLocal(jornada))); } catch { return null; }
}
// Devuelve 'ok', 'clave', 'bloqueado', 'datos' o 'error'.
export async function guardar(jornada, datos, pin) {
  const cuando = new Date().toISOString();
  if (!sb) return local.poner(claveLocal(jornada), JSON.stringify({ ...datos, cuando })) ? 'ok' : 'error';
  try {
    const res = await llamar('guardar_alineacion', { p_pin: pin, p_temporada: temporada, p_jornada: jornada, p_datos: datos });
    if (res === 'ok') alineaciones[jornada] = { ...datos, cuando };
    return res;
  } catch (e) { console.error(e); return 'error'; }
}

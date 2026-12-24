// Lectura de la web de la FMP (fmpadel.com): peticiones y extracción de tablas.
const BASE = 'https://www.fmpadel.com/';
const G = 'ctl00$ContentPlaceHolder1$ddGrupo';
const J = 'ctl00$ContentPlaceHolder1$ddJornada';

const pausa = ms => new Promise(r => setTimeout(r, ms));

export async function pedir(ruta, opciones = {}, intentos = 3) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(BASE + ruta, { ...opciones, signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const html = await r.text();
      await pausa(400); // sin prisa: es la web de la federación
      return html;
    } catch (e) {
      if (i >= intentos) throw new Error(`No se pudo leer ${ruta}: ${e.message}`);
      await pausa(3000 * i);
    }
  }
}

const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', '#39': "'" };
export const texto = html => html
  .replace(/<[^>]*>/g, ' ')
  .replace(/&(#\d+|\w+);/g, (m, e) => ENTIDADES[e] ?? (e[0] === '#' ? String.fromCodePoint(+e.slice(1)) : m))
  .replace(/\s+/g, ' ').trim();

// La FMP deja celdas sin cerrar: cada celda llega hasta la siguiente.
const filas = html => [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)]
  .map(f => f[1].split(/<td[^>]*>/).slice(1).map(c => c.replace(/<\/td>[\s\S]*$/, '')))
  .filter(c => c.length);

// La división y la jornada se eligen con un formulario ASP.NET: hay que devolverle sus campos ocultos.
async function enviar(ruta, html, objetivo, valores) {
  const cuerpo = new URLSearchParams();
  for (const [campo] of html.matchAll(/<input[^>]*type="hidden"[^>]*>/g)) {
    const nombre = campo.match(/name="([^"]*)"/)?.[1];
    if (nombre) cuerpo.set(nombre, texto(campo.match(/value="([^"]*)"/)?.[1] ?? ''));
  }
  for (const [k, v] of Object.entries(valores)) cuerpo.set(k, v);
  cuerpo.set('__EVENTTARGET', objetivo);
  cuerpo.set('__EVENTARGUMENT', '');
  return pedir(ruta, { method: 'POST', body: cuerpo });
}

export async function abrirDivision(ruta, grupo) {
  const html = await enviar(ruta, await pedir(ruta), G, { [G]: grupo });
  if (seleccionado(html, 'ddGrupo') !== grupo) throw new Error('La FMP no ha devuelto la división pedida');
  return html;
}

// Cambiar de división devuelve siempre la jornada en curso, así que la jornada se pide después.
export async function abrirJornada(ruta, grupo, jornada, htmlDivision) {
  if (seleccionado(htmlDivision, 'ddJornada') === String(jornada)) return htmlDivision;
  const html = await enviar(ruta, htmlDivision, J, { [G]: grupo, [J]: String(jornada) });
  if (seleccionado(html, 'ddGrupo') !== grupo || seleccionado(html, 'ddJornada') !== String(jornada)) {
    throw new Error(`La FMP no ha devuelto la jornada ${jornada}`);
  }
  return html;
}

const bloqueSelect = (html, id) => html.match(new RegExp(`<select[^>]*id="[^"]*${id}"[\\s\\S]*?</select>`))?.[0] ?? '';
const seleccionado = (html, id) => bloqueSelect(html, id).match(/<option selected="selected" value="([^"]*)"/)?.[1];
export const numeroJornadas = html => (bloqueSelect(html, 'ddJornada').match(/<option/g) ?? []).length;

const fechaIso = f => f.replace(/(\d{2})\/(\d{2})\/(\d{4})/, '$3-$2-$1');

export function leerCalendario(html) {
  return filas(html).filter(c => c.length >= 5 && /idEquipo=/.test(c[0])).map(c => {
    const acta = c[4].match(/idResultado=(\d+)/)?.[1] ?? null;
    const fecha = texto(c[4]).match(/\d{2}\/\d{2}\/\d{4}/)?.[0];
    return {
      local: c[0].match(/idEquipo=(\d+)/)[1], nombreLocal: texto(c[0]),
      visita: c[3].match(/idEquipo=(\d+)/)[1], nombreVisita: texto(c[3]),
      fecha: fecha ? fechaIso(fecha) : null, acta,
      marcador: acta ? [+texto(c[1]), +texto(c[2])] : null
    };
  });
}

export function leerClasificacion(html) {
  return filas(html).filter(c => c.length === 10 && /^\d+$/.test(texto(c[0]))).map(c => {
    const [pos, equipo, pj, pg, pp, sg, sp, pts, sancion, total] = c.map(texto);
    return { pos: +pos, equipo, pj: +pj, pg: +pg, pp: +pp, sg: +sg, sp: +sp, pts: +pts, sancion: +sancion, total: +total };
  });
}

export function leerEquipo(html) {
  return {
    actualizado: texto(html).match(/Puntos actualizados a (\d{2}\/\d{2}\/\d{4})/)?.[1] ?? null,
    jugadores: filas(html).filter(c => /idJugador=/.test(c[1] ?? '')).map(c => {
      const t = c.map(texto);
      return { nombre: t[2], ap1: t[3], ap2: t[4], puntos: +t[5], pj: +t[6], pg: +t[7], pp: +t[8], sg: +t[9], sp: +t[10] };
    })
  };
}

export function leerActa(html) {
  const fecha = texto(html).match(/Fecha: (\d{2}\/\d{2}\/\d{4})/)?.[1];
  const parejas = [];
  for (const [tabla] of html.matchAll(/<table[\s\S]*?<\/table>/g)) {
    const turno = +(texto(tabla).match(/Turno (\d)/)?.[1] ?? 0);
    const f = filas(tabla);
    if (!turno || f.length < 3) continue;
    const jugador = celda => {
      const m = texto(celda).match(/^(.*?)\s*\((-?\d+) Ptos\.\)/);
      return m ? { nombre: m[1], puntos: +m[2] } : { nombre: texto(celda), puntos: null };
    };
    const sets = f.slice(0, 3).map(c => [texto(c[1]), texto(c[2])]).filter(s => /^\d+$/.test(s[0]) && /^\d+$/.test(s[1])).map(s => s.map(Number));
    // La FMP marca en negrita a la pareja ganadora.
    const gana = /<b>/.test(f[0][0]) ? 0 : /<b>/.test(f[0][3]) ? 1 : null;
    parejas.push({ turno, local: [jugador(f[0][0]), jugador(f[1][0])], visita: [jugador(f[0][3]), jugador(f[1][3])], sets, gana });
  }
  return { fecha: fecha ? fechaIso(fecha) : null, parejas };
}

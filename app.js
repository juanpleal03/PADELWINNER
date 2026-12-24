import * as m from './motor.js';
import * as almacen from './almacen.js';
import * as tema from './tema.js';

const vista = document.getElementById('vista');
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const cargar = async f => { const r = await fetch(f, { cache: 'no-cache' }); if (!r.ok) throw new Error(f); return r.json(); };
const fecha = (iso, op = { weekday: 'long', day: 'numeric', month: 'long' }) => new Date(iso.length === 10 ? iso + 'T12:00' : iso).toLocaleDateString('es-ES', op);
const pct = x => (x > 0 && x < 0.01 ? '<1 %' : x < 1 && x > 0.99 ? '>99 %' : `${Math.round(x * 100)} %`);
const signo = n => (n > 0 ? `+${n}` : `${n}`);
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

let apodos = {}, liga, informes, cfg, YO, niveles, stats;
const SIGLAS = /^(CDE|CD|PYT|MG|II|[A-G])$/;
const equipo = id => esc(liga.equipos[id].nombre.split(' ')
  .map(p => (SIGLAS.test(p) ? p : p.charAt(0) + p.slice(1).toLowerCase())).join(' '));

// Apodo si lo hay; si no, nombre de pila, con inicial solo cuando se repite en el equipo.
const pila = c => c.replace(/ \p{L}\.(\p{L}\.)?( \d+)?( \*)?$/u, '');
function nombre(c) {
  if (Object.hasOwn(apodos, c)) return esc(apodos[c]);
  const repetido = stats.filter(j => pila(j.clave) === pila(c)).length > 1;
  return esc(repetido ? c : pila(c));
}
const pareja = p => p.map(j => nombre(j.clave ?? j)).join(' y ');
const lugar = p => (p.local === YO ? 'en casa' : 'fuera');
const nuestros = p => (p.local === YO ? p.marcador : [p.marcador[1], p.marcador[0]]);

// ---------- Piezas ----------
function acta(p, id = YO, nom = nombre) {
  const lado = m.ladoDe(p, id), r = m.otro(lado);
  return `<div class="acta">${p.parejas.map(x => `<div><strong>${x[lado].map(j => nom(j.clave)).join(' y ')}</strong>
    <span class="num ${m.gano(x, lado) ? 'bien' : 'mal'}">${m.marcadorSets(x, lado)} ${m.gano(x, lado) ? 'ganado' : 'perdido'}</span>
    <span class="nota">contra ${x[r].map(j => esc(j.clave.replace(' *', ''))).join(' y ')}</span></div>`).join('')}</div>`;
}
function textoResumen(p) {
  const [f, c] = nuestros(p), l = m.ladoDe(p, YO);
  const j = m.jornadaRanking(p, YO);
  const tres = p.parejas.filter(x => x.sets.length === 3), g3 = tres.filter(x => m.gano(x, l)).length;
  const sorpresas = j.filter(x => x.sorpresa).length / 2;
  return [`${f > c ? 'Ganamos' : 'Perdimos'} ${f}-${c} ${lugar(p)} contra ${equipo(m.rivalDe(p, YO))}.`,
    tres.length ? `${plural(tres.length, 'partido se fue', 'partidos se fueron')} al tercer set y ${g3 === 0 ? 'no ganamos ninguno' : g3 === tres.length ? 'ganamos siempre' : `ganamos ${g3}`}.` : 'Ningún partido llegó al tercer set.',
    sorpresas ? `${plural(sorpresas, 'pareja ganó', 'parejas ganaron')} a rivales con más puntos FMP.` : ''].filter(Boolean).join(' ');
}

// ---------- Inicio ----------
function inicio() {
  const ult = m.ultimaJugada(liga, YO), prox = m.siguiente(liga, YO);
  const pos = liga.clasificacion.find(c => c.id === YO), per = informes.permanencia, mio = per.equipos[YO];
  const max = 5 * liga.partidos.filter(p => p.local === YO || p.visita === YO).length;
  const mvp = ult && m.jugadorJornada(ult, YO);
  const ventaja = pos.total - liga.clasificacion.at(-cfg.plazasDescenso).total;
  const top = m.ranking(liga, YO).filter(r => r.pj).slice(0, 3);
  return `
  ${prox ? `<section class="pista"><p class="nota">Jornada ${prox.jornada}, ${fecha(prox.fecha)}</p>
    <h1 class="enfrentados"><span>${equipo(prox.local)}</span><span class="nota">contra</span><span>${equipo(prox.visita)}</span></h1>
    <div class="fila"><a class="boton fuerte" href="#alineacion">Ver alineación propuesta</a><a class="boton" href="#rival">Analizar rival</a></div></section>` : ''}
  <div class="dos">
    ${ult ? `<section class="caja"><h2>Jornada ${ult.jornada}</h2><p>${textoResumen(ult)}</p>${acta(ult)}</section>` : ''}
    <div class="bloque">
      ${mvp ? `<section class="caja"><h2>Jugador de la jornada</h2><div class="estrella"><img src="icono.svg" alt="" width="48" height="48"><p><b>${nombre(mvp.clave)}</b>
        Ganó ${mvp.sets} con ${nombre(mvp.companero)}${mvp.sorpresa ? ', ante una pareja con más puntos FMP' : ''}.</p></div></section>` : ''}
      <section class="caja"><h2>Objetivo: mantenerse</h2>
        <p>Vamos ${pos.pos}.º con ${pos.total} puntos, ${signo(ventaja)} sobre el descenso.</p>
        <div class="barra" role="img" aria-label="${pos.total} puntos de los ${per.objetivo} del objetivo"><i style="width:${100 * pos.total / max}%"></i><u style="left:${100 * per.objetivo / max}%"></u></div>
        <p>${pos.total >= per.objetivo ? 'Ya estamos por encima de los puntos que suelen bastar para salvarse.' : `Con ${per.objetivo} puntos la permanencia estaría casi hecha: faltan ${per.objetivo - pos.total}.`}</p>
        <p class="nota">Probabilidad estimada de bajar: ${pct(mio.baja)}. De subir: ${pct(mio.sube)}.</p></section>
      <section class="caja"><h2>Ranking interno</h2>${top.map((r, i) => `<p class="fila"><strong>${i + 1}. ${nombre(r.clave)}</strong> <span class="num">${r.puntos} puntos</span></p>`).join('')}
        <p><a href="#equipo">Ver el ranking completo</a></p></section>
    </div>
  </div>
  <section class="caja"><h2>Wrapped de la temporada</h2><p>Lo que llevamos de liga, en grande. Se actualiza cada semana.</p><div><a class="boton" href="#wrapped">Abrir el wrapped</a></div></section>`;
}

// ---------- Alineación ----------
let borrador = null;
function alineacion() {
  const prox = m.siguiente(liga, YO);
  if (!prox) return '<h1>Alineación</h1><p>No quedan partidos esta temporada.</p>';
  if (borrador?.jornada !== prox.jornada) {
    const g = almacen.leer(prox.jornada), plantilla = new Set(liga.equipos[YO].jugadores.map(j => j.clave));
    const valida = g?.parejas?.length === 5 && g.parejas.every(p => Array.isArray(p) && p.length === 2)
      && new Set(g.parejas.flat()).size === 10 && g.parejas.flat().every(c => plantilla.has(c));
    borrador = valida ? { parejas: g.parejas, fuera: (Array.isArray(g.fuera) ? g.fuera : []).filter(c => plantilla.has(c)), repartir: g.repartir === true, cuando: g.cuando, jornada: prox.jornada, guardada: true }
      : { jornada: prox.jornada, fuera: [], repartir: false, parejas: informes.propuestas[prox.jornada]?.parejas.map(x => x.pareja) ?? m.proponer(liga, niveles, YO, prox)?.map(x => x.pareja) };
  }
  const b = borrador, rival = m.rivalDe(prox, YO), sel = b.parejas?.flat() ?? [];
  const ev = b.parejas ? m.evaluar(liga, niveles, YO, b.parejas, rival, prox.local === YO) : [];
  if (b.parejas) b.parejas = ev.map(x => x.pareja);
  const orden = [...liga.equipos[YO].jugadores].sort((x, y) => nombre(x.clave).localeCompare(nombre(y.clave), 'es'));
  const opciones = c => orden.filter(j => j.clave === c || !b.fuera.includes(j.clave))
    .map(j => `<option value="${esc(j.clave)}"${j.clave === c ? ' selected' : ''}>${nombre(j.clave)}</option>`).join('');
  const minutos = stats.filter(j => !sel.includes(j.clave) && !b.fuera.includes(j.clave) && !j.cedido).sort((x, y) => x.pj - y.pj);
  return `
  <section class="bloque"><h1>Alineación de la jornada ${prox.jornada}</h1>
    <p>${equipo(rival)}, ${lugar(prox)}, ${fecha(prox.fecha)}. ${estadoAlineacion(b)}</p></section>
  ${b.parejas ? `<section class="bloque"><div class="parejas">${ev.map((x, i) => `<div class="puesto"><b>${i + 1}</b>
      <div class="sel">${x.pareja.map((c, k) => `<select data-i="${i}" data-k="${k}" aria-label="Pareja ${i + 1}, jugador ${k + 1}">${opciones(c)}</select>`).join('')}</div>
      <span class="prob" title="Probabilidad estimada de ganar">${pct(x.prob)}</span>
      <span class="nota">${x.puntos} puntos FMP. ${x.juntos.pj ? `Juntos: ${plural(x.juntos.pg, 'ganado', 'ganados')} de ${x.juntos.pj}.` : 'Aún no han jugado juntos.'}</span></div>`).join('')}</div>
    <p>Probabilidad estimada de ganar la eliminatoria: <strong>${pct(m.probVictoria(ev.map(x => x.prob)))}</strong>.</p>
    <div class="fila">${almacen.compartido() ? '<label class="fila">PIN de capitán <input id="pin" type="password" autocomplete="off" maxlength="60"></label>' : ''}<button class="boton fuerte" data-ac="guardar">Aceptar y guardar</button><button class="boton" data-ac="copiar">Copiar para WhatsApp</button><button class="boton" data-ac="reset">Volver a la propuesta</button><span id="aviso" role="status"></span></div></section>`
    : '<p class="mal">Con tantas bajas no salen cinco parejas. Quita alguna para poder proponer.</p>'}
  <section class="bloque"><h2>¿Quién no puede jugar?</h2><p class="nota">Toca un nombre para quitarlo y la alineación se rehace.</p>
    <div class="chips">${orden.map(j => `<button data-fuera="${esc(j.clave)}" aria-pressed="${b.fuera.includes(j.clave)}">${nombre(j.clave)}</button>`).join('')}</div>
    <label class="fila"><input type="checkbox" id="repartir"${b.repartir ? ' checked' : ''}> Dar más sitio a quien menos ha jugado</label>
    ${minutos.length ? `<p class="nota">Se quedan fuera: ${minutos.map(j => `${nombre(j.clave)} (${plural(j.pj, 'partido', 'partidos')})`).join(', ')}.</p>` : ''}</section>
  <section class="caja"><h2>Cómo se calcula</h2>
    <p>Cada jugador tiene un nivel que sale de sus puntos FMP y de a quién ha ganado o con quién ha perdido. La propuesta busca las cinco parejas que más partidos ganarían contra lo que suele alinear el rival en cada puesto.</p>
    <p>Las parejas van ordenadas por la suma de puntos FMP, como pide la normativa. Si jugáis en dos turnos, ese orden se aplica dentro de cada turno.</p>
    <p class="nota">Es una orientación: con cinco jornadas de datos el modelo acertó el ganador de unos 6 de cada 10 partidos.</p></section>`;
}
function estadoAlineacion(b) {
  const donde = almacen.compartido() ? '' : ' en este dispositivo';
  if (b.guardada) return `<strong class="bien">Aceptada por un capitán el ${fecha(b.cuando ?? new Date().toISOString(), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}${donde}.</strong>`;
  return almacen.leer(b.jornada) ? 'Estás viendo cambios sin guardar.' : 'Propuesta automática, pendiente de que la acepte un capitán.';
}
function rehacer() {
  const prox = m.siguiente(liga, YO);
  borrador.parejas = m.proponer(liga, niveles, YO, prox, borrador)?.map(x => x.pareja) ?? null;
  borrador.guardada = false;
}

// ---------- Equipo ----------
let pestana = 'ranking', abierto = null;
function vistaEquipo() {
  const tabs = [['ranking', 'Ranking interno'], ['stats', 'Estadísticas']];
  const ficha = abierto && stats.find(j => j.clave === abierto);
  return `<h1>Equipo</h1>
  <div class="pestanas">${tabs.map(([k, t]) => `<button data-tab="${k}" aria-pressed="${pestana === k}">${t}</button>`).join('')}</div>
  ${ficha ? fichaJugador(ficha) : ''}
  ${pestana === 'ranking' ? tablaRanking() : tablaStats()}`;
}
const btnJugador = c => `<button data-ficha="${esc(c)}">${nombre(c)}</button>`;
function tablaRanking() {
  const r = m.ranking(liga, YO);
  return `<section class="bloque"><div class="tabla"><table><thead><tr><th></th><th class="izq">Jugador</th><th>Puntos</th><th>Partidos</th><th>Última</th></tr></thead><tbody>
  ${r.map((f, i) => { const u = f.detalle.at(-1); return `<tr><td>${f.pj ? i + 1 : ''}</td><td class="izq">${btnJugador(f.clave)}</td><td><strong>${f.pj ? f.puntos : ''}</strong></td><td>${f.pj}</td><td class="${u ? (u.gana ? 'bien' : 'mal') : ''}">${u ? signo(u.puntos) : ''}</td></tr>`; }).join('')}</tbody></table></div>
  <div class="caja"><h2>Cómo se puntúa</h2><p>Depende de tu compañero, según los puntos FMP que tenía cada uno de los diez convocados esa noche.</p>
  <p><strong class="bien">Ganar</strong> da de 10 puntos, con el mejor de la noche, a 20, con el que menos puntos tenía.</p>
  <p><strong class="mal">Perder</strong> resta de 5 puntos, con el que menos tenía, a 15, con el mejor.</p>
  <p class="nota">Jugador de la jornada: los puntos de esa noche, más los juegos de diferencia, más 5 si la pareja rival tenía más puntos FMP.</p></div></section>`;
}
function tablaStats() {
  const js = [...stats].sort((a, b) => b.pj - a.pj || b.pg - a.pg || b.puntos - a.puntos);
  return `<div class="tabla"><table><thead><tr><th class="izq">Jugador</th><th>Jugados</th><th>Ganados</th><th>%</th><th>Juegos</th><th>Racha</th><th>Puntos FMP</th></tr></thead><tbody>
  ${js.map(j => `<tr><td class="izq">${btnJugador(j.clave)}</td><td>${j.pj}</td><td>${j.pg}</td><td>${j.pj ? Math.round(100 * j.pg / j.pj) : ''}</td><td>${j.pj ? signo(j.favor - j.contra) : ''}</td>
  <td class="${j.racha > 0 ? 'bien' : 'mal'}">${j.racha ? `${Math.abs(j.racha)} ${j.racha > 0 ? 'G' : 'P'}` : ''}</td><td>${j.puntos}</td></tr>`).join('')}</tbody></table></div>`;
}
function fichaJugador(j) {
  const comp = Object.entries(j.companeros).sort((a, b) => b[1].pj - a[1].pj || b[1].pg - a[1].pg);
  return `<section class="caja" id="ficha"><div class="fila" style="justify-content:space-between"><h2>${nombre(j.clave)}</h2><button class="boton" data-ficha="">Cerrar</button></div>
  ${j.pj ? `<p>${plural(j.pg, 'ganado', 'ganados')} de ${j.pj}. ${j.puntos} puntos FMP. Con quién ha jugado: ${comp.map(([c, x]) => `${nombre(c)} (${x.pg} de ${x.pj})`).join(', ')}.</p>
  <div class="acta">${[...j.historial].reverse().map(h => `<div><strong>Jornada ${h.jornada}, con ${nombre(h.companero)}</strong><span class="num ${h.gana ? 'bien' : 'mal'}">${h.sets} ${h.gana ? 'ganado' : 'perdido'}</span><span class="nota">${equipo(h.rival)}: ${h.rivales.map(esc).join(' y ')}</span></div>`).join('')}</div>`
    : `<p>Aún no ha jugado esta temporada. ${j.puntos} puntos FMP.</p>`}</section>`;
}

// ---------- Rival ----------
let rivalSel = null;
function vistaRival() {
  const prox = m.siguiente(liga, YO), id = rivalSel ?? (prox ? m.rivalDe(prox, YO) : liga.clasificacion.find(c => c.id !== YO).id);
  const a = m.analizarRival(liga, niveles, id), c = liga.clasificacion.find(x => x.id === id);
  const cruces = m.partidosDe(liga, YO).filter(p => m.rivalDe(p, YO) === id);
  const jug = a.jugadores.filter(j => j.pj).sort((x, y) => y.nivel - x.nivel);
  const flojo = a.porPuesto.map((p, i) => ({ ...p, i })).filter(p => p.pj).sort((x, y) => x.pg / x.pj - y.pg / y.pj || y.i - x.i);
  const fuerte = flojo.at(-1), debil = flojo[0];
  const nomR = k => esc(k.replaceAll(' *', ''));
  return `<section class="bloque"><h1>${equipo(id)}</h1>
    <label class="fila"><span>Otro equipo</span><select id="rivalSel" style="max-width:360px">${liga.clasificacion.filter(x => x.id !== YO).map(x => `<option value="${x.id}"${x.id === id ? ' selected' : ''}>${equipo(x.id)}</option>`).join('')}</select></label>
    <p>Va ${c.pos}.º con ${c.total} puntos: ${plural(c.pg, 'jornada ganada', 'jornadas ganadas')} y ${plural(c.pp, 'perdida', 'perdidas')}. ${cruces.map(p => (p.marcador ? `Le ${nuestros(p)[0] > nuestros(p)[1] ? 'ganamos' : 'hicimos'} ${nuestros(p).join('-')} en la jornada ${p.jornada}.` : `Nos toca el ${fecha(p.fecha, { day: 'numeric', month: 'long' })}, ${lugar(p)}.`)).join(' ')}</p></section>
  <div class="dos">
    <section class="caja"><h2>Por dónde atacar</h2>${debil && debil.pg / debil.pj < fuerte.pg / fuerte.pj
      ? `<p>Su puesto más flojo es la <strong>pareja ${debil.i + 1}</strong>: ha ganado ${debil.pg} de ${debil.pj}. El más fuerte, la <strong>pareja ${fuerte.i + 1}</strong>, con ${fuerte.pg} de ${fuerte.pj}.</p>` : '<p>Rinde parecido en todos los puestos.</p>'}
      <table><thead><tr><th class="izq">Puesto</th><th>Ganados</th><th>Puntos FMP de media</th></tr></thead><tbody>${a.porPuesto.map((p, i) => `<tr><td class="izq">Pareja ${i + 1}</td><td>${p.pg} de ${p.pj}</td><td>${p.puntos}</td></tr>`).join('')}</tbody></table></section>
    <section class="caja"><h2>Parejas que más repite</h2>${a.parejas.filter(p => p.pj > 1).slice(0, 7).map(p => `<p>${nomR(p.pareja.replace(' + ', ' y '))} <span class="nota num">${p.pg} de ${p.pj}</span></p>`).join('') || '<p>No ha repetido ninguna pareja todavía.</p>'}</section>
  </div>
  <section class="bloque"><h2>Jugadores, del más fuerte al menos</h2><div class="tabla"><table><thead><tr><th class="izq">Jugador</th><th>Jugados</th><th>Ganados</th><th class="solo-ancho">Juegos</th><th>Puntos FMP</th></tr></thead><tbody>
    ${jug.map(j => `<tr><td class="izq">${nomR(j.clave)}</td><td>${j.pj}</td><td>${j.pg}</td><td class="solo-ancho">${signo(j.favor - j.contra)}</td><td>${j.puntos}</td></tr>`).join('')}</tbody></table></div></section>`;
}

// ---------- Liga ----------
function vistaLiga() {
  const n = liga.clasificacion.length, e = informes.permanencia.equipos;
  return `<section class="bloque"><h1>${esc(liga.division)}</h1><div class="tabla"><table><thead><tr><th></th><th class="izq">Equipo</th><th>Puntos</th><th>Ganadas</th><th class="solo-ancho">Perdidas</th><th class="solo-ancho">Sets</th><th>Baja</th></tr></thead><tbody>
  ${liga.clasificacion.map(c => `<tr class="${c.id === YO ? 'nuestro ' : ''}${c.pos <= cfg.plazasAscenso ? 'sube' : c.pos > n - cfg.plazasDescenso ? 'baja' : ''}"><td>${c.pos}</td><td class="izq">${equipo(c.id)}</td><td><strong>${c.total}</strong></td><td>${c.pg}</td><td class="solo-ancho">${c.pp}</td><td class="solo-ancho">${signo(c.sg - c.sp)}</td><td>${pct(e[c.id].baja)}</td></tr>`).join('')}</tbody></table></div>
  <p class="nota">Suben ${cfg.plazasAscenso} (verde) y bajan ${cfg.plazasDescenso} (rojo). Cada partido ganado es un punto. «Baja» es la probabilidad estimada tras simular el resto de la liga.</p></section>
  <section class="bloque"><h2>Nuestro calendario</h2><div class="caja">${m.partidosDe(liga, YO).map(p => {
    const t = `Jornada ${p.jornada}, ${fecha(p.fecha, { day: 'numeric', month: 'short', year: 'numeric' })}: ${equipo(m.rivalDe(p, YO))}, ${lugar(p)}`;
    return p.marcador ? `<details><summary>${t} <strong class="num ${nuestros(p)[0] > nuestros(p)[1] ? 'bien' : 'mal'}">${nuestros(p).join('-')}</strong></summary>${acta(p)}</details>` : `<p class="nota">${t}</p>`;
  }).join('')}</div></section>`;
}

// ---------- Wrapped ----------
let wrapSel = '';
function vistaWrapped() {
  const js = stats.filter(j => j.pj), ps = m.partidosDe(liga, YO).filter(p => p.parejas?.length);
  const quien = js.find(j => j.clave === wrapSel);
  const t = quien ? wrappedJugador(quien) : wrappedEquipo(js, ps);
  return `<section class="bloque"><h1>Wrapped ${esc(liga.temporada)}</h1>
    <p>Hasta la jornada ${ps.at(-1)?.jornada ?? 0} de ${m.partidosDe(liga, YO).length}.</p>
    <label class="fila"><span>De quién</span><select id="wrapSel" style="max-width:280px"><option value="">Todo el equipo</option>${js.map(j => `<option value="${esc(j.clave)}"${j.clave === wrapSel ? ' selected' : ''}>${nombre(j.clave)}</option>`).join('')}</select></label></section>
  <div class="wrapped">${t.filter(Boolean).map(([a, b, c]) => `<div><span>${a}</span><b>${b}</b><span>${c}</span></div>`).join('')}</div>`;
}
function wrappedEquipo(js, ps) {
  const lado = p => m.ladoDe(p, YO), todas = ps.flatMap(p => p.parejas.map(x => ({ p, x, l: lado(p), g: m.gano(x, lado(p)), ...m.juegos(x, lado(p)) })));
  const duos = {}; for (const { x, l, g } of todas) { const k = x[l].map(j => j.clave).sort().join('|'); (duos[k] ??= { k, pj: 0, pg: 0 }).pj++; if (g) duos[k].pg++; }
  const duo = Object.values(duos).sort((a, b) => b.pg - a.pg || a.pj - b.pj)[0];
  const paliza = todas.filter(x => x.g).sort((a, b) => (b.favor - b.contra) - (a.favor - a.contra))[0];
  const tres = todas.filter(x => x.x.sets.length === 3), fijo = [...js].sort((a, b) => b.pj - a.pj || b.pg - a.pg)[0];
  const invicto = js.filter(j => j.pg === j.pj).sort((a, b) => b.pj - a.pj)[0];
  const mvps = {}; for (const p of ps) { const v = m.jugadorJornada(p, YO); if (v) mvps[v.clave] = (mvps[v.clave] ?? 0) + 1; }
  const golpe = todas.filter(x => x.g).map(x => ({ ...x, d: m.puntosPareja(x.x[m.otro(x.l)]) - m.puntosPareja(x.x[x.l]) })).sort((a, b) => b.d - a.d)[0];
  const lider = m.ranking(liga, YO)[0];
  return [
    ['Hemos ganado', `${todas.filter(x => x.g).length} de ${todas.length} partidos`, `En ${ps.length} jornadas, con ${js.length} jugadores distintos.`],
    ['El líder del ranking interno', nombre(lider.clave), `${lider.puntos} puntos en ${plural(lider.pj, 'partido', 'partidos')}.`],
    ['La pareja que mejor funciona', duo.k.split('|').map(nombre).join(' y '), `${plural(duo.pg, 'victoria', 'victorias')} en ${plural(duo.pj, 'partido', 'partidos')}.`],
    invicto && ['Todavía no sabe lo que es perder', nombre(invicto.clave), `${invicto.pg} de ${invicto.pj}.`],
    golpe?.d > 0 && ['La sorpresa', pareja(golpe.x[golpe.l]), `Ganaron a una pareja con ${golpe.d} puntos FMP más, en la jornada ${golpe.p.jornada}.`],
    paliza && ['La victoria más cómoda', m.marcadorSets(paliza.x, paliza.l), `${pareja(paliza.x[paliza.l])}, en la jornada ${paliza.p.jornada}.`],
    tres.length && ['Al tercer set', `${tres.filter(x => x.g).length} de ${tres.length} ganados`, 'Cuando la cosa se alarga.'],
    fijo && ['El que nunca falla', nombre(fijo.clave), `Ha jugado ${fijo.pj} de ${ps.length} jornadas.`],
    ['Jugadores de la jornada', Object.keys(mvps).map(nombre).join(', ') || 'Ninguno aún', 'Uno por jornada con alguna victoria.']
  ];
}
function wrappedJugador(j) {
  const r = m.ranking(liga, YO), i = r.findIndex(x => x.clave === j.clave), f = r[i], h = j.historial;
  const mejor = [...f.detalle].sort((a, b) => b.puntos - a.puntos)[0];
  const [c, x] = Object.entries(j.companeros).sort((a, b) => b[1].pg - a[1].pg || b[1].pj - a[1].pj)[0];
  const mvp = m.partidosDe(liga, YO).filter(p => p.parejas?.length && m.jugadorJornada(p, YO)?.clave === j.clave).length;
  return [
    [`${nombre(j.clave)} ha ganado`, `${j.pg} de ${j.pj}`, `${j.favor} juegos a favor y ${j.contra} en contra.`],
    ['Puesto en el ranking interno', `${i + 1}.º`, `Con ${f.puntos} puntos.`],
    x.pg > 0 && ['Se entiende con', nombre(c), `${plural(x.pg, 'victoria', 'victorias')} en ${plural(x.pj, 'partido', 'partidos')} juntos.`],
    mejor.gana && ['Su mejor noche', `Jornada ${mejor.jornada}`, `Ganó ${mejor.sets} con ${nombre(mejor.companero)} y sumó ${mejor.puntos} puntos.`],
    mvp > 0 && ['Jugador de la jornada', plural(mvp, 'vez', 'veces'), 'Y las que quedan.'],
    h.some(z => z.nsets === 3) && ['Al tercer set', `${h.filter(z => z.nsets === 3 && z.gana).length} de ${h.filter(z => z.nsets === 3).length}`, 'Partidos largos ganados.']
  ];
}

// ---------- Navegación y acciones ----------
const vistas = { inicio, alineacion, equipo: vistaEquipo, rival: vistaRival, liga: vistaLiga, wrapped: vistaWrapped };
function pintar(cambio = false) {
  const ruta = vistas[location.hash.slice(1)] ? location.hash.slice(1) : 'inicio';
  const activo = document.activeElement, foco = !cambio && vista.contains(activo) ? selectorDe(activo) : null;
  vista.innerHTML = vistas[ruta]();
  for (const a of document.querySelectorAll('nav a')) a.hash === `#${ruta}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  if (cambio) { scrollTo(0, 0); vista.focus({ preventScroll: true }); } else if (foco) vista.querySelector(foco)?.focus({ preventScroll: true });
}
function selectorDe(e) {
  if (e.id) return `#${CSS.escape(e.id)}`;
  const d = Object.entries(e.dataset); return d.length ? d.map(([k, v]) => `[data-${k}="${CSS.escape(v)}"]`).join('') : null;
}
const avisar = t => { const a = document.getElementById('aviso'); if (a) a.textContent = t; };

vista.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.tab) { pestana = d.tab; pintar(); }
  else if ('ficha' in d) { abierto = d.ficha || null; pintar(); document.getElementById('ficha')?.scrollIntoView({ block: 'center' }); }
  else if (d.fuera) {
    const f = borrador.fuera, i = f.indexOf(d.fuera); i < 0 ? f.push(d.fuera) : f.splice(i, 1);
    if (!borrador.parejas || i >= 0 || borrador.parejas.flat().includes(d.fuera)) rehacer();
    pintar();
  } else if (d.ac === 'guardar') {
    const { jornada, fuera, repartir, parejas } = borrador;
    const pin = document.getElementById('pin')?.value;
    if (pin === '') { avisar('Escribe el PIN de capitán.'); return; }
    b.disabled = true; avisar('Guardando…');
    const res = await almacen.guardar(jornada, { fuera, repartir, parejas }, pin);
    if (res === 'ok') { borrador.guardada = true; borrador.cuando = new Date().toISOString(); pintar(); avisar(almacen.compartido() ? 'Guardada. Ya la ve todo el equipo.' : 'Guardada en este dispositivo.'); }
    else { b.disabled = false; avisar({ clave: 'Ese PIN no es correcto.', bloqueado: 'Demasiados intentos. Prueba dentro de 15 minutos.' }[res] ?? 'No se ha podido guardar. Prueba otra vez.'); }
  } else if (d.ac === 'reset') { borrador.fuera = []; borrador.repartir = false; rehacer(); pintar(); }
  else if (d.ac === 'copiar') {
    const p = m.siguiente(liga, YO), plano = s => { const t = document.createElement('textarea'); t.innerHTML = s; return t.value; };
    const txt = plano(`Jornada ${p.jornada}, ${fecha(p.fecha)}\n${equipo(p.local)} contra ${equipo(p.visita)}\n\n${borrador.parejas.map((x, i) => `${i + 1}. ${pareja(x)}`).join('\n')}`);
    try { await navigator.clipboard.writeText(txt); avisar('Copiada.'); } catch { avisar('No se ha podido copiar.'); }
  }
});
vista.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'rivalSel') { rivalSel = t.value; pintar(); }
  else if (t.id === 'wrapSel') { wrapSel = t.value; pintar(); }
  else if (t.id === 'repartir') { borrador.repartir = t.checked; rehacer(); pintar(); }
  else if (t.dataset.i) {
    // Si el elegido ya estaba en otra pareja, se intercambian.
    const ps = borrador.parejas.map(p => [...p]), { i, k } = t.dataset, antes = ps[i][k];
    ps.forEach((p, a) => p.forEach((c, b) => { if (c === t.value) ps[a][b] = antes; }));
    ps[i][k] = t.value; borrador.parejas = ps; borrador.guardada = false; pintar();
  }
});
addEventListener('hashchange', () => { if (liga) pintar(true); });

// ---------- Entrada ----------
const pie = document.getElementById('pie');
function pedirClave(aviso = '') {
  document.body.classList.add('fuera');
  pie.textContent = '';
  vista.innerHTML = `<form class="caja entrada" id="entrada"><h1>Solo para el equipo</h1><p>Escribe la clave del equipo. Se recordará en este dispositivo.</p>
    <label for="clave">Clave del equipo</label><input id="clave" type="password" autocomplete="current-password" required maxlength="70">
    <button class="boton fuerte">Entrar</button><p class="mal" role="alert">${aviso}</p></form>`;
  const f = document.getElementById('entrada');
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const b = f.querySelector('button'); b.disabled = true; f.querySelector('[role=alert]').textContent = '';
    await entrar(f.querySelector('input').value.trim());
  });
  f.querySelector('input').focus();
}
async function entrar(clave) {
  let r;
  try { r = await almacen.entrar(clave); } catch (e) {
    console.error(e);
    if (almacen.compartido()) pedirClave('No se ha podido conectar. Prueba otra vez.');
    else vista.innerHTML = '<p>La web todavía no está conectada a sus datos.</p>';
    return;
  }
  if (r.estado !== 'ok') return pedirClave(r.estado === 'bloqueado' ? 'Demasiados intentos. Prueba dentro de 15 minutos.' : 'Esa clave no es correcta.');
  if (!r.liga || !r.informes) return pedirClave('La clave es correcta, pero todavía no hay datos cargados.');
  ({ liga, informes, apodos } = r);
  YO = cfg.idEquipo; niveles = m.ajustarNiveles(liga); stats = m.estadisticas(liga, YO);
  document.body.classList.remove('fuera');
  pie.innerHTML = `<p>Datos de la Federación Madrileña de Pádel leídos el ${fecha(liga.leido)}. Puntos FMP a ${esc(liga.puntosA)}. Web del equipo, no oficial.</p>${almacen.compartido() ? '<p><button class="boton" id="salir">Salir en este dispositivo</button></p>' : ''}`;
  pintar();
}
pie.addEventListener('click', e => { if (e.target.id === 'salir') { almacen.salir(); location.reload(); } });

try {
  cfg = await cargar('config.json');
  tema.aplicar(cfg);
  almacen.configurar(cfg);
  if (almacen.compartido() && !almacen.claveGuardada()) pedirClave(); else await entrar(almacen.claveGuardada());
} catch (e) {
  console.error(e);
  vista.innerHTML = '<p>No se ha podido abrir la web. Prueba a recargar la página.</p>';
}

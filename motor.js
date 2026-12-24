// Cálculos de Padel Winner. Lo usan tanto la web como la actualización semanal.

const sigma = x => 1 / (1 + Math.exp(-x));
const suma = a => a.reduce((s, x) => s + x, 0);
export const otro = lado => (lado === 'local' ? 'visita' : 'local');
export const puntosPareja = ps => suma(ps.map(p => p.puntos ?? 0));

export const jugados = liga => liga.partidos.filter(p => p.parejas?.length);
export const partidosDe = (liga, id) => liga.partidos
  .filter(p => p.local === id || p.visita === id).sort((a, b) => a.jornada - b.jornada);
export const ladoDe = (p, id) => (p.local === id ? 'local' : 'visita');
export const rivalDe = (p, id) => p[otro(ladoDe(p, id))];
export const siguiente = (liga, id) => partidosDe(liga, id).find(p => !p.marcador);
export const ultimaJugada = (liga, id) => partidosDe(liga, id).filter(p => p.parejas?.length).at(-1);

export function juegos(pareja, lado) {
  const i = lado === 'local' ? 0 : 1;
  return { favor: suma(pareja.sets.map(s => s[i])), contra: suma(pareja.sets.map(s => s[1 - i])) };
}
export const gano = (pareja, lado) => pareja.gana === (lado === 'local' ? 0 : 1);
export const marcadorSets = (pareja, lado) => pareja.sets
  .map(s => (lado === 'local' ? s : [s[1], s[0]]).join('-')).join(', ');

// ---------- Nivel de cada jugador ----------
// Regresión logística sobre todos los partidos del grupo: el nivel parte de los puntos FMP
// y se corrige según a quién ha ganado o con quién ha perdido cada uno.
export function ajustarNiveles(liga, { sin = null, freno = 2 } = {}) {
  const partidos = [];
  for (const p of jugados(liga)) {
    if (p.jornada === sin) continue;
    for (const x of p.parejas) if (x.gana !== null) partidos.push([
      x.local.map(j => [`${p.local}/${j.clave}`, (j.puntos ?? 0) / 100]),
      x.visita.map(j => [`${p.visita}/${j.clave}`, (j.puntos ?? 0) / 100]), x.gana === 0 ? 1 : 0]);
  }
  const extra = new Map();
  let peso = 0.4, casa = 0;
  const n = partidos.length || 1;
  for (let it = 0; it < 400; it++) {
    const grad = new Map(); let gp = 0, gc = 0;
    for (const [a, b, y] of partidos) {
      const dif = suma(a.map(j => j[1])) - suma(b.map(j => j[1]));
      const z = casa + peso * dif + suma(a.map(j => extra.get(j[0]) ?? 0)) - suma(b.map(j => extra.get(j[0]) ?? 0));
      const e = y - sigma(z);
      gp += e * dif; gc += e;
      for (const j of a) grad.set(j[0], (grad.get(j[0]) ?? 0) + e);
      for (const j of b) grad.set(j[0], (grad.get(j[0]) ?? 0) - e);
    }
    peso += (gp / n) * 0.3; casa += (gc / n) * 0.3;
    for (const [k, g] of grad) extra.set(k, (extra.get(k) ?? 0) + 0.1 * (g - freno * (extra.get(k) ?? 0)));
  }
  // Prediciendo cada jornada solo con las anteriores, el modelo salía demasiado seguro de sí mismo;
  // con este factor las probabilidades se ajustan mejor a lo que pasó.
  const prudencia = 0.6;
  return {
    casa: prudencia * casa,
    de: (equipo, clave, puntos) => prudencia * (peso * (puntos ?? 0) / 100 + (extra.get(`${equipo}/${clave}`) ?? 0))
  };
}

// ---------- Estadísticas ----------
export function estadisticas(liga, id) {
  const m = new Map(liga.equipos[id].jugadores.map(j => [j.clave, { ...j, historial: [] }]));
  for (const p of partidosDe(liga, id)) for (const x of p.parejas ?? []) {
    const lado = ladoDe(p, id);
    x[lado].forEach((j, i) => {
      // Cedidos de otro equipo del club: no están en la plantilla, pero han jugado.
      if (!m.has(j.clave)) m.set(j.clave, { clave: j.clave, nombre: j.clave, puntos: j.puntos, cedido: true, historial: [] });
      m.get(j.clave).historial.push({
        jornada: p.jornada, fecha: p.fecha, rival: rivalDe(p, id), companero: x[lado][1 - i].clave,
        rivales: x[otro(lado)].map(r => r.clave), gana: gano(x, lado), sets: marcadorSets(x, lado),
        nsets: x.sets.length, ...juegos(x, lado)
      });
    });
  }
  return [...m.values()].map(j => {
    const h = j.historial, pg = h.filter(x => x.gana).length;
    const comp = {};
    for (const x of h) { const c = (comp[x.companero] ??= { pj: 0, pg: 0 }); c.pj++; if (x.gana) c.pg++; }
    let racha = 0;
    for (const x of [...h].reverse()) { if (x.gana !== h.at(-1).gana) break; racha += x.gana ? 1 : -1; }
    return { ...j, pj: h.length, pg, pp: h.length - pg, favor: suma(h.map(x => x.favor)), contra: suma(h.map(x => x.contra)), racha, companeros: comp };
  });
}

// ---------- Ranking interno ----------
// Ganar: de +10 (con el mejor de la noche) a +20 (con el peor).
// Perder: de -5 (con el peor) a -15 (con el mejor).
export function puntosRanking(gana, posicion) {
  return gana ? Math.round(10 + 10 * (1 - posicion)) : -Math.round(5 + 10 * posicion);
}
export function jornadaRanking(partido, id) {
  const lado = ladoDe(partido, id);
  const conv = partido.parejas.flatMap(x => x[lado]);
  // Posición del compañero entre los convocados: 0 = el que menos puntos FMP tenía, 1 = el que más.
  const posicion = j => {
    const resto = conv.filter(c => c.clave !== j.clave);
    if (!resto.length) return 0.5;
    return suma(resto.map(c => ((c.puntos ?? 0) < (j.puntos ?? 0) ? 1 : (c.puntos ?? 0) === (j.puntos ?? 0) ? 0.5 : 0))) / resto.length;
  };
  return partido.parejas.flatMap(x => x[lado].map((j, i) => {
    const comp = x[lado][1 - i], g = gano(x, lado), js = juegos(x, lado);
    const pos = posicion(comp), pts = puntosRanking(g, pos);
    const sorpresa = g && puntosPareja(x[otro(lado)]) > puntosPareja(x[lado]);
    return { clave: j.clave, companero: comp.clave, posicion: pos, gana: g, puntos: pts, sorpresa,
      sets: marcadorSets(x, lado), dif: js.favor - js.contra, mvp: g ? pts + js.favor - js.contra + (sorpresa ? 5 : 0) : null };
  }));
}
export function ranking(liga, id) {
  const m = new Map(liga.equipos[id].jugadores.map(j => [j.clave, { clave: j.clave, puntos: 0, pj: 0, detalle: [] }]));
  for (const p of partidosDe(liga, id)) if (p.parejas?.length) for (const r of jornadaRanking(p, id)) {
    const f = m.get(r.clave) ?? { clave: r.clave, puntos: 0, pj: 0, detalle: [] };
    f.puntos += r.puntos; f.pj++; f.detalle.push({ jornada: p.jornada, ...r });
    m.set(r.clave, f);
  }
  return [...m.values()].sort((a, b) => (b.pj > 0) - (a.pj > 0) || b.puntos - a.puntos || a.pj - b.pj);
}
// Jugador de la jornada: puntos del ranking + juegos de diferencia + 5 si la pareja rival tenía más puntos FMP.
export function jugadorJornada(partido, id) {
  return jornadaRanking(partido, id).filter(r => r.gana).sort((a, b) => b.mvp - a.mvp || b.puntos - a.puntos)[0] ?? null;
}

// ---------- Rivales ----------
export function analizarRival(liga, niveles, id) {
  const js = estadisticas(liga, id).map(j => ({ ...j, nivel: niveles.de(id, j.clave, j.puntos) }));
  const parejas = {}, posiciones = [[], [], [], [], []];
  const jugadosRival = partidosDe(liga, id).filter(p => p.parejas?.length);
  for (const p of jugadosRival) {
    const lado = ladoDe(p, id);
    for (const x of p.parejas) {
      const cl = x[lado].map(j => j.clave).sort().join(' + ');
      const q = (parejas[cl] ??= { pareja: cl, pj: 0, pg: 0 });
      q.pj++; if (gano(x, lado)) q.pg++;
    }
    [...p.parejas].sort((a, b) => puntosPareja(b[lado]) - puntosPareja(a[lado])).forEach((x, i) => posiciones[i]?.push({
      nivel: suma(x[lado].map(j => niveles.de(id, j.clave, j.puntos))), puntos: puntosPareja(x[lado]), gana: gano(x, lado) }));
  }
  const media = a => (a.length ? suma(a) / a.length : 0);
  return {
    jugadores: js, parejas: Object.values(parejas).sort((a, b) => b.pj - a.pj || b.pg - a.pg),
    porPuesto: posiciones.map(q => ({ nivel: media(q.map(x => x.nivel)), puntos: Math.round(media(q.map(x => x.puntos))), pj: q.length, pg: q.filter(x => x.gana).length }))
  };
}

// ---------- Alineación ----------
// Evalúa 5 parejas ordenadas por puntos FMP (como exige la normativa) contra el nivel habitual del rival en cada puesto.
export function evaluar(liga, niveles, id, parejas, rival, enCasa) {
  const plantilla = new Map(estadisticas(liga, id).map(j => [j.clave, j]));
  const puestos = analizarRival(liga, niveles, rival).porPuesto;
  return evaluarCon(plantilla, puestos, niveles, id, parejas, enCasa);
}
function evaluarCon(plantilla, puestos, niveles, id, parejas, enCasa) {
  const casa = enCasa ? niveles.casa : -niveles.casa;
  return parejas.map(([a, b]) => {
    const A = plantilla.get(a), B = plantilla.get(b);
    const juntos = A.companeros[b] ?? { pj: 0, pg: 0 };
    const quimica = 0.25 * (2 * juntos.pg - juntos.pj) / (juntos.pj + 2);
    return { pareja: [a, b], puntos: A.puntos + B.puntos, juntos,
      nivel: niveles.de(id, a, A.puntos) + niveles.de(id, b, B.puntos) + quimica };
  }).sort((x, y) => y.puntos - x.puntos).map((x, i) => ({ ...x, prob: sigma(x.nivel - (puestos[i]?.nivel ?? 0) + casa) }));
}

export function proponer(liga, niveles, id, partido, { fuera = [], repartir = false } = {}) {
  const lado = ladoDe(partido, id), rival = rivalDe(partido, id);
  const plantilla = new Map(estadisticas(liga, id).filter(j => !j.cedido).map(j => [j.clave, j]));
  const puestos = analizarRival(liga, niveles, rival).porPuesto;
  const disp = [...plantilla.values()].filter(j => !fuera.includes(j.clave))
    .sort((a, b) => niveles.de(id, b.clave, b.puntos) - niveles.de(id, a.clave, a.puntos)).map(j => j.clave);
  if (disp.length < 10) return null;
  const maxPj = Math.max(1, ...[...plantilla.values()].map(j => j.pj));
  const evalua = ps => evaluarCon(plantilla, puestos, niveles, id, ps, lado === 'local');
  const aParejas = l => [0, 2, 4, 6, 8].map(i => [l[i], l[i + 1]]);
  const valor = l => suma(evalua(aParejas(l)).map(x => x.prob))
    + (repartir ? 0.12 * suma(l.slice(0, 10).map(c => 1 - plantilla.get(c).pj / maxPj)) : 0);
  // Búsqueda local desde varios arranques: intercambia dos jugadores (titulares o suplentes) mientras mejore.
  let mejor = null, mejorV = -1;
  for (let ini = 0; ini < 4; ini++) {
    const l = [...disp];
    if (ini) { const t = l.slice(0, 10); for (let i = 0; i < 10; i++) l[i] = t[(i * [1, 3, 7, 9][ini] + ini) % 10]; }
    let v = valor(l), sigue = true;
    while (sigue) {
      sigue = false;
      for (let i = 0; i < 10; i++) for (let k = i + 1; k < l.length; k++) {
        [l[i], l[k]] = [l[k], l[i]];
        const w = valor(l);
        if (w > v + 1e-9) { v = w; sigue = true; } else [l[i], l[k]] = [l[k], l[i]];
      }
    }
    if (v > mejorV) { mejorV = v; mejor = l.slice(0, 10); }
  }
  return evalua(aParejas(mejor));
}
export function probVictoria(ps) {
  let d = [1];
  for (const p of ps) { const n = Array(d.length + 1).fill(0); d.forEach((q, i) => { n[i] += q * (1 - p); n[i + 1] += q * p; }); d = n; }
  return suma(d.slice(Math.floor(ps.length / 2) + 1));
}

// ---------- Permanencia ----------
// Simula lo que queda de liga. La fuerza de cada equipo sale de sus parejas ganadas y perdidas según el rival.
export function simular(liga, { descenso, ascenso, veces = 5000 }) {
  const ids = Object.keys(liga.equipos), f = Object.fromEntries(ids.map(i => [i, 0]));
  const hechos = liga.partidos.filter(p => p.marcador), quedan = liga.partidos.filter(p => !p.marcador);
  let casa = 0;
  for (let it = 0; it < 1500; it++) {
    const g = Object.fromEntries(ids.map(i => [i, -1.5 * f[i]])); let gc = -casa;
    for (const p of hechos) {
      const n = p.marcador[0] + p.marcador[1], e = p.marcador[0] - n * sigma(casa + f[p.local] - f[p.visita]);
      g[p.local] += e; g[p.visita] -= e; gc += e;
    }
    for (const i of ids) f[i] += 0.02 * g[i];
    casa += 0.01 * gc;
  }
  const margen = Object.fromEntries(ids.map(i => [i, 1 / Math.sqrt(1.5 + 1.1 * hechos.filter(p => p.local === i || p.visita === i).length)]));
  let s = 20261019; // semilla fija: con los mismos datos sale siempre lo mismo
  const azar = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const base = Object.fromEntries(liga.clasificacion.map(c => [c.id, c.total]));
  const r = Object.fromEntries(ids.map(i => [i, { baja: 0, sube: 0, puntos: 0, pos: 0 }]));
  const corte = [];
  const normal = sd => sd * 1.41 * (azar() + azar() + azar() + azar() + azar() + azar() - 3);
  for (let v = 0; v < veces; v++) {
    const pts = { ...base };
    // Con pocas jornadas la fuerza de cada equipo se conoce mal: en cada simulación varía dentro de su margen.
    const h = Object.fromEntries(ids.map(i => [i, f[i] + normal(margen[i])]));
    for (const p of quedan) {
      const ruido = (azar() + azar() + azar() - 1.5) * 1.6; // quién puede jugar cada lunes también cuenta
      const pr = sigma(casa + h[p.local] - h[p.visita] + ruido);
      let l = 0; for (let k = 0; k < 5; k++) if (azar() < pr) l++;
      pts[p.local] += l; pts[p.visita] += 5 - l;
    }
    const orden = ids.map(i => [i, pts[i] + azar() * 0.5]).sort((a, b) => b[1] - a[1]);
    orden.forEach(([i], k) => { const x = r[i]; x.puntos += pts[i]; x.pos += k + 1; if (k >= ids.length - descenso) x.baja++; if (k < ascenso) x.sube++; });
    corte.push(pts[orden[ids.length - descenso][0]]); // puntos del primero que baja
  }
  corte.sort((a, b) => a - b);
  for (const i of ids) { const x = r[i]; x.baja /= veces; x.sube /= veces; x.puntos /= veces; x.pos /= veces; }
  // Con más puntos que el primer descendido en el 90 % de las simulaciones se puede dar por hecha la permanencia.
  return { equipos: r, objetivo: corte[Math.floor(veces * 0.9)] + 1 };
}

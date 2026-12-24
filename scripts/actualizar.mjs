// Actualización semanal: lee la FMP, quita apellidos y guarda la liga y los informes.
// Con SUPABASE_SECRET van a la base de datos privada; sin ella, a la carpeta datos/ (que no se sube a GitHub).
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import * as fmp from './fmp.mjs';
import { crearNombres } from './nombres.mjs';
import * as m from '../motor.js';

const raiz = new URL('../', import.meta.url);
const json = async (f, def) => { try { return JSON.parse(await readFile(new URL(f, raiz))); } catch (e) { if (e.code === 'ENOENT') return def; throw e; } };
const cfg = await json('config.json');
const q = `idCategoria=${cfg.idCategoria}`;

const secreta = process.env.SUPABASE_SECRET?.trim();
if (process.env.CI && !(secreta && cfg.supabase.url)) throw new Error('Falta la URL de Supabase en config.json o el secreto SUPABASE_SECRET');
if (secreta?.startsWith('sb_publishable_')) throw new Error('SUPABASE_SECRET contiene la clave publicable; tiene que ser la secreta (sb_secret_…)');
if (secreta && !/^(sb_secret_|eyJ)/.test(secreta)) throw new Error('SUPABASE_SECRET no parece una clave secreta de Supabase (sb_secret_…)');
async function tabla(ruta, opciones = {}) {
  const r = await fetch(`${cfg.supabase.url}/rest/v1/datos${ruta}`, { ...opciones, signal: AbortSignal.timeout(30000), headers: {
    apikey: secreta, ...(secreta.startsWith('eyJ') && { Authorization: `Bearer ${secreta}` }),
    'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' } });
  if (!r.ok) {
    const { code = '', message = '' } = await r.json().catch(() => ({}));
    throw new Error(`Supabase ha respondido ${r.status} ${code} ${message}`);
  }
  return r;
}
const leerDato = async (id, def) => (secreta ? (await (await tabla(`?id=eq.${id}&select=contenido`)).json())[0]?.contenido ?? def : json(`datos/${id}.json`, def));
const anterior = await leerDato('liga', null);
// Mejor no publicar nada que publicar datos a medias.
const exigir = (ok, msg) => { if (!ok) throw new Error(`Lectura descartada: ${msg}`); };

// 1. Calendario completo
const rutaCal = `ligas_calendario.aspx?${q}`;
const division = await fmp.abrirDivision(rutaCal, cfg.grupo);
const total = fmp.numeroJornadas(division);
exigir(total > 0, 'no hay jornadas');
const partidos = [];
for (let j = 1; j <= total; j++) {
  const ps = fmp.leerCalendario(await fmp.abrirJornada(rutaCal, cfg.grupo, j, division));
  exigir(ps.length > 0, `jornada ${j} vacía`);
  partidos.push(...ps.map(p => ({ jornada: j, ...p })));
}
const nombresEquipo = Object.fromEntries(partidos.flatMap(p => [[p.local, p.nombreLocal], [p.visita, p.nombreVisita]]));
exigir(nombresEquipo[cfg.idEquipo], 'nuestro equipo no está en la división');

// 2. Plantillas. Los apellidos solo existen en memoria: a los ficheros va el nombre y una inicial.
const equipos = {}, nombres = {};
let puntosA = null;
for (const [id, nombre] of Object.entries(nombresEquipo)) {
  const e = fmp.leerEquipo(await fmp.pedir(`ligas_verEquipos.aspx?${q}&idEquipo=${id}`));
  exigir(e.jugadores.length > 0, `plantilla vacía de ${nombre}`);
  puntosA ??= e.actualizado;
  nombres[id] = crearNombres(e.jugadores);
  equipos[id] = { nombre, jugadores: e.jugadores.map((j, i) => ({ clave: nombres[id].claves[i], puntos: j.puntos })) };
}

// 3. Actas
for (const p of partidos) {
  delete p.nombreLocal; delete p.nombreVisita;
  if (!p.acta) continue;
  const acta = fmp.leerActa(await fmp.pedir(`ligas_detalleResultadoT3.aspx?${q}&idResultado=${p.acta}`));
  p.fecha = acta.fecha;
  p.parejas = acta.parejas.map(x => ({
    ...x,
    local: x.local.map(j => ({ clave: nombres[p.local].buscar(j.nombre), puntos: j.puntos })),
    visita: x.visita.map(j => ({ clave: nombres[p.visita].buscar(j.nombre), puntos: j.puntos }))
  }));
}

// 4. Clasificación
const porNombre = Object.fromEntries(Object.entries(nombresEquipo).map(([id, n]) => [n, id]));
const clasificacion = fmp.leerClasificacion(await fmp.abrirDivision(`ligas_clasificacion.aspx?${q}`, cfg.grupo))
  .map(({ equipo, ...c }) => ({ id: porNombre[equipo], ...c }));
exigir(clasificacion.length === Object.keys(equipos).length && clasificacion.every(c => c.id), 'clasificación incompleta');

const hechos = ps => ps.filter(p => p.marcador).length;
exigir(!anterior || hechos(partidos) >= hechos(anterior.partidos), 'hay menos resultados que la semana pasada');

const liga = { leido: new Date().toISOString(), puntosA, division: cfg.division, temporada: cfg.temporada, equipos, clasificacion, partidos };

// 5. Informes: cada propuesta queda guardada tal como se hizo antes de jugar.
const informes = await leerDato('informes', { propuestas: {} });
const niveles = m.ajustarNiveles(liga), prox = m.siguiente(liga, cfg.idEquipo);
if (prox) {
  const parejas = m.proponer(liga, niveles, cfg.idEquipo, prox);
  if (parejas) informes.propuestas[prox.jornada] = {
    rival: m.rivalDe(prox, cfg.idEquipo), fecha: prox.fecha,
    parejas: parejas.map(x => ({ pareja: x.pareja, puntos: x.puntos, prob: +x.prob.toFixed(3) }))
  };
}
const sim = m.simular(liga, { descenso: cfg.plazasDescenso, ascenso: cfg.plazasAscenso });
informes.permanencia = { objetivo: sim.objetivo, equipos: Object.fromEntries(Object.entries(sim.equipos)
  .map(([id, x]) => [id, { baja: +x.baja.toFixed(3), sube: +x.sube.toFixed(3), puntos: +x.puntos.toFixed(1) }])) };
const hastaJornada = m.ultimaJugada(liga, cfg.idEquipo)?.jornada ?? 0;
informes.evolucion = { ...informes.evolucion, [hastaJornada]: { pos: clasificacion.find(c => c.id === cfg.idEquipo).pos, baja: informes.permanencia.equipos[cfg.idEquipo].baja } };

if (secreta) {
  const actualizado = new Date().toISOString();
  await tabla('', { method: 'POST', body: JSON.stringify([{ id: 'liga', contenido: liga, actualizado }, { id: 'informes', contenido: informes, actualizado }]) });
} else {
  await mkdir(new URL('datos/', raiz), { recursive: true });
  await writeFile(new URL('datos/liga.json', raiz), JSON.stringify(liga));
  await writeFile(new URL('datos/informes.json', raiz), JSON.stringify(informes));
}
console.log(`${hechos(partidos)} resultados, ${Object.keys(equipos).length} equipos, puntos a ${puntosA}`);

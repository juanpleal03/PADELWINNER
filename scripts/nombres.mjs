// Convierte nombres completos en nombre + inicial ("Javier G."), sin repetidos dentro del equipo.
const limpio = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const titulo = s => s.trim().replace(/dd/gi, 'd').replace(/\s+/g, ' ').toLowerCase().replace(/(^|[\s-])\p{L}/gu, l => l.toUpperCase());
const inicial = s => (s.trim()[0] ?? '').toUpperCase();

export function crearNombres(jugadores) {
  const corta = jugadores.map(j => `${titulo(j.nombre)} ${inicial(j.ap1)}.`);
  const larga = jugadores.map((j, i) => `${corta[i]}${inicial(j.ap2)}.`);
  const veces = (l, x) => l.filter(y => y === x).length;
  const claves = jugadores.map((_, i) => {
    if (veces(corta, corta[i]) === 1) return corta[i];
    if (veces(larga, larga[i]) === 1) return larga[i];
    return `${larga[i]} ${larga.slice(0, i + 1).filter(x => x === larga[i]).length}`;
  });
  const indice = new Map(jugadores.map((j, i) => [limpio(`${j.nombre} ${j.ap1} ${j.ap2}`), claves[i]]));
  return {
    claves,
    // Quien no está en la plantilla (un cedido) se queda en primer nombre + inicial, para no publicar apellidos.
    buscar(completo) {
      const c = indice.get(limpio(completo));
      if (c) return c;
      const t = completo.trim().split(/\s+/);
      return t[0] ? `${titulo(t[0])} ${inicial(t.at(-2) ?? '')}. *` : 'Sin jugador';
    }
  };
}

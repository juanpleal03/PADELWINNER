// Colores y escudo del equipo, a partir de config.json. Los textos se ajustan solos para que siempre se lean.
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const hex = c => '#' + c.map(x => Math.round(x).toString(16).padStart(2, '0')).join('');
const mezcla = (a, b, t) => hex(rgb(a).map((x, i) => x + (rgb(b)[i] - x) * t));
const luz = h => { const [r, g, b] = rgb(h).map(x => ((x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contraste = (a, b) => { const [x, y] = [luz(a), luz(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const encima = f => (contraste(f, '#ffffff') >= 4.5 ? '#ffffff' : '#10151c');
function legible(color, fondo, hacia) {
  let c = color;
  for (let t = 0.1; contraste(c, fondo) < 4.6 && t <= 1; t += 0.1) c = mezcla(color, hacia, t);
  return c;
}
export function variables({ principal, acento }) {
  const cabecera = mezcla(principal, '#000000', 0.22), sobre = encima(principal), sobreCab = encima(cabecera);
  return {
    '--pista': principal, '--sobre-pista': sobre, '--pista-suave': legible(mezcla(sobre, principal, 0.2), principal, sobre),
    '--pista-osc': cabecera, '--sobre-osc': sobreCab, '--osc-suave': legible(mezcla(sobreCab, cabecera, 0.2), cabecera, sobreCab),
    '--bola': acento, '--sobre-bola': encima(acento),
    '--enlace-claro': legible(principal, '#ffffff', '#000000'), '--enlace-oscuro': legible(principal, '#172130', '#ffffff')
  };
}
export function aplicar({ colores, escudo }) {
  const v = variables(colores);
  for (const [k, x] of Object.entries(v)) document.documentElement.style.setProperty(k, x);
  document.querySelector('meta[name=theme-color]').content = v['--pista-osc'];
  if (escudo) for (const e of document.querySelectorAll('.marca img, link[rel=icon]')) { e.removeAttribute('type'); e[e.tagName === 'IMG' ? 'src' : 'href'] = escudo; }
}

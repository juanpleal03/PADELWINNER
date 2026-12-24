# Padel Winner

Web privada del equipo. Aquí solo está el código: los datos se guardan en Supabase y la web los pide con la clave del equipo.

- `supabase.sql` crea la base de datos, la clave del equipo y el PIN de capitán. Las claves se escriben en Supabase, nunca aquí.
- `scripts/actualizar.mjs` lee fmpadel.com y guarda los datos sin apellidos. `.github/workflows/web.yml` lo ejecuta los miércoles, viernes y domingos.
- `motor.js` tiene los cálculos: niveles, ranking, alineación y permanencia.
- `config.json` tiene los ajustes. La clave de Supabase que lleva es la pública.
- Los colores y el escudo del equipo se cambian en `config.json` (`colores` y `escudo`).
- Los apodos se ponen en Supabase, en la tabla `apodos`.

## En VS Code

Clona el repositorio y abre la carpeta. Con Node 22 o posterior, `npm test` pasa las pruebas.
Para trabajar con datos en tu ordenador, vacía `url` en `config.json` sin subir el cambio, ejecuta `npm run actualizar` y abre `index.html` con Live Server.

-- Base de datos privada de Padel Winner. Se ejecuta en Supabase > SQL Editor.
-- Antes de ejecutarlo, cambia las dos claves de las últimas líneas:
--   PON-AQUI-LA-CLAVE-DEL-EQUIPO  la que usaréis todos para entrar en la web (mínimo 8 caracteres)
--   PON-AQUI-EL-PIN-DE-CAPITAN    la que hace falta para aceptar alineaciones (mínimo 6)
-- No las guardes en GitHub ni las mandes a Claude. Para cambiarlas, ejecuta otra vez todo el fichero.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.datos (id text primary key, contenido jsonb not null, actualizado timestamptz not null default now());
-- Para poner apodos: Table Editor > apodos. En «jugador», el nombre tal como sale en la web con su inicial, p. ej. «Ana P.».
create table if not exists public.apodos (jugador text primary key, apodo text not null check (length(apodo) between 1 and 30));
create table if not exists public.alineaciones (
  temporada text not null, jornada int not null check (jornada between 1 and 60),
  datos jsonb not null, guardada timestamptz not null default now(), primary key (temporada, jornada));

-- Nadie lee ni escribe las tablas desde la web: solo las funciones de abajo, que piden clave,
-- y la actualización semanal, que usa la clave secreta del proyecto.
alter table public.datos enable row level security;
alter table public.apodos enable row level security;
alter table public.alineaciones enable row level security;
revoke all on public.datos, public.apodos, public.alineaciones from anon, authenticated;
grant select, insert, update on public.datos to service_role;

create schema if not exists privado;
revoke all on schema privado from public;
create table if not exists privado.claves (rol text primary key check (rol in ('equipo', 'capitan')), cifrada text not null);
create table if not exists privado.fallos (rol text not null, momento timestamptz not null default now());

create or replace function privado.comprobar(p_rol text, p_clave text, p_maximo int)
returns text language plpgsql set search_path = '' as $$
begin
  -- De uno en uno, para que no se puedan probar muchas claves a la vez.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('padelwinner-' || p_rol));
  delete from privado.fallos where momento < now() - interval '15 minutes';
  if (select count(*) from privado.fallos where rol = p_rol) >= p_maximo then return 'bloqueado'; end if;
  if exists (select 1 from privado.claves where rol = p_rol and cifrada = extensions.crypt(coalesce(p_clave, ''), cifrada)) then
    return 'ok';
  end if;
  insert into privado.fallos (rol) values (p_rol);
  return 'clave';
end $$;

create or replace function public.entrar(p_clave text, p_temporada text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_estado text := privado.comprobar('equipo', p_clave, 30);
begin
  if v_estado <> 'ok' then return jsonb_build_object('estado', v_estado); end if;
  return jsonb_build_object('estado', 'ok',
    'liga', (select contenido from public.datos where id = 'liga'),
    'informes', (select contenido from public.datos where id = 'informes'),
    'apodos', (select coalesce(jsonb_object_agg(jugador, apodo), '{}') from public.apodos),
    'alineaciones', (select coalesce(jsonb_object_agg(jornada, datos || jsonb_build_object('cuando', guardada)), '{}')
      from public.alineaciones where temporada = p_temporada));
end $$;

create or replace function public.guardar_alineacion(p_pin text, p_temporada text, p_jornada int, p_datos jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare v_estado text := privado.comprobar('capitan', p_pin, 10);
begin
  if v_estado <> 'ok' then return v_estado; end if;
  if p_temporada is null or length(p_temporada) > 20 or p_datos is null or length(p_datos::text) > 4000
    or jsonb_typeof(p_datos->'parejas') is distinct from 'array' then return 'datos'; end if;
  insert into public.alineaciones (temporada, jornada, datos) values (p_temporada, p_jornada, p_datos)
  on conflict (temporada, jornada) do update set datos = excluded.datos, guardada = now();
  return 'ok';
end $$;

revoke all on function public.entrar(text, text), public.guardar_alineacion(text, text, int, jsonb) from public, anon, authenticated;
grant execute on function public.entrar(text, text), public.guardar_alineacion(text, text, int, jsonb) to anon;

create or replace function privado.poner_claves(p_equipo text, p_capitan text)
returns text language plpgsql set search_path = '' as $$
begin
  if p_equipo like 'PON-AQUI%' or p_capitan like 'PON-AQUI%' then raise exception 'Falta cambiar las claves de las últimas líneas'; end if;
  if length(p_equipo) < 8 or length(p_capitan) < 6 then raise exception 'Claves demasiado cortas: mínimo 8 la del equipo y 6 el PIN'; end if;
  if p_equipo = p_capitan then raise exception 'La clave del equipo y el PIN tienen que ser distintos'; end if;
  insert into privado.claves (rol, cifrada) values
    ('equipo', extensions.crypt(p_equipo, extensions.gen_salt('bf'))), ('capitan', extensions.crypt(p_capitan, extensions.gen_salt('bf')))
  on conflict (rol) do update set cifrada = excluded.cifrada;
  delete from privado.fallos;
  return 'Listo';
end $$;

select privado.poner_claves(
  'PON-AQUI-LA-CLAVE-DEL-EQUIPO',
  'PON-AQUI-EL-PIN-DE-CAPITAN'
) as resultado;

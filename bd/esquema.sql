-- Portón IoT en Neon (Postgres 16 o más nuevo): cuentas por invitación, miembros e historial.
-- Se corre una sola vez: node herramientas/migrar/crear-esquema.mjs (o pegándolo en el SQL Editor de Neon).
-- La app nunca habla con la base: solo las funciones de Vercel, con DATABASE_URL (secreto del servidor).
-- Mismas reglas que en Supabase: nadie se registra solo, solo miembros activos leen el historial
-- y solo el servidor escribe. Las lecturas de la app pasan por el rol porton_lector con RLS.

-- Cuentas. Los ids son los mismos de Supabase (los temas MQTT porton/cmd/<id> dependen de ellos).
-- clave_hash es bcrypt: se copian los hashes de Supabase, así nadie cambia su contraseña.
create table public.usuarios (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email = lower(email) and char_length(email) between 3 and 254),
  clave_hash text not null,
  -- Sube al desactivar a alguien: las sesiones firmadas con la versión anterior dejan de valer.
  version_sesion integer not null default 1,
  creado timestamptz not null default now()
);
create unique index usuarios_email on public.usuarios (email);

create table public.miembros (
  user_id uuid primary key references public.usuarios (id) on delete cascade,
  nombre text not null check (char_length(nombre) between 1 and 40),
  rol text not null default 'miembro' check (rol in ('admin', 'miembro')),
  activo boolean not null default true,
  creado timestamptz not null default now()
);

create table public.historial (
  id bigserial primary key,
  ts timestamptz not null default now(),
  user_id text not null,
  orden text not null,
  resultado text not null,
  motivo text not null default ''
);
create index historial_ts on public.historial (ts desc);

-- Intentos fallidos de entrada: 5 en 15 minutos bloquean ese correo un rato (Supabase lo hacía por su cuenta).
create table public.intentos_entrada (
  email text not null,
  ts timestamptz not null default now()
);
create index intentos_entrada_email on public.intentos_entrada (email, ts desc);

alter table public.usuarios enable row level security;
alter table public.miembros enable row level security;
alter table public.historial enable row level security;
alter table public.intentos_entrada enable row level security;

-- Quién consulta: la función lo fija en cada transacción con set_config('porton.usuario', <id>, true).
-- Reemplaza a auth.uid() de Supabase.
create function public.usuario_actual() returns uuid
language sql stable set search_path = '' as $$
  select nullif(current_setting('porton.usuario', true), '')::uuid;
$$;

-- security definer: evita recursión de RLS al consultar miembros desde una política de miembros.
create function public.es_miembro_activo() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.miembros where user_id = public.usuario_actual() and activo);
$$;
create function public.es_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.miembros where user_id = public.usuario_actual() and activo and rol = 'admin');
$$;

-- Rol sin login con el que se leen los datos para la app (SET LOCAL ROLE dentro de la transacción).
-- No puede escribir nada ni ver usuarios (hashes) ni intentos.
create role porton_lector nologin;
-- Postgres 16+: el creador puede administrar el rol pero no "ponérselo"; esto le permite SET ROLE.
grant porton_lector to current_user with set true;
grant usage on schema public to porton_lector;
grant select on public.historial, public.miembros to porton_lector;
grant execute on function public.usuario_actual(), public.es_miembro_activo(), public.es_admin() to porton_lector;

-- Cada miembro ve su propia fila; el admin ve a todos. Las escrituras las hace solo el servidor.
create policy "miembro lee su fila" on public.miembros for select to porton_lector
  using (user_id = public.usuario_actual() or public.es_admin());

-- Historial: lo escribe solo el servidor (webhook de flespi); lo leen los miembros activos.
create policy "miembros leen historial" on public.historial for select to porton_lector
  using (public.es_miembro_activo());

revoke all on public.usuarios, public.miembros, public.historial, public.intentos_entrada from public;

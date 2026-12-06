-- Meu Altar — estrutura do banco (Fase 1)
-- Modelo descrito em docs/01-requisitos.md, seção 7 (com a tabela de nomes português → inglês).
-- Convenções: nomes de código em inglês; nada com histórico é apagado (RN-12), usa-se "active".

create extension if not exists unaccent with schema extensions;

-- ---------------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------------

-- Pastorais: Coroinhas e Cerimoniários, Leitores, Ministros, Pascom.
create type public.ministry as enum ('ALTAR_SERVERS', 'LECTORS', 'MINISTERS', 'COMMUNICATIONS');
-- Papéis de vínculo: Admin de Paróquia, Coordenador, Liderança de comunidade.
create type public.membership_role as enum ('PARISH_ADMIN', 'COORDINATOR', 'COMMUNITY_LEADER');
create type public.invitation_role as enum ('PARISH_ADMIN', 'COORDINATOR', 'COMMUNITY_LEADER', 'ALTAR_SERVER');
create type public.membership_status as enum ('ACTIVE', 'ENDED');
create type public.invitation_status as enum ('PENDING', 'ACCEPTED', 'CANCELED');
create type public.request_status as enum ('PENDING', 'APPROVED', 'REJECTED', 'CANCELED');
-- Cargo na pastoral dos Coroinhas: Coroinha ou Cerimoniário.
create type public.altar_server_role as enum ('SERVER', 'MASTER_OF_CEREMONIES');
-- Turnos: Manhã, Meio-dia, Noite.
create type public.shift as enum ('MORNING', 'MIDDAY', 'EVENING');
-- Tipos de missa: dominical, semanal, solenidade, festa, devoção, especial.
create type public.mass_type as enum ('SUNDAY', 'WEEKDAY', 'SOLEMNITY', 'FEAST', 'DEVOTION', 'SPECIAL');
-- Situação na escala: escalado, ausência avisada, troca pedida.
create type public.roster_entry_status as enum ('ASSIGNED', 'ABSENCE_REPORTED', 'SWAP_REQUESTED');
create type public.attendance_status as enum ('PENDING', 'CONFIRMED', 'DECLINED');
create type public.community_roster_status as enum ('NOT_STARTED', 'IN_PROGRESS', 'READY');
create type public.parish_roster_status as enum ('DRAFT', 'PUBLISHED');

-- Dia da semana segue o Postgres (extract(dow)): 0 = domingo ... 6 = sábado.
create domain public.weekday as smallint check (value between 0 and 6);

-- ---------------------------------------------------------------------------
-- Utilitários
-- ---------------------------------------------------------------------------

-- Normaliza nomes para comparação (RF-68): sem acento, minúsculo, espaços simples.
-- Declarada immutable (com dicionário explícito) para poder ser usada em índices.
create or replace function public.normalize_name(value text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select regexp_replace(lower(extensions.unaccent('extensions.unaccent'::regdictionary, trim(value))), '\s+', ' ', 'g');
$$;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Código curto e legível da paróquia (RF-41): PAR- + 6 caracteres sem 0/O/1/I/L.
create or replace function public.generate_parish_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  v_code text;
begin
  loop
    v_code := 'PAR-';
    for i in 1..6 loop
      v_code := v_code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.parish p where p.code = v_code);
  end loop;
  return v_code;
end;
$$;

-- ---------------------------------------------------------------------------
-- Pessoas
-- ---------------------------------------------------------------------------

-- Perfil de quem faz login (1:1 com auth.users). Criado por trigger no cadastro.
create table public.profile (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '',
  email text not null,
  phone text,
  birth_date date,
  is_master boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index profile_email_idx on public.profile (lower(email));
create trigger profile_touch_updated_at before update on public.profile
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Paróquias e comunidades
-- ---------------------------------------------------------------------------

create table public.diocese (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  region text,
  state char(2),
  -- false = digitada manualmente, aguardando revisão do Master (RF-43)
  reviewed boolean not null default true,
  created_by uuid references public.profile (id),
  created_at timestamptz not null default now()
);
create unique index diocese_name_idx on public.diocese (public.normalize_name(name));

create table public.parish (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default public.generate_parish_code(),
  name text not null check (length(trim(name)) > 0),
  state char(2) not null,
  city text not null,
  city_ibge_code integer,
  neighborhood text,
  diocese_id uuid references public.diocese (id),
  deanery text,
  logo_path text,
  roster_reminder_day smallint not null default 20 check (roster_reminder_day between 1 and 28),
  active boolean not null default true,
  created_by uuid references public.profile (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index parish_search_idx on public.parish (state, public.normalize_name(city));
create trigger parish_touch_updated_at before update on public.parish
  for each row execute function public.touch_updated_at();

-- O código nunca muda (RN-06).
create or replace function public.prevent_parish_code_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.code is distinct from old.code then
    raise exception 'O código da paróquia não pode ser alterado.';
  end if;
  return new;
end;
$$;
create trigger parish_code_immutable before update on public.parish
  for each row execute function public.prevent_parish_code_change();

create table public.community (
  id uuid primary key default gen_random_uuid(),
  parish_id uuid not null references public.parish (id),
  name text not null check (length(trim(name)) > 0),
  -- Sigla que aparece na escala, ex.: NSF, SJO
  abbreviation text not null check (abbreviation ~ '^[A-Z]{2,4}$'),
  address text,
  -- Matriz da paróquia
  is_main_church boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (parish_id, abbreviation) -- RN-11
);
create unique index community_one_main_church_idx on public.community (parish_id) where is_main_church;

-- ---------------------------------------------------------------------------
-- Vínculos, convites e pedidos
-- ---------------------------------------------------------------------------

create table public.membership (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profile (id),
  role public.membership_role not null,
  -- Admin de Paróquia vê todas as pastorais, então não tem pastoral.
  ministry public.ministry,
  parish_id uuid not null references public.parish (id),
  community_id uuid references public.community (id),
  -- Título "Principal": só informativo (RF-28)
  is_lead boolean not null default false,
  status public.membership_status not null default 'ACTIVE',
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  created_by uuid references public.profile (id),
  check ((role = 'PARISH_ADMIN') = (ministry is null)),
  check ((role = 'COMMUNITY_LEADER') = (community_id is not null)),
  check ((status = 'ENDED') = (ended_at is not null))
);
create index membership_user_idx on public.membership (user_id) where status = 'ACTIVE';
create index membership_parish_idx on public.membership (parish_id, ministry) where status = 'ACTIVE';
-- RN-02: no máximo uma paróquia ativa por coordenador e pastoral.
create unique index membership_one_coordinator_idx on public.membership (user_id, ministry)
  where status = 'ACTIVE' and role = 'COORDINATOR';
create unique index membership_one_leader_idx on public.membership (user_id, community_id, ministry)
  where status = 'ACTIVE' and role = 'COMMUNITY_LEADER';
create unique index membership_one_admin_idx on public.membership (user_id, parish_id)
  where status = 'ACTIVE' and role = 'PARISH_ADMIN';

create table public.invitation (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email = lower(trim(email))),
  role public.invitation_role not null,
  ministry public.ministry,
  -- Coordenador convidado pelo Master ainda não tem paróquia (RF-20).
  parish_id uuid references public.parish (id),
  community_id uuid references public.community (id),
  invited_by uuid not null references public.profile (id),
  -- Só o hash do token fica no banco (RNF-04).
  token_hash text not null unique,
  expires_at timestamptz not null default now() + interval '7 days',
  status public.invitation_status not null default 'PENDING',
  accepted_by uuid references public.profile (id),
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  check ((role = 'PARISH_ADMIN') = (ministry is null)),
  check (role = 'COORDINATOR' or parish_id is not null),
  check (role not in ('COMMUNITY_LEADER', 'ALTAR_SERVER') or community_id is not null)
);
create index invitation_email_idx on public.invitation (email) where status = 'PENDING';

create table public.join_request (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profile (id),
  parish_id uuid not null references public.parish (id),
  ministry public.ministry not null,
  role public.membership_role not null default 'COORDINATOR' check (role = 'COORDINATOR'),
  status public.request_status not null default 'PENDING',
  decided_by uuid references public.profile (id),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index join_request_pending_idx on public.join_request (user_id, parish_id, ministry)
  where status = 'PENDING';

create table public.new_parish_request (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profile (id),
  ministry public.ministry not null,
  parish_name text not null,
  state char(2),
  city text,
  message text,
  status public.request_status not null default 'PENDING',
  decided_by uuid references public.profile (id),
  decided_at timestamptz,
  -- Preenchido quando o coordenador usa a autorização para cadastrar.
  parish_id uuid references public.parish (id),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Habilidades (funções)
-- ---------------------------------------------------------------------------

create table public.skill (
  id uuid primary key default gen_random_uuid(),
  ministry public.ministry not null,
  name text not null,
  sort_order smallint not null default 100,
  -- Funções próprias de cerimoniário (RF-66)
  master_of_ceremonies_only boolean not null default false,
  -- nulo = habilidade padrão do sistema; preenchido = extra da paróquia (RF-64)
  parish_id uuid references public.parish (id),
  active boolean not null default true,
  check (not master_of_ceremonies_only or ministry = 'ALTAR_SERVERS')
);
create unique index skill_name_idx on public.skill
  (ministry, coalesce(parish_id, '00000000-0000-0000-0000-000000000000'::uuid), public.normalize_name(name));

-- ---------------------------------------------------------------------------
-- Servidores
-- ---------------------------------------------------------------------------

create table public.altar_server (
  id uuid primary key default gen_random_uuid(),
  parish_id uuid not null references public.parish (id),
  -- Comunidade de origem: a sigla dela aparece ao lado do nome na escala
  home_community_id uuid not null references public.community (id),
  ministry public.ministry not null,
  full_name text not null check (length(trim(full_name)) > 0),
  -- "Nome na escala": nome e sobrenome (RF-68)
  display_name text not null check (trim(display_name) ~ '\S+\s+\S+'),
  display_name_normalized text not null,
  photo_path text,
  birth_date date not null,
  phone text,
  role public.altar_server_role,
  -- Login do próprio servidor (adulto). Crianças são acessadas pelos responsáveis.
  user_id uuid references public.profile (id),
  active boolean not null default true,
  -- Preenchido quando a coordenação define as habilidades (lista "Aguardando habilidades").
  skills_set_at timestamptz,
  created_by uuid references public.profile (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((ministry = 'ALTAR_SERVERS') = (role is not null))
);
-- RN-11a: nome na escala único por pastoral dentro da paróquia.
create unique index altar_server_display_name_idx on public.altar_server (parish_id, ministry, display_name_normalized);
create index altar_server_community_idx on public.altar_server (home_community_id) where active;
create index altar_server_user_idx on public.altar_server (user_id);

create or replace function public.prepare_altar_server()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.display_name := regexp_replace(trim(new.display_name), '\s+', ' ', 'g');
  new.display_name_normalized := public.normalize_name(new.display_name);
  if tg_op = 'UPDATE' then
    new.updated_at := now();
  end if;
  -- A comunidade de origem precisa ser da mesma paróquia (RN-09).
  if not exists (
    select 1 from public.community c
    where c.id = new.home_community_id and c.parish_id = new.parish_id
  ) then
    raise exception 'A comunidade de origem não pertence à paróquia do servidor.';
  end if;
  return new;
end;
$$;
create trigger altar_server_prepare before insert or update on public.altar_server
  for each row execute function public.prepare_altar_server();

-- Responsáveis (RN-08). Se o responsável tem login, user_id aponta para ele.
create table public.guardian (
  id uuid primary key default gen_random_uuid(),
  altar_server_id uuid not null references public.altar_server (id) on delete cascade,
  name text not null,
  phone text not null,
  relationship text,
  user_id uuid references public.profile (id),
  -- Consentimento LGPD para dados e foto de menor (RF-65, RF-67)
  consent_at timestamptz,
  created_at timestamptz not null default now()
);
create index guardian_altar_server_idx on public.guardian (altar_server_id);
create index guardian_user_idx on public.guardian (user_id);

-- Outras comunidades onde o servidor pode servir (além da origem).
create table public.altar_server_community (
  altar_server_id uuid not null references public.altar_server (id) on delete cascade,
  community_id uuid not null references public.community (id),
  primary key (altar_server_id, community_id)
);

create table public.availability (
  altar_server_id uuid not null references public.altar_server (id) on delete cascade,
  weekday public.weekday not null,
  shift public.shift not null,
  primary key (altar_server_id, weekday, shift)
);

create table public.altar_server_skill (
  altar_server_id uuid not null references public.altar_server (id) on delete cascade,
  skill_id uuid not null references public.skill (id),
  assigned_by uuid references public.profile (id),
  assigned_at timestamptz not null default now(),
  primary key (altar_server_id, skill_id)
);

-- ---------------------------------------------------------------------------
-- Missas
-- ---------------------------------------------------------------------------

-- Missa recorrente: "toda terça às 19h na Matriz" (RF-73).
create table public.mass_recurrence (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.community (id),
  weekday public.weekday not null,
  start_time time not null,
  title text,
  mass_type public.mass_type not null default 'WEEKDAY',
  -- Todos de Vestes (RF-84)
  all_vested boolean not null default false,
  starts_on date not null default current_date,
  ends_on date,
  active boolean not null default true,
  created_by uuid references public.profile (id),
  created_at timestamptz not null default now()
);

create table public.mass (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.community (id),
  recurrence_id uuid references public.mass_recurrence (id),
  starts_at timestamptz not null,
  title text,
  mass_type public.mass_type not null default 'WEEKDAY',
  all_vested boolean not null default false,
  notes text,
  canceled boolean not null default false,
  created_by uuid references public.profile (id),
  created_at timestamptz not null default now()
);
create index mass_community_starts_at_idx on public.mass (community_id, starts_at);
-- Uma data gerada por recorrência só existe uma vez.
create unique index mass_recurrence_idx on public.mass (recurrence_id, starts_at)
  where recurrence_id is not null;

-- Mês da missa no fuso da paróquia (primeiro dia do mês).
create or replace function public.month_of(value timestamptz)
returns date
language sql
immutable
set search_path = ''
as $$
  select date_trunc('month', value at time zone 'America/Sao_Paulo')::date;
$$;
create index mass_month_idx on public.mass (public.month_of(starts_at));

-- Todos de Vestes: comunidades desmarcadas da convocação (RF-84).
create table public.mass_excused_community (
  mass_id uuid not null references public.mass (id) on delete cascade,
  community_id uuid not null references public.community (id),
  primary key (mass_id, community_id)
);

-- ---------------------------------------------------------------------------
-- Escalas
-- ---------------------------------------------------------------------------

-- Escala de uma pastoral em uma missa.
create table public.roster (
  id uuid primary key default gen_random_uuid(),
  mass_id uuid not null references public.mass (id),
  ministry public.ministry not null,
  -- Preenchido = escala atribuída a um grupo (ex.: "Seminaristas"), sem lista (RF-83)
  assigned_group text,
  updated_by uuid references public.profile (id),
  updated_at timestamptz not null default now(),
  unique (mass_id, ministry)
);

create table public.roster_entry (
  id uuid primary key default gen_random_uuid(),
  roster_id uuid not null references public.roster (id) on delete cascade,
  -- Nulo = função vaga (ausência avisada sem substituto ainda)
  altar_server_id uuid references public.altar_server (id),
  sort_order smallint not null default 0,
  status public.roster_entry_status not null default 'ASSIGNED',
  absence_reason text,
  created_at timestamptz not null default now()
);
-- RN-10: o servidor aparece uma vez por escala.
create unique index roster_entry_altar_server_idx on public.roster_entry (roster_id, altar_server_id)
  where altar_server_id is not null;
create index roster_entry_altar_server_lookup_idx on public.roster_entry (altar_server_id);

-- Funções do servidor naquela missa (ex.: "Cruciferário / Sino").
create table public.roster_entry_skill (
  roster_entry_id uuid not null references public.roster_entry (id) on delete cascade,
  skill_id uuid not null references public.skill (id),
  primary key (roster_entry_id, skill_id)
);

-- Confirmação de presença em missa Todos de Vestes (RF-94).
create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  mass_id uuid not null references public.mass (id),
  altar_server_id uuid not null references public.altar_server (id),
  status public.attendance_status not null default 'PENDING',
  responded_by uuid references public.profile (id),
  responded_at timestamptz,
  unique (mass_id, altar_server_id)
);

create table public.swap_request (
  id uuid primary key default gen_random_uuid(),
  roster_entry_id uuid not null references public.roster_entry (id),
  requested_by uuid not null references public.profile (id),
  reason text,
  suggested_substitute_id uuid references public.altar_server (id),
  substitute_accepted_at timestamptz,
  status public.request_status not null default 'PENDING',
  decided_by uuid references public.profile (id),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index swap_request_pending_idx on public.swap_request (roster_entry_id) where status = 'PENDING';

-- Estado da escala de cada comunidade no mês (RF-86a).
create table public.community_month_roster (
  community_id uuid not null references public.community (id),
  ministry public.ministry not null,
  month date not null check (extract(day from month) = 1),
  status public.community_roster_status not null default 'NOT_STARTED',
  updated_by uuid references public.profile (id),
  updated_at timestamptz not null default now(),
  primary key (community_id, ministry, month)
);

-- Escala paroquial do mês (RF-86). Servidores só veem meses publicados.
create table public.parish_month_roster (
  parish_id uuid not null references public.parish (id),
  ministry public.ministry not null,
  month date not null check (extract(day from month) = 1),
  status public.parish_roster_status not null default 'DRAFT',
  published_by uuid references public.profile (id),
  published_at timestamptz,
  primary key (parish_id, ministry, month),
  check ((status = 'PUBLISHED') = (published_at is not null))
);

-- ---------------------------------------------------------------------------
-- Auditoria (RN-13)
-- ---------------------------------------------------------------------------

create table public.audit_log (
  id bigint generated always as identity primary key,
  user_id uuid references public.profile (id),
  action text not null,
  entity text not null,
  entity_id uuid,
  parish_id uuid references public.parish (id),
  data jsonb,
  created_at timestamptz not null default now()
);
create index audit_log_parish_idx on public.audit_log (parish_id, created_at desc);

create or replace function public.log_audit(
  p_action text, p_entity text, p_entity_id uuid, p_parish_id uuid, p_data jsonb default null
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.audit_log (user_id, action, entity, entity_id, parish_id, data)
  values (auth.uid(), p_action, p_entity, p_entity_id, p_parish_id, p_data);
$$;
revoke execute on function public.log_audit(text, text, uuid, uuid, jsonb) from public, anon, authenticated;

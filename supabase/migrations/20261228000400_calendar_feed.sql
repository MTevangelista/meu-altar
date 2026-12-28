-- Meu Altar — link de assinatura do calendário (RF-103).
-- Quem busca o link é o aplicativo de calendário, sem login: quem tem o token vê as missas daquela conta.
-- Por isso o banco guarda só o hash do token, como nos convites, e a leitura passa por uma função que devolve
-- o mínimo.

-- ---------------------------------------------------------------------------
-- Estrutura
-- ---------------------------------------------------------------------------

-- Um link por conta. Apagar a conta apaga o link.
create table public.calendar_feed (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- Só o hash do token fica no banco (RNF-04).
  token_hash text not null unique,
  created_at timestamptz not null default now()
);

-- Ninguém lê nem grava direto na tabela: sem políticas e sem GRANT. Tudo passa pelas funções abaixo.
alter table public.calendar_feed enable row level security;
revoke all on public.calendar_feed from public, anon, authenticated, service_role;

create function public.hash_calendar_token(p_token text)
returns text
language sql immutable set search_path = ''
as $$
  select encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
$$;

-- ---------------------------------------------------------------------------
-- Gerar, consultar e desligar o link (a própria pessoa)
-- ---------------------------------------------------------------------------

-- Gera um link novo e devolve o token uma única vez; o anterior, se havia, para de funcionar.
create function public.create_calendar_feed()
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  -- 256 bits: o resumo de três UUIDs aleatórios (366 bits do gerador seguro do Postgres).
  v_token text := encode(
    sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8')),
    'hex'
  );
begin
  if auth.uid() is null then
    raise exception 'Entre na sua conta para gerar o link.';
  end if;
  insert into public.calendar_feed (user_id, token_hash)
  values (auth.uid(), public.hash_calendar_token(v_token))
  on conflict (user_id) do update set token_hash = excluded.token_hash, created_at = now();
  return v_token;
end;
$$;

-- Desde quando o link atual existe; nulo = não há link.
create function public.my_calendar_feed()
returns timestamptz
language sql stable security definer set search_path = ''
as $$
  select created_at from public.calendar_feed where user_id = auth.uid();
$$;

create function public.delete_calendar_feed()
returns void
language sql security definer set search_path = ''
as $$
  delete from public.calendar_feed where user_id = auth.uid();
$$;

-- ---------------------------------------------------------------------------
-- O que o calendário lê
-- ---------------------------------------------------------------------------

-- As missas da conta dona do token: as do servidor e as dos dependentes, só de meses publicados, em que está
-- escalado ou é convocado de vestes, desde 30 dias atrás (para não sumirem do calendário no dia seguinte).
-- Token errado, trocado ou desligado devolve nulo, igual a um que nunca existiu. O nome de exibição só vai
-- quando a missa não é da própria pessoa; nada sobre outras pessoas.
create function public.get_calendar_feed(p_token text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_user_id uuid;
  v_events jsonb;
begin
  select user_id into v_user_id from public.calendar_feed where token_hash = public.hash_calendar_token(p_token);
  if v_user_id is null then
    return null;
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'mass_id', m.id,
      'server_id', s.id,
      'server_name', case when s.user_id is distinct from v_user_id then s.display_name end,
      'ministry', s.ministry,
      'community_name', c.name,
      'starts_at', m.starts_at,
      'title', m.title,
      'all_vested', m.all_vested,
      'canceled', m.canceled,
      'skills', (
        select coalesce(jsonb_agg(k.name order by k.sort_order, k.name), '[]'::jsonb)
        from public.roster_entry_skill x
        join public.skill k on k.id = x.skill_id
        where x.roster_entry_id = e.id
      )
    )
    order by m.starts_at, s.display_name, m.id
  ), '[]'::jsonb) into v_events
  from public.altar_server s
  join public.community c on c.parish_id = s.parish_id
  join public.mass m on m.community_id = c.id
    and m.starts_at >= (public.today_in_brazil() - 30)::timestamp at time zone 'America/Sao_Paulo'
  join public.parish_month_roster pm on pm.parish_id = s.parish_id and pm.ministry = s.ministry
    and pm.month = public.month_of(m.starts_at) and pm.status = 'PUBLISHED'
  left join public.roster r on r.mass_id = m.id and r.ministry = s.ministry
  left join public.roster_entry e on e.roster_id = r.id and e.altar_server_id = s.id
  where s.active
    and (
      s.user_id = v_user_id
      or exists (select 1 from public.guardian g where g.altar_server_id = s.id and g.user_id = v_user_id)
    )
    and (
      e.id is not null
      or (m.all_vested and not exists (
        select 1 from public.mass_excused_community x
        where x.mass_id = m.id and x.ministry = s.ministry and x.community_id = s.home_community_id
      ))
    );

  return jsonb_build_object('events', v_events);
end;
$$;

-- ---------------------------------------------------------------------------
-- Permissões de execução
-- ---------------------------------------------------------------------------

-- Interna: só as funções acima chamam.
revoke execute on function public.hash_calendar_token(text) from public, anon, authenticated;

revoke execute on function public.create_calendar_feed() from public, anon;
revoke execute on function public.my_calendar_feed() from public, anon;
revoke execute on function public.delete_calendar_feed() from public, anon;
revoke execute on function public.get_calendar_feed(text) from public;

grant execute on function public.create_calendar_feed() to authenticated;
grant execute on function public.my_calendar_feed() to authenticated;
grant execute on function public.delete_calendar_feed() to authenticated;
-- Aberta a visitantes: o calendário busca o link sem login, e o token é a chave.
grant execute on function public.get_calendar_feed(text) to anon, authenticated;

-- Meu Altar — cadastro da paróquia, comunidades, equipe e suporte do Master
-- (RF-12, RF-14, RF-23 a RF-29, RF-40 a RF-46, RN-05, RN-06).
-- Como nos convites, tudo que grava passa por RPC "security definer" que confere quem chama.

-- ---------------------------------------------------------------------------
-- Utilitários
-- ---------------------------------------------------------------------------

-- Siglas dos estados brasileiros (RF-42).
create or replace function public.is_brazilian_state(p_state text)
returns boolean
language sql immutable set search_path = ''
as $$
  select p_state = any (array[
    'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB',
    'PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'
  ]);
$$;

-- Nome limpo: sem espaços nas pontas nem repetidos.
create or replace function public.clean_text(p_value text)
returns text
language sql immutable set search_path = ''
as $$
  select nullif(regexp_replace(trim(coalesce(p_value, '')), '\s+', ' ', 'g'), '');
$$;

-- ---------------------------------------------------------------------------
-- Comunidades
-- ---------------------------------------------------------------------------

-- Confere nome e sigla de uma comunidade e devolve a sigla em maiúsculas (RF-45).
create or replace function public.validate_community(p_name text, p_abbreviation text)
returns text
language plpgsql immutable set search_path = ''
as $$
declare
  v_abbreviation text := upper(trim(coalesce(p_abbreviation, '')));
begin
  if public.clean_text(p_name) is null then
    raise exception 'Informe o nome de cada comunidade.';
  end if;
  if length(public.clean_text(p_name)) > 80 then
    raise exception 'O nome da comunidade está muito longo.';
  end if;
  if v_abbreviation !~ '^[A-Z]{2,4}$' then
    raise exception 'A sigla de "%" deve ter de 2 a 4 letras, sem acento.', public.clean_text(p_name);
  end if;
  return v_abbreviation;
end;
$$;

-- Cria ou edita uma comunidade da paróquia (RF-27). p_community_id nulo = nova.
create or replace function public.save_community(
  p_parish_id uuid,
  p_community_id uuid,
  p_name text,
  p_abbreviation text,
  p_address text default null
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_abbreviation text;
  v_id uuid;
begin
  if not (public.current_user_is_master() or public.manages_parish(p_parish_id)) then
    raise exception 'Só quem administra ou coordena a paróquia edita as comunidades.';
  end if;
  v_abbreviation := public.validate_community(p_name, p_abbreviation);
  if exists (
    select 1 from public.community c
    where c.parish_id = p_parish_id and c.abbreviation = v_abbreviation
      and c.id is distinct from p_community_id
  ) then
    raise exception 'A sigla % já é usada por outra comunidade da paróquia.', v_abbreviation;
  end if;

  if p_community_id is null then
    insert into public.community (parish_id, name, abbreviation, address)
    values (p_parish_id, public.clean_text(p_name), v_abbreviation, public.clean_text(p_address))
    returning id into v_id;
    perform public.log_audit('COMMUNITY_CREATED', 'community', v_id, p_parish_id,
      jsonb_build_object('abbreviation', v_abbreviation));
  else
    update public.community c
    set name = public.clean_text(p_name), abbreviation = v_abbreviation, address = public.clean_text(p_address)
    where c.id = p_community_id and c.parish_id = p_parish_id
    returning c.id into v_id;
    if v_id is null then
      raise exception 'Comunidade não encontrada.';
    end if;
    perform public.log_audit('COMMUNITY_UPDATED', 'community', v_id, p_parish_id,
      jsonb_build_object('abbreviation', v_abbreviation));
  end if;
  return v_id;
end;
$$;

-- Desativa ou reativa (nunca exclui, RN-12). A Matriz não pode ser desativada.
create or replace function public.set_community_active(p_community_id uuid, p_active boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_community public.community;
begin
  select * into v_community from public.community where id = p_community_id;
  if v_community.id is null
     or not (public.current_user_is_master() or public.manages_parish(v_community.parish_id)) then
    raise exception 'Só quem administra ou coordena a paróquia edita as comunidades.';
  end if;
  if not p_active and v_community.is_main_church then
    raise exception 'A Matriz não pode ser desativada.';
  end if;
  if not p_active and exists (
    select 1 from public.altar_server s where s.home_community_id = p_community_id and s.active
  ) then
    raise exception 'Há servidores com essa comunidade de origem. Mude a comunidade deles antes de desativar.';
  end if;
  update public.community set active = p_active where id = p_community_id;
  perform public.log_audit(case when p_active then 'COMMUNITY_REACTIVATED' else 'COMMUNITY_DEACTIVATED' end,
    'community', p_community_id, v_community.parish_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Cadastro e edição da paróquia
-- ---------------------------------------------------------------------------

-- Confere e limpa os dados comuns ao cadastro e à edição. Devolve só os campos da tabela.
create or replace function public.clean_parish_data(p_data jsonb)
returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare
  v_name text := public.clean_text(p_data ->> 'name');
  v_state text := upper(trim(coalesce(p_data ->> 'state', '')));
  v_city text := public.clean_text(p_data ->> 'city');
begin
  if v_name is null then
    raise exception 'Informe o nome da paróquia.';
  end if;
  if length(v_name) > 120 then
    raise exception 'O nome da paróquia está muito longo.';
  end if;
  if not public.is_brazilian_state(v_state) then
    raise exception 'Escolha o estado.';
  end if;
  if v_city is null then
    raise exception 'Escolha a cidade.';
  end if;
  if greatest(length(v_city), length(p_data ->> 'neighborhood'), length(p_data ->> 'diocese'),
              length(p_data ->> 'deanery')) > 120 then
    raise exception 'Cidade, bairro, diocese e forania podem ter até 120 letras.';
  end if;
  return jsonb_build_object(
    'name', v_name,
    'state', v_state,
    'city', v_city,
    'city_ibge_code', nullif(p_data ->> 'city_ibge_code', '')::integer,
    'neighborhood', public.clean_text(p_data ->> 'neighborhood'),
    'diocese', public.clean_text(p_data ->> 'diocese'),
    'deanery', public.clean_text(p_data ->> 'deanery')
  );
end;
$$;

-- Cria a paróquia com a Matriz e as outras comunidades (RF-40, RF-44). Qualquer pessoa com conta pode;
-- nomes iguais são permitidos. p_data:
--   name, state, city, city_ibge_code, neighborhood, diocese, deanery,
--   main_church {name, abbreviation, address}, communities [{name, abbreviation, address}],
--   ministry (opcional: a pastoral que a pessoa também coordena).
-- Quem cria vira Admin (RF-29).
create or replace function public.create_parish(p_data jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ministry public.ministry := nullif(p_data ->> 'ministry', '')::public.ministry;
  v_communities jsonb := coalesce(p_data -> 'communities', '[]'::jsonb);
  v_community jsonb;
  v_abbreviations text[] := '{}';
  v_abbreviation text;
  v_data jsonb;
  v_parish_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Faça login para criar a paróquia.';
  end if;
  v_data := public.clean_parish_data(p_data);
  if jsonb_typeof(p_data -> 'main_church') is distinct from 'object' then
    raise exception 'Informe a Matriz.';
  end if;
  if jsonb_typeof(v_communities) <> 'array' or jsonb_array_length(v_communities) > 40 then
    raise exception 'Lista de comunidades inválida.';
  end if;

  -- Siglas: válidas e sem repetição (RN-11).
  for v_community in select (p_data -> 'main_church') union all select * from jsonb_array_elements(v_communities) loop
    v_abbreviation := public.validate_community(v_community ->> 'name', v_community ->> 'abbreviation');
    if v_abbreviation = any (v_abbreviations) then
      raise exception 'A sigla % está repetida. Cada comunidade precisa de uma sigla diferente.', v_abbreviation;
    end if;
    v_abbreviations := v_abbreviations || v_abbreviation;
  end loop;

  insert into public.parish (name, state, city, city_ibge_code, neighborhood, diocese, deanery, created_by)
  values (
    v_data ->> 'name', v_data ->> 'state', v_data ->> 'city', (v_data ->> 'city_ibge_code')::integer,
    v_data ->> 'neighborhood', v_data ->> 'diocese', v_data ->> 'deanery', auth.uid()
  )
  returning id into v_parish_id;

  insert into public.community (parish_id, name, abbreviation, address, is_main_church)
  values (
    v_parish_id,
    public.clean_text(p_data -> 'main_church' ->> 'name'),
    upper(trim(p_data -> 'main_church' ->> 'abbreviation')),
    public.clean_text(p_data -> 'main_church' ->> 'address'),
    true
  );
  insert into public.community (parish_id, name, abbreviation, address)
  select v_parish_id, public.clean_text(c ->> 'name'), upper(trim(c ->> 'abbreviation')), public.clean_text(c ->> 'address')
  from jsonb_array_elements(v_communities) as c;

  insert into public.membership (user_id, role, parish_id, created_by)
  values (auth.uid(), 'PARISH_ADMIN', v_parish_id, auth.uid());
  if v_ministry is not null then
    insert into public.membership (user_id, role, ministry, parish_id, is_lead, created_by)
    values (auth.uid(), 'COORDINATOR', v_ministry, v_parish_id, true, auth.uid());
  end if;

  perform public.log_audit('PARISH_CREATED', 'parish', v_parish_id, v_parish_id,
    jsonb_build_object('ministry', v_ministry, 'communities', v_abbreviations));
  return v_parish_id;
end;
$$;

-- Edita os dados da paróquia (RF-27, RF-14).
create or replace function public.update_parish(p_parish_id uuid, p_data jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_data jsonb;
begin
  if not (public.current_user_is_master() or public.manages_parish(p_parish_id)) then
    raise exception 'Só quem administra ou coordena a paróquia edita os dados dela.';
  end if;
  v_data := public.clean_parish_data(p_data);
  update public.parish
  set name = v_data ->> 'name',
      state = v_data ->> 'state',
      city = v_data ->> 'city',
      city_ibge_code = (v_data ->> 'city_ibge_code')::integer,
      neighborhood = v_data ->> 'neighborhood',
      diocese = v_data ->> 'diocese',
      deanery = v_data ->> 'deanery'
  where id = p_parish_id;
  perform public.log_audit('PARISH_UPDATED', 'parish', p_parish_id, p_parish_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Equipe: sair ou remover (RF-23, RF-24, RF-26, RF-29, RF-51)
-- ---------------------------------------------------------------------------

-- Encerra um vínculo: a própria pessoa sai; Admin remove qualquer um; coordenador remove coordenadores
-- e lideranças da sua pastoral. A paróquia nunca fica sem Admin (RN-06).
create or replace function public.end_membership(p_membership_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_membership public.membership;
begin
  select * into v_membership from public.membership where id = p_membership_id and status = 'ACTIVE';
  if v_membership.id is null or not (
    v_membership.user_id = auth.uid()
    or public.has_membership(v_membership.parish_id, 'PARISH_ADMIN')
    or (v_membership.ministry is not null
        and public.has_membership(v_membership.parish_id, 'COORDINATOR', v_membership.ministry))
  ) then
    raise exception 'Vínculo não encontrado.';
  end if;

  if v_membership.role = 'PARISH_ADMIN' then
    -- Trava a paróquia para dois Admins não saírem ao mesmo tempo.
    perform 1 from public.parish where id = v_membership.parish_id for update;
    if not exists (
      select 1 from public.membership m
      where m.parish_id = v_membership.parish_id and m.role = 'PARISH_ADMIN' and m.status = 'ACTIVE'
        and m.id <> p_membership_id
    ) then
      raise exception 'A paróquia precisa de pelo menos um Admin. Convide outro antes de sair.';
    end if;
  end if;

  update public.membership set status = 'ENDED', ended_at = now() where id = p_membership_id;
  perform public.log_audit('MEMBERSHIP_ENDED', 'membership', p_membership_id, v_membership.parish_id,
    jsonb_build_object('role', v_membership.role, 'ministry', v_membership.ministry,
                       'by', case when v_membership.user_id = auth.uid() then 'self' else 'team' end));
end;
$$;

-- Pastorais da paróquia com gente (lideranças, servidores ou coordenação antiga) e sem coordenador
-- ativo, para o Admin convidar alguém (RN-05).
create or replace function public.ministries_without_coordinator(p_parish_id uuid)
returns setof public.ministry
language sql stable security definer set search_path = ''
as $$
  select v.ministry
  from unnest(enum_range(null::public.ministry)) as v (ministry)
  where public.has_membership(p_parish_id, 'PARISH_ADMIN')
    and (
      exists (select 1 from public.membership m
              where m.parish_id = p_parish_id and m.ministry = v.ministry
                and (m.status = 'ACTIVE' or m.role = 'COORDINATOR'))
      or exists (select 1 from public.altar_server s
                 where s.parish_id = p_parish_id and s.ministry = v.ministry and s.active)
    )
    and not exists (
      select 1 from public.membership m
      where m.parish_id = p_parish_id and m.ministry = v.ministry and m.role = 'COORDINATOR' and m.status = 'ACTIVE'
    )
  order by v.ministry;
$$;

-- ---------------------------------------------------------------------------
-- Suporte do Master (RF-14)
-- ---------------------------------------------------------------------------

-- Lista de paróquias com contagens. Como os nomes se repetem, mostra também quem administra.
create or replace function public.master_parishes()
returns table (
  id uuid, name text, city text, state text, created_at timestamptz,
  community_count bigint, altar_server_count bigint, admins text
)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.name, p.city, p.state::text, p.created_at,
    (select count(*) from public.community c where c.parish_id = p.id and c.active),
    (select count(*) from public.altar_server s where s.parish_id = p.id and s.active),
    (select string_agg(coalesce(nullif(u.name, ''), u.email), ', ' order by m.started_at)
     from public.membership m join public.profile u on u.id = m.user_id
     where m.parish_id = p.id and m.role = 'PARISH_ADMIN' and m.status = 'ACTIVE')
  from public.parish p
  where public.current_user_is_master() and p.active
  order by p.created_at desc;
$$;

-- ---------------------------------------------------------------------------
-- Permissões de execução (só com login)
-- ---------------------------------------------------------------------------

revoke execute on function public.save_community(uuid, uuid, text, text, text) from public, anon;
revoke execute on function public.set_community_active(uuid, boolean) from public, anon;
revoke execute on function public.create_parish(jsonb) from public, anon;
revoke execute on function public.update_parish(uuid, jsonb) from public, anon;
revoke execute on function public.end_membership(uuid) from public, anon;
revoke execute on function public.ministries_without_coordinator(uuid) from public, anon;
revoke execute on function public.master_parishes() from public, anon;

grant execute on function public.save_community(uuid, uuid, text, text, text) to authenticated;
grant execute on function public.set_community_active(uuid, boolean) to authenticated;
grant execute on function public.create_parish(jsonb) to authenticated;
grant execute on function public.update_parish(uuid, jsonb) to authenticated;
grant execute on function public.end_membership(uuid) to authenticated;
grant execute on function public.ministries_without_coordinator(uuid) to authenticated;
grant execute on function public.master_parishes() to authenticated;

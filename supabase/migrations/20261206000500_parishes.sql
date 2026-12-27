-- Meu Altar — cadastro da paróquia, pedidos de entrada e de nova paróquia, área do Master
-- (RF-14, RF-20 a RF-27, RF-40 a RF-46, RN-02, RN-03, RN-05).
-- Como nos convites, tudo que grava passa por RPC "security definer" que confere quem chama.

-- ---------------------------------------------------------------------------
-- Coordenador sem paróquia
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

create or replace function public.coordinates_ministry_somewhere(p_user uuid, p_ministry public.ministry)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.membership m
    where m.user_id = p_user and m.status = 'ACTIVE' and m.role = 'COORDINATOR' and m.ministry = p_ministry
  );
$$;

-- Convite de coordenador sem paróquia, aceito e ainda não usado: a pessoa não teve nenhum vínculo
-- de coordenação nessa pastoral depois de aceitar (RF-20).
create or replace function public.has_unused_coordinator_invitation(p_user uuid, p_ministry public.ministry)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.invitation i
    where i.accepted_by = p_user and i.status = 'ACCEPTED' and i.role = 'COORDINATOR'
      and i.ministry = p_ministry and i.parish_id is null
      and not exists (
        select 1 from public.membership m
        where m.user_id = p_user and m.role = 'COORDINATOR' and m.ministry = p_ministry
          and m.started_at >= i.accepted_at
      )
  );
$$;

-- Autorização do Master para cadastrar paróquia nova, ainda não usada (RF-26).
create or replace function public.has_unused_new_parish_approval(p_user uuid, p_ministry public.ministry)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.new_parish_request r
    where r.user_id = p_user and r.ministry = p_ministry and r.status = 'APPROVED' and r.parish_id is null
  );
$$;

create or replace function public.was_coordinator(p_user uuid, p_ministry public.ministry)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.membership m
    where m.user_id = p_user and m.role = 'COORDINATOR' and m.ministry = p_ministry and m.status = 'ENDED'
  );
$$;

-- Pode cadastrar paróquia para a pastoral: sem paróquia ativa e com convite novo do Master
-- ou autorização aprovada.
create or replace function public.can_create_parish(p_user uuid, p_ministry public.ministry)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select not public.coordinates_ministry_somewhere(p_user, p_ministry)
     and (public.has_unused_coordinator_invitation(p_user, p_ministry)
          or public.has_unused_new_parish_approval(p_user, p_ministry));
$$;

-- Coordenador da pastoral sem paróquia: pode pedir entrada pelo código (RF-22, RN-03).
create or replace function public.is_parishless_coordinator(p_user uuid, p_ministry public.ministry)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select not public.coordinates_ministry_somewhere(p_user, p_ministry)
     and (public.has_unused_coordinator_invitation(p_user, p_ministry)
          or public.has_unused_new_parish_approval(p_user, p_ministry)
          or public.was_coordinator(p_user, p_ministry));
$$;

-- Situação de quem está logado em cada pastoral que coordena sem paróquia (tela inicial).
create or replace function public.my_parishless_ministries()
returns table (
  ministry public.ministry,
  can_create boolean,
  new_parish_request_id uuid,
  new_parish_request_status public.request_status,
  new_parish_request_name text,
  join_request_id uuid,
  join_parish_name text,
  join_parish_code text
)
language sql stable security definer set search_path = ''
as $$
  select
    v.ministry,
    public.can_create_parish(auth.uid(), v.ministry),
    r.id, r.status, r.parish_name,
    j.id, p.name, p.code
  from unnest(enum_range(null::public.ministry)) as v (ministry)
  left join lateral (
    select r.id, r.status, r.parish_name from public.new_parish_request r
    where r.user_id = auth.uid() and r.ministry = v.ministry and r.parish_id is null
      and r.status in ('PENDING', 'APPROVED', 'REJECTED')
    order by r.created_at desc limit 1
  ) r on true
  left join lateral (
    select j.id, j.parish_id from public.join_request j
    where j.user_id = auth.uid() and j.ministry = v.ministry and j.status = 'PENDING'
    order by j.created_at desc limit 1
  ) j on true
  left join public.parish p on p.id = j.parish_id
  where auth.uid() is not null and public.is_parishless_coordinator(auth.uid(), v.ministry)
  order by v.ministry;
$$;

-- ---------------------------------------------------------------------------
-- Busca de paróquias e dioceses
-- ---------------------------------------------------------------------------

-- Paróquias parecidas antes de cadastrar (RF-21): mesma cidade com palavras do nome em comum,
-- ou o mesmo nome no estado. Palavras comuns ("paróquia", "nossa senhora", "são") não contam.
create or replace function public.find_similar_parishes(p_name text, p_state text, p_city text)
returns table (id uuid, code text, name text, city text, state char(2), neighborhood text)
language sql stable security definer set search_path = ''
as $$
  with words as (
    select distinct w
    from regexp_split_to_table(public.normalize_name(coalesce(p_name, '')), '[^a-z0-9]+') as w
    where length(w) > 2
      and w not in ('paroquia', 'nossa', 'senhora', 'sra', 'sao', 'santo', 'santa', 'dos', 'das', 'igreja', 'matriz')
  ),
  candidates as (
    select p.*,
      (select count(*) from words where public.normalize_name(p.name) ~ ('\m' || words.w || '\M')) as score,
      public.normalize_name(p.name) = public.normalize_name(p_name) as same_name
    from public.parish p
    where auth.uid() is not null and p.active and p.state = upper(trim(p_state))
      and (public.normalize_name(p.city) = public.normalize_name(p_city)
           or public.normalize_name(p.name) = public.normalize_name(p_name))
  )
  select c.id, c.code, c.name, c.city, c.state, c.neighborhood
  from candidates c
  where c.same_name or c.score > 0 or not exists (select 1 from words)
  order by c.same_name desc, c.score desc, c.name
  limit 5;
$$;

-- Paróquia pelo código (RF-46). Aceita "7k3qx9" ou "par-7k3qx9".
create or replace function public.find_parish_by_code(p_code text)
returns table (
  id uuid, code text, name text, city text, state char(2), neighborhood text,
  diocese_name text, community_count bigint, coordinated_ministries public.ministry[]
)
language sql stable security definer set search_path = ''
as $$
  with normalized as (
    select case when c like 'PAR-%' then c else 'PAR-' || c end as code
    from (select upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g')) as c) s
  )
  select p.id, p.code, p.name, p.city, p.state, p.neighborhood, d.name,
    (select count(*) from public.community c where c.parish_id = p.id and c.active),
    array(
      select distinct m.ministry from public.membership m
      where m.parish_id = p.id and m.status = 'ACTIVE' and m.role = 'COORDINATOR'
      order by m.ministry
    )
  from public.parish p
  join normalized n on n.code = p.code
  left join public.diocese d on d.id = p.diocese_id
  where auth.uid() is not null and p.active;
$$;

-- Dioceses pelo nome (RF-43): as revisadas e as que a própria pessoa digitou.
create or replace function public.search_dioceses(p_query text)
returns table (id uuid, name text, state char(2), region text, reviewed boolean)
language sql stable security definer set search_path = ''
as $$
  select d.id, d.name, d.state, d.region, d.reviewed
  from public.diocese d
  where auth.uid() is not null
    and length(public.normalize_name(p_query)) >= 2
    and (d.reviewed or d.created_by = auth.uid())
    and public.normalize_name(d.name) like '%' || public.normalize_name(p_query) || '%'
  order by d.reviewed desc, d.name
  limit 10;
$$;

-- Diocese escolhida da lista ou digitada. Digitada: reaproveita se já existir com o mesmo nome;
-- senão entra pendente de revisão do Master.
create or replace function public.resolve_diocese(p_diocese_id uuid, p_diocese_name text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text := public.clean_text(p_diocese_name);
  v_id uuid;
begin
  if p_diocese_id is not null then
    -- Qualquer diocese existente serve (a lista é pública); a busca é que esconde as não revisadas
    -- de outras pessoas. Assim, editar uma paróquia mantém a diocese que outro coordenador digitou.
    select d.id into v_id from public.diocese d where d.id = p_diocese_id;
    if v_id is null then
      raise exception 'Diocese não encontrada.';
    end if;
    return v_id;
  end if;
  if v_name is null then
    raise exception 'Informe a diocese.';
  end if;
  if length(v_name) > 120 then
    raise exception 'O nome da diocese está muito longo.';
  end if;
  select d.id into v_id from public.diocese d where public.normalize_name(d.name) = public.normalize_name(v_name);
  if v_id is null then
    insert into public.diocese (name, reviewed, created_by) values (v_name, false, auth.uid()) returning id into v_id;
  end if;
  return v_id;
end;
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
  if not (public.current_user_is_master() or public.coordinates_parish(p_parish_id)) then
    raise exception 'Só a coordenação da paróquia edita as comunidades.';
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
     or not (public.current_user_is_master() or public.coordinates_parish(v_community.parish_id)) then
    raise exception 'Só a coordenação da paróquia edita as comunidades.';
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

-- Cadastra a paróquia com a Matriz e as outras comunidades (RF-40, RF-41, RF-44). p_data:
--   ministry (pastoral de quem cadastra; o Master pode omitir), name, state, city, city_ibge_code,
--   neighborhood, diocese_id ou diocese_name, deanery,
--   main_church {name, abbreviation, address}, communities [{name, abbreviation, address}].
-- Quem cadastra vira coordenador "Principal" da pastoral.
create or replace function public.create_parish(p_data jsonb)
returns table (id uuid, code text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_is_master boolean := public.current_user_is_master();
  v_ministry public.ministry := nullif(p_data ->> 'ministry', '')::public.ministry;
  v_name text := public.clean_text(p_data ->> 'name');
  v_state text := upper(trim(coalesce(p_data ->> 'state', '')));
  v_city text := public.clean_text(p_data ->> 'city');
  v_diocese_id uuid;
  v_parish public.parish;
  v_community jsonb;
  v_abbreviations text[] := '{}';
  v_abbreviation text;
  v_communities jsonb := coalesce(p_data -> 'communities', '[]'::jsonb);
  v_request_id uuid;
  v_uses_invitation boolean;
begin
  if auth.uid() is null then
    raise exception 'Faça login para cadastrar a paróquia.';
  end if;
  if v_ministry is null and not v_is_master then
    raise exception 'Informe a pastoral que você coordena.';
  end if;
  if v_ministry is not null and not public.can_create_parish(auth.uid(), v_ministry) then
    if public.coordinates_ministry_somewhere(auth.uid(), v_ministry) then
      raise exception 'Você já coordena essa pastoral em uma paróquia.';
    elsif public.was_coordinator(auth.uid(), v_ministry) then
      raise exception 'Para cadastrar uma paróquia nova, peça autorização ao Master.';
    elsif not v_is_master then
      raise exception 'Só coordenadores convidados pelo Master cadastram paróquias.';
    end if;
  end if;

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

  v_diocese_id := public.resolve_diocese(nullif(p_data ->> 'diocese_id', '')::uuid, p_data ->> 'diocese_name');

  insert into public.parish (name, state, city, city_ibge_code, neighborhood, diocese_id, deanery, created_by)
  values (
    v_name, v_state, v_city,
    nullif(p_data ->> 'city_ibge_code', '')::integer,
    public.clean_text(p_data ->> 'neighborhood'),
    v_diocese_id,
    public.clean_text(p_data ->> 'deanery'),
    auth.uid()
  )
  returning * into v_parish;

  insert into public.community (parish_id, name, abbreviation, address, is_main_church)
  values (
    v_parish.id,
    public.clean_text(p_data -> 'main_church' ->> 'name'),
    upper(trim(p_data -> 'main_church' ->> 'abbreviation')),
    public.clean_text(p_data -> 'main_church' ->> 'address'),
    true
  );
  insert into public.community (parish_id, name, abbreviation, address)
  select v_parish.id, public.clean_text(c ->> 'name'), upper(trim(c ->> 'abbreviation')), public.clean_text(c ->> 'address')
  from jsonb_array_elements(v_communities) as c;

  if v_ministry is not null and not public.coordinates_ministry_somewhere(auth.uid(), v_ministry) then
    -- O convite novo do Master se "gasta" com o vínculo criado abaixo; sem ele, quem
    -- autorizou foi o pedido aprovado, que fica marcado como usado.
    v_uses_invitation := public.has_unused_coordinator_invitation(auth.uid(), v_ministry);

    insert into public.membership (user_id, role, ministry, parish_id, is_lead, created_by)
    values (auth.uid(), 'COORDINATOR', v_ministry, v_parish.id, true, auth.uid());

    if not v_uses_invitation then
      select r.id into v_request_id from public.new_parish_request r
      where r.user_id = auth.uid() and r.ministry = v_ministry and r.status = 'APPROVED' and r.parish_id is null
      order by r.decided_at
      limit 1;
      update public.new_parish_request r set parish_id = v_parish.id where r.id = v_request_id;
    end if;
  end if;

  perform public.log_audit('PARISH_CREATED', 'parish', v_parish.id, v_parish.id,
    jsonb_build_object('code', v_parish.code, 'ministry', v_ministry, 'communities', v_abbreviations));
  return query select v_parish.id, v_parish.code;
end;
$$;

-- Edita os dados da paróquia (RF-27, RF-14). O código nunca muda (RN-06).
create or replace function public.update_parish(p_parish_id uuid, p_data jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text := public.clean_text(p_data ->> 'name');
  v_state text := upper(trim(coalesce(p_data ->> 'state', '')));
  v_city text := public.clean_text(p_data ->> 'city');
  v_diocese_id uuid;
begin
  if not (public.current_user_is_master() or public.coordinates_parish(p_parish_id)) then
    raise exception 'Só a coordenação da paróquia edita os dados dela.';
  end if;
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
  v_diocese_id := public.resolve_diocese(nullif(p_data ->> 'diocese_id', '')::uuid, p_data ->> 'diocese_name');

  update public.parish
  set name = v_name,
      state = v_state,
      city = v_city,
      city_ibge_code = nullif(p_data ->> 'city_ibge_code', '')::integer,
      neighborhood = public.clean_text(p_data ->> 'neighborhood'),
      diocese_id = v_diocese_id,
      deanery = public.clean_text(p_data ->> 'deanery')
  where id = p_parish_id;
  perform public.log_audit('PARISH_UPDATED', 'parish', p_parish_id, p_parish_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Pedido de entrada pelo código (RF-22)
-- ---------------------------------------------------------------------------

create or replace function public.request_to_join_parish(p_code text, p_ministry public.ministry)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_parish_id uuid;
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Faça login para pedir entrada.';
  end if;
  if public.coordinates_ministry_somewhere(auth.uid(), p_ministry) then
    raise exception 'Você já coordena essa pastoral em uma paróquia.';
  end if;
  if not public.is_parishless_coordinator(auth.uid(), p_ministry) then
    raise exception 'Só coordenadores convidados pelo Master pedem entrada numa paróquia.';
  end if;
  select f.id into v_parish_id from public.find_parish_by_code(p_code) f;
  if v_parish_id is null then
    raise exception 'Não encontramos paróquia com esse código.';
  end if;
  if exists (
    select 1 from public.join_request j
    where j.user_id = auth.uid() and j.ministry = p_ministry and j.status = 'PENDING'
  ) then
    raise exception 'Você já tem um pedido de entrada pendente para essa pastoral. Cancele antes de pedir outro.';
  end if;

  insert into public.join_request (user_id, parish_id, ministry)
  values (auth.uid(), v_parish_id, p_ministry)
  returning id into v_id;
  perform public.log_audit('JOIN_REQUEST_CREATED', 'join_request', v_id, v_parish_id,
    jsonb_build_object('ministry', p_ministry));
  return v_id;
end;
$$;

create or replace function public.cancel_join_request(p_request_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_parish_id uuid;
begin
  update public.join_request set status = 'CANCELED', decided_at = now()
  where id = p_request_id and user_id = auth.uid() and status = 'PENDING'
  returning parish_id into v_parish_id;
  if v_parish_id is null then
    raise exception 'Pedido não encontrado ou já decidido.';
  end if;
  perform public.log_audit('JOIN_REQUEST_CANCELED', 'join_request', p_request_id, v_parish_id);
end;
$$;

-- Qualquer coordenador da paróquia (de qualquer pastoral) ou o Master aprova ou recusa.
create or replace function public.decide_join_request(p_request_id uuid, p_approve boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_request public.join_request;
begin
  select * into v_request from public.join_request where id = p_request_id and status = 'PENDING' for update;
  if v_request.id is null then
    raise exception 'Pedido não encontrado ou já decidido.';
  end if;
  if not (public.current_user_is_master() or public.coordinates_parish(v_request.parish_id)) then
    raise exception 'Só a coordenação da paróquia decide esse pedido.';
  end if;

  if p_approve then
    if public.coordinates_ministry_somewhere(v_request.user_id, v_request.ministry) then
      raise exception 'Essa pessoa já coordena essa pastoral em uma paróquia.';
    end if;
    -- Primeiro coordenador da pastoral na paróquia fica com o título "Principal".
    insert into public.membership (user_id, role, ministry, parish_id, is_lead, created_by)
    values (
      v_request.user_id, 'COORDINATOR', v_request.ministry, v_request.parish_id,
      not exists (
        select 1 from public.membership m
        where m.parish_id = v_request.parish_id and m.ministry = v_request.ministry
          and m.role = 'COORDINATOR' and m.status = 'ACTIVE'
      ),
      auth.uid()
    );
  end if;

  update public.join_request
  set status = case when p_approve then 'APPROVED' else 'REJECTED' end::public.request_status,
      decided_by = auth.uid(), decided_at = now()
  where id = p_request_id;
  perform public.log_audit(case when p_approve then 'JOIN_REQUEST_APPROVED' else 'JOIN_REQUEST_REJECTED' end,
    'join_request', p_request_id, v_request.parish_id,
    jsonb_build_object('user_id', v_request.user_id, 'ministry', v_request.ministry));
end;
$$;

-- Pedidos pendentes que quem está logado pode decidir (tela de aprovações e área do Master).
create or replace function public.pending_join_requests()
returns table (
  id uuid, created_at timestamptz, ministry public.ministry,
  parish_id uuid, parish_name text, parish_code text,
  requester_name text, requester_email text
)
language sql stable security definer set search_path = ''
as $$
  select j.id, j.created_at, j.ministry, p.id, p.name, p.code, u.name, u.email
  from public.join_request j
  join public.parish p on p.id = j.parish_id
  join public.profile u on u.id = j.user_id
  where j.status = 'PENDING'
    and (public.current_user_is_master() or public.coordinates_parish(j.parish_id))
  order by j.created_at;
$$;

-- ---------------------------------------------------------------------------
-- Pedido de nova paróquia (RF-26): coordenador que saiu pede autorização ao Master
-- ---------------------------------------------------------------------------

create or replace function public.request_new_parish(
  p_ministry public.ministry,
  p_parish_name text,
  p_state text,
  p_city text,
  p_message text default null
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Faça login para pedir autorização.';
  end if;
  if public.coordinates_ministry_somewhere(auth.uid(), p_ministry) then
    raise exception 'Você já coordena essa pastoral em uma paróquia.';
  end if;
  if public.can_create_parish(auth.uid(), p_ministry) then
    raise exception 'Você já pode cadastrar a paróquia.';
  end if;
  if not public.was_coordinator(auth.uid(), p_ministry) then
    raise exception 'Só coordenadores que saíram de uma paróquia pedem autorização.';
  end if;
  if public.clean_text(p_parish_name) is null then
    raise exception 'Informe o nome da paróquia.';
  end if;
  if not public.is_brazilian_state(upper(trim(coalesce(p_state, '')))) then
    raise exception 'Escolha o estado.';
  end if;
  if public.clean_text(p_city) is null then
    raise exception 'Informe a cidade.';
  end if;
  if length(coalesce(p_message, '')) > 500 then
    raise exception 'A mensagem está muito longa.';
  end if;
  if exists (
    select 1 from public.new_parish_request r
    where r.user_id = auth.uid() and r.ministry = p_ministry and r.status = 'PENDING'
  ) then
    raise exception 'Você já tem um pedido aguardando o Master.';
  end if;

  insert into public.new_parish_request (user_id, ministry, parish_name, state, city, message)
  values (auth.uid(), p_ministry, public.clean_text(p_parish_name), upper(trim(p_state)),
          public.clean_text(p_city), public.clean_text(p_message))
  returning id into v_id;
  perform public.log_audit('NEW_PARISH_REQUESTED', 'new_parish_request', v_id, null,
    jsonb_build_object('ministry', p_ministry, 'parish_name', public.clean_text(p_parish_name)));
  return v_id;
end;
$$;

create or replace function public.cancel_new_parish_request(p_request_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.new_parish_request set status = 'CANCELED', decided_at = now()
  where id = p_request_id and user_id = auth.uid() and status = 'PENDING';
  if not found then
    raise exception 'Pedido não encontrado ou já decidido.';
  end if;
  perform public.log_audit('NEW_PARISH_REQUEST_CANCELED', 'new_parish_request', p_request_id, null);
end;
$$;

create or replace function public.decide_new_parish_request(p_request_id uuid, p_approve boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.current_user_is_master() then
    raise exception 'Só o Master autoriza paróquias novas.';
  end if;
  update public.new_parish_request
  set status = case when p_approve then 'APPROVED' else 'REJECTED' end::public.request_status,
      decided_by = auth.uid(), decided_at = now()
  where id = p_request_id and status = 'PENDING';
  if not found then
    raise exception 'Pedido não encontrado ou já decidido.';
  end if;
  perform public.log_audit(case when p_approve then 'NEW_PARISH_REQUEST_APPROVED' else 'NEW_PARISH_REQUEST_REJECTED' end,
    'new_parish_request', p_request_id, null);
end;
$$;

-- ---------------------------------------------------------------------------
-- Sair da paróquia (RF-26, RF-51, RN-03 a RN-05)
-- ---------------------------------------------------------------------------

-- Encerra um vínculo próprio de coordenação ou liderança. O vínculo de Admin de Paróquia só o
-- Master remove (RF-12). Se sair o último coordenador, a pastoral aparece para o Master.
create or replace function public.leave_membership(p_membership_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_membership public.membership;
begin
  select * into v_membership from public.membership
  where id = p_membership_id and user_id = auth.uid() and status = 'ACTIVE';
  if v_membership.id is null then
    raise exception 'Vínculo não encontrado.';
  end if;
  if v_membership.role = 'PARISH_ADMIN' then
    raise exception 'O vínculo de Admin de Paróquia só é removido pelo Master.';
  end if;
  update public.membership set status = 'ENDED', ended_at = now() where id = p_membership_id;
  perform public.log_audit('MEMBERSHIP_ENDED', 'membership', p_membership_id, v_membership.parish_id,
    jsonb_build_object('role', v_membership.role, 'ministry', v_membership.ministry, 'by', 'self'));
end;
$$;

-- ---------------------------------------------------------------------------
-- Área do Master (RF-13, RF-14, RF-43, RN-05)
-- ---------------------------------------------------------------------------

create or replace function public.master_overview()
returns table (
  parishes bigint, altar_servers bigint, pending_new_parish_requests bigint,
  pending_join_requests bigint, unreviewed_dioceses bigint
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.current_user_is_master() then
    raise exception 'Só o Master vê esse resumo.';
  end if;
  return query select
    (select count(*) from public.parish where active),
    (select count(*) from public.altar_server where active),
    (select count(*) from public.new_parish_request where status = 'PENDING'),
    (select count(*) from public.join_request where status = 'PENDING'),
    (select count(*) from public.diocese where not reviewed);
end;
$$;

-- Pastorais com gente (lideranças, servidores ou coordenação antiga) e sem coordenador ativo.
create or replace function public.ministries_without_coordinator()
returns table (parish_id uuid, parish_name text, parish_code text, ministry public.ministry)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.name, p.code, v.ministry
  from public.parish p
  cross join unnest(enum_range(null::public.ministry)) as v (ministry)
  where public.current_user_is_master() and p.active
    and (
      exists (select 1 from public.membership m
              where m.parish_id = p.id and m.ministry = v.ministry
                and (m.status = 'ACTIVE' or m.role = 'COORDINATOR'))
      or exists (select 1 from public.altar_server s where s.parish_id = p.id and s.ministry = v.ministry and s.active)
    )
    and not exists (
      select 1 from public.membership m
      where m.parish_id = p.id and m.ministry = v.ministry and m.role = 'COORDINATOR' and m.status = 'ACTIVE'
    )
  order by p.name, v.ministry;
$$;

-- Lista de paróquias com contagens (área do Master).
create or replace function public.master_parishes()
returns table (
  id uuid, code text, name text, city text, state char(2),
  community_count bigint, ministry_count bigint, diocese_name text, diocese_reviewed boolean
)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.code, p.name, p.city, p.state,
    (select count(*) from public.community c where c.parish_id = p.id and c.active),
    (select count(distinct m.ministry) from public.membership m
     where m.parish_id = p.id and m.status = 'ACTIVE' and m.ministry is not null),
    d.name, d.reviewed
  from public.parish p
  left join public.diocese d on d.id = p.diocese_id
  where public.current_user_is_master() and p.active
  order by p.name;
$$;

-- Revisa uma diocese digitada: confirma (com o nome corrigido) ou junta com outra da lista.
create or replace function public.review_diocese(p_diocese_id uuid, p_name text, p_state text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text := public.clean_text(p_name);
begin
  if not public.current_user_is_master() then
    raise exception 'Só o Master revisa dioceses.';
  end if;
  if v_name is null then
    raise exception 'Informe o nome da diocese.';
  end if;
  if exists (
    select 1 from public.diocese d
    where public.normalize_name(d.name) = public.normalize_name(v_name) and d.id <> p_diocese_id
  ) then
    raise exception 'Já existe uma diocese com esse nome. Use "Juntar" para unir as duas.';
  end if;
  if nullif(trim(coalesce(p_state, '')), '') is not null and not public.is_brazilian_state(upper(trim(p_state))) then
    raise exception 'Estado inválido.';
  end if;
  update public.diocese
  set name = v_name, state = coalesce(upper(nullif(trim(p_state), '')), state), reviewed = true
  where id = p_diocese_id;
  if not found then
    raise exception 'Diocese não encontrada.';
  end if;
  perform public.log_audit('DIOCESE_REVIEWED', 'diocese', p_diocese_id, null, jsonb_build_object('name', v_name));
end;
$$;

create or replace function public.merge_diocese(p_from uuid, p_into uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.current_user_is_master() then
    raise exception 'Só o Master revisa dioceses.';
  end if;
  if p_from = p_into or not exists (select 1 from public.diocese where id = p_into) then
    raise exception 'Escolha outra diocese.';
  end if;
  update public.parish set diocese_id = p_into where diocese_id = p_from;
  delete from public.diocese where id = p_from;
  if not found then
    raise exception 'Diocese não encontrada.';
  end if;
  perform public.log_audit('DIOCESE_MERGED', 'diocese', p_into, null, jsonb_build_object('from', p_from));
end;
$$;

-- ---------------------------------------------------------------------------
-- Permissões de execução
-- ---------------------------------------------------------------------------

-- Funções auxiliares: só usadas por dentro das RPCs.
revoke execute on function public.coordinates_ministry_somewhere(uuid, public.ministry) from public, anon, authenticated;
revoke execute on function public.has_unused_coordinator_invitation(uuid, public.ministry) from public, anon, authenticated;
revoke execute on function public.has_unused_new_parish_approval(uuid, public.ministry) from public, anon, authenticated;
revoke execute on function public.was_coordinator(uuid, public.ministry) from public, anon, authenticated;
revoke execute on function public.can_create_parish(uuid, public.ministry) from public, anon, authenticated;
revoke execute on function public.is_parishless_coordinator(uuid, public.ministry) from public, anon, authenticated;
revoke execute on function public.resolve_diocese(uuid, text) from public, anon, authenticated;

-- RPCs chamadas pelo app (só com login).
revoke execute on function public.my_parishless_ministries() from public, anon;
revoke execute on function public.find_similar_parishes(text, text, text) from public, anon;
revoke execute on function public.find_parish_by_code(text) from public, anon;
revoke execute on function public.search_dioceses(text) from public, anon;
revoke execute on function public.save_community(uuid, uuid, text, text, text) from public, anon;
revoke execute on function public.set_community_active(uuid, boolean) from public, anon;
revoke execute on function public.create_parish(jsonb) from public, anon;
revoke execute on function public.update_parish(uuid, jsonb) from public, anon;
revoke execute on function public.request_to_join_parish(text, public.ministry) from public, anon;
revoke execute on function public.cancel_join_request(uuid) from public, anon;
revoke execute on function public.decide_join_request(uuid, boolean) from public, anon;
revoke execute on function public.pending_join_requests() from public, anon;
revoke execute on function public.request_new_parish(public.ministry, text, text, text, text) from public, anon;
revoke execute on function public.cancel_new_parish_request(uuid) from public, anon;
revoke execute on function public.decide_new_parish_request(uuid, boolean) from public, anon;
revoke execute on function public.leave_membership(uuid) from public, anon;
revoke execute on function public.master_overview() from public, anon;
revoke execute on function public.ministries_without_coordinator() from public, anon;
revoke execute on function public.master_parishes() from public, anon;
revoke execute on function public.review_diocese(uuid, text, text) from public, anon;
revoke execute on function public.merge_diocese(uuid, uuid) from public, anon;

grant execute on function public.my_parishless_ministries() to authenticated;
grant execute on function public.find_similar_parishes(text, text, text) to authenticated;
grant execute on function public.find_parish_by_code(text) to authenticated;
grant execute on function public.search_dioceses(text) to authenticated;
grant execute on function public.save_community(uuid, uuid, text, text, text) to authenticated;
grant execute on function public.set_community_active(uuid, boolean) to authenticated;
grant execute on function public.create_parish(jsonb) to authenticated;
grant execute on function public.update_parish(uuid, jsonb) to authenticated;
grant execute on function public.request_to_join_parish(text, public.ministry) to authenticated;
grant execute on function public.cancel_join_request(uuid) to authenticated;
grant execute on function public.decide_join_request(uuid, boolean) to authenticated;
grant execute on function public.pending_join_requests() to authenticated;
grant execute on function public.request_new_parish(public.ministry, text, text, text, text) to authenticated;
grant execute on function public.cancel_new_parish_request(uuid) to authenticated;
grant execute on function public.decide_new_parish_request(uuid, boolean) to authenticated;
grant execute on function public.leave_membership(uuid) to authenticated;
grant execute on function public.master_overview() to authenticated;
grant execute on function public.ministries_without_coordinator() to authenticated;
grant execute on function public.master_parishes() to authenticated;
grant execute on function public.review_diocese(uuid, text, text) to authenticated;
grant execute on function public.merge_diocese(uuid, uuid) to authenticated;

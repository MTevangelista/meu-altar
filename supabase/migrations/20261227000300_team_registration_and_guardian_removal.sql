-- Meu Altar — cadastro direto pela equipe e remoção de responsável sem conta (RN-08, RF-65, RF-65a)

-- ---------------------------------------------------------------------------
-- Servidor novo só entra pelas funções: convite (register_altar_server) ou equipe (create_altar_server)
-- ---------------------------------------------------------------------------

drop policy altar_server_insert on public.altar_server;
revoke insert on public.altar_server from authenticated;

-- ---------------------------------------------------------------------------
-- Cadastro direto pela equipe
-- ---------------------------------------------------------------------------

-- Pela equipe que gerencia a comunidade de origem (Admin, coordenação da pastoral, liderança da comunidade).
-- O servidor nasce sem conta e sem habilidades. p_data:
--   home_community_id, ministry, full_name, display_name, birth_date, phone,
--   role (Coroinhas e Cerimoniários), other_community_ids[], availability [{weekday, shift}],
--   guardians [{name, phone, relationship}]: opcionais, inclusive para menores. Entram sem conta e sem
--   consentimento, porque a equipe não autoriza por ninguém (RF-65).
create function public.create_altar_server(p_data jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_community public.community;
  v_ministry public.ministry := nullif(p_data ->> 'ministry', '')::public.ministry;
  v_birth_date date := nullif(p_data ->> 'birth_date', '')::date;
  v_role public.altar_server_role := nullif(p_data ->> 'role', '')::public.altar_server_role;
  v_guardians jsonb := coalesce(p_data -> 'guardians', '[]'::jsonb);
  v_server_id uuid;
begin
  select * into v_community from public.community where id = nullif(p_data ->> 'home_community_id', '')::uuid;
  if v_community.id is null or v_ministry is null or not public.manages_community(v_community.id, v_ministry) then
    raise exception 'Você não pode cadastrar servidores nessa comunidade e pastoral.';
  end if;
  if not v_community.active then
    raise exception 'Essa comunidade está desativada.';
  end if;
  if v_birth_date is null or v_birth_date > current_date or v_birth_date < current_date - interval '100 years' then
    raise exception 'Informe uma data de nascimento válida.';
  end if;
  if v_ministry = 'ALTAR_SERVERS' and v_role is null then
    raise exception 'Escolha o cargo: Coroinha ou Cerimoniário.';
  end if;
  if v_ministry <> 'ALTAR_SERVERS' then
    v_role := null;
  end if;
  if jsonb_typeof(v_guardians) <> 'array' then
    raise exception 'Lista de responsáveis inválida.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_guardians) g
    where length(trim(coalesce(g ->> 'name', ''))) = 0 or length(trim(coalesce(g ->> 'phone', ''))) = 0
  ) then
    raise exception 'Informe nome e telefone de cada responsável.';
  end if;

  begin
    insert into public.altar_server (
      parish_id, home_community_id, ministry, full_name, display_name, birth_date, phone, role, created_by
    )
    values (
      v_community.parish_id, v_community.id, v_ministry,
      trim(coalesce(p_data ->> 'full_name', '')), coalesce(p_data ->> 'display_name', ''), v_birth_date,
      nullif(trim(coalesce(p_data ->> 'phone', '')), ''), v_role, auth.uid()
    )
    returning id into v_server_id;
  exception
    when unique_violation then
      raise exception 'Já existe um servidor com esse nome na escala. Use outro sobrenome.';
    when check_violation then
      raise exception 'Preencha o nome completo e o nome na escala com nome e sobrenome.';
  end;

  insert into public.guardian (altar_server_id, name, phone, relationship)
  select v_server_id, trim(g ->> 'name'), trim(g ->> 'phone'), nullif(trim(coalesce(g ->> 'relationship', '')), '')
  from jsonb_array_elements(v_guardians) g;

  -- Outras comunidades: só as ativas da paróquia, sem a de origem.
  insert into public.altar_server_community (altar_server_id, community_id)
  select distinct v_server_id, c.id
  from jsonb_array_elements_text(coalesce(p_data -> 'other_community_ids', '[]'::jsonb)) as picked(id)
  join public.community c on c.id = picked.id::uuid
  where c.parish_id = v_community.parish_id and c.active and c.id <> v_community.id;

  insert into public.availability (altar_server_id, weekday, shift)
  select distinct v_server_id, (a ->> 'weekday')::smallint, (a ->> 'shift')::public.shift
  from jsonb_array_elements(coalesce(p_data -> 'availability', '[]'::jsonb)) a;

  -- Sem dados pessoais no registro.
  perform public.log_audit('ALTAR_SERVER_CREATED', 'altar_server', v_server_id, v_community.parish_id,
    jsonb_build_object(
      'minor', v_birth_date > current_date - interval '18 years',
      'guardians', jsonb_array_length(v_guardians)
    ));
  return v_server_id;
end;
$$;

-- Nome na escala já usado na pastoral da paróquia (RF-68), antes de o servidor existir.
create function public.find_new_altar_server_name_conflict(
  p_community_id uuid,
  p_ministry public.ministry,
  p_display_name text
)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select other.display_name || ' (' || c.abbreviation || ')'
  from public.community home
  join public.altar_server other on other.parish_id = home.parish_id and other.ministry = p_ministry
  join public.community c on c.id = other.home_community_id
  where home.id = p_community_id
    and public.manages_community(home.id, p_ministry)
    and other.display_name_normalized = public.normalize_name(regexp_replace(trim(p_display_name), '\s+', ' ', 'g'))
  limit 1;
$$;

-- ---------------------------------------------------------------------------
-- Corrigir os dados: mesma função de antes, com a regra nova para os responsáveis
-- ---------------------------------------------------------------------------

create or replace function public.update_altar_server(p_altar_server_id uuid, p_data jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_server public.altar_server;
  v_is_team boolean;
  v_birth_date date;
  v_is_minor boolean;
  v_role public.altar_server_role;
  v_consent boolean := coalesce((p_data ->> 'consent')::boolean, false);
  v_guardians jsonb := coalesce(p_data -> 'guardians', '[]'::jsonb);
  v_removed jsonb := coalesce(p_data -> 'removed_guardian_ids', '[]'::jsonb);
  v_guardian jsonb;
  v_removed_skills int := 0;
  v_new_consents int := 0;
  v_removed_guardians int := 0;
begin
  select * into v_server from public.altar_server where id = p_altar_server_id for update;
  v_is_team := public.manages_altar_server(p_altar_server_id);
  if v_server.id is null or not (v_is_team or public.is_self_or_guardian(p_altar_server_id)) then
    raise exception 'Servidor não encontrado.';
  end if;
  if not v_server.active and not v_is_team then
    raise exception 'Este cadastro está desativado. Fale com a coordenação.';
  end if;

  v_birth_date := case when p_data ? 'birth_date' then nullif(p_data ->> 'birth_date', '')::date else v_server.birth_date end;
  if v_birth_date is null or v_birth_date > current_date or v_birth_date < current_date - interval '100 years' then
    raise exception 'Informe uma data de nascimento válida.';
  end if;
  v_is_minor := v_birth_date > current_date - interval '18 years';
  if v_is_minor and v_server.user_id is not null then
    raise exception 'Quem tem conta própria precisa ter 18 anos ou mais. Confira a data de nascimento.';
  end if;

  v_role := v_server.role;
  if v_server.ministry = 'ALTAR_SERVERS' and nullif(p_data ->> 'role', '') is not null then
    v_role := (p_data ->> 'role')::public.altar_server_role;
  end if;
  if v_role is distinct from v_server.role and not v_is_team then
    raise exception 'Só a coordenação ou a liderança da comunidade corrige o cargo.';
  end if;

  begin
    update public.altar_server
    set full_name = case when p_data ? 'full_name' then trim(coalesce(p_data ->> 'full_name', '')) else full_name end,
        display_name = case when p_data ? 'display_name' then coalesce(p_data ->> 'display_name', '') else display_name end,
        birth_date = v_birth_date,
        phone = case when p_data ? 'phone' then nullif(trim(coalesce(p_data ->> 'phone', '')), '') else phone end,
        role = v_role
    where id = p_altar_server_id;
  exception
    when unique_violation then
      raise exception 'Já existe um servidor com esse nome na escala. Use outro sobrenome.';
    when check_violation then
      raise exception 'Preencha o nome completo e o nome na escala com nome e sobrenome.';
  end;

  -- Quem deixa de ser cerimoniário perde as funções de cerimoniário (RF-66). Se não sobrar nenhuma
  -- habilidade, volta para a lista "Aguardando habilidades".
  if v_server.role = 'MASTER_OF_CEREMONIES' and v_role = 'SERVER' then
    delete from public.altar_server_skill a
    using public.skill k
    where a.altar_server_id = p_altar_server_id and k.id = a.skill_id and k.master_of_ceremonies_only;
    get diagnostics v_removed_skills = row_count;
    if v_removed_skills > 0
      and not exists (select 1 from public.altar_server_skill where altar_server_id = p_altar_server_id)
    then
      update public.altar_server set skills_set_at = null where id = p_altar_server_id;
    end if;
  end if;

  -- Responsáveis (RN-08)
  if jsonb_typeof(v_guardians) <> 'array' or jsonb_typeof(v_removed) <> 'array' then
    raise exception 'Lista de responsáveis inválida.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_guardians) g
    where length(trim(coalesce(g ->> 'name', ''))) = 0 or length(trim(coalesce(g ->> 'phone', ''))) = 0
  ) then
    raise exception 'Informe nome e telefone de cada responsável.';
  end if;
  if exists (
    select 1
    from (
      select g ->> 'id' as id from jsonb_array_elements(v_guardians) g where nullif(g ->> 'id', '') is not null
      union all
      select removed.id from jsonb_array_elements_text(v_removed) as removed(id)
    ) as referenced
    where not exists (
      select 1 from public.guardian
      where altar_server_id = p_altar_server_id and guardian.id = referenced.id::uuid
    )
  ) then
    raise exception 'Responsável não encontrado. Atualize a página.';
  end if;
  -- O vínculo com a conta não se perde por aqui. Quem não tem conta pode sair, mesmo já tendo autorizado.
  if exists (
    select 1
    from jsonb_array_elements_text(v_removed) as removed(id)
    join public.guardian g on g.id = removed.id::uuid
    where g.user_id is not null
  ) then
    raise exception 'Quem tem conta ligada ao servidor não pode ser removido. Corrija o nome e o telefone.';
  end if;

  delete from public.guardian
  where altar_server_id = p_altar_server_id
    and id in (select removed.id::uuid from jsonb_array_elements_text(v_removed) as removed(id));
  get diagnostics v_removed_guardians = row_count;

  for v_guardian in select * from jsonb_array_elements(v_guardians) loop
    if nullif(v_guardian ->> 'id', '') is null then
      insert into public.guardian (altar_server_id, name, phone, relationship)
      values (
        p_altar_server_id,
        trim(v_guardian ->> 'name'),
        trim(v_guardian ->> 'phone'),
        nullif(trim(coalesce(v_guardian ->> 'relationship', '')), '')
      );
    else
      update public.guardian
      set name = trim(v_guardian ->> 'name'),
          phone = trim(v_guardian ->> 'phone'),
          relationship = case when v_guardian ? 'relationship'
                              then nullif(trim(coalesce(v_guardian ->> 'relationship', '')), '')
                              else relationship end
      where id = (v_guardian ->> 'id')::uuid and altar_server_id = p_altar_server_id;
    end if;
  end loop;

  if v_is_minor then
    -- Cada responsável autoriza por si: ninguém consente em nome de outra pessoa (RF-65).
    if v_consent then
      update public.guardian set consent_at = now()
      where altar_server_id = p_altar_server_id and user_id = auth.uid() and consent_at is null;
      get diagnostics v_new_consents = row_count;
    end if;
    if exists (
      select 1 from public.guardian
      where altar_server_id = p_altar_server_id and user_id = auth.uid() and consent_at is null
    ) then
      raise exception 'Para menores, o responsável precisa autorizar o uso dos dados.';
    end if;
    -- RN-08: o último responsável de um menor não sai. Só a equipe edita o menor que já estava sem nenhum
    -- (cadastrado direto por ela).
    if (v_removed_guardians > 0 or not v_is_team)
      and not exists (select 1 from public.guardian where altar_server_id = p_altar_server_id)
    then
      raise exception 'Servidor menor de 18 anos precisa de pelo menos um responsável.';
    end if;
  end if;

  -- Outras comunidades: só as ativas da paróquia, sem a de origem. O vínculo com comunidade desativada
  -- não aparece na tela, então fica guardado.
  if p_data ? 'other_community_ids' then
    delete from public.altar_server_community ac
    using public.community c
    where ac.altar_server_id = p_altar_server_id and c.id = ac.community_id and c.active
      and c.id::text not in (select jsonb_array_elements_text(p_data -> 'other_community_ids'));

    insert into public.altar_server_community (altar_server_id, community_id)
    select distinct p_altar_server_id, c.id
    from jsonb_array_elements_text(p_data -> 'other_community_ids') as picked(id)
    join public.community c on c.id = picked.id::uuid
    where c.parish_id = v_server.parish_id and c.active and c.id <> v_server.home_community_id
    on conflict do nothing;
  end if;

  if p_data ? 'availability' then
    delete from public.availability where altar_server_id = p_altar_server_id;
    insert into public.availability (altar_server_id, weekday, shift)
    select distinct p_altar_server_id, (a ->> 'weekday')::smallint, (a ->> 'shift')::public.shift
    from jsonb_array_elements(p_data -> 'availability') a;
  end if;

  -- Sem dados pessoais no registro: só o que mudou de regra.
  perform public.log_audit('ALTAR_SERVER_UPDATED', 'altar_server', p_altar_server_id, v_server.parish_id,
    jsonb_strip_nulls(jsonb_build_object(
      'role', case when v_role is distinct from v_server.role then v_role end,
      'removed_skills', nullif(v_removed_skills, 0),
      'removed_guardians', nullif(v_removed_guardians, 0),
      'consent', case when v_new_consents > 0 then true end
    )));
end;
$$;

-- ---------------------------------------------------------------------------
-- Permissões de execução
-- ---------------------------------------------------------------------------

revoke execute on function public.create_altar_server(jsonb) from public, anon;
revoke execute on function public.find_new_altar_server_name_conflict(uuid, public.ministry, text) from public, anon;
revoke execute on function public.update_altar_server(uuid, jsonb) from public, anon;
grant execute on function public.create_altar_server(jsonb) to authenticated;
grant execute on function public.find_new_altar_server_name_conflict(uuid, public.ministry, text) to authenticated;
grant execute on function public.update_altar_server(uuid, jsonb) to authenticated;

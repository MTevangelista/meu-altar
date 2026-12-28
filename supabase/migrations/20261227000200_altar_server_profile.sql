-- Meu Altar — ficha do servidor: habilidades, correção dos dados, desativar e reativar (seção 4.7)

-- ---------------------------------------------------------------------------
-- O cadastro do servidor só muda pelas funções abaixo
-- ---------------------------------------------------------------------------

-- As políticas decidem quais linhas cada um alcança, mas não seguram as regras entre colunas e tabelas:
-- com a gravação direta, um responsável mudaria o cargo ou apagaria o vínculo e o consentimento de outro.
drop policy altar_server_update on public.altar_server;
drop policy guardian_insert on public.guardian;
drop policy guardian_update on public.guardian;
drop policy guardian_delete on public.guardian;
drop policy altar_server_community_insert on public.altar_server_community;
drop policy altar_server_community_delete on public.altar_server_community;
drop policy availability_insert on public.availability;
drop policy availability_delete on public.availability;
drop policy altar_server_skill_insert on public.altar_server_skill;
drop policy altar_server_skill_delete on public.altar_server_skill;

revoke update on public.altar_server from authenticated;
revoke insert, update, delete on public.guardian from authenticated;
revoke insert, delete on public.altar_server_community, public.availability, public.altar_server_skill from authenticated;

-- ---------------------------------------------------------------------------
-- Nome na escala (RF-68)
-- ---------------------------------------------------------------------------

-- Outro servidor da mesma pastoral e paróquia já usa o nome? Devolve "Nome (SIGLA)" ou nulo.
create function public.find_altar_server_name_conflict(p_altar_server_id uuid, p_display_name text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select other.display_name || ' (' || c.abbreviation || ')'
  from public.altar_server s
  join public.altar_server other on other.parish_id = s.parish_id and other.ministry = s.ministry and other.id <> s.id
  join public.community c on c.id = other.home_community_id
  where s.id = p_altar_server_id
    and (public.manages_altar_server(s.id) or public.is_self_or_guardian(s.id))
    and other.display_name_normalized = public.normalize_name(regexp_replace(trim(p_display_name), '\s+', ' ', 'g'))
  limit 1;
$$;

-- ---------------------------------------------------------------------------
-- Corrigir os dados (RF-62a, RF-68)
-- ---------------------------------------------------------------------------

-- Pela equipe que gerencia o servidor, pelo responsável ou pelo próprio servidor. Só muda o que vem em p_data:
--   full_name, display_name, birth_date, phone,
--   role (só a equipe muda),
--   guardians [{id?, name, phone, relationship}]: com "id" corrige, sem "id" acrescenta,
--   removed_guardian_ids[]: só sai quem está aqui; quem não aparece em nenhuma das listas fica como está,
--   other_community_ids[], availability [{weekday, shift}],
--   consent: o responsável que está logado autoriza o uso dos dados de um menor (RF-65).
create function public.update_altar_server(p_altar_server_id uuid, p_data jsonb)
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
  -- O vínculo com a conta e o consentimento já dado não se perdem por aqui.
  if exists (
    select 1
    from jsonb_array_elements_text(v_removed) as removed(id)
    join public.guardian g on g.id = removed.id::uuid
    where g.user_id is not null or g.consent_at is not null
  ) then
    raise exception 'Quem tem conta ligada ao servidor ou já autorizou o uso dos dados não pode ser removido. Corrija o nome e o telefone.';
  end if;

  delete from public.guardian
  where altar_server_id = p_altar_server_id
    and id in (select removed.id::uuid from jsonb_array_elements_text(v_removed) as removed(id));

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
    if not exists (select 1 from public.guardian where altar_server_id = p_altar_server_id) then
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
      'removed_guardians', nullif(jsonb_array_length(v_removed), 0),
      'consent', case when v_new_consents > 0 then true end
    )));
end;
$$;

-- ---------------------------------------------------------------------------
-- Habilidades (RF-62, RF-64, RF-66)
-- ---------------------------------------------------------------------------

-- Grava o conjunto de habilidades e tira o servidor da lista "Aguardando habilidades".
-- Funções de cerimoniário para quem não é cerimoniário são barradas pelo gatilho altar_server_skill_validate.
create function public.set_altar_server_skills(p_altar_server_id uuid, p_skill_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_server public.altar_server;
  v_skill_ids uuid[] := coalesce(p_skill_ids, '{}');
begin
  select * into v_server from public.altar_server where id = p_altar_server_id for update;
  if v_server.id is null or not public.manages_altar_server(p_altar_server_id) then
    raise exception 'Só a coordenação ou a liderança da comunidade define as habilidades.';
  end if;
  if exists (
    select 1 from unnest(v_skill_ids) as picked(id)
    where not exists (
      select 1 from public.skill k
      where k.id = picked.id and k.active and k.ministry = v_server.ministry
        and (k.parish_id is null or k.parish_id = v_server.parish_id)
    )
  ) then
    raise exception 'Habilidade não encontrada. Atualize a página.';
  end if;

  -- Habilidade desativada não aparece na tela, então fica guardada.
  delete from public.altar_server_skill a
  using public.skill k
  where a.altar_server_id = p_altar_server_id and k.id = a.skill_id and k.active
    and a.skill_id <> all (v_skill_ids);

  insert into public.altar_server_skill (altar_server_id, skill_id, assigned_by)
  select distinct p_altar_server_id, picked.id, auth.uid() from unnest(v_skill_ids) as picked(id)
  on conflict do nothing;

  update public.altar_server set skills_set_at = now() where id = p_altar_server_id;
  perform public.log_audit('ALTAR_SERVER_SKILLS_SET', 'altar_server', p_altar_server_id, v_server.parish_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Desativar e reativar (RF-63)
-- ---------------------------------------------------------------------------

-- Nada é apagado (RN-12): o cadastro e o histórico ficam.
create function public.set_altar_server_active(p_altar_server_id uuid, p_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_server public.altar_server;
begin
  select * into v_server from public.altar_server where id = p_altar_server_id for update;
  if v_server.id is null or not public.manages_altar_server(p_altar_server_id) then
    raise exception 'Só a coordenação ou a liderança da comunidade desativa ou reativa um servidor.';
  end if;
  if p_active is null or p_active = v_server.active then
    return;
  end if;

  update public.altar_server set active = p_active where id = p_altar_server_id;
  perform public.log_audit(
    case when p_active then 'ALTAR_SERVER_REACTIVATED' else 'ALTAR_SERVER_DEACTIVATED' end,
    'altar_server', p_altar_server_id, v_server.parish_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Permissões de execução
-- ---------------------------------------------------------------------------

revoke execute on function public.find_altar_server_name_conflict(uuid, text) from public, anon;
revoke execute on function public.update_altar_server(uuid, jsonb) from public, anon;
revoke execute on function public.set_altar_server_skills(uuid, uuid[]) from public, anon;
revoke execute on function public.set_altar_server_active(uuid, boolean) from public, anon;
grant execute on function public.find_altar_server_name_conflict(uuid, text) to authenticated;
grant execute on function public.update_altar_server(uuid, jsonb) to authenticated;
grant execute on function public.set_altar_server_skills(uuid, uuid[]) to authenticated;
grant execute on function public.set_altar_server_active(uuid, boolean) to authenticated;

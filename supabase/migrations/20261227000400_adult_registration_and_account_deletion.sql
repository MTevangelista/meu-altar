-- Meu Altar — cadastro direto só para maiores de 18 anos e exclusão da própria conta (RF-65b, RF-09)

-- ---------------------------------------------------------------------------
-- Cadastro direto pela equipe: só adultos
-- ---------------------------------------------------------------------------

create or replace function public.create_altar_server(p_data jsonb)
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
  -- Menor só entra por convite, em que o próprio responsável autoriza o uso dos dados (RF-65).
  if v_birth_date > current_date - interval '18 years' then
    raise exception 'Menor de 18 anos é cadastrado por convite, com a autorização do responsável.';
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
    jsonb_build_object('guardians', jsonb_array_length(v_guardians)));
  return v_server_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Corrigir os dados: todo menor volta a precisar de responsável (RN-08)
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
  -- Um cadastro de adulto sem nenhum responsável que tenha conta ou tenha autorizado não vira de menor:
  -- seria um jeito de guardar dados de menor sem a autorização de ninguém (RF-65).
  if v_is_minor and v_server.birth_date <= current_date - interval '18 years' and not exists (
    select 1 from public.guardian
    where altar_server_id = p_altar_server_id and (user_id is not null or consent_at is not null)
  ) then
    raise exception 'Este cadastro não tem a autorização de um responsável. Menor de 18 anos entra por convite: desative este cadastro e convide o responsável.';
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
    -- RN-08: o último responsável de um menor não sai.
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
      'removed_guardians', nullif(v_removed_guardians, 0),
      'consent', case when v_new_consents > 0 then true end
    )));
end;
$$;

-- ---------------------------------------------------------------------------
-- O que acontece com os registros quando uma conta é apagada
-- ---------------------------------------------------------------------------

-- Vínculos e convites enviados saem junto. O resto fica sem autor: o cadastro do servidor continua na
-- paróquia, e o responsável continua nele como contato, sem acesso.
alter table public.swap_request alter column requested_by drop not null;
alter table public.altar_server drop constraint altar_server_created_by_fkey,
  add constraint altar_server_created_by_fkey foreign key (created_by) references public.profile (id) on delete set null;
alter table public.altar_server drop constraint altar_server_user_id_fkey,
  add constraint altar_server_user_id_fkey foreign key (user_id) references public.profile (id) on delete set null;
alter table public.altar_server_skill drop constraint altar_server_skill_assigned_by_fkey,
  add constraint altar_server_skill_assigned_by_fkey foreign key (assigned_by) references public.profile (id) on delete set null;
alter table public.attendance drop constraint attendance_responded_by_fkey,
  add constraint attendance_responded_by_fkey foreign key (responded_by) references public.profile (id) on delete set null;
alter table public.audit_log drop constraint audit_log_user_id_fkey,
  add constraint audit_log_user_id_fkey foreign key (user_id) references public.profile (id) on delete set null;
alter table public.community_month_roster drop constraint community_month_roster_updated_by_fkey,
  add constraint community_month_roster_updated_by_fkey foreign key (updated_by) references public.profile (id) on delete set null;
alter table public.guardian drop constraint guardian_user_id_fkey,
  add constraint guardian_user_id_fkey foreign key (user_id) references public.profile (id) on delete set null;
alter table public.invitation drop constraint invitation_accepted_by_fkey,
  add constraint invitation_accepted_by_fkey foreign key (accepted_by) references public.profile (id) on delete set null;
alter table public.invitation drop constraint invitation_invited_by_fkey,
  add constraint invitation_invited_by_fkey foreign key (invited_by) references public.profile (id) on delete cascade;
alter table public.mass drop constraint mass_created_by_fkey,
  add constraint mass_created_by_fkey foreign key (created_by) references public.profile (id) on delete set null;
alter table public.mass_recurrence drop constraint mass_recurrence_created_by_fkey,
  add constraint mass_recurrence_created_by_fkey foreign key (created_by) references public.profile (id) on delete set null;
alter table public.membership drop constraint membership_created_by_fkey,
  add constraint membership_created_by_fkey foreign key (created_by) references public.profile (id) on delete set null;
alter table public.membership drop constraint membership_user_id_fkey,
  add constraint membership_user_id_fkey foreign key (user_id) references public.profile (id) on delete cascade;
alter table public.parish drop constraint parish_created_by_fkey,
  add constraint parish_created_by_fkey foreign key (created_by) references public.profile (id) on delete set null;
alter table public.parish_month_roster drop constraint parish_month_roster_published_by_fkey,
  add constraint parish_month_roster_published_by_fkey foreign key (published_by) references public.profile (id) on delete set null;
alter table public.roster drop constraint roster_updated_by_fkey,
  add constraint roster_updated_by_fkey foreign key (updated_by) references public.profile (id) on delete set null;
alter table public.swap_request drop constraint swap_request_decided_by_fkey,
  add constraint swap_request_decided_by_fkey foreign key (decided_by) references public.profile (id) on delete set null;
alter table public.swap_request drop constraint swap_request_requested_by_fkey,
  add constraint swap_request_requested_by_fkey foreign key (requested_by) references public.profile (id) on delete set null;

-- ---------------------------------------------------------------------------
-- Apagar a própria conta (RF-09, RNF-03)
-- ---------------------------------------------------------------------------

-- O que a exclusão faria em cada paróquia da equipe, para a tela avisar antes:
--   DELETES_PARISH: a pessoa é a última, e a paróquia é apagada junto (RF-27a);
--   NEEDS_ADMIN: é o único Admin de uma paróquia com mais gente, então não pode sair (RN-06).
create function public.account_deletion_impact()
returns table (parish_id uuid, parish_name text, impact text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.name,
    case when public.is_last_person(p.id) then 'DELETES_PARISH' else 'NEEDS_ADMIN' end
  from public.parish p
  where exists (
      select 1 from public.membership m
      where m.parish_id = p.id and m.user_id = auth.uid() and m.status = 'ACTIVE'
    )
    and (
      public.is_last_person(p.id)
      or (
        exists (
          select 1 from public.membership m
          where m.parish_id = p.id and m.user_id = auth.uid() and m.status = 'ACTIVE' and m.role = 'PARISH_ADMIN'
        )
        and not exists (
          select 1 from public.membership m
          where m.parish_id = p.id and m.user_id <> auth.uid() and m.status = 'ACTIVE' and m.role = 'PARISH_ADMIN'
        )
      )
    )
  order by p.name;
$$;

-- p_confirmed_parish_ids: as paróquias que a pessoa viu na tela que seriam apagadas junto. Se a situação
-- mudou depois, nada é apagado.
create function public.delete_own_account(p_confirmed_parish_ids uuid[] default '{}')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_email text;
  v_parish record;
begin
  select email into v_email from public.profile where id = v_user_id;
  if v_email is null then
    raise exception 'Conta não encontrada. Entre de novo.';
  end if;
  if public.current_user_is_master() then
    raise exception 'A conta Master não é apagada pelo app.';
  end if;

  -- Trava as paróquias da pessoa, para ninguém sair ou entrar no meio.
  perform 1 from public.parish p
  where p.id in (select m.parish_id from public.membership m where m.user_id = v_user_id and m.status = 'ACTIVE')
  order by p.id
  for update;

  for v_parish in select * from public.account_deletion_impact() loop
    if v_parish.impact = 'NEEDS_ADMIN' then
      raise exception 'A paróquia % precisa de pelo menos um Admin. Convide outro antes de apagar a conta.', v_parish.parish_name;
    end if;
    if not v_parish.parish_id = any (coalesce(p_confirmed_parish_ids, '{}')) then
      raise exception 'Você é a última pessoa da paróquia %, e ela será apagada junto. Atualize a página para confirmar.', v_parish.parish_name;
    end if;
    perform public.delete_parish(v_parish.parish_id);
    perform public.log_audit('PARISH_DELETED', 'parish', v_parish.parish_id, null);
  end loop;

  -- O e-mail também está nos convites recebidos e no registro de auditoria deles.
  delete from public.invitation where email = v_email;
  update public.audit_log set data = data - 'email' where data ->> 'email' = v_email;
  perform public.log_audit('ACCOUNT_DELETED', 'profile', v_user_id, null);

  -- Leva junto o perfil e, por ele, os vínculos.
  delete from auth.users where id = v_user_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Permissões de execução
-- ---------------------------------------------------------------------------

revoke execute on function public.create_altar_server(jsonb) from public, anon;
revoke execute on function public.update_altar_server(uuid, jsonb) from public, anon;
revoke execute on function public.account_deletion_impact() from public, anon;
revoke execute on function public.delete_own_account(uuid[]) from public, anon;
grant execute on function public.create_altar_server(jsonb) to authenticated;
grant execute on function public.update_altar_server(uuid, jsonb) to authenticated;
grant execute on function public.account_deletion_impact() to authenticated;
grant execute on function public.delete_own_account(uuid[]) to authenticated;

-- Meu Altar — escala: montar, marcar como pronta, publicar e ver (RF-80 a RF-88, RF-91, RN-03a, RN-09, RN-10)
-- Toda gravação das escalas passa pelas funções abaixo, que conferem quem chama.
-- Datas e meses são os do fuso America/Sao_Paulo.

-- ---------------------------------------------------------------------------
-- Estrutura
-- ---------------------------------------------------------------------------

alter table public.roster
  -- Muda a cada gravação. Quem grava informa a que está vendo: se outra pessoa mexeu antes, é recusado.
  add column revision uuid not null default gen_random_uuid();

alter table public.community_month_roster
  -- Uma missa do mês mudou depois de ele ter sido marcado como pronto.
  add column needs_review boolean not null default false;

-- Todos de Vestes: a missa é uma só, mas cada pastoral convoca a sua gente, então a dispensa de comunidade
-- também é por pastoral (RF-84).
alter table public.mass_excused_community add column ministry public.ministry;
alter table public.mass_excused_community drop constraint mass_excused_community_pkey;
-- O que já existisse valia para a missa toda.
insert into public.mass_excused_community (mass_id, community_id, ministry)
select e.mass_id, e.community_id, m.ministry
from public.mass_excused_community e
cross join unnest(enum_range(null::public.ministry)) as m(ministry)
where e.ministry is null;
delete from public.mass_excused_community where ministry is null;
alter table public.mass_excused_community
  alter column ministry set not null,
  add primary key (mass_id, ministry, community_id);

-- "Existe linha em roster" quer dizer "a missa tem escala" (mass_has_roster): linha sem servidor nem grupo,
-- possível pela gravação direta de antes, sai. Daqui em diante, escala esvaziada é apagada na hora.
delete from public.roster r
where r.assigned_group is null and not exists (select 1 from public.roster_entry e where e.roster_id = r.id);

-- ---------------------------------------------------------------------------
-- A gravação direta deixa de existir
-- ---------------------------------------------------------------------------

drop policy roster_insert on public.roster;
drop policy roster_update on public.roster;
drop policy roster_entry_insert on public.roster_entry;
drop policy roster_entry_update on public.roster_entry;
drop policy roster_entry_delete on public.roster_entry;
drop policy roster_entry_skill_insert on public.roster_entry_skill;
drop policy roster_entry_skill_delete on public.roster_entry_skill;
drop policy community_month_roster_insert on public.community_month_roster;
drop policy community_month_roster_update on public.community_month_roster;
drop policy mass_excused_community_insert on public.mass_excused_community;
drop policy mass_excused_community_delete on public.mass_excused_community;
revoke insert, update, delete on
  public.roster, public.roster_entry, public.roster_entry_skill, public.community_month_roster,
  public.mass_excused_community
from authenticated;
drop function public.can_edit_roster(uuid);

-- ---------------------------------------------------------------------------
-- Quem vê cada missa
-- ---------------------------------------------------------------------------

-- A equipe vê todas as missas da paróquia. O servidor e o responsável só as dos meses publicados na pastoral
-- em que servem.
create function public.can_view_mass(p_community_id uuid, p_starts_at timestamptz)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.community c
    where c.id = p_community_id
      and (
        public.is_parish_team(c.parish_id)
        or exists (
          select 1 from public.parish_month_roster pm
          where pm.parish_id = c.parish_id and pm.month = public.month_of(p_starts_at) and pm.status = 'PUBLISHED'
            and public.serves_in_ministry(c.parish_id, pm.ministry)
        )
      )
  );
$$;

drop policy mass_select on public.mass;
create policy mass_select on public.mass for select to authenticated
  using (public.can_view_mass(community_id, starts_at));

-- ---------------------------------------------------------------------------
-- Utilitários (uso interno das funções deste arquivo)
-- ---------------------------------------------------------------------------

-- Turno da disponibilidade em que a missa cai: manhã até as 10h59, meio-dia até as 14h59, depois noite.
create function public.shift_of(p_starts_at timestamptz)
returns public.shift
language sql stable set search_path = ''
as $$
  select case
    when (p_starts_at at time zone 'America/Sao_Paulo')::time < time '11:00' then 'MORNING'
    when (p_starts_at at time zone 'America/Sao_Paulo')::time < time '15:00' then 'MIDDAY'
    else 'EVENING'
  end::public.shift;
$$;

-- Há missa recorrente com data neste mês que ainda não foi gerada? (ver mass_horizon)
create function public.month_has_missing_dates(p_parish_id uuid, p_month date)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.mass_recurrence r
    join public.community c on c.id = r.community_id
    cross join lateral (
      select
        greatest(p_month, r.starts_on, public.today_in_brazil(), r.generated_until + 1) as first_day,
        least((p_month + interval '1 month' - interval '1 day')::date, r.ends_on) as last_day
    ) as gap
    where c.parish_id = p_parish_id and c.active
      -- O primeiro dia da semana da recorrência dentro do intervalo que falta.
      and gap.first_day + ((r.weekday - extract(dow from gap.first_day)::int + 7) % 7) <= gap.last_day
  );
$$;

create function public.is_month_published(p_parish_id uuid, p_ministry public.ministry, p_month date)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.parish_month_roster
    where parish_id = p_parish_id and ministry = p_ministry and month = p_month and status = 'PUBLISHED'
  );
$$;

-- As escalas de uma paróquia são gravadas uma de cada vez: ninguém publica no meio de uma mudança.
create function public.lock_parish_rosters(p_parish_id uuid)
returns void
language sql security definer set search_path = ''
as $$
  select pg_advisory_xact_lock(hashtextextended('roster:' || p_parish_id::text, 0));
$$;

-- Começo de toda gravação na escala de uma missa: confere quem chama, trava e deixa o mês "em andamento".
-- Mês marcado como pronto e ainda não publicado precisa ser reaberto antes (RF-86a).
create function public.open_mass_for_roster(p_mass_id uuid, p_ministry public.ministry)
returns public.mass
language plpgsql security definer set search_path = ''
as $$
declare
  v_mass public.mass;
  v_parish_id uuid;
  v_month date;
begin
  -- Segura a missa contra a exclusão antes de entrar na fila das escalas.
  select * into v_mass from public.mass where id = p_mass_id for key share;
  if v_mass.id is null or p_ministry is null or not public.manages_community(v_mass.community_id, p_ministry) then
    raise exception 'Você não pode montar a escala desta missa.';
  end if;
  select parish_id into v_parish_id from public.community where id = v_mass.community_id;
  perform public.lock_parish_rosters(v_parish_id);

  -- De novo, já na vez: a missa pode ter mudado enquanto esperava.
  select * into v_mass from public.mass where id = p_mass_id;
  if v_mass.id is null or not public.manages_community(v_mass.community_id, p_ministry) then
    raise exception 'Você não pode montar a escala desta missa.';
  end if;
  if v_mass.canceled then
    raise exception 'Essa missa está cancelada.';
  end if;

  v_month := public.month_of(v_mass.starts_at);
  if not public.is_month_published(v_parish_id, p_ministry, v_month) and exists (
    select 1 from public.community_month_roster
    where community_id = v_mass.community_id and ministry = p_ministry and month = v_month and status = 'READY'
  ) then
    raise exception 'Este mês está marcado como pronto. Reabra o mês para mudar a escala.';
  end if;

  insert into public.community_month_roster as current (community_id, ministry, month, status, updated_by)
  values (v_mass.community_id, p_ministry, v_month, 'IN_PROGRESS', auth.uid())
  on conflict (community_id, ministry, month) do update
  set status = case when current.status = 'NOT_STARTED' then 'IN_PROGRESS' else current.status end,
      updated_by = auth.uid(),
      updated_at = now();

  return v_mass;
end;
$$;

-- A escala que a pessoa está vendo ainda é a gravada? "p_revision" nulo = ela não via escala nenhuma.
create function public.check_roster_revision(p_mass_id uuid, p_ministry public.ministry, p_revision uuid)
returns public.roster
language plpgsql security definer set search_path = ''
as $$
declare
  v_roster public.roster;
begin
  select * into v_roster from public.roster where mass_id = p_mass_id and ministry = p_ministry;
  if v_roster.revision is distinct from p_revision then
    raise exception 'Outra pessoa alterou esta escala enquanto você a via. Confira como ficou e repita a sua mudança.'
      using hint = 'STALE_ROSTER';
  end if;
  return v_roster;
end;
$$;

-- Fim de toda gravação: escala sem servidor nem grupo é apagada (não impede mais excluir a missa); as outras
-- ganham revisão nova. O registro não guarda nomes (o grupo é texto livre e pode citar alguém).
create function public.finish_roster_change(p_roster_id uuid, p_action text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_roster public.roster;
  v_parish_id uuid;
begin
  select * into v_roster from public.roster where id = p_roster_id;
  select c.parish_id into v_parish_id
  from public.mass m join public.community c on c.id = m.community_id
  where m.id = v_roster.mass_id;

  delete from public.roster r
  where r.id = p_roster_id and r.assigned_group is null
    and not exists (select 1 from public.roster_entry e where e.roster_id = r.id);
  update public.roster set revision = gen_random_uuid(), updated_by = auth.uid(), updated_at = now()
  where id = p_roster_id;

  perform public.log_audit(p_action, 'mass', v_roster.mass_id, v_parish_id,
    jsonb_build_object('ministry', v_roster.ministry));
end;
$$;

-- ---------------------------------------------------------------------------
-- Montar a escala de uma missa (RF-80, RF-82, RF-83)
-- ---------------------------------------------------------------------------

-- Acrescenta o servidor ou troca as funções dele: cada um aparece uma vez por escala (RN-10).
-- Função que ele não tem registrada só entra com p_ignore_skill, quando quem monta ignorou o filtro.
create function public.save_roster_entry(
  p_mass_id uuid,
  p_ministry public.ministry,
  p_revision uuid,
  p_altar_server_id uuid,
  p_skill_ids uuid[],
  p_ignore_skill boolean default false
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_mass public.mass;
  v_roster public.roster;
  v_server public.altar_server;
  v_skill public.skill;
  v_parish_id uuid;
  v_entry_id uuid;
  v_skill_ids uuid[];
  v_skill_id uuid;
  v_is_new boolean;
begin
  v_mass := public.open_mass_for_roster(p_mass_id, p_ministry);
  v_roster := public.check_roster_revision(p_mass_id, p_ministry, p_revision);
  if v_roster.assigned_group is not null then
    raise exception 'Esta escala está com um grupo. Retire o grupo antes de adicionar servidores.';
  end if;
  select parish_id into v_parish_id from public.community where id = v_mass.community_id;

  select * into v_server from public.altar_server where id = p_altar_server_id for share;
  if v_server.id is null or v_server.parish_id <> v_parish_id or v_server.ministry <> p_ministry then
    raise exception 'Servidor não encontrado nesta pastoral da paróquia.';
  end if;
  select id into v_entry_id from public.roster_entry
  where roster_id = v_roster.id and altar_server_id = v_server.id;
  if v_entry_id is null and not v_server.active then
    raise exception 'Este cadastro está desativado e não pode ser escalado.';
  end if;

  select coalesce(array_agg(distinct picked.id), '{}') into v_skill_ids
  from unnest(p_skill_ids) as picked(id) where picked.id is not null;
  if cardinality(v_skill_ids) = 0 then
    raise exception 'Escolha pelo menos uma função.';
  end if;

  foreach v_skill_id in array v_skill_ids loop
    select * into v_skill from public.skill where id = v_skill_id;
    if v_skill.id is null or v_skill.ministry <> p_ministry
      or (v_skill.parish_id is not null and v_skill.parish_id <> v_parish_id)
    then
      raise exception 'Função não encontrada nesta pastoral. Atualize a página.';
    end if;
    v_is_new := not exists (
      select 1 from public.roster_entry_skill where roster_entry_id = v_entry_id and skill_id = v_skill.id
    );
    -- O que já estava na escala fica como histórico.
    if v_is_new and not v_skill.active then
      raise exception 'A função "%" foi desativada.', v_skill.name;
    end if;
    -- Cargo (RF-66): nem ignorando o filtro. Numa missa que já passou, o que estava registrado continua.
    if v_skill.master_of_ceremonies_only and v_server.role is distinct from 'MASTER_OF_CEREMONIES'
      and (v_is_new or v_mass.starts_at > now())
    then
      raise exception 'A função "%" é só para cerimoniários.', v_skill.name;
    end if;
    if v_is_new and not coalesce(p_ignore_skill, false) and not exists (
      select 1 from public.altar_server_skill where altar_server_id = v_server.id and skill_id = v_skill.id
    ) then
      raise exception '% não tem a função "%" registrada.', v_server.display_name, v_skill.name
        using hint = 'MISSING_SKILL';
    end if;
  end loop;

  if v_roster.id is null then
    insert into public.roster (mass_id, ministry) values (p_mass_id, p_ministry) returning * into v_roster;
  end if;
  if v_entry_id is null then
    insert into public.roster_entry (roster_id, altar_server_id, sort_order)
    select v_roster.id, v_server.id, coalesce(max(sort_order), 0) + 1
    from public.roster_entry where roster_id = v_roster.id
    returning id into v_entry_id;
  end if;
  delete from public.roster_entry_skill where roster_entry_id = v_entry_id and skill_id <> all (v_skill_ids);
  insert into public.roster_entry_skill (roster_entry_id, skill_id)
  select v_entry_id, picked.id from unnest(v_skill_ids) as picked(id)
  on conflict do nothing;

  perform public.finish_roster_change(v_roster.id, 'ROSTER_UPDATED');
end;
$$;

create function public.remove_roster_entry(p_entry_id uuid, p_revision uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_roster public.roster;
begin
  select r.* into v_roster
  from public.roster_entry e join public.roster r on r.id = e.roster_id
  where e.id = p_entry_id;
  if v_roster.id is null then
    raise exception 'Esse servidor não está mais nesta escala. Confira como ficou.' using hint = 'STALE_ROSTER';
  end if;
  perform public.open_mass_for_roster(v_roster.mass_id, v_roster.ministry);
  perform public.check_roster_revision(v_roster.mass_id, v_roster.ministry, p_revision);

  delete from public.roster_entry where id = p_entry_id;
  perform public.finish_roster_change(v_roster.id, 'ROSTER_UPDATED');
end;
$$;

-- Sobe (p_up) ou desce o servidor uma posição.
create function public.move_roster_entry(p_entry_id uuid, p_revision uuid, p_up boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_roster public.roster;
  v_from bigint;
  v_to bigint;
begin
  select r.* into v_roster
  from public.roster_entry e join public.roster r on r.id = e.roster_id
  where e.id = p_entry_id;
  if v_roster.id is null then
    raise exception 'Esse servidor não está mais nesta escala. Confira como ficou.' using hint = 'STALE_ROSTER';
  end if;
  perform public.open_mass_for_roster(v_roster.mass_id, v_roster.ministry);
  perform public.check_roster_revision(v_roster.mass_id, v_roster.ministry, p_revision);

  select ordered.position into v_from
  from (
    select id, row_number() over (order by sort_order, created_at, id) as position
    from public.roster_entry where roster_id = v_roster.id
  ) as ordered
  where ordered.id = p_entry_id;
  v_to := v_from + case when p_up then -1 else 1 end;
  if v_to < 1 or v_to > (select count(*) from public.roster_entry where roster_id = v_roster.id) then
    return;
  end if;

  update public.roster_entry e
  set sort_order = case ordered.position when v_from then v_to when v_to then v_from else ordered.position end
  from (
    select id, row_number() over (order by sort_order, created_at, id) as position
    from public.roster_entry where roster_id = v_roster.id
  ) as ordered
  where e.id = ordered.id;
  perform public.finish_roster_change(v_roster.id, 'ROSTER_UPDATED');
end;
$$;

-- Escala atribuída a um grupo, sem lista (RF-83). Texto vazio retira o grupo.
create function public.set_roster_group(
  p_mass_id uuid,
  p_ministry public.ministry,
  p_revision uuid,
  p_group text
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_roster public.roster;
  v_group text := public.clean_text(p_group);
begin
  perform public.open_mass_for_roster(p_mass_id, p_ministry);
  v_roster := public.check_roster_revision(p_mass_id, p_ministry, p_revision);
  if length(v_group) > 80 then
    raise exception 'O nome do grupo pode ter até 80 letras.';
  end if;
  if v_group is not null and exists (select 1 from public.roster_entry where roster_id = v_roster.id) then
    raise exception 'Remova os servidores antes de indicar um grupo.';
  end if;

  if v_roster.id is null then
    if v_group is null then
      return;
    end if;
    insert into public.roster (mass_id, ministry, assigned_group)
    values (p_mass_id, p_ministry, v_group) returning * into v_roster;
  else
    update public.roster set assigned_group = v_group where id = v_roster.id;
  end if;
  perform public.finish_roster_change(v_roster.id, 'ROSTER_UPDATED');
end;
$$;

-- Todos de Vestes: dispensa (ou volta a convocar) uma comunidade nesta pastoral (RF-84).
create function public.set_mass_community_excused(
  p_mass_id uuid,
  p_ministry public.ministry,
  p_community_id uuid,
  p_excused boolean
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_mass public.mass;
  v_parish_id uuid;
begin
  v_mass := public.open_mass_for_roster(p_mass_id, p_ministry);
  if not v_mass.all_vested then
    raise exception 'Só as missas de Todos de Vestes convocam as comunidades.';
  end if;
  select parish_id into v_parish_id from public.community where id = v_mass.community_id;
  if not exists (select 1 from public.community where id = p_community_id and parish_id = v_parish_id) then
    raise exception 'Comunidade não encontrada nesta paróquia.';
  end if;

  if p_excused then
    insert into public.mass_excused_community (mass_id, ministry, community_id)
    values (p_mass_id, p_ministry, p_community_id)
    on conflict do nothing;
  else
    delete from public.mass_excused_community
    where mass_id = p_mass_id and ministry = p_ministry and community_id = p_community_id;
  end if;
  perform public.log_audit('ROSTER_CALL_UPDATED', 'mass', p_mass_id, v_parish_id,
    jsonb_build_object('ministry', p_ministry, 'community_id', p_community_id, 'excused', p_excused));
end;
$$;

-- ---------------------------------------------------------------------------
-- Pronta, reabrir e publicar (RF-86, RF-86a, RN-03a)
-- ---------------------------------------------------------------------------

create function public.set_community_month_ready(
  p_community_id uuid,
  p_ministry public.ministry,
  p_month date,
  p_ready boolean
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_community public.community;
  v_month date := date_trunc('month', p_month)::date;
begin
  select * into v_community from public.community where id = p_community_id;
  if v_community.id is null or p_ministry is null or v_month is null or p_ready is null
    or not public.manages_community(p_community_id, p_ministry)
  then
    raise exception 'Você não pode mudar a escala desta comunidade.';
  end if;
  perform public.lock_parish_rosters(v_community.parish_id);

  if p_ready then
    if public.month_has_missing_dates(v_community.parish_id, v_month) then
      raise exception 'Ainda há datas de missas recorrentes para gerar neste mês. Abra a escala do mês de novo.';
    end if;
    if not exists (
      select 1 from public.mass
      where community_id = p_community_id and not canceled and public.month_of(starts_at) = v_month
    ) then
      raise exception 'Não há missa nesta comunidade neste mês.';
    end if;
    insert into public.community_month_roster (community_id, ministry, month, status, updated_by)
    values (p_community_id, p_ministry, v_month, 'READY', auth.uid())
    on conflict (community_id, ministry, month) do update
    set status = 'READY', needs_review = false, updated_by = auth.uid(), updated_at = now();
  else
    if public.is_month_published(v_community.parish_id, p_ministry, v_month) then
      raise exception 'A escala do mês já foi publicada: ajuste as missas sem reabrir.';
    end if;
    update public.community_month_roster
    set status = 'IN_PROGRESS', updated_by = auth.uid(), updated_at = now()
    where community_id = p_community_id and ministry = p_ministry and month = v_month and status = 'READY';
  end if;

  perform public.log_audit(case when p_ready then 'ROSTER_MONTH_READY' else 'ROSTER_MONTH_REOPENED' end,
    'community', p_community_id, v_community.parish_id,
    jsonb_build_object('ministry', p_ministry, 'month', v_month));
end;
$$;

create function public.publish_parish_month(p_parish_id uuid, p_ministry public.ministry, p_month date)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_waiting text;
begin
  if p_ministry is null or v_month is null or not public.manages_ministry(p_parish_id, p_ministry) then
    raise exception 'Só o Admin ou a coordenação da pastoral publica a escala do mês.';
  end if;
  perform public.lock_parish_rosters(p_parish_id);
  if public.is_month_published(p_parish_id, p_ministry, v_month) then
    return;
  end if;
  if public.month_has_missing_dates(p_parish_id, v_month) then
    raise exception 'Ainda há datas de missas recorrentes para gerar neste mês. Abra a escala do mês de novo.';
  end if;
  if not exists (
    select 1 from public.mass m join public.community c on c.id = m.community_id
    where c.parish_id = p_parish_id and c.active and not m.canceled and public.month_of(m.starts_at) = v_month
  ) then
    raise exception 'Não há missa neste mês para publicar.';
  end if;

  -- Comunidade desativada não segura a publicação, mesmo com missas que ainda não foram canceladas.
  select string_agg(c.name, ', ' order by c.is_main_church desc, c.name) into v_waiting
  from public.community c
  where c.parish_id = p_parish_id and c.active
    and exists (
      select 1 from public.mass m
      where m.community_id = c.id and not m.canceled and public.month_of(m.starts_at) = v_month
    )
    and not exists (
      select 1 from public.community_month_roster s
      where s.community_id = c.id and s.ministry = p_ministry and s.month = v_month and s.status = 'READY'
    );
  if v_waiting is not null then
    raise exception 'Ainda falta marcar como pronta a escala de: %.', v_waiting;
  end if;

  insert into public.parish_month_roster (parish_id, ministry, month, status, published_by, published_at)
  values (p_parish_id, p_ministry, v_month, 'PUBLISHED', auth.uid(), now())
  on conflict (parish_id, ministry, month) do update
  set status = 'PUBLISHED', published_by = auth.uid(), published_at = now();
  perform public.log_audit('ROSTER_MONTH_PUBLISHED', 'parish', p_parish_id, p_parish_id,
    jsonb_build_object('ministry', p_ministry, 'month', v_month));
end;
$$;

-- ---------------------------------------------------------------------------
-- Missa que muda depois da montagem
-- ---------------------------------------------------------------------------

-- Missa nova, restaurada ou que mudou de data, horário ou comunidade: o mês de destino, se estava pronto,
-- volta para "em andamento". Quem estava escalado continua na escala, para a equipe conferir. Um mês já
-- publicado continua publicado. Cancelar não mexe no estado: a missa cancelada não conta como faltante.
create function public.review_month_after_mass_change()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_parish_id uuid;
begin
  if new.canceled then
    return null;
  end if;
  if tg_op = 'UPDATE'
    and not old.canceled and new.community_id = old.community_id and new.starts_at = old.starts_at
  then
    return null;
  end if;

  select parish_id into v_parish_id from public.community where id = new.community_id;
  perform public.lock_parish_rosters(v_parish_id);
  update public.community_month_roster
  set status = 'IN_PROGRESS', needs_review = true, updated_by = auth.uid(), updated_at = now()
  where community_id = new.community_id and month = public.month_of(new.starts_at) and status = 'READY';
  return null;
end;
$$;
create trigger mass_review_month after insert or update of community_id, starts_at, canceled on public.mass
  for each row execute function public.review_month_after_mass_change();

-- ---------------------------------------------------------------------------
-- Leitura
-- ---------------------------------------------------------------------------

-- As pastorais de cada paróquia em que quem chama vê escalas: como equipe (com rascunhos) ou como
-- servidor/responsável (só o publicado).
create function public.roster_scopes()
returns table (
  parish_id uuid,
  parish_name text,
  ministry public.ministry,
  is_team boolean,
  can_publish boolean
)
language sql stable security definer set search_path = ''
as $$
  with mine as (
    select m.parish_id, x.ministry
    from public.membership m
    cross join unnest(
      case when m.role = 'PARISH_ADMIN' then enum_range(null::public.ministry) else array[m.ministry] end
    ) as x(ministry)
    where m.user_id = auth.uid() and m.status = 'ACTIVE'
    union
    select s.parish_id, s.ministry
    from public.altar_server s
    where s.active
      and (
        s.user_id = auth.uid()
        or exists (select 1 from public.guardian g where g.altar_server_id = s.id and g.user_id = auth.uid())
      )
  )
  select p.id, p.name, mine.ministry,
    public.is_ministry_team(p.id, mine.ministry), public.manages_ministry(p.id, mine.ministry)
  from mine
  join public.parish p on p.id = mine.parish_id
  order by p.name, p.id, mine.ministry;
$$;

-- Os servidores de uma escala, na ordem. Ficha desativada numa missa que ainda vai acontecer é vaga: a equipe
-- vê de quem era; os demais veem só a vaga. O que já passou continua como foi.
create function public.roster_entries_json(p_roster_id uuid, p_starts_at timestamptz, p_for_team boolean)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', e.id,
      'vacant', found.vacant,
      'server_id', case when p_for_team or not found.vacant then s.id end,
      'name', case when p_for_team or not found.vacant then s.display_name end,
      'abbreviation', case when p_for_team or not found.vacant then c.abbreviation end,
      'skills', (
        select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name) order by k.sort_order, k.name), '[]'::jsonb)
        from public.roster_entry_skill x
        join public.skill k on k.id = x.skill_id
        where x.roster_entry_id = e.id
      )
    )
    -- O que só a equipe usa para editar a linha.
    || case when p_for_team then jsonb_build_object(
      'role', s.role,
      'registered_skill_ids', (
        select coalesce(jsonb_agg(a.skill_id), '[]'::jsonb)
        from public.altar_server_skill a where a.altar_server_id = s.id
      )
    ) else '{}'::jsonb end
    order by e.sort_order, e.created_at, e.id
  ), '[]'::jsonb)
  from public.roster_entry e
  left join public.altar_server s on s.id = e.altar_server_id
  left join public.community c on c.id = s.home_community_id
  cross join lateral (
    select s.id is null or (not s.active and p_starts_at > now()) as vacant
  ) as found
  where e.roster_id = p_roster_id;
$$;

-- O mês de uma pastoral na paróquia inteira (RF-87). A equipe vê o rascunho de todas as comunidades (RF-86c);
-- o servidor e o responsável, só o mês publicado (RF-88).
create function public.roster_month(p_parish_id uuid, p_ministry public.ministry, p_month date)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_is_team boolean := public.is_ministry_team(p_parish_id, p_ministry);
  v_published_at timestamptz;
  v_masses jsonb;
  v_servers jsonb;
begin
  if p_ministry is null or v_month is null
    or not (v_is_team or public.serves_in_ministry(p_parish_id, p_ministry))
  then
    raise exception 'Você não tem acesso a essa escala.';
  end if;
  select published_at into v_published_at from public.parish_month_roster
  where parish_id = p_parish_id and ministry = p_ministry and month = v_month and status = 'PUBLISHED';
  if not v_is_team and v_published_at is null then
    return jsonb_build_object('published_at', null, 'masses', '[]'::jsonb, 'servers', '[]'::jsonb);
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', m.id,
      'community_id', c.id,
      'community_name', c.name,
      'community_abbreviation', c.abbreviation,
      'date', to_char(m.starts_at at time zone 'America/Sao_Paulo', 'YYYY-MM-DD'),
      'time', to_char(m.starts_at at time zone 'America/Sao_Paulo', 'HH24:MI'),
      'title', m.title,
      'all_vested', m.all_vested,
      'canceled', m.canceled,
      'can_edit', public.manages_community(c.id, p_ministry),
      'group', r.assigned_group,
      'entries', public.roster_entries_json(r.id, m.starts_at, v_is_team),
      'excused_community_ids', (
        select coalesce(jsonb_agg(x.community_id), '[]'::jsonb)
        from public.mass_excused_community x where x.mass_id = m.id and x.ministry = p_ministry
      )
    )
    order by m.starts_at, c.is_main_church desc, c.abbreviation
  ), '[]'::jsonb) into v_masses
  from public.mass m
  join public.community c on c.id = m.community_id
  left join public.roster r on r.mass_id = m.id and r.ministry = p_ministry
  where c.parish_id = p_parish_id and public.month_of(m.starts_at) = v_month;

  -- Para o filtro por servidor: os ativos da pastoral e quem aparece no mês.
  select coalesce(jsonb_agg(
    jsonb_build_object('id', s.id, 'name', s.display_name, 'abbreviation', c.abbreviation, 'community_id', c.id)
    order by s.display_name_normalized
  ), '[]'::jsonb) into v_servers
  from public.altar_server s
  join public.community c on c.id = s.home_community_id
  where s.parish_id = p_parish_id and s.ministry = p_ministry
    and (
      s.active
      or exists (
        select 1
        from public.roster_entry e
        join public.roster r on r.id = e.roster_id
        join public.mass m on m.id = r.mass_id
        where e.altar_server_id = s.id and public.month_of(m.starts_at) = v_month
          and (v_is_team or m.starts_at <= now())
      )
    );

  return jsonb_build_object('published_at', v_published_at, 'masses', v_masses, 'servers', v_servers);
end;
$$;

-- Tudo o que a tela de montar a escala de uma missa mostra, lido de uma vez: a revisão sempre corresponde à
-- lista devolvida.
create function public.mass_roster(p_mass_id uuid, p_ministry public.ministry)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_mass public.mass;
  v_community public.community;
  v_roster public.roster;
  v_month date;
begin
  select * into v_mass from public.mass where id = p_mass_id;
  select * into v_community from public.community where id = v_mass.community_id;
  if v_mass.id is null or p_ministry is null or not public.is_ministry_team(v_community.parish_id, p_ministry) then
    return null;
  end if;
  v_month := public.month_of(v_mass.starts_at);
  select * into v_roster from public.roster where mass_id = p_mass_id and ministry = p_ministry;

  return jsonb_build_object(
    'id', v_mass.id,
    'parish_id', v_community.parish_id,
    'community_id', v_community.id,
    'community_name', v_community.name,
    'community_abbreviation', v_community.abbreviation,
    'date', to_char(v_mass.starts_at at time zone 'America/Sao_Paulo', 'YYYY-MM-DD'),
    'time', to_char(v_mass.starts_at at time zone 'America/Sao_Paulo', 'HH24:MI'),
    'title', v_mass.title,
    'all_vested', v_mass.all_vested,
    'canceled', v_mass.canceled,
    'can_edit', public.manages_community(v_community.id, p_ministry),
    'month_status', coalesce(
      (select status from public.community_month_roster
       where community_id = v_community.id and ministry = p_ministry and month = v_month),
      'NOT_STARTED'
    ),
    'published', public.is_month_published(v_community.parish_id, p_ministry, v_month),
    'revision', v_roster.revision,
    'group', v_roster.assigned_group,
    'entries', public.roster_entries_json(v_roster.id, v_mass.starts_at, true),
    -- As funções que podem ser marcadas.
    'skills', (
      select coalesce(jsonb_agg(
        jsonb_build_object('id', k.id, 'name', k.name, 'master_of_ceremonies_only', k.master_of_ceremonies_only)
        order by k.sort_order, k.name
      ), '[]'::jsonb)
      from public.skill k
      where k.ministry = p_ministry and k.active and (k.parish_id is null or k.parish_id = v_community.parish_id)
    ),
    'communities', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'id', c.id, 'name', c.name, 'abbreviation', c.abbreviation,
          'excused', exists (
            select 1 from public.mass_excused_community x
            where x.mass_id = p_mass_id and x.ministry = p_ministry and x.community_id = c.id
          )
        )
        order by c.is_main_church desc, c.name
      ), '[]'::jsonb)
      from public.community c
      where c.parish_id = v_community.parish_id and c.active
    )
  );
end;
$$;

-- Quem pode entrar na missa, para as funções escolhidas (RF-81, RF-91, RF-91a). Primeiro quem atende a tudo
-- (tem as funções, serve na comunidade e está disponível no dia e turno); dentro disso, a comunidade de origem
-- antes das outras; depois quem fez menos essas funções nos 12 meses que terminam no mês da missa (contando o
-- que já está montado) e está em menos missas no mês. Quem já está nesta escala não aparece.
create function public.roster_candidates(p_mass_id uuid, p_ministry public.ministry, p_skill_ids uuid[])
returns table (
  altar_server_id uuid,
  display_name text,
  abbreviation text,
  eligible boolean,
  is_home boolean,
  serves_community boolean,
  available boolean,
  missing_skill_ids uuid[],
  skill_count integer,
  month_count integer,
  conflict text
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_mass public.mass;
  v_parish_id uuid;
  v_month date;
  v_skill_ids uuid[];
  v_needs_master boolean;
begin
  select * into v_mass from public.mass where id = p_mass_id;
  if v_mass.id is null or p_ministry is null or not public.manages_community(v_mass.community_id, p_ministry) then
    raise exception 'Você não pode montar a escala desta missa.';
  end if;
  select c.parish_id into v_parish_id from public.community c where c.id = v_mass.community_id;
  v_month := public.month_of(v_mass.starts_at);
  select coalesce(array_agg(distinct k.id), '{}'), coalesce(bool_or(k.master_of_ceremonies_only), false)
  into v_skill_ids, v_needs_master
  from public.skill k
  where k.id = any (p_skill_ids) and k.ministry = p_ministry and (k.parish_id is null or k.parish_id = v_parish_id);

  return query
  select s.id, s.display_name, c.abbreviation,
    cardinality(found.missing) = 0 and found.serves and found.available,
    s.home_community_id = v_mass.community_id,
    found.serves,
    found.available,
    found.missing,
    (
      select count(*)::int
      from public.roster_entry e
      join public.roster r on r.id = e.roster_id
      join public.mass m on m.id = r.mass_id
      join public.roster_entry_skill x on x.roster_entry_id = e.id
      where e.altar_server_id = s.id and x.skill_id = any (v_skill_ids) and not m.canceled and m.id <> p_mass_id
        and public.month_of(m.starts_at) between (v_month - interval '11 months')::date and v_month
    ),
    (
      select count(*)::int
      from public.roster_entry e
      join public.roster r on r.id = e.roster_id
      join public.mass m on m.id = r.mass_id
      where e.altar_server_id = s.id and not m.canceled and m.id <> p_mass_id and public.month_of(m.starts_at) = v_month
    ),
    (
      select string_agg(other.abbreviation, ', ' order by other.abbreviation)
      from public.roster_entry e
      join public.roster r on r.id = e.roster_id
      join public.mass m on m.id = r.mass_id
      join public.community other on other.id = m.community_id
      where e.altar_server_id = s.id and not m.canceled and m.id <> p_mass_id and m.starts_at = v_mass.starts_at
    )
  from public.altar_server s
  join public.community c on c.id = s.home_community_id
  cross join lateral (
    select
      array(
        select wanted.id from unnest(v_skill_ids) as wanted(id)
        where not exists (
          select 1 from public.altar_server_skill a where a.altar_server_id = s.id and a.skill_id = wanted.id
        )
      ) as missing,
      s.home_community_id = v_mass.community_id or exists (
        select 1 from public.altar_server_community ac
        where ac.altar_server_id = s.id and ac.community_id = v_mass.community_id
      ) as serves,
      exists (
        select 1 from public.availability v
        where v.altar_server_id = s.id
          and v.weekday = extract(dow from v_mass.starts_at at time zone 'America/Sao_Paulo')
          and v.shift = public.shift_of(v_mass.starts_at)
      ) as available
  ) as found
  where s.parish_id = v_parish_id and s.ministry = p_ministry and s.active
    and (not v_needs_master or s.role = 'MASTER_OF_CEREMONIES')
    and not exists (
      select 1 from public.roster_entry e
      join public.roster r on r.id = e.roster_id
      where r.mass_id = p_mass_id and r.ministry = p_ministry and e.altar_server_id = s.id
    )
  order by 4 desc, 5 desc, 9, 10, s.display_name_normalized;
end;
$$;

-- Andamento do mês (RF-86b, RF-86d): o estado de cada comunidade ativa com missa, o que está preenchido, o
-- que falta, as vagas deixadas por cadastros desativados e quem está em duas missas no mesmo horário.
create function public.roster_month_progress(p_parish_id uuid, p_ministry public.ministry, p_month date)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_communities jsonb;
  v_conflicts jsonb;
begin
  if p_ministry is null or v_month is null or not public.is_ministry_team(p_parish_id, p_ministry) then
    raise exception 'Só a equipe da pastoral vê o andamento do mês.';
  end if;

  with month_mass as (
    select m.id, m.community_id, m.starts_at, m.title,
      r.assigned_group is not null or exists (
        select 1
        from public.roster_entry e
        join public.altar_server s on s.id = e.altar_server_id
        where e.roster_id = r.id and (s.active or m.starts_at <= now())
      ) as filled,
      (
        select count(*)
        from public.roster_entry e
        left join public.altar_server s on s.id = e.altar_server_id
        where e.roster_id = r.id and m.starts_at > now() and (s.id is null or not s.active)
      ) as vacancies
    from public.mass m
    join public.community c on c.id = m.community_id
    left join public.roster r on r.mass_id = m.id and r.ministry = p_ministry
    where c.parish_id = p_parish_id and c.active and not m.canceled and public.month_of(m.starts_at) = v_month
  )
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', c.id,
      'name', c.name,
      'abbreviation', c.abbreviation,
      'status', coalesce(state.status, 'NOT_STARTED'),
      'needs_review', coalesce(state.needs_review, false),
      'can_manage', public.manages_community(c.id, p_ministry),
      'total', totals.total,
      'filled', totals.filled,
      'missing', totals.missing,
      'vacancies', totals.vacancies
    )
    order by c.is_main_church desc, c.name
  ), '[]'::jsonb) into v_communities
  from (
    select mm.community_id,
      count(*) as total,
      count(*) filter (where mm.filled) as filled,
      coalesce(jsonb_agg(
        jsonb_build_object(
          'id', mm.id,
          'date', to_char(mm.starts_at at time zone 'America/Sao_Paulo', 'YYYY-MM-DD'),
          'time', to_char(mm.starts_at at time zone 'America/Sao_Paulo', 'HH24:MI'),
          'title', mm.title
        ) order by mm.starts_at
      ) filter (where not mm.filled), '[]'::jsonb) as missing,
      coalesce(jsonb_agg(
        jsonb_build_object(
          'id', mm.id,
          'date', to_char(mm.starts_at at time zone 'America/Sao_Paulo', 'YYYY-MM-DD'),
          'time', to_char(mm.starts_at at time zone 'America/Sao_Paulo', 'HH24:MI'),
          'title', mm.title,
          'count', mm.vacancies
        ) order by mm.starts_at
      ) filter (where mm.vacancies > 0), '[]'::jsonb) as vacancies
    from month_mass mm
    group by mm.community_id
  ) as totals
  join public.community c on c.id = totals.community_id
  left join public.community_month_roster state
    on state.community_id = c.id and state.ministry = p_ministry and state.month = v_month;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'name', found.name, 'abbreviation', found.abbreviation, 'date', found.date, 'time', found.time,
      'masses', found.masses
    )
    order by found.starts_at, found.name
  ), '[]'::jsonb) into v_conflicts
  from (
    select s.display_name as name, home.abbreviation, m.starts_at,
      to_char(m.starts_at at time zone 'America/Sao_Paulo', 'YYYY-MM-DD') as date,
      to_char(m.starts_at at time zone 'America/Sao_Paulo', 'HH24:MI') as time,
      jsonb_agg(jsonb_build_object('id', m.id, 'community', c.abbreviation) order by c.abbreviation, m.id) as masses
    from public.roster_entry e
    join public.roster r on r.id = e.roster_id
    join public.mass m on m.id = r.mass_id
    join public.community c on c.id = m.community_id
    join public.altar_server s on s.id = e.altar_server_id
    join public.community home on home.id = s.home_community_id
    where c.parish_id = p_parish_id and r.ministry = p_ministry and not m.canceled
      and public.month_of(m.starts_at) = v_month
      and (s.active or m.starts_at <= now())
    group by s.id, s.display_name, home.abbreviation, m.starts_at
    having count(*) > 1
  ) as found;

  return jsonb_build_object(
    'published_at', (
      select published_at from public.parish_month_roster
      where parish_id = p_parish_id and ministry = p_ministry and month = v_month and status = 'PUBLISHED'
    ),
    'can_publish', public.manages_ministry(p_parish_id, p_ministry),
    'missing_dates', public.month_has_missing_dates(p_parish_id, v_month),
    'communities', v_communities,
    'conflicts', v_conflicts
  );
end;
$$;

-- "Minhas próximas missas" (RF-88): as de hoje em diante, só de meses publicados, em que o servidor (ou o
-- dependente) está escalado ou é convocado de vestes (RF-84).
create function public.my_upcoming_masses()
returns table (
  mass_id uuid,
  altar_server_id uuid,
  server_name text,
  parish_id uuid,
  ministry public.ministry,
  community_name text,
  community_abbreviation text,
  local_date text,
  local_time text,
  title text,
  all_vested boolean,
  canceled boolean,
  skills text[]
)
language sql stable security definer set search_path = ''
as $$
  select m.id, s.id, s.display_name, s.parish_id, s.ministry, c.name, c.abbreviation,
    to_char(m.starts_at at time zone 'America/Sao_Paulo', 'YYYY-MM-DD'),
    to_char(m.starts_at at time zone 'America/Sao_Paulo', 'HH24:MI'),
    m.title, m.all_vested, m.canceled,
    array(
      select k.name from public.roster_entry_skill x
      join public.skill k on k.id = x.skill_id
      where x.roster_entry_id = e.id
      order by k.sort_order, k.name
    )
  from public.altar_server s
  join public.community c on c.parish_id = s.parish_id
  join public.mass m on m.community_id = c.id
    and m.starts_at >= public.today_in_brazil()::timestamp at time zone 'America/Sao_Paulo'
  join public.parish_month_roster pm on pm.parish_id = s.parish_id and pm.ministry = s.ministry
    and pm.month = public.month_of(m.starts_at) and pm.status = 'PUBLISHED'
  left join public.roster r on r.mass_id = m.id and r.ministry = s.ministry
  left join public.roster_entry e on e.roster_id = r.id and e.altar_server_id = s.id
  where s.active
    and (
      s.user_id = auth.uid()
      or exists (select 1 from public.guardian g where g.altar_server_id = s.id and g.user_id = auth.uid())
    )
    and (
      e.id is not null
      or (m.all_vested and not exists (
        select 1 from public.mass_excused_community x
        where x.mass_id = m.id and x.ministry = s.ministry and x.community_id = s.home_community_id
      ))
    )
  order by m.starts_at, s.display_name
  limit 30;
$$;

-- ---------------------------------------------------------------------------
-- Permissões de execução
-- ---------------------------------------------------------------------------

-- Usada pela política de "mass".
revoke execute on function public.can_view_mass(uuid, timestamptz) from public, anon;
grant execute on function public.can_view_mass(uuid, timestamptz) to authenticated;

-- Internas: só as funções acima chamam.
revoke execute on function public.shift_of(timestamptz) from public, anon, authenticated;
revoke execute on function public.month_has_missing_dates(uuid, date) from public, anon, authenticated;
revoke execute on function public.is_month_published(uuid, public.ministry, date) from public, anon, authenticated;
revoke execute on function public.lock_parish_rosters(uuid) from public, anon, authenticated;
revoke execute on function public.open_mass_for_roster(uuid, public.ministry) from public, anon, authenticated;
revoke execute on function public.check_roster_revision(uuid, public.ministry, uuid) from public, anon, authenticated;
revoke execute on function public.finish_roster_change(uuid, text) from public, anon, authenticated;
revoke execute on function public.review_month_after_mass_change() from public, anon, authenticated;
revoke execute on function public.roster_entries_json(uuid, timestamptz, boolean) from public, anon, authenticated;

revoke execute on function public.save_roster_entry(uuid, public.ministry, uuid, uuid, uuid[], boolean) from public, anon;
revoke execute on function public.remove_roster_entry(uuid, uuid) from public, anon;
revoke execute on function public.move_roster_entry(uuid, uuid, boolean) from public, anon;
revoke execute on function public.set_roster_group(uuid, public.ministry, uuid, text) from public, anon;
revoke execute on function public.set_mass_community_excused(uuid, public.ministry, uuid, boolean) from public, anon;
revoke execute on function public.set_community_month_ready(uuid, public.ministry, date, boolean) from public, anon;
revoke execute on function public.publish_parish_month(uuid, public.ministry, date) from public, anon;
revoke execute on function public.roster_scopes() from public, anon;
revoke execute on function public.roster_month(uuid, public.ministry, date) from public, anon;
revoke execute on function public.mass_roster(uuid, public.ministry) from public, anon;
revoke execute on function public.roster_candidates(uuid, public.ministry, uuid[]) from public, anon;
revoke execute on function public.roster_month_progress(uuid, public.ministry, date) from public, anon;
revoke execute on function public.my_upcoming_masses() from public, anon;

grant execute on function public.save_roster_entry(uuid, public.ministry, uuid, uuid, uuid[], boolean) to authenticated;
grant execute on function public.remove_roster_entry(uuid, uuid) to authenticated;
grant execute on function public.move_roster_entry(uuid, uuid, boolean) to authenticated;
grant execute on function public.set_roster_group(uuid, public.ministry, uuid, text) to authenticated;
grant execute on function public.set_mass_community_excused(uuid, public.ministry, uuid, boolean) to authenticated;
grant execute on function public.set_community_month_ready(uuid, public.ministry, date, boolean) to authenticated;
grant execute on function public.publish_parish_month(uuid, public.ministry, date) to authenticated;
grant execute on function public.roster_scopes() to authenticated;
grant execute on function public.roster_month(uuid, public.ministry, date) to authenticated;
grant execute on function public.mass_roster(uuid, public.ministry) to authenticated;
grant execute on function public.roster_candidates(uuid, public.ministry, uuid[]) to authenticated;
grant execute on function public.roster_month_progress(uuid, public.ministry, date) to authenticated;
grant execute on function public.my_upcoming_masses() to authenticated;

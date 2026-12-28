-- Meu Altar — missas avulsas e recorrentes (RF-31, RF-70 a RF-74, RN-12)
-- Toda gravação em "mass" e "mass_recurrence" passa pelas funções abaixo, que conferem quem chama.
-- Datas e horários são os do fuso America/Sao_Paulo.

-- ---------------------------------------------------------------------------
-- Estrutura
-- ---------------------------------------------------------------------------

alter table public.mass
  -- Data em que a recorrência previa esta missa. Não muda quando a data ou o horário são alterados à mão,
  -- então a geração não recria a original.
  add column recurrence_date date,
  -- Alterada à mão: editar ou encerrar a recorrência não mexe mais nela.
  add column edited boolean not null default false;

update public.mass set recurrence_date = (starts_at at time zone 'America/Sao_Paulo')::date
where recurrence_id is not null;
-- Se houver duas do mesmo dia na mesma recorrência, a mais nova vira avulsa.
update public.mass m set recurrence_id = null, recurrence_date = null
where exists (
  select 1 from public.mass older
  where older.recurrence_id = m.recurrence_id and older.recurrence_date = m.recurrence_date
    and (older.created_at, older.id) < (m.created_at, m.id)
);

alter table public.mass
  add constraint mass_recurrence_date_check check ((recurrence_id is null) = (recurrence_date is null));
drop index public.mass_recurrence_idx;
create unique index mass_recurrence_date_idx on public.mass (recurrence_id, recurrence_date)
  where recurrence_id is not null;

alter table public.mass_recurrence
  -- Até que dia as datas já foram geradas (ver mass_horizon).
  add column generated_until date,
  -- O fim da recorrência é só "ends_on".
  drop column active;

-- ---------------------------------------------------------------------------
-- A gravação direta deixa de existir
-- ---------------------------------------------------------------------------

drop policy mass_recurrence_insert on public.mass_recurrence;
drop policy mass_recurrence_update on public.mass_recurrence;
drop policy mass_insert on public.mass;
drop policy mass_update on public.mass;
revoke insert, update on public.mass_recurrence, public.mass from authenticated;

-- ---------------------------------------------------------------------------
-- Utilitários (uso interno das funções deste arquivo)
-- ---------------------------------------------------------------------------

create function public.today_in_brazil()
returns date
language sql stable set search_path = ''
as $$
  select (now() at time zone 'America/Sao_Paulo')::date;
$$;

-- As recorrências ficam geradas até o último dia do mês que está 12 meses à frente. O limite avança a cada
-- virada de mês; quem completa as datas é extend_mass_recurrences.
create function public.mass_horizon()
returns date
language sql stable set search_path = ''
as $$
  select (date_trunc('month', public.today_in_brazil()::timestamp) + interval '13 months' - interval '1 day')::date;
$$;

create function public.mass_starts_at(p_date date, p_time time)
returns timestamptz
language sql stable set search_path = ''
as $$
  select (p_date + p_time) at time zone 'America/Sao_Paulo';
$$;

-- Missa com escala ou presença confirmada tem histórico: não é apagada nem muda junto com a recorrência (RN-12).
create function public.mass_has_roster(p_mass_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.roster where mass_id = p_mass_id)
      or exists (select 1 from public.attendance where mass_id = p_mass_id);
$$;

-- Admin, coordenação ou liderança de alguma comunidade da paróquia: vê as missas da paróquia toda.
create function public.is_parish_team(p_parish_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.manages_parish(p_parish_id) or public.has_membership(p_parish_id, 'COMMUNITY_LEADER');
$$;

-- ---------------------------------------------------------------------------
-- Geração das datas da recorrência (RF-73)
-- ---------------------------------------------------------------------------

-- Cria as datas que faltam, de hoje até o limite. Pode rodar quantas vezes for: cada data prevista só
-- existe uma vez. Missa que já passou nunca é criada.
create function public.generate_recurrence_masses(p_recurrence_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_recurrence public.mass_recurrence;
  v_from date;
  v_to date;
begin
  select * into v_recurrence from public.mass_recurrence where id = p_recurrence_id;
  -- Comunidade desativada não ganha datas novas.
  if not exists (select 1 from public.community where id = v_recurrence.community_id and active) then
    return;
  end if;
  v_from := greatest(v_recurrence.starts_on, public.today_in_brazil());
  v_to := least(coalesce(v_recurrence.ends_on, public.mass_horizon()), public.mass_horizon());

  insert into public.mass (
    community_id, recurrence_id, recurrence_date, starts_at, title, mass_type, all_vested, created_by
  )
  select v_recurrence.community_id, v_recurrence.id, v_from + i,
    public.mass_starts_at(v_from + i, v_recurrence.start_time),
    v_recurrence.title, v_recurrence.mass_type, v_recurrence.all_vested, v_recurrence.created_by
  from generate_series(0, v_to - v_from) as i
  where extract(dow from v_from + i) = v_recurrence.weekday
    and public.mass_starts_at(v_from + i, v_recurrence.start_time) > now()
  on conflict (recurrence_id, recurrence_date) where recurrence_id is not null do nothing;

  update public.mass_recurrence set generated_until = v_to where id = p_recurrence_id;
end;
$$;

-- Leva a recorrência editada ou encerrada para as datas futuras. Ficam como estão as alteradas, as
-- canceladas, as que têm escala e tudo o que já passou.
create function public.apply_mass_recurrence(p_recurrence_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_recurrence public.mass_recurrence;
begin
  select * into v_recurrence from public.mass_recurrence where id = p_recurrence_id;

  -- Datas que a recorrência deixou de prever (outro dia da semana ou fora do período).
  delete from public.mass m
  where m.recurrence_id = p_recurrence_id and m.starts_at > now() and not m.edited and not m.canceled
    and (
      extract(dow from m.recurrence_date) <> v_recurrence.weekday
      or m.recurrence_date < v_recurrence.starts_on
      or m.recurrence_date > v_recurrence.ends_on
    )
    and not public.mass_has_roster(m.id);

  update public.mass m
  set community_id = v_recurrence.community_id,
      starts_at = public.mass_starts_at(m.recurrence_date, v_recurrence.start_time),
      title = v_recurrence.title,
      mass_type = v_recurrence.mass_type,
      all_vested = v_recurrence.all_vested
  where m.recurrence_id = p_recurrence_id and m.starts_at > now() and not m.edited and not m.canceled
    -- Um horário que hoje já passou não é aplicado à missa de hoje.
    and public.mass_starts_at(m.recurrence_date, v_recurrence.start_time) > now()
    and not public.mass_has_roster(m.id);

  perform public.generate_recurrence_masses(p_recurrence_id);
end;
$$;

-- Há datas dentro do limite ainda não geradas? A tela confere antes de mostrar o mês.
create function public.mass_horizon_pending(p_parish_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.is_parish_team(p_parish_id) and exists (
    select 1
    from public.mass_recurrence r
    join public.community c on c.id = r.community_id
    where c.parish_id = p_parish_id and c.active
      and (r.generated_until is null
           or r.generated_until < least(coalesce(r.ends_on, public.mass_horizon()), public.mass_horizon()))
  );
$$;

-- Completa as datas até o limite. Não muda nada do que já existe, então qualquer pessoa da equipe dispara.
create function public.extend_mass_recurrences(p_parish_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_recurrence_id uuid;
begin
  if not public.is_parish_team(p_parish_id) then
    raise exception 'Só a equipe da paróquia vê as missas.';
  end if;
  for v_recurrence_id in
    select r.id
    from public.mass_recurrence r
    join public.community c on c.id = r.community_id
    where c.parish_id = p_parish_id and c.active
      and (r.generated_until is null
           or r.generated_until < least(coalesce(r.ends_on, public.mass_horizon()), public.mass_horizon()))
    order by r.id
    for update of r
  loop
    perform public.generate_recurrence_masses(v_recurrence_id);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Leitura para a equipe
-- ---------------------------------------------------------------------------

-- As missas com a data e o horário já no fuso do Brasil. "has_roster" considera as escalas de todas as
-- pastorais, mesmo as que quem chama não vê: é o que decide se a missa pode ser excluída.
create function public.list_masses(
  p_parish_id uuid default null,
  p_month date default null,
  p_mass_id uuid default null
)
returns table (
  id uuid,
  parish_id uuid,
  community_id uuid,
  community_name text,
  community_abbreviation text,
  community_active boolean,
  recurrence_id uuid,
  local_date text,
  local_time text,
  title text,
  mass_type public.mass_type,
  all_vested boolean,
  notes text,
  canceled boolean,
  has_roster boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select m.id, c.parish_id, c.id, c.name, c.abbreviation, c.active, m.recurrence_id,
    to_char(m.starts_at at time zone 'America/Sao_Paulo', 'YYYY-MM-DD'),
    to_char(m.starts_at at time zone 'America/Sao_Paulo', 'HH24:MI'),
    m.title, m.mass_type, m.all_vested, m.notes, m.canceled, public.mass_has_roster(m.id)
  from public.mass m
  join public.community c on c.id = m.community_id
  where public.is_parish_team(c.parish_id)
    and (p_parish_id is null or c.parish_id = p_parish_id)
    and (p_month is null or public.month_of(m.starts_at) = p_month)
    and (p_mass_id is null or m.id = p_mass_id)
  order by m.starts_at, c.is_main_church desc, c.abbreviation;
$$;

-- ---------------------------------------------------------------------------
-- Missa (RF-70, RF-72, RF-74)
-- ---------------------------------------------------------------------------

-- Cria (p_mass_id nulo) ou edita uma missa. Numa data de recorrência, vale só para aquele dia.
-- p_data: community_id, date "AAAA-MM-DD", time "HH:MM", title, mass_type, all_vested, notes.
-- Já havendo missa na comunidade e horário, recusa com a dica DUPLICATE_MASS; p_allow_duplicate confirma.
create function public.save_mass(p_mass_id uuid, p_data jsonb, p_allow_duplicate boolean default false)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mass public.mass;
  v_community public.community;
  v_date date := nullif(p_data ->> 'date', '')::date;
  v_time time := nullif(p_data ->> 'time', '')::time;
  v_title text := public.clean_text(p_data ->> 'title');
  v_notes text := nullif(trim(coalesce(p_data ->> 'notes', '')), '');
  v_type public.mass_type := coalesce(nullif(p_data ->> 'mass_type', ''), 'WEEKDAY')::public.mass_type;
  v_all_vested boolean := coalesce((p_data ->> 'all_vested')::boolean, false);
  v_starts_at timestamptz;
  v_conflict record;
  v_id uuid;
begin
  if p_mass_id is not null then
    select * into v_mass from public.mass where id = p_mass_id for update;
    if v_mass.id is null or not public.manages_masses(v_mass.community_id) then
      raise exception 'Missa não encontrada, ou de uma comunidade que você não gerencia.';
    end if;
  end if;

  -- Trava a comunidade: duas pessoas cadastrando o mesmo horário não passam as duas sem aviso.
  select * into v_community from public.community where id = nullif(p_data ->> 'community_id', '')::uuid
  for no key update;
  if v_community.id is null or not public.manages_masses(v_community.id) then
    raise exception 'Você não pode cadastrar missas nessa comunidade.';
  end if;
  if not v_community.active then
    raise exception 'Essa comunidade está desativada.';
  end if;
  if p_mass_id is not null and v_community.parish_id is distinct from
    (select c.parish_id from public.community c where c.id = v_mass.community_id)
  then
    raise exception 'A missa não pode mudar de paróquia.';
  end if;

  if v_date is null or v_time is null then
    raise exception 'Informe a data e o horário.';
  end if;
  v_starts_at := public.mass_starts_at(v_date, v_time);
  -- Data nova: nem no passado, nem um ano digitado errado. Corrigir uma missa antiga continua possível.
  if p_mass_id is null or v_date <> (v_mass.starts_at at time zone 'America/Sao_Paulo')::date then
    if v_date < public.today_in_brazil() then
      raise exception 'Essa data já passou.';
    end if;
    if v_date > public.today_in_brazil() + interval '2 years' then
      raise exception 'Escolha uma data nos próximos dois anos.';
    end if;
  end if;
  if length(v_title) > 120 then
    raise exception 'O título está muito longo.';
  end if;
  if length(v_notes) > 500 then
    raise exception 'A observação pode ter até 500 letras.';
  end if;

  if not coalesce(p_allow_duplicate, false)
    and (p_mass_id is null or v_mass.community_id <> v_community.id or v_mass.starts_at <> v_starts_at)
  then
    select found.title into v_conflict
    from (
      select m.title from public.mass m
      where m.community_id = v_community.id and m.starts_at = v_starts_at and not m.canceled
        and m.id is distinct from p_mass_id
      union all
      -- Recorrência que ainda vai gerar essa data.
      select r.title from public.mass_recurrence r
      where r.community_id = v_community.id and r.weekday = extract(dow from v_date) and r.start_time = v_time
        and v_date >= r.starts_on and (r.ends_on is null or v_date <= r.ends_on)
        and v_date > coalesce(r.generated_until, '-infinity'::date)
    ) as found
    limit 1;
    if found then
      raise exception 'Já existe missa na comunidade % em % às %.',
        v_community.name, to_char(v_date, 'DD/MM/YYYY'),
        to_char(v_time, 'HH24:MI') || coalesce(' (' || v_conflict.title || ')', '')
        using hint = 'DUPLICATE_MASS';
    end if;
  end if;

  if p_mass_id is null then
    insert into public.mass (community_id, starts_at, title, mass_type, all_vested, notes, created_by)
    values (v_community.id, v_starts_at, v_title, v_type, v_all_vested, v_notes, auth.uid())
    returning id into v_id;
  else
    v_id := p_mass_id;
    update public.mass
    set community_id = v_community.id, starts_at = v_starts_at, title = v_title, mass_type = v_type,
        all_vested = v_all_vested, notes = v_notes,
        -- Salvar sem mudar nada não tira a data da recorrência.
        edited = edited or (community_id, starts_at, title, mass_type, all_vested, notes)
          is distinct from (v_community.id, v_starts_at, v_title, v_type, v_all_vested, v_notes)
    where id = p_mass_id;
  end if;

  -- Sem título nem observação no registro: podem citar o nome de alguém.
  perform public.log_audit(case when p_mass_id is null then 'MASS_CREATED' else 'MASS_UPDATED' end,
    'mass', v_id, v_community.parish_id,
    jsonb_build_object('community_id', v_community.id, 'starts_at', v_starts_at));
  return v_id;
end;
$$;

-- Cancelar e restaurar (RF-73). O aviso aos escalados (RF-75) virá com a montagem da escala.
create function public.set_mass_canceled(p_mass_id uuid, p_canceled boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mass public.mass;
  v_community public.community;
  v_recurrence public.mass_recurrence;
begin
  select * into v_mass from public.mass where id = p_mass_id for update;
  if v_mass.id is null or not public.manages_masses(v_mass.community_id) then
    raise exception 'Missa não encontrada, ou de uma comunidade que você não gerencia.';
  end if;
  if p_canceled is null or p_canceled = v_mass.canceled then
    return;
  end if;
  select * into v_community from public.community where id = v_mass.community_id;
  if not p_canceled and not v_community.active then
    raise exception 'Essa comunidade está desativada.';
  end if;

  update public.mass set canceled = p_canceled where id = p_mass_id;

  -- A data restaurada volta a acompanhar a recorrência. Se a recorrência mudou de dia ou de comunidade, ou
  -- acabou, enquanto ela estava cancelada, vira uma data mantida à mão.
  if not p_canceled and v_mass.recurrence_id is not null and not v_mass.edited and v_mass.starts_at > now()
    and not public.mass_has_roster(p_mass_id)
  then
    select * into v_recurrence from public.mass_recurrence where id = v_mass.recurrence_id;
    if extract(dow from v_mass.recurrence_date) = v_recurrence.weekday
      and v_recurrence.community_id = v_mass.community_id
      and v_mass.recurrence_date >= v_recurrence.starts_on
      and (v_recurrence.ends_on is null or v_mass.recurrence_date <= v_recurrence.ends_on)
      and public.mass_starts_at(v_mass.recurrence_date, v_recurrence.start_time) > now()
    then
      update public.mass
      set starts_at = public.mass_starts_at(recurrence_date, v_recurrence.start_time),
          title = v_recurrence.title, mass_type = v_recurrence.mass_type, all_vested = v_recurrence.all_vested
      where id = p_mass_id;
    else
      update public.mass set edited = true where id = p_mass_id;
    end if;
  end if;

  perform public.log_audit(case when p_canceled then 'MASS_CANCELED' else 'MASS_RESTORED' end,
    'mass', p_mass_id, v_community.parish_id,
    jsonb_build_object('community_id', v_community.id, 'starts_at', v_mass.starts_at));
end;
$$;

-- Só missa avulsa sem escala. Uma data de recorrência é cancelada: apagada, a geração a criaria de novo.
create function public.delete_mass(p_mass_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mass public.mass;
  v_parish_id uuid;
begin
  select * into v_mass from public.mass where id = p_mass_id for update;
  if v_mass.id is null or not public.manages_masses(v_mass.community_id) then
    raise exception 'Missa não encontrada, ou de uma comunidade que você não gerencia.';
  end if;
  if v_mass.recurrence_id is not null then
    raise exception 'Uma data de missa recorrente não é excluída. Cancele esta data.';
  end if;
  if public.mass_has_roster(p_mass_id) then
    raise exception 'Essa missa tem escala e não pode ser excluída. Cancele a missa.';
  end if;
  select parish_id into v_parish_id from public.community where id = v_mass.community_id;

  delete from public.mass where id = p_mass_id;
  perform public.log_audit('MASS_DELETED', 'mass', p_mass_id, v_parish_id,
    jsonb_build_object('community_id', v_mass.community_id, 'starts_at', v_mass.starts_at));
end;
$$;

-- ---------------------------------------------------------------------------
-- Recorrência (RF-73, RF-74)
-- ---------------------------------------------------------------------------

-- Cria (p_recurrence_id nulo) ou edita uma missa recorrente e já gera as datas.
-- p_data: community_id, weekday (0 = domingo), time, title, mass_type, all_vested, starts_on, ends_on (opcional).
create function public.save_mass_recurrence(
  p_recurrence_id uuid,
  p_data jsonb,
  p_allow_duplicate boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_recurrence public.mass_recurrence;
  v_community public.community;
  v_weekday smallint := nullif(p_data ->> 'weekday', '')::smallint;
  v_time time := nullif(p_data ->> 'time', '')::time;
  v_title text := public.clean_text(p_data ->> 'title');
  v_type public.mass_type := coalesce(nullif(p_data ->> 'mass_type', ''), 'WEEKDAY')::public.mass_type;
  v_all_vested boolean := coalesce((p_data ->> 'all_vested')::boolean, false);
  v_starts_on date := nullif(p_data ->> 'starts_on', '')::date;
  v_ends_on date := nullif(p_data ->> 'ends_on', '')::date;
  v_from date;
  v_conflicts int;
  v_first_conflict date;
  v_id uuid;
begin
  if p_recurrence_id is not null then
    select * into v_recurrence from public.mass_recurrence where id = p_recurrence_id for update;
    if v_recurrence.id is null or not public.manages_masses(v_recurrence.community_id) then
      raise exception 'Missa recorrente não encontrada, ou de uma comunidade que você não gerencia.';
    end if;
  end if;

  select * into v_community from public.community where id = nullif(p_data ->> 'community_id', '')::uuid
  for no key update;
  if v_community.id is null or not public.manages_masses(v_community.id) then
    raise exception 'Você não pode cadastrar missas nessa comunidade.';
  end if;
  if not v_community.active then
    raise exception 'Essa comunidade está desativada.';
  end if;
  if p_recurrence_id is not null and v_community.parish_id is distinct from
    (select c.parish_id from public.community c where c.id = v_recurrence.community_id)
  then
    raise exception 'A missa não pode mudar de paróquia.';
  end if;

  if v_weekday is null or v_weekday not between 0 and 6 or v_time is null then
    raise exception 'Informe o dia da semana e o horário.';
  end if;
  if v_starts_on is null then
    raise exception 'Informe a data de início.';
  end if;
  if p_recurrence_id is null or v_starts_on <> v_recurrence.starts_on then
    if v_starts_on < public.today_in_brazil() then
      raise exception 'O início não pode ser uma data que já passou.';
    end if;
    if v_starts_on > public.today_in_brazil() + interval '2 years' then
      raise exception 'Escolha um início nos próximos dois anos.';
    end if;
  end if;
  -- Recorrência encerrada antes de começar continua editável sem mexer no período.
  if v_ends_on < v_starts_on
    and (p_recurrence_id is null or (v_starts_on, v_ends_on) is distinct from (v_recurrence.starts_on, v_recurrence.ends_on))
  then
    raise exception 'O fim não pode ser antes do início.';
  end if;
  if length(v_title) > 120 then
    raise exception 'O título está muito longo.';
  end if;

  if not coalesce(p_allow_duplicate, false)
    and (p_recurrence_id is null
         or (v_recurrence.community_id, v_recurrence.weekday, v_recurrence.start_time)
            is distinct from (v_community.id, v_weekday, v_time))
  then
    v_from := greatest(v_starts_on, public.today_in_brazil());
    -- Missas já marcadas nas datas que seriam geradas.
    select count(*), min(v_from + i) into v_conflicts, v_first_conflict
    from generate_series(0, least(coalesce(v_ends_on, public.mass_horizon()), public.mass_horizon()) - v_from) as i
    where extract(dow from v_from + i) = v_weekday
      and public.mass_starts_at(v_from + i, v_time) > now()
      and exists (
        select 1 from public.mass m
        where m.community_id = v_community.id and m.starts_at = public.mass_starts_at(v_from + i, v_time)
          and not m.canceled
          -- As datas da própria recorrência não contam. As avulsas (sem recorrência) contam.
          and (p_recurrence_id is null or m.recurrence_id is distinct from p_recurrence_id)
      );
    if v_conflicts > 0 then
      raise exception 'Já existe missa na comunidade % nesse horário em % (%).',
        v_community.name,
        case when v_conflicts = 1 then '1 das datas' else v_conflicts || ' das datas' end,
        case when v_conflicts = 1 then to_char(v_first_conflict, 'DD/MM/YYYY')
             else 'a primeira em ' || to_char(v_first_conflict, 'DD/MM/YYYY') end
        using hint = 'DUPLICATE_MASS';
    end if;
    -- Outra recorrência no mesmo horário cujas datas ainda não apareceram (período além do limite).
    if exists (
      select 1 from public.mass_recurrence r
      where r.community_id = v_community.id and r.weekday = v_weekday and r.start_time = v_time
        and r.id is distinct from p_recurrence_id
        and greatest(r.starts_on, v_from) <= least(coalesce(r.ends_on, 'infinity'::date), coalesce(v_ends_on, 'infinity'::date))
    ) then
      raise exception 'Já existe uma missa recorrente na comunidade % nesse dia e horário.', v_community.name
        using hint = 'DUPLICATE_MASS';
    end if;
  end if;

  if p_recurrence_id is null then
    insert into public.mass_recurrence (
      community_id, weekday, start_time, title, mass_type, all_vested, starts_on, ends_on, created_by
    )
    values (v_community.id, v_weekday, v_time, v_title, v_type, v_all_vested, v_starts_on, v_ends_on, auth.uid())
    returning id into v_id;
  else
    v_id := p_recurrence_id;
    update public.mass_recurrence
    set community_id = v_community.id, weekday = v_weekday, start_time = v_time, title = v_title,
        mass_type = v_type, all_vested = v_all_vested, starts_on = v_starts_on, ends_on = v_ends_on
    where id = p_recurrence_id;
  end if;

  perform public.apply_mass_recurrence(v_id);
  perform public.log_audit(
    case when p_recurrence_id is null then 'MASS_RECURRENCE_CREATED' else 'MASS_RECURRENCE_UPDATED' end,
    'mass_recurrence', v_id, v_community.parish_id,
    jsonb_build_object('community_id', v_community.id, 'weekday', v_weekday, 'time', v_time));
  return v_id;
end;
$$;

-- Encerra a recorrência depois de p_ends_on. Ontem = nenhuma missa de hoje em diante.
create function public.end_mass_recurrence(p_recurrence_id uuid, p_ends_on date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_recurrence public.mass_recurrence;
  v_parish_id uuid;
begin
  select * into v_recurrence from public.mass_recurrence where id = p_recurrence_id for update;
  if v_recurrence.id is null or not public.manages_masses(v_recurrence.community_id) then
    raise exception 'Missa recorrente não encontrada, ou de uma comunidade que você não gerencia.';
  end if;
  if v_recurrence.ends_on < public.today_in_brazil() then
    raise exception 'Essa missa recorrente já foi encerrada.';
  end if;
  if p_ends_on is null or p_ends_on < public.today_in_brazil() - 1 then
    raise exception 'A última data não pode estar no passado.';
  end if;
  if p_ends_on > v_recurrence.ends_on then
    raise exception 'Para adiar o fim, edite a missa recorrente.';
  end if;
  select parish_id into v_parish_id from public.community where id = v_recurrence.community_id;

  update public.mass_recurrence set ends_on = p_ends_on where id = p_recurrence_id;
  perform public.apply_mass_recurrence(p_recurrence_id);
  perform public.log_audit('MASS_RECURRENCE_ENDED', 'mass_recurrence', p_recurrence_id, v_parish_id,
    jsonb_build_object('community_id', v_recurrence.community_id, 'ends_on', p_ends_on));
end;
$$;

-- ---------------------------------------------------------------------------
-- Permissões de execução
-- ---------------------------------------------------------------------------

-- Internas: só as funções acima chamam.
revoke execute on function public.today_in_brazil() from public, anon, authenticated;
revoke execute on function public.mass_horizon() from public, anon, authenticated;
revoke execute on function public.mass_starts_at(date, time) from public, anon, authenticated;
revoke execute on function public.mass_has_roster(uuid) from public, anon, authenticated;
revoke execute on function public.is_parish_team(uuid) from public, anon, authenticated;
revoke execute on function public.generate_recurrence_masses(uuid) from public, anon, authenticated;
revoke execute on function public.apply_mass_recurrence(uuid) from public, anon, authenticated;

revoke execute on function public.mass_horizon_pending(uuid) from public, anon;
revoke execute on function public.extend_mass_recurrences(uuid) from public, anon;
revoke execute on function public.list_masses(uuid, date, uuid) from public, anon;
revoke execute on function public.save_mass(uuid, jsonb, boolean) from public, anon;
revoke execute on function public.set_mass_canceled(uuid, boolean) from public, anon;
revoke execute on function public.delete_mass(uuid) from public, anon;
revoke execute on function public.save_mass_recurrence(uuid, jsonb, boolean) from public, anon;
revoke execute on function public.end_mass_recurrence(uuid, date) from public, anon;

grant execute on function public.mass_horizon_pending(uuid) to authenticated;
grant execute on function public.extend_mass_recurrences(uuid) to authenticated;
grant execute on function public.list_masses(uuid, date, uuid) to authenticated;
grant execute on function public.save_mass(uuid, jsonb, boolean) to authenticated;
grant execute on function public.set_mass_canceled(uuid, boolean) to authenticated;
grant execute on function public.delete_mass(uuid) to authenticated;
grant execute on function public.save_mass_recurrence(uuid, jsonb, boolean) to authenticated;
grant execute on function public.end_mass_recurrence(uuid, date) to authenticated;

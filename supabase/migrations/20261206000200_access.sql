-- Meu Altar — autenticação e controle de acesso (RLS)
-- Permissões descritas em docs/01-requisitos.md, seção 4.11. O banco é a fonte da verdade (RNF-05):
-- a interface só esconde botões; quem decide o que cada um vê e altera são as políticas abaixo.
-- Ações que mexem em várias tabelas de uma vez (aceitar convite, cadastrar paróquia, publicar escala…)
-- serão funções RPC "security definer" próprias, em migrations seguintes.

-- ---------------------------------------------------------------------------
-- Supabase Auth
-- ---------------------------------------------------------------------------

-- Cria o perfil quando alguém se cadastra (e-mail/senha ou Google).
create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profile (id, email, name)
  values (
    new.id,
    lower(new.email),
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', '')
  );
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.create_profile_for_new_user();

-- Hook "before user created" do Supabase Auth (RF-04, RF-10): só deixa criar conta quem tem
-- convite pendente para o e-mail. Enquanto não existe Master, libera o cadastro (instalação).
create or replace function public.before_user_created_hook(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(event -> 'user' ->> 'email');
begin
  if not exists (select 1 from public.profile where is_master) then
    return '{}'::jsonb;
  end if;
  if exists (
    select 1 from public.invitation i
    where i.email = v_email and i.status = 'PENDING' and i.expires_at > now()
  ) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403,
    'message', 'Cadastro só por convite. Peça um convite à coordenação da sua pastoral.'
  ));
end;
$$;
revoke execute on function public.before_user_created_hook(jsonb) from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    grant execute on function public.before_user_created_hook(jsonb) to supabase_auth_admin;
  end if;
end;
$$;

-- Marca a conta Master (RF-10). Rodar uma vez no SQL Editor, depois que o Master criar a conta:
--   select public.set_master('email@exemplo.com');
create or replace function public.set_master(p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profile set is_master = true where email = lower(trim(p_email));
  if not found then
    raise exception 'Nenhuma conta com o e-mail %.', p_email;
  end if;
end;
$$;
revoke execute on function public.set_master(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Funções de permissão (usadas pelas políticas)
-- Todas são security definer para ler vínculos sem cair nas próprias políticas (evita recursão).
-- ---------------------------------------------------------------------------

create or replace function public.current_user_is_master()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.profile where id = auth.uid() and is_master and active);
$$;

-- Tem vínculo ativo com o papel na paróquia (pastoral e comunidade opcionais).
create or replace function public.has_membership(
  p_parish uuid,
  p_role public.membership_role,
  p_ministry public.ministry default null,
  p_community uuid default null
)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.membership m
    join public.profile u on u.id = m.user_id and u.active
    where m.user_id = auth.uid()
      and m.status = 'ACTIVE'
      and m.parish_id = p_parish
      and m.role = p_role
      and (p_ministry is null or m.ministry = p_ministry)
      and (p_community is null or m.community_id = p_community)
  );
$$;

-- Admin de Paróquia ou coordenador da pastoral: gerencia a pastoral inteira na paróquia.
create or replace function public.manages_ministry(p_parish uuid, p_ministry public.ministry)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.has_membership(p_parish, 'PARISH_ADMIN')
      or public.has_membership(p_parish, 'COORDINATOR', p_ministry);
$$;

-- Quem gerencia a pastoral na comunidade: os de cima + liderança daquela comunidade.
create or replace function public.manages_community(p_community uuid, p_ministry public.ministry)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.community c
    where c.id = p_community
      and (
        public.manages_ministry(c.parish_id, p_ministry)
        or public.has_membership(c.parish_id, 'COMMUNITY_LEADER', p_ministry, c.id)
      )
  );
$$;

-- Equipe da pastoral na paróquia (Admin, coordenadores e lideranças de qualquer comunidade):
-- vê rascunhos, andamento e dados dos servidores (RF-86c).
create or replace function public.is_ministry_team(p_parish uuid, p_ministry public.ministry)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.manages_ministry(p_parish, p_ministry)
      or public.has_membership(p_parish, 'COMMUNITY_LEADER', p_ministry);
$$;

-- Coordenador de qualquer pastoral na paróquia (edita paróquia e comunidades, RF-27).
create or replace function public.coordinates_parish(p_parish uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.has_membership(p_parish, 'COORDINATOR');
$$;

-- Pode cadastrar missas na comunidade (RF-31, RF-70, RF-72): Admin, qualquer coordenador
-- da paróquia ou liderança daquela comunidade.
create or replace function public.manages_masses(p_community uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.community c
    where c.id = p_community
      and (
        public.has_membership(c.parish_id, 'PARISH_ADMIN')
        or public.has_membership(c.parish_id, 'COORDINATOR')
        or public.has_membership(c.parish_id, 'COMMUNITY_LEADER', null, c.id)
      )
  );
$$;

-- O usuário é o próprio servidor ou um responsável com login.
create or replace function public.is_self_or_guardian(p_altar_server uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.altar_server s where s.id = p_altar_server and s.user_id = auth.uid())
      or exists (select 1 from public.guardian g where g.altar_server_id = p_altar_server and g.user_id = auth.uid());
$$;

-- Gerencia o servidor (coordenação/liderança da comunidade de origem, Admin).
create or replace function public.manages_altar_server(p_altar_server uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.altar_server s
    where s.id = p_altar_server and public.manages_community(s.home_community_id, s.ministry)
  );
$$;

-- Equipe da pastoral do servidor (lê dados de contato, habilidades…).
create or replace function public.is_altar_server_team(p_altar_server uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.altar_server s
    where s.id = p_altar_server and public.is_ministry_team(s.parish_id, s.ministry)
  );
$$;

-- Membro da paróquia: qualquer vínculo ativo, ou servidor/responsável de servidor ativo dela.
create or replace function public.is_parish_member(p_parish uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.membership m
    where m.user_id = auth.uid() and m.status = 'ACTIVE' and m.parish_id = p_parish
  ) or exists (
    select 1 from public.altar_server s
    where s.parish_id = p_parish and s.active
      and (
        s.user_id = auth.uid()
        or exists (select 1 from public.guardian g where g.altar_server_id = s.id and g.user_id = auth.uid())
      )
  );
$$;

-- O usuário serve (ou cuida de quem serve) na pastoral da paróquia.
create or replace function public.serves_in_ministry(p_parish uuid, p_ministry public.ministry)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.altar_server s
    where s.parish_id = p_parish and s.ministry = p_ministry and s.active
      and (
        s.user_id = auth.uid()
        or exists (select 1 from public.guardian g where g.altar_server_id = s.id and g.user_id = auth.uid())
      )
  );
$$;

-- Escala visível: equipe da pastoral sempre; servidores da pastoral só com o mês publicado (RF-86).
create or replace function public.can_view_roster(p_roster uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.roster r
    join public.mass ms on ms.id = r.mass_id
    join public.community c on c.id = ms.community_id
    where r.id = p_roster
      and (
        public.is_ministry_team(c.parish_id, r.ministry)
        or (
          public.serves_in_ministry(c.parish_id, r.ministry)
          and exists (
            select 1 from public.parish_month_roster pm
            where pm.parish_id = c.parish_id and pm.ministry = r.ministry
              and pm.month = public.month_of(ms.starts_at) and pm.status = 'PUBLISHED'
          )
        )
      )
  );
$$;

create or replace function public.can_edit_roster(p_roster uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.roster r
    join public.mass ms on ms.id = r.mass_id
    where r.id = p_roster and public.manages_community(ms.community_id, r.ministry)
  );
$$;

-- A pessoa tem alguma paróquia em comum com o usuário (para ver nome de colegas de equipe).
create or replace function public.shares_parish_with(p_user uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.membership m
    where m.user_id = p_user and m.status = 'ACTIVE' and public.is_parish_member(m.parish_id)
  );
$$;

-- ---------------------------------------------------------------------------
-- RLS: liga em todas as tabelas. Sem política = ninguém (fora o service_role) acessa.
-- ---------------------------------------------------------------------------

alter table public.profile enable row level security;
alter table public.diocese enable row level security;
alter table public.parish enable row level security;
alter table public.community enable row level security;
alter table public.membership enable row level security;
alter table public.invitation enable row level security;
alter table public.join_request enable row level security;
alter table public.new_parish_request enable row level security;
alter table public.skill enable row level security;
alter table public.altar_server enable row level security;
alter table public.guardian enable row level security;
alter table public.altar_server_community enable row level security;
alter table public.availability enable row level security;
alter table public.altar_server_skill enable row level security;
alter table public.mass_recurrence enable row level security;
alter table public.mass enable row level security;
alter table public.mass_excused_community enable row level security;
alter table public.roster enable row level security;
alter table public.roster_entry enable row level security;
alter table public.roster_entry_skill enable row level security;
alter table public.attendance enable row level security;
alter table public.swap_request enable row level security;
alter table public.community_month_roster enable row level security;
alter table public.parish_month_roster enable row level security;
alter table public.audit_log enable row level security;

-- Visitantes sem login não acessam nada.
revoke all on all tables in schema public from anon;

-- profile ----------------------------------------------------------------------
create policy profile_select on public.profile for select to authenticated
  using (id = (select auth.uid()) or public.current_user_is_master() or public.shares_parish_with(id));
-- Cada um edita só os próprios dados básicos; "is_master" e "active" ficam fora do alcance.
create policy profile_update on public.profile for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
revoke insert, update, delete on public.profile from authenticated;
grant update (name, phone, birth_date) on public.profile to authenticated;

-- diocese ----------------------------------------------------------------------
create policy diocese_select on public.diocese for select to authenticated using (true);
-- Diocese digitada à mão entra pendente de revisão (RF-43).
create policy diocese_insert on public.diocese for insert to authenticated
  with check (not reviewed and created_by = (select auth.uid()));
create policy diocese_update on public.diocese for update to authenticated
  using (public.current_user_is_master()) with check (public.current_user_is_master());

-- parish -----------------------------------------------------------------------
-- Qualquer usuário logado busca paróquia pelo código (RF-46). O cadastro é por RPC.
create policy parish_select on public.parish for select to authenticated using (true);
create policy parish_update on public.parish for update to authenticated
  using (public.current_user_is_master() or public.coordinates_parish(id))
  with check (public.current_user_is_master() or public.coordinates_parish(id));

-- community --------------------------------------------------------------------
create policy community_select on public.community for select to authenticated
  using (public.current_user_is_master() or public.is_parish_member(parish_id));
create policy community_insert on public.community for insert to authenticated
  with check (not is_main_church and (public.current_user_is_master() or public.coordinates_parish(parish_id)));
create policy community_update on public.community for update to authenticated
  using (public.current_user_is_master() or public.coordinates_parish(parish_id))
  with check (public.current_user_is_master() or public.coordinates_parish(parish_id));

-- membership (escrita só por RPC: aceitar convite, aprovar pedido, sair) ---------
create policy membership_select on public.membership for select to authenticated
  using (user_id = (select auth.uid()) or public.current_user_is_master() or public.is_parish_member(parish_id));

-- invitation (criação, reenvio e cancelamento por RPC, que gera o token) ---------
create policy invitation_select on public.invitation for select to authenticated
  using (
    invited_by = (select auth.uid())
    or public.current_user_is_master()
    or (parish_id is not null and public.coordinates_parish(parish_id))
    or (community_id is not null and ministry is not null and public.manages_community(community_id, ministry))
  );

-- join_request -----------------------------------------------------------------
create policy join_request_select on public.join_request for select to authenticated
  using (user_id = (select auth.uid()) or public.current_user_is_master() or public.coordinates_parish(parish_id));
create policy join_request_insert on public.join_request for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'PENDING' and decided_by is null);

-- new_parish_request -------------------------------------------------------------
create policy new_parish_request_select on public.new_parish_request for select to authenticated
  using (user_id = (select auth.uid()) or public.current_user_is_master());
create policy new_parish_request_insert on public.new_parish_request for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'PENDING' and decided_by is null and parish_id is null);

-- skill --------------------------------------------------------------------------
create policy skill_select on public.skill for select to authenticated
  using (parish_id is null or public.current_user_is_master() or public.is_parish_member(parish_id));
-- Extras da paróquia (RF-64): coordenador da pastoral.
create policy skill_insert on public.skill for insert to authenticated
  with check (parish_id is not null and public.has_membership(parish_id, 'COORDINATOR', ministry));
create policy skill_update on public.skill for update to authenticated
  using (parish_id is not null and public.has_membership(parish_id, 'COORDINATOR', ministry))
  with check (parish_id is not null and public.has_membership(parish_id, 'COORDINATOR', ministry));

-- altar_server -------------------------------------------------------------------
-- Dados completos (nascimento, telefone) só para a equipe e para quem cuida do servidor.
-- Os demais membros da paróquia usam a view altar_server_public (nome na escala, sigla, foto).
create policy altar_server_select on public.altar_server for select to authenticated
  using (public.is_ministry_team(parish_id, ministry) or public.is_self_or_guardian(id));
create policy altar_server_insert on public.altar_server for insert to authenticated
  with check (public.manages_community(home_community_id, ministry));
create policy altar_server_update on public.altar_server for update to authenticated
  using (public.manages_altar_server(id) or public.is_self_or_guardian(id))
  with check (public.manages_community(home_community_id, ministry) or public.is_self_or_guardian(id));

-- Quem cuida do servidor não muda pastoral, paróquia, comunidade de origem nem situação.
create or replace function public.protect_altar_server()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated' and not public.manages_community(old.home_community_id, old.ministry) then
    if new.parish_id is distinct from old.parish_id
      or new.ministry is distinct from old.ministry
      or new.home_community_id is distinct from old.home_community_id
      or new.active is distinct from old.active
      or new.user_id is distinct from old.user_id
      or new.skills_set_at is distinct from old.skills_set_at
    then
      raise exception 'Só a coordenação pode alterar esses dados do servidor.';
    end if;
  end if;
  return new;
end;
$$;
create trigger altar_server_protect before update on public.altar_server
  for each row execute function public.protect_altar_server();

create view public.altar_server_public
with (security_barrier)
as
  select s.id, s.parish_id, s.home_community_id, c.abbreviation as community_abbreviation,
         s.ministry, s.display_name, s.photo_path, s.role, s.active
  from public.altar_server s
  join public.community c on c.id = s.home_community_id
  where public.current_user_is_master() or public.is_parish_member(s.parish_id);
revoke all on public.altar_server_public from anon;
grant select on public.altar_server_public to authenticated;

-- guardian, altar_server_community, availability ---------------------------------
create policy guardian_select on public.guardian for select to authenticated
  using (public.is_altar_server_team(altar_server_id) or public.is_self_or_guardian(altar_server_id));
create policy guardian_insert on public.guardian for insert to authenticated
  with check (public.manages_altar_server(altar_server_id) or public.is_self_or_guardian(altar_server_id));
create policy guardian_update on public.guardian for update to authenticated
  using (public.manages_altar_server(altar_server_id) or public.is_self_or_guardian(altar_server_id))
  with check (public.manages_altar_server(altar_server_id) or public.is_self_or_guardian(altar_server_id));
create policy guardian_delete on public.guardian for delete to authenticated
  using (public.manages_altar_server(altar_server_id) or public.is_self_or_guardian(altar_server_id));

create policy altar_server_community_select on public.altar_server_community for select to authenticated
  using (public.is_altar_server_team(altar_server_id) or public.is_self_or_guardian(altar_server_id));
create policy altar_server_community_insert on public.altar_server_community for insert to authenticated
  with check (
    (public.manages_altar_server(altar_server_id) or public.is_self_or_guardian(altar_server_id))
    and exists (
      select 1 from public.altar_server s join public.community c on c.parish_id = s.parish_id
      where s.id = altar_server_id and c.id = community_id
    )
  );
create policy altar_server_community_delete on public.altar_server_community for delete to authenticated
  using (public.manages_altar_server(altar_server_id) or public.is_self_or_guardian(altar_server_id));

create policy availability_select on public.availability for select to authenticated
  using (public.is_altar_server_team(altar_server_id) or public.is_self_or_guardian(altar_server_id));
create policy availability_insert on public.availability for insert to authenticated
  with check (public.manages_altar_server(altar_server_id) or public.is_self_or_guardian(altar_server_id));
create policy availability_delete on public.availability for delete to authenticated
  using (public.manages_altar_server(altar_server_id) or public.is_self_or_guardian(altar_server_id));

-- altar_server_skill: só coordenação/liderança/Admin define (RF-62) ----------------
create policy altar_server_skill_select on public.altar_server_skill for select to authenticated
  using (public.is_altar_server_team(altar_server_id) or public.is_self_or_guardian(altar_server_id));
create policy altar_server_skill_insert on public.altar_server_skill for insert to authenticated
  with check (public.manages_altar_server(altar_server_id));
create policy altar_server_skill_delete on public.altar_server_skill for delete to authenticated
  using (public.manages_altar_server(altar_server_id));

-- Funções de cerimoniário só para quem tem cargo Cerimoniário (RF-66); habilidade da mesma pastoral.
create or replace function public.validate_altar_server_skill()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_server public.altar_server;
  v_skill public.skill;
begin
  select * into v_server from public.altar_server where id = new.altar_server_id;
  select * into v_skill from public.skill where id = new.skill_id;
  if v_skill.ministry <> v_server.ministry then
    raise exception 'A habilidade "%" não é desta pastoral.', v_skill.name;
  end if;
  if v_skill.parish_id is not null and v_skill.parish_id <> v_server.parish_id then
    raise exception 'A habilidade "%" é de outra paróquia.', v_skill.name;
  end if;
  if v_skill.master_of_ceremonies_only and v_server.role is distinct from 'MASTER_OF_CEREMONIES' then
    raise exception 'A função "%" é só para cerimoniários.', v_skill.name;
  end if;
  return new;
end;
$$;
create trigger altar_server_skill_validate before insert or update on public.altar_server_skill
  for each row execute function public.validate_altar_server_skill();

-- mass_recurrence, mass ------------------------------------------------------------
create policy mass_recurrence_select on public.mass_recurrence for select to authenticated
  using (exists (select 1 from public.community c where c.id = community_id and public.is_parish_member(c.parish_id)));
create policy mass_recurrence_insert on public.mass_recurrence for insert to authenticated
  with check (public.manages_masses(community_id));
create policy mass_recurrence_update on public.mass_recurrence for update to authenticated
  using (public.manages_masses(community_id)) with check (public.manages_masses(community_id));

create policy mass_select on public.mass for select to authenticated
  using (exists (select 1 from public.community c where c.id = community_id and public.is_parish_member(c.parish_id)));
create policy mass_insert on public.mass for insert to authenticated
  with check (public.manages_masses(community_id));
create policy mass_update on public.mass for update to authenticated
  using (public.manages_masses(community_id)) with check (public.manages_masses(community_id));

create policy mass_excused_community_select on public.mass_excused_community for select to authenticated
  using (exists (select 1 from public.mass ms where ms.id = mass_id));
create policy mass_excused_community_insert on public.mass_excused_community for insert to authenticated
  with check (exists (select 1 from public.mass ms where ms.id = mass_id and public.manages_masses(ms.community_id)));
create policy mass_excused_community_delete on public.mass_excused_community for delete to authenticated
  using (exists (select 1 from public.mass ms where ms.id = mass_id and public.manages_masses(ms.community_id)));

-- roster, roster_entry, roster_entry_skill -------------------------------------------
create policy roster_select on public.roster for select to authenticated
  using (public.can_view_roster(id));
create policy roster_insert on public.roster for insert to authenticated
  with check (exists (
    select 1 from public.mass ms
    where ms.id = mass_id and public.manages_community(ms.community_id, ministry)
  ));
create policy roster_update on public.roster for update to authenticated
  using (public.can_edit_roster(id)) with check (public.can_edit_roster(id));

create policy roster_entry_select on public.roster_entry for select to authenticated
  using (public.can_view_roster(roster_id));
create policy roster_entry_insert on public.roster_entry for insert to authenticated
  with check (public.can_edit_roster(roster_id));
create policy roster_entry_update on public.roster_entry for update to authenticated
  using (public.can_edit_roster(roster_id)) with check (public.can_edit_roster(roster_id));
create policy roster_entry_delete on public.roster_entry for delete to authenticated
  using (public.can_edit_roster(roster_id));

create policy roster_entry_skill_select on public.roster_entry_skill for select to authenticated
  using (exists (select 1 from public.roster_entry e where e.id = roster_entry_id and public.can_view_roster(e.roster_id)));
create policy roster_entry_skill_insert on public.roster_entry_skill for insert to authenticated
  with check (exists (select 1 from public.roster_entry e where e.id = roster_entry_id and public.can_edit_roster(e.roster_id)));
create policy roster_entry_skill_delete on public.roster_entry_skill for delete to authenticated
  using (exists (select 1 from public.roster_entry e where e.id = roster_entry_id and public.can_edit_roster(e.roster_id)));

-- O servidor da escala precisa ser da pastoral e da paróquia da missa (RN-09).
create or replace function public.validate_roster_entry()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.altar_server_id is not null and not exists (
    select 1
    from public.roster r
    join public.mass ms on ms.id = r.mass_id
    join public.community c on c.id = ms.community_id
    join public.altar_server s on s.id = new.altar_server_id
    where r.id = new.roster_id and s.ministry = r.ministry and s.parish_id = c.parish_id
  ) then
    raise exception 'O servidor precisa ser da mesma pastoral e paróquia da escala.';
  end if;
  return new;
end;
$$;
create trigger roster_entry_validate before insert or update on public.roster_entry
  for each row execute function public.validate_roster_entry();

-- attendance (Todos de Vestes, RF-94) ------------------------------------------------
create policy attendance_select on public.attendance for select to authenticated
  using (public.is_altar_server_team(altar_server_id) or public.is_self_or_guardian(altar_server_id));
create policy attendance_insert on public.attendance for insert to authenticated
  with check (public.is_self_or_guardian(altar_server_id) or public.manages_altar_server(altar_server_id));
create policy attendance_update on public.attendance for update to authenticated
  using (public.is_self_or_guardian(altar_server_id) or public.manages_altar_server(altar_server_id))
  with check (public.is_self_or_guardian(altar_server_id) or public.manages_altar_server(altar_server_id));

-- swap_request (decisão por RPC) -------------------------------------------------------
create policy swap_request_select on public.swap_request for select to authenticated
  using (
    requested_by = (select auth.uid())
    or exists (
      select 1 from public.roster_entry e
      where e.id = roster_entry_id
        and (public.is_self_or_guardian(e.altar_server_id) or public.is_altar_server_team(e.altar_server_id))
    )
    or (suggested_substitute_id is not null and public.is_self_or_guardian(suggested_substitute_id))
  );
create policy swap_request_insert on public.swap_request for insert to authenticated
  with check (
    requested_by = (select auth.uid()) and status = 'PENDING' and decided_by is null
    and exists (select 1 from public.roster_entry e where e.id = roster_entry_id and public.is_self_or_guardian(e.altar_server_id))
  );

-- community_month_roster, parish_month_roster ------------------------------------------
create policy community_month_roster_select on public.community_month_roster for select to authenticated
  using (exists (select 1 from public.community c where c.id = community_id and public.is_ministry_team(c.parish_id, ministry)));
create policy community_month_roster_insert on public.community_month_roster for insert to authenticated
  with check (public.manages_community(community_id, ministry));
create policy community_month_roster_update on public.community_month_roster for update to authenticated
  using (public.manages_community(community_id, ministry)) with check (public.manages_community(community_id, ministry));

-- Publicação por RPC (confere se todas as comunidades estão prontas, RN-03a).
create policy parish_month_roster_select on public.parish_month_roster for select to authenticated
  using (public.is_parish_member(parish_id));

-- audit_log ----------------------------------------------------------------------------
create policy audit_log_select on public.audit_log for select to authenticated
  using (public.current_user_is_master() or (parish_id is not null and public.coordinates_parish(parish_id)));

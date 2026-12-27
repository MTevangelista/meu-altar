-- Meu Altar — convites e cadastro do servidor (RF-04 a RF-08, seção 4.7)
-- Tudo aqui é RPC "security definer": cada função confere quem chama antes de gravar,
-- porque mexe em várias tabelas de uma vez e precisa gerar/validar o token do convite.

-- ---------------------------------------------------------------------------
-- Token do convite: só o hash fica no banco (RNF-04)
-- ---------------------------------------------------------------------------

create or replace function public.hash_invitation_token(p_token text)
returns text
language sql immutable set search_path = ''
as $$
  select encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
$$;

-- 244 bits aleatórios: gen_random_uuid() usa o gerador seguro do Postgres.
create or replace function public.generate_invitation_token()
returns text
language sql volatile set search_path = ''
as $$
  select replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
$$;

create or replace function public.current_user_email()
returns text
language sql stable security definer set search_path = ''
as $$
  select email from public.profile where id = auth.uid();
$$;

-- Quem pode convidar para cada papel (seção 4.11).
create or replace function public.can_invite(
  p_role public.invitation_role,
  p_ministry public.ministry,
  p_parish uuid,
  p_community uuid
)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select case p_role
    -- Admin convida outros Admins; o Master também, para dar suporte a quem perdeu o acesso (RF-12).
    when 'PARISH_ADMIN' then
      public.has_membership(p_parish, 'PARISH_ADMIN') or public.current_user_is_master()
    -- Admin (qualquer pastoral) ou coordenação da mesma pastoral.
    when 'COORDINATOR' then public.manages_ministry(p_parish, p_ministry)
    when 'COMMUNITY_LEADER' then public.manages_ministry(p_parish, p_ministry)
    -- Os de cima ou a liderança da comunidade.
    when 'ALTAR_SERVER' then
      public.manages_ministry(p_parish, p_ministry)
      or public.has_membership(p_parish, 'COMMUNITY_LEADER', p_ministry, p_community)
  end;
$$;

-- ---------------------------------------------------------------------------
-- Criar, reenviar e cancelar
-- ---------------------------------------------------------------------------

-- Cria o convite e devolve o token uma única vez (vai no link do e-mail).
create or replace function public.create_invitation(
  p_email text,
  p_role public.invitation_role,
  p_ministry public.ministry,
  p_parish_id uuid,
  p_community_id uuid default null
)
returns table (id uuid, token text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(p_email));
  v_token text := public.generate_invitation_token();
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Faça login para convidar.';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Informe um e-mail válido.';
  end if;
  if (p_role = 'PARISH_ADMIN') <> (p_ministry is null) then
    raise exception 'Informe a pastoral do convite.';
  end if;
  if p_role in ('COMMUNITY_LEADER', 'ALTAR_SERVER') and p_community_id is null then
    raise exception 'Escolha a comunidade.';
  end if;
  if p_role in ('PARISH_ADMIN', 'COORDINATOR') and p_community_id is not null then
    raise exception 'Esse papel não é ligado a uma comunidade.';
  end if;
  if p_community_id is not null and not exists (
    select 1 from public.community c where c.id = p_community_id and c.parish_id = p_parish_id and c.active
  ) then
    raise exception 'A comunidade não pertence à paróquia.';
  end if;
  if not public.can_invite(p_role, p_ministry, p_parish_id, p_community_id) then
    raise exception 'Você não pode convidar para esse papel.';
  end if;
  if v_email = public.current_user_email() then
    raise exception 'Você não pode convidar a si mesmo.';
  end if;
  if exists (
    select 1 from public.invitation i
    where i.email = v_email and i.status = 'PENDING' and i.expires_at > now()
      and i.role = p_role
      and i.ministry is not distinct from p_ministry
      and i.parish_id is not distinct from p_parish_id
      and i.community_id is not distinct from p_community_id
  ) then
    raise exception 'Já existe um convite pendente para esse e-mail. Use "Reenviar".';
  end if;
  -- Quem já tem o vínculo não precisa de convite (servidores podem ter mais de um, ex.: irmãos).
  if p_role <> 'ALTAR_SERVER' and exists (
    select 1 from public.membership m join public.profile u on u.id = m.user_id
    where lower(u.email) = v_email and m.status = 'ACTIVE'
      and m.role::text = p_role::text
      and m.ministry is not distinct from p_ministry
      and m.parish_id = p_parish_id
      and m.community_id is not distinct from p_community_id
  ) then
    raise exception 'Essa pessoa já tem esse papel.';
  end if;

  insert into public.invitation (email, role, ministry, parish_id, community_id, invited_by, token_hash)
  values (v_email, p_role, p_ministry, p_parish_id, p_community_id, auth.uid(), public.hash_invitation_token(v_token))
  returning invitation.id into v_id;

  perform public.log_audit('INVITATION_CREATED', 'invitation', v_id, p_parish_id,
    jsonb_build_object('email', v_email, 'role', p_role, 'ministry', p_ministry, 'community_id', p_community_id));

  return query select v_id, v_token;
end;
$$;

-- Gerencia o convite quem ainda pode convidar para aquele papel. Ter enviado não basta:
-- quem saiu da equipe não reenvia convites antigos.
create or replace function public.can_manage_invitation(p_invitation public.invitation)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.can_invite(p_invitation.role, p_invitation.ministry, p_invitation.parish_id, p_invitation.community_id);
$$;

-- Reenviar (pendente) ou enviar de novo (expirado): troca o token e renova o prazo (RF-06).
-- O link antigo deixa de funcionar.
create or replace function public.renew_invitation(p_invitation_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invitation public.invitation;
  v_token text := public.generate_invitation_token();
begin
  select * into v_invitation from public.invitation where id = p_invitation_id for update;
  if not found or not public.can_manage_invitation(v_invitation) then
    raise exception 'Convite não encontrado.';
  end if;
  if v_invitation.status <> 'PENDING' then
    raise exception 'Esse convite já foi aceito ou cancelado.';
  end if;

  update public.invitation
  set token_hash = public.hash_invitation_token(v_token), expires_at = now() + interval '7 days'
  where id = p_invitation_id;

  perform public.log_audit('INVITATION_RENEWED', 'invitation', p_invitation_id, v_invitation.parish_id);
  return v_token;
end;
$$;

create or replace function public.cancel_invitation(p_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invitation public.invitation;
begin
  select * into v_invitation from public.invitation where id = p_invitation_id for update;
  if not found or not public.can_manage_invitation(v_invitation) then
    raise exception 'Convite não encontrado.';
  end if;
  if v_invitation.status <> 'PENDING' then
    raise exception 'Esse convite já foi aceito ou cancelado.';
  end if;

  update public.invitation set status = 'CANCELED' where id = p_invitation_id;
  perform public.log_audit('INVITATION_CANCELED', 'invitation', p_invitation_id, v_invitation.parish_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Abrir e aceitar
-- ---------------------------------------------------------------------------

-- Dados do convite para a página do link. Aberta a visitantes: quem tem o token tem o convite.
-- Para convite de servidor, devolve também as comunidades da paróquia (o convidado ainda não é membro).
create or replace function public.get_invitation(p_token text)
returns table (
  id uuid,
  email text,
  role public.invitation_role,
  ministry public.ministry,
  state text,
  expires_at timestamptz,
  inviter_name text,
  parish_id uuid,
  parish_name text,
  parish_city text,
  parish_state text,
  community_id uuid,
  community_name text,
  community_abbreviation text,
  has_account boolean,
  communities jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    i.id,
    i.email,
    i.role,
    i.ministry,
    case
      when i.status = 'ACCEPTED' then 'ACCEPTED'
      when i.status = 'CANCELED' then 'CANCELED'
      when i.expires_at <= now() then 'EXPIRED'
      else 'PENDING'
    end,
    i.expires_at,
    inviter.name,
    p.id,
    p.name,
    p.city,
    p.state::text,
    c.id,
    c.name,
    c.abbreviation,
    exists (select 1 from public.profile u where lower(u.email) = i.email),
    case when i.role = 'ALTAR_SERVER' and i.status = 'PENDING' and i.expires_at > now() then (
      select coalesce(jsonb_agg(jsonb_build_object('id', pc.id, 'name', pc.name, 'abbreviation', pc.abbreviation)
                                order by pc.is_main_church desc, pc.name), '[]'::jsonb)
      from public.community pc
      where pc.parish_id = i.parish_id and pc.active
    ) end
  from public.invitation i
  join public.profile inviter on inviter.id = i.invited_by
  join public.parish p on p.id = i.parish_id
  left join public.community c on c.id = i.community_id
  where i.token_hash = public.hash_invitation_token(p_token);
$$;

-- Convite pendente, válido e para o e-mail de quem está logado (RN-07, RF-07).
create or replace function public.claim_invitation(p_token text)
returns public.invitation
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invitation public.invitation;
begin
  if auth.uid() is null then
    raise exception 'Faça login para aceitar o convite.';
  end if;
  select * into v_invitation from public.invitation
  where token_hash = public.hash_invitation_token(p_token)
  for update;
  if not found or v_invitation.status = 'CANCELED' then
    raise exception 'Convite inválido ou cancelado.';
  end if;
  if v_invitation.status = 'ACCEPTED' then
    raise exception 'Esse convite já foi usado.';
  end if;
  if v_invitation.expires_at <= now() then
    raise exception 'Esse convite expirou. Peça para enviarem de novo.';
  end if;
  if v_invitation.email <> public.current_user_email() then
    raise exception 'Esse convite é para %. Entre com a conta desse e-mail.', v_invitation.email;
  end if;
  return v_invitation;
end;
$$;
revoke execute on function public.claim_invitation(text) from public, anon, authenticated;

-- Aceita convite de Admin, coordenação ou liderança: cria o vínculo (RF-08: conta existente só ganha vínculo).
-- O primeiro coordenador da pastoral na paróquia fica com o título "Principal" (RF-28).
create or replace function public.accept_invitation(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invitation public.invitation := public.claim_invitation(p_token);
  v_membership_id uuid;
begin
  if v_invitation.role = 'ALTAR_SERVER' then
    raise exception 'Convite de servidor: preencha o cadastro do servidor.';
  end if;

  select m.id into v_membership_id from public.membership m
  where m.user_id = auth.uid() and m.status = 'ACTIVE'
    and m.role::text = v_invitation.role::text
    and m.ministry is not distinct from v_invitation.ministry
    and m.parish_id = v_invitation.parish_id
    and m.community_id is not distinct from v_invitation.community_id;

  if v_membership_id is null then
    insert into public.membership (user_id, role, ministry, parish_id, community_id, is_lead, created_by)
    values (
      auth.uid(), v_invitation.role::text::public.membership_role, v_invitation.ministry,
      v_invitation.parish_id, v_invitation.community_id,
      v_invitation.role = 'COORDINATOR' and not exists (
        select 1 from public.membership m
        where m.parish_id = v_invitation.parish_id and m.ministry = v_invitation.ministry
          and m.role = 'COORDINATOR' and m.status = 'ACTIVE'
      ),
      v_invitation.invited_by
    )
    returning id into v_membership_id;
  end if;

  update public.invitation
  set status = 'ACCEPTED', accepted_by = auth.uid(), accepted_at = now()
  where id = v_invitation.id;

  perform public.log_audit('INVITATION_ACCEPTED', 'invitation', v_invitation.id, v_invitation.parish_id,
    jsonb_build_object('membership_id', v_membership_id));
  return v_membership_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- "Fui convidado": convites enviados para o e-mail de quem está logado (RF-04a)
-- ---------------------------------------------------------------------------

create or replace function public.my_pending_invitations()
returns table (
  id uuid,
  role public.invitation_role,
  ministry public.ministry,
  inviter_name text,
  parish_name text,
  parish_city text,
  parish_state text,
  community_name text,
  expires_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select i.id, i.role, i.ministry, inviter.name, p.name, p.city, p.state::text, c.name, i.expires_at
  from public.invitation i
  join public.profile inviter on inviter.id = i.invited_by
  join public.parish p on p.id = i.parish_id
  left join public.community c on c.id = i.community_id
  where i.email = public.current_user_email() and i.status = 'PENDING' and i.expires_at > now()
  order by i.created_at desc;
$$;

-- Abre um convite próprio sem o link do e-mail. Como o banco só guarda o hash, gera um token novo
-- (o link anterior deixa de funcionar), sem mudar o prazo. Só é seguro com "Confirm email" ligado no
-- Supabase: é a confirmação que prova que a pessoa é dona do e-mail convidado.
create or replace function public.open_my_invitation(p_invitation_id uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_token text := public.generate_invitation_token();
  v_parish_id uuid;
begin
  update public.invitation i
  set token_hash = public.hash_invitation_token(v_token)
  where i.id = p_invitation_id and i.email = public.current_user_email()
    and i.status = 'PENDING' and i.expires_at > now()
  returning i.parish_id into v_parish_id;
  if not found then
    raise exception 'Convite não encontrado ou expirado.';
  end if;
  perform public.log_audit('INVITATION_OPENED', 'invitation', p_invitation_id, v_parish_id);
  return v_token;
end;
$$;

-- ---------------------------------------------------------------------------
-- Cadastro do servidor (seção 4.7)
-- ---------------------------------------------------------------------------

-- Nome na escala já usado na pastoral da paróquia do convite (RF-68)? Devolve "Nome (SIGLA)" ou nulo.
create or replace function public.find_display_name_conflict(p_token text, p_display_name text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.display_name || ' (' || c.abbreviation || ')'
  from public.invitation i
  join public.altar_server s on s.parish_id = i.parish_id and s.ministry = i.ministry
  join public.community c on c.id = s.home_community_id
  where i.token_hash = public.hash_invitation_token(p_token)
    and i.status = 'PENDING' and i.expires_at > now()
    and i.email = public.current_user_email()
    and s.display_name_normalized = public.normalize_name(regexp_replace(trim(p_display_name), '\s+', ' ', 'g'))
  limit 1;
$$;

-- Conclui o cadastro do servidor a partir do convite. p_data:
--   is_self (o dono da conta é o próprio servidor, maior de idade), full_name, display_name,
--   birth_date, phone, role (Coroinhas e Cerimoniários), other_community_ids[],
--   availability [{weekday, shift}], guardians [{name, phone, relationship, is_account_holder}],
--   consent (consentimento do responsável, obrigatório para menores — RF-65).
create or replace function public.register_altar_server(p_token text, p_data jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invitation public.invitation := public.claim_invitation(p_token);
  v_is_self boolean := coalesce((p_data ->> 'is_self')::boolean, false);
  v_birth_date date := (p_data ->> 'birth_date')::date;
  v_is_minor boolean;
  v_consent boolean := coalesce((p_data ->> 'consent')::boolean, false);
  v_role public.altar_server_role := nullif(p_data ->> 'role', '')::public.altar_server_role;
  v_guardians jsonb := coalesce(p_data -> 'guardians', '[]'::jsonb);
  v_holders int;
  v_guardian jsonb;
  v_server_id uuid;
begin
  if v_invitation.role <> 'ALTAR_SERVER' then
    raise exception 'Esse convite não é de servidor.';
  end if;
  if v_birth_date is null or v_birth_date > current_date or v_birth_date < current_date - interval '100 years' then
    raise exception 'Informe uma data de nascimento válida.';
  end if;
  v_is_minor := v_birth_date > current_date - interval '18 years';

  if v_is_self and v_is_minor then
    raise exception 'Servidor menor de 18 anos é cadastrado pelo responsável.';
  end if;
  if v_invitation.ministry = 'ALTAR_SERVERS' and v_role is null then
    raise exception 'Escolha o cargo: Coroinha ou Cerimoniário.';
  end if;
  if v_invitation.ministry <> 'ALTAR_SERVERS' then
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
  select count(*) into v_holders from jsonb_array_elements(v_guardians) g
  where coalesce((g ->> 'is_account_holder')::boolean, false);
  if v_is_self and v_holders > 0 then
    raise exception 'O próprio servidor não é responsável por si mesmo.';
  end if;
  if not v_is_self and v_holders <> 1 then
    raise exception 'Informe seus dados como responsável.';
  end if;
  -- RN-08 e RF-65
  if v_is_minor and jsonb_array_length(v_guardians) = 0 then
    raise exception 'Servidor menor de 18 anos precisa de pelo menos um responsável.';
  end if;
  if v_is_minor and not v_consent then
    raise exception 'Para menores, o responsável precisa autorizar o uso dos dados.';
  end if;

  begin
    insert into public.altar_server (
      parish_id, home_community_id, ministry, full_name, display_name, birth_date, phone, role, user_id, created_by
    )
    values (
      v_invitation.parish_id, v_invitation.community_id, v_invitation.ministry,
      trim(p_data ->> 'full_name'), coalesce(p_data ->> 'display_name', ''), v_birth_date,
      nullif(trim(coalesce(p_data ->> 'phone', '')), ''), v_role,
      case when v_is_self then auth.uid() end, auth.uid()
    )
    returning id into v_server_id;
  exception
    when unique_violation then
      raise exception 'Já existe um servidor com esse nome na escala. Use outro sobrenome.';
    when check_violation then
      raise exception 'Preencha o nome completo e o nome na escala com nome e sobrenome.';
  end;

  for v_guardian in select * from jsonb_array_elements(v_guardians) loop
    insert into public.guardian (altar_server_id, name, phone, relationship, user_id, consent_at)
    values (
      v_server_id,
      trim(v_guardian ->> 'name'),
      trim(v_guardian ->> 'phone'),
      nullif(trim(coalesce(v_guardian ->> 'relationship', '')), ''),
      case when coalesce((v_guardian ->> 'is_account_holder')::boolean, false) then auth.uid() end,
      case when v_consent then now() end
    );
  end loop;

  -- Outras comunidades: só as da paróquia, sem repetir a de origem.
  insert into public.altar_server_community (altar_server_id, community_id)
  select distinct v_server_id, c.id
  from jsonb_array_elements_text(coalesce(p_data -> 'other_community_ids', '[]'::jsonb)) as picked(id)
  join public.community c on c.id = picked.id::uuid
  where c.parish_id = v_invitation.parish_id and c.active and c.id <> v_invitation.community_id;

  insert into public.availability (altar_server_id, weekday, shift)
  select distinct v_server_id, (a ->> 'weekday')::smallint, (a ->> 'shift')::public.shift
  from jsonb_array_elements(coalesce(p_data -> 'availability', '[]'::jsonb)) a;

  -- Quem se cadastra sem nome no perfil (ex.: e-mail e senha) ganha o nome informado.
  update public.profile
  set name = case when v_is_self then trim(p_data ->> 'full_name')
                  else coalesce((select trim(g ->> 'name') from jsonb_array_elements(v_guardians) g
                                 where coalesce((g ->> 'is_account_holder')::boolean, false)), name) end
  where id = auth.uid() and trim(name) = '';

  update public.invitation
  set status = 'ACCEPTED', accepted_by = auth.uid(), accepted_at = now()
  where id = v_invitation.id;

  perform public.log_audit('ALTAR_SERVER_REGISTERED', 'altar_server', v_server_id, v_invitation.parish_id,
    jsonb_build_object('invitation_id', v_invitation.id, 'minor', v_is_minor, 'consent', v_consent));
  return v_server_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Permissões de execução
-- ---------------------------------------------------------------------------

revoke execute on function public.create_invitation(text, public.invitation_role, public.ministry, uuid, uuid) from public, anon;
revoke execute on function public.renew_invitation(uuid) from public, anon;
revoke execute on function public.cancel_invitation(uuid) from public, anon;
revoke execute on function public.accept_invitation(text) from public, anon;
revoke execute on function public.find_display_name_conflict(text, text) from public, anon;
revoke execute on function public.register_altar_server(text, jsonb) from public, anon;
revoke execute on function public.my_pending_invitations() from public, anon;
revoke execute on function public.open_my_invitation(uuid) from public, anon;
revoke execute on function public.can_manage_invitation(public.invitation) from public, anon, authenticated;
grant execute on function public.create_invitation(text, public.invitation_role, public.ministry, uuid, uuid) to authenticated;
grant execute on function public.renew_invitation(uuid) to authenticated;
grant execute on function public.cancel_invitation(uuid) to authenticated;
grant execute on function public.accept_invitation(text) to authenticated;
grant execute on function public.find_display_name_conflict(text, text) to authenticated;
grant execute on function public.register_altar_server(text, jsonb) to authenticated;
grant execute on function public.my_pending_invitations() to authenticated;
grant execute on function public.open_my_invitation(uuid) to authenticated;
-- A página do convite abre antes do login.
grant execute on function public.get_invitation(text) to anon, authenticated;

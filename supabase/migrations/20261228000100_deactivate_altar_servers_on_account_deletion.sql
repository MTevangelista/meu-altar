-- Meu Altar — apagar a conta desativa os cadastros de servidor que ficariam sem ninguém com acesso (RF-09, RF-63)

-- Quando a última conta com acesso ao cadastro foi apagada. Sem dado pessoal: serve para a ficha explicar o
-- motivo. Quem está logado não grava em altar_server; só delete_own_account preenche este campo.
alter table public.altar_server add column account_deleted_at timestamptz;

-- ---------------------------------------------------------------------------
-- O que a exclusão faria com os cadastros de servidor
-- ---------------------------------------------------------------------------

-- Os cadastros ligados à conta de quem chama (o próprio ou de dependentes). "keeps_access" diz se outra conta
-- continua com acesso: sem isso, o cadastro é desativado. A tela avisa e delete_own_account decide por aqui.
-- Ficam de fora os das paróquias que seriam apagadas junto (RF-27a).
create function public.account_deletion_altar_servers()
returns table (
  altar_server_id uuid,
  parish_id uuid,
  display_name text,
  is_self boolean,
  active boolean,
  keeps_access boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.parish_id, s.display_name,
    coalesce(s.user_id = auth.uid(), false),
    s.active,
    coalesce(s.user_id <> auth.uid(), false)
      or exists (select 1 from public.guardian g where g.altar_server_id = s.id and g.user_id <> auth.uid())
  from public.altar_server s
  where (
      s.user_id = auth.uid()
      or exists (select 1 from public.guardian g where g.altar_server_id = s.id and g.user_id = auth.uid())
    )
    and not public.is_last_person(s.parish_id)
  order by s.display_name;
$$;

-- ---------------------------------------------------------------------------
-- Apagar a própria conta
-- ---------------------------------------------------------------------------

create or replace function public.delete_own_account(p_confirmed_parish_ids uuid[] default '{}')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_email text;
  v_parish record;
  v_server record;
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

  -- Trava os cadastros: dois responsáveis saindo ao mesmo tempo não podem achar, cada um, que o outro fica.
  perform 1 from public.altar_server s
  where s.user_id = v_user_id
    or exists (select 1 from public.guardian g where g.altar_server_id = s.id and g.user_id = v_user_id)
  order by s.id
  for update;

  -- As regras de último Admin e de última pessoa valem com os cadastros como estão agora.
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

  -- Cadastro que fica sem nenhuma conta é desativado, nunca apagado (RN-12). A equipe pode reativar.
  -- O que já estava desativado só guarda a data.
  for v_server in select * from public.account_deletion_altar_servers() a where not a.keeps_access loop
    update public.altar_server set active = false, account_deleted_at = now() where id = v_server.altar_server_id;
    if v_server.active then
      perform public.log_audit('ALTAR_SERVER_DEACTIVATED', 'altar_server', v_server.altar_server_id, v_server.parish_id,
        jsonb_build_object('reason', 'ACCOUNT_DELETED'));
    end if;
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

revoke execute on function public.account_deletion_altar_servers() from public, anon;
revoke execute on function public.delete_own_account(uuid[]) from public, anon;
grant execute on function public.account_deletion_altar_servers() to authenticated;
grant execute on function public.delete_own_account(uuid[]) to authenticated;

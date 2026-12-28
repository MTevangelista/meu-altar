-- Quando a última pessoa sai, a paróquia é apagada com tudo o que é dela (RF-27a).

-- Quem chama faz parte da equipe e não há mais ninguém na paróquia: nem outra pessoa na equipe, nem
-- servidor ativo de outra família. Os servidores da própria conta (a pessoa ou seus dependentes) não contam.
create or replace function public.is_last_person(p_parish_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
      select 1 from public.membership m
      where m.parish_id = p_parish_id and m.status = 'ACTIVE' and m.user_id = auth.uid()
    )
    and not exists (
      select 1 from public.membership m
      where m.parish_id = p_parish_id and m.status = 'ACTIVE' and m.user_id <> auth.uid()
    )
    and not exists (
      select 1 from public.altar_server s
      where s.parish_id = p_parish_id and s.active
        and (
          s.user_id <> auth.uid()
          or exists (select 1 from public.guardian g where g.altar_server_id = s.id and g.user_id <> auth.uid())
          or (s.user_id is null
              and not exists (select 1 from public.guardian g where g.altar_server_id = s.id and g.user_id = auth.uid()))
        )
    );
$$;

-- Apaga a paróquia e tudo o que é dela. Não confere permissão: só end_membership chama.
-- Tabela nova ligada à paróquia precisa entrar aqui (o teste "covers every table" acusa).
create or replace function public.delete_parish(p_parish_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_communities uuid[];
  v_masses uuid[];
begin
  select coalesce(array_agg(id), '{}') into v_communities from public.community where parish_id = p_parish_id;
  select coalesce(array_agg(id), '{}') into v_masses from public.mass where community_id = any (v_communities);

  delete from public.swap_request r
    using public.roster_entry e, public.roster o
    where r.roster_entry_id = e.id and e.roster_id = o.id and o.mass_id = any (v_masses);
  delete from public.attendance where mass_id = any (v_masses);
  -- Leva junto roster_entry e roster_entry_skill.
  delete from public.roster where mass_id = any (v_masses);
  delete from public.mass_excused_community where mass_id = any (v_masses);
  delete from public.mass where id = any (v_masses);
  delete from public.mass_recurrence where community_id = any (v_communities);
  delete from public.community_month_roster where community_id = any (v_communities);
  delete from public.parish_month_roster where parish_id = p_parish_id;
  -- Leva junto responsáveis, comunidades, disponibilidade e habilidades do servidor.
  delete from public.altar_server where parish_id = p_parish_id;
  -- Só as habilidades criadas pela paróquia; as padrão do sistema têm parish_id nulo.
  delete from public.skill where parish_id = p_parish_id;
  delete from public.invitation where parish_id = p_parish_id;
  delete from public.membership where parish_id = p_parish_id;
  delete from public.audit_log where parish_id = p_parish_id;
  delete from public.community where parish_id = p_parish_id;
  delete from public.parish where id = p_parish_id;
end;
$$;

-- Sair ou remover alguém. Ganha p_delete_parish: a última pessoa só sai confirmando que a paróquia será
-- apagada, para ninguém apagar sem querer com uma página desatualizada.
drop function public.end_membership(uuid);
create function public.end_membership(p_membership_id uuid, p_delete_parish boolean default false)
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

  -- Trava a paróquia: duas pessoas não saem ao mesmo tempo e ninguém aceita convite no meio da exclusão.
  perform 1 from public.parish where id = v_membership.parish_id for update;
  if not exists (select 1 from public.membership where id = p_membership_id and status = 'ACTIVE') then
    raise exception 'Vínculo não encontrado.';
  end if;

  -- A última pessoa sai de vez ao deixar de ser Admin ou ao encerrar o seu único papel.
  if v_membership.user_id = auth.uid()
    and public.is_last_person(v_membership.parish_id)
    and (
      v_membership.role = 'PARISH_ADMIN'
      or not exists (
        select 1 from public.membership m
        where m.parish_id = v_membership.parish_id and m.status = 'ACTIVE' and m.id <> p_membership_id
      )
    )
  then
    if not coalesce(p_delete_parish, false) then
      raise exception 'Você é a última pessoa desta paróquia, e ela será apagada quando você sair. Atualize a página para confirmar.';
    end if;
    perform public.delete_parish(v_membership.parish_id);
    -- Sem parish_id, porque a paróquia não existe mais.
    perform public.log_audit('PARISH_DELETED', 'parish', v_membership.parish_id, null);
    return;
  end if;

  if v_membership.role = 'PARISH_ADMIN' and not exists (
    select 1 from public.membership m
    where m.parish_id = v_membership.parish_id and m.role = 'PARISH_ADMIN' and m.status = 'ACTIVE'
      and m.id <> p_membership_id
  ) then
    raise exception 'A paróquia precisa de pelo menos um Admin. Convide outro antes de sair.';
  end if;

  update public.membership set status = 'ENDED', ended_at = now() where id = p_membership_id;
  perform public.log_audit('MEMBERSHIP_ENDED', 'membership', p_membership_id, v_membership.parish_id,
    jsonb_build_object('role', v_membership.role, 'ministry', v_membership.ministry,
                       'by', case when v_membership.user_id = auth.uid() then 'self' else 'team' end));
end;
$$;

revoke execute on function public.is_last_person(uuid) from public, anon;
revoke execute on function public.delete_parish(uuid) from public, anon, authenticated;
revoke execute on function public.end_membership(uuid, boolean) from public, anon;
grant execute on function public.is_last_person(uuid) to authenticated;
grant execute on function public.end_membership(uuid, boolean) to authenticated;

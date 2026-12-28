import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { cardClassName, ScreenHeader, sectionTitleClassName, SuccessAlert } from '@/components/ui';
import { parishContextKey } from '@/lib/data/invite-contexts';
import { getSession, type Membership } from '@/lib/data/session';
import { MEMBERSHIP_ROLE_LABELS, MINISTRY_LABELS, type MembershipRole, type Ministry } from '@/lib/labels';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { CommunitiesManager, type CommunityRow } from './communities-manager';
import { EndMembershipButton } from './end-membership-button';

export const metadata: Metadata = { title: 'Paróquia' };

export default function ParishPage({ params, searchParams }: PageProps<'/parishes/[id]'>) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-5 py-6">
      <Suspense fallback={<p className="text-sm text-muted">Carregando…</p>}>
        <Parish params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

type ParishRow = {
  id: string;
  name: string;
  state: string;
  city: string;
  neighborhood: string | null;
  diocese: string | null;
  deanery: string | null;
};

type TeamRow = {
  id: string;
  user_id: string;
  role: MembershipRole;
  ministry: Ministry | null;
  is_lead: boolean;
  profile: { name: string } | null;
  community: { abbreviation: string } | null;
};

function describeMembership({ role, ministry, community }: Pick<TeamRow, 'role' | 'ministry' | 'community'>): string {
  return [MEMBERSHIP_ROLE_LABELS[role], ministry && MINISTRY_LABELS[ministry], community?.abbreviation]
    .filter(Boolean)
    .join(' · ');
}

// Espelha a regra da RPC end_membership: Admin remove qualquer um; coordenador, só da sua pastoral.
function canRemove(mine: Membership[], userId: string, row: TeamRow): boolean {
  if (row.user_id === userId) return false;
  return mine.some(
    (membership) =>
      membership.role === 'PARISH_ADMIN' ||
      (membership.role === 'COORDINATOR' && row.ministry !== null && membership.ministry === row.ministry),
  );
}

async function Parish({ params, searchParams }: PageProps<'/parishes/[id]'>) {
  const [{ id }, query, session] = await Promise.all([params, searchParams, getSession()]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();

  const supabase = await createServerSupabaseClient();
  const [parishResult, communitiesResult, teamResult, uncoordinatedResult, lastPersonResult] = await Promise.all([
    // As políticas RLS só devolvem a paróquia para quem faz parte dela (ou para o Master).
    supabase.from('parish').select('id, name, state, city, neighborhood, diocese, deanery').eq('id', id).maybeSingle(),
    supabase
      .from('community')
      .select('id, name, abbreviation, address, is_main_church, active')
      .eq('parish_id', id)
      .order('is_main_church', { ascending: false })
      .order('name'),
    supabase
      .from('membership')
      .select('id, user_id, role, ministry, is_lead, profile:user_id (name), community:community_id (abbreviation)')
      .eq('parish_id', id)
      .eq('status', 'ACTIVE')
      .order('role')
      .order('ministry')
      .order('started_at'),
    supabase.rpc('ministries_without_coordinator', { p_parish_id: id }),
    supabase.rpc('is_last_person', { p_parish_id: id }),
  ]);
  const parish = parishResult.data as ParishRow | null;
  if (!parish) notFound();

  const mine = session.memberships.filter((membership) => membership.parish.id === id);
  const isAdmin = mine.some((membership) => membership.role === 'PARISH_ADMIN');
  const canEdit = session.isMaster || mine.some((membership) => membership.role !== 'COMMUNITY_LEADER');
  const communities = (communitiesResult.data ?? []) as CommunityRow[];
  const team = (teamResult.data ?? []) as unknown as TeamRow[];
  const uncoordinated = (uncoordinatedResult.data ?? []) as Ministry[];
  // O último Admin só sai se não houver mais ninguém, e aí a paróquia é apagada (a RPC confere as duas regras).
  const isLastPerson = lastPersonResult.data === true;
  const isOnlyAdmin = isAdmin && team.filter((row) => row.role === 'PARISH_ADMIN').length === 1;
  const leavable = mine.filter((membership) => membership.role !== 'PARISH_ADMIN' || !isOnlyAdmin || isLastPerson);
  const inviteHref = `/invitations?context=${parishContextKey(id)}`;

  return (
    <>
      <ScreenHeader
        title={parish.name}
        subtitle={[parish.neighborhood, `${parish.city}/${parish.state}`].filter(Boolean).join(' · ')}
        backHref={session.isMaster && mine.length === 0 ? '/master' : '/'}
      />

      {query.created === '1' && isAdmin && (
        <SuccessAlert>
          <p className="font-semibold">Paróquia criada!</p>
          <p className="mt-1">Agora convide os coordenadores, as lideranças e os servidores.</p>
          <Link href={`${inviteHref}&role=COORDINATOR`} className="mt-2 inline-block font-semibold underline">
            Convidar a equipe
          </Link>
        </SuccessAlert>
      )}

      <section className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between">
          <h2 className={sectionTitleClassName}>DADOS</h2>
          {canEdit && (
            <Link href={`/parishes/${id}/edit`} className="text-[13px] font-semibold text-accent hover:underline">
              Editar
            </Link>
          )}
        </div>
        <dl className={`${cardClassName} grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm`}>
          <dt className="text-muted">Diocese</dt>
          <dd>{parish.diocese ?? '—'}</dd>
          <dt className="text-muted">Forania</dt>
          <dd>{parish.deanery ?? '—'}</dd>
        </dl>
      </section>

      <section className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between">
          <h2 className={sectionTitleClassName}>COMUNIDADES</h2>
          <span className="text-xs text-muted">a sigla aparece na escala</span>
        </div>
        <CommunitiesManager parishId={id} communities={communities} canEdit={canEdit} />
      </section>

      <section className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between">
          <h2 className={sectionTitleClassName}>EQUIPE</h2>
          {(isAdmin || session.isMaster) && (
            <Link href={inviteHref} className="text-[13px] font-semibold text-accent hover:underline">
              {isAdmin ? 'Convidar' : 'Convidar Admin'}
            </Link>
          )}
        </div>
        {uncoordinated.length > 0 && (
          <ul className="rounded-xl border border-warning/30 bg-warning-soft/40 px-3.5">
            {uncoordinated.map((ministry) => (
              <li key={ministry} className="flex items-center justify-between gap-2 border-b border-line-soft py-2.5 last:border-b-0">
                <span className="flex flex-col gap-0.5">
                  <strong className="text-sm">{MINISTRY_LABELS[ministry]}</strong>
                  <span className="text-xs text-warning">Sem coordenação</span>
                </span>
                <Link
                  href={`${inviteHref}&role=COORDINATOR&ministry=${ministry}`}
                  className="shrink-0 text-xs font-semibold text-accent hover:underline"
                >
                  Convidar coordenador
                </Link>
              </li>
            ))}
          </ul>
        )}
        <ul className="rounded-xl border border-line bg-white px-3.5">
          {team.map((row) => {
            const name = row.profile?.name || 'Sem nome';
            return (
              <li key={row.id} className="flex items-center justify-between gap-2 border-b border-line-soft py-2.5 last:border-b-0">
                <span className="flex min-w-0 flex-col gap-0.5">
                  <strong className="text-sm">
                    {name}
                    {row.is_lead && <span className="text-xs font-semibold text-accent"> · Principal</span>}
                  </strong>
                  <span className="text-xs text-muted">{describeMembership(row)}</span>
                </span>
                {canRemove(mine, session.id, row) && (
                  <EndMembershipButton
                    membershipId={row.id}
                    label="Remover"
                    warning={`Remover ${name} (${describeMembership(row)})? A pessoa só volta por convite.`}
                    leaving={false}
                  />
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {leavable.map((membership) => {
        const deletesParish = isLastPerson && (membership.role === 'PARISH_ADMIN' || mine.length === 1);
        return (
          <EndMembershipButton
            key={membership.id}
            membershipId={membership.id}
            label={deletesParish ? 'Sair e apagar a paróquia' : `Sair: ${describeMembership(membership)}`}
            warning={
              deletesParish
                ? `Você é a última pessoa em ${parish.name}. Ao sair, a paróquia é apagada com as comunidades, os cadastros e os convites. Não dá para desfazer. Sair e apagar?`
                : `Você deixa de ter o papel "${describeMembership(membership)}" nesta paróquia e só volta por convite. Continuar?`
            }
            leaving
            deletesParish={deletesParish}
          />
        );
      })}
      {isOnlyAdmin && !isLastPerson && (
        <p className="text-xs leading-relaxed text-muted">Você é o único Admin. Para sair, convide outro Admin antes.</p>
      )}
    </>
  );
}

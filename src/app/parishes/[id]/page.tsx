import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { cardClassName, ScreenHeader, sectionTitleClassName, SuccessAlert } from '@/components/ui';
import { getSession } from '@/lib/data/session';
import { MEMBERSHIP_ROLE_LABELS, MINISTRY_LABELS, type MembershipRole, type Ministry } from '@/lib/labels';
import { joinPath } from '@/lib/parish';
import { getSiteUrl } from '@/lib/site-url';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { CommunitiesManager, type CommunityRow } from './communities-manager';
import { LeaveButton } from './leave-button';
import { ShareCode } from './share-code';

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
  code: string;
  name: string;
  state: string;
  city: string;
  neighborhood: string | null;
  deanery: string | null;
  diocese: { name: string; reviewed: boolean } | null;
};

type TeamRow = {
  id: string;
  role: MembershipRole;
  ministry: Ministry | null;
  is_lead: boolean;
  profile: { name: string } | null;
  community: { abbreviation: string } | null;
};

async function Parish({ params, searchParams }: PageProps<'/parishes/[id]'>) {
  const [{ id }, query, session] = await Promise.all([params, searchParams, getSession()]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();

  const supabase = await createServerSupabaseClient();
  const [parishResult, communitiesResult, teamResult] = await Promise.all([
    supabase
      .from('parish')
      .select('id, code, name, state, city, neighborhood, deanery, diocese:diocese_id (name, reviewed)')
      .eq('id', id)
      .maybeSingle(),
    supabase
      .from('community')
      .select('id, name, abbreviation, address, is_main_church, active')
      .eq('parish_id', id)
      .order('is_main_church', { ascending: false })
      .order('name'),
    supabase
      .from('membership')
      .select('id, role, ministry, is_lead, profile:user_id (name), community:community_id (abbreviation)')
      .eq('parish_id', id)
      .eq('status', 'ACTIVE')
      .order('role'),
  ]);
  const parish = parishResult.data as unknown as ParishRow | null;
  if (!parish) notFound();

  const myMemberships = session.memberships.filter((membership) => membership.parish.id === id);
  const canEdit = session.isMaster || myMemberships.some((membership) => membership.role === 'COORDINATOR');
  const communities = (communitiesResult.data ?? []) as CommunityRow[];
  const team = ((teamResult.data ?? []) as unknown as TeamRow[]).filter((row) => row.role !== 'COMMUNITY_LEADER');
  const isMember = session.isMaster || communities.length > 0;
  const link = `${await getSiteUrl()}${joinPath(parish.code)}`;

  return (
    <>
      <ScreenHeader
        title={parish.name}
        subtitle={[parish.neighborhood, `${parish.city}/${parish.state}`].filter(Boolean).join(' · ')}
        backHref={session.isMaster && myMemberships.length === 0 ? '/master' : '/'}
      />

      {query.created === '1' && (
        <SuccessAlert>
          Paróquia cadastrada! Compartilhe o código com os coordenadores das outras pastorais e convide a sua equipe.
        </SuccessAlert>
      )}

      <ShareCode code={parish.code} link={link} parishName={parish.name} />

      {isMember ? (
        <>
          <section className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between">
              <h2 className={sectionTitleClassName}>DADOS</h2>
              {canEdit && (
                <Link href={`/parishes/${id}/edit`} className="text-[13px] font-semibold text-accent">
                  Editar
                </Link>
              )}
            </div>
            <dl className={`${cardClassName} grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm`}>
              <dt className="text-muted">Diocese</dt>
              <dd>
                {parish.diocese ? parish.diocese.name : '—'}
                {parish.diocese && !parish.diocese.reviewed && <span className="text-xs text-warning"> · em revisão</span>}
              </dd>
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

          {team.length > 0 && (
            <section className="flex flex-col gap-2">
              <h2 className={sectionTitleClassName}>COORDENAÇÃO</h2>
              <ul className="rounded-xl border border-line bg-white px-3.5">
                {team.map((row) => (
                  <li key={row.id} className="flex items-center justify-between gap-2 border-b border-line-soft py-2.5 last:border-b-0">
                    <span className="flex flex-col gap-0.5">
                      <strong className="text-sm">{row.profile?.name || 'Sem nome'}</strong>
                      <span className="text-xs text-muted">
                        {row.ministry ? MINISTRY_LABELS[row.ministry] : MEMBERSHIP_ROLE_LABELS[row.role]}
                      </span>
                    </span>
                    {row.is_lead && <span className="text-xs font-semibold text-accent">Principal</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {myMemberships
            .filter((membership) => membership.role !== 'PARISH_ADMIN')
            .map((membership) => {
              const ministry = membership.ministry ? MINISTRY_LABELS[membership.ministry] : '';
              const isLeader = membership.role === 'COMMUNITY_LEADER';
              const label = isLeader
                ? `Sair da liderança de ${ministry} (${membership.community?.abbreviation})`
                : `Sair da coordenação de ${ministry}`;
              const warning = isLeader
                ? 'Você deixa de ser liderança dessa comunidade e só volta por convite da coordenação. Continuar?'
                : 'Você fica sem paróquia nessa pastoral. Para voltar, peça entrada de novo; para cadastrar outra paróquia, precisa de autorização do Master. Continuar?';
              return <LeaveButton key={membership.id} membershipId={membership.id} label={label} warning={warning} />;
            })}
        </>
      ) : (
        <section className={`${cardClassName} text-sm text-muted`}>Você não faz parte desta paróquia.</section>
      )}
    </>
  );
}

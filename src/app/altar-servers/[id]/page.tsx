import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense, type ReactNode } from 'react';
import { AvailabilityGrid } from '@/components/availability-grid';
import { cardClassName, ScreenHeader, sectionTitleClassName, SuccessAlert } from '@/components/ui';
import { getAltarServerProfile, type AltarServerProfile } from '@/lib/data/altar-server';
import { ageOn, formatDate, formatPhone, initials } from '@/lib/format';
import { ALTAR_SERVER_ROLE_LABELS, MINISTRY_LABELS } from '@/lib/labels';
import { ActiveButton } from './active-button';
import { SkillsForm } from './skills-form';

export const metadata: Metadata = { title: 'Ficha do servidor' };

export default function AltarServerPage({ params, searchParams }: PageProps<'/altar-servers/[id]'>) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-5 py-6">
      <Suspense fallback={<p className="text-sm text-muted">Carregando…</p>}>
        <AltarServer params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className={sectionTitleClassName}>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

async function AltarServer({ params, searchParams }: PageProps<'/altar-servers/[id]'>) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const server = await getAltarServerProfile(id);

  const { homeCommunity, canManage, isFamily, isTeam } = server;
  const backHref = !isTeam ? '/' : server.active ? '/altar-servers' : '/altar-servers?status=inactive';
  const header = (
    <>
      <ScreenHeader
        title={server.displayName}
        subtitle={[MINISTRY_LABELS[server.ministry], server.role && ALTAR_SERVER_ROLE_LABELS[server.role]]
          .filter(Boolean)
          .join(' · ')}
        backHref={backHref}
      />
      <div className="flex items-center gap-3">
        <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-accent-soft text-lg font-bold text-accent">
          {initials(server.displayName)}
        </span>
        <p className="text-sm">
          Na escala:{' '}
          <strong>
            {server.displayName}
            {homeCommunity && ` (${homeCommunity.abbreviation})`}
          </strong>
        </p>
      </div>
    </>
  );

  // Desativado, o responsável deixa de fazer parte da paróquia e não vê mais as comunidades dela.
  if (!server.active && !isTeam) {
    return (
      <>
        {header}
        <p className={`${cardClassName} text-sm leading-relaxed text-muted`}>
          Este cadastro está desativado. Para voltar a servir ou corrigir os dados, fale com a coordenação.
        </p>
      </>
    );
  }

  const canEdit = canManage || isFamily;
  const editLink = canEdit && (
    <Link href={`/altar-servers/${server.id}/edit`} className="text-[13px] font-semibold text-accent hover:underline">
      Editar
    </Link>
  );
  const isMinor = ageOn(server.birthDate) < 18;
  const missingConsent = isMinor && !server.guardians.some((guardian) => guardian.consentAt);
  const otherCommunities = server.otherCommunityOptions.filter((community) => server.otherCommunityIds.includes(community.id));
  // Continua valendo depois de reativar, enquanto nenhuma conta for ligada ao cadastro.
  const accountDeleted =
    isTeam &&
    server.accountDeletedAt !== null &&
    !server.hasOwnAccount &&
    !server.guardians.some((guardian) => guardian.hasAccount);

  return (
    <>
      {header}

      {query.saved === '1' && <SuccessAlert>Dados salvos.</SuccessAlert>}
      {query.created === '1' && <SuccessAlert>Servidor cadastrado. Falta definir as habilidades.</SuccessAlert>}
      {(!server.active || accountDeleted) && (
        <div role="status" className="flex flex-col gap-1 rounded-[10px] bg-warning-soft px-3 py-2.5 text-sm text-warning">
          {!server.active && <p>Cadastro desativado: não entra nas escalas.</p>}
          {accountDeleted && <p>A conta ligada a este cadastro foi apagada.</p>}
        </div>
      )}

      <Section title="DADOS" action={editLink}>
        <dl className={`${cardClassName} grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm`}>
          <dt className="text-muted">Nome completo</dt>
          <dd>{server.fullName}</dd>
          <dt className="text-muted">Idade</dt>
          <dd>
            {ageOn(server.birthDate)} anos <span className="text-muted">({formatDate(server.birthDate)})</span>
          </dd>
          {server.role && (
            <>
              <dt className="text-muted">Cargo</dt>
              <dd>{ALTAR_SERVER_ROLE_LABELS[server.role]}</dd>
            </>
          )}
          <dt className="text-muted">Comunidade</dt>
          <dd>{homeCommunity ? `${homeCommunity.name} (${homeCommunity.abbreviation})` : '—'}</dd>
          <dt className="text-muted">Telefone</dt>
          <dd>
            <PhoneLink phone={server.phone} />
          </dd>
        </dl>
      </Section>

      <Guardians server={server} isMinor={isMinor} missingConsent={missingConsent} />

      <Section title="ONDE E QUANDO SERVE" action={editLink}>
        <div className={`${cardClassName} flex flex-col gap-3 text-sm`}>
          <p>
            <span className="text-muted">Também pode servir em: </span>
            {otherCommunities.map((community) => community.name).join(', ') || 'só na comunidade de origem'}
          </p>
          <AvailabilityGrid selected={new Set(server.availability)} />
        </div>
      </Section>

      <Skills server={server} />

      {canManage && (
        <Section title="SITUAÇÃO">
          <ActiveButton altarServerId={server.id} active={server.active} name={server.displayName} />
        </Section>
      )}

      {!canEdit && (
        <p className="text-xs leading-relaxed text-muted">
          Só a coordenação e a liderança da comunidade de origem alteram este cadastro.
        </p>
      )}
    </>
  );
}

function PhoneLink({ phone }: { phone: string | null }) {
  if (!phone) return <span className="text-muted">—</span>;
  return (
    <a href={`tel:${phone.replace(/\D/g, '')}`} className="font-semibold text-accent hover:underline">
      {formatPhone(phone)}
    </a>
  );
}

function Guardians({
  server,
  isMinor,
  missingConsent,
}: {
  server: AltarServerProfile;
  isMinor: boolean;
  missingConsent: boolean;
}) {
  const someoneHasAccount = server.guardians.some((guardian) => guardian.hasAccount);
  // De adulto sem responsável com conta, são só contatos.
  return (
    <Section title={isMinor || (someoneHasAccount && !server.hasOwnAccount) ? 'RESPONSÁVEIS' : 'CONTATOS DE EMERGÊNCIA'}>
      {missingConsent && (
        <p className="rounded-[10px] bg-warning-soft px-3 py-2.5 text-xs leading-relaxed text-warning">
          Falta a autorização do responsável para o uso dos dados (LGPD).{' '}
          {someoneHasAccount
            ? 'Quem tem conta autoriza abrindo “Editar”.'
            : 'Nenhum responsável tem conta no app, então ela ainda não pode ser registrada.'}
        </p>
      )}
      {server.guardians.length === 0 ? (
        <p className={`${cardClassName} text-sm text-muted`}>Nenhum contato informado.</p>
      ) : (
        <ul className="rounded-xl border border-line bg-white px-3.5">
          {server.guardians.map((guardian) => (
            <li key={guardian.id} className="flex items-center justify-between gap-3 border-b border-line-soft py-2.5 last:border-b-0">
              <span className="flex min-w-0 flex-col gap-0.5">
                <strong className="text-sm">
                  {guardian.name}
                  {guardian.isMine && <span className="text-xs font-semibold text-accent"> · você</span>}
                </strong>
                <span className="text-xs text-muted">
                  {[guardian.relationship, guardian.hasAccount && 'tem acesso pela conta'].filter(Boolean).join(' · ') || 'Contato'}
                </span>
              </span>
              <span className="shrink-0 text-sm">
                <PhoneLink phone={guardian.phone} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

// Funções de cerimoniário só para quem tem cargo Cerimoniário (RF-66).
function Skills({ server }: { server: AltarServerProfile }) {
  const isMasterOfCeremonies = server.role === 'MASTER_OF_CEREMONIES';
  const available = server.skills.filter((skill) => isMasterOfCeremonies || !skill.masterOfCeremoniesOnly);
  const assigned = server.skills.filter((skill) => server.assignedSkillIds.includes(skill.id));

  return (
    <Section title="HABILIDADES">
      {server.canManage ? (
        <div className={`${cardClassName} flex flex-col gap-3`}>
          {!server.skillsSetAt && (
            <p className="text-xs leading-relaxed text-warning">
              Aguardando habilidades. Marque o que já sabe fazer e salve.
            </p>
          )}
          <SkillsForm
            altarServerId={server.id}
            version={server.version}
            skills={available}
            assignedSkillIds={server.assignedSkillIds}
            isMasterOfCeremonies={isMasterOfCeremonies}
          />
        </div>
      ) : (
        <div className={`${cardClassName} text-sm`}>
          {assigned.length > 0 ? (
            <ul className="flex flex-wrap gap-2">
              {assigned.map((skill) => (
                <li key={skill.id} className="rounded-full bg-accent-soft px-3 py-1.5 text-[13px] font-semibold text-accent">
                  {skill.name}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted">
              {server.skillsSetAt ? 'Nenhuma habilidade marcada.' : 'A coordenação ainda vai definir as habilidades.'}
            </p>
          )}
        </div>
      )}
    </Section>
  );
}

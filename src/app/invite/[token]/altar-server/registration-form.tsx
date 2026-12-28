'use client';

import { useCallback, useId, useState, useTransition } from 'react';
import { AvailabilityGrid } from '@/components/availability-grid';
import { DisplayNameField, useDisplayNameConflict } from '@/components/display-name-field';
import { GuardianFields } from '@/components/guardian-fields';
import { PhoneInput } from '@/components/phone-input';
import { RolePicker } from '@/components/role-picker';
import { ToggleChips } from '@/components/toggle-chips';
import {
  ErrorAlert,
  Field,
  inputClassName,
  primaryButtonClassName,
  secondaryButtonClassName,
  sectionTitleClassName,
} from '@/components/ui';
import {
  hasFirstAndLastName,
  suggestDisplayName,
  type RegistrationPayload,
} from '@/lib/altar-server-registration';
import { availabilitySlots } from '@/lib/availability';
import { ageOn, formatPhone, initials } from '@/lib/format';
import {
  ALTAR_SERVER_ROLE_LABELS,
  ALTAR_SERVER_TITLES,
  MINISTRY_LABELS,
  type AltarServerRole,
  type Ministry,
} from '@/lib/labels';
import { checkDisplayName, registerAltarServer } from './actions';

type Community = { id: string; name: string; abbreviation: string };

type Props = {
  token: string;
  ministry: Ministry;
  parishName: string;
  homeCommunity: Community;
  otherCommunities: Community[];
  account: { name: string; phone: string };
};

type GuardianDraft = { key: number; name: string; phone: string; relationship: string; isAccountHolder: boolean };

export function RegistrationForm({ token, ministry, parishName, homeCommunity, otherCommunities, account }: Props) {
  const formId = useId();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, startSubmit] = useTransition();

  // Passo 1
  const [isSelf, setIsSelf] = useState(false);
  const [fullName, setFullName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [phone, setPhone] = useState('');
  const [guardians, setGuardians] = useState<GuardianDraft[]>([
    { key: 0, name: account.name, phone: formatPhone(account.phone), relationship: '', isAccountHolder: true },
  ]);

  // Passo 2
  const [role, setRole] = useState<AltarServerRole | null>(null);
  const [otherCommunityIds, setOtherCommunityIds] = useState<string[]>([]);
  const [availability, setAvailability] = useState<Set<string>>(new Set());

  // Passo 3
  const [consent, setConsent] = useState(false);

  const age = /^\d{4}-\d{2}-\d{2}$/.test(birthDate) ? ageOn(birthDate) : null;
  const isMinor = age !== null && age < 18;
  const suggestion = suggestDisplayName(fullName);
  const needsRole = ministry === 'ALTAR_SERVERS';
  const firstName = (displayName || fullName).trim().split(/\s+/)[0] || 'servidor';
  const checkName = useCallback((name: string) => checkDisplayName(token, name), [token]);
  const displayNameConflict = useDisplayNameConflict(displayName, checkName);
  const visibleGuardians = isSelf ? guardians.filter((guardian) => !guardian.isAccountHolder) : guardians;

  function updateGuardian(key: number, changes: Partial<GuardianDraft>) {
    setGuardians((current) => current.map((guardian) => (guardian.key === key ? { ...guardian, ...changes } : guardian)));
  }

  function addGuardian() {
    setGuardians((current) => [
      ...current,
      { key: Math.max(...current.map((guardian) => guardian.key)) + 1, name: '', phone: '', relationship: '', isAccountHolder: false },
    ]);
  }

  function removeGuardian(key: number) {
    setGuardians((current) => current.filter((guardian) => guardian.key !== key));
  }

  function toggleCommunity(id: string) {
    setOtherCommunityIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }

  function toggleAvailability(key: string) {
    setAvailability((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function validateStep1(): string | null {
    if (!hasFirstAndLastName(fullName)) return 'Informe o nome completo do servidor.';
    if (!hasFirstAndLastName(displayName)) return 'O nome na escala precisa ter nome e sobrenome.';
    if (displayNameConflict) return `Já existe ${displayNameConflict} na escala. Use outro sobrenome.`;
    if (age === null || age < 0 || age > 100) return 'Informe a data de nascimento.';
    if (isSelf && isMinor) return 'Servidor menor de 18 anos é cadastrado pelo responsável. Escolha “Meu filho(a) ou dependente”.';
    if (isSelf && phone.replace(/\D/g, '').length < 10) return 'Informe o seu telefone com DDD.';
    for (const guardian of visibleGuardians) {
      if (!guardian.name.trim() || guardian.phone.replace(/\D/g, '').length < 10) {
        return guardian.isAccountHolder
          ? 'Informe seu nome e telefone com DDD como responsável.'
          : 'Informe nome e telefone com DDD de cada responsável, ou remova o que estiver em branco.';
      }
    }
    if (isMinor && visibleGuardians.length === 0) return 'Servidor menor de 18 anos precisa de pelo menos um responsável.';
    return null;
  }

  function validateStep2(): string | null {
    if (needsRole && !role) return 'Escolha o cargo: Coroinha ou Cerimoniário.';
    if (availability.size === 0) return 'Marque pelo menos um dia e turno em que pode servir.';
    return null;
  }

  function goTo(nextStep: 1 | 2 | 3) {
    const problem = nextStep > step ? (step === 1 ? validateStep1() : validateStep2()) : null;
    setError(problem);
    if (!problem) setStep(nextStep);
    // O aviso de erro e o começo do próximo passo ficam no topo da tela.
    window.scrollTo({ top: 0 });
  }

  function submit() {
    if (isMinor && !consent) {
      setError('Para cadastrar um menor, marque a autorização do responsável.');
      window.scrollTo({ top: 0 });
      return;
    }
    const payload: RegistrationPayload = {
      is_self: isSelf,
      full_name: fullName.trim(),
      display_name: displayName.trim(),
      birth_date: birthDate,
      phone: phone.trim(),
      role: needsRole ? role : null,
      other_community_ids: otherCommunityIds,
      availability: availabilitySlots(availability),
      guardians: visibleGuardians.map((guardian) => ({
        name: guardian.name.trim(),
        phone: guardian.phone.trim(),
        relationship: guardian.relationship,
        is_account_holder: guardian.isAccountHolder,
      })),
      consent: isMinor ? consent : false,
    };
    setError(null);
    startSubmit(async () => {
      const result = await registerAltarServer(token, payload);
      if (result?.error) {
        setError(result.error);
        window.scrollTo({ top: 0 });
      }
    });
  }

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <span className="text-[11px] font-bold tracking-[0.08em] text-accent">
          PASSO {step} DE 3 · {step === 1 ? 'DADOS PESSOAIS' : step === 2 ? 'ONDE E QUANDO SERVE' : 'REVISÃO'}
        </span>
        <h1 className="text-[22px] font-bold">{step === 1 ? 'Cadastro do servidor' : `Cadastro de ${firstName}`}</h1>
        <p className="text-[13px] text-muted">
          {MINISTRY_LABELS[ministry]} · {parishName}
        </p>
      </header>

      {error && <ErrorAlert>{error}</ErrorAlert>}

      {step === 1 && (
        <div className="flex flex-col gap-4">
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 text-[13px] font-semibold">Quem você está cadastrando?</legend>
            {[
              { value: false, label: 'Meu filho(a) ou dependente', hint: 'Você acompanha as escalas pela sua conta.' },
              { value: true, label: 'Eu mesmo', hint: 'Para quem tem 18 anos ou mais.' },
            ].map((option) => (
              <label
                key={option.label}
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${
                  isSelf === option.value ? 'border-accent bg-accent-soft' : 'border-line bg-white hover:bg-line-soft'
                }`}
              >
                <input
                  type="radio"
                  name={`${formId}-who`}
                  checked={isSelf === option.value}
                  onChange={() => setIsSelf(option.value)}
                  className="mt-1 accent-accent"
                />
                <span className="flex flex-col">
                  <span className="text-sm font-semibold">{option.label}</span>
                  <span className="text-xs text-muted">{option.hint}</span>
                </span>
              </label>
            ))}
          </fieldset>

          <div className="flex items-center gap-3">
            <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-accent-soft text-lg font-bold text-accent">
              {initials(displayName || fullName)}
            </span>
            <p className="text-xs leading-relaxed text-muted">
              A foto de perfil é opcional e poderá ser enviada depois. Sem foto, mostramos as iniciais do nome.
            </p>
          </div>

          <Field label={`Nome completo do servidor (${ALTAR_SERVER_TITLES[ministry]})`}>
            <input
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              autoComplete={isSelf ? 'name' : 'off'}
              className={inputClassName}
            />
          </Field>

          <DisplayNameField value={displayName} onChange={setDisplayName} suggestion={suggestion} conflict={displayNameConflict} />

          <div className="grid grid-cols-2 gap-3">
            <Field label="Nascimento">
              <input type="date" value={birthDate} onChange={(event) => setBirthDate(event.target.value)} className={inputClassName} />
            </Field>
            <Field label={isSelf ? 'Telefone' : 'Telefone (opcional)'}>
              <PhoneInput value={phone} onValueChange={setPhone} />
            </Field>
          </div>

          <section className="flex flex-col gap-2.5">
            <div className="flex items-baseline justify-between">
              <h2 className="text-[13px] font-semibold">{isSelf ? 'Contato de emergência' : 'Responsáveis'}</h2>
              <span className="text-xs text-muted">{isSelf ? 'opcional' : 'obrigatório para menores'}</span>
            </div>
            {visibleGuardians.map((guardian) => (
              <GuardianFields
                key={guardian.key}
                title={guardian.isAccountHolder ? 'VOCÊ (DONO DESTA CONTA)' : isSelf ? 'CONTATO' : 'OUTRO RESPONSÁVEL'}
                guardian={guardian}
                onChange={(changes) => updateGuardian(guardian.key, changes)}
                onRemove={guardian.isAccountHolder ? undefined : () => removeGuardian(guardian.key)}
              />
            ))}
            <button type="button" onClick={addGuardian} className="self-start text-sm font-semibold text-accent hover:underline">
              + Adicionar {isSelf ? 'contato' : 'responsável'}
            </button>
          </section>

          <button type="button" onClick={() => goTo(2)} className={primaryButtonClassName}>
            Continuar
          </button>
        </div>
      )}

      {step === 2 && (
        <div className="flex flex-col gap-5">
          <div className="flex items-center justify-between rounded-xl border border-line bg-line-soft px-3.5 py-3">
            <span className="flex flex-col">
              <span className="text-xs text-muted">Comunidade de origem</span>
              <strong className="text-sm">
                {homeCommunity.name} ({homeCommunity.abbreviation})
              </strong>
            </span>
            <span className="text-[11px] text-muted">definida no convite</span>
          </div>

          {needsRole && <RolePicker value={role} onChange={setRole} hint="Se precisar, a coordenação pode corrigir depois." />}

          {otherCommunities.length > 0 && (
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1.5 text-[13px] font-semibold">Também posso servir em</legend>
              <ToggleChips options={otherCommunities} selected={new Set(otherCommunityIds)} onToggle={toggleCommunity} />
            </fieldset>
          )}

          <p className="rounded-[10px] bg-accent-soft px-3 py-2.5 text-xs leading-relaxed text-accent-dark">
            As habilidades (Librífero, Turiferário…) são preenchidas pela coordenação ou liderança depois do cadastro.
          </p>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 text-[13px] font-semibold">Disponibilidade na semana</legend>
            <AvailabilityGrid selected={availability} onToggle={toggleAvailability} />
          </fieldset>

          <div className="grid grid-cols-2 gap-3">
            <button type="button" onClick={() => goTo(1)} className={secondaryButtonClassName}>
              Voltar
            </button>
            <button type="button" onClick={() => goTo(3)} className={primaryButtonClassName}>
              Continuar
            </button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="flex flex-col gap-5">
          <dl className="flex flex-col rounded-xl border border-line bg-white px-3.5 text-sm">
            {[
              ['Nome completo', fullName],
              ['Nome na escala', `${displayName.trim()} (${homeCommunity.abbreviation})`],
              ['Idade', age !== null ? `${age} anos` : '—'],
              ...(needsRole && role ? [['Cargo', ALTAR_SERVER_ROLE_LABELS[role]]] : []),
              [
                'Também serve em',
                otherCommunities
                  .filter((community) => otherCommunityIds.includes(community.id))
                  .map((community) => community.abbreviation)
                  .join(', ') || 'Só na comunidade de origem',
              ],
              ['Disponibilidade', `${availability.size} ${availability.size === 1 ? 'turno' : 'turnos'} na semana`],
              [
                isSelf ? 'Contatos' : 'Responsáveis',
                visibleGuardians.map((guardian) => guardian.name.trim()).join(', ') || '—',
              ],
            ].map(([label, value]) => (
              <div key={label} className="flex justify-between gap-3 border-b border-line-soft py-2.5 last:border-b-0">
                <dt className="shrink-0 text-muted">{label}</dt>
                <dd className="text-right font-semibold">{value}</dd>
              </div>
            ))}
          </dl>

          {isMinor && (
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-white p-3 text-sm leading-relaxed">
              <input
                type="checkbox"
                checked={consent}
                onChange={(event) => setConsent(event.target.checked)}
                className="mt-1 size-4 accent-accent"
              />
              <span>
                Sou responsável por <strong>{fullName.trim() || firstName}</strong> e autorizo a paróquia a guardar estes
                dados no Meu Altar para organizar as escalas. Só a administração da paróquia, a coordenação e as
                lideranças da pastoral e os responsáveis veem o cadastro (LGPD).
              </span>
            </label>
          )}

          <p className={sectionTitleClassName}>O QUE ACONTECE DEPOIS</p>
          <p className="-mt-3 text-[13px] leading-relaxed text-muted">
            A coordenação recebe o cadastro, define as habilidades e {firstName} passa a aparecer nas escalas.
          </p>

          <div className="grid grid-cols-2 gap-3">
            <button type="button" onClick={() => goTo(2)} disabled={isSubmitting} className={secondaryButtonClassName}>
              Voltar
            </button>
            <button type="button" onClick={submit} disabled={isSubmitting} className={primaryButtonClassName}>
              {isSubmitting ? 'Enviando…' : 'Concluir cadastro'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

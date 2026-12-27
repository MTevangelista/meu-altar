'use client';

import { useEffect, useId, useState, useTransition } from 'react';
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
import { ageOn, initials } from '@/lib/format';
import {
  ALTAR_SERVER_ROLE_LABELS,
  MINISTRY_LABELS,
  SHIFT_LABELS,
  WEEKDAY_INITIALS,
  WEEKDAY_NAMES,
  type AltarServerRole,
  type Ministry,
  type Shift,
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

const SHIFTS = Object.keys(SHIFT_LABELS) as Shift[];
const RELATIONSHIPS = ['Mãe', 'Pai', 'Avó', 'Avô', 'Tia', 'Tio', 'Irmã', 'Irmão', 'Responsável legal', 'Outro'];

export function RegistrationForm({ token, ministry, parishName, homeCommunity, otherCommunities, account }: Props) {
  const formId = useId();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, startSubmit] = useTransition();

  // Passo 1
  const [isSelf, setIsSelf] = useState(false);
  const [fullName, setFullName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [nameCheck, setNameCheck] = useState<{ name: string; conflict: string | null }>({ name: '', conflict: null });
  const [birthDate, setBirthDate] = useState('');
  const [phone, setPhone] = useState('');
  const [guardians, setGuardians] = useState<GuardianDraft[]>([
    { key: 0, name: account.name, phone: account.phone, relationship: '', isAccountHolder: true },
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
  // Só vale a resposta da checagem do nome que está digitado agora.
  const displayNameConflict =
    hasFirstAndLastName(displayName) && nameCheck.name === displayName ? nameCheck.conflict : null;
  const visibleGuardians = isSelf ? guardians.filter((guardian) => !guardian.isAccountHolder) : guardians;

  // Confere o nome na escala enquanto digita (RF-68), com uma pequena espera.
  useEffect(() => {
    if (!hasFirstAndLastName(displayName)) return;
    let canceled = false;
    const timer = setTimeout(async () => {
      const conflict = await checkDisplayName(token, displayName);
      if (!canceled) setNameCheck({ name: displayName, conflict });
    }, 350);
    return () => {
      canceled = true;
      clearTimeout(timer);
    };
  }, [displayName, token]);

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

  function toggleAvailability(weekday: number, shift: Shift) {
    const key = `${weekday}-${shift}`;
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
      availability: [...availability].map((key) => {
        const [weekday, shift] = key.split('-');
        return { weekday: Number(weekday), shift: shift as Shift };
      }),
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
                  isSelf === option.value ? 'border-accent bg-accent-soft' : 'border-line bg-white'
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

          <Field label="Nome completo">
            <input
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              autoComplete={isSelf ? 'name' : 'off'}
              className={inputClassName}
            />
          </Field>

          <div className="flex flex-col gap-1.5">
            <Field label="Nome na escala · nome e sobrenome">
              <input
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder={suggestion || 'Ex.: Lucas Silva'}
                autoComplete="off"
                aria-invalid={Boolean(displayNameConflict)}
                className={inputClassName}
              />
            </Field>
            {displayNameConflict ? (
              <p className="rounded-[10px] bg-warning-soft px-3 py-2 text-xs leading-relaxed text-warning">
                Já existe <strong>{displayNameConflict}</strong> na paróquia, e os dois ficariam iguais na escala. Use outro
                sobrenome.
              </p>
            ) : (
              <p className="text-xs leading-relaxed text-muted">É assim que o nome aparece na escala impressa.</p>
            )}
            {suggestion && hasFirstAndLastName(suggestion) && suggestion !== displayName.trim() && (
              <button
                type="button"
                onClick={() => setDisplayName(suggestion)}
                className="self-start rounded-full border border-field bg-white px-3 py-1 text-xs font-semibold"
              >
                Usar “{suggestion}”
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Nascimento">
              <input type="date" value={birthDate} onChange={(event) => setBirthDate(event.target.value)} className={inputClassName} />
            </Field>
            <Field label={isSelf ? 'Telefone' : 'Telefone (opcional)'}>
              <input
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="(00) 00000-0000"
                className={inputClassName}
              />
            </Field>
          </div>

          <section className="flex flex-col gap-2.5">
            <div className="flex items-baseline justify-between">
              <h2 className="text-[13px] font-semibold">{isSelf ? 'Contato de emergência' : 'Responsáveis'}</h2>
              <span className="text-xs text-muted">{isSelf ? 'opcional' : 'obrigatório para menores'}</span>
            </div>
            {visibleGuardians.map((guardian) => (
              <div key={guardian.key} className="flex flex-col gap-2.5 rounded-xl border border-line bg-white p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-muted">
                    {guardian.isAccountHolder ? 'VOCÊ (DONO DESTA CONTA)' : isSelf ? 'CONTATO' : 'OUTRO RESPONSÁVEL'}
                  </span>
                  {!guardian.isAccountHolder && (
                    <button type="button" onClick={() => removeGuardian(guardian.key)} className="text-xs font-semibold text-danger">
                      Remover
                    </button>
                  )}
                </div>
                <input
                  aria-label="Nome do responsável"
                  placeholder="Nome"
                  value={guardian.name}
                  onChange={(event) => updateGuardian(guardian.key, { name: event.target.value })}
                  className={inputClassName}
                />
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    aria-label="Telefone do responsável"
                    type="tel"
                    inputMode="tel"
                    placeholder="(00) 00000-0000"
                    value={guardian.phone}
                    onChange={(event) => updateGuardian(guardian.key, { phone: event.target.value })}
                    className={inputClassName}
                  />
                  <select
                    aria-label="Parentesco"
                    value={guardian.relationship}
                    onChange={(event) => updateGuardian(guardian.key, { relationship: event.target.value })}
                    className={inputClassName}
                  >
                    <option value="">Parentesco</option>
                    {RELATIONSHIPS.map((relationship) => (
                      <option key={relationship} value={relationship}>
                        {relationship}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
            <button type="button" onClick={addGuardian} className="self-start text-sm font-semibold text-accent">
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

          {needsRole && (
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1.5 text-[13px] font-semibold">Cargo</legend>
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(ALTAR_SERVER_ROLE_LABELS) as AltarServerRole[]).map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={role === value}
                    onClick={() => setRole(value)}
                    className={`h-11 rounded-[10px] border text-sm font-semibold ${
                      role === value ? 'border-accent bg-accent text-white' : 'border-field bg-white'
                    }`}
                  >
                    {ALTAR_SERVER_ROLE_LABELS[value]}
                  </button>
                ))}
              </div>
              <span className="text-xs text-muted">Se precisar, a coordenação pode corrigir depois.</span>
            </fieldset>
          )}

          {otherCommunities.length > 0 && (
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1.5 text-[13px] font-semibold">Também posso servir em</legend>
              <div className="flex flex-wrap gap-2">
                {otherCommunities.map((community) => {
                  const selected = otherCommunityIds.includes(community.id);
                  return (
                    <button
                      key={community.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleCommunity(community.id)}
                      className={`rounded-full border px-3 py-1.5 text-[13px] font-semibold ${
                        selected ? 'border-accent bg-accent-soft text-accent' : 'border-field bg-white'
                      }`}
                    >
                      {selected && '✓ '}
                      {community.name}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          )}

          <p className="rounded-[10px] bg-accent-soft px-3 py-2.5 text-xs leading-relaxed text-accent-dark">
            As habilidades (Librífero, Turiferário…) são preenchidas pela coordenação ou liderança depois do cadastro.
          </p>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 text-[13px] font-semibold">Disponibilidade na semana</legend>
            <div className="grid grid-cols-[4.5rem_repeat(7,minmax(0,1fr))] gap-1 text-center">
              <span />
              {WEEKDAY_INITIALS.map((letter, weekday) => (
                <span key={weekday} className="text-xs font-bold text-muted" title={WEEKDAY_NAMES[weekday]}>
                  {letter}
                </span>
              ))}
              {SHIFTS.map((shift) => (
                <div key={shift} className="contents">
                  <span className="self-center text-left text-xs font-semibold">{SHIFT_LABELS[shift]}</span>
                  {WEEKDAY_NAMES.map((weekdayName, weekday) => {
                    const selected = availability.has(`${weekday}-${shift}`);
                    return (
                      <button
                        key={weekday}
                        type="button"
                        aria-pressed={selected}
                        aria-label={`${weekdayName}, ${SHIFT_LABELS[shift]}`}
                        onClick={() => toggleAvailability(weekday, shift)}
                        className={`h-10 rounded-lg border text-sm font-bold ${
                          selected ? 'border-accent bg-accent text-white' : 'border-field bg-white text-transparent'
                        }`}
                      >
                        ✓
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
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

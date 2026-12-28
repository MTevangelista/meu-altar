'use client';

import Link from 'next/link';
import { useCallback, useLayoutEffect, useRef, useState, useTransition, type FormEvent } from 'react';
import { AvailabilityGrid } from '@/components/availability-grid';
import { DisplayNameField, useDisplayNameConflict } from '@/components/display-name-field';
import { GuardianFields } from '@/components/guardian-fields';
import { PhoneInput } from '@/components/phone-input';
import { RolePicker } from '@/components/role-picker';
import { ToggleChips } from '@/components/toggle-chips';
import { ErrorAlert, Field, inputClassName, primaryButtonClassName } from '@/components/ui';
import type { NewAltarServer } from '@/lib/altar-server';
import { hasFirstAndLastName, suggestDisplayName } from '@/lib/altar-server-registration';
import { availabilitySlots } from '@/lib/availability';
import type { RegistrationScope } from '@/lib/data/altar-server';
import { hasPhone, toggled } from '@/lib/form';
import { ageOn } from '@/lib/format';
import { MINISTRY_LABELS, type AltarServerRole, type Ministry } from '@/lib/labels';
import { checkNewAltarServerName, createAltarServer } from './actions';

type GuardianDraft = { key: number; name: string; phone: string; relationship: string };

// A tela fica guardada ao navegar. Depois de um envio, o próximo cadastro começa em branco;
// um rascunho não enviado continua como estava.
export function NewServerForm({ scopes }: { scopes: RegistrationScope[] }) {
  const [formKey, setFormKey] = useState(0);
  const sent = useRef(false);

  useLayoutEffect(
    () => () => {
      if (!sent.current) return;
      sent.current = false;
      setFormKey((key) => key + 1);
    },
    [],
  );

  const markSent = useCallback((value: boolean) => {
    sent.current = value;
  }, []);

  return <Fields key={formKey} scopes={scopes} markSent={markSent} />;
}

function Fields({ scopes, markSent }: { scopes: RegistrationScope[]; markSent: (value: boolean) => void }) {
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, startSubmit] = useTransition();

  const [communityId, setCommunityId] = useState(scopes[0].community.id);
  const [pickedMinistry, setPickedMinistry] = useState<Ministry>(scopes[0].ministries[0]);
  const [fullName, setFullName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<AltarServerRole | null>(null);
  const [guardians, setGuardians] = useState<GuardianDraft[]>([]);
  const [nextKey, setNextKey] = useState(0);
  const [otherCommunityIds, setOtherCommunityIds] = useState<ReadonlySet<string>>(() => new Set());
  const [availability, setAvailability] = useState<ReadonlySet<string>>(() => new Set());

  const scope = scopes.find((item) => item.community.id === communityId) ?? scopes[0];
  const ministry = scope.ministries.includes(pickedMinistry) ? pickedMinistry : scope.ministries[0];
  const needsRole = ministry === 'ALTAR_SERVERS';
  const severalParishes = new Set(scopes.map((item) => item.community.parishId)).size > 1;
  const age = /^\d{4}-\d{2}-\d{2}$/.test(birthDate) ? ageOn(birthDate) : null;
  const isMinor = age !== null && age < 18;
  const isAdult = age !== null && age >= 18;

  const checkName = useCallback(
    (name: string) => checkNewAltarServerName(scope.community.id, ministry, name),
    [scope.community.id, ministry],
  );
  const conflict = useDisplayNameConflict(displayName, checkName);

  function updateGuardian(key: number, changes: Partial<GuardianDraft>) {
    setGuardians((current) => current.map((guardian) => (guardian.key === key ? { ...guardian, ...changes } : guardian)));
  }

  function addGuardian() {
    setGuardians((current) => [...current, { key: nextKey, name: '', phone: '', relationship: '' }]);
    setNextKey(nextKey + 1);
  }

  function validate(): string | null {
    if (!hasFirstAndLastName(fullName)) return 'Informe o nome completo do servidor.';
    if (!hasFirstAndLastName(displayName)) return 'O nome na escala precisa ter nome e sobrenome.';
    if (conflict) return `Já existe ${conflict} na escala. Use outro sobrenome.`;
    if (age === null || age < 0 || age > 100) return 'Informe a data de nascimento.';
    if (needsRole && !role) return 'Escolha o cargo: Coroinha ou Cerimoniário.';
    if (guardians.some((guardian) => !guardian.name.trim() || !hasPhone(guardian.phone))) {
      return 'Informe nome e telefone com DDD de cada responsável, ou remova o que estiver em branco.';
    }
    if (availability.size === 0) return 'Marque pelo menos um dia e turno em que pode servir.';
    return null;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const problem = validate();
    setError(problem);
    if (problem) {
      window.scrollTo({ top: 0 });
      return;
    }
    const payload: NewAltarServer = {
      home_community_id: scope.community.id,
      ministry,
      full_name: fullName.trim(),
      display_name: displayName.trim(),
      birth_date: birthDate,
      phone: phone.trim(),
      role: needsRole ? role : null,
      guardians: guardians.map((guardian) => ({
        name: guardian.name.trim(),
        phone: guardian.phone.trim(),
        relationship: guardian.relationship,
      })),
      other_community_ids: scope.otherCommunities.map((community) => community.id).filter((id) => otherCommunityIds.has(id)),
      availability: availabilitySlots(availability),
    };
    markSent(true);
    startSubmit(async () => {
      const result = await createAltarServer(payload);
      if (result?.error) {
        markSent(false);
        setError(result.error);
        window.scrollTo({ top: 0 });
      }
    });
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <p className="rounded-[10px] bg-accent-soft px-3 py-2.5 text-xs leading-relaxed text-accent-dark">
        Se o responsável vai acompanhar pelo app, prefira o{' '}
        <Link href="/invitations" className="font-semibold underline">
          convite
        </Link>
        : um cadastro feito aqui ainda não pode ser ligado a uma conta.
      </p>

      {error && <ErrorAlert>{error}</ErrorAlert>}

      <Field label="Comunidade de origem">
        <select value={scope.community.id} onChange={(event) => setCommunityId(event.target.value)} className={inputClassName}>
          {scopes.map(({ community }) => (
            <option key={community.id} value={community.id}>
              {community.name} ({community.abbreviation}){severalParishes && ` · ${community.parishName}`}
            </option>
          ))}
        </select>
      </Field>

      <Field label="Pastoral">
        <select value={ministry} onChange={(event) => setPickedMinistry(event.target.value as Ministry)} className={inputClassName}>
          {scope.ministries.map((option) => (
            <option key={option} value={option}>
              {MINISTRY_LABELS[option]}
            </option>
          ))}
        </select>
      </Field>

      <Field label="Nome completo">
        <input value={fullName} onChange={(event) => setFullName(event.target.value)} autoComplete="off" className={inputClassName} />
      </Field>

      <DisplayNameField
        value={displayName}
        onChange={setDisplayName}
        suggestion={suggestDisplayName(fullName)}
        conflict={conflict}
      />

      <div className="grid grid-cols-2 gap-3">
        <Field label="Nascimento">
          <input type="date" value={birthDate} onChange={(event) => setBirthDate(event.target.value)} className={inputClassName} />
        </Field>
        <Field label="Telefone (opcional)">
          <PhoneInput value={phone} onValueChange={setPhone} />
        </Field>
      </div>

      {needsRole && <RolePicker value={role} onChange={setRole} />}

      <section className="flex flex-col gap-2.5">
        <div className="flex items-baseline justify-between">
          <h2 className="text-[13px] font-semibold">{isAdult ? 'Contatos de emergência' : 'Responsáveis'}</h2>
          <span className="text-xs text-muted">opcional</span>
        </div>
        {guardians.map((guardian) => (
          <GuardianFields
            key={guardian.key}
            title={isAdult ? 'CONTATO' : 'RESPONSÁVEL'}
            guardian={guardian}
            onChange={(changes) => updateGuardian(guardian.key, changes)}
            onRemove={() => setGuardians((current) => current.filter((item) => item.key !== guardian.key))}
          />
        ))}
        {isMinor && (
          <p role="status" className="rounded-[10px] bg-warning-soft px-3 py-2 text-xs leading-relaxed text-warning">
            {guardians.length === 0
              ? 'Menor sem responsável. Dá para salvar assim, mas fica sem contato de um adulto e sem a autorização para o uso dos dados (LGPD).'
              : 'A autorização para o uso dos dados fica pendente: a equipe não autoriza por ninguém (LGPD).'}
          </p>
        )}
        <button type="button" onClick={addGuardian} className="self-start text-sm font-semibold text-accent hover:underline">
          + Adicionar {isAdult ? 'contato' : 'responsável'}
        </button>
      </section>

      {scope.otherCommunities.length > 0 && (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-[13px] font-semibold">Também pode servir em</legend>
          <ToggleChips
            options={scope.otherCommunities}
            selected={otherCommunityIds}
            onToggle={(id) => setOtherCommunityIds((current) => toggled(current, id))}
          />
        </fieldset>
      )}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-[13px] font-semibold">Disponibilidade na semana</legend>
        <AvailabilityGrid selected={availability} onToggle={(key) => setAvailability((current) => toggled(current, key))} />
      </fieldset>

      <button type="submit" disabled={isSubmitting} className={primaryButtonClassName}>
        {isSubmitting ? 'Salvando…' : 'Cadastrar'}
      </button>
    </form>
  );
}

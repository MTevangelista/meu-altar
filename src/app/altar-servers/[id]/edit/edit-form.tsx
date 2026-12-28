'use client';

import { useCallback, useState, useTransition, type FormEvent } from 'react';
import { AvailabilityGrid } from '@/components/availability-grid';
import { DisplayNameField, useDisplayNameConflict } from '@/components/display-name-field';
import { GuardianFields } from '@/components/guardian-fields';
import { PhoneInput } from '@/components/phone-input';
import { RolePicker } from '@/components/role-picker';
import { ToggleChips } from '@/components/toggle-chips';
import { ErrorAlert, Field, inputClassName, primaryButtonClassName } from '@/components/ui';
import type { AltarServerUpdate } from '@/lib/altar-server';
import { hasFirstAndLastName, suggestDisplayName } from '@/lib/altar-server-registration';
import { availabilitySlots } from '@/lib/availability';
import type { AltarServerProfile } from '@/lib/data/altar-server';
import { hasPhone, toggled } from '@/lib/form';
import { ageOn, formatPhone } from '@/lib/format';
import { ALTAR_SERVER_ROLE_LABELS } from '@/lib/labels';
import { checkAltarServerName, updateAltarServer } from '../actions';

type GuardianDraft = {
  key: string;
  // Nulo = responsável novo, ainda não gravado.
  id: string | null;
  name: string;
  phone: string;
  relationship: string;
  hasAccount: boolean;
  consented: boolean;
  isMine: boolean;
};

export function EditForm({ server }: { server: AltarServerProfile }) {
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, startSubmit] = useTransition();

  const [fullName, setFullName] = useState(server.fullName);
  const [displayName, setDisplayName] = useState(server.displayName);
  const [birthDate, setBirthDate] = useState(server.birthDate);
  const [phone, setPhone] = useState(formatPhone(server.phone ?? ''));
  const [role, setRole] = useState(server.role);
  const [guardians, setGuardians] = useState<GuardianDraft[]>(() =>
    server.guardians.map((guardian) => ({
      key: guardian.id,
      id: guardian.id,
      name: guardian.name,
      phone: formatPhone(guardian.phone),
      relationship: guardian.relationship ?? '',
      hasAccount: guardian.hasAccount,
      consented: Boolean(guardian.consentAt),
      isMine: guardian.isMine,
    })),
  );
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  const [nextKey, setNextKey] = useState(0);
  const [otherCommunityIds, setOtherCommunityIds] = useState<ReadonlySet<string>>(() => new Set(server.otherCommunityIds));
  const [availability, setAvailability] = useState<ReadonlySet<string>>(() => new Set(server.availability));
  const [consent, setConsent] = useState(false);

  const checkName = useCallback((name: string) => checkAltarServerName(server.id, name), [server.id]);
  const conflict = useDisplayNameConflict(displayName, checkName);
  const age = /^\d{4}-\d{2}-\d{2}$/.test(birthDate) ? ageOn(birthDate) : null;
  const isMinor = age !== null && age < 18;
  // Responsável com conta que ainda não autorizou (ex.: a data de nascimento foi corrigida para um menor).
  const needsConsent = isMinor && guardians.some((guardian) => guardian.isMine && !guardian.consented);
  // RN-08: o último responsável de um menor não sai. Só a equipe salva o menor que já estava sem nenhum.
  const withoutGuardian = isMinor && guardians.length === 0;
  const needsGuardian = withoutGuardian && (removedIds.length > 0 || !server.canManage);
  const removedSkills =
    server.role === 'MASTER_OF_CEREMONIES' && role === 'SERVER'
      ? server.skills.filter((skill) => skill.masterOfCeremoniesOnly && server.assignedSkillIds.includes(skill.id))
      : [];

  function updateGuardian(key: string, changes: Partial<GuardianDraft>) {
    setGuardians((current) => current.map((guardian) => (guardian.key === key ? { ...guardian, ...changes } : guardian)));
  }

  function addGuardian() {
    setGuardians((current) => [
      ...current,
      { key: `new-${nextKey}`, id: null, name: '', phone: '', relationship: '', hasAccount: false, consented: false, isMine: false },
    ]);
    setNextKey(nextKey + 1);
  }

  function removeGuardian({ key, id }: GuardianDraft) {
    setGuardians((current) => current.filter((guardian) => guardian.key !== key));
    if (id) setRemovedIds((current) => [...current, id]);
  }

  function validate(): string | null {
    if (!hasFirstAndLastName(fullName)) return 'Informe o nome completo do servidor.';
    if (!hasFirstAndLastName(displayName)) return 'O nome na escala precisa ter nome e sobrenome.';
    if (conflict) return `Já existe ${conflict} na escala. Use outro sobrenome.`;
    if (age === null || age < 0 || age > 100) return 'Informe a data de nascimento.';
    if (server.hasOwnAccount && isMinor) return 'Quem tem conta própria precisa ter 18 anos ou mais. Confira a data de nascimento.';
    if (server.hasOwnAccount && !hasPhone(phone)) return 'Informe o telefone com DDD.';
    if (guardians.some((guardian) => !guardian.name.trim() || !hasPhone(guardian.phone))) {
      return 'Informe nome e telefone com DDD de cada responsável, ou remova o que estiver em branco.';
    }
    if (needsGuardian) return 'Servidor menor de 18 anos precisa de pelo menos um responsável.';
    if (availability.size === 0) return 'Marque pelo menos um dia e turno em que pode servir.';
    if (needsConsent && !consent) return 'Para menores, marque a autorização do responsável.';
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
    const payload: AltarServerUpdate = {
      full_name: fullName.trim(),
      display_name: displayName.trim(),
      birth_date: birthDate,
      phone: phone.trim(),
      ...(server.canManage && role && { role }),
      guardians: guardians.map((guardian) => ({
        id: guardian.id,
        name: guardian.name.trim(),
        phone: guardian.phone.trim(),
        relationship: guardian.relationship,
      })),
      removed_guardian_ids: removedIds,
      other_community_ids: [...otherCommunityIds],
      availability: availabilitySlots(availability),
      consent: needsConsent && consent,
    };
    startSubmit(async () => {
      const result = await updateAltarServer(server.id, payload);
      if (result?.error) {
        setError(result.error);
        window.scrollTo({ top: 0 });
      }
    });
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      {error && <ErrorAlert>{error}</ErrorAlert>}

      <Field label="Nome completo">
        <input value={fullName} onChange={(event) => setFullName(event.target.value)} autoComplete="off" className={inputClassName} />
      </Field>

      <DisplayNameField
        value={displayName}
        onChange={setDisplayName}
        // Só sugere quando o nome completo muda: o nome já escolhido pode ser outro sobrenome.
        suggestion={fullName === server.fullName ? '' : suggestDisplayName(fullName)}
        conflict={conflict}
      />

      <div className="grid grid-cols-2 gap-3">
        <Field label="Nascimento">
          <input type="date" value={birthDate} onChange={(event) => setBirthDate(event.target.value)} className={inputClassName} />
        </Field>
        <Field label={server.hasOwnAccount ? 'Telefone' : 'Telefone (opcional)'}>
          <PhoneInput value={phone} onValueChange={setPhone} />
        </Field>
      </div>

      {server.role &&
        (server.canManage ? (
          <div className="flex flex-col gap-2">
            <RolePicker value={role} onChange={setRole} />
            {removedSkills.length > 0 && (
              <p role="status" className="rounded-[10px] bg-warning-soft px-3 py-2 text-xs leading-relaxed text-warning">
                Ao salvar, saem as funções de cerimoniário:{' '}
                <strong>{removedSkills.map((skill) => skill.name).join(', ')}</strong>.
                {removedSkills.length === server.assignedSkillIds.length && ' Sem outra habilidade, volta para “Aguardando habilidades”.'}
              </p>
            )}
          </div>
        ) : (
          <p className="text-sm">
            <span className="text-muted">Cargo: </span>
            <strong>{ALTAR_SERVER_ROLE_LABELS[server.role]}</strong>
            <span className="block text-xs text-muted">Só a coordenação corrige o cargo.</span>
          </p>
        ))}

      <section className="flex flex-col gap-2.5">
        <div className="flex items-baseline justify-between">
          <h2 className="text-[13px] font-semibold">{server.hasOwnAccount ? 'Contatos de emergência' : 'Responsáveis'}</h2>
          <span className="text-xs text-muted">
            {server.hasOwnAccount || (server.canManage && server.guardians.length === 0) ? 'opcional' : 'obrigatório para menores'}
          </span>
        </div>
        {guardians.map((guardian) => (
          <GuardianFields
            key={guardian.key}
            title={guardian.isMine ? 'VOCÊ' : server.hasOwnAccount ? 'CONTATO' : 'RESPONSÁVEL'}
            guardian={guardian}
            onChange={(changes) => updateGuardian(guardian.key, changes)}
            // Quem tem conta não sai por aqui: o vínculo se perderia.
            onRemove={guardian.hasAccount ? undefined : () => removeGuardian(guardian)}
            note={
              guardian.hasAccount
                ? 'Tem acesso pela própria conta, por isso não pode ser removido.'
                : guardian.consented && 'Já autorizou o uso dos dados. Se for removido, essa autorização sai junto.'
            }
          />
        ))}
        {withoutGuardian && (
          <p role="status" className="rounded-[10px] bg-warning-soft px-3 py-2 text-xs leading-relaxed text-warning">
            {needsGuardian
              ? 'Em servidor menor, o último responsável não sai. Adicione outro antes de salvar.'
              : 'Menor sem responsável. Dá para salvar assim, mas falta a autorização para o uso dos dados (LGPD).'}
          </p>
        )}
        <button type="button" onClick={addGuardian} className="self-start text-sm font-semibold text-accent hover:underline">
          + Adicionar {server.hasOwnAccount ? 'contato' : 'responsável'}
        </button>
      </section>

      {server.otherCommunityOptions.length > 0 && (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-[13px] font-semibold">Também pode servir em</legend>
          <ToggleChips
            options={server.otherCommunityOptions}
            selected={otherCommunityIds}
            onToggle={(id) => setOtherCommunityIds((current) => toggled(current, id))}
          />
        </fieldset>
      )}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-[13px] font-semibold">Disponibilidade na semana</legend>
        <AvailabilityGrid selected={availability} onToggle={(key) => setAvailability((current) => toggled(current, key))} />
      </fieldset>

      {needsConsent && (
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-white p-3 text-sm leading-relaxed">
          <input
            type="checkbox"
            checked={consent}
            onChange={(event) => setConsent(event.target.checked)}
            className="mt-1 size-4 accent-accent"
          />
          <span>
            Sou responsável por <strong>{fullName.trim()}</strong> e autorizo a paróquia a guardar estes dados no Meu Altar para
            organizar as escalas. Só a administração da paróquia, a coordenação e as lideranças da pastoral e os responsáveis
            veem o cadastro (LGPD).
          </span>
        </label>
      )}

      <button type="submit" disabled={isSubmitting} className={primaryButtonClassName}>
        {isSubmitting ? 'Salvando…' : 'Salvar'}
      </button>
    </form>
  );
}

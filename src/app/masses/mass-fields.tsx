'use client';

import { useCallback, useLayoutEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from 'react';
import { ErrorAlert, Field, inputClassName, primaryButtonClassName, smallButtonClassName } from '@/components/ui';
import { MASS_TYPE_LABELS, type MassType } from '@/lib/labels';
import { isVigil, VIGIL_TITLE } from '@/lib/mass';
import type { MassActionResult } from './actions';

// Campos e envio comuns à missa avulsa e à recorrente.

export type CommunityChoice = { id: string; name: string; abbreviation: string; parishId: string; parishName: string };

export function CommunitySelect({
  communities,
  value,
  onChange,
}: {
  communities: CommunityChoice[];
  value: string;
  onChange: (communityId: string) => void;
}) {
  const severalParishes = new Set(communities.map((community) => community.parishId)).size > 1;
  return (
    <Field label="Comunidade">
      <select value={value} onChange={(event) => onChange(event.target.value)} className={inputClassName}>
        {!value && <option value="">Escolha a comunidade</option>}
        {communities.map((community) => (
          <option key={community.id} value={community.id}>
            {community.name} ({community.abbreviation}){severalParishes && ` · ${community.parishName}`}
          </option>
        ))}
      </select>
    </Field>
  );
}

// Enquanto a pessoa não escolhe o tipo, o dia da semana decide: domingo é dominical.
export function defaultMassType(weekday: number | null): MassType {
  return weekday === 0 ? 'SUNDAY' : 'WEEKDAY';
}

export function MassDetailsFields({
  weekday,
  time,
  title,
  onTitle,
  type,
  onType,
  allVested,
  onAllVested,
}: {
  weekday: number | null;
  time: string;
  title: string;
  onTitle: (title: string) => void;
  type: MassType;
  onType: (type: MassType) => void;
  allVested: boolean;
  onAllVested: (allVested: boolean) => void;
}) {
  return (
    <>
      <div className="flex flex-col gap-2">
        <Field label="Título ou celebração (opcional)">
          <input
            value={title}
            onChange={(event) => onTitle(event.target.value)}
            maxLength={120}
            placeholder="Ex.: Missa da Graça"
            className={inputClassName}
          />
        </Field>
        {weekday !== null && isVigil(weekday, time) && title.trim() !== VIGIL_TITLE && (
          <button
            type="button"
            onClick={() => {
              onTitle(VIGIL_TITLE);
              onType('SUNDAY');
            }}
            className="self-start rounded-lg border border-dashed border-field px-3 py-2 text-left text-[13px] font-semibold text-accent hover:bg-accent-soft"
          >
            Sugestão: {VIGIL_TITLE}
          </button>
        )}
      </div>

      <Field label="Tipo">
        <select value={type} onChange={(event) => onType(event.target.value as MassType)} className={inputClassName}>
          {(Object.keys(MASS_TYPE_LABELS) as MassType[]).map((option) => (
            <option key={option} value={option}>
              {MASS_TYPE_LABELS[option]}
            </option>
          ))}
        </select>
      </Field>

      <label className="flex items-start gap-3 rounded-[10px] border border-field bg-white p-3">
        <input
          type="checkbox"
          checked={allVested}
          onChange={(event) => onAllVested(event.target.checked)}
          className="mt-0.5 size-5 accent-accent"
        />
        <span className="flex flex-col gap-0.5">
          <span className="text-sm font-semibold">Todos de Vestes</span>
          <span className="text-xs leading-relaxed text-muted">Todos os servidores comparecem paramentados.</span>
        </span>
      </label>
    </>
  );
}

// Envio com o aviso de missa repetida (RF-74): o aviso vale só para os dados que o causaram; mudando
// qualquer campo, o sistema confere de novo.
export function MassFormShell({
  payload,
  validate,
  save,
  label,
  children,
}: {
  payload: unknown;
  validate: () => string | null;
  save: (allowDuplicate: boolean) => Promise<MassActionResult>;
  label: string;
  children: ReactNode;
}) {
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<{ message: string; payload: string } | null>(null);
  const [isSubmitting, startSubmit] = useTransition();
  const current = JSON.stringify(payload);
  const showWarning = warning !== null && warning.payload === current;

  function submit(allowDuplicate: boolean) {
    const problem = validate();
    setError(problem);
    setWarning(null);
    if (problem) return;
    startSubmit(async () => {
      const result = await save(allowDuplicate);
      if (result?.duplicate && result.error) setWarning({ message: result.error, payload: current });
      else if (result?.error) setError(result.error);
    });
  }

  // Com o aviso na tela, o Enter não confirma a repetição: só o botão.
  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!showWarning && !isSubmitting) submit(false);
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {children}
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {showWarning ? (
        <div role="alert" className="flex flex-col gap-2.5 rounded-[10px] bg-warning-soft p-3 text-sm text-warning">
          <p>{warning.message} Quer salvar mesmo assim?</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={isSubmitting} onClick={() => submit(true)} className={smallButtonClassName}>
              {isSubmitting ? 'Salvando…' : 'Salvar mesmo assim'}
            </button>
            <button type="button" onClick={() => setWarning(null)} className={smallButtonClassName}>
              Voltar e mudar
            </button>
          </div>
        </div>
      ) : (
        <button type="submit" disabled={isSubmitting} className={primaryButtonClassName}>
          {isSubmitting ? 'Salvando…' : label}
        </button>
      )}
    </form>
  );
}

// A tela fica guardada ao navegar. Depois de um envio, o formulário volta limpo; um rascunho não enviado
// continua como estava. "markSent" é chamado antes de enviar e desfeito se o envio falhar.
export function useResetAfterSubmit() {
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

  const track = useCallback(async (send: () => Promise<MassActionResult>) => {
    sent.current = true;
    const result = await send();
    if (result?.error) sent.current = false;
    return result;
  }, []);

  return { formKey, track };
}

export type Track = ReturnType<typeof useResetAfterSubmit>['track'];

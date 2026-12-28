'use client';

import { useActionState, useState } from 'react';
import { ErrorAlert, Field, inputClassName, primaryButtonClassName, secondaryButtonClassName } from '@/components/ui';
import type { InviteContext } from '@/lib/data/invite-contexts';
import { INVITATION_ROLE_LABELS, MINISTRY_LABELS, type InvitationRole, type Ministry } from '@/lib/labels';
import { createInvitation, type InvitationLinkState } from './actions';
import { InvitationLink } from './invitation-link';

const ROLE_OPTION_LABELS: Record<InvitationRole, string> = {
  ...INVITATION_ROLE_LABELS,
  COORDINATOR: 'Coordenador',
};

type Initial = { contextKey?: string; role?: InvitationRole; ministry?: Ministry };

export function InviteForm({ contexts, initial = {} }: { contexts: InviteContext[]; initial?: Initial }) {
  const [contextKey, setContextKey] = useState(
    contexts.find((item) => item.key === initial.contextKey)?.key ??
      contexts.find((item) => initial.role && item.roles.includes(initial.role))?.key ??
      contexts[0].key,
  );
  const context = contexts.find((item) => item.key === contextKey) ?? contexts[0];
  const [role, setRole] = useState<InvitationRole>(initial.role ?? context.roles[0]);
  const [state, create, isPending] = useActionState<InvitationLinkState, FormData>(createInvitation, {});

  const currentRole = context.roles.includes(role) ? role : context.roles[0];
  const needsCommunity = currentRole === 'ALTAR_SERVER' || currentRole === 'COMMUNITY_LEADER';

  return (
    <form action={create} className="flex flex-col gap-4">
      {state.error && <ErrorAlert>{state.error}</ErrorAlert>}
      <InvitationLink key={state.link} state={state} />

      {contexts.length > 1 && (
        <Field label="Convidar para">
          <select value={contextKey} onChange={(event) => setContextKey(event.target.value)} className={inputClassName}>
            {contexts.map((item) => (
              <option key={item.key} value={item.key}>
                {item.label}
              </option>
            ))}
          </select>
        </Field>
      )}

      <input type="hidden" name="role" value={currentRole} />
      <input type="hidden" name="parish_id" value={context.parishId} />
      {context.ministry && <input type="hidden" name="ministry" value={context.ministry} />}

      {context.roles.length > 1 && (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-[13px] font-semibold">Convidar como</legend>
          <div className={`grid gap-2 ${context.roles.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
            {context.roles.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={currentRole === value}
                onClick={() => setRole(value)}
                className={`h-11 rounded-[10px] border text-[13px] font-semibold ${
                  currentRole === value ? 'border-accent bg-accent text-white' : 'border-field bg-white hover:bg-line-soft'
                }`}
              >
                {ROLE_OPTION_LABELS[value]}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      {!context.ministry && currentRole !== 'PARISH_ADMIN' && (
        <Field label="Pastoral">
          <select
            key={`${context.key}-${role === 'COORDINATOR'}`}
            name="ministry"
            required
            defaultValue={initial.ministry ?? (role === 'COORDINATOR' ? undefined : context.suggestedMinistry) ?? ''}
            className={inputClassName}
          >
            <option value="" disabled>
              Escolha a pastoral
            </option>
            {(Object.keys(MINISTRY_LABELS) as Ministry[]).map((ministry) => (
              <option key={ministry} value={ministry}>
                {MINISTRY_LABELS[ministry]}
              </option>
            ))}
          </select>
        </Field>
      )}

      {needsCommunity && (
        <Field label="Comunidade">
          {context.communities.length === 1 ? (
            <>
              <input type="hidden" name="community_id" value={context.communities[0].id} />
              <input
                value={`${context.communities[0].name} (${context.communities[0].abbreviation})`}
                disabled
                readOnly
                className={inputClassName}
              />
            </>
          ) : (
            <select key={context.key} name="community_id" required defaultValue="" className={inputClassName}>
              <option value="" disabled>
                Escolha a comunidade
              </option>
              {context.communities.map((community) => (
                <option key={community.id} value={community.id}>
                  {community.name} ({community.abbreviation})
                </option>
              ))}
            </select>
          )}
        </Field>
      )}

      <Field label="E-mail" hint={currentRole === 'ALTAR_SERVER' ? 'Para menores, use o e-mail do responsável.' : undefined}>
        <input name="email" type="email" required autoComplete="off" className={inputClassName} />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <button type="submit" name="intent" value="email" disabled={isPending} className={primaryButtonClassName}>
          {isPending ? 'Enviando…' : 'Enviar convite'}
        </button>
        <button type="submit" name="intent" value="link" disabled={isPending} className={secondaryButtonClassName}>
          Só gerar o link
        </button>
      </div>
    </form>
  );
}

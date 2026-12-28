'use client';

import { useActionState, useState } from 'react';
import { signInWithGoogle } from '@/app/login/actions';
import { ConfirmationSent } from '@/components/confirmation-sent';
import { ResendConfirmation } from '@/components/resend-confirmation';
import {
  ErrorAlert,
  Field,
  GoogleIcon,
  inputClassName,
  primaryButtonClassName,
  secondaryButtonClassName,
} from '@/components/ui';
import { signInForInvitation, signUpForInvitation, type InviteAuthState } from './actions';

type Props = { token: string; email: string; hasAccount: boolean };

// Quem ainda não entrou: cria a conta (ou entra, se o e-mail já tem conta) com o e-mail do convite.
export function InviteAuthForm({ token, email, hasAccount }: Props) {
  const [mode, setMode] = useState<'sign-up' | 'sign-in'>(hasAccount ? 'sign-in' : 'sign-up');
  const [signUpState, signUp, isSigningUp] = useActionState<InviteAuthState, FormData>(signUpForInvitation, {});
  const [signInState, signIn, isSigningIn] = useActionState<InviteAuthState, FormData>(signInForInvitation, {});
  const next = `/invite/${token}`;

  if (signUpState.confirmationSentTo) {
    return <ConfirmationSent email={signUpState.confirmationSentTo} next={next} />;
  }

  const error = mode === 'sign-up' ? signUpState.error : signInState.error;

  return (
    <div className="flex flex-col gap-4">
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {mode === 'sign-in' && signInState.needsConfirmation && <ResendConfirmation email={email} next={next} justSent={false} />}

      <form action={signInWithGoogle} className="flex flex-col gap-1.5">
        <input type="hidden" name="next" value={next} />
        <button type="submit" className={`${secondaryButtonClassName} gap-2.5`}>
          <GoogleIcon />
          Continuar com Google
        </button>
        <p className="text-center text-xs text-muted">Com Google, use a conta do e-mail {email}.</p>
      </form>

      <div className="flex items-center gap-3 text-xs text-muted">
        <span className="h-px flex-1 bg-line" />
        {mode === 'sign-up' ? 'ou crie uma senha' : 'ou entre com sua senha'}
        <span className="h-px flex-1 bg-line" />
      </div>

      {mode === 'sign-up' ? (
        <form action={signUp} className="flex flex-col gap-3.5">
          <input type="hidden" name="token" value={token} />
          <Field label="Nome completo">
            <input name="name" autoComplete="name" required defaultValue={signUpState.name} className={inputClassName} />
          </Field>
          <Field label="E-mail" hint="Vem do convite e não pode ser trocado.">
            <input value={email} disabled readOnly className={inputClassName} />
          </Field>
          <Field label="Senha" hint="Pelo menos 8 caracteres.">
            <input name="password" type="password" autoComplete="new-password" minLength={8} required className={inputClassName} />
          </Field>
          <button type="submit" disabled={isSigningUp} className={`mt-1 ${primaryButtonClassName}`}>
            {isSigningUp ? 'Criando conta…' : 'Criar conta e continuar'}
          </button>
          <button type="button" onClick={() => setMode('sign-in')} className="text-sm font-semibold text-accent hover:underline">
            Já tem conta? Entrar
          </button>
        </form>
      ) : (
        <form action={signIn} className="flex flex-col gap-3.5">
          <input type="hidden" name="token" value={token} />
          <Field label="E-mail">
            <input value={email} disabled readOnly className={inputClassName} />
          </Field>
          <Field label="Senha">
            <input name="password" type="password" autoComplete="current-password" required className={inputClassName} />
          </Field>
          <button type="submit" disabled={isSigningIn} className={`mt-1 ${primaryButtonClassName}`}>
            {isSigningIn ? 'Entrando…' : 'Entrar e continuar'}
          </button>
          {!hasAccount && (
            <button type="button" onClick={() => setMode('sign-up')} className="text-sm font-semibold text-accent hover:underline">
              Ainda não tem conta? Criar
            </button>
          )}
        </form>
      )}
    </div>
  );
}

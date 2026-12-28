'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ResendConfirmation } from '@/components/resend-confirmation';
import { ErrorAlert, GoogleIcon, inputClassName, primaryButtonClassName, SuccessAlert } from '@/components/ui';
import { signInWithEmail, signInWithGoogle, type SignInState } from './actions';

export function SignInForm() {
  const searchParams = useSearchParams();
  const next = searchParams.get('next') ?? '/';
  const externalError = searchParams.get('error');
  const [state, signIn, isPending] = useActionState<SignInState, FormData>(signInWithEmail, {});
  const error = state.error ?? externalError;
  const accountDeleted = searchParams.get('deleted') === '1';

  return (
    <div className="flex flex-col gap-4">
      {accountDeleted && !error && <SuccessAlert>Sua conta foi apagada.</SuccessAlert>}
      {error && (
        <ErrorAlert>{error}</ErrorAlert>
      )}
      {state.needsConfirmation && state.email && (
        <ResendConfirmation key={state.email} email={state.email} next={next} justSent={false} />
      )}

      <form action={signInWithGoogle}>
        <input type="hidden" name="next" value={next} />
        <button
          type="submit"
          className="flex h-12 w-full items-center justify-center gap-2.5 rounded-xl border border-field bg-white text-[15px] font-semibold text-ink hover:bg-line-soft"
        >
          <GoogleIcon />
          Continuar com Google
        </button>
      </form>

      <div className="flex items-center gap-3 text-xs text-muted">
        <span className="h-px flex-1 bg-line" />
        ou com e-mail
        <span className="h-px flex-1 bg-line" />
      </div>

      <form action={signIn} className="flex flex-col gap-3.5">
        <input type="hidden" name="next" value={next} />
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-semibold">E-mail</span>
          <input name="email" type="email" autoComplete="email" required defaultValue={state.email} className={inputClassName} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-semibold">Senha</span>
          <input name="password" type="password" autoComplete="current-password" required className={inputClassName} />
        </label>
        <button
          type="submit"
          disabled={isPending}
          className={`mt-1 ${primaryButtonClassName}`}
        >
          {isPending ? 'Entrando…' : 'Entrar'}
        </button>
      </form>

      <p className="text-center text-sm text-muted">
        Ainda não tem conta?{' '}
        <Link href={next === '/' ? '/sign-up' : `/sign-up?next=${encodeURIComponent(next)}`} className="font-semibold text-accent hover:underline">
          Criar conta
        </Link>
      </p>
    </div>
  );
}

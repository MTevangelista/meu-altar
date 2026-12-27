'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { useSearchParams } from 'next/navigation';
import { signInWithGoogle } from '@/app/login/actions';
import {
  ErrorAlert,
  Field,
  GoogleIcon,
  inputClassName,
  primaryButtonClassName,
  secondaryButtonClassName,
  SuccessAlert,
} from '@/components/ui';
import type { SignUpResult } from '@/lib/sign-up';
import { signUp } from './actions';

export function SignUpForm() {
  const next = useSearchParams().get('next') ?? '/';
  const [state, create, isPending] = useActionState<SignUpResult, FormData>(signUp, {});

  if (state.confirmationSentTo) {
    return (
      <SuccessAlert>
        <p className="font-semibold">Falta só confirmar o e-mail.</p>
        <p className="mt-1">
          Enviamos um link para {state.confirmationSentTo}. Abra o link para continuar. Se não chegar, veja o spam ou, se
          você já tem conta, entre com a sua senha.
        </p>
        <Link href="/login" className="mt-2 inline-block font-semibold underline">
          Ir para Entrar
        </Link>
      </SuccessAlert>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {state.error && <ErrorAlert>{state.error}</ErrorAlert>}

      <form action={signInWithGoogle}>
        <input type="hidden" name="next" value={next} />
        <button type="submit" className={`${secondaryButtonClassName} gap-2.5`}>
          <GoogleIcon />
          Continuar com Google
        </button>
      </form>

      <div className="flex items-center gap-3 text-xs text-muted">
        <span className="h-px flex-1 bg-line" />
        ou com e-mail
        <span className="h-px flex-1 bg-line" />
      </div>

      <form action={create} className="flex flex-col gap-3.5">
        <input type="hidden" name="next" value={next} />
        <Field label="Nome completo">
          <input name="name" autoComplete="name" required defaultValue={state.name} className={inputClassName} />
        </Field>
        <Field label="E-mail" hint="Se você foi convidado, use o e-mail que recebeu o convite.">
          <input name="email" type="email" autoComplete="email" required defaultValue={state.email} className={inputClassName} />
        </Field>
        <Field label="Senha" hint="Pelo menos 8 caracteres.">
          <input name="password" type="password" autoComplete="new-password" minLength={8} required className={inputClassName} />
        </Field>
        <button type="submit" disabled={isPending} className={`mt-1 ${primaryButtonClassName}`}>
          {isPending ? 'Criando conta…' : 'Criar conta'}
        </button>
      </form>

      <p className="text-center text-sm text-muted">
        Já tem conta?{' '}
        <Link href={next === '/' ? '/login' : `/login?next=${encodeURIComponent(next)}`} className="font-semibold text-accent">
          Entrar
        </Link>
      </p>
    </div>
  );
}

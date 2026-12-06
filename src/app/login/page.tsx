import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SignInForm } from './sign-in-form';

export const metadata: Metadata = { title: 'Entrar' };

export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-8 px-5 py-10">
      <header className="flex flex-col gap-2">
        <span className="text-xs font-bold uppercase tracking-[0.08em] text-accent">Meu Altar</span>
        <h1 className="text-2xl font-bold">Entrar</h1>
        <p className="text-sm leading-relaxed text-muted">
          Escalas dos servidores do altar da sua paróquia. O cadastro é feito pelo convite que chega no seu e-mail.
        </p>
      </header>
      <Suspense>
        <SignInForm />
      </Suspense>
    </main>
  );
}

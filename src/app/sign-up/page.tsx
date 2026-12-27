import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SignUpForm } from './sign-up-form';

export const metadata: Metadata = { title: 'Criar conta' };

export default function SignUpPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-8 px-5 py-10">
      <header className="flex flex-col gap-2">
        <span className="text-xs font-bold uppercase tracking-[0.08em] text-accent">Meu Altar</span>
        <h1 className="text-2xl font-bold">Criar conta</h1>
        <p className="text-sm leading-relaxed text-muted">
          Depois você escolhe: criar a sua paróquia ou entrar numa que convidou você.
        </p>
      </header>
      <Suspense>
        <SignUpForm />
      </Suspense>
    </main>
  );
}

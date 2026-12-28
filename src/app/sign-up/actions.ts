'use server';

import { safePath } from '@/lib/safe-path';
import { resendConfirmationEmail, signUpWithEmail, type ResendResult, type SignUpResult } from '@/lib/sign-up';

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// Cadastro aberto (RF-04): depois da conta criada, a tela inicial pergunta como a pessoa vai usar o app.
export async function signUp(_previous: SignUpResult, formData: FormData): Promise<SignUpResult> {
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  const name = String(formData.get('name') ?? '').trim();
  if (!EMAIL_PATTERN.test(email)) return { error: 'Informe um e-mail válido.', name, email };
  return signUpWithEmail({
    email,
    name,
    password: String(formData.get('password') ?? ''),
    next: safePath(String(formData.get('next') ?? '')),
  });
}

export async function resendConfirmation(email: string, next: string): Promise<ResendResult> {
  const address = String(email).trim().toLowerCase();
  if (!EMAIL_PATTERN.test(address)) return { error: 'Informe um e-mail válido.', waitSeconds: 0 };
  return resendConfirmationEmail(address, safePath(String(next)));
}

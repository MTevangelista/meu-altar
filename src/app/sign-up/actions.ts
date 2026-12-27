'use server';

import { safePath } from '@/lib/safe-path';
import { signUpWithEmail, type SignUpResult } from '@/lib/sign-up';

// Cadastro aberto (RF-04): depois da conta criada, a tela inicial pergunta como a pessoa vai usar o app.
export async function signUp(_previous: SignUpResult, formData: FormData): Promise<SignUpResult> {
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  const name = String(formData.get('name') ?? '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: 'Informe um e-mail válido.', name, email };
  return signUpWithEmail({
    email,
    name,
    password: String(formData.get('password') ?? ''),
    next: safePath(String(formData.get('next') ?? '')),
  });
}

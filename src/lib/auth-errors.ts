// Traduz as mensagens do Supabase Auth para o usuário.
export function translateAuthError(message: string): string {
  if (/invalid login credentials/i.test(message)) return 'E-mail ou senha incorretos.';
  if (/email not confirmed/i.test(message)) return 'Confirme o e-mail pelo link que enviamos antes de entrar.';
  if (/already registered|already been registered/i.test(message)) return 'Esse e-mail já tem conta. Entre com a sua senha.';
  if (/password should be|weak password|at least/i.test(message)) return 'A senha precisa ter pelo menos 8 caracteres.';
  if (/rate limit/i.test(message)) return 'Muitas tentativas. Espere um pouco e tente de novo.';
  // Mensagem do hook "before user created" (cadastro sem convite), já em português.
  if (/convite/i.test(message)) return message;
  return 'Não foi possível entrar. Tente de novo.';
}

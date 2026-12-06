import 'server-only';
import { headers } from 'next/headers';

// Endereço público do site, para links em e-mails e retornos de login.
// Em produção vem de NEXT_PUBLIC_SITE_URL; no desenvolvimento, do cabeçalho "origin" da requisição.
export async function getSiteUrl(): Promise<string> {
  const fromEnv = process.env.NEXT_PUBLIC_SITE_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, '');
  const origin = (await headers()).get('origin');
  return origin ?? 'http://localhost:3000';
}

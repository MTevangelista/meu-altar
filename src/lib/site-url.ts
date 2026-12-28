import 'server-only';
import { headers } from 'next/headers';

// Endereço público do site, para links em e-mails e retornos de login.
// Em produção vem de NEXT_PUBLIC_SITE_URL; no desenvolvimento, do cabeçalho "origin" da requisição
// (ou do "host", em navegações GET, que não mandam "origin").
export async function getSiteUrl(): Promise<string> {
  const fromEnv = process.env.NEXT_PUBLIC_SITE_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, '');
  const requestHeaders = await headers();
  const origin = requestHeaders.get('origin');
  if (origin) return origin;
  const host = requestHeaders.get('x-forwarded-host') ?? requestHeaders.get('host');
  const protocol = requestHeaders.get('x-forwarded-proto') ?? 'http';
  return host ? `${protocol}://${host}` : 'http://localhost:3000';
}

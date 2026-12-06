import { NextResponse, type NextRequest } from 'next/server';
import { safePath } from '@/lib/safe-path';
import { createServerSupabaseClient } from '@/lib/supabase/server';

// Volta do login com Google (e dos links de e-mail do Supabase): troca o código pela sessão.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get('code');
  const next = safePath(searchParams.get('next'));

  if (code) {
    const supabase = await createServerSupabaseClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  // O Supabase manda o motivo quando o hook recusa o cadastro (ex.: sem convite).
  const reason = searchParams.get('error_description') ?? 'Não foi possível entrar. Tente de novo.';
  const url = new URL('/login', origin);
  url.searchParams.set('error', reason);
  return NextResponse.redirect(url);
}

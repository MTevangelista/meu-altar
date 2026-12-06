// Só aceita caminhos internos ("/algo"), para o parâmetro "next" não virar um redirecionamento aberto.
export function safePath(path: string | null | undefined): string {
  if (!path || !path.startsWith('/') || path.startsWith('//') || path.includes('\\')) {
    return '/';
  }
  return path;
}

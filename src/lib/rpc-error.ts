// Mensagem para o usuário a partir do erro de uma RPC. As funções do banco usam "raise exception"
// (código P0001) com o texto já em português; qualquer outro erro vira uma mensagem genérica.
export function rpcErrorMessage(error: { code?: string; message: string }, fallback = 'Não foi possível salvar. Tente de novo.'): string {
  if (error.code === 'P0001') return error.message;
  console.error('Erro na RPC', error);
  return fallback;
}

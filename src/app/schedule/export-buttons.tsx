'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ErrorAlert, secondaryButtonClassName, sectionTitleClassName } from '@/components/ui';

type Format = 'pdf' | 'image';
type State =
  | { status: 'idle' }
  | { status: 'loading'; format: Format; label: string }
  // Pronto, mas o navegador só deixa compartilhar a partir de um toque novo.
  | { status: 'ready'; files: File[] }
  | { status: 'error'; message: string };

const FALLBACK_ERROR = 'Não foi possível gerar o arquivo. Confira a internet e tente de novo.';

// Baixa um arquivo gerado no servidor; a resposta de erro traz a mensagem para mostrar.
async function fetchFile(url: string, type: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok || !response.headers.get('content-type')?.startsWith(type)) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error ?? FALLBACK_ERROR);
  }
  const name = /filename="([^"]+)"/.exec(response.headers.get('content-disposition') ?? '')?.[1] ?? 'escala';
  return {
    file: new File([await response.blob()], name, { type }),
    pages: Number(response.headers.get('x-page-count') ?? 1),
  };
}

// Só no celular: no computador, baixar é o que se espera, mesmo que o navegador saiba compartilhar.
function canShare(files: File[]) {
  return window.matchMedia('(pointer: coarse)').matches && Boolean(navigator.canShare?.({ files }));
}

async function download(files: File[]) {
  for (const file of files) {
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    // Alguns navegadores descartam downloads pedidos no mesmo instante.
    if (files.length > 1) await new Promise((resolve) => setTimeout(resolve, 300));
  }
}

// PDF e imagem do mês publicado, para mandar no grupo (RF-89, RF-100). "query" são os filtros da tela que o
// arquivo respeita: paróquia, pastoral, mês e comunidade.
export function ExportButtons({ query }: { query: string }) {
  const [state, setState] = useState<State>({ status: 'idle' });
  const request = useRef<AbortController | null>(null);

  // Outro mês ou filtro: o que estava pronto não vale mais.
  const [shownQuery, setShownQuery] = useState(query);
  if (shownQuery !== query) {
    setShownQuery(query);
    setState({ status: 'idle' });
  }
  useEffect(() => () => request.current?.abort(), [query]);
  // A navegação guarda o estado da tela: um erro ou arquivo antigo não reaparece na volta.
  useLayoutEffect(
    () => () => {
      request.current?.abort();
      setState({ status: 'idle' });
    },
    [],
  );

  async function share(files: File[]) {
    try {
      await navigator.share({ files });
      setState({ status: 'idle' });
    } catch (error) {
      const reason = error instanceof DOMException ? error.name : '';
      // Fechou a folha de compartilhamento, ou a geração demorou e o toque "venceu": os arquivos ficam à mão.
      if (reason === 'AbortError' || reason === 'NotAllowedError') setState({ status: 'ready', files });
      else {
        await download(files);
        setState({ status: 'idle' });
      }
    }
  }

  async function generate(format: Format) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const label = format === 'pdf' ? 'Gerando o PDF…' : 'Gerando a imagem…';
    setState({ status: 'loading', format, label });

    try {
      let files: File[];
      if (format === 'pdf') {
        files = [(await fetchFile(`/api/schedule/pdf?${query}`, 'application/pdf', controller.signal)).file];
      } else {
        const url = (page: number) => `/api/schedule/image?${query}&page=${page}`;
        const first = await fetchFile(url(1), 'image/png', controller.signal);
        files = [first.file];
        for (let page = 2; page <= first.pages; page += 1) {
          setState({ status: 'loading', format, label: `Gerando imagem ${page} de ${first.pages}…` });
          files.push((await fetchFile(url(page), 'image/png', controller.signal)).file);
        }
      }
      if (controller.signal.aborted) return;
      if (canShare(files)) await share(files);
      else {
        await download(files);
        setState({ status: 'idle' });
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      // Erro de rede do navegador vem em inglês.
      const message = error instanceof Error && !(error instanceof TypeError) ? error.message : FALLBACK_ERROR;
      setState({ status: 'error', message });
    }
  }

  const loading = state.status === 'loading';

  return (
    <section aria-labelledby="export-title" className="flex flex-col gap-2">
      <h2 id="export-title" className={sectionTitleClassName}>
        MANDAR NO GRUPO
      </h2>
      {state.status === 'error' && <ErrorAlert>{state.message}</ErrorAlert>}
      <div className="grid grid-cols-2 gap-3">
        <button type="button" disabled={loading} onClick={() => generate('image')} className={secondaryButtonClassName}>
          Imagem
        </button>
        <button type="button" disabled={loading} onClick={() => generate('pdf')} className={secondaryButtonClassName}>
          PDF
        </button>
      </div>
      <p role="status" className="text-xs text-muted empty:hidden">
        {loading ? state.label : ''}
      </p>
      {state.status === 'ready' && (
        <div className="flex gap-3">
          <button type="button" onClick={() => share(state.files)} className={secondaryButtonClassName}>
            {state.files.length > 1 ? `Compartilhar ${state.files.length} imagens` : 'Compartilhar'}
          </button>
          <button type="button" onClick={() => download(state.files)} className={secondaryButtonClassName}>
            Baixar
          </button>
        </div>
      )}
    </section>
  );
}

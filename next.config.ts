import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  logging: {
    // O endereço do link de calendário leva o token: não aparece no terminal do "next dev".
    incomingRequests: { ignore: [/\/api\/calendar\/feed\//] },
  },
  // O pdfkit lê arquivos dele em tempo de execução: fica fora do empacotamento.
  serverExternalPackages: ["pdfkit"],
  // Fontes lidas do disco ao gerar o PDF e a imagem da escala.
  outputFileTracingIncludes: {
    "/api/schedule/*": ["./src/assets/fonts/*.ttf"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

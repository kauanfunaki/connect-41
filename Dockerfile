# Connect 41 — imagem de produção (Next.js standalone) para EasyPanel
# syntax=docker/dockerfile:1

FROM node:26-slim AS base
# openssl é exigido pelo Prisma (engine) em runtime e build.
# O upgrade traz as correções de segurança do Debian que a imagem node:22-slim
# ainda não incorporou (pam, zlib, zstd no Trivy de 04/12/2026, MEL-1032).
RUN apt-get update && apt-get upgrade -y --no-install-recommends \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# --- Assinador do Connect (FUN-1353) ---
# O programa do Windows que assina e envia ao eSocial com o certificado do
# CertDigital (ferramentas/assinador). A pessoa do DP baixa o exe pelo Connect
# (/api/dp/assinador) e ele se instala sozinho; por isso cada deploy compila o
# exe da mesma versão do código. Só a pasta do Assinador entra aqui, para o
# cache não quebrar a cada mudança no Connect. Sai um exe único, com o .NET
# dentro (win-x64, self-contained), que o runner copia para /app/ferramentas.
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS assinador
WORKDIR /src
COPY ferramentas/assinador ./ferramentas/assinador
# EnableWindowsTargeting: o projeto é net10.0-windows e o SDK roda em Linux.
RUN dotnet publish ferramentas/assinador/Assinador/Assinador.csproj -c Release -r win-x64 \
    --self-contained true -p:PublishSingleFile=true -p:EnableWindowsTargeting=true -o /out

# --- dependências ---
FROM base AS deps
COPY package.json package-lock.json* ./
RUN npm ci

# --- build ---
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# Heap do build: desde os merges de 12/11/2026 o `next build` passa dos ~4 GB
# padrão do Node e o worker morre com SIGABRT ("JavaScript heap out of memory").
# O CI já subiu para 8 GB no mesmo dia (.github/workflows/ci.yml). Só no estágio
# de build: o runtime não herda esta variável.
ENV NODE_OPTIONS=--max-old-space-size=6144
# "build" roda `prisma generate && next build` (ver package.json)
# NEXT_DEPLOYMENT_ID muda a cada build: a aba aberta durante um deploy compara o
# próprio ID com o do servidor (header x-deployment-id) e recarrega inteira, em vez
# de postar uma Server Action que o build novo não conhece ("Failed to find Server
# Action"). Se o EasyPanel passar GIT_SHA como build arg, usa o commit — rastreável.
ARG GIT_SHA
RUN NEXT_DEPLOYMENT_ID="${GIT_SHA:-$(date +%s)}" npm run build

# --- runtime ---
FROM base AS runner
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
RUN groupadd --system --gid 1001 nodejs \
  && useradd --system --uid 1001 --gid nodejs nextjs
# O servidor standalone roda só com o node: o npm, o npx e o corepack que vêm na
# imagem não são usados em produção e traziam 45 dos alertas do Trivy (MEL-1032).
# As migrations rodam de fora do container (npx prisma migrate deploy no terminal).
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
  /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack

# saída standalone: server.js + node_modules mínimos
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

# A migração dos Arquivos para o bucket R2 (MIG-1120, docs/ARQUIVOS-NO-R2.md)
# roda aqui dentro, com `node scripts/arquivos-para-o-r2.mjs --previa`: o volume
# de storage/ só existe no container. JavaScript puro. O standalone não traz o
# pacote mariadb (vai embutido nos chunks do servidor), então ele e o que ele
# usa em tempo de execução vão para scripts/node_modules, só para o script:
# denque, iconv-lite (com safer-buffer) e o lru-cache que já vem dentro dele.
COPY --from=builder --chown=nextjs:nodejs /app/scripts/arquivos-para-o-r2.mjs ./scripts/arquivos-para-o-r2.mjs
COPY --from=builder --chown=nextjs:nodejs /app/src/lib/arquivos/s3.mjs /app/src/lib/arquivos/migrarParaOBucket.mjs ./src/lib/arquivos/
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/mariadb ./scripts/node_modules/mariadb
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/denque ./scripts/node_modules/denque
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/iconv-lite ./scripts/node_modules/iconv-lite
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/safer-buffer ./scripts/node_modules/safer-buffer

# O exe do Assinador do Connect para download (FUN-1353, src/app/api/dp/assinador).
COPY --from=assinador --chown=nextjs:nodejs /out/AssinadorDoConnect.exe ./ferramentas/AssinadorDoConnect.exe

# storage/ e public/uploads/ não existem no build (são estado de runtime,
# criados sob demanda pelos uploads: avatares, logos, documentos) — precisam
# já nascer com dono nextjs, senão o primeiro mkdir em runtime falha com EACCES
# (/app é root:root por padrão via WORKDIR). Se o EasyPanel montar um volume
# persistente num desses caminhos, o Docker copia o conteúdo desta camada (já
# com o dono certo) pro volume na primeira inicialização.
RUN mkdir -p /app/storage /app/public/uploads && chown -R nextjs:nodejs /app/storage /app/public/uploads

USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]

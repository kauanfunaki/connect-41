# Verificação automática das telas

O que o CI confere sozinho sobre acessibilidade, boas práticas e telas, além do
teste-guarda do design system (`docs/DESIGN-SYSTEM.md`, seção 5). Escrito em
04/12/2026, na mesma linha da rodada de segurança do CI (MEL-1029, MEL-1030).

As ferramentas moram em `e2e/`, com `package.json` e `package-lock.json`
próprios: o `npm ci` do job "verificar" não as baixa. O `tsconfig.json` da raiz
deixa a pasta de fora; o Playwright transpila os `.ts` dela sozinho.

## Telas públicas — Lighthouse e axe (MEL-1041)

Workflow `.github/workflows/lighthouse.yml` ("Telas públicas (Lighthouse e
axe)"), à parte do "CI Connect". Em todo PR que muda código, e no push para a
main:

1. `npm run build` e o servidor do standalone no próprio runner, **sem banco**
   (a `DATABASE_URL` descartável do `ci.yml` aponta para uma porta vazia);
2. **Lighthouse CI** (`@lhci/cli`) em cada tela de `e2e/telasPublicas.json`,
   com a emulação de celular do Lighthouse; limite de **90** em acessibilidade e
   boas práticas;
3. **axe-core** (`@axe-core/playwright`) nas mesmas telas, no celular (Pixel 7)
   e no computador (1366 px), com as regras WCAG 2.1 A/AA e as boas práticas do
   axe;
4. o resumo vai para a página do job e os relatórios (HTML do Lighthouse, JSON
   do axe) para o artefato `verificacao-telas-publicas`, por 14 dias.

**Nesta etapa nada barra o PR**: abaixo de 90 o Lighthouse só avisa, e a
violação do axe só é registrada. O que falha o job é a tela não abrir — a lista
está errada ou a tela passou a depender do banco. Para o axe barrar as violações
graves e críticas, basta `AXE_BARRA: "1"` no workflow; para o Lighthouse, trocar
`"warn"` por `"error"` no `e2e/lighthouserc.cjs`.

### As telas

São as que abrem sem login e sem banco (conferido em 04/12 com o servidor
ligado a uma porta vazia): `/login`, `/login/esqueci-senha`,
`/login/redefinir-senha` (o estado "link inválido"), `/portal/login`,
`/portal/privacidade`, `/portal/quero-ser-cliente`, `/carreiras` e `/sobre`.
Ficam de fora as que precisam do banco para existir: a vaga e o portal de cada
escritório (`/carreiras/[slug]…`), a admissão, o teste comportamental e o pedido
sem login — essas entram com o banco de dados de teste.

Tela pública nova entra em `e2e/telasPublicas.json`.

### Rodar na máquina

Com o Connect no ar em `http://localhost:3100` (o standalone, como em
`scripts/local/README.md`):

```powershell
cd e2e
npm ci
$env:BASE_URL='http://localhost:3100'
$env:CHROME_PATH=(node -e "console.log(require('@playwright/test').chromium.executablePath())")
npx lhci autorun --config=./lighthouserc.cjs
npx playwright test -c playwright.publicas.config.ts
node resumo.mjs
```

### Notas de 04/12/2026 (na máquina; no runner, acessibilidade, boas práticas e desempenho deram 100 nas 8)

| Tela | Acessibilidade | Boas práticas | Desempenho | SEO |
|---|---|---|---|---|
| /login | 100 | 100 | 100 | 92 |
| /login/esqueci-senha | 100 | 100 | 90 | 92 |
| /login/redefinir-senha | 100 | 100 | 90 | 92 |
| /portal/login | 100 | 100 | 100 | 92 |
| /portal/privacidade | 95 | 100 | 95 | 91 |
| /portal/quero-ser-cliente | 100 | 100 | 100 | 92 |
| /carreiras | 100 | 100 | 100 | 54 |
| /sobre | 100 | 100 | 89 | 92 |

axe: nenhuma violação nas 8 telas, no celular e no computador.

O que o Lighthouse apontou, e fica registrado aqui em vez de corrigido neste PR:

- **`/robots.txt` não existe**: o proxy o manda para o login, e o Lighthouse lê
  HTML no lugar do arquivo (é o que tira os 8 pontos de SEO de todas as telas).
  **Corrigido no BUG-1168** (07/12/2026): `src/app/robots.ts` barra tudo e libera
  só as telas públicas (lista em `src/lib/site/robots.ts`), e o proxy deixa
  `/robots.txt` passar sem sessão. No endereço do 41 Carreiras continua o do
  portal de vagas.
- **`/portal/privacidade`**: os links do texto se distinguem só pela cor
  (`link-in-text-block`) — 95 em acessibilidade na máquina (Windows). No runner
  do CI a mesma tela deu 100: a regra mede o contraste entre o link e o texto em
  volta, e a fonte desenhada muda de um sistema para o outro. Vale conferir à mão.
- **`/carreiras`**: `noindex` de propósito (`src/app/carreiras/page.tsx`); o
  SEO 54 é isso, não defeito.

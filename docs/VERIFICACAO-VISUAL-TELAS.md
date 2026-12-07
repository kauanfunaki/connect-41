# Verificação das telas com login (Playwright)

As telas principais do Connect, com login e banco com dados, fotografadas em
**375, 768, 1366 e 1920 px** a cada PR. Escrito em 04/12/2026 (Controle interno
MEL-1044). As telas públicas, sem banco, estão em
[VERIFICACAO-VISUAL.md](./VERIFICACAO-VISUAL.md).

## O que roda

Workflow `.github/workflows/telas.yml` ("Telas com login (Playwright)"), à parte
do "CI Connect":

1. um **MySQL 8.0** de serviço no job, com o banco `connect41_verificacao`;
2. o **schema** pelo `prisma/schema.prisma` (`prisma migrate diff --from-empty
   --to-schema`, aplicado pelo cliente `mysql`) — como o
   `scripts/local/recriar-banco.mjs`. Nunca `db push`. Não precisa de migration;
3. o **seed** `scripts/e2e/seed.ts`: dois escritórios fictícios (Alfa e Beta),
   as contas de `e2e/perfis.json` e os dados de exemplo de
   `scripts/dados-de-exemplo/gerador.ts` (equipe, seis empresas, DP, Societário
   com os modelos de processo, Recrutamento, quadros, transferências,
   solicitações, Valora). Tudo inventado, e-mails `@exemplo.invalido`;
4. o **standalone** no ar e o **Playwright** (`e2e/playwright.telas.config.ts`):
   - o projeto `login` entra pela tela de login com cada perfil e grava a sessão
     em `e2e/.auth/<perfil>.json`;
   - cada tela de `e2e/telas/lista.ts`, em cada largura: abre sem cair no login
     nem em erro; confere se **algo vaza na horizontal** (a página não pode rolar
     de lado — a tabela pode, dentro do casco); roda o **axe** em 1366 px; e
     compara a **primeira dobra** com a imagem de referência.

O relógio fica parado em **01/12/2026 12:00** (horário de Brasília): o seed e o
servidor rodam sob `faketime`, e o navegador com `page.clock`. Sem isso, "hoje",
"há 3 dias" e o calendário mudariam a imagem todo dia.

A senha das contas de teste é gerada a cada execução (`openssl rand`): nenhuma
senha fica escrita no repositório.

## O que barra e o que só registra

| Verificação | Nesta etapa |
|---|---|
| A tela não abre, cai no login ou dá erro | **falha** |
| A primeira dobra mudou em relação à referência (mais de 1% dos pixels) | **falha** |
| Algo vaza na horizontal | registra (com `TELAS_BARRA=1`, falha) |
| axe em 1366 px | registra (com `AXE_BARRA=1`, as graves e críticas falham) |

O resumo (vazamento por largura, violações do axe, erro de JavaScript) vai para a
página do job; as imagens comparadas, as diferenças e os relatórios, para o
artefato `verificacao-telas`.

## As imagens de referência

Ficam em `e2e/telas/__telas__/linux/<tela>-<largura>.png` e **nascem no runner
Linux do GitHub**, nunca no Windows: fonte e sombra saem diferentes de um sistema
para o outro. Na máquina, o Playwright grava as dele em `__telas__/win32/`, que
o git ignora.

- **Tela ou largura nova** (sem referência): o teste grava a imagem e passa. Ela
  sai no artefato `verificacao-telas`, na pasta `e2e/telas/__telas__/linux/`:
  baixe e faça o commit no mesmo PR.
- **Mudança de tela de propósito**: o teste falha mostrando a diferença. Rode o
  workflow à mão (Actions › Telas com login › Run workflow, com "Regerar todas
  as imagens de referência") na branch do PR, baixe o artefato e faça o commit
  das imagens novas. Antes de pôr na main, as imagens novas passam pela revisão
  do PR como qualquer código.

## Rodar na máquina

No banco de verificação à parte (`connect41_verificacao`, no container
`connect41-local`; ver `scripts/local/README.md`), nunca no `connect41` local nem
na produção. O seed recusa outro banco.

```powershell
# 1. Banco vazio com o schema (sem DATABASE_URL: a guarda do prisma.config só aceita "connect41")
Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
npx prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script > $env:TEMP\schema.sql
#    crie o banco connect41_verificacao e aplique o schema.sql pelo mysql do container

# 2. Seed e servidor (o standalone do npm run build)
$env:E2E_SENHA = '<uma senha de teste, 12+ caracteres>'
$env:DATABASE_URL = 'mysql://<usuário>:<senha>@127.0.0.1:3307/connect41_verificacao?allowPublicKeyRetrieval=true'
cd e2e; npm ci; cd ..
e2e\node_modules\.bin\tsx scripts\e2e\seed.ts
#    suba o .next/standalone/server.js na porta 3100 com essa DATABASE_URL

# 3. Playwright
cd e2e
$env:BASE_URL = 'http://localhost:3100'
npx playwright test -c playwright.telas.config.ts
node resumoDasTelas.mjs

# 4. No fim, apague o banco connect41_verificacao
```

O login do Connect aceita 5 tentativas por e-mail a cada 15 minutos: rodando
várias vezes seguidas, o teste reaproveita a sessão dos últimos 10 minutos.

## Reaproveitar o seed e o login (TES-1028)

O seed e o login de teste são o pré-requisito da bateria de isolamento entre
escritórios:

- `e2e/perfis.json` — os dois escritórios e as contas (administrador, perfil só
  do DP e cliente do portal, em cada um);
- `e2e/.auth/seed.json` — gerado pelo seed: o `tenantId` e os ids de cada
  escritório (contas, empresas, pessoa, quadro, processo, vaga), para o teste do
  escritório A pedir o registro do B;
- `e2e/telas/entrar.ts` — `entrar(page, perfil)` grava a sessão;
  `arquivoDaSessao(perfil)` devolve o arquivo para o `storageState`;
  `seed()` lê os ids.

## O que a primeira rodada achou (04/12/2026)

Nada vaza na horizontal nas 22 telas, em nenhuma das quatro larguras. O axe, em
1366 px:

- **`color-contrast`** (21 telas): as iniciais do avatar no topo
  (`bg-brand-subtle text-brand`) ficam abaixo de 4,5:1. **Corrigido no #895**
  (token `--color-brand-fg` no `AvatarImage`).
- **`label-content-name-mismatch`** (21 telas): o botão do menu do usuário tem
  nome acessível diferente do nome que aparece nele; no quadro do Kanban, os
  avatares dos responsáveis também. **Corrigido no MEL-1083** (o nome do botão
  vem do texto à vista; as iniciais do avatar ficam fora do nome).
- **`label`** (Empresas e Pessoas): o checkbox de seleção da linha
  e o do cabeçalho não têm rótulo. **Corrigido no #895** (`aria-label`
  "Selecionar …").
- **`aria-required-children`** (Contas a pagar): um papel ARIA sem os filhos que ele exige.
  **Zerado** na rodada da main de 07/12/2026 (BUG-1168 conferiu).

Olhando as capturas (o que o teste de vazamento não pega, porque o corte fica
dentro de um cartão ou do casco, e não na página):

- **Ficha da empresa em 375 px**: a fileira de botões do cabeçalho não quebra
  linha, e o "Excluir" passa da borda do cartão e fica cortado. **Corrigido no
  #895** (as ações do `PageHeader` com `max-w-full`, num grupo `flex-wrap`).
- **Um quadro do Kanban em 768 px**: o texto do prazo ("No prazo", "Atrasada")
  fica por baixo do botão da linha, na coluna Prazo. **Corrigido no PR final da
  Sessão F** (05/12/2026, BUG-1076): a data e a situação quebram em duas linhas
  quando a coluna aperta.

Na máquina, com o relógio do navegador parado e o do servidor solto, o quadro do
Kanban acusou diferença de hidratação do React (erro #418). No runner, com os
dois relógios parados na mesma data, não aparece: era a data diferente entre o
servidor e o navegador, não defeito da tela.

Ficam registrados aqui e no PR; a correção é trabalho à parte. Em 07/12/2026
(BUG-1168) o resumo do axe da main dava 0 violação nas 22 telas: os seis achados
acima estão corrigidos.

## Pente fino de responsividade (MEL-1068)

Rodada à parte, à mão, para ler as telas e não para barrar PR (04/12/2026,
Ajustes Gerais 2, Sessão F). Actions › Telas com login › Run workflow, com
**"Pente fino de responsividade"** ligado (`gh workflow run telas.yml --ref
<branch> -f pente_fino=true`). Usa o mesmo banco, seed, login e relógio parado.

- **Quais telas**: as de `lista.ts` mais as de `e2e/telas/listaDoPenteFino.ts`
  — uma de cada módulo, as fichas (empresa, pessoa, processo, vaga), as janelas
  de criar das principais (abertas pelo botão, `abrir`), o perfil só do DP nas
  telas em que ele entra e o portal do cliente. Tela nova entra lá.
- **O que fotografa**: a página inteira (o `<main>` do casco sem a rolagem), em
  375, 768, 1366 e 1920 px, em `resultados/pente-fino/<largura>/<tela>.png` no
  artefato `verificacao-telas`. Com janela aberta, a primeira dobra.
- **O que confere sozinho** (`penteFino.spec.ts`, no JSON ao lado da foto e no
  resumo do job): a página **ou o `<main>`** rolando de lado (o teste das telas
  de sempre olha só a página, e no casco quem rola é o `<main>`); botão, campo ou
  texto saindo da borda da caixa em que está (cartão, casco, janela); botão
  coberto por outra coisa no ponto de clicar; texto por cima de botão; texto
  cortado com reticências sem dica; e, no portal, alvo de toque menor que 44 px.
  São pistas: o resultado se confere na foto.
- **O que não compara**: não há imagem de referência; nada falha por defeito
  (só tela que não abre).

O relatório de cada rodada (defeitos por tela, largura e gravidade, com a
captura) fica fora do repositório, na página publicada para o Kauan; os defeitos
viram itens no Controle interno, por área.

### A 2ª rodada: módulos ligados e empresa no foco (05/12/2026, MEL-1083)

Na 1ª rodada, 17 telas mostraram o "Não deu para abrir esta página" com status
200: é o `not-found` do casco, e a causa eram os **módulos com `defaultEnabled:
false`**, desligados no escritório de teste (DRE, Emitir NFS-e, Honorários,
Contratos, Documentos fiscais, Contábil Core, Revisão contábil, Calculadora,
Produtividade, Orquestrador, Chamados, Controle interno, Academia, DP 2,
Certidões, Certificados) — não erro do app. As telas do BPO só mostravam o
"Escolha uma empresa".

- **Como rodar**: `gh workflow run telas.yml --ref <branch> -f pente_fino=true
  -f rodada=2`. O seed recebe `E2E_PENTE_FINO=1` e liga o catálogo inteiro no
  **escritório Beta**; o Playwright roda só `TELAS_DA_RODADA_2`
  (`listaDoPenteFino.ts`), com o `beta-admin`.
- **Empresa no foco**: a tela com `foco: true` grava antes o cookie da faixa
  (`c41_foco`, "tenant.usuário.empresa", com a primeira empresa do escritório).
- **O que não muda**: o Alfa, as 22 imagens de referência e a bateria de
  isolamento entre escritórios. Sem `rodada=2`, o seed e o pente fino são os de
  antes.
- **Log do servidor**: no pente fino, o `servidor.log` inteiro vai para o
  artefato (`resultados/servidor.log`), porque o job não falha por tela que cai.
- **O que ainda falta**: o gerador de dados de exemplo não tem DRE, NFS-e,
  Contábil Core nem honorários; essas telas abrem vazias, e as tabelas e
  formulários com dado ainda não foram fotografados. A Auditoria continua só
  para SUPER_ADMIN.

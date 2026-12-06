# Isolamento entre escritórios (bateria TES-1028)

O Connect atende vários escritórios no mesmo banco, e o Prisma não filtra por
escritório sozinho: cada consulta precisa do `tenantId` de quem pede. Ferramenta
de varredura (CodeQL, Semgrep, ZAP) não pega o risco maior desse desenho — a pessoa
do escritório A trocar o id na URL, no corpo ou no argumento de uma Server Action e
ler ou gravar o que é do escritório B. A bateria de `src/lib/isolamento` faz essa
tentativa em tudo o que o código expõe.

## O que roda e onde

| Peça | Onde | Roda no |
|---|---|---|
| Inventário: toda rota (`route.ts`), Server Action e página com `[id]` | `inventario.ts`, `inventario.json`, `inventario.test.ts` | CI comum (sem banco) |
| Montagem das chamadas e oráculo (funções puras) | `chamadas.ts`, `oraculo.ts`, `chamadas.test.ts` | CI comum |
| A bateria com banco | `bateria.test.ts`, `banco.ts`, `fixture.ts`, `casos.ts` | workflow `isolamento.yml` |

### O inventário não deixa a bateria envelhecer

`inventario.test.ts` lê o código e compara com `inventario.json`. Rota, action ou
página nova que não está lá faz o teste falhar no CI comum. Para incluir:

```powershell
$env:ATUALIZAR_ISOLAMENTO=1; npx vitest run src/lib/isolamento/inventario.test.ts
```

A entrada nova nasce `"generico"`: a bateria monta a chamada sozinha. Confira no
diff. Se a action recebe o id de um jeito que os nomes não dizem (um campo
`tags` com ids de etiqueta, um objeto montado no cliente), escreva o caso em
`casos.ts` — ela vira `"explicito"`. Se não lida com registro de escritório nenhum,
troque por `"isento: <motivo>"`.

### A bateria com banco

Com a sessão do administrador do escritório A (e a do cliente do portal do A, nas
telas do portal), chama cada entrada do inventário:

- **com os ids do B** em tudo: caminho, consulta, corpo, FormData, argumentos;
- **na rodada mista**, com o registro "dono" do A (a pessoa, a lista, a competência)
  e as chaves do formulário do B (`companyId`, `cargoId`, `responsibleUserId`…) — o
  caso mais comum de vazamento que a bateria achou;
- **nos casos de `casos.ts`**, com o pedido exato.

O nome do parâmetro diz a tabela (`companyId` → empresa, `pessoaId` → pessoa); o
`id` genérico sai da pasta da tela (`/transferencias` → transferência). Sem palpite,
a entrada roda uma vez para cada tabela principal.

Duas coisas reprovam:

- **Escrita no B.** Gatilhos em todas as tabelas recusam INSERT, UPDATE e DELETE em
  linha do B — ou que aponte para uma, por chave estrangeira ou por coluna `…Id` sem
  chave (o `entityId` do documento) — e anotam a tentativa. O B fica intacto para os
  casos seguintes.
- **Leitura do B.** Os textos principais do B levam o marcador `ZZBETAZZ`; resposta do
  A com o marcador, ou com qualquer id do B que não foi o pedido, é vazamento.
  Resposta é o valor da action, o corpo e os cabeçalhos da rota (download incluso: os
  arquivos de teste do B levam o marcador) e a árvore da página.

Depois, o perfil só do DP no próprio escritório: escrita em linha de outro setor
(tabelas com `sectorCode`) reprova; leitura de texto de outro setor só entra no
relatório, como aviso — há telas que o DP vê por regra (transferências que chegam
nele, por exemplo).

O relatório sai em `.local/isolamento/relatorio.json`; `node src/lib/isolamento/resumo.mjs`
o resume em Markdown (é o que vai para o resumo do job no GitHub).

### O id do outro chegou ao banco? (TES-1117, 05/12/2026)

Uma entrada só prova alguma coisa quando o id do B chega a uma consulta. Se ela
para antes (validação, permissão, módulo desligado, nome de campo que o genérico
não acertou), passa sem ter sido testada. Por isso a bateria troca o cliente do
Prisma dos módulos por um que anota, a cada operação, se os argumentos mencionam
algum id do B que foi pedido (`alcance.ts`). O relatório traz `naoAlcancou`: as
entradas que receberam id do B e nunca o levaram ao banco. Por enquanto é
informativo (não reprova); o resumo do job lista as entradas.

O que fazer com uma entrada da lista: ler o código e
- escrever o caso em `casos.ts` com o pedido que a tela manda, quando o id chega
  por outro caminho (objeto montado no cliente, nome de campo que não parece id,
  registro achado por CNPJ, nome de arquivo, slug ou token);
- trocar por `"revisado: <motivo>"`, quando o genérico já a cobre e o id não chega
  ao banco por um motivo conhecido e seguro (a empresa é conferida na lista de
  empresas da sessão, em memória; a rota recusa a sessão sem o token de serviço).
  Ela continua na bateria e sai da lista;
- ou trocar por `"isento: <motivo>"`, quando a entrada não lida com registro de
  escritório nenhum (sai da bateria).

Duas mudanças vieram com isso:
- **Todo módulo ligado nos dois escritórios** (`ligarTodosOsModulos`, em
  `fixture.ts`), a cada rodada. O seed liga só os módulos padrão; com o módulo
  desligado, `podeNoModulo` recusava antes de qualquer consulta, e o DP 2 e o
  Contábil Core inteiros passavam sem teste. Com eles ligados, a lista caiu de 800
  para 561 e apareceu o BUG-1119.
- **Parâmetro com nome de id tipado como `unknown`** (action que valida com zod,
  como `salvarContaAction(empresaId: unknown, …)`) recebe o id, e não mais um
  objeto.

### As rotas das integrações, com o token do A (TES-1117, 06/12/2026)

A API v1 e o MCP se autenticam pelo token pessoal (`c41_…`); os robôs e as
automações, pela credencial do Ops (`ops_…`). Sem token, a rota recusa antes de
ler qualquer coisa e a entrada passava sem teste. `credenciaisDeServico`
(`fixture.ts`) cria nos dois escritórios um token pessoal do administrador, a
credencial do Ops, a automação `bateria_isolamento` e a do robô de Contratos, uma
tarefa de robô com pedido de ajuda, uma varredura em andamento e um site, um app e
uma chave do Ops Center. Os tokens são derivados do id do escritório e só existem
no banco da bateria.

Na rodada do administrador, a rota em `api/v1` ou `api/mcp` recebe o token pessoal
do A, e a rota em `api/ops`, `api/audit/robot` ou `api/robo` recebe a credencial
do Ops do A; a automação do caminho (`[slug]`) é a do próprio A. Os casos de
`casos.ts` recebem os mesmos tokens no terceiro argumento (`ContextoDoCaso`).

Quando o caso manda o pedido certo e mesmo assim o id do B não chega ao banco
porque a conferência é em memória (o responsável procurado na lista dos
responsáveis do escritório), ele leva `semAlcance: "<motivo>"`: continua valendo
para a escrita e sai da lista.

O agendador (`api/cron`) usa o `CRON_SERVICE_TOKEN`, que é da infraestrutura e
não de um escritório: as rotas dele percorrem todos os escritórios por desenho e
ficam como `revisado`.

## Rodar na máquina

Num MySQL local só da bateria — os gatilhos mudam o banco, e o `connect41_verificacao`
do container `connect41-local` pode estar em uso por outra verificação (as telas do
Playwright). Um container próprio, com o mesmo nome de banco:

```powershell
docker run -d --name connect41-isolamento -e MYSQL_ROOT_PASSWORD=<senha local> -e MYSQL_DATABASE=connect41_verificacao -p 127.0.0.1:3308:3306 mysql:8.0 --character-set-server=utf8mb4 --collation-server=utf8mb4_unicode_ci
```

```powershell
Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
npx prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script > $env:TEMP\schema.sql
```

Aplique o `schema.sql` pelo `mysql` do container, com `SET FOREIGN_KEY_CHECKS=0;` na
frente (sem isso cada chave estrangeira copia a tabela e leva 20 minutos). Depois:

```powershell
$env:E2E_SENHA = '<uma senha de teste, 12+ caracteres>'
$env:DATABASE_URL = 'mysql://root:<senha local>@127.0.0.1:3308/connect41_verificacao?allowPublicKeyRetrieval=true'
$env:ISOLAMENTO_DATABASE_URL = $env:DATABASE_URL
e2e\node_modules\.bin\tsx scripts\e2e\seed.ts
npx vitest run src/lib/isolamento/bateria.test.ts
node src/lib/isolamento/resumo.mjs
```

`$env:ISOLAMENTO_SO = 'kanban|pessoas/actions.ts'` roda só as entradas cuja chave
contém um dos trechos. O preparo (extras, marcadores, dono) roda uma vez por banco;
os gatilhos são refeitos a cada rodada. No fim, apague o container.

A conta precisa poder criar gatilho (a root do container serve).

## O que a primeira rodada achou (04/12/2026)

Os vazamentos foram todos do mesmo tipo: **chave vinda do pedido gravada sem
conferir o escritório**. O A não lia nem alterava o registro do B pelo id dele — a
leitura e a gravação diretas filtram por `tenantId` —, mas conseguia gravar no
registro dele uma referência ao cadastro do B (empresa, cargo, pessoa, usuário,
etiqueta, coluna do quadro), e a tela do A passava a mostrar o nome do B pelo join.
Um caso gravava no B: desativar usuários em massa encerrava as sessões de usuários
de outro escritório.

A correção é `foraDoEscritorio` (`src/lib/auth/doEscritorio.ts`): antes de gravar,
confere que cada id vindo do formulário é do escritório. Use em toda action nova que
grava chave estrangeira recebida do cliente.

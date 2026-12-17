# Unificar os tenants da 41 (07/12/2026, MIG-1195)

Hoje o Connect tem três tenants: o de teste, o "41 Tech" e o "41 Contábil". Para a
produção ficam dois: o **"41 Contábil" (o atual 41 Tech, com o mesmo id)** e o de teste.

O script `scripts/tenants/unificar-41.ts` faz as duas coisas, nessa ordem:

1. **apaga o tenant "41 Contábil"** e tudo o que é dele;
2. **o tenant "41 Tech" passa a ser o "41 Contábil"**: troca o **nome**, o **slug** e o
   **CNPJ** de uma vez (escolha do Kauan no ponto 19.18 do Notion de 07/12).

Os tenants vão **por id**, nunca pelo nome. O nome só confere: o `--apagar` precisa se
chamar "41 Contábil" e o `--renomear`, "41 Tech" (sem diferença de acento e de caixa). Id
trocado, o script para antes de ler qualquer outra coisa.

O slug e o CNPJ novos entram **por opção** (`--novo-slug`, `--novo-cnpj`), obrigatórias no
`--executar`. Nenhum dos dois fica escrito no código nem nesta página: o repositório é
público.

## O que muda e o que não muda no tenant que fica

| Muda | Não muda |
|---|---|
| O nome: "41 Tech" → "41 Contábil" | O **id** — todas as linhas seguem com ele |
| O **slug** → o de `--novo-slug` | Logo, plano e situação |
| O **CNPJ** → o de `--novo-cnpj` (gravado só com dígitos) | As empresas marcadas como do escritório (`isOfficeCompany`), os nomes e os CNPJs delas |
| | Usuários, senhas e acessos de quem já está no tenant que fica |

### Conferências do slug e do CNPJ novos

- **Slug** no formato dos outros tenants (o que a criação de workspace gera): minúsculas sem
  acento e dígitos, grupos separados por um hífen, sem hífen nas pontas, até 60 caracteres.
- **CNPJ** com 14 dígitos e dígito verificador conferido; aceita com ou sem máscara.
- **Sem colidir** com outro tenant (o CNPJ é comparado só pelos dígitos). Se o slug ou o
  CNPJ novo for o do **tenant que sai** — o caso esperado, porque é o "41 Contábil" de hoje
  —, a prévia só avisa: a troca é feita **depois** de apagá-lo, quando eles ficam livres.
  Colisão com qualquer outro tenant trava o `--executar`.
- No `--executar`, a conferência é refeita logo antes da troca, já sem o tenant apagado.

## O que depende do slug

O slug de agora **não fica em nenhuma outra coluna do banco** (só em `tenants.slug`); o
antigo fica guardado pela troca (abaixo, "Os links com o slug antigo"). Depende dele:

| Onde | O que fazer |
|---|---|
| `CARREIRAS_TENANT_SLUG` (o escritório do 41 Carreiras) | Definir com o **slug novo** no EasyPanel, na mesma janela. **Sem a variável, o código cai no padrão antigo** e o portal passa a mostrar "não encontrada" |
| `PORTAL_ESCRITORIO_SLUG` (quem recebe a ficha "Quero ser cliente" do login do portal) | Trocar para o **slug novo** no EasyPanel. Com o antigo, a ficha continua funcionando (17/12/2026) |
| Fluxo do n8n dos avisos da Junta (`/api/cron/societario-avisos-email?tenant=<slug>`) | Trocar o slug no endereço, no n8n. Com o antigo, os avisos continuam entrando (17/12/2026) |
| Portal de vagas no endereço do Connect (`/carreiras/<slug>`) | Passa a ser `/carreiras/<slug novo>`. Os links já divulgados com o slug antigo **redirecionam (308)** para o novo, com o resto do caminho e a query (08/12/2026); o candidato que entrou pela conta nesse caminho entra de novo (o cookie é do caminho) |
| 41 Carreiras no endereço próprio (`CARREIRAS_HOSTS`) | Nada: os caminhos lá não levam o slug |
| Link público de pedido do portal do cliente (`/pedido/<slug>/<assunto>`) | Passa a ser com o slug novo; os links já mandados aos clientes **redirecionam (308)** para o novo, com o assunto e a query. Para os próximos, use os novos (a prévia diz quantos assuntos têm o link ligado) |
| Link de vaga do assistente do WhatsApp | Muda sozinho (sai do banco a cada mensagem); as mensagens já enviadas levam o antigo |
| Subdomínios | Nada: os subdomínios do Connect são de setor (`bpo.`, `dp.`…), não do escritório |
| Outras integrações fora do Connect | Conferir à mão se algum guarda o slug ou um link com ele |
| Código e documentação | A prévia lista arquivo e linha de cada citação do slug antigo (padrão do 41 Carreiras, seed, dados de demonstração, comentários). Não é preciso para o app no ar — com as variáveis certas ele funciona —; trocar num PR à parte, depois da janela |
| Textos gravados no banco (mensagens, instruções de agente, descrições) | Só com `--procurar-no-banco` (abaixo) |

### Os links com o slug antigo (08/12/2026, decisão 2.5 do Kauan)

- A troca grava o **slug antigo** do tenant que fica em `tenant_slugs_anteriores` (o slug e o
  id do tenant), na **mesma transação** que troca nome, slug e CNPJ. Se o slug novo estava
  lá, sai da lista: o slug de um tenant de hoje sempre vale.
- No endereço do Connect, `/carreiras/<antigo>/…` e `/pedido/<antigo>/…` respondem **308** para
  o mesmo caminho com o slug novo, mantendo a query (`/carreiras/<antigo>/vagas?area=x` →
  `/carreiras/<novo>/vagas?area=x`). Quem faz é o layout de cada um
  (`src/lib/tenants/slugAnteriorServidor.ts`); o proxy passa o caminho no cabeçalho
  `x-caminho-publico` e apaga o que vier do navegador.
- Não redireciona: slug que é de um tenant hoje, slug que nunca foi de ninguém, tenant
  desligado, e o endereço próprio do 41 Carreiras (lá o caminho não leva o slug).
- Só o slug do tenant **que fica** é guardado. Os links do tenant **que sai** abrem com o slug
  dele só se ele for o slug novo (o caso esperado).
- A tabela vem da migration `20261208030000_atendimento_por_canal_e_slugs_anteriores`. **Sem
  ela no banco, o `--executar` trava antes de apagar** (senão a troca falharia depois de o
  tenant ter saído): rode o `npx prisma migrate deploy` antes do script.
- Os links de imagem de compartilhamento (`/api/carreiras/og/<slug>`) não redirecionam: a
  prévia de um link antigo já compartilhado pode ficar sem imagem.

## O que depende do CNPJ

No código, o `tenants.cnpj` é usado em três lugares; fora dele, a Receita olha o CNPJ do
escritório.

| Onde | O que fazer |
|---|---|
| **eSocial do DP 2**: o transmissor do lote (`ideTransmissor`) é o CNPJ do tenant | Passa a ser o novo: as **procurações eSocial** dos clientes e o **certificado** que assina o lote precisam ser desse CNPJ |
| **Autorizações de acesso › Quem recebe** (Serpro / Integra Contador) | Gravado à parte e **não muda sozinho**: se quem recebe as procurações passa a ser o CNPJ novo, trocar lá. As procurações dos clientes no e-CAC precisam estar nesse CNPJ |
| **Termo de autorização do Serpro** | Trocando quem recebe, gerar e assinar um termo novo pelo novo CNPJ (o Serpro recusa termo de outro autor) |
| **Certificado A1 do escritório** (cofre de certificados e a integração do Serpro) | A prévia diz se há certificado do CNPJ novo no cofre. O A1 da integração do Serpro fica cifrado: conferir em Administração › Integrações |
| **Empresa do escritório** (`isOfficeCompany`) | A prévia lista as marcadas e diz se alguma empresa do tenant tem o CNPJ novo; se não tiver, cadastrar e marcar, se a equipe dela deve aparecer no DP/RH |
| Administração › Escritório e a lista de workspaces | Mostram o novo sozinhas |
| O que estava no **tenant que sai** com esse CNPJ (integrações, certificados, autorizações) | Sai com ele: refazer no tenant que fica o que for preciso (a prévia lista as integrações do apagado) |

## Como o script apaga

- **A lista de tabelas** sai do schema, pelo mesmo leitor da exclusão
  (`src/lib/exclusao/lerEsquema.ts`): toda tabela com `tenantId` é do tenant. As filhas sem
  `tenantId` (responsáveis de tarefa, etapas, mensagens…) entram pelo caminho das chaves até
  uma que tem. Sessões e links de troca de senha, que guardam o usuário sem chave, saem com
  ele.
- **O banco de verdade manda**: o script lê as chaves estrangeiras e as colunas do banco
  (`information_schema`). Chave que só existe no banco (drift) entra na ordem; tabela ou
  coluna que o banco ainda não tem fica de fora, com aviso.
- **Ordem**: a filha antes da mãe. A autorrelação opcional (empresa-matriz, tarefa-mãe,
  pasta-mãe…) é anulada antes de apagar.
- **Uma transação por tabela, com contagem**: conta as linhas do tenant, apaga e confere que
  o `DELETE` apagou exatamente o que contou. Diferença desfaz a tabela e para.
- **Se parar no meio**, o que já saiu fica apagado e o resto intacto. Corrigido o motivo, é
  só rodar de novo: as tabelas vazias passam direto. O tenant só é apagado — e o outro só
  troca nome, slug e CNPJ — depois de nenhuma tabela ter sobrado linha dele.
- **Os arquivos não são apagados.** A prévia diz onde estão em disco (`storage/**/<id>`). Os dos
  Arquivos ficam no bucket do R2, na pasta `drive/<id>/`: a prévia diz quantos são, e apagar lá
  é à mão, no painel da Cloudflare.

### O que trava o `--executar`

- Faltar `--novo-slug` ou `--novo-cnpj`, ou um deles fora do formato.
- O slug ou o CNPJ novo ser de **outro** tenant (que não o que sai).
- Linha **de outro tenant** (ou de tabela global) com chave estrangeira para uma linha do
  tenant apagado — o caso típico é um usuário do tenant apagado que criou algo no outro. O
  banco recusaria (RESTRICT) ou apagaria junto sem avisar (CASCADE). A prévia lista tabela,
  coluna e quantas linhas; resolva antes (reatribuir ou apagar à mão).
- Ciclo de chaves ou autorrelação obrigatória (hoje não há nenhum).
- Faltar a tabela `tenant_slugs_anteriores` no banco (migration `20261208030000` pendente).

O acesso de um usuário do tenant apagado a outro tenant (`user_tenant_access`) não trava: sai
junto.

## Passo a passo

> **Não troque o nome do escritório pela tela antes**: o script confere que o que fica ainda se
> chama "41 Tech".
>
> **Nada disto é feito pelo Claude.** Quem roda é o Kauan, com o app em manutenção.

### 1. Backup antes

```powershell
powershell -ExecutionPolicy Bypass -File scripts\banco\backup-manual.ps1
```

Espere o fim: o script restaura o dump num MySQL descartável e compara as contagens. Guarde
o caminho e o SHA-256 que ele imprime. Ver `docs/BACKUP.md`.

### 2. Os ids, o slug e o CNPJ novos

```sql
SELECT id, name, slug, cnpj FROM tenants ORDER BY name;
```

Anote o id do "41 Contábil" (sai) e o do "41 Tech" (fica). Decida o **slug novo** e confira
o **CNPJ novo** (o do escritório contábil). Anote também, no EasyPanel, os valores atuais de
`CARREIRAS_TENANT_SLUG` e `PORTAL_ESCRITORIO_SLUG` (e se existem).

### 3. Prévia (só lê)

```bash
npx prisma generate
npx tsx --env-file=.env scripts/tenants/unificar-41.ts --apagar <id do 41 Contábil> --renomear <id do 41 Tech> --novo-slug <slug novo> --novo-cnpj <CNPJ novo>
```

Rode **na pasta do repositório** (a seção do código lê `src`, `scripts`, `prisma`, `e2e` e
`docs`). Para contar os arquivos em disco, rode onde o volume do app está montado ou passe
`--storage <pasta storage>`. Para varrer os textos gravados no banco atrás de links com o
slug antigo (`/carreiras/<slug>`, `/og/<slug>`, `/pedido/<slug>/`), acrescente
`--procurar-no-banco` — é lento (lê toda coluna de texto, com teto de 60 s por tabela) e só
existe na prévia.

Leia na saída:

- **Tenants**: os três, com a seta em quem sai e em quem muda (com o slug e o CNPJ novos), e
  os avisos ou erros da conferência do slug e do CNPJ;
- **Plano**: quantas tabelas, e se o banco está atrás do schema deste código;
- **Linhas por tabela**: apagado | mantido, e o total a apagar;
- **Usuários do tenant apagado**: quem também tem conta no mantido (mesmo e-mail) e quem
  **só existe no apagado** e perde o acesso;
- **O que aponta de fora**: tem que dizer "Nenhuma chave estrangeira de fora". As colunas
  sem chave (`·`) só avisam: o id fica solto;
- **Integrações e tokens** do tenant apagado, que saem com ele;
- **Arquivos em disco** do tenant apagado;
- **Renomear**: o que muda (nome, slug, CNPJ) e o que não muda;
- **O que depende do slug**: cada item com ✓ (nada a fazer) ou ✗ e o que fazer — as
  variáveis aqui são as **deste terminal**; as do app estão no EasyPanel;
- **O slug no código e na documentação**: arquivo e linhas;
- **O que depende do CNPJ**: eSocial, quem recebe, termo do Serpro, certificado, empresa do
  escritório.

Guarde a saída (`… > previa.txt`). Tudo que for ✗ e não for "trocar a variável" (seção 5)
vira tarefa no Controle interno antes ou logo depois da janela.

### 4. Executar

Com a prévia limpa e o backup conferido:

```bash
npx tsx --env-file=.env scripts/tenants/unificar-41.ts --apagar <id do 41 Contábil> --renomear <id do 41 Tech> --novo-slug <slug novo> --novo-cnpj <CNPJ novo> --executar --confirmo-backup
```

Sem `--confirmo-backup`, sem `--novo-slug` ou sem `--novo-cnpj`, o `--executar` recusa. A
saída lista tabela por tabela o que saiu e, no fim, o nome, o slug e o CNPJ de antes e de
depois.

### 5. Na mesma janela: as variáveis no EasyPanel

Logo depois do `--executar`, **antes de tirar o app da manutenção**:

1. No EasyPanel, no app do Connect, em Environment:
   - `CARREIRAS_TENANT_SLUG=<slug novo>` — defina **mesmo que hoje ela não exista** (sem ela,
     o código usa o padrão antigo);
   - `PORTAL_ESCRITORIO_SLUG=<slug novo>`, se estiver definida;
   - apague `HUB_API_URL`, `HUB_SERVICE_TOKEN` e `HUB_CHAMADOS_ESCRITORIO`: o Connect não fala mais com o Hub (MIG-1189).
2. Faça o redeploy (ou reinicie) para o app ler as variáveis — elas são lidas em runtime,
   não no build.
3. Se o `.env` de quem roda scripts tiver as mesmas variáveis, troque lá também. O
   `migrar-do-hub.ts` recebe o escritório em `--escritorio=<slug novo>`.

### 6. Conferir

```sql
SELECT id, name, slug, cnpj FROM tenants ORDER BY name;          -- dois: "41 Contábil" (id do antigo 41 Tech, slug e CNPJ novos) e o de teste
SELECT COUNT(*) FROM users WHERE tenantId = '<id apagado>';      -- 0
SELECT COUNT(*) FROM companies WHERE tenantId = '<id apagado>';  -- 0
```

- Rode a prévia de novo com o mesmo `--renomear` e outro `--apagar` qualquer: ela para em
  "O tenant a apagar não existe" e lista os tenants que sobraram.
- Entre no Connect: o nome do escritório no topo é "41 Contábil"; em Administração ›
  Escritório, o CNPJ novo (e, para o Super Admin, o "Código interno" com o slug novo).
- Abra o 41 Carreiras (endereço próprio) e `/carreiras/<slug novo>`: as vagas aparecem.
- Abra `/carreiras/<slug antigo>/vagas` e um `/pedido/<slug antigo>/<assunto>`: vão para o
  slug novo (308). `SELECT * FROM tenant_slugs_anteriores;` mostra o antigo com o id do
  tenant que ficou.
- Abra o login do portal do cliente: o botão "Quero ser cliente" continua lá, se estava.
- Em Configurações › Portal do cliente › Assuntos, os links públicos já saem com o slug novo.
- Apague à mão as pastas `storage/**/<id apagado>` que a prévia listou, depois de conferir.
- Resolva os ✗ do CNPJ (quem recebe, termo, certificado, procurações) conforme a prévia.

### Se der errado

- Parou numa tabela: leia a mensagem, corrija e rode o mesmo comando de novo.
- O tenant saiu e a troca do mantido não foi feita (o script avisa: "O tenant … já saiu,
  mas o mantido NÃO foi renomeado"): resolva o motivo e faça a troca à mão —
  `UPDATE tenants SET name = '41 Contábil', slug = '<slug novo>', cnpj = '<CNPJ novo, só dígitos>' WHERE id = '<id do mantido>';`
  e, para os links antigos redirecionarem,
  `INSERT INTO tenant_slugs_anteriores (slug, tenantId) VALUES ('<slug antigo>', '<id do mantido>');`
  — e siga para a seção 5.
- Precisa voltar tudo: restaure o backup do passo 1 (`docs/BACKUP.md`) e volte as variáveis
  do EasyPanel para os valores anotados no passo 2.

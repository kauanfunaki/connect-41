# Unificar os tenants da 41 (07/12/2026, MIG-1195)

Hoje o Connect tem três tenants: o de teste, o "41 Tech" e o "41 Contábil". Para a
produção ficam dois: o **"41 Contábil" (o atual 41 Tech, com o mesmo id)** e o de teste.

O script `scripts/tenants/unificar-41.ts` faz as duas coisas, nessa ordem:

1. **apaga o tenant "41 Contábil"** e tudo o que é dele;
2. **renomeia o tenant "41 Tech" para "41 Contábil"**.

Os tenants vão **por id**, nunca pelo nome. O nome só confere: o `--apagar` precisa se
chamar "41 Contábil" e o `--renomear`, "41 Tech" (sem diferença de acento e de caixa). Id
trocado, o script para antes de ler qualquer outra coisa.

## O que muda e o que não muda no tenant que fica

| Muda | Não muda |
|---|---|
| O nome: "41 Tech" → "41 Contábil" | O **id** — todas as linhas seguem com ele |
| | O **slug** (`41tech`): é o endereço do portal de vagas (`CARREIRAS_TENANT_SLUG`, padrão `41tech`) e a ligação com o Hub (`HUB_CHAMADOS_ESCRITORIO`). Trocar quebra os links de vaga já publicados; se for trocar, é à parte, junto com as variáveis |
| | O **CNPJ** do tenant — se precisar, em Administração › Escritório |
| | Logo, plano e situação |
| | As empresas marcadas como do escritório (`isOfficeCompany`) e os nomes delas |
| | Usuários, senhas e acessos de quem já está no tenant que fica |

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
  só rodar de novo: as tabelas vazias passam direto. O tenant só é apagado — e o outro só é
  renomeado — depois de nenhuma tabela ter sobrado linha dele.
- **Arquivos em disco não são apagados.** A prévia diz onde estão (`storage/**/<id>`).

### O que trava o `--executar`

- Linha **de outro tenant** (ou de tabela global) com chave estrangeira para uma linha do
  tenant apagado — o caso típico é um usuário do tenant apagado que criou algo no outro. O
  banco recusaria (RESTRICT) ou apagaria junto sem avisar (CASCADE). A prévia lista tabela,
  coluna e quantas linhas; resolva antes (reatribuir ou apagar à mão).
- Ciclo de chaves ou autorrelação obrigatória (hoje não há nenhum).

O acesso de um usuário do tenant apagado a outro tenant (`user_tenant_access`) não trava: sai
junto.

## Passo a passo

> **Nada disto é feito pelo Claude.** Quem roda é o Kauan, com o app em manutenção.

### 1. Backup antes

```powershell
powershell -ExecutionPolicy Bypass -File scripts\banco\backup-manual.ps1
```

Espere o fim: o script restaura o dump num MySQL descartável e compara as contagens. Guarde
o caminho e o SHA-256 que ele imprime. Ver `docs/BACKUP.md`.

### 2. Os ids

```sql
SELECT id, name, slug, cnpj FROM tenants ORDER BY name;
```

Anote o id do "41 Contábil" (sai) e o do "41 Tech" (fica).

### 3. Prévia (só lê)

```bash
npx prisma generate
npx tsx --env-file=.env scripts/tenants/unificar-41.ts --apagar <id do 41 Contábil> --renomear <id do 41 Tech>
```

Para contar os arquivos, rode onde o volume do app está montado ou passe
`--storage <pasta storage>`. Leia na saída:

- **Tenants**: os três, com a seta em quem sai e em quem muda de nome;
- **Plano**: quantas tabelas, e se o banco está atrás do schema deste código;
- **Linhas por tabela**: apagado | mantido, e o total a apagar;
- **Usuários do tenant apagado**: quem também tem conta no mantido (mesmo e-mail) e quem
  **só existe no apagado** e perde o acesso;
- **O que aponta de fora**: tem que dizer "Nenhuma chave estrangeira de fora". As colunas
  sem chave (`·`) só avisam: o id fica solto;
- **Integrações e tokens** do tenant apagado, que saem com ele, e as **variáveis de
  ambiente** que apontam um tenant (confira também as do EasyPanel);
- **Arquivos em disco** do tenant apagado;
- **Renomear**: o que muda e o que não muda.

Guarde a saída (`… > previa.txt`).

### 4. Executar

Com a prévia limpa e o backup conferido:

```bash
npx tsx --env-file=.env scripts/tenants/unificar-41.ts --apagar <id do 41 Contábil> --renomear <id do 41 Tech> --executar --confirmo-backup
```

Sem `--confirmo-backup`, o `--executar` recusa. A saída lista tabela por tabela o que saiu.

### 5. Conferir

```sql
SELECT id, name, slug, cnpj FROM tenants ORDER BY name;          -- dois: "41 Contábil" (id do antigo 41 Tech) e o de teste
SELECT COUNT(*) FROM users WHERE tenantId = '<id apagado>';      -- 0
SELECT COUNT(*) FROM companies WHERE tenantId = '<id apagado>';  -- 0
```

- Rode a prévia de novo com o mesmo `--renomear` e outro `--apagar` qualquer: ela para em
  "O tenant a apagar não existe" e lista os tenants que sobraram.
- Entre no Connect: o nome do escritório no topo é "41 Contábil"; o portal de vagas e os
  chamados do Hub continuam funcionando (o slug não mudou).
- Apague à mão as pastas `storage/**/<id apagado>` que a prévia listou, depois de conferir.

### Se der errado

- Parou numa tabela: leia a mensagem, corrija e rode o mesmo comando de novo.
- Precisa voltar tudo: restaure o backup do passo 1 (`docs/BACKUP.md`).

# Backup do Connect 41 — banco e arquivos

O Connect guarda o trabalho do escritório inteiro: cadastros, acervo fiscal,
financeiro, chamados e, com a carga da pasta de rede (MIG-1120), os metadados de
centenas de milhares de arquivos — os arquivos em si vão para o Cloudflare R2.
Sem backup testado, um `DROP` errado, um disco que morre ou um volume do
EasyPanel recriado leva tudo junto.

Este documento descreve a rotina e o passo a passo para ligá-la. **Nada aqui tem
segredo**: senhas e chaves ficam só nas variáveis do serviço no EasyPanel e no
gerenciador de senhas do Kauan.

## O que existe hoje

A confirmar com o Kauan (perguntas no fim). O que se sabe:

- Banco: um único MySQL (9.x), `connect41`. Em 04/12, no MIG-991 (apagar as
  tabelas do Chatwoot), o Kauan disse que o backup do banco "está em outra
  plataforma". Não se sabe qual, com que frequência, se a cópia sai da VPS, se
  é cifrada, se cobre os volumes, nem se alguma vez foi restaurada. A rotina
  abaixo cobre o que faltar; se a plataforma atual já fizer parte, fica só o
  resto (teste de restauração, alerta, volumes).
- Pelo DNS, o host público do banco e o da app estão em **máquinas diferentes**. O serviço de backup do banco roda no
  EasyPanel da máquina do MySQL (lendo pelo nome interno do serviço), e o dos
  volumes, na máquina da app — o mesmo Dockerfile, com `VOLUMES` só num deles.
- Arquivos: volumes do serviço do Connect em `/app/storage` (único, desde
  25/09) e `/app/public/uploads/{avatars,companies,workspaces,manual-covers}`.
- O EasyPanel tem, na documentação pública, **backup de banco** (dump lógico
  agendado para um destino S3, inclusive R2, com retenção por quantidade) e
  **backup de volume** (sincroniza o volume com o destino; cobre só montagem do
  tipo *Volume*, não *Bind*). O agendamento automático depende do plano da
  licença. Não se sabe se algum dos dois está ligado.

## A rotina proposta

| | Como | Quando | Guarda |
|---|---|---|---|
| Banco | `mysqldump --single-transaction --quick --routines --triggers --events` em fluxo para o restic | todo dia, 03:15 | 14 diários, 8 semanais, 12 mensais |
| Arquivos (volumes) | restic dos volumes montados só-leitura (guarda só o que mudou) | junto com o banco | idem |
| Cópia fora da VPS | repositório restic no **R2**, bucket próprio de backup | a cada rodada | — |
| Criptografia | AES-256 do restic, senha do repositório | sempre | senha também fora da VPS |
| Integridade | `restic check` com 5% dos dados | domingos | — |
| **Teste de restauração** | restaura o último dump num MySQL temporário dentro do serviço e confere as contagens com o manifesto da rodada | dia 1 de cada mês | — |
| Alerta | ping no estilo Healthchecks/Uptime Kuma: início, ok, falha — e o **silêncio** vira alerta | a cada rodada | — |

Por que restic e não só o backup do EasyPanel:

- **Versões, não espelho.** O backup de volume do EasyPanel sincroniza: arquivo
  apagado no Connect some do destino na rodada seguinte. Um apagamento em massa
  (ou um volume recriado vazio) se propaga para o backup. O restic guarda cada
  rodada, e a retenção decide o que sai.
- **Criptografia de ponta.** O dump inteiro (CPF, dados bancários, folha) sai da
  VPS cifrado; quem tiver as chaves do R2 sem a senha do repositório não lê nada.
- **Restauração testada todo mês, sem ninguém lembrar.** É a parte que falta em
  quase todo backup: o arquivo existe, mas ninguém sabe se ele volta.
- **Deduplicação.** O dump de hoje é quase igual ao de ontem; o restic guarda só
  a diferença. Os volumes idem.

Se o Kauan preferir o backup de banco nativo do EasyPanel (menos uma peça para
manter), ele cobre a parte "dump agendado no R2". Continuam faltando o teste de
restauração, a criptografia (a confirmar) e o versionamento dos volumes — o
serviço daqui pode rodar só com `VOLUMES` e o teste.

### Consistência do dump

`--single-transaction` abre uma transação `REPEATABLE READ` e lê todas as
tabelas da mesma foto, sem travar ninguém — vale porque todas as tabelas do
Connect são InnoDB. **Não rodar DDL (migration) durante o backup**: `ALTER
TABLE` no meio quebra a foto. O backup roda às 03:15; o `migrate deploy` é
diurno.

O dump termina com a linha `-- Dump completed`; o script confere essa linha e
falha se ela não vier (dump cortado no meio).

### Arquivos no R2 (depois da MIG-1120)

Os arquivos que forem para o R2 deixam de estar nos volumes. O R2 é durável,
mas **não protege contra apagamento**: um `DeleteObject` errado (ou uma chave
vazada) apaga de vez. Para esses:

- o bucket dos arquivos e o bucket do backup são **diferentes**, com tokens
  diferentes — o token do app não enxerga o backup;
- ligar no bucket dos arquivos uma regra de retenção (*bucket lock* do R2) ou
  uma cópia diária para o bucket de backup (`rclone copy`, sem `--delete`).
  Decisão junto com o passo A da MIG-1120.

## Passo a passo (quem roda é o Kauan)

### 1. Bucket e token no R2

1. Criar o bucket `connect41-backup` (região automática).
2. Criar um token de API do R2 com **Object Read & Write só nesse bucket**.
   Anotar `Access Key ID`, `Secret Access Key` e o endpoint
   `https://<id-da-conta>.r2.cloudflarestorage.com`.

### 2. Senha do repositório

Gerar uma senha longa (`openssl rand -base64 48`) e guardar **no gerenciador de
senhas** antes de qualquer coisa. Sem ela o backup não abre — nem para nós.

### 3. Conta só-leitura no MySQL para o backup

No console do serviço do MySQL no EasyPanel (cliente `mysql` como root):

```sql
CREATE USER 'connect41_backup'@'%' IDENTIFIED BY '<senha gerada>';
GRANT SELECT, SHOW VIEW, TRIGGER, EVENT ON connect41.* TO 'connect41_backup'@'%';
```

(`--no-tablespaces` dispensa o `PROCESS`; `--single-transaction` dispensa o
`LOCK TABLES`.)

### 4. Serviço de backup no EasyPanel

1. No projeto do Connect, novo serviço **App** a partir do mesmo repositório,
   com *Build path* `infra/backup` (Dockerfile). Antes, ajustar
   `MYSQL_VERSION` no Dockerfile para a versão da produção
   (`SELECT VERSION();`).
2. **Sem domínio e sem porta publicada.**
3. Variáveis de ambiente:

   ```
   TZ=America/Sao_Paulo
   MYSQL_HOST=<nome interno do serviço MySQL no EasyPanel>
   MYSQL_PORT=3306
   MYSQL_DATABASE=connect41
   MYSQL_USER=connect41_backup
   MYSQL_PASSWORD=<senha do passo 3>
   RESTIC_REPOSITORY=s3:https://<id-da-conta>.r2.cloudflarestorage.com/connect41-backup/connect41
   RESTIC_PASSWORD=<senha do passo 2>
   AWS_ACCESS_KEY_ID=<do passo 1>
   AWS_SECRET_ACCESS_KEY=<do passo 1>
   VOLUMES=/volumes/storage /volumes/avatars /volumes/companies /volumes/workspaces /volumes/manual-covers
   PING_URL=<URL do monitor, passo 5>
   ```

   Com banco e app em máquinas diferentes, são **duas instâncias** do mesmo
   serviço, cada uma com o seu repositório (o `prune` de uma não pode esperar
   a trava da outra):
   - na máquina do MySQL: as variáveis do banco, `RESTIC_REPOSITORY=…/connect41-banco`
     e `VOLUMES` vazia;
   - na máquina da app: sem `MYSQL_HOST`, `RESTIC_REPOSITORY=…/connect41-arquivos`,
     `VOLUMES` preenchida e `DIA_DO_TESTE_DE_RESTAURACAO=0` (o teste é do banco).

4. Montagens: os mesmos volumes do serviço do Connect, **só leitura**, nos
   caminhos de `VOLUMES`. Se forem do tipo *Volume*, o caminho no host é o do
   volume do Docker (`/var/lib/docker/volumes/<nome>/_data`), montado aqui
   como *Bind* só-leitura — conferir no EasyPanel qual é o tipo e o nome.
5. Primeira rodada na mão, no console do serviço: `/opt/backup/agendar.sh backup`.
   Depois: `/opt/backup/agendar.sh teste` (restauração) e
   `/opt/backup/agendar.sh lista`.

### 5. Alerta

Um monitor do tipo "heartbeat" que avisa quando o ping **não chega**:

- [Healthchecks.io](https://healthchecks.io) (plano gratuito; e-mail/WhatsApp
  via integração), período 1 dia, tolerância 2 h; ou
- Uptime Kuma (*Push monitor*), se o Kauan preferir hospedar no EasyPanel.

O script chama `PING_URL/start` no início, `PING_URL` no fim com o resumo e
`PING_URL/fail` na falha. Sem ping no dia, o monitor avisa — é assim que se
descobre que o serviço parou.

### 6. Teste de restauração manual (trimestral)

O teste automático confere que o dump volta e bate nas contagens. Uma vez por
trimestre, vale o teste de "dia ruim":

1. No notebook, com Docker: `restic -r <repositório> snapshots` (as variáveis
   do R2 e a senha vêm do gerenciador de senhas).
2. `restic dump latest connect41.sql --tag mysql | mysql -h 127.0.0.1 -P 3307 -uroot -p connect41_restaurado`
   no MySQL **local**.
3. Subir o Connect local contra esse banco e abrir três telas (empresas, acervo
   fiscal, Arquivos).
4. Restaurar um arquivo dos volumes: `restic restore latest --tag volumes --include <caminho> --target /tmp/r`.
5. Anotar a data e o tempo total no Controle interno.

Restaurar exige também a `SECRETS_ENCRYPTION_KEY` e a
`OAUTH_TOKENS_ENCRYPTION_KEY` da produção: sem elas as integrações e os tokens
cifrados no banco não abrem. As duas ficam no gerenciador de senhas, junto com
a senha do restic.

### Restaurar de verdade (incidente)

1. Parar o serviço do Connect (evita escrita no banco que vai ser substituído).
2. Escolher o snapshot: `/opt/backup/agendar.sh lista`.
3. Restaurar num banco **novo** (`connect41_restaurado`), conferir, e só então
   trocar o `DATABASE_URL` ou renomear — nunca por cima do banco atual sem
   antes copiá-lo.
4. Volumes: `restic restore <id> --target /` com o serviço do Connect parado.

## Custos

Com o dump comprimido na casa das centenas de MB e os volumes em poucos GB, a
retenção acima fica abaixo de 10–20 GB no R2: dentro ou perto da faixa gratuita
(10 GB), US$ 0,015/GB-mês acima disso, download gratuito.

## Perguntas para o Kauan

1. Qual é a "outra plataforma" do backup do banco citada no MIG-991: com que
   frequência roda, para onde vai (fora da VPS?), se é cifrado, quanto tempo
   guarda e se já foi restaurado alguma vez? O EasyPanel tem algum backup
   ligado (banco ou volume), e o plano da licença inclui o agendamento?
2. O `DATABASE_URL` do serviço do Connect no EasyPanel usa o host público
   do banco (internet) ou um nome interno? Pelo DNS, banco e app estão em máquinas
   diferentes.
3. Os volumes do Connect são do tipo *Volume* ou *Bind*? Quais os nomes?
4. O Kauan tem SSH na VPS? (Muda como o backup enxerga os volumes e como o
   `migrate deploy` chega ao banco depois de fechar a porta 3330.)
5. Preferência de alerta: Healthchecks.io, Uptime Kuma ou n8n?
6. Quem guarda a senha do restic além do Kauan (Claudemir?) — o backup não
   pode depender de uma pessoa só.

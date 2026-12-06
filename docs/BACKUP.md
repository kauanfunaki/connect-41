# Backup do Connect 41: banco e arquivos

**Não há backup do banco hoje** (Kauan, 06/12/2026). O "backup em outra
plataforma" citado no MIG-991 não existe. O Connect guarda o trabalho do
escritório inteiro: cadastros, acervo fiscal, financeiro, folha, chamados e,
com a carga da pasta de rede (MIG-1120), os metadados de centenas de milhares
de arquivos. Um `DROP` errado, um disco que morre ou um volume recriado leva
tudo junto. O próximo `migrate deploy` aplica várias migrations de uma vez.

Nada aqui tem segredo: senhas e chaves ficam só nas variáveis do serviço no
EasyPanel e no gerenciador de senhas. O endereço do banco não entra neste
repositório, que é público.

## Onde as coisas estão

- **Banco:** um MySQL 9, `connect41`, numa VPS da Hostinger. A Hostinger faz,
  de fábrica, um backup **semanal da VPS inteira** (hPanel → VPS → Gerenciar →
  Backups e monitoramento → Snapshots e backups). Ele fica no mesmo provedor e
  só restaura a máquina toda, de uma vez: serve de rede de proteção, não de
  backup do banco.
- **App:** no EasyPanel de **outra máquina**, falando com o banco pela internet
  (a rede está em `docs/BANCO-REDE.md`, MEL-1152).
- **Arquivos:** volumes do serviço do Connect nessa máquina: `/app/storage`
  e `/app/public/uploads/{avatars,companies,workspaces,manual-covers}`. Depois
  da MIG-1120, os arquivos dos Arquivos vão para o R2.

## Agora: backup manual (antes de qualquer `migrate deploy`)

Do notebook, com o Docker Desktop aberto, na pasta do connect-41 (a do `.env`
que aponta para a produção):

```
powershell -ExecutionPolicy Bypass -File scripts\banco\backup-manual.ps1
```

O script só lê a produção:
1. conta as linhas de 7 tabelas;
2. tira o dump com `mysqldump --single-transaction --routines --triggers --events`,
   sem travar a app, comprimido e com o nome datado;
3. confere a linha "Dump completed" e calcula o SHA-256;
4. **restaura num MySQL 9 descartável** (contêiner temporário) e compara as
   contagens.

A senha sai do `.env` para um arquivo temporário, apagado no fim, e nunca
aparece na tela. Tem que terminar em **"BACKUP OK"**.

Depois:
- cifre e guarde fora do notebook e fora da VPS, num drive da empresa com acesso
  restrito:
  `& "C:\Program Files\7-Zip\7z.exe" a -t7z -mhe=on -p <drive>\connect41_<data>.7z <arquivo>.sql.gz`
  (o `-p` sem valor pede a senha na hora; ela vai para o gerenciador de senhas);
- crie um snapshot no hPanel (botão "Criar snapshot").

Até a rotina abaixo estar no ar, repita o manual toda semana e antes de cada
`migrate deploy`.

## A rotina

| | Como | Quando | Guarda |
|---|---|---|---|
| Banco | `mysqldump --single-transaction --quick --routines --triggers --events`, em fluxo para o restic | todo dia, 03:15 | 14 diários, 8 semanais, 12 mensais |
| Arquivos (volumes) | restic dos volumes montados só para leitura (guarda só o que mudou) | junto com o banco | idem |
| Destino | repositório restic no **R2**, bucket próprio de backup | a cada rodada | — |
| Criptografia | AES-256 do restic, senha do repositório | sempre | senha também fora da VPS |
| Integridade | `restic check` com 5% dos dados | domingos | — |
| **Teste de restauração** | restaura o último dump num MySQL temporário dentro do serviço e confere as contagens com o manifesto da rodada | dia 1 de cada mês | — |
| Alerta | ping no estilo Healthchecks/Uptime Kuma: início, ok, falha, e o **silêncio** também vira alerta | a cada rodada | — |

### Onde roda: um serviço no EasyPanel da app (recomendado)

Um serviço só, `infra/backup`, no mesmo projeto do Connect, na máquina da app:
- é o EasyPanel que já é administrado, e é onde estão os volumes: **uma
  instância cobre banco e arquivos**, com um repositório e um alerta;
- o dump vem do MySQL da Hostinger pela internet. A origem é o mesmo IP da app,
  já liberado no firewall do MEL-1152. O cliente `mysql` usa TLS quando o
  servidor oferece; a conferência do certificado (`MYSQL_SSL_CA`) entra junto
  com o passo 4 do `docs/BANCO-REDE.md`;
- por construção, o backup do banco fica numa máquina diferente da do banco.

Alternativa: rodar na VPS da Hostinger, com o dump local, sem passar pela
internet. Aí são duas instâncias (os volumes estão na outra máquina) e é preciso
administrar o Docker dessa VPS. Só vale se a app e o banco forem para a mesma
máquina.

### Destino: R2, e o provisório até ele

O destino é o R2: um bucket só de backup, com token que só escreve nele. A
faixa grátis do R2 (10 GB) cobre o tamanho atual, então contratar já não custa
nada.

**Provisório, enquanto o R2 não existe:** `RESTIC_REPOSITORY=/repositorio`, num
volume do próprio serviço de backup. Isso protege contra perder a VPS do banco,
não contra perder a máquina da app. Mantenha o backup manual semanal no drive da
empresa até trocar para o R2. A troca é só a variável `RESTIC_REPOSITORY`; os
snapshots antigos podem ir junto com `restic copy`.

### Por que restic, e não só o backup do EasyPanel

- **Versões, não espelho.** O backup de volume do EasyPanel sincroniza: o arquivo
  apagado no Connect some do destino na rodada seguinte. O restic guarda cada
  rodada, e a retenção decide o que sai.
- **Cifrado de ponta a ponta.** O dump (CPF, dados bancários, folha) sai cifrado;
  as chaves do R2 sozinhas não abrem nada.
- **Restauração testada todo mês**, sem ninguém lembrar.
- **Deduplicação:** o dump de hoje é quase igual ao de ontem.

### Consistência do dump

`--single-transaction` lê todas as tabelas (InnoDB) na mesma foto, sem travar
ninguém. **Não rode `migrate deploy` durante o backup** (03:15), porque um
`ALTER TABLE` no meio quebra a foto. O script confere a linha
`-- Dump completed` e falha se ela não vier.

## Passo a passo do serviço (quem roda é o Kauan)

1. **R2:** criar o bucket `connect41-backup` e um token com Object Read & Write
   só nele. Anotar o Access Key ID, o Secret e o endpoint
   `https://<id-da-conta>.r2.cloudflarestorage.com`.
2. **Senha do repositório:** `openssl rand -base64 48`, guardada no gerenciador
   de senhas **antes** de qualquer coisa.
3. **Conta só de leitura no MySQL** (como root):
   ```sql
   CREATE USER 'connect41_backup'@'<IP-da-app>' IDENTIFIED BY '<senha gerada>';
   GRANT SELECT, SHOW VIEW, TRIGGER, EVENT ON connect41.* TO 'connect41_backup'@'<IP-da-app>';
   ```
   (`'%'` no lugar do IP se o MySQL não enxergar o IP real; ver o passo 1.2 do
   `docs/BANCO-REDE.md`.)
4. **Serviço no EasyPanel da app:** novo App a partir deste repositório, com
   *Build path* `infra/backup`, sem domínio e sem porta. Variáveis:
   ```
   TZ=America/Sao_Paulo
   MYSQL_HOST=<host-do-banco>
   MYSQL_PORT=3330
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
   Montagens: os volumes do serviço do Connect, **só leitura**, nos caminhos de
   `VOLUMES`. A imagem roda com o usuário `mysql`, sem root, e os arquivos do
   Connect nascem legíveis por todos (644/755). No provisório, mais um volume
   gravável em `/repositorio`.
   Ajuste `MYSQL_VERSION` no `infra/backup/Dockerfile` para a versão da produção
   (`SELECT VERSION();`).
5. **Alerta:** um monitor que avisa quando o ping **não chega**
   ([Healthchecks.io](https://healthchecks.io), período de 1 dia e tolerância de
   2 h, ou o push monitor do Uptime Kuma). O script chama `PING_URL/start`,
   `PING_URL` no fim e `PING_URL/fail` na falha.
6. **Primeira rodada**, no console do serviço: `/opt/backup/agendar.sh backup`,
   depois `/opt/backup/agendar.sh teste` e `/opt/backup/agendar.sh lista`.

Restaurar exige também a `SECRETS_ENCRYPTION_KEY` e a
`OAUTH_TOKENS_ENCRYPTION_KEY` da produção (sem elas, as integrações e os tokens
cifrados no banco não abrem). As duas ficam no gerenciador de senhas, junto com
a senha do restic, e o gerenciador não pode depender de uma pessoa só.

## Teste trimestral de "dia ruim"

1. No notebook: `restic -r <repositório> snapshots`, com as chaves do
   gerenciador de senhas.
2. `restic dump latest connect41.sql --tag mysql` para um MySQL **local**, no
   banco `connect41_restaurado`.
3. Subir o Connect local contra esse banco e abrir três telas: empresas, acervo
   fiscal e Arquivos.
4. Restaurar um arquivo dos volumes:
   `restic restore latest --tag volumes --include <caminho> --target <pasta>`.
5. Anotar a data e o tempo total no Controle interno.

## Restaurar de verdade (incidente)

1. Parar o serviço do Connect, para não haver escrita no banco que vai ser
   substituído.
2. Escolher o snapshot: `/opt/backup/agendar.sh lista`.
3. Restaurar num banco **novo** (`connect41_restaurado`), conferir, e só então
   trocar a `DATABASE_URL`. Nunca por cima do banco atual sem antes copiá-lo.
4. Volumes: `restic restore <id> --target /`, com o serviço do Connect parado.

## Custos

Dump comprimido na casa das centenas de MB, volumes em poucos GB: com a
retenção acima, fica perto dos 10 GB grátis do R2 e, acima disso,
US$ 0,015/GB-mês, com download grátis. O backup diário da VPS na Hostinger é
um adicional pago (a página de ajuda cita US$ 6/mês) e não substitui este.

## Perguntas em aberto

1. O `DATABASE_URL` do Connect no EasyPanel usa o host público do banco?
   (Respondido em 06/12: sim, pela internet.)
2. Os volumes do Connect são do tipo *Volume* ou *Bind*? Quais os nomes? Isso
   define como o serviço de backup os monta.
3. Existe SSH na VPS da Hostinger? (Muda o túnel do `migrate deploy` em
   `docs/BANCO-REDE.md`.)
4. Qual alerta: Healthchecks.io, Uptime Kuma ou n8n?
5. Quem guarda a senha do restic além do Kauan?

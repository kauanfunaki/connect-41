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

O script grava ao lado do arquivo um `.json` com o nome, o SHA-256, o tamanho,
as contagens e o resultado final (`BACKUP OK`, `FALHOU`, `SEM RESTAURACAO` ou,
se parou no meio, `INCOMPLETO`). Registre o backup na tela do Connect
(Configurações › Plataforma › Backup › aba **Backup manual** › "Registrar
backup manual"), arrastando esse `.json`: só os metadados sobem, nunca o dump.

Depois:
- cifre e guarde fora do notebook e fora da VPS, num drive da empresa com acesso
  restrito:
  `& "C:\Program Files\7-Zip\7z.exe" a -t7z -mhe=on -p <drive>\connect41_<data>.7z <arquivo>.sql.gz`
  (o `-p` sem valor pede a senha na hora; ela vai para o gerenciador de senhas);
- crie um snapshot no hPanel (botão "Criar snapshot").

Os dois passos ficam na aba **Passos à mão** da tela, com a data da última vez
e o aviso de atrasado: marque "Feito hoje" depois de cada um.

Até a rotina abaixo estar no ar, repita o manual toda semana e antes de cada
`migrate deploy`.

## A rotina

| | Como | Quando | Guarda |
|---|---|---|---|
| Banco | `mysqldump --single-transaction --quick --routines --triggers --events`, em fluxo para o restic | todo dia, 03:15 | 14 diários, 8 semanais, 12 mensais |
| Arquivos (volumes) | restic dos volumes montados só para leitura (guarda só o que mudou) | junto com o banco | idem |
| Destino | repositório restic no **R2**, bucket próprio de backup | a cada rodada | — |
| Bucket dos Arquivos (R2) | `rclone sync` do `connect41-arquivos` para o `connect41-arquivos-copia`; o que sai ou muda vai para `apagados/<data>` | junto com o banco, se ligada | `apagados/` por 365 dias |
| Criptografia | AES-256 do restic, senha do repositório | sempre | senha também fora da VPS |
| Integridade | `restic check` com 5% dos dados | domingos | — |
| **Teste de restauração** | restaura o último dump num MySQL temporário dentro do serviço e confere as contagens com o manifesto da rodada | dia 1 de cada mês | — |
| Alerta | ping no estilo Healthchecks/Uptime Kuma: início, ok, falha, e o **silêncio** também vira alerta; o Healthchecks avisa no Slack | a cada rodada | — |
| Tela no Connect | relatório JSON ao Connect no fim de cada backup e de cada teste; falha vira aviso no sino dos Super Admins | a cada rodada | — |
| Pedidos da tela | o agendador pergunta ao Connect a cada 5 minutos se há "cópia agora" ou "teste agora" | a cada 5 min | — |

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
   GRANT SHOW_ROUTINE ON *.* TO 'connect41_backup'@'<IP-da-app>';
   ```
   (`'%'` no lugar do IP se o MySQL não enxergar o IP real; ver o passo 1.2 do
   `docs/BANCO-REDE.md`.)

   - O `SHOW_ROUTINE` (10/12/2026, BUG-1321): o dump leva `--routines`, e o
     MySQL 9 pede esse privilégio global para ler o corpo das procedures e
     funções. Sem ele, o dump para com erro de acesso.
   - O mysqldump 9.7 tenta ler `mysql.column_masking_policy`, uma tabela que
     só existe na edição Enterprise. No Community (o da produção) sai um aviso
     no log do serviço, e o dump segue e termina normalmente: não é preciso
     dar permissão nenhuma por causa dele.
   - O usuário é `caching_sha2_password` e o MySQL da produção não usa TLS:
     o serviço pede a chave pública do servidor (`get-server-public-key=1` no
     arquivo de opções do cliente, `infra/backup/comum.sh`). Sem isso, o
     primeiro login depois de um restart do MySQL falhava com "não conectou no
     MySQL". Quando a conexão falha, o log do serviço traz a mensagem do
     próprio mysql (sem a senha).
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
   VOLUMES=/volumes/storage /volumes/documents /volumes/avatars /volumes/companies /volumes/workspaces /volumes/manual-covers
   PING_URL=<URL do monitor, passo 5>
   CONNECT_URL=<endereço do Connect, passo 7>
   CONNECT_TOKEN=<chave bkp_… do passo 7>
   ```
   As seis pastas: `/volumes/documents` (o volume `documents-uploads`) ficou
   fora da lista até 09/12/2026 (FUN-1296); a tela de backup marca em vermelho
   a pasta que faltar.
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
   **Ligar ao Slack** (configuração do Healthchecks, fora do código): no
   Healthchecks, "Integrations" › "Slack" › "Add Integration"; o Slack pede o
   canal (o de alertas da Tech). Depois, no monitor do backup, aba
   "Integrations", deixe o Slack ligado e use "Test!" para mandar uma mensagem
   de exemplo. A aba **Como está configurado** da tela repete estes passos e
   mostra se o serviço tem `PING_URL`.
6. **Primeira rodada**, no console do serviço: `/opt/backup/agendar.sh backup`,
   depois `/opt/backup/agendar.sh teste` e `/opt/backup/agendar.sh lista`.
7. **A tela do Connect** (opcional, mas é ela que mostra as cópias): em
   Configurações › Plataforma › Backup › aba **Como está configurado**, um
   Super Admin clica em "Criar chave". A chave (`bkp_…`) aparece uma vez só:
   cole em `CONNECT_TOKEN`. Em `CONNECT_URL`, o endereço do Connect — pela rede
   interna do EasyPanel (`http://<nome-do-serviço-do-connect>:3000`) ou o
   público (`https://app.<domínio>`). Reinicie o serviço de backup e confira,
   na mesma aba, o "Último contato do serviço" (ele pergunta por pedidos a cada
   5 minutos). Sem as duas variáveis, o serviço funciona como antes.

Restaurar exige também a `SECRETS_ENCRYPTION_KEY` e a
`OAUTH_TOKENS_ENCRYPTION_KEY` da produção (sem elas, as integrações e os tokens
cifrados no banco não abrem). As duas ficam no gerenciador de senhas, junto com
a senha do restic, e o gerenciador não pode depender de uma pessoa só.

## A tela de backup no Connect (FUN-1296)

`/admin/backup`, em Configurações › **Plataforma** (a área que se chamava
"Clientes e planos"), só para o Super Admin, com um atalho "Backup" no menu da
Tech que também só o Super Admin vê. O backup é do Connect inteiro, de todos
os escritórios: a tela é de plataforma, os dados dela não têm escritório, e a
página, as ações e a leitura conferem o Super Admin no servidor.

- **No alto:** a situação numa frase ("Tudo em dia" ou o problema), a última
  cópia boa, o tamanho no R2 com o custo estimado, a próxima cópia, o último
  teste de restauração e a tira dos últimos 14 dias.
- **Abas:** Cópias (com o que entrou e os comandos para baixar pelo notebook),
  Testes, Backup manual, Passos à mão e Como está configurado (só leitura,
  mais a chave do serviço e a ligação Healthchecks → Slack).
- **Ações (só Super Admin):** "Fazer cópia agora" e "Teste de restauração
  agora" deixam um **pedido**; o serviço o busca em até 5 minutos. Um pedido
  aberto por tipo. Baixar e restaurar **não** acontecem pela tela: o Connect
  nunca tem a senha do restic nem a chave do R2; a tela mostra o comando pronto
  e o roteiro do incidente.
- **Avisos:** a falha de uma cópia ou de um teste vira aviso no sino dos Super
  Admins. O silêncio (o serviço parou) continua com o Healthchecks.

### A conversa entre o serviço e o Connect

| Rota | Quem chama | O que faz |
|---|---|---|
| `POST /api/plataforma/backup/relatorio` | o serviço, no fim de cada backup e de cada teste | grava a rodada, atualiza a lista de cópias e fecha o pedido que ela atendeu. Até 512 KiB. |
| `POST /api/plataforma/backup/pedidos` | o agendador, a cada 5 minutos | devolve `{ "pedido": { "id", "tipo" } }` ou `{ "pedido": null }` |

As duas pedem `Authorization: Bearer bkp_<64 hex>` — a chave criada na tela,
guardada no Connect só pelo SHA-256 — e passam pelo proxy sem sessão (só estes
dois POSTs). Chave errada: 401. Relatório repetido (a mesma rodada) não grava
de novo. O relatório leva datas, tamanhos, códigos de cópia, pastas, nomes de
tabela e contagens (`restic backup --json`, `restic snapshots --json`,
`restic stats --json` e o manifesto); o motivo da falha vai cortado em 500
letras. Nada de dado de cliente, senha ou chave.

Para simular o serviço (teste no localhost), com a chave criada na tela:

```
curl -X POST http://localhost:3000/api/plataforma/backup/pedidos -H "Authorization: Bearer bkp_…"
curl -X POST http://localhost:3000/api/plataforma/backup/relatorio -H "Authorization: Bearer bkp_…" -H "Content-Type: application/json" --data-binary @relatorio.json
```

## Teste trimestral de "dia ruim"

1. No notebook: `restic -r <repositório> snapshots`, com as chaves do
   gerenciador de senhas.
2. `restic dump latest connect41.sql --tag mysql` para um MySQL **local**, no
   banco `connect41_restaurado`.
3. Subir o Connect local contra esse banco e abrir três telas: empresas, acervo
   fiscal e Arquivos.
4. Restaurar um arquivo dos volumes:
   `restic restore latest --tag volumes --include <caminho> --target <pasta>`.
5. Anotar a data e o tempo total no Controle interno, e marcar "Feito hoje" no
   passo da aba **Passos à mão** da tela de backup.

## Cópia do bucket dos Arquivos (MIG-1120)

Desde o passo A do MIG-1120, os Arquivos podem ficar no bucket R2 `connect41-arquivos` (`docs/ARQUIVOS-NO-R2.md`), e o restic copia volumes, não buckets. Por isso, a rodada também copia o bucket dos Arquivos para um segundo bucket, com o rclone (`infra/backup/copiar-arquivos.sh`; decisão do Kauan em 11/12/2026):

- `connect41-arquivos-copia/atual/`: o espelho do bucket dos Arquivos;
- `connect41-arquivos-copia/apagados/<AAAA-MM-DD>/`: o que saiu do bucket ou foi trocado naquele dia. Nada some na hora. As pastas com mais de `RETER_APAGADOS_DIAS` (padrão 365) saem.
- **Duas chaves próprias, nenhuma é a da app:** uma só de leitura no `connect41-arquivos` e uma de leitura e escrita só no `connect41-arquivos-copia`. Quem tiver a chave da app apaga os Arquivos, mas não alcança a cópia.
- **Travas:**
  - se a lista do bucket falhar, ou vier vazia com o espelho cheio, a rodada falha sem mexer em nada;
  - acima de `ARQUIVOS_MAX_APAGAR` (padrão 5000) saídas numa rodada, o rclone para.
  Toda falha da cópia derruba a rodada: vem o aviso do Healthchecks e o do sino.
- O banco (os ponteiros `s3:` do `DriveFile`) continua no restic. Para restaurar, use o dump do mesmo dia e o `atual/` da cópia, mais o `apagados/` dos dias seguintes, se o arquivo saiu depois.

### Ligar

1. Na Cloudflare:
   - bucket `connect41-arquivos-copia`: Standard, privado, sem domínio, sem r2.dev e sem regra de ciclo de vida;
   - token `connect41-arquivos-copia-leitura`: **Object Read only**, só no `connect41-arquivos`;
   - token `connect41-arquivos-copia-escrita`: **Object Read & Write**, só no `connect41-arquivos-copia`.
   Os dois com o filtro de IP da máquina da app.
2. No serviço de backup do EasyPanel, as variáveis abaixo e o redeploy:
   ```
   ARQUIVOS_S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
   ARQUIVOS_ORIGEM_BUCKET=connect41-arquivos
   ARQUIVOS_ORIGEM_ACCESS_KEY_ID=<token de leitura>
   ARQUIVOS_ORIGEM_SECRET_ACCESS_KEY=<token de leitura>
   ARQUIVOS_COPIA_BUCKET=connect41-arquivos-copia
   ARQUIVOS_COPIA_ACCESS_KEY_ID=<token de escrita>
   ARQUIVOS_COPIA_SECRET_ACCESS_KEY=<token de escrita>
   ```
3. No console do serviço: `/opt/backup/agendar.sh arquivos`. Isso roda só a cópia e termina com "cópia dos Arquivos ok: espelho: N arquivos…". Depois, a cópia roda junto com o backup das 03:15, e o resumo vai no ping do Healthchecks e no relatório ao Connect (campo `arquivos`: número de arquivos e bytes do espelho, o que foi para `apagados/` no dia e o bucket; `null` com a cópia desligada). A tela de backup mostra isso no "O que entrou" de cada cópia e em "Como está configurado"; o serviço de antes desta mudança não manda o campo, e a tela diz "Sem relatório".

Sem `ARQUIVOS_ORIGEM_BUCKET`, a cópia fica desligada e o backup segue como antes.

### Restaurar um arquivo

Do notebook, com o rclone e uma chave que leia o `connect41-arquivos-copia`. As chaves vão por variável do terminal, nunca na linha do comando:

```
$env:RCLONE_S3_ACCESS_KEY_ID = Read-Host "Access Key ID"
$s = Read-Host "Secret" -AsSecureString; $env:RCLONE_S3_SECRET_ACCESS_KEY = [Net.NetworkCredential]::new('', $s).Password
rclone copy ":s3:connect41-arquivos-copia/atual/drive/<tenant>/<arquivo>" . --s3-provider Cloudflare --s3-endpoint https://<account-id>.r2.cloudflarestorage.com --s3-no-check-bucket
```

O caminho é o `storageKey` do `DriveFile` sem o `s3:`, com `drive/` na frente. Para devolver ao bucket dos Arquivos, suba o arquivo de volta para o mesmo caminho com a chave da app.

## Cópia do bucket dos XMLs do SPED (MEL-890)

O motor do SPED (repositório `sped_generator`, `docs/XML-VAULT-NO-BUCKET.md`) leva os XMLs do MySQL dele para o bucket R2 `sped-xml-vault`, em pacotes de até 64 MB (cerca de 138 GB no total). Depois do `--esvaziar`, o XML só existe ali. **Nenhum mês é esvaziado antes de esta cópia estar ligada e com a última rodada ok.**

É a mesma cópia do bucket dos Arquivos (`copiar_um_bucket`, em `copiar-arquivos.sh`), chamada por `infra/backup/copiar-sped.sh`:

- `sped-xml-vault-copia/atual/`: o espelho; `sped-xml-vault-copia/apagados/<AAAA-MM-DD>/`: o que saiu ou foi trocado. **Os apagados não são limpos** (`SPED_RETER_APAGADOS_DIAS=0`): pacote não deveria sair, e o que sair pode ser a única cópia.
- **Só vai o que falta.** A comparação é pelo tamanho e pelo MD5, que o R2 já devolve na lista do bucket: um pacote igual não é baixado nem relido. Comparar só o tamanho custaria o mesmo e deixaria passar um pacote trocado por outro do mesmo tamanho.
- **Depois do backup e em segundo plano.** A primeira cópia leva horas. O agendador a começa quando o backup termina, tenha ele dado certo ou não, com a rede limitada a `SPED_LIMITE_DE_BANDA` (padrão `30M`, MB por segundo). Com 138 GB já no bucket, seria perto de 1h20 no limite, se a rede der conta.
- **Uma por vez.** Com uma em andamento, a outra sai sem fazer nada. Passando de 20 horas, avisa. Interrompida por um redeploy, a próxima continua do que falta.
- **Uma falha não derruba a outra.** A falha do SPED avisa à parte, e o backup do banco e a cópia dos Arquivos seguem. O contrário também vale.
- **Travas:** origem vazia ou ilegível não mexe no espelho, e acima de `SPED_MAX_APAGAR` (padrão 20) saídas numa rodada o rclone para e avisa.

### Ligar

1. Na Cloudflare:
   - bucket `sped-xml-vault-copia`: Standard, privado, sem domínio, sem r2.dev e sem regra de ciclo de vida;
   - token `sped-xml-vault-copia-leitura`: **Object Read only**, só no `sped-xml-vault`;
   - token `sped-xml-vault-copia-escrita`: **Object Read & Write**, só no `sped-xml-vault-copia`.
   Os dois com o filtro de IP `185.139.1.146`, a máquina do serviço de backup. O token `sped-xml-vault-motor` não serve aqui: quem o tiver não pode alcançar a cópia.
2. No serviço de backup do EasyPanel, as variáveis abaixo e o deploy (a imagem precisa ser montada de novo: entrou um script):
   ```
   SPED_ORIGEM_BUCKET=sped-xml-vault
   SPED_ORIGEM_ACCESS_KEY_ID=<token de leitura>
   SPED_ORIGEM_SECRET_ACCESS_KEY=<token de leitura>
   SPED_COPIA_BUCKET=sped-xml-vault-copia
   SPED_COPIA_ACCESS_KEY_ID=<token de escrita>
   SPED_COPIA_SECRET_ACCESS_KEY=<token de escrita>
   ```
   O endereço é o do `ARQUIVOS_S3_ENDPOINT`; `SPED_S3_ENDPOINT` só se for outra conta.
3. No console do serviço: `/opt/backup/agendar.sh sped`. Termina com "cópia do SPED ok: espelho: N arquivos…". Se o console fechar no meio de uma cópia longa, rode de novo: ela continua.
4. Opcional, recomendado: um check próprio no Healthchecks (diário, com 24 h de tolerância) na variável `SPED_PING_URL`. Sem ele, só a falha avisa, pelo `PING_URL` do backup, e ninguém fica sabendo se a cópia parar de rodar.

A última cópia que terminou aparece em Configurações › Plataforma › Backup › Como está configurado, com a hora. O serviço a manda no relatório do backup seguinte (campo `sped`), então o resultado da madrugada chega à tela no dia seguinte, ou na próxima "Fazer cópia agora".

Sem `SPED_ORIGEM_BUCKET`, a cópia fica desligada e nada muda.

### O que esta cópia não cobre

**Os pacotes não abrem sozinhos.** O lugar de cada XML dentro do pacote (`xml_pacotes`, `xml_no_bucket`) e os dicionários de compressão (`dicionarios_compressao`) estão no MySQL do SPED. Quem os copia é o **backup do banco do SPED**, na seção seguinte. Antes do primeiro `--esvaziar`, os dois precisam estar ligados e com a última rodada ok.

### Restaurar um pacote

Como no bucket dos Arquivos, com uma chave que leia o `sped-xml-vault-copia`: o caminho é `atual/` mais o `objeto` de `xml_pacotes` (por exemplo `atual/cte_documentos/2501/<CNPJ>/0001.pack`). Suba de volta ao `sped-xml-vault`, no mesmo caminho sem o `atual/`, e rode o `--conferir` do mês.

## Backup do banco do SPED

O banco do motor do SPED (`xml_vault`) não tinha backup nenhum até 16/12/2026. Quem o faz é este mesmo serviço, com `infra/backup/backup-sped-banco.sh`, num repositório restic **só dele**: outro bucket, outra chave e outra senha. Quem tiver as do Connect não alcança o do SPED, e o contrário também. Sem `SPED_BANCO_MYSQL_HOST`, fica desligado.

### O que entra

| Arquivo no repositório | O que é | Quando | Guarda |
|---|---|---|---|
| `banco.estrutura.sql` | o `CREATE` de todas as tabelas | todo dia | 14 diários, 8 semanais, 12 mensais |
| `banco.pequenas.sql` | **todas as tabelas, menos as das linhas de baixo** (59 em 16/12): classificações, decisões, questões fiscais, créditos, ajustes, saldos, cadastros, de-paras, fila, notas canceladas e excluídas, pagamentos, NFS-e, livros, `xml_pacotes`, `dicionarios_compressao`… | todo dia | idem |
| `banco.manifesto.json` | as contagens dessas tabelas, para o teste | todo dia | idem |
| `pesadas.<tabela>.sql` | `speds_gerados`, `speds_dominio`, `documentos_apoio`, `paginas_documento_apoio` | quarta e domingo | 3 últimas e 3 mensais |
| `indice.<tabela>.<AAMM>.tsv` | `xml_no_bucket`: onde cada XML mora nos pacotes, um arquivo por mês | quando o mês ganha pacote | 3 últimas |
| `linhas.<tabela>.<AAMM>.tsv` | `cte_documentos` e `nfe_documentos` **sem o `xml_raw`** (chave, dicionário, rota, destinatário, data), um arquivo por mês | os 2 meses mais novos, quarta e domingo; os outros, uma vez por mês | 2 últimas |

- **Tabela nova do motor entra sozinha** nas pequenas: a lista é a do banco, menos as citadas.
- **Por que as pesadas não vão todo dia:** têm de alguns GB para cima (em outubro, `documentos_apoio` tinha 4,4 GB e `paginas_documento_apoio`, 1,7 GB; `speds_gerados` tinha 2 GB em agosto e cresce a cada geração). O SPED gerado até daria para gerar de novo, mas o arquivo que foi entregue é prova do que se entregou, e o documento enviado pelo painel pode não existir em outro lugar. Até 4 dias deles podem se perder; `SPED_BANCO_DIAS_DAS_PESADAS="1 2 3 4 5 6 7"` muda para todo dia.
- **Por que os meses em arquivos separados:** são 68 milhões de linhas, e o índice deve chegar a uns 11 GB. Mês fechado não muda, então não é copiado de novo toda noite, e nenhuma consulta fica horas aberta no banco.

### O que NÃO entra

- **O XML em si** (`xml_raw`, uns 107 GB). Ele é guardado pelo bucket `sped-xml-vault` e pela cópia dele. **Enquanto um mês não foi empacotado, o XML dele só existe no banco**, sem cópia. Isso vale para os CT-e até a migração acabar e, sempre, para o mês corrente e os documentos em gzip, que não vão para o bucket.
- Procedures e eventos: o motor não tem.

### Como roda

- **Depois do backup do Connect, em segundo plano, e antes da cópia do bucket do SPED**: nunca dois pesados do agendador ao mesmo tempo. Se uma cópia do bucket ainda estiver rodando, só as partes do dia a dia vão, e as grandes ficam para a noite seguinte.
- **Sem travar o motor:** `--single-transaction --quick`, sem `LOCK`, uma parte por consulta, no máximo 2 h cada uma (`SPED_BANCO_LIMITE_POR_PARTE`). Depois de 4 h (`SPED_BANCO_LIMITE_MIN`), não começa parte nova. A primeira rodada pode levar mais de uma noite; ela continua do que falta.
- **Cópia pela metade não existe:** o restic só guarda se a consulta chegou ao fim.
- **Ordem:** pequenas, índice, pesadas e linhas, do que mais faz falta para o que menos faz.
- **Falha:** avisa no check próprio, e o backup do Connect e as cópias dos buckets seguem. O contrário também.
- **Domingo:** prune, check de 5% dos dados e a soma das linhas copiadas contra o total do banco.
- **Dia 1:** o teste de restauração sobe um MySQL temporário dentro do serviço, restaura a estrutura e as pequenas, confere as contagens e, com mês no bucket, abre um XML de verdade só com o que está guardado (pacote, índice, linha e dicionário).

### Ligar

1. **Usuário de leitura no MySQL do SPED**, como root. Gere a senha com `openssl rand -hex 24` e guarde-a no gerenciador antes:
   ```sql
   CREATE USER 'sped_backup'@'%' IDENTIFIED BY '<senha gerada>' REQUIRE SSL;
   GRANT SELECT, SHOW VIEW, TRIGGER ON xml_vault.* TO 'sped_backup'@'%';
   ```
   `'%'` porque o MySQL do Docker pode não enxergar o IP de quem chega; quem limita a origem é o firewall, que só aceita a máquina da app (e o escritório). O `mysqldump` 9.7 avisa no log que não leu `column_masking_policy`: é da edição Enterprise, e o dump segue.
2. **Na Cloudflare:**
   - bucket `sped-backup`: Standard, privado, sem domínio, sem r2.dev e sem regra de ciclo de vida;
   - token `sped-backup-restic`: **Object Read & Write**, só no `sped-backup`, com o filtro de IP `185.139.1.146`.
3. **Senha do repositório:** `openssl rand -base64 48`, no gerenciador de senhas **antes** de seguir. Sem ela, nenhuma cópia abre.
4. **No serviço de backup do EasyPanel**, as variáveis e o deploy (a imagem precisa ser montada de novo):
   ```
   SPED_BANCO_MYSQL_HOST=<host do banco>
   SPED_BANCO_MYSQL_PORT=3350
   SPED_BANCO_MYSQL_USER=sped_backup
   SPED_BANCO_MYSQL_PASSWORD=<senha do passo 1>
   SPED_BANCO_RESTIC_REPOSITORY=s3:https://<account-id>.r2.cloudflarestorage.com/sped-backup/xml_vault
   SPED_BANCO_RESTIC_PASSWORD=<senha do passo 3>
   SPED_BANCO_AWS_ACCESS_KEY_ID=<token do passo 2>
   SPED_BANCO_AWS_SECRET_ACCESS_KEY=<token do passo 2>
   SPED_BANCO_PING_URL=<check próprio no Healthchecks: 1 dia, com 12 h de tolerância>
   ```
   Sem `SPED_BANCO_PING_URL`, só a falha avisa (no check do Connect), e ninguém fica sabendo se o backup parar de rodar.
5. **Primeira rodada**, no console do serviço e com o SPED sem gerar: `/opt/backup/agendar.sh sped-banco`. O certo é aparecer "N tabelas pequenas guardadas" nos primeiros minutos e, no fim, "banco do SPED ok". Se o console fechar, ela para; a rodada da noite continua.
6. **Conferir:** `/opt/backup/agendar.sh sped-banco lista` e `/opt/backup/agendar.sh sped-banco teste`, que termina com "teste do banco do SPED ok".

Para copiar tudo de uma vez, sem o limite de 4 h: `/opt/backup/agendar.sh sped-banco tudo`.

**Antes de um `--esvaziar`**, rode `/opt/backup/agendar.sh sped-banco` e confira na lista se há `indice.<tabela>.<AAMM>.tsv` e `linhas.<tabela>.<AAMM>.tsv` do mês, e se a cópia do bucket (`/opt/backup/agendar.sh sped`) terminou ok depois do último pacote.

### Restaurar

**Uma tabela ou um dado perdido:** do serviço ou do notebook, com as variáveis do repositório do SPED, baixe o dump do dia e restaure num banco **à parte**. Depois copie só o que falta:
```
restic dump --host sped --tag pequenas latest /banco.pequenas.sql > pequenas.sql
```

**O banco inteiro**, num MySQL 9.7 novo e com um banco vazio:
1. No servidor de destino: `SET GLOBAL local_infile = 1; SET GLOBAL max_allowed_packet = 1073741824;`
2. No console do serviço de backup, um arquivo de opções com o acesso ao destino (`[client]`, `host`, `port`, `user`, `password`), com `chmod 600`.
3. `/opt/backup/restaurar-sped-banco.sh completo <arquivo> <banco>`. Ele se recusa a escrever num banco que já tenha tabelas.
4. Confira o que voltou sem XML, por não estar em pacote:
   ```sql
   SELECT SUBSTRING(d.chave, 3, 4) AS mes, COUNT(*) FROM cte_documentos d
   LEFT JOIN xml_no_bucket b ON b.tabela = 1 AND b.chave = d.chave
   WHERE d.xml_raw = '' AND b.chave IS NULL GROUP BY mes;
   ```
   (`nfe_documentos` e `tabela = 2` para as NF-e.) Esses precisam ser extraídos de novo, no Mercado Livre ou no SIEG, se ainda estiverem disponíveis.
5. Aponte o motor para o banco novo, com as `XMLS_S3_*` do bucket, e gere um SPED já conhecido para comparar.

## Restaurar de verdade (incidente)

1. Parar o serviço do Connect, para não haver escrita no banco que vai ser
   substituído.
2. Escolher o snapshot: `/opt/backup/agendar.sh lista`, ou na aba Cópias da
   tela de backup ("Ver o que entrou" traz o código e os comandos prontos para
   o notebook).
3. Restaurar num banco **novo** (`connect41_restaurado`), conferir, e só então
   trocar a `DATABASE_URL`. Nunca por cima do banco atual sem antes copiá-lo.
4. Volumes: `restic restore <id> --target /`, com o serviço do Connect parado.

## Custos

Dump comprimido na casa das centenas de MB, volumes em poucos GB: com a
retenção acima, fica perto dos 10 GB grátis do R2 e, acima disso,
US$ 0,015/GB-mês, com download grátis. O backup diário da VPS na Hostinger é
um adicional pago (a página de ajuda cita US$ 6/mês) e não substitui este.

O backup do banco do SPED deve ficar entre 10 e 30 GB no começo (estimativa: depende dos SPEDs gerados), menos de US$ 0,50 por mês.

A cópia do bucket do SPED soma o tamanho do `sped-xml-vault`: com 138 GB, perto
de US$ 2 por mês, além do mesmo valor do bucket original.

## Perguntas em aberto

1. O `DATABASE_URL` do Connect no EasyPanel usa o host público do banco?
   (Respondido em 06/12: sim, pela internet.)
2. Os volumes do Connect são do tipo *Volume* ou *Bind*? Quais os nomes? Isso
   define como o serviço de backup os monta.
3. Existe SSH na VPS da Hostinger? (Muda o túnel do `migrate deploy` em
   `docs/BANCO-REDE.md`.)
4. Qual alerta: Healthchecks.io, Uptime Kuma ou n8n?
5. Quem guarda a senha do restic além do Kauan? (Na tela: o passo à mão "A
   senha do restic com duas pessoas", a cada 6 meses.)

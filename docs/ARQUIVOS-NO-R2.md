# Arquivos no bucket R2 (MIG-1120, passo A)

Desde 10/12/2026 os Arquivos do Connect (módulo Drive, `storage/drive`) podem gravar num bucket R2 da Cloudflare em vez do disco do container. As outras pastas de `storage/` (pendências, conversas, chamados, Contábil Core etc.) continuam no disco.

## Como funciona

- A camada é a mesma de sempre, `criarArmazenamento` (`src/lib/financeiro/pendencias/armazenamento.ts`). Só a pasta listada em `PASTAS_NO_S3` (hoje, `drive`) pode ir para o bucket.
- O cliente S3 é `src/lib/arquivos/s3.mjs`: assinatura AWS SigV4 feita ali, sem o SDK da AWS, para gravar (PUT), ler (GET), conferir (HEAD) e apagar (DELETE). O hash do corpo vai assinado, então o R2 recusa um envio que chegue diferente do que saiu.
- **O ponteiro diz onde o arquivo está.** `DriveFile.storageKey`:
  - `<tenantId>/<uuid>.<ext>`: no disco, em `storage/drive/`;
  - `s3:<tenantId>/<uuid>.<ext>`: no bucket, no objeto `drive/<tenantId>/<uuid>.<ext>`.
- Disco e bucket convivem: a leitura segue o ponteiro, e a gravação nova vai para o bucket quando as variáveis existem.
- Não há migration de banco: o formato da coluna é o mesmo (texto até 255).

## Limite por arquivo (passo D, 11/12/2026)

- Com as quatro variáveis, o limite por arquivo dos Arquivos é **100 MB**; sem elas, continua **10 MB**. Quem decide é `tamanhoMaximoNoDrive()` (`src/lib/drive/limiteServidor.ts`), usado no envio pela tela, no portal, na API (`/api/v1/arquivos`), na pasta de rede e no "Guardar também em Arquivos". A tela recebe o limite do servidor junto dos dados da pasta.
- O proxy guarda até **101 MB** de corpo (`proxyClientMaxBodySize` em `next.config.ts`). O valor vale para o app inteiro: o Next não tem esse teto por rota.
- O robô da pasta de rede manda até 100 MB por padrão (`tamanhoMaximoMb` na configuração, docs/PASTA-DE-REDE.md).
- Tipos aceitos desde o passo D, só para baixar: RTF, XLSM (Excel com macro), SPED (`.sped`, texto que começa no registro `|0000|`) e os arquivos dos programas da Receita (`.REC`, `.DEC`, `.DBK`, pela extensão, recusando o que começa como executável, script ou página). Desde 16/12/2026 entram também o extrato de banco em `.xls` que é só uma tabela HTML, sem nada ativo, e o `.csv` com caracteres nulos soltos. Regras em `src/lib/drive/tipoDoArquivo.ts`.

## Download em fluxo (12/12/2026)

Com arquivo de até 100 MB, ler o arquivo inteiro e copiar para a resposta ocupava duas vezes o tamanho na memória do servidor a cada download. Agora o download sai aos pedaços:

- `abrirAnexo(fileUrl)` (`src/lib/financeiro/pendencias/armazenamento.ts`) devolve `{ stream, tamanho }`: do disco, lido 256 KB por vez e só quando quem baixa pede; do bucket, o corpo do GET (`abrir` em `src/lib/arquivos/s3.mjs`) repassado como veio. As checagens são as do `lerAnexo`: caminho fora da pasta, ponteiro `s3:` adulterado, variáveis faltando ou erro do bucket viram "não encontrado", com log.
- Quem usa: o download da equipe (`/api/arquivos/[id]`), o do portal (`/portal/arquivos/[id]`), o conteúdo pela API (`/api/v1/arquivos/{id}/conteudo`) e o zip da pasta (cada arquivo entra no zip aos pedaços). A resposta leva os cabeçalhos de antes (anexo, `nosniff`, prévia inline só para PDF e imagem, `Cache-Control`) e o `Content-Length`.
- `lerAnexo` continua para quem precisa dos bytes: o anexo de e-mail, a prévia, a IA.
- O tempo-limite de dois minutos do GET no bucket vale até a resposta chegar; o corpo vai no ritmo de quem baixa. Quem cancela o download cancela a leitura (fecha o arquivo no disco ou a conexão com o bucket).
- **Sem `Range`**, de propósito. O navegador baixa o arquivo inteiro, como já baixava, e a prévia de PDF abre depois de baixar. Para ter `Range`, cada pedaço que o leitor de PDF pede viraria uma chamada à rota, e no portal cada chamada grava uma prova de acesso (`DriveFileAccess`): uma abertura viraria dezenas de registros. Se um dia valer a pena (retomar download grande), a rota precisa responder 206 só para quem pediu intervalo e gravar a prova só no pedido que começa no byte 0.
- O "Do Connect" (anexos dos outros módulos) segue lendo os bytes inteiros: esses arquivos ficam no disco e vão até 10 MB.

## Variáveis (EasyPanel do serviço do Connect)

| Variável | Valor |
|---|---|
| `ARQUIVOS_S3_ENDPOINT` | `https://<account-id>.r2.cloudflarestorage.com` (sem o bucket e sem barra no fim) |
| `ARQUIVOS_S3_BUCKET` | `connect41-arquivos` |
| `ARQUIVOS_S3_ACCESS_KEY_ID` | o Access Key ID do token `connect41-app-arquivos` |
| `ARQUIVOS_S3_SECRET_ACCESS_KEY` | o Secret do mesmo token |

- Sem `NEXT_PUBLIC_`: o servidor lê as variáveis a cada uso, em tempo de execução. O build não as recebe e não precisa delas.
- Faltando qualquer uma, os envios novos vão para o disco, como antes.
- **Tirar as variáveis depois da migração deixa os arquivos `s3:` sem abrir.** O servidor registra `[lerAnexo] … faltam as variáveis ARQUIVOS_S3_*` no log, e a tela responde "não encontrado".
- O token: Account API token, **Object Read & Write**, só no bucket `connect41-arquivos`, com filtro de IP da máquina da app. A app precisa apagar (lixeira e exclusão de cadastro).

## Antes de ligar

- [x] **Backup do bucket decidido** (11/12/2026): cópia diária para o `connect41-arquivos-copia`, com o que sai guardado em `apagados/<data>` (`docs/BACKUP.md`, "Cópia do bucket dos Arquivos").
- [ ] Cópia do bucket ligada no serviço de backup e a primeira rodada (`/opt/backup/agendar.sh arquivos`) ok. Ligue-a junto com as variáveis daqui, no mesmo dia.
- [ ] Bucket `connect41-arquivos` criado: Standard, privado, sem domínio, sem r2.dev, sem regra de ciclo de vida.
- [ ] Versão com este código no ar.

## Ligar

1. EasyPanel › serviço do Connect › Environment: as quatro variáveis. Redeploy.
2. Pela tela dos Arquivos, enviar um arquivo de teste numa pasta do escritório de teste.
3. Na Cloudflare (R2 › `connect41-arquivos` › Objects): conferir o objeto em `drive/<tenantId>/`.
4. Abrir e baixar o arquivo pela tela. Mandar para a lixeira e restaurar.

## Migrar o que já está no disco

O script é `scripts/arquivos-para-o-r2.mjs`. Ele vai na imagem e roda com `node`, no console do serviço do Connect no EasyPanel: o volume de `storage/` só existe lá, e as variáveis já estão no container.

- O Dockerfile copia para a imagem o script, os dois `.mjs` de `src/lib/arquivos/` e o pacote `mariadb` com as dependências dele, em `scripts/node_modules`. O standalone do Next não traz o `mariadb` como pacote.
- Ao atualizar o `mariadb` no package.json, conferir se ele ganhou dependência nova em tempo de execução. Se ganhou, ela entra na lista do Dockerfile.

```sh
node scripts/arquivos-para-o-r2.mjs --previa
```

- Só lê. Mostra:
  - quantos arquivos o banco tem (lixeira inclusa);
  - quantos já estão no bucket;
  - quantos vão subir, com o total em GB;
  - quantos estão sem o arquivo no disco e quantos têm o ponteiro fora do formato, com os ids das linhas.
- Não mostra nome de arquivo.

```sh
node scripts/arquivos-para-o-r2.mjs --aplicar --limite=20
node scripts/arquivos-para-o-r2.mjs --aplicar
```

- Por arquivo: sobe, lê de volta do bucket, confere o SHA-256 com o do disco e **só então** troca o ponteiro para `s3:`.
- A troca do ponteiro é condicional (`UPDATE … WHERE storageKey = <o antigo>`). Se a linha foi apagada enquanto o arquivo subia, o objeto sai do bucket.
- `--limite=N` faz um ensaio com os N primeiros. `--paralelo=N` muda quantos sobem ao mesmo tempo (padrão 4).
- **Não apaga o arquivo local.** Pode ser interrompido e rodado de novo: o que já tem `s3:` é pulado.
- Sai com código 1 se algum arquivo deu erro. O ponteiro desses fica o antigo, e o arquivo continua abrindo do disco.

Para rodar localmente (com o banco local e o `storage/drive` da máquina), da raiz do projeto:

```sh
node --env-file=.env scripts/arquivos-para-o-r2.mjs --previa
```

## Depois

- [ ] Conferir pela tela que arquivos antigos abrem (amostra de empresas diferentes).
- [ ] `--previa` de novo: "a subir" volta zerado.
- [ ] O volume `storage/drive` só é limpo depois de uma semana sem erro, à mão.

## Miniaturas da grade (18/12/2026, MEL-1478)

A grade dos Arquivos mostra a primeira página do PDF e a foto reduzida. A
miniatura é um WebP de até 320 px, gravado pelo mesmo armazenamento do arquivo
(no bucket, `drive/<tenantId>/<uuid>.webp`; sem as variáveis, `storage/drive`),
e a chave fica em `drive_files.thumbnailKey` (`thumbnailAt` diz quando foi
tentada). Sai junto com o arquivo quando a lixeira vence ou a empresa é excluída.

- **Arquivo novo**: `guardarArquivo` (tela, portal, API, pasta de rede e o que os
  módulos guardam) põe a miniatura numa fila do próprio processo, uma por vez,
  até 200 esperando; o envio responde sem esperar e não cai se ela falhar.
- **Arquivos antigos**: rodada única, retomável, de qualquer computador com o
  `.env` da produção (o `DATABASE_URL` e as quatro `ARQUIVOS_S3_*`):

  ```
  npx prisma generate
  npx tsx --env-file=.env scripts/miniaturas-dos-arquivos.ts --simular
  npx tsx --env-file=.env scripts/miniaturas-dos-arquivos.ts --limite=500
  npx tsx --env-file=.env scripts/miniaturas-dos-arquivos.ts --limite=50000 --lote=100
  ```

  Começar pelo `--simular` (só conta) e por um `--limite` pequeno, conferir na
  grade, e depois o resto. Parou no meio, rodou de novo: continua de onde parou.
  `--refazer-falhas` tenta outra vez os que falharam. Imprime só contagens.
- **Na imagem Docker** nada muda: o `sharp` e o `@napi-rs/canvas` trazem o
  binário pronto para Linux glibc (node:26-slim) e entram no standalone pelo
  rastreio do Next (`serverExternalPackages` no next.config.ts).

## Desfazer

- Para voltar as gravações novas ao disco: apagar uma das variáveis e fazer o redeploy.
- O que já está em `s3:` continua precisando das variáveis para abrir. Para trazer de volta ao disco, o ponteiro volta a ser o sem `s3:`, se o arquivo local ainda existir. Não há script para isso: o local fica guardado justamente para esse caso.

## Testes

- `src/lib/arquivos/s3.test.ts`: a assinatura contra o exemplo publicado pela AWS, a leitura das variáveis e o cliente contra o S3 simulado (`s3Simulado.ts`, que confere a assinatura e o hash de cada chamada).
- `src/lib/financeiro/pendencias/armazenamento.s3.test.ts`: o disco como padrão, o bucket só na pasta `drive`, a convivência dos dois, o ponteiro adulterado e as falhas.
- Download em fluxo: `abrir` em `src/lib/arquivos/s3.test.ts`, `abrirAnexo` em `armazenamento.s3.test.ts`, a resposta em `src/lib/drive/resposta.test.ts` e `src/app/api/arquivos/[id]/route.test.ts`, o zip em `src/lib/drive/zip.test.ts` e a API em `src/lib/api-v1/onda1.test.ts` — inclusive o primeiro pedaço saindo antes do fim do arquivo.
- `src/lib/arquivos/migrarParaOBucket.test.ts`: a prévia, a troca do ponteiro só depois do SHA-256, o erro do bucket e a linha apagada no meio.
- Ensaio de 10/12/2026, fora do git: o script rodou contra um MySQL local de verdade (banco à parte, apagado no fim) e um S3 simulado servido por HTTP, também no layout da imagem (só o script, os `.mjs` e `scripts/node_modules`). Resultado: prévia, `--limite=1`, `--aplicar`, rodar de novo sem subir nada, disco intacto, e nenhuma senha ou chave na saída.
- Falta o teste contra o R2 de verdade: o primeiro envio pela tela, no passo "Ligar".

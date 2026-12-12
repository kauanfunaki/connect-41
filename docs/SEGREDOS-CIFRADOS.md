# Segredos cifrados no banco (MEL-1157)

O Connect guarda no banco segredos que precisa ler de volta: a configuração das
integrações (`TenantIntegration.configEnc`, com o certificado e a senha do Serpro),
a senha SMTP, a chave de IA, o cofre de senhas do Apoio (senha, usuário e
endereço) e a nota sigilosa dos Arquivos (`DriveFile.sigilosaCifrada`, MIG-1120:
o nome original do arquivo que trazia senha, só a Controladoria vê). Tudo em AES-256-GCM, com a chave `SECRETS_ENCRYPTION_KEY`
(`src/lib/crypto.ts`). Os tokens do Google e da Microsoft usam chave própria,
`OAUTH_TOKENS_ENCRYPTION_KEY` (MEL-1107), e não entram aqui.

O backup leva o banco inteiro para fora da VPS: sem a chave, o que está cifrado não
abre. Por isso a chave fica no gerenciador de senhas, nunca junto do backup.

## As variáveis

| Variável | Para quê |
|---|---|
| `SECRETS_ENCRYPTION_KEY` | A chave atual: cifra tudo o que se grava. **32 caracteres ou mais**, aleatória (`openssl rand -base64 48`). Curta, ausente ou igual ao valor de exemplo do `.env.example`, o servidor de produção não sobe. |
| `SECRETS_ENCRYPTION_KEY_PREVIOUS` | Opcional. A chave de antes, só para ler, durante uma troca. |
| `LINK_DE_DOCUMENTO_VALIDADE_DIAS` | Opcional. Validade do link público de documento, em dias (padrão 90). |

## O formato

O cifrado novo é `k2:<id>:<iv>:<tag>:<dados>`. O `<id>` são 8 caracteres de um hash
da chave derivada: dizem qual chave abre o valor, sem revelá-la. O formato de antes,
sem o prefixo (`<iv>:<tag>:<dados>`), continua lido: tenta a chave atual e depois a
anterior.

Chave que não abre o valor é erro à vista:
- a tela de Integrações abre, com "Chave errada" no selo e a mensagem no painel;
- o "Salvar" recusa e não grava nada (antes ele mesclava com uma configuração vazia
  e apagava a antiga);
- quem lê a configuração para rodar (robôs, leituras agendadas) falha com a mesma
  mensagem, em vez de dizer "falta App Key";
- o usuário e o endereço de uma senha do Apoio aparecem como "(não abre com a chave
  atual)".

## Trocar a chave

1. Gere a nova: `openssl rand -base64 48`. Guarde no gerenciador de senhas.
2. No EasyPanel: a chave atual vai para `SECRETS_ENCRYPTION_KEY_PREVIOUS`, a nova
   entra em `SECRETS_ENCRYPTION_KEY`. Deploy (ou reinício).
3. Confira: a tela de Integrações abre sem "Chave errada".
4. No notebook, com um `.env` com as **mesmas duas** chaves do EasyPanel e o
   `DATABASE_URL` da produção:
   ```powershell
   npx tsx --env-file=.env scripts/seguranca/recifrar-segredos.ts
   ```
   É só a prévia: por coluna, quantos estão na chave atual, quantos serão
   recifrados e quantos estão ilegíveis. Nada é gravado.
5. Com a prévia certa (ilegível: 0), regrave:
   ```powershell
   npx tsx --env-file=.env scripts/seguranca/recifrar-segredos.ts --aplicar
   ```
6. Rode a prévia de novo: "a recifrar: 0" em todas as colunas. Aí a
   `SECRETS_ENCRYPTION_KEY_PREVIOUS` pode sair do EasyPanel.

Para voltar atrás no meio: a chave antiga volta para a `SECRETS_ENCRYPTION_KEY`, e a
nova vai para a `_PREVIOUS`. Nada se perde enquanto as duas estiverem configuradas.

O link público de documento usa a chave atual para refazer o token (abaixo): depois
da troca, o próximo e-mail de cada envio leva um link novo. Os links já enviados
continuam abrindo até vencer ou até sair outro e-mail para o mesmo destinatário.

## O link público de documento (`/d/{token}`)

Até 07/12/2026 o token do link (32 bytes aleatórios) ficava em claro em
`ClientDocumentRecipient.token` e valia para sempre: quem tivesse um dump do banco
abria todos os documentos enviados. Agora (`src/lib/envios/linkDoDocumento.ts`):

- O banco guarda só o SHA-256 do token (`tokenHash`), e é por ele que o link é
  procurado.
- O token é refeito no servidor quando sai um e-mail: HMAC-SHA256 do id da linha
  com a `SECRETS_ENCRYPTION_KEY`. O lembrete e o reenvio mandam o mesmo link, sem
  guardar o token.
- O link vence em `expiresAt`: `LINK_DE_DOCUMENTO_VALIDADE_DIAS` (padrão 90) a
  partir do último e-mail. O lembrete e o "Reenviar" renovam o prazo. Vencido, a
  página mostra "Link inválido ou expirado", e o aceite e o download recusam. O
  portal do cliente não depende do link: o envio continua lá.

**Por que 90 dias.** A decisão é do Kauan; o padrão é longo de propósito, para não
cortar o cliente que abre o documento semanas depois. Para encurtar, basta a
variável no EasyPanel (vale para os próximos e-mails).

### A passagem dos links antigos

A migration `20261207160000_segredos_link_de_documento_e_cofre_cifrado` só muda a
estrutura (`tokenHash` e `expiresAt` novos, `token` opcional): o código anterior
continua funcionando com ela aplicada. Quando o servidor novo sobe, ele passa em
segundo plano cada token antigo para o hash e apaga o texto
(`src/lib/envios/tokensAntigos.ts`), com o prazo contado a partir dali. O
`recifrar-segredos.ts` faz o mesmo e mostra quantos faltam.

- **Os links já enviados continuam abrindo**, por 90 dias (ou o configurado)
  contados do deploy.
- Na primeira vez que sair um lembrete ou um "Reenviar" para um envio antigo, o
  link dele muda (o token antigo era aleatório e não dá para refazer): vale o do
  e-mail novo.
- Voltar o deploy depois disso deixa os links antigos sem abrir no código anterior
  (ele procura pelo texto, que já saiu). Nesse caso, reenviar os documentos
  pendentes.

A coluna `token` sai numa migration futura, depois que o servidor novo tiver
passado por todos.

## O que ficou de fora (e por quê)

- **Chave própria para o certificado do Serpro** (o `.pfx` e a senha dele ficam no
  mesmo `configEnc`, sob a mesma chave). Separar exigiria outra variável, outra
  rotação e outro script, e só ajuda se a `SECRETS_ENCRYPTION_KEY` vazar sozinha
  (sem o banco). Hoje a proteção que pesa é a chave fora do backup. Fica como
  decisão do Kauan: se quiser, segue o molde da `OAUTH_TOKENS_ENCRYPTION_KEY`.
- **Dados associados (AAD) com o escritório e a coluna**: impediria copiar um
  cifrado de uma linha para outra dentro do banco. Exige recifrar tudo com o
  contexto de cada linha e mudar a assinatura de toda leitura; pode vir numa
  segunda troca de formato (`k3:`), com o mesmo script.

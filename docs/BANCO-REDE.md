# Rede do banco: fechar a porta, cifrar a conexão e dar à app uma conta só sua

Situação em 06/12/2026 (MEL-1152): o MySQL do Connect fica numa VPS da
Hostinger, e a app, no EasyPanel de outra máquina. As duas conversam pela
internet, na porta publicada do banco, **sem TLS**, com a conta `mysql`@`'%'`.
Quem achar a porta pode tentar senha à vontade, e quem estiver no caminho lê as
consultas: CPF, folha, dados bancários e a própria senha do banco.

O objetivo:
- só a app (e o lugar de onde roda o `migrate deploy`) alcança a porta;
- a conexão vai cifrada, com o certificado do servidor conferido;
- a app usa uma conta que só lê e grava dados.

Regra de todos os passos: um de cada vez, cada um com como conferir e como
voltar atrás. Nada antigo sai antes de o novo estar provado. O endereço do banco
não vai para este repositório, que é público: onde aparece `<host-do-banco>`,
use o da `DATABASE_URL`.

## Passo 0: backup antes de mexer

Rode o backup manual (`scripts/banco/backup-manual.ps1`, que tem que terminar
em "BACKUP OK") e crie um snapshot no painel da Hostinger: hPanel → VPS →
Gerenciar → Backups e monitoramento → Snapshots e backups → Criar snapshot.

## Passo 1: levantamento, só leitura (15 minutos)

1. **Quem conecta hoje.** Rode o bloco 1 do `scripts/banco/diagnostico-producao.sql`
   ("Conexões abertas agora, por conta e origem") em dois ou três horários: de
   manhã, à tarde e quando os robôs rodam. Anote cada origem: a app, o
   escritório e qualquer outra (n8n, protótipos, outro sistema).
2. **IP de saída da app.** No console do serviço do Connect no EasyPanel:
   ```
   node -e "fetch('https://api.ipify.org').then(r=>r.text()).then(console.log)"
   ```
   Ele precisa aparecer entre as origens do item 1. **Se o MySQL enxergar outro
   endereço** (por exemplo 172.x, o gateway do Docker, quando o contêiner do
   banco recebe a conexão por um proxy), restringir por IP na conta não funciona:
   use `'%'` na conta e deixe o filtro de IP com o firewall.
3. **IP do escritório.** Abra https://api.ipify.org num navegador do escritório
   e confirme com o provedor se ele é fixo. Se não for, o `migrate deploy` passa
   a ir pelo túnel SSH (passo 2b).
4. **O que mais a VPS publica.** Por SSH: `docker ps --format '{{.Names}}\t{{.Ports}}'`
   e `ss -tlnp`. Ou pelo painel de quem administra os serviços dessa VPS. Toda
   porta que algum serviço usa precisa de regra no firewall do passo 2, senão
   o serviço cai junto.

## Passo 2: firewall da Hostinger, só a app na porta do banco

Onde: hPanel → VPS → Gerenciar → Segurança → Firewall.

Por que o firewall do painel, e não o `ufw` da VPS: uma porta publicada pelo
Docker passa por fora do `ufw`, porque o Docker grava as regras dele direto no
iptables. O firewall do hPanel filtra antes de o pacote chegar à VPS.

**Cuidado:** o firewall do hPanel **derruba tudo o que não tiver regra de aceitar**.
Monte o grupo inteiro antes de ativar:

| Porta | Origem | Para |
|---|---|---|
| 22 (SSH) | qualquer, por enquanto (fechar depois, com calma) | não se trancar fora |
| 80, 443 | qualquer | sites e painéis servidos pela VPS |
| porta do painel (ex.: 3000), se houver | o IP do escritório | administração |
| as outras portas do passo 1.4 | as origens que usam | não derrubar serviço |
| porta do banco (3330) | **só** o IP da app e o do escritório | o Connect e o `migrate deploy` |

Ative o grupo no servidor e confira na hora:
- `https://app.useconnect.com.br/api/health` responde 200, e duas ou três telas abrem;
- do escritório, `node --env-file=.env scripts/banco/testar-conexao.mjs` conecta;
- de outra rede (celular roteado), a porta não responde:
  `Test-NetConnection <host-do-banco> -Port 3330` dá `TcpTestSucceeded : False`.

**Voltar atrás:** hPanel → Firewall → desativar o grupo, que vale na hora. Se o
SSH ficar trancado, o terminal do navegador do hPanel (console da VPS) não
depende da porta 22.

### 2b. IP do escritório que muda: túnel SSH

Com o IP do escritório variando, a porta do banco fica só para o IP da app, e o
`migrate deploy` vai por túnel:
```
ssh -N -L 13330:127.0.0.1:3330 <usuario>@<host-do-banco>
```
Com o túnel aberto, a `DATABASE_URL` do `.env` usa `127.0.0.1:13330`.

## Passo 3: conta da app só com dados

A app não roda DDL: as tabelas mudam só pelo `migrate deploy`. Ela precisa de
`SELECT, INSERT, UPDATE, DELETE`, e mais nada (conferido no código em 06/12).

1. No MySQL, como root:
   ```sql
   CREATE USER 'connect41_app'@'<IP-da-app>' IDENTIFIED BY '<senha forte nova>';
   GRANT SELECT, INSERT, UPDATE, DELETE ON connect41.* TO 'connect41_app'@'<IP-da-app>';
   ```
   (`'%'` no lugar do IP se o passo 1.2 mostrou que o MySQL não enxerga o IP real.)
2. No EasyPanel do Connect, troque a `DATABASE_URL` pela nova conta (senha
   percent-encoded, mantendo `?allowPublicKeyRetrieval=true`) e faça o deploy.
3. Confira: `/api/health` 200; uma gravação qualquer (por exemplo, comentar um
   chamado de teste); e, no bloco 1 do diagnóstico, a app conectada como
   `connect41_app`.
4. **Voltar atrás:** a `DATABASE_URL` antiga e outro deploy. A conta `mysql`
   continua igual até aqui.
5. Depois de alguns dias estável: troque a senha da conta `mysql`, restrinja o
   host dela ao escritório (ou ao túnel) e confira no passo 1.1 quem mais a usa.

## Passo 4: TLS na conexão da app

O MySQL 8+/9 gera um certificado próprio ao iniciar, então o servidor
normalmente já aceita TLS. O backup manual mostra "TLS nesta conexão: sim"
quando o cliente `mysql` usou TLS. A app passa a usar TLS com a variável
`DATABASE_SSL_CA`: a conexão vai cifrada, e o certificado do servidor é
conferido contra essa CA. Um servidor falso no meio do caminho é recusado.
**Este passo depende de uma mudança pequena no código**
(`src/lib/banco/configDoBanco.ts`, já pronta na branch `claude/banco-tls-e-rede`
e provada contra o MySQL local; vira PR a partir de 08/12). Antes dela, a
variável não faz nada.

1. **Pegue a CA do servidor.** É a parte pública, não é segredo:
   ```
   docker exec <contêiner-do-mysql> cat /var/lib/mysql/ca.pem > ca.pem
   ```
   Converta para uma linha em base64 (PowerShell):
   ```
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("ca.pem"))
   ```
2. No EasyPanel do Connect, crie `DATABASE_SSL_CA` com esse valor e faça o deploy.
3. Confira: `/api/health` 200 e, no bloco 1 do diagnóstico ("Sessões com e sem
   TLS"), a `connect41_app` com TLS.
4. Só então exija TLS na conta:
   ```sql
   ALTER USER 'connect41_app'@'<IP-da-app>' REQUIRE SSL;
   ```
   As conexões abertas continuam; uma conexão nova sem TLS é recusada.
5. **Voltar atrás:** `ALTER USER ... REQUIRE NONE;` e, se preciso, apagar a
   `DATABASE_SSL_CA` e fazer outro deploy.

Se o volume do MySQL for recriado, o certificado muda e a app passa a recusar a
conexão até a `DATABASE_SSL_CA` ser trocada. O certificado gerado vale cerca de
10 anos.

## Ordem e tempo

| # | Passo | Derruba a app se der errado? | Volta em |
|---|---|---|---|
| 0 | Backup e snapshot | não | — |
| 1 | Levantamento | não (só leitura) | — |
| 2 | Firewall | sim, se faltar regra | segundos (desativar o grupo) |
| 3 | Conta da app | sim, se o host da conta não bater | um deploy |
| 4 | TLS | sim, se a CA estiver errada | um deploy / `REQUIRE NONE` |

Passos 2, 3 e 4 em horário de pouco uso, com o `/api/health` aberto.

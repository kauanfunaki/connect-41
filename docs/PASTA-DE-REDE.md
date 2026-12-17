# Pasta de rede ligada aos Arquivos: o piloto

Roteiro de 21/10/2026, do pedido de 15/10 (Ajustes Connect, item 9). Um robô numa máquina do escritório lê a pasta de rede dos clientes e traz para os **Arquivos** do Connect o que a equipe põe lá. Ele entra poucos clientes por vez, e só nas empresas ligadas no piloto.

O robô **só lê** a rede. Ele não apaga, não move e não renomeia nada lá.

## 1. O modelo da pasta na rede

```
<raiz>\<CNPJ> - <nome da empresa>\<pasta do modelo>\<subpastas…>\<arquivo>

\\servidor\clientes\12.345.678 0001-90 - Padaria Central\Fiscal\2026\10\nota.pdf
```

- **A pasta da empresa começa pelo CNPJ.** Pode ser com pontuação ou sem ela. A barra não vale em nome de pasta no Windows, então use espaço no lugar dela: `12.345.678 0001-90`. O resto do nome é livre.
- **O primeiro nível é uma pasta do modelo dos Arquivos**, de **Administração › Arquivos**: Fiscal, Departamento Pessoal, Societário, Contábil, Guias, Certidões, ou o que o escritório tiver.
  - O nome é comparado sem acento e sem diferença de maiúsculas.
  - É essa pasta que decide o setor dono e o que o cliente vê no portal, como em qualquer arquivo dos Arquivos.
- **Subpastas** abaixo dela se repetem nos Arquivos. Elas são criadas na primeira vez que aparecem.
- **Não entra:**
  - arquivo solto na pasta da empresa;
  - arquivo em pasta fora do modelo;
  - tipo que os Arquivos não aceitam;
  - arquivo acima do limite: 100 MB com os Arquivos no bucket R2 (docs/ARQUIVOS-NO-R2.md), 10 MB com os Arquivos no disco do servidor.

  O robô avisa cada um desses no Ops Center, e o arquivo só é tentado de novo quando muda.
- **Temporários e arquivos do sistema** são ignorados: `~$…`, `Thumbs.db`, `desktop.ini`, `.tmp` e outros parecidos.

**Arquivo alterado na rede** (mesmo caminho, conteúdo novo) entra como outro arquivo nos Arquivos, ao lado do anterior.

**Arquivo apagado nos Arquivos** não volta. O Connect lembra o que já recebeu.

## 2. Publicar

1. Rode `npx prisma migrate deploy`. A migration `20261021220000_pasta_de_rede` cria duas coisas:
   - a coluna `companies.pastaDeRedeNoDrive`, que começa desligada em todas as empresas;
   - a tabela `drive_network_files`, com o que já veio.
2. Publique o deploy.

## 3. Cadastrar a automação no Ops Center

1. Em **Ops Center**, crie a automação com o identificador `pasta-de-rede`. Em "pasta de entrada", ponha a raiz da rede, para referência. O responsável recebe no sino os erros da automação.
2. Use a chave compartilhada do escritório, em **Configurações › Integrações › Ops Center — bots** (**Gerar chave**). Desde o #251 não há mais chave por automação. A chave aparece uma vez só, e é a mesma dos outros robôs.

## 4. Ligar as empresas do piloto

Em **Arquivos › ⋯ › Pasta de rede** (tela própria desde 17/12/2026), ligue o interruptor de 2 ou 3 empresas. Para um lote, **Ligar empresas** aceita a busca, a escolha de várias e “Todas as ativas”, e pede confirmação; fica uma linha só na Auditoria, com os nomes.

A lista mostra quantos arquivos já vieram de cada empresa e quando chegou o último. Para tirar uma empresa do piloto, desligue o interruptor. Vale na hora.

Antes de ligar, peça ao setor que organize a pasta da empresa na rede no modelo acima.

## 5. Instalar o robô na máquina do escritório

É preciso ter Node 20 ou mais novo, e a máquina precisa enxergar a pasta de rede.

```
npm run rede:robo -- --config=.local/pasta-de-rede.json
```

Esse comando cria o arquivo de configuração. Preencha os campos nele, e só nele: nunca no repositório nem em mensagem.

| Campo | O que é |
|---|---|
| `baseUrl` | endereço do Connect |
| `slug` | `pasta-de-rede`, ou o identificador cadastrado no Ops Center |
| `token` | a chave do passo 3 |
| `raiz` | a pasta com as pastas das empresas, por exemplo `\\servidor\clientes` |
| `empresas` | opcional: os CNPJs do piloto. Assim o robô nem lê as outras pastas |
| `intervaloMs` | de quanto em quanto tempo ele roda. O padrão é 5 minutos, e o mínimo é 1 minuto |
| `tamanhoMaximoMb` | opcional: o maior arquivo que o robô manda. O padrão é 100. Com os Arquivos no disco do servidor, use 10: acima disso o Connect recusa. A recusa pelo tamanho é tentada de novo quando este número muda |

Para testar uma volta:

```
npm run rede:robo -- --once --config=.local/pasta-de-rede.json
```

Na primeira volta ele só olha a pasta. Um arquivo só é enviado quando aparece igual em duas voltas seguidas, o que evita mandar arquivo que ainda está sendo copiado. Por isso, rode o comando duas vezes no teste.

Para deixar rodando, use `--watch` num serviço do Windows (NSSM ou o Agendador de Tarefas, "ao iniciar"). O mesmo comando aceita outras opções:
- `--status` mostra a última volta, quantos foram e o que foi recusado, com o motivo;
- `--stop` para o robô.

O estado fica em `.local/pasta-de-rede-estado.json`, ao lado da configuração. Apagar esse arquivo faz o robô conferir tudo de novo. O Connect não duplica: o que já veio volta como "duplicado".

## 6. Acompanhar

- **Ops Center, automação `pasta-de-rede`**:
  - cada arquivo que entrou aparece como sucesso;
  - cada recusa aparece como aviso, com o motivo (pasta fora do modelo, empresa fora do piloto, tipo não aceito);
  - o heartbeat mostra se o robô está vivo.
- **Arquivos da empresa**: o que veio da rede aparece na pasta do modelo, sem "enviado por".

## 7. Carga das pastas de cliente (MIG-1120, modo carga)

As pastas da Contabilidade não seguem o modelo dos Arquivos e não têm o CNPJ no nome. O modo carga resolve as duas coisas sem renomear nada na rede, que continua só lida.

**O que precisa estar no ar antes:**
- os passos B, C e D do MIG-1120: pasta com mais de um setor, nota sigilosa, tipos novos e limite de 100 MB;
- as pastas "Contrato com a 41" (Controladoria e Societário) e "Débitos e parcelamentos" (Societário e Fiscal) no modelo do escritório, em /arquivos/modelo;
- os Arquivos no R2, para o limite de 100 MB valer (docs/ARQUIVOS-NO-R2.md).

**Configuração** (na máquina do escritório, fora do git):

```json
{
  "baseUrl": "https://app.useconnect.com.br",
  "slug": "pasta-de-rede",
  "token": "ops_…",
  "raiz": "\\\\servidor\\Contabilidade",
  "modo": "carga",
  "prioridades": [1],
  "pastasDeEmpresa": ["NOME DA PASTA 1", "NOME DA PASTA 2"],
  "tamanhoMaximoMb": 100,
  "extras": [
    { "origem": "\\\\servidor\\Publico\\DOCS BLD\\01 FECHAMENTOS", "pastaDaEmpresa": "<pasta da matriz do grupo>", "destino": "BPO" },
    { "origem": "\\\\servidor\\Publico\\DOCS BLD\\02 BPO", "pastaDaEmpresa": "<pasta da matriz do grupo>", "destino": "BPO" }
  ],
  "pastasDoEscritorio": [
    { "origem": "\\\\servidor\\<caminho da pasta>", "destino": "<nome da pasta no Connect>", "setores": ["contabil"] }
  ]
}
```

- **A empresa de cada pasta** vem do vínculo de nome dos Honorários (MIG-622), que vale quando é "auto" ou "confirmado". Pasta com o CNPJ no começo do nome também casa. Pasta sem vínculo fica de fora e aparece na prévia.
- **O de-para** fica em `src/lib/drive/cargaDaRede.mjs`:
  - Societário e Cadastros → Societário;
  - docs dos sócios → Societário › Documentos dos sócios (só o Societário);
  - IRPF/DIRF → Societário › IRPF (só o Societário);
  - contrato e distrato → Contrato com a 41;
  - RH e folha → Departamento Pessoal;
  - parcelamento e levantamento de débitos → Débitos e parcelamentos;
  - Contábil, ECD e ECF → Contábil;
  - Certidões → Certidões;
  - faturamento e planilha TAC → Contábil, com a pasta original dentro;
  - protestos, anuências, matrículas, procurações e filiais → Societário, com a pasta original dentro;
  - pasta de MEIs não entra: são documentos de outras empresas;
  - do Fiscal, só RELATÓRIOS e DARF.
  - Nunca entram: certificado, programa, vídeo, backup, PST/RAR/7Z, página da web e as pastas de ex-clientes, baixadas e inativas.
- **Nome com senha:** o servidor separa a senha. O arquivo entra com o nome limpo, e o nome original vira nota sigilosa da Controladoria. No log e no estado do robô, esse nome sai como "[nome com senha]".
- **`extras`** leva uma pasta de fora da raiz para uma empresa, numa raiz da carga. Hoje só existe a "BPO", que nasce fechada ao BPO: é o caminho da DOCS BLD para a matriz do grupo.
- **`prioridades` e `pastasDeEmpresa`** escolhem o lote:
  - prioridade 1: Societário, contrato, docs dos sócios e certidões;
  - prioridade 2: Contábil, DP, débitos e Fiscal;
  - prioridade 3: IRPF.

**Roteiro:**
1. `node scripts/pasta-de-rede.mjs --config=<arquivo> --previa`. Só lê. No terminal saem só contagens: o que entra, o que fica de fora por motivo, as pastas sem empresa e as empresas fora do piloto. O relatório com os nomes vai para `<arquivo>-previa.json`, só nesta máquina.
2. Aval do Kauan na prévia.
3. Ligar as empresas do lote (Arquivos › ⋯ › Pasta de rede).
4. `--once` duas vezes: a primeira volta só marca os arquivos (o robô espera o arquivo parar de mudar), e a segunda envia. Ou `--watch`.
5. Conferir o lote na tela e no Ops Center, e passar ao lote seguinte trocando `pastasDeEmpresa` ou `prioridades`.

**Pastas do escritório** (sem empresa, 12/12/2026). As pastas da casa na rede (planilhas de controle, treinamento, licitações, RH interno, listas do BPO) vão para as Pastas do escritório do Connect (/arquivos/internas). Elas são da Controladoria e ficam abertas aos outros setores pela lista de setores da pasta (decisão 11 do MIG-1120).
- **`pastasDoEscritorio`** na configuração: uma linha por pasta da rede.
  - `origem`: o caminho da pasta na rede.
  - `destino`: o nome da pasta no Connect, no primeiro nível das Pastas do escritório.
  - `setores`: os códigos dos setores que também veem a pasta, além da Controladoria.
  - Origem e nomes ficam só na configuração local, porque têm caminho da rede e nomes internos.
- **A pasta de destino** é achada pelo nome, sem acento e sem caixa, fora da lixeira. Se não existe, é criada com a Controladoria e os `setores` da linha. Se já existe, fica com os setores que tem: o que a equipe mudou na tela vale.
- **Setor errado:** código que não existe ou está desligado no escritório faz o Connect recusar o arquivo, com aviso no Ops Center. Nenhuma pasta é criada.
- **Subpastas:** o caminho abaixo da origem é repetido dentro do destino, sem o de-para dos clientes. As subpastas herdam os setores do destino.
- **Filtro:** o mesmo dos clientes para tipo (certificado, programa, vídeo, backup, página da web) e tamanho. A regra é `decidirArquivoDoEscritorio`, em `src/lib/drive/cargaDaRede.mjs`.
- **Nome com senha:** igual aos clientes, vira nota sigilosa da Controladoria.
- **O lote:** `prioridades` e `pastasDeEmpresa` não valem para elas. Para tirar uma pasta da carga, tire a linha da configuração.
- **Prévia:** conta as pastas do escritório à parte, numa linha própria no terminal e em `pastasDoEscritorio` no relatório.
- O robô manda com `escopo=escritorio` e `setores`, sem CNPJ e sem empresa. No Connect, o que já veio fica anotado sem empresa, com o escopo "escritorio", para não entrar duas vezes (migration `20261212100000_drive_rede_pastas_do_escritorio`).

**Recusa por tamanho** (12/12/2026). Antes dos Arquivos no R2, o Connect recusava o que passava de 10 MB. A cada volta, nos dois modos, o robô lê o limite que vale no Connect (`GET /api/ops/watchers/<slug>/arquivos`). O que foi recusado com outro limite vai de novo, uma vez. Se for recusado com o limite novo, para de tentar até o arquivo ou o limite mudar.

**Recusa por formato** (16/12/2026). O mesmo `GET` diz a versão da lista de formatos aceitos (`VERSAO_DOS_FORMATOS`, em `src/lib/drive/tipoDoArquivo.ts`). O que foi recusado por formato com outra versão vai de novo, uma vez, sem mexer no arquivo de estado. Quem fizer um formato novo entrar muda essa versão no mesmo PR.

**Arquivo bloqueado** (16/12/2026). O arquivo aberto por alguém, ou apagado no meio da volta, conta como falha e é tentado na volta seguinte. Antes, ele parava a volta inteira.

## Como funciona por dentro

- O robô está em `scripts/pasta-de-rede.mjs`.
- Ele chama `POST /api/ops/watchers/<slug>/arquivos`, com `Authorization: Bearer <chave>` e multipart com os campos `cnpj` (ou `empresaId`, no modo carga), `caminho` (relativo à pasta da empresa), `sha256` e `arquivo`. A resposta é `{ ok, arquivoId, duplicado }`.
- Nas pastas do escritório, os campos são `escopo=escritorio` e `setores` (códigos separados por vírgula), sem empresa. O `caminho` começa pelo nome da pasta de destino.
- `GET` na mesma rota devolve `{ limiteBytes, limite, formatos }`: o limite por arquivo e a versão da lista de formatos que valem agora.
- A regra fica em `src/lib/drive/pastaDeRede.ts`, e o que toca o banco fica em `src/lib/drive/pastaDeRedeServidor.ts`.
- Respostas de erro:
  - 401 (chave), 409 (o mesmo arquivo já está sendo recebido) e 5xx: o robô tenta de novo na volta seguinte;
  - os outros 4xx são recusa do conteúdo: o robô só tenta de novo quando o arquivo muda (ou, na recusa por tamanho e por formato, quando a regra do Connect muda).

## A data de modificação (17/12/2026, MEL-1418)

A lista dos Arquivos mostra a data de modificação do arquivo na rede. O robô manda essa data junto de cada arquivo. O que já tinha entrado antes aparece com a data do envio até rodar, uma vez, na pasta do Connect:

```powershell
node scripts/datas-da-rede.mjs
```

Ele lê as datas dos arquivos de estado do robô (`.local/**/*-estado.json`), não abre a rede nem reenvia nada, e pode repetir.

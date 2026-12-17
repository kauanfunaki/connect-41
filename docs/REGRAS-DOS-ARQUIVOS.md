# Regras automáticas das pastas dos Arquivos

Desde 15/12/2026 (FUN-1335; lote 1 no FUN-1355, lote 2 no FUN-1400, lote 3 no FUN-1420).
Os robôs da pasta de rede viram uma **regra de pasta** nos Arquivos: quando um arquivo
chega numa pasta com regra, o Connect lê o documento e o renomeia, guarda no lugar certo,
converte ou tira os dados dele.

## Robô → tipo de regra

| Robô de hoje | Tipo de regra | Situação |
|---|---|---|
| Renomeadores de NFS-e (dois) | Notas de serviço (NFS-e) | Coberto |
| NFS-e da Shopee | Notas de serviço, padrão "número, CNPJ do tomador e valor", em PDF e XML | Coberto. PDF escaneado, não (o robô tinha OCR, desligado por padrão) |
| Renomeadores das notas de saída (dois) | Notas de saída (NF-e) | Coberto |
| Separador de XML por CNPJ | Separar XMLs por empresa e mês | Coberto |
| XML para DANFE e DACTE | XML em PDF | Coberto, em retrato. Sem logotipo e sem paisagem |
| Planilha para TXT do Domínio | Planilha de lançamentos em TXT do Domínio | Coberto |
| Faturas de transporte para o Omie | Faturas de transporte em planilha do Omie | Com condição: o modelo do Omie na pasta da regra |
| Notas recebidas (dois, pelo n8n) | Notas recebidas de fornecedores | Com condição: a leitura por IA ligada no escritório |
| Contratos (n8n) | Contratos | Com condição: a leitura por IA ligada no escritório |
| Folha (n8n) | Folha de pagamento | Coberto, sem IA, como no fluxo |
| Recibos de autônomo (n8n) | Recibos de autônomo (RPA) | Coberto, sem IA, como no fluxo |
| Faturas da Shopee em PDF | — | Fora: ver abaixo |
| Conciliação do Domínio | — | Fora: protótipo |
| Central de robôs | — | Fora: é o painel, não um robô de pasta |
| Dois robôs antigos (um separador e um de notas de saída) | — | Desligados por decisão (R9); o das notas é coberto pela NF-e |

**Faturas da Shopee.** O robô abre o Excel do Windows e copia a aba do modelo de cada
transportadora, um arquivo privado, para exportar em PDF com logotipo, bordas e fórmulas.
O servidor do Connect não tem Excel, e nenhuma biblioteca daqui imprime uma planilha com o
desenho dela. Refazer a fatura à mão daria outro documento, e ela vai ao cliente. Caminhos:
manter o robô, rodar essa parte no agente que já roda fora do Connect, ou desenhar a fatura
no Connect com o layout aprovado pelo BPO.

## Decisões

| | Decisão |
|---|---|
| R1 | A regra fica na própria pasta e vale para as subpastas. Configura quem coordena um dos setores da pasta. Desde 17/12/2026 isso vale também nas pastas do escritório: a que não é de setor nenhum é da Controladoria. |
| R2 | Dispara só no que chega de pessoas ou de fora: a tela, o portal, a API e o robô da pasta de rede. O que os módulos guardam sozinhos, e o que a própria regra cria, não dispara. Um lote enviado junto vira um resumo só. |
| R3 | Leitura pronta primeiro; IA com esquema de resposta e teto por regra. |
| R4 | Fila no Connect, de minuto em minuto. |
| R5 | O que dá errado fica onde chegou, com "Precisa de revisão", o motivo e "Tentar de novo"; cartão no quadro pelo gatilho "Arquivo precisa de revisão". Nunca apaga. |
| R6 | Duplicado pelo SHA-256 ou pelo documento, na mesma empresa e no mesmo tipo de regra: fica marcado "Duplicado", e a regra não mexe. |
| R7 | Seleção múltipla com prévia e desfazer. |
| R9 | Cada robô sai quando a regra dele for aprovada, depois de um mês em paralelo. |

## Quem configura e quem vê

Todos os setores, desde 17/12/2026. A trava de teste e a variável
`ARQUIVOS_REGRAS_LIBERADAS` saíram do código. Quem abre a pasta vê a regra dela; só quem
coordena um dos setores muda (`podeConfigurarRegra`). `ARQUIVOS_REGRAS_ENABLED=false`
desliga o agendador.

- **"Regras desta pasta"**, no "⋯" da pasta: a janela da regra
  (`src/components/arquivos/RegrasDaPasta.tsx`). A regra nova começa pela escolha do que
  ela faz, em cartões agrupados; depois vêm só os ajustes do tipo escolhido.
- **"Regras das pastas"** (`/arquivos/regras`): todas as regras das pastas que a pessoa
  alcança, com busca e filtros, e "Nova regra", que escolhe a pasta andando um nível por
  vez. A leitura parte das regras e sobe pelos pais
  (`src/lib/drive/regrasDaPasta/caminho.ts`): nunca carrega a árvore inteira.

## Como funciona

1. **Envio.** `guardarArquivo` (`src/lib/drive/servidor.ts`) recebe a `origem`
   (`tela`, `portal`, `api`, `rede`). Sem origem, nada acontece. Com origem,
   `enfileirarRegraDoArquivo` procura a regra ligada que vale para a pasta (a da própria
   pasta, ou a da pasta de cima mais perto com "Vale para as subpastas") e grava uma linha
   em `drive_rule_runs`. O envio nunca cai por causa da regra.
2. **Lote.** A tela e o portal mandam o mesmo `lote` (um UUID) para os arquivos enviados
   juntos. API e rede: um lote por arquivo.
3. **Fila.** `rodarRegrasDosArquivos` (`regrasDaPasta/servidor.ts`) roda de minuto em
   minuto pelo agendador interno e pela rota `POST /api/cron/arquivos-regras`. Com a fila
   cheia, uma passada segue por até 45 segundos. Reserva por linha: duas passadas juntas
   não rodam a mesma execução. Falha técnica tenta de novo em 1, 5 e 15 minutos; na
   terceira, vira revisão.
4. **Leitura.** `analisarArquivo` (`regrasDaPasta/leitura.ts`) escolhe o leitor do tipo e
   devolve o nome novo, o destino, o arquivo a criar e os dados. A prévia usa a mesma
   função e não grava nada.
5. **Destino.** Renomeia e move só se o arquivo ainda está como chegou. Nome já existente
   no destino vira revisão. O arquivo criado pela regra nunca sobrescreve: o PDF do XML não
   é refeito se já há um com o nome; o TXT e a planilha ganham (2), (3)…
6. **Cartão.** O gatilho `arquivos.precisa_de_revisao` (`src/lib/kanban/gatilhos.ts`) abre
   um cartão por lote no quadro do setor escolhido na regra.

## Os tipos

O catálogo está em `regrasDaPasta/tipos.ts`: o grupo, a frase da tela, os formatos, o
padrão do nome e quais ajustes valem para cada um. Tipo novo é uma entrada ali e um leitor
em `leitura.ts`.

### Renomear e organizar

- **Notas de serviço** (`nfse.ts`, `nfseExtra.ts`). PDF no desenho nacional e XML (nacional
  e ABRASF). Se o acervo fiscal tem a nota, o valor, o cancelamento e o tomador vêm de lá.
  No padrão com o CNPJ, o valor é o **bruto do serviço**, e o que faltar no desenho é
  procurado pelos rótulos, como o robô fazia; um campo com dois valores diferentes não vale.
  O XML dos municípios não traz o nome da cidade: no padrão com cidade, vai para revisão.
- **Notas de saída** (`nfe.ts`). A chave de acesso manda: dela saem o número e o emitente.
  Nota em que a empresa da pasta é a destinatária vai para revisão.
- **Separar XMLs** (`xmlPorCnpj.ts`). `<CNPJ de quem emitiu>/<AAAA-MM>`, dentro da pasta da
  regra. NF-e, NFC-e, CT-e, MDF-e, NF3-e, NFCom, BP-e e eventos (pelo autor e a data do
  evento). Aceita o CNPJ com letras. O nome do arquivo não muda.

### Converter

- **XML em PDF** (`pdfDoXml/`). NF-e modelo 55 e CT-e modelo 57, desenhados com o pdf-lib,
  com o código de barras e, no CT-e, o QR Code. Com protocolo, a chave tem de bater e a
  situação ser 100 ou 150. Sem protocolo ou de homologação: "SEM VALOR FISCAL".
- **TXT do Domínio** (`dominioTxt.ts`). Os dois modelos de planilha, com e sem plano de
  saúde, em .xls e .xlsx. Registros 10, 20 e 25. Qualquer dúvida recusa a planilha inteira,
  com a linha; fórmula nos lançamentos também. Os códigos não são conferidos com o cadastro
  do Domínio.
- **Planilha do Omie** (`faturaDeTransporte.ts`, `modeloDoOmie.ts`). Uma linha por CT-e; a
  soma tem de dar o total da fatura. O **modelo** é a planilha de contas a receber do Omie,
  em branco, na pasta da regra: a escolhida na regra ou a que começa com "MODELO". A
  **frota** é opcional: a planilha que começa com "PLACAS" ou "FROTA" (colunas Descrição e
  Situação). Categoria, conta corrente e projeto ficam na regra; cada projeto do robô vira
  uma pasta com a sua.

### Ler e tirar os dados

O que foi lido fica em `drive_rule_runs.dados`, e "Baixar planilha do que a regra leu"
(`planilhaDoLido.ts`, `/arquivos/regras/[id]/planilha`) sai com as colunas das planilhas do
Google que os fluxos do n8n preenchiam. Baixa quem abre a pasta; fica na Auditoria
(`drive.rule_export`).

- **Notas recebidas** (`notaRecebida.ts`, IA). A leitura pronta do DANFE e do DANFSe
  nacional vem primeiro; a IA completa com endereço, datas e ISS. Com "Ler tudo para a
  planilha" desligado, a IA só entra quando a leitura pronta não basta. O fluxo fazia três
  leituras e ficava com a mais completa; aqui é uma, conferida com o papel: o número e o
  valor têm de aparecer no PDF, o CNPJ tem de fechar o dígito e o fornecedor não pode ser a
  empresa da pasta. As retenções saem zeradas, como na planilha de hoje.
- **Contratos** (`contrato.ts`, IA). As partes e o valor têm de aparecer no PDF.
- **Folha** (`folha.ts`). O espelho da folha do Domínio, uma linha por funcionário.
- **RPA** (`rpa.ts`). Os recibos do Domínio. Um recibo que não fecha (bruto menos descontos
  = líquido) segura o arquivo e diz qual.

### A IA

`lerComIa.ts`, pela fundação de IA do Connect: os agentes `leitor_de_nota_recebida` e
`leitor_de_contrato` nascem **desligados** e são ligados em Configurações › Inteligência
artificial. Teto por regra e por mês (padrão R$ 20), contado pelas execuções ligadas à
pasta (`agent_runs.entityId`), com a prévia incluída, e até 1.000 leituras. O PDF escaneado
vai como documento, até 20 páginas e 10 MB, e nele não há texto com que conferir. Desligada,
sem chave ou no teto: revisão na hora. Provedor fora do ar: a fila tenta de novo.

## Ações em lote (R7)

Quem mexe na pasta escolhe vários arquivos e age de uma vez: "Mover", "Renomear pelo
padrão" e "Mandar para a lixeira" (`src/app/(app)/arquivos/loteActions.ts`,
`src/lib/drive/lote.ts`, `src/components/arquivos/AcoesEmLote.tsx`).

- **Prévia** antes, arquivo por arquivo. O que não pode ir fica como está, com o motivo.
- **Permissão:** `podeMexerNoCaminho` na pasta e, ao mover, na de destino.
- **Desfazer:** faixa acima da lista. Só volta o que continua como o lote deixou.
- **Auditoria:** uma linha por lote.
- **Renomear pelo padrão** usa só os padrões das notas de serviço e de saída
  (`PADROES_NO_LOTE`): os que leem na hora, sem IA e sem criar arquivo.
- **Tetos:** 100 arquivos (uma página); 25 ao renomear.
- Mover em lote não dispara a regra da pasta de destino (R2).

## Tabelas

- `drive_folder_rules`: a regra da pasta (uma por pasta). `opcoes` guarda os ajustes que só
  valem para alguns tipos.
- `drive_rule_runs`: uma linha por arquivo e regra. É a fila, o histórico e os dados lidos.

Migrations: `20261215100000_drive_regras_da_pasta` cria as duas tabelas;
`20261217150000_drive_regras_opcoes` acrescenta a coluna `opcoes`. Com o código no ar antes
da segunda, as regras que já existem seguem funcionando, e salvar um ajuste novo avisa que
falta a atualização do banco.

## O que conferir com arquivo real antes de desligar cada robô

Os testes usam documentos inventados. Falta rodar, na prévia da regra, alguns arquivos de
verdade de cada robô e comparar com o que ele fez:

- a fatura do MaisFrete e o modelo do Omie (e importar a planilha no Omie);
- a folha e os recibos do Domínio: o PDF de cada gerador escreve o texto de um jeito;
- o TXT importado no Domínio;
- um DANFE e um DACTE impressos, com o código de barras e o QR Code lidos no leitor;
- as notas recebidas e os contratos, com a IA do escritório.

## O que ficou para os próximos lotes

- OCR do PDF escaneado nos tipos sem IA (tarefa para o agente do motor).
- Faturas da Shopee.
- SPED: XML dos Arquivos para o acervo e o motor; SPEDs gerados nos Arquivos.

# Regras automáticas das pastas dos Arquivos

Desde 15/12/2026 (FUN-1335; lote 1 no FUN-1355, lote 2 no FUN-1400). Os robôs da pasta de rede (`Documents\Scripts`)
viram uma **regra de pasta** nos Arquivos: quando um arquivo chega numa pasta com
regra, o Connect lê o documento, monta o nome por um padrão e guarda no lugar certo.

## Decisões (Kauan, 15/12/2026 — as recomendadas da página de opções)

| | Decisão |
|---|---|
| R1 | A regra fica na própria pasta ("Regras desta pasta", no "⋯") e vale para as subpastas. Configura quem coordena um dos setores da pasta; nas pastas do escritório, a Controladoria. |
| R2 | Dispara só no que chega de pessoas ou de fora: a tela, o portal, a API e o robô da pasta de rede. O que os módulos guardam sozinhos não dispara. Um lote enviado junto vira um resumo só. |
| R3 | Modelo pronto primeiro (NFS-e no lote 1); IA com esquema e teto por regra no lote 3. |
| R4 | Fila no Connect, de minuto em minuto; OCR vai para o agente do motor (fora do lote 1). |
| R5 | O que dá errado fica onde chegou, com "Precisa de revisão", o motivo e "Tentar de novo"; cartão no quadro pelo gatilho "Arquivo precisa de revisão". Nunca apaga. |
| R6 | Duplicado pelo SHA-256 ou pela nota (CNPJ do emitente + número + tipo; na NF-e, a chave de acesso), na mesma empresa: fica marcado "Duplicado", e a regra não renomeia nem move. |
| R7 | Seleção múltipla com prévia e desfazer (lote 2). |
| R8 | Seis regras prontas: NFS (lote 1), NF-e (lote 2), notas recebidas, contratos, folha e RPA (lote 3). |
| R9 | Desligar Irriga e Separador já; cada robô sai quando a regra dele for aprovada, depois de um mês em paralelo. |

## Como funciona

1. **Envio.** `guardarArquivo` (`src/lib/drive/servidor.ts`) recebe a `origem`
   (`tela`, `portal`, `api`, `rede`). Sem origem — o que os módulos guardam —, nada
   acontece. Com origem, `enfileirarRegraDoArquivo` procura a regra ligada que vale
   para a pasta (a da própria pasta, ou a da pasta de cima mais perto com "Vale
   para as subpastas") e grava uma linha em `drive_rule_runs`. O envio nunca cai
   por causa da regra.
2. **Lote.** A tela e o portal mandam o mesmo `lote` (um UUID) para os arquivos
   enviados juntos. API e rede: um lote por arquivo.
3. **Fila.** `rodarRegrasDosArquivos` (`src/lib/drive/regrasDaPasta/servidor.ts`)
   roda de minuto em minuto pelo agendador interno
   (`src/lib/drive/regrasDaPasta/agendador.ts`) e pela rota
   `POST /api/cron/arquivos-regras` (token de serviço). Reserva por linha: duas
   passadas juntas não rodam a mesma execução. Falha técnica tenta de novo em 1, 5
   e 15 minutos; na terceira, vira revisão. "Lendo" há mais de 10 minutos volta
   para a fila.
4. **Leitura.** PDF sem texto vira revisão ("Sem texto"). A NFS-e é lida como os
   robôs BLD Renomeador e X One liam (`src/lib/drive/regrasDaPasta/nfse.ts`): marca
   d'água acima de 20 pontos diz "CANCELADA"; número, município da prestação, valor,
   nome e CNPJ do prestador e do tomador. Se o acervo fiscal já tem a nota (o XML,
   pelo CNPJ do prestador e o número), o valor, o cancelamento e o tomador vêm de lá.
   A NF-e de saída está na seção abaixo.
5. **Nome e lugar.** Padrões: `NFS - {número} {CIDADE} - {valor}[ CANCELADA]`
   (BLD) e `NFSE - {número} - {TOMADOR}[ CANCELADA]` (X One). Com "Mover para a
   pasta do prestador", a empresa é achada **pelo CNPJ no Connect** (não pelo texto
   do PDF) e o arquivo vai para a subpasta com o nome dela, dentro da pasta da
   regra (criada na primeira vez). Prestador fora do Connect, nome já existente no
   destino ou arquivo mexido por alguém enquanto estava na fila: revisão.
6. **Cartão.** O gatilho `arquivos.precisa_de_revisao` (`src/lib/kanban/gatilhos.ts`)
   abre um cartão por lote no quadro do setor escolhido na regra, quando o lote
   inteiro já passou pela fila, com a lista dos arquivos e o motivo de cada um.

## NF-e de saída (lote 2)

Substitui os robôs das notas de saída (`src/lib/drive/regrasDaPasta/nfe.ts`). Mesma
fila, mesmos estados e mesma prévia da regra das notas de serviço.

- **Formatos:** XML e PDF (DANFE). O XML é lido pelo `lerXmlFiscal`; o DANFE, pelo
  texto da primeira página.
- **Chave de acesso:** obrigatória. É dela que saem o número e o CNPJ (ou CPF) do
  emitente. O robô pegava o primeiro "Nº" da página, que também é número de
  endereço. A chave dos dados adicionais (a nota referenciada) não conta.
- **Nome:** `NF {número} - {DESTINATÁRIO}[ CANCELADA]`, o do robô, ou
  `NF {número} - {DESTINATÁRIO} - {valor}[ CANCELADA]`. Sem CNPJ, CPF nem data, que
  o robô colava no nome por acidente. A extensão é a do arquivo.
- **Cancelada:** pela marca d'água do DANFE ou pelo acervo fiscal. O cancelamento
  não vem no XML da nota.
- **Lugar:** com "Mover para a pasta do emitente", a subpasta com o nome da empresa
  desse CNPJ no Connect. Usa a mesma coluna da NFS-e, `moverParaPrestador`.
- **Duplicado:** pela chave de acesso e pelo formato (`nfe:<chave>:<pdf|xml>`): o XML
  e o PDF da mesma nota costumam chegar juntos, e um não é repetição do outro.
- **Nota recebida:** quando a empresa da pasta é a destinatária, e não a emitente,
  vai para revisão. O nome pelo destinatário ficaria errado.

## Ações em lote (R7, lote 2)

Quem mexe na pasta escolhe vários arquivos da página e age de uma vez: "Mover",
"Renomear pelo padrão" e "Mandar para a lixeira"
(`src/app/(app)/arquivos/loteActions.ts`, `src/lib/drive/lote.ts`,
`src/components/arquivos/AcoesEmLote.tsx`).

- **Prévia** antes, arquivo por arquivo. O que não pode ir (nome repetido no
  destino, nota que não deu para ler) fica como está, com o motivo, e o resto segue.
- **Permissão:** `podeMexerNoCaminho` na pasta e, ao mover, na de destino, que é
  sempre da mesma empresa. Vale de novo ao aplicar e ao desfazer.
- **Desfazer:** faixa acima da lista, até fechar ou sair da tela. Só volta o que
  continua como o lote deixou. O registro do lote fica na tela, não no banco.
- **Auditoria:** uma linha por lote (`drive.batch_move`, `drive.batch_rename`,
  `drive.batch_delete`, `drive.batch_undo`), com a lista dos arquivos.
- **Quem vê:** mover e lixeira, todos. Renomear pelo padrão lê as notas como as
  regras e segue a trava delas, abaixo.
- **Tetos:** 100 arquivos (uma página); 25 ao renomear, que abre e lê cada um.
- Mover em lote não dispara a regra da pasta de destino (R2).

## Quem vê

Até o Kauan aprovar no escritório de teste, as regras aparecem só para quem testa
(a Tech e o Super Admin, `passaPelaManutencao`). Para liberar a todos, a variável
`ARQUIVOS_REGRAS_LIBERADAS=todos` no Connect. A fila roda para todo escritório
(só há regra onde alguém da Tech criou). `ARQUIVOS_REGRAS_ENABLED=false` desliga
o agendador.

## Tabelas

- `drive_folder_rules` — a regra da pasta (uma por pasta).
- `drive_rule_runs` — uma linha por arquivo e regra: é a fila e o histórico.

Migration `20261215100000_drive_regras_da_pasta`: só cria as duas tabelas. O lote 2 não
tem migration.

## O que ficou para os próximos lotes

- OCR do PDF escaneado (tarefa para o agente do motor).
- Leitura por IA com esquema e teto: notas recebidas (BLD, BLD 2), contratos,
  folha e RPA.
- SPED: XML dos Arquivos para o acervo e o motor; SPEDs gerados nos Arquivos.

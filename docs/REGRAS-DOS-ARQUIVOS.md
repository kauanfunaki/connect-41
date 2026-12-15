# Regras automáticas das pastas dos Arquivos

Desde 15/12/2026 (FUN-1335, lote 1). Os robôs da pasta de rede (`Documents\Scripts`)
viram uma **regra de pasta** nos Arquivos: quando um arquivo chega numa pasta com
regra, o Connect lê o documento, monta o nome por um padrão e guarda no lugar certo.

## Decisões (Kauan, 15/12/2026 — as recomendadas da página de opções)

| | Decisão |
|---|---|
| R1 | A regra fica na própria pasta ("Regras desta pasta", no "⋯") e vale para as subpastas. Configura quem coordena um dos setores da pasta; nas pastas do escritório, a Controladoria. |
| R2 | Dispara só no que chega de pessoas ou de fora: a tela, o portal, a API e o robô da pasta de rede. O que os módulos guardam sozinhos não dispara. Um lote enviado junto vira um resumo só. |
| R3 | Modelo pronto primeiro (NFS-e no lote 1); IA com esquema e teto por regra nos lotes 2 e 3. |
| R4 | Fila no Connect, de minuto em minuto; OCR vai para o agente do motor (fora do lote 1). |
| R5 | O que dá errado fica onde chegou, com "Precisa de revisão", o motivo e "Tentar de novo"; cartão no quadro pelo gatilho "Arquivo precisa de revisão". Nunca apaga. |
| R6 | Duplicado pelo SHA-256 ou pela nota (CNPJ do emitente + número + tipo), na mesma empresa: fica marcado "Duplicado", e a regra não renomeia nem move. |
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
5. **Nome e lugar.** Padrões: `NFS - {número} {CIDADE} - {valor}[ CANCELADA]`
   (BLD) e `NFSE - {número} - {TOMADOR}[ CANCELADA]` (X One). Com "Mover para a
   pasta do prestador", a empresa é achada **pelo CNPJ no Connect** (não pelo texto
   do PDF) e o arquivo vai para a subpasta com o nome dela, dentro da pasta da
   regra (criada na primeira vez). Prestador fora do Connect, nome já existente no
   destino ou arquivo mexido por alguém enquanto estava na fila: revisão.
6. **Cartão.** O gatilho `arquivos.precisa_de_revisao` (`src/lib/kanban/gatilhos.ts`)
   abre um cartão por lote no quadro do setor escolhido na regra, quando o lote
   inteiro já passou pela fila, com a lista dos arquivos e o motivo de cada um.

## Quem vê

Até o Kauan aprovar no escritório de teste, as regras aparecem só para quem testa
(a Tech e o Super Admin, `passaPelaManutencao`). Para liberar a todos, a variável
`ARQUIVOS_REGRAS_LIBERADAS=todos` no Connect. A fila roda para todo escritório
(só há regra onde alguém da Tech criou). `ARQUIVOS_REGRAS_ENABLED=false` desliga
o agendador.

## Tabelas

- `drive_folder_rules` — a regra da pasta (uma por pasta).
- `drive_rule_runs` — uma linha por arquivo e regra: é a fila e o histórico.

Migration `20261215100000_drive_regras_da_pasta`: só cria as duas tabelas.

## O que ficou para os próximos lotes

- OCR do PDF escaneado (tarefa para o agente do motor).
- NF-e de saída (ER Dias, Irriga) e as ações em lote com prévia e desfazer.
- Leitura por IA com esquema e teto: notas recebidas (BLD, BLD 2), contratos,
  folha e RPA.
- SPED: XML dos Arquivos para o acervo e o motor; SPEDs gerados nos Arquivos.

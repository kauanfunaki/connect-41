// Artigos da base de conhecimento: as telas do DP.
//
// Até 15/12/2026 as 13 telas sob `/dp` dividiam um artigo só (`dp2_painel`), e o
// "?" de todas abria o mesmo texto longo. Agora é um artigo por tela, com a
// chave do módulo: o caminho mais específico ganha (`../caminho.ts`), e
// `dp2_painel` responde só pelo Painel. Os nomes entre “ ” são os rótulos como
// aparecem na tela — se um botão mudar de nome, mude aqui.

import type { ArtigoDeAjuda } from "../tipos";

export const GERAR_PERIODICOS =
  "Em DP › eSocial, selecione a empresa e abra a aba “Gerar”. No quadro “Periódicos”, escolha uma competência fechada (folha mensal ou 2ª parcela do 13º) e clique em “Gerar periódicos”. Confira os eventos na Fila de eventos antes de enviar.";

export const ARTIGOS_DP: ArtigoDeAjuda[] = [
  // ─── eSocial ──────────────────────────────────────────────────────────────
  {
    chave: "dp2_esocial",
    titulo: "eSocial",
    caminhos: ["/dp/esocial"],
    resumo:
      "Gera, confere e transmite os eventos do eSocial de cada empresa: as tabelas, a admissão, as mudanças do contrato, os afastamentos, o fim do vínculo, a saúde e segurança e a folha.",
    secoes: [
      {
        titulo: "Gerar o término sem vínculo (S-2399)",
        passos: [
          "No menu do DP, grupo “Operação”, abra “eSocial” e confira a empresa na faixa da empresa, no alto da tela.",
          "Na aba “Gerar”, quadro “Não periódicos”, clique em “Gerar” na linha “Término sem vínculo · S-2399”.",
          "Escolha o “Trabalhador” e informe a “Data do término”. A lista traz só quem tem contrato no DP como sócio com pró-labore (723), autônomo (701) ou estagiário (901); sem ninguém assim, a linha fica apagada.",
          "Confira a data antes de gerar. Gerar de novo com a mesma data troca o evento que ainda não foi enviado; com outra data, nasce um segundo evento, e o primeiro continua na fila: tire o errado em “⋯” › “Descartar evento”.",
          "O evento entra na aba “Fila de eventos”, como “Pronto” ou “Com pendência”. Com pendência, corrija em “O que falta no cadastro” e gere de novo, com a mesma data.",
          "Transmita em “Enviar ao eSocial”, pelo grupo dos não periódicos. O passo a passo está em “Transmitir os eventos ao eSocial”.",
          "Quando o eSocial aceitar, o Connect grava a saída na ficha com a data do término, e a pessoa deixa de entrar na folha dos meses seguintes. Recalcule as folhas abertas a partir do mês do término; a fechada não muda.",
        ],
      },
      {
        titulo: "S-2399 ou S-2299? Qual é o fim do contrato",
        passos: [
          "S-2299 é o desligamento do empregado, com as verbas: nasce em DP › Rescisões, no botão “Gerar o evento” da rescisão gravada.",
          "S-2399 é o fim do sócio, do autônomo ou do estagiário, sem verbas rescisórias: nasce aqui, na aba “Gerar”, quadro “Não periódicos”. Eles não aparecem em Rescisões, e o empregado não aparece no S-2399.",
          "Quem decide é a categoria do contrato, em DP › Colaboradores, na etapa “Categoria e salário”. Se ela está errada, corrija antes de gerar o evento.",
        ],
      },
      {
        titulo: "Começar numa empresa: gerar as tabelas",
        passos: [
          "Na aba “Gerar”, quadro “Tabelas”, informe “Valem desde” e clique em “Gerar tabelas”: empregador (S-1000), estabelecimento (S-1005), lotação (S-1020) e as rubricas ativas (S-1010).",
          "O primeiro envio leva só o S-1000. Os outros eventos saem depois que o eSocial aceitar o empregador.",
          "Depois de corrigir o cadastro, gere as tabelas de novo: o evento que ainda não foi enviado é trocado.",
        ],
      },
      {
        titulo: "Gerar a admissão (S-2200 ou S-2300)",
        passos: [
          "Na aba “Gerar”, quadro “Admissão no eSocial”, clique no botão da linha da pessoa. Para empregado sai o S-2200; para sócio, autônomo e estagiário, o S-2300.",
          "Se o cadastro completo ainda não está pronto e o prazo da admissão chegou, use a linha “Registro preliminar · S-2190” do quadro “Não periódicos”, na mesma aba.",
        ],
      },
      {
        titulo: "Gerar alteração contratual, afastamento e outros eventos da pessoa",
        passos: [
          "Na aba “Gerar”, quadro “Não periódicos”, clique em “Gerar” na linha do evento. O que depende de cadastro aparece apagado, com o motivo.",
          "Alteração contratual (S-2206, ou S-2306 para sócio, autônomo e estagiário): atualize antes o contrato em DP › Colaboradores e informe a data em que a mudança vale.",
          "Afastamento (S-2230): na doença ou no acidente, os 15 primeiros dias são pagos pela empresa, e os seguintes saem do salário do mês. Na licença-maternidade o salário continua. Quando a pessoa voltar, gere um novo S-2230 com o mesmo início e o fim do afastamento.",
          "Reintegração (S-2298): escolha o colaborador desligado, o tipo e a data do retorno. Quando o eSocial aceitar, o desligamento sai da ficha e a pessoa volta à folha a partir do início dos efeitos financeiros, sem receber pelo tempo em que ficou fora. A rescisão fica guardada, com o selo “Reintegrado”. O que ela já pagou (férias, 13º, aviso e multa) não se abate sozinho: acerte por fora. Se o S-2299 ainda não foi enviado, exclua a rescisão em vez de reintegrar.",
          "Também saem dali a cessão (S-2231), o processo da empresa (S-1070), o processo trabalhista (S-2500) e os tributos dele (S-2501).",
        ],
      },
      {
        titulo: "Gerar os eventos de saúde e segurança",
        passos: [
          "Na aba “Gerar”, quadro “Não periódicos”, escolha “ASO · S-2220” (um por exame), “Condições ambientais · S-2240” (na admissão e quando a condição mudar) ou “CAT · S-2210” (acidente de trabalho).",
          "No S-2240, escolha o ambiente: o que ficar em branco vem dele. Sem ambiente escolhido, vale o do contrato. Os ambientes e os médicos do ASO são cadastrados em DP › Configuração da empresa, aba “SST”.",
        ],
      },
      {
        titulo: "Gerar os eventos da folha (S-1200, S-1210, S-1280 e S-1299)",
        passos: [
          GERAR_PERIODICOS,
          "Se a competência não aparecer, confira o fechamento em DP › Competência do mês. O 13º sai da 2ª parcela fechada, na apuração anual, com a 1ª parcela dentro.",
          "Para corrigir uma folha já fechada no eSocial (S-1299 aceito), reabra a competência no DP: o S-1298 (reabertura) sai junto na fila.",
          "Com o S-1298 aceito, feche a competência de novo e gere os periódicos: quem já tinha S-1200 ou S-1210 aceito recebe a retificação, e sai um novo S-1299.",
        ],
      },
      {
        titulo: "Transmitir os eventos ao eSocial",
        passos: [
          "Clique em “Enviar ao eSocial”, no alto da tela. Com eventos prontos, o botão diz quantos são, como “Enviar 3 prontos”.",
          "No primeiro envio da empresa, escolha o ambiente: “Produção” vale como declaração oficial; “Produção restrita” é teste.",
          "Se o Assinador do Connect não responder, use “Baixar o Assinador”, abra o arquivo e clique em “Procurar de novo”. Ligue no CertDigital o certificado da empresa, ou o do escritório com procuração eletrônica no eSocial, e confira o “Certificado” escolhido.",
          "Clique no botão do grupo: tabelas, não periódicos ou periódicos. Ele envia todos os prontos daquele grupo, até 50 por vez, e não só o último que você gerou: confira a fila e descarte o que estiver errado antes.",
          "Alguns minutos depois, abra a janela de novo e clique em “Consultar o retorno”. O evento fica “Aceito”, com o recibo, ou “Rejeitado”, com o motivo na linha.",
        ],
      },
      {
        titulo: "Acompanhar a fila e corrigir um evento",
        passos: [
          "Na aba “Fila de eventos”, clique em “Prontos”, “Com pendência”, “Enviados” ou “Rejeitados” para ver só aquele grupo. Em “Filtros”, recorte pelo “Tipo” e pelo “Colaborador”.",
          "Na aba “O que falta no cadastro”, clique em “Corrigir” no que está como “Falta” e gere os eventos de novo. O que está em “Conferir” não impede o envio: é um código que o Connect sugeriu.",
          "Gerou com o dado errado e ainda não enviou? No “⋯” da linha, clique em “Descartar evento” e confirme. Vale para o que está “Pronto” ou “Com pendência”; o que acabou de sair para o Assinador espera 30 minutos. Descartar um S-2230 tira também o afastamento da folha: recalcule o mês.",
          "No “⋯” da linha, “Ver XML” mostra o evento, e “Excluir no eSocial (S-3000)” desfaz um evento aceito de trabalhador ou da folha: gere o S-3000 e envie. Quando ele é aceito, o original fica como excluído.",
          "Enviou um evento por fora do Connect? No “⋯” da linha, clique em “Registrar recibo manualmente”: o evento fica aceito.",
        ],
      },
      {
        titulo: "Comparar o cálculo com os totalizadores do eSocial",
        passos: [
          "Em DP › Competência do mês, na etapa “Conferir”, abra “Comparar com o eSocial”. Os totalizadores chegam sozinhos quando o retorno é consultado.",
          "Os que vieram pelo portal se importam em “Importar totalizadores”. A tabela mostra, por pessoa, o INSS, o IRRF e o FGTS do cálculo ao lado do eSocial, e marca a diferença acima de 1 centavo.",
        ],
      },
    ],
    dicas: [
      "Gerar e transmitir é de quem trabalha no DP (Colaborador ou Gestor do setor) e dos administradores. Quem usa a tela pelo “Também em…” e a Diretoria só consultam.",
      "O S-2399 não gera verbas: o último pagamento sai na folha do mês, proporcional aos dias até o término.",
      "A saída só é gravada na ficha quando o S-2399 é aceito em produção: rejeitado ou na produção restrita, nada muda. Se ele for excluído pelo S-3000, a saída volta atrás. Para quem teve o S-2399 aceito antes de 15/12/2026, confira a data de saída na ficha: ela não foi gravada sozinha.",
      "Se a pessoa tem matrícula no contrato, o S-2399 sai com ela, e o eSocial procura o início (S-2300) com a mesma matrícula. Confira na fila se o S-2300 está “Aceito”: o Connect não avisa quando ele falta.",
    ],
  },

  // ─── Painel do DP ─────────────────────────────────────────────────────────
  {
    chave: "dp2_painel",
    titulo: "Painel do DP",
    caminhos: ["/dp"],
    resumo: "As competências do mês de todas as empresas, o que pede atenção no DP e os parcelamentos de encargos.",
    secoes: [
      {
        titulo: "Acompanhar o mês",
        passos: [
          "Abra “Painel do DP” e escolha o mês. A tela mostra as competências do mês de todas as empresas (ou da base escolhida na faixa da empresa), com a etapa em que cada uma está.",
          "Clique em “Abertas”, “Calculadas” ou “Fechadas”, no alto, para ver só aquele grupo.",
          "Clique na empresa para abrir a folha dela. A coluna “Alertas” conta os avisos do cálculo, como salário abaixo do piso da convenção.",
        ],
      },
      {
        titulo: "Ver o que pede atenção",
        passos: [
          "A aba “Pedem atenção” junta os avisos do cálculo do mês e os vencimentos. Em “Filtros”, escolha a “Empresa” ou o “Tipo” do aviso.",
          "Os vencimentos são: férias em dobro ou com o concessivo terminando em 60 dias; contrato por prazo determinado e estágio terminando em 30 dias; salário-família de quem faz 14 anos; dependente de IRRF que faz 21 ou 24 anos; ASO periódico vencendo em 30 dias; e documento da ficha com vencimento (como CNH ou certificado de NR) em 30 dias.",
          "Clique no aviso para abrir a tela onde ele se resolve. Cada um também chega uma vez no sino ao responsável pelo DP da empresa.",
        ],
      },
      {
        titulo: "Controlar um parcelamento de INSS ou FGTS",
        passos: [
          "Na aba “Parcelamentos”, clique em “+ Cadastrar parcelamento” e informe a empresa, o tipo, o número, o valor consolidado, as parcelas e o vencimento da primeira.",
          "As parcelas saem mês a mês. Marque cada uma em “Marcar paga”, com a data e o valor pago (a do INSS é corrigida pela Selic).",
          "O pedido do parcelamento e as guias continuam no e-CAC, no Regularize ou na Caixa.",
        ],
      },
    ],
    dicas: [
      "O ASO é anual para quem está exposto a risco no S-2240 e a cada 2 anos para os demais (NR-7).",
      "As outras telas do DP trabalham uma empresa por vez, a escolhida na faixa da empresa, no alto da tela.",
    ],
  },

  // ─── Competência do mês ───────────────────────────────────────────────────
  {
    chave: "dp2_competencia",
    titulo: "Competência do mês",
    caminhos: ["/dp/competencia"],
    resumo: "Abre, lança, calcula, confere e fecha a folha do mês de uma empresa, e entrega as guias, os holerites e o arquivo do banco.",
    secoes: [
      {
        titulo: "Abrir a folha e lançar os eventos do mês",
        passos: [
          "Em “Competência do mês”, clique em “+ Abrir competência”, escolha o mês e o tipo e confirme. Se ela já existe, abre a que existe.",
          "Na etapa “Lançar”, clique em “+ Lançar” e informe o colaborador, a rubrica e a quantidade ou o valor: horas extras, adicional noturno, faltas, comissões, adiantamentos. O resto (salário, DSR, INSS, IRRF e FGTS) o cálculo faz.",
          "Para a mesma rubrica em várias pessoas, abra o “⋯” ao lado e clique em “Lançar por rubrica ou em grupo”. Quem fica em branco não entra.",
          "Em “Agrupar por”, escolha “Rubrica” para ver a soma do mês por rubrica, com as fixas do contrato.",
        ],
      },
      {
        titulo: "Receber os eventos do cliente ou importar do Pontomais",
        passos: [
          "No “⋯” da etapa “Lançar”, “Pedir os eventos ao cliente” gera um link, sem login, para a empresa informar horas extras, faltas, atrasos e comissões de cada colaborador, ou que não houve nada. O que ela mandar entra como lançamento de origem Cliente.",
          "“Importar planilha ou Pontomais”, no mesmo menu, lê o Excel, o CSV ou o que você colar com o cabeçalho: uma coluna CPF ou Nome e uma por evento (HE 50%, HE 100%, Noturno, Faltas, Atrasos, ou o código ou o nome da rubrica). Horas valem em 10:30 ou 10,5.",
        ],
      },
      {
        titulo: "Lançar o adiantamento salarial (vale)",
        passos: [
          "Informe o percentual e o dia em DP › Configuração da empresa, aba “Pagamento”.",
          "Na etapa “Lançar”, abra o “⋯” e clique em “Lançar o adiantamento”: entra o percentual do salário de cada empregado com contrato, e a folha desconta. Fica de fora quem entrou depois do dia do vale, quem já tem adiantamento no mês e quem saiu.",
        ],
      },
      {
        titulo: "Pagar diferenças retroativas de convenção ou dissídio",
        passos: [
          "Abra a competência em que vai pagar. Na etapa “Lançar”, no “⋯”, clique em “Diferenças retroativas”. Faça isso antes de aplicar o reajuste com a data retroativa em DP › Colaboradores.",
          "Escolha o que mudou (salário por percentual ou piso, uma rubrica paga a menor ou o salário-família que faltou), o instrumento, a data de assinatura, a descrição e o período.",
          "O Connect refaz os meses fechados do período, e a diferença do salário reflete nas horas extras, no adicional noturno, no DSR, na periculosidade e nas férias. No eSocial, as diferenças vão no S-1200 deste mês, com o mês de referência de cada uma.",
        ],
      },
      {
        titulo: "Calcular e conferir a folha",
        passos: [
          "Clique em “Calcular a folha”, no alto da tela. Sem eventos, a folha sai só com o salário e os adicionais fixos.",
          "Na etapa “Conferir”, clique na pessoa para ver o holerite com a memória de cálculo.",
          "Para corrigir um valor que o cálculo deu, clique em “Ajustar” no holerite, escolha o valor, informe o novo e o motivo e confirme em “Ajustar e recalcular”. O ajuste vai para a Auditoria, e calcular de novo o mantém. Para desfazer, use “Retirar o ajuste”, no “⋯” do ajuste.",
          "O bloco “Apuração” mostra o INSS (DCTFWeb), o IRRF e, para entidade sem fins lucrativos, o PIS a recolher.",
          "A etapa mostra ainda a folha por centro de custo e por tomador, o pedido de vale-transporte do mês e, no empregado doméstico, o total do DAE.",
        ],
      },
      {
        titulo: "Informar retenção de 11%, compensação ou INSS de outra empresa",
        passos: [
          "Na etapa “Lançar”, abra o “⋯” e clique em “Informar retenção ou compensação”. O que for informado abate o devido na apuração, e o que sobrar aparece como saldo.",
          "Quando há colaboradores cedidos a um tomador no mês, o mesmo menu tem “Lançar a retenção na nota”: informe o número, o valor bruto e os materiais e equipamentos. Abaixo de R$ 10,00, a retenção é dispensada.",
          "Se o empregado também trabalha em outra empresa, informe o CNPJ e a remuneração de lá em “Outras bases de INSS”, na mesma etapa: o INSS daqui passa a respeitar o teto, e o S-1200 leva a informação ao eSocial. “Copiar outras bases”, no “⋯”, traz as do mês anterior.",
        ],
      },
      {
        titulo: "Fechar e reabrir a folha do mês",
        passos: [
          "Com a folha calculada e conferida, clique em “Fechar competência”, no alto da tela. A competência fechada é a que vale para as médias de férias, 13º e rescisão.",
          "Para mudar depois, o gestor do setor ou o administrador usa “⋯” › “Reabrir”, com o motivo.",
        ],
      },
      {
        titulo: "Baixar holerites, pagar e entregar a folha",
        passos: [
          "Na etapa “Fechar”, a tabela “Saídas da folha” tem uma linha por saída, com o botão à direita. As contas a pagar e a remessa pedem a competência fechada.",
          "“Holerites”: “Baixar” gera um PDF com uma página por colaborador. Com a folha fechada, “⋯” › “Guardar nos Arquivos” põe o PDF na pasta Departamento Pessoal da empresa.",
          "“Relatórios da folha”: “Excel” baixa o resumo por rubrica, a folha analítica, os encargos e as provisões; “⋯” › “Baixar em PDF” traz o mesmo conteúdo em PDF.",
          "“Contas a pagar”: “Lançar” cria os líquidos dos colaboradores (5º dia útil do mês seguinte), o DARF da DCTFWeb e o FGTS (dia 20) e, quando houver, o PIS (dia 25). Lançar de novo atualiza as que seguem em aberto e não mexe nas pagas.",
          "“Remessa do banco”: “Gerar” monta o arquivo CNAB 240 com o líquido de cada um, pela conta pagadora da empresa. Quem está sem banco, agência, conta ou CPF fica de fora e aparece listado ali.",
          "“Lançamentos contábeis”: “CSV” traz os lançamentos da folha, pelas contas das rubricas e das contas da folha.",
          "Há também uma linha “RPA de …” para cada autônomo (categoria 701), com o recibo em PDF, e a “GRCSU dos empregados” no mês do desconto da contribuição sindical.",
        ],
      },
      {
        titulo: "Conferir as guias de INSS, IRRF e FGTS",
        passos: [
          "Em “Guias da folha”, na etapa “Fechar”, o DARF da DCTFWeb baixado pela rotina do Serpro é conferido com o INSS e o IRRF da apuração.",
          "O FGTS Digital não tem API: baixe a GFD no portal e use “Anexar a GFD”, com o valor e o vencimento. O PDF vai para Arquivos, e o valor é conferido com o FGTS do mês.",
        ],
      },
      {
        titulo: "Comparar a folha com a Domínio",
        passos: [
          "Enquanto o DP roda em paralelo com a Domínio, abra “Comparar com a Domínio”, na etapa “Conferir”.",
          "Cole uma pessoa por linha: CPF; proventos; descontos; líquido; INSS; IRRF; FGTS. Campo vazio não é comparado.",
        ],
      },
    ],
    dicas: [
      "A data do pagamento vai no S-1210 e na remessa do banco. Para mudar, use “⋯” › “Acertar a data do pagamento”.",
      "Para mudar quem entra na folha, ajuste os contratos em DP › Colaboradores e calcule de novo. Quem não tem contrato no DP fica fora do cálculo.",
      "O primeiro arquivo de remessa de cada banco vai para teste no banco antes de valer.",
      "A categoria das contas a pagar vem do plano de contas pelo nome (salários, INSS, FGTS, PIS). Sem ela, a conta fica provisória para o BPO classificar.",
      "A competência mensal pode abrir sozinha num dia do mês: veja a rotina em DP › Configuração da empresa, aba “Folha”.",
    ],
  },

  // ─── Colaboradores ────────────────────────────────────────────────────────
  {
    chave: "dp2_colaboradores",
    titulo: "Colaboradores",
    caminhos: ["/dp/colaboradores"],
    resumo: "O quadro de cada empresa, com o contrato que entra no cálculo da folha, as ocorrências, os atestados, os benefícios e os documentos de cada colaborador.",
    secoes: [
      {
        titulo: "Encontrar um colaborador e abrir a ficha",
        passos: [
          "Escolha a empresa na faixa da empresa, no alto da tela. A lista mostra quem tem contrato e quem está “Sem contrato”: sem ele, a pessoa fica fora da folha, do 13º, das férias e da rescisão.",
          "Para achar alguém sem saber a empresa, digite o nome ou o CPF na busca e, em “Filtros”, escolha “Todas as empresas” em “Buscar em”.",
          "No “⋯” da linha, “Abrir a ficha” mostra os dados pessoais, os documentos e o histórico. Na ficha, a aba “Trabalho” leva de volta às telas do DP, com a pessoa já escolhida.",
        ],
      },
      {
        titulo: "Cadastrar e admitir um colaborador",
        passos: [
          "Clique em “+ Novo colaborador”. Com “Pessoa nova”, clique em “Cadastrar em Pessoas”. Com “Já cadastrada, sem contrato”, escolha a pessoa e clique em “Completar o contrato”. “Pessoa nova” é de quem coordena um setor e do administrador; quem não cadastra vê o botão só quando há contrato a completar.",
          "Quem foi contratado numa vaga do Recrutamento já entra na lista, com a admissão em andamento e “Sem contrato”.",
          "Na ficha da pessoa, aba “Visão geral”, quadro “Admissão digital”, o gestor do setor ou o administrador clica em “Gerar link de admissão”. O link vale 7 dias e vai também por e-mail, se a pessoa tiver e-mail na ficha.",
          "Quando a pessoa preencher, confira os dados e clique em “Concluir admissão”. Com a empresa e o salário na ficha, ela ganha o contrato do DP. Sem salário, continua “Sem contrato”: clique nela em “Colaboradores” e complete.",
          "Para mandar a admissão ao eSocial, vá a DP › eSocial, aba “Gerar”, quadro “Admissão no eSocial”.",
        ],
      },
      {
        titulo: "Editar o contrato",
        passos: [
          "Clique na linha da pessoa. O contrato abre em cinco etapas: “Categoria e salário”, “Jornada e lotação”, “Adicionais e saúde”, “Dependentes e pagamento” e “eSocial e observações”.",
          "Ao mudar o salário, informe desde quando vale e o motivo: a mudança vai para o histórico, e a folha de cada mês usa o salário que valia naquele mês.",
          "Clique em “Salvar contrato”. Depois, recalcule as competências abertas.",
        ],
      },
      {
        titulo: "Entender o que cada campo do contrato faz na folha",
        passos: [
          "Horário de trabalho: as horas por mês do cálculo (horas semanais × 5) e a jornada do eSocial saem dele. Os horários se cadastram em DP › Configuração da empresa, aba “Cadastros”.",
          "Centro de custo: a etapa “Conferir” da competência mostra a folha por centro, e o CSV dos lançamentos contábeis ganha a coluna do centro.",
          "Vale-transporte: informe o custo diário, somando ida e volta. A folha desconta 6% do salário, limitado ao custo do benefício nos dias úteis trabalhados.",
          "Exposição a agente nocivo (conforme o LTCAT): gera o adicional da aposentadoria especial nos encargos (12%, 9% ou 6%) e vai no S-1200.",
          "Previdência complementar: a contribuição mensal do empregado sai como desconto (rubrica 065) e entra nas deduções do IRRF.",
          "Empregado doméstico (categoria 104): o cálculo usa os encargos da LC 150/2015, e a etapa “Conferir” mostra o total do DAE para conferir com a guia do eSocial Doméstico.",
          "Professor: informe o valor da hora-aula no salário, as aulas por semana e, se a convenção tem, a hora-atividade. O mês é aulas × 4,5 semanas × valor, mais a hora-atividade e 1/6 de DSR; férias, 13º e rescisão usam esse mês.",
        ],
      },
      {
        titulo: "Mudar várias pessoas de uma vez (reajuste, horário, vale-transporte)",
        passos: [
          "Marque as pessoas na lista e use a barra que aparece: “Reajustar salário…”, “Trocar horário…”, “Trocar centro de custo…”, “Vale-transporte…”, “Contribuição sindical…”, “Aplicar nível…” (quem tem nível salarial) ou “Alterar hora-aula…” (professores).",
          "No reajuste, informe o percentual e, se houver, o piso, e a data em que vale. O S-2206 de cada um sai junto, se a opção estiver marcada.",
          "Depois, recalcule as competências abertas.",
        ],
      },
      {
        titulo: "Registrar advertência, suspensão, licença-prêmio, EPI e outras ocorrências",
        passos: [
          "Na aba “Ocorrências”, clique em “+ Registrar ▾” e escolha o que aconteceu: licença-prêmio, aposentadoria, advertência, suspensão, entrega de EPI, convocação de intermitente, recesso de estágio, cessão ou trabalho temporário ou resilição de professor.",
          "O PDF para assinar da advertência, da suspensão e da entrega de EPI fica no “⋯” da linha. Os dias da suspensão (até 30 seguidos) saem do salário ao calcular a folha.",
          "O bloco “Saldos” mostra a licença-prêmio a gozar, o recesso dos estagiários, com o “Termo de compromisso (PDF)”, e os professores.",
          "Licença-prêmio: os anos de casa e os dias vêm da convenção. O gozo é licença remunerada, com o S-2230 motivo 16; o pagamento em dinheiro entra na folha do mês na rubrica 014, sem INSS, FGTS e IRRF.",
          "Aposentadoria: registre o tipo, o início do benefício e o NB. O aposentado que continua trabalhando segue com INSS e FGTS; na incapacidade permanente o contrato fica suspenso, e o S-2230 motivo 06 tira o salário da folha.",
        ],
      },
      {
        titulo: "Trabalho intermitente, estágio, cessão de mão de obra e professor",
        passos: [
          "Tudo se registra na aba “Ocorrências”, em “+ Registrar ▾”.",
          "Intermitente: registre a convocação com 3 dias corridos de antecedência, o período (até um mês) e as horas. A resposta vence em 1 dia útil e se registra no “⋯” da linha. A aceita entra na folha do mês em que termina, com DSR, férias com 1/3 e 13º proporcionais.",
          "Estagiário: o recesso é de 2,5 dias por mês completo, 30 por ano, e a bolsa continua a mesma no gozo. O saldo está em “Saldos”.",
          "Cessão ou trabalho temporário: informe o tomador (CNPJ e nome) e o período de cada colaborador. A competência mostra a folha por tomador, com 11% dos proventos como referência da retenção, e os eventos do eSocial saem na lotação dele.",
          "Resilição de professor: reduz as aulas por semana a partir do 1º dia de um mês. A parte reduzida é paga como numa rescisão, na folha do mês, e o 13º dela entra no 13º do ano.",
        ],
      },
      {
        titulo: "Lançar atestado ou falta",
        passos: [
          "Na aba “Atestados e faltas”, clique em “+ Lançar”. Informe o período do atestado (CID e arquivo são opcionais) ou o dia da falta, justificada ou não.",
          "O atestado e a falta abonada não descontam. A falta injustificada entra como 1 dia na rubrica de faltas da competência; o DSR da falta, se houver, lance na competência.",
          "Mais de 15 dias seguidos é afastamento: gere o S-2230 em DP › eSocial.",
        ],
      },
      {
        titulo: "Cadastrar dependentes, plano de saúde e outros benefícios",
        passos: [
          "Na aba “Dependentes e benefícios”, clique em “+ Cadastrar dependente”. O salário-família pede o comprovante (vacinação até 6 anos, frequência escolar depois; acaba aos 14), e a dependência no IRRF vai até 21 anos, ou 24 se estudante.",
          "No “⋯” da lista de dependentes, renove os comprovantes em lote e use “Atualizar os contratos”: o cálculo conta só os dependentes em dia.",
          "Plano de saúde: cadastre o plano em “Planos da empresa (cadastro)”, no fim da aba, e inclua cada colaborador em “+ Incluir no plano”, com os dependentes. A folha desconta a parte do empregado; a coparticipação do mês é lançada na competência (rubrica 069).",
        ],
      },
      {
        titulo: "Transferir um colaborador para a matriz ou outra filial",
        passos: [
          "No “⋯” da linha da pessoa, clique em “Transferir para outra empresa”. A opção aparece quando a empresa tem matriz ou filiais.",
          "O contrato passa sem rescisão: admissão, férias, médias e histórico vão junto. No mês, cada empresa calcula só os dias dela, e o 13º sai inteiro no destino.",
          "Os eventos saem na aba “Ocorrências”, no “⋯” da transferência: “Gerar o S-2299 no eSocial (origem)” e “Gerar o S-2200 no eSocial (destino)”.",
        ],
      },
      {
        titulo: "Baixar documentos: ficha de registro, informe de rendimentos, relação de empregados",
        passos: [
          "Na aba “Documentos e relatórios”, em “Documentos do colaborador”, escolha o colaborador, o documento e, se pedir, o ano. Há a ficha de registro, o contrato de experiência, a ficha da CTPS, o histórico PPP, a ficha cadastral, o termo de quitação anual, a ficha financeira, o informe de rendimentos, o termo de estágio e a ficha de EPI.",
          "A ficha financeira e o termo de quitação usam só as competências fechadas do ano. O informe de rendimentos segue o regime de caixa: entra a folha paga no ano, com o 13º na tributação exclusiva.",
          "O histórico PPP junta os períodos de exposição dos S-2240 e os ASOs, para conferir. O PPP oficial é o que o eSocial monta desses mesmos eventos.",
          "Da empresa, a mesma aba baixa a “Relação de empregados”, o “Quadro de horário” e a “Movimentação de empregados” do período.",
          "“Guardar um documento…” põe o arquivo na pasta Departamento Pessoal da empresa, nos Arquivos.",
        ],
      },
      {
        titulo: "Implantar uma empresa: importar colaboradores e histórico",
        passos: [
          "Na aba “Implantação”, importe os colaboradores por planilha ou em “Importar do eSocial”, que traz as pessoas, os contratos e os dependentes. Nada é enviado ao eSocial, e nada é gravado antes de você conferir a prévia.",
          "No eSocial, busque por CPF e admissão, com o certificado ligado no CertDigital deste computador, ou envie os .xml ou o .zip baixados no portal.",
          "Para quem já trabalhava antes do Connect, informe em “Férias, 13º e FGTS de antes do DP” o que já foi gozado e pago. Use “Informar um colaborador…” ou “Colar a lista…”. Sem isso, as férias são contadas desde a admissão, aparecem como vencidas, e a rescisão paga a mais.",
          "Se as férias antigas já foram todas gozadas, basta o campo “Férias quitadas até”, com o fim do último período gozado. O período gozado em parte vai com o início, o fim e os dias.",
          "Confira a coluna “Ficam a gozar” e clique em “Conferir”, no “⋯” da linha. Só depois disso os dados valem nas férias, no 13º e na rescisão.",
          "Para a média de férias, 13º e rescisão de quem já trabalhava antes, use “Importar saldo inicial…”: cole da Domínio uma linha por rubrica e mês. As linhas só entram na média depois de conferidas.",
          "Se a mesma pessoa tem dois cadastros, quem gere o DP usa “Unificar…”, na mesma aba. Não dá para desfazer.",
        ],
      },
      {
        titulo: "Simular o custo de uma admissão ou de um aumento",
        passos: [
          "No “⋯” do alto da tela, clique em “Simular custo”.",
          "Informe o salário e marque os benefícios. O resultado traz o bruto, o líquido, os encargos, o FGTS e as provisões. Nada é gravado.",
        ],
      },
      {
        titulo: "Incluir um sócio no pró-labore",
        passos: [
          "No “⋯” do alto da tela, clique em “Incluir sócio no pró-labore”. Ele transforma o sócio cadastrado no Societário em contrato da categoria 723, com INSS de 11% e IRRF.",
          "Quando o sócio sair, gere o S-2399 em DP › eSocial: aceito, ele tira o sócio da folha.",
        ],
      },
    ],
    dicas: [
      "Estagiário é a categoria 901, autônomo a 701, sócio a 723, doméstico a 104 e intermitente a 111. No intermitente, o salário do contrato é o valor da hora; no professor, o da hora-aula.",
      "Contribuição sindical só desconta de quem autorizou por escrito, marcado no contrato, uma vez por ano, no mês definido na convenção.",
      "A busca no eSocial por CPF tem limite: 10 acessos por dia por empresa (cerca de 9 pessoas) e nenhum do dia 1 ao 7. O que faltar continua no dia seguinte.",
      "O salário da equipe do próprio escritório é dado sensível: sem a permissão de ver salário, a lista mostra “Restrito” e o contrato não abre. O CID do atestado só aparece para quem tem a permissão de dados médicos.",
      "Entrega de EPI com o CA vencido é recusada.",
    ],
  },

  // ─── Férias ───────────────────────────────────────────────────────────────
  {
    chave: "dp2_ferias",
    titulo: "Férias",
    caminhos: ["/dp/ferias"],
    resumo: "Planeja e grava as férias de cada colaborador, as coletivas e as em grupo, com o aviso e o recibo em PDF.",
    secoes: [
      {
        titulo: "Ver quem precisa sair de férias",
        passos: [
          "A tela abre na aba “A vencer”, com a data em “Conceder até” e o “Prazo” de cada período.",
          "As abas “Programadas” e “Gozadas” mostram as férias já gravadas.",
        ],
      },
      {
        titulo: "Planejar as férias da empresa",
        passos: [
          "A aba “Planejamento” mostra cada período com saldo, o último dia para começar sem pagar em dobro (“Começar até”) e o risco.",
          "Clique no colaborador, informe o início previsto e os dias e clique em “Salvar o plano”. O plano não calcula nem lança nada na folha.",
          "Na hora de gravar, use “Programar férias”, no “⋯” da linha: a janela abre com as datas do plano.",
        ],
      },
      {
        titulo: "Programar as férias",
        passos: [
          "Clique em “+ Programar férias” ou no período, na aba “A vencer”.",
          "Informe o início do gozo e o abono, de até 1/3 dos dias. Os dias, as faltas, o período e a data do pagamento vêm preenchidos e podem ser trocados.",
          "Se o colaborador pediu em janeiro, marque “Pagar a 1ª parcela do 13º junto”. Ele sai da folha da 1ª parcela, e a 2ª abate o valor.",
          "Confira o recibo, que se calcula sozinho, e clique em “Gravar férias”. A folha dos meses do gozo paga o salário só dos dias fora das férias e desconta o líquido já pago no recibo.",
        ],
      },
      {
        titulo: "Emitir o aviso e o recibo de férias",
        passos: [
          "Em “Programadas” ou “Gozadas”, abra o “⋯” da linha e use “Baixar o aviso” ou “Baixar o recibo”. Os mesmos botões estão no recibo aberto.",
          "“Guardar nos Arquivos” põe os dois em Arquivos › Departamento Pessoal da empresa e diz o que falta no cadastro.",
          "O aviso pede 30 dias de antecedência, e o colaborador assina o recebimento na mesma folha.",
        ],
      },
      {
        titulo: "Gravar férias coletivas ou de um grupo",
        passos: [
          "Clique em “Coletivas e em grupo”, escolha o tipo, o início, os dias, a data do pagamento e, se quiser, o departamento.",
          "Clique em “Ver a prévia”: aparecem os dias e o líquido de cada um, e quem fica de fora, com o motivo.",
          "Desmarque quem não entra e clique em “Gravar as férias”. O aviso e o recibo de cada um podem ir para os Arquivos na mesma hora.",
          "Nas coletivas, quem tem menos de 12 meses de casa goza férias proporcionais e começa um período aquisitivo novo. Os dias parados além do direito são pagos como salário, na folha.",
        ],
      },
      {
        titulo: "Corrigir ou excluir férias gravadas",
        passos: [
          "No “⋯” da linha, use “Acertar a data do pagamento” ou “Excluir”.",
          "Excluir devolve o saldo do período. Depois, recalcule a folha do mês.",
        ],
      },
    ],
    dicas: [
      "Período que passou do prazo de conceder, ou gozo que termina depois dele, é pago em dobro e ainda não grava. A competência fechada também barra a gravação.",
      "O Connect não comunica as férias coletivas ao Ministério do Trabalho nem ao sindicato: faça isso 15 dias antes do início.",
      "Nas coletivas não há abono: ele depende de acordo com o sindicato.",
      "Só aparece quem tem contrato no DP.",
    ],
  },

  // ─── 13º salário ──────────────────────────────────────────────────────────
  {
    chave: "dp2_decimo",
    titulo: "13º salário",
    caminhos: ["/dp/decimo-terceiro"],
    resumo: "Abre e calcula a 1ª e a 2ª parcela do 13º salário de cada empresa.",
    secoes: [
      {
        titulo: "Abrir uma parcela do 13º",
        passos: [
          "Clique em “+ Abrir parcela” e escolha a parcela, o ano e o mês.",
          "A 1ª parcela vai até 30 de novembro: metade, sem INSS e IRRF. A 2ª é de dezembro, até o dia 20: o ano inteiro, com INSS e IRRF próprios, descontando a 1ª.",
        ],
      },
      {
        titulo: "Conferir e fechar o 13º",
        passos: [
          "A parcela abre na tela da competência. Na etapa “Contratos”, veja “Quem entra no 13º” e confira os salários: o valor sai do salário do contrato e das médias.",
          "Calcule, confira e feche como a folha do mês. As saídas e a remessa do banco ficam na etapa “Fechar”.",
          "Com a 2ª parcela fechada, gere os periódicos em DP › eSocial: o 13º vai na apuração anual, com a 1ª parcela dentro.",
        ],
      },
    ],
    dicas: ["Intermitente, estagiário, sócio e autônomo ficam fora do 13º, com o motivo na lista."],
  },

  // ─── Rescisões ────────────────────────────────────────────────────────────
  {
    chave: "dp2_rescisoes",
    titulo: "Rescisões",
    caminhos: ["/dp/rescisoes"],
    resumo: "Calcula e grava a rescisão do empregado, emite o TRCT, o aviso prévio e os dados do seguro-desemprego, e gera o desligamento no eSocial (S-2299).",
    secoes: [
      {
        titulo: "Fazer a rescisão de um empregado",
        passos: [
          "Clique em “+ Nova rescisão” e informe o colaborador, o último dia trabalhado, o motivo e o aviso.",
          "Clique em “Ver o recibo”. Confira as férias vencidas, as faltas e o 13º já adiantado, que vêm deduzidos, e o “Saldo do FGTS”: ele vem da Implantação, quando informado lá, ou você digita o do extrato da Caixa.",
          "Clique em “Gravar rescisão”. Ela grava o desligamento na ficha e tira a pessoa da folha mensal do mês, porque as verbas do mês estão na rescisão.",
        ],
      },
      {
        titulo: "Emitir o TRCT, a quitação e o aviso prévio",
        passos: [
          "Abra a rescisão na lista, ou o “⋯” da linha, e baixe o TRCT com o termo de quitação, o aviso prévio e os dados do seguro-desemprego.",
          "“Guardar nos Arquivos” põe todos em Arquivos › Departamento Pessoal da empresa e diz o que falta no cadastro.",
          "O nome da mãe e o código sindical o Connect não tem: preencha à mão. A folha do seguro-desemprego traz os dados para digitar no portal Empregador Web; o Connect não transmite.",
        ],
      },
      {
        titulo: "Conferir a multa do FGTS com a guia",
        passos: [
          "No “⋯” da linha, clique em “Conferir a multa do FGTS”.",
          "Informe a base para fins rescisórios, que a Caixa dá, e a multa que o FGTS Digital calculou. Marque se a base já inclui o FGTS das verbas da rescisão.",
          "O Connect refaz a conta do portal e diz se confere. A guia continua sendo gerada no FGTS Digital.",
        ],
      },
      {
        titulo: "Fazer a rescisão de vários colaboradores",
        passos: [
          "Clique em “Em grupo” e informe o último dia, o motivo e o aviso, iguais para todos.",
          "Clique em “Ver a prévia”, marque os colaboradores e clique em “Gravar as rescisões”. As férias vencidas, as faltas e o 13º adiantado vêm de cada um.",
        ],
      },
      {
        titulo: "Gerar o desligamento no eSocial (S-2299)",
        passos: [
          "Na linha da rescisão gravada, clique em “Gerar o evento”: o S-2299 sai com as verbas calculadas e entra na fila do eSocial.",
          "Transmita em DP › eSocial, em “Enviar ao eSocial”, pelo grupo dos não periódicos.",
        ],
      },
      {
        titulo: "Corrigir ou excluir uma rescisão",
        passos: [
          "No “⋯” da linha, use “Refazer”, “Acertar a data do pagamento” ou “Excluir”.",
          "Excluir desfaz o desligamento na ficha, devolve a pessoa à folha e apaga o S-2299 que ainda não foi enviado. Não vale com a folha do mês fechada nem depois que o S-2299 foi enviado.",
          "Se o S-2299 já foi aceito por engano, exclua o evento em DP › eSocial, no “⋯” da linha, em “Excluir no eSocial (S-3000)”.",
        ],
      },
    ],
    dicas: [
      "O INSS e o IRRF da rescisão entram na Apuração da competência, em Conferir. O FGTS vai na guia rescisória, fora da guia do mês.",
      "Hora extra, comissão e falta lançadas na folha do mês do desligamento não entram na rescisão: o recibo avisa quando há lançamento.",
      "A rescisão complementar e as férias em dobro ainda não são calculadas aqui.",
      "Sócio, autônomo e estagiário não aparecem aqui: eles não têm rescisão, e o fim do contrato deles é o S-2399, em DP › eSocial.",
      "Só aparece quem tem contrato no DP.",
    ],
  },

  // ─── Indicadores e relatórios ─────────────────────────────────────────────
  {
    chave: "dp2_indicadores",
    titulo: "Indicadores e relatórios",
    caminhos: ["/dp/indicadores"],
    resumo: "Os números da folha de uma empresa, um relatório com as colunas que você escolhe e a transparência salarial.",
    secoes: [
      {
        titulo: "Ver o custo da folha",
        passos: [
          "Escolha a empresa na faixa da empresa, no alto da tela, e abra a aba “Custos da folha”. Entram só as competências mensais fechadas.",
          "Clique no mês para abrir a competência.",
        ],
      },
      {
        titulo: "Montar um relatório com as suas colunas",
        passos: [
          "Na aba “Relatório montado”, escolha as “Colunas” e recorte em “Filtros”.",
          "Escolha a competência e exporte em Excel.",
        ],
      },
      {
        titulo: "Ver a transparência salarial",
        passos: [
          "Abra a aba “Transparência salarial”. Ela compara, por cargo, quantas mulheres e homens há e a média do salário do contrato de cada grupo, com a quebra por raça/cor.",
          "O sexo e a raça vêm dos dados do eSocial do contrato. O relatório é obrigatório para empresas com 100 ou mais empregados (Lei 14.611/2023).",
        ],
      },
    ],
    dicas: ["Com o salário restrito, os valores não aparecem."],
  },

  // ─── Configuração da empresa ──────────────────────────────────────────────
  {
    chave: "dp2_configuracao",
    titulo: "Configuração da empresa",
    caminhos: ["/dp/configuracao"],
    resumo: "O que a folha e o eSocial precisam saber de cada empresa, em cinco abas: Folha, Pagamento, Cadastros, SST e Sindical e feriados.",
    secoes: [
      {
        titulo: "Configurar os encargos e o ambiente do eSocial",
        passos: [
          "Na aba “Folha”, em “Encargos”, escolha a convenção coletiva e informe o RAT, o FAP e os terceiros, e clique em “Salvar encargos”. Cada bloco da tela tem o seu botão de salvar.",
          "Em “Ambiente do eSocial”, escolha produção ou produção restrita. Em produção, o que for enviado vale como declaração oficial, e a tela pede confirmação.",
          "Na mesma aba ficam os parâmetros da folha e a rotina, com o dia em que a competência abre sozinha.",
        ],
      },
      {
        titulo: "Entender os parâmetros da folha",
        passos: [
          "Arredondamento do líquido: a rubrica 015 completa até o múltiplo, e a 077 desconta no mês seguinte.",
          "Sábado como descanso no DSR: sai dos dias úteis do DSR e do vale-transporte. O dia de segunda a sexta em que a empresa não trabalha, pela ficha dela, entra do mesmo jeito.",
          "Desoneração: com a alíquota da CPRB, a patronal sobre a folha segue a reoneração gradual da Lei 14.973/2024 (10% em 2026 e 15% em 2027), e a CPRB sai na apuração sobre a receita bruta informada.",
          "Empresa centralizadora, do mesmo CNPJ raiz: a competência dela mostra a apuração consolidada e confere o DARF com o total.",
        ],
      },
      {
        titulo: "Definir a conta pagadora, o adiantamento e a data da folha",
        passos: [
          "Na aba “Pagamento”, preencha “Conta pagadora” (de onde sai o salário no arquivo do banco), “Adiantamento” (o percentual e o dia do vale) e “Data da folha” (5º dia útil, dia fixo ou último dia útil).",
          "Salve cada bloco no botão dele.",
        ],
      },
      {
        titulo: "Cadastrar cargos, horários de trabalho e níveis salariais",
        passos: [
          "Na aba “Cadastros”, cadastre os cargos (com o CBO) e as funções: o contrato escolhe os dois, e eles vão no S-2200.",
          "Em “+ Novo horário”, informe os dias da semana, a entrada, a saída e o intervalo. O contrato e a tela Escalas usam esses horários.",
          "Nos níveis salariais, cadastre as faixas por tempo de casa. A grade de professor é um nível em que o valor das faixas é o da hora-aula.",
        ],
      },
      {
        titulo: "Cadastrar médicos, ambientes de trabalho e EPI",
        passos: [
          "Na aba “SST”, em “Responsáveis”, informe o médico do PCMSO e quem responde pelos registros ambientais do LTCAT: eles vão no S-2220 e no S-2240.",
          "Em “+ Cadastrar ▾”, inclua o médico do ASO, o ambiente de trabalho (com os agentes nocivos) ou o EPI, com o número e a validade do CA.",
        ],
      },
      {
        titulo: "Contribuição sindical, guia GRCSU e feriados",
        passos: [
          "Na aba “Sindical e feriados”, escolha o sindicato patronal da empresa que opta por recolher. O sindicato se cadastra em DP › Convenções coletivas.",
          "No menu do bloco “Contribuição sindical”, baixe a guia patronal ou a “GRCSU avulsa…”. O boleto com código de barras é emitido no site da Caixa com esses dados.",
          "Os feriados aparecem só para consulta. Para cadastrar os do município, clique em “Feriados locais”: ele leva a Configurações › Feriados, aba “Locais”, onde se cadastra um a um ou por planilha.",
        ],
      },
      {
        titulo: "Copiar a configuração para outra empresa",
        passos: [
          "Na aba “Folha”, no “⋯” do alto, clique em “Guardar como perfil…” e dê um nome.",
          "Na outra empresa, no mesmo menu, clique em “Aplicar perfil…”. A conta pagadora, a SST e a centralização não vão junto.",
        ],
      },
    ],
    dicas: [
      "Sem configuração, o cálculo usa a CLT: hora extra de 50% e 100%, adicional noturno de 20%, RAT de 2%, FAP 1 e terceiros de 5,8%.",
      "O Connect já traz os feriados estaduais das 27 UFs e os municipais das capitais. Os da UF e do município da empresa entram no DSR sobre as horas extras e no vale-transporte.",
    ],
  },

  // ─── Convenções coletivas ─────────────────────────────────────────────────
  {
    chave: "dp2_convencoes",
    titulo: "Convenções coletivas",
    caminhos: ["/dp/convencoes"],
    resumo: "Os percentuais, o piso e as regras de cada convenção coletiva, e os sindicatos patronais.",
    secoes: [
      {
        titulo: "Cadastrar uma convenção coletiva",
        passos: [
          "Clique em “+ Nova convenção”.",
          "Preencha “Geral”, “Hora extra” (dia útil, sábado, domingo, feriado e, se houver, o excedente a partir de algumas horas no dia) e “Contribuição e licenças”. O piso dispara o alerta de salário abaixo dele.",
          "Clique em “Criar convenção”.",
        ],
      },
      {
        titulo: "Ligar a convenção a uma empresa",
        passos: [
          "Em DP › Configuração da empresa, aba “Folha”, escolha a “Convenção coletiva”.",
          "Clique em “Salvar encargos”.",
        ],
      },
      {
        titulo: "Cadastrar o sindicato patronal",
        passos: [
          "Na aba “Sindicatos patronais”, clique em “+ Novo sindicato patronal” e informe a tabela da contribuição.",
          "Depois, escolha o sindicato em DP › Configuração da empresa, aba “Sindical e feriados”.",
        ],
      },
    ],
    dicas: [
      "Só o gestor do setor e os administradores mudam as convenções.",
      "Sem convenção, a empresa é calculada pela CLT, mas a hora extra aprovada em “Horas extras” não entra na folha: o percentual vem do sindicato.",
    ],
  },

  // ─── Rubricas ─────────────────────────────────────────────────────────────
  {
    chave: "dp2_rubricas",
    titulo: "Rubricas",
    caminhos: ["/dp/rubricas"],
    resumo: "Os proventos e descontos do escritório, com as incidências de INSS, FGTS e IRRF. Valem para todas as empresas.",
    secoes: [
      {
        titulo: "Criar ou editar uma rubrica",
        passos: [
          "Clique em “+ Nova rubrica” ou na linha da rubrica.",
          "Preencha o bloco do eSocial: sem a natureza, o evento fica com pendência. As contas contábeis de débito e crédito também ficam na rubrica.",
          "A rubrica do motor o Connect calcula, e o tipo e as incidências dela seguem a lei. Na rubrica livre, o DP informa o valor no mês.",
        ],
      },
      {
        titulo: "Unir rubricas repetidas ou tirar uma de uso",
        passos: [
          "No “⋯” da rubrica, clique em “Unificar com…” e escolha a que fica.",
          "“Excluir” só apaga a rubrica que nunca foi usada. A que já foi usada se desativa.",
        ],
      },
      {
        titulo: "Definir as contas contábeis da folha",
        passos: [
          "Na aba “Contas da folha”, informe para onde vão o líquido, os encargos da empresa e as provisões nos lançamentos contábeis.",
          "Clique em “Salvar contas”.",
        ],
      },
      {
        titulo: "Comparar as rubricas com o eSocial",
        passos: [
          "Na aba “Conferência com o eSocial”, cada rubrica é comparada com o que vai no eSocial.",
          "Para comparar com a tabela que já está no governo, solte os XML do S-1010 da empresa, do portal do eSocial ou da Domínio. Rubrica que só existe lá e ainda é usada: crie como rubrica livre, com o mesmo código.",
        ],
      },
    ],
    dicas: ["Só quem gere o DP (o gestor do setor e os administradores) muda as rubricas."],
  },

  // ─── Cálculos ─────────────────────────────────────────────────────────────
  {
    chave: "dp2_calculos",
    titulo: "Cálculos",
    // `/dp/tabelas` (as Tabelas oficiais) só redireciona para a aba Tabelas daqui.
    caminhos: ["/dp/calculos", "/dp/tabelas"],
    resumo: "Como o DP faz cada conta da folha, com exemplo e base legal, e as tabelas oficiais de INSS, IRRF, salário mínimo e salário-família.",
    secoes: [
      {
        titulo: "Entender uma conta da folha",
        passos: [
          "Escolha a competência e uma aba: “Mensal”, “Impostos”, “Encargos”, “Médias”, “Férias”, “13º”, “Rescisão” ou “Sem vínculo”.",
          "Abra a fórmula para ver o exemplo e a base legal.",
        ],
      },
      {
        titulo: "Consultar ou gravar as tabelas oficiais",
        passos: [
          "Na aba “Tabelas”, veja a versão que vale de cada tabela. As anteriores ficam recolhidas.",
          "Quando sair uma portaria antes de o Connect ser atualizado, o gestor do setor ou o administrador usa “+ Gravar tabela do escritório”: escolha a tabela e “Vale a partir de”.",
          "A tabela gravada vale para todas as empresas e, na mesma vigência, fica no lugar da outra.",
        ],
      },
    ],
  },

  // ─── Horas extras ─────────────────────────────────────────────────────────
  {
    chave: "dp_horas_extras",
    titulo: "Horas extras",
    caminhos: ["/horas-extras"],
    resumo:
      "Lança e aprova as horas extras dos colaboradores, e mostra quais já entraram na folha. A aprovada vira lançamento na competência do mês do DP.",
    secoes: [
      {
        titulo: "Lançar horas extras",
        passos: [
          "Em “Horas extras”, clique em “+ Lançar horas extras”. Pela ficha do colaborador também dá: aba “Trabalho”, quadro “No DP”, “Abrir” na linha “Horas extras”.",
          "Na janela, escolha o “Colaborador”, a “Data” e o “Tipo de dia”, informe as “Horas extras” e, se quiser, a “Justificativa”. O percentual vem da convenção da empresa e aparece logo abaixo. O sábado é reconhecido pela data.",
          "Clique em “Lançar horas extras”. O lançamento entra na aba “Pendentes”, à espera da aprovação.",
        ],
      },
      {
        titulo: "Aprovar ou reprovar um lançamento",
        passos: [
          "Na aba “Pendentes”, recorte pela “Empresa” e pelo “Colaborador” em “Filtros” e pelo período na pílula ao lado. A lista começa pela empresa em que você está trabalhando; “Todas as empresas” é uma opção do filtro.",
          "Clique em “Aprovar” ou “Reprovar” na linha, ou marque várias e use os mesmos botões na barra que aparece. Clicar na linha abre as horas extras da pessoa; lá, o “⋯” aprova, reprova ou devolve com “Voltar para pendente”.",
          "A hora extra aprovada entra sozinha na folha do mês, em DP › Competência do mês, com o percentual da convenção para o tipo de dia: dia útil, sábado, domingo ou feriado.",
          "Se a empresa não tem convenção no DP, a competência do mês não está aberta ou a pessoa não tem contrato no DP, a hora extra aprovada fica na aba “Aprovadas fora da folha”, com o motivo, e entra sozinha quando ele se resolve.",
        ],
      },
    ],
    dicas: [
      "As quatro abas mostram onde cada hora extra está: “Pendentes”, “Aprovadas fora da folha”, “Na folha” e “Reprovadas”.",
      "Só o gestor do setor e os administradores lançam e aprovam horas extras. Excluir um lançamento é só do administrador.",
      "A competência fechada não recebe a hora extra: reabra a competência para ela entrar. Reprovar ou devolver a que já está na folha tira o lançamento da competência aberta.",
    ],
  },

  // ─── Escalas ──────────────────────────────────────────────────────────────
  {
    chave: "dp_escalas",
    titulo: "Escalas",
    caminhos: ["/escalas"],
    resumo: "Monta e mostra a escala de trabalho dos colaboradores: o horário, a folga e o feriado de cada dia. Abre nos próximos 30 dias.",
    secoes: [
      {
        titulo: "Montar a escala de trabalho",
        passos: [
          "Em “Escalas”, clique em “+ Montar escala” e escolha a “Empresa” e os “Colaboradores” (até 200 por vez).",
          "Informe o “Período” (até 93 dias), o “Horário” e os “Dias da semana”. Se quiser, marque “Lançar folga nos outros dias da semana” e escolha se há folga ou trabalho no feriado.",
          "Clique em “Montar escala”. O dia que já tem escala fica como está, e o dia de trabalho que cai nas férias gravadas no DP fica de fora.",
        ],
      },
      {
        titulo: "Consultar e ajustar a escala",
        passos: [
          "Use a pílula de período (“Próximos 7 dias”, “Este mês”, “Próximo mês”, “Últimos 30 dias” ou as datas que quiser) e, em “Filtros”, a “Empresa” e o “Colaborador”.",
          "Clique na linha para abrir a escala completa da pessoa.",
          "Para mudar a situação de um dia, use o “⋯” da linha: “Marcar como confirmada”, “Marcar como alterada”, “Marcar como realizada”, “Marcar como planejada” ou “Cancelar o dia”.",
        ],
      },
    ],
    dicas: [
      "O campo “Horário” lista os horários de trabalho da empresa, cadastrados em DP › Configuração da empresa, aba “Cadastros”. Sem horário, a escala marca só o dia.",
      "O dia cancelado não aparece nesta lista; na escala da pessoa ele continua.",
      "Só o gestor do setor e os administradores montam a escala e mudam a situação. Excluir um dia é só do Administrador ou do Super Admin.",
    ],
  },

  // ─── Treinamentos ─────────────────────────────────────────────────────────
  {
    chave: "dp_treinamentos",
    titulo: "Treinamentos",
    caminhos: ["/treinamentos"],
    resumo: "Catálogo de treinamentos do escritório, com as turmas de cada um, os colaboradores que participaram e o que está vencido.",
    secoes: [
      {
        titulo: "Ver quem está com o treinamento vencido",
        passos: [
          "Clique em “Vencidos”, “A vencer (60 dias)” ou “Não realizados”, no alto da tela: a aba “Participações” abre já filtrada.",
          "Em “Filtros”, recorte pela “Empresa”, pelo “Prazo” e pelo “Treinamento”.",
        ],
      },
      {
        titulo: "Cadastrar um treinamento",
        passos: [
          "Clique em “Novo treinamento”.",
          "Preencha o “Nome do treinamento” e, se quiser, a “Descrição”, a “Carga horária” e a “Validade” em meses.",
          "Clique em “Salvar”. A tela do treinamento já abre. Para voltar a ela, clique no treinamento, na aba “Catálogo”.",
        ],
      },
      {
        titulo: "Criar uma turma",
        passos: [
          "No treinamento, na lista “Turmas”, clique em “+ Nova turma” e informe a “Data” e, se quiser, o “Turno” e o “Instrutor”.",
          "Clique em “Criar turma”. A turma já abre. Para voltar a ela, clique na linha da turma.",
        ],
      },
      {
        titulo: "Incluir participantes e registrar o resultado",
        passos: [
          "Na turma, clique em “+ Adicionar participantes”, filtre pela “Empresa”, escolha um ou mais “Colaboradores” e confirme em “Adicionar participante” (com vários, o botão diz quantos).",
          "Todo participante começa como “Planejado”. Escolha a situação na linha dele (grava na hora) ou marque vários e use “Marcar como Realizado” ou “Ausente”.",
        ],
      },
    ],
    dicas: [
      "Excluir uma turma, pelo botão “⋯” da linha, leva junto os participantes dela. Excluir treinamento, turma ou participante é só do Administrador ou do Super Admin.",
      "Treinamento sem validade aparece como “Sem validade”; preencha a validade nos que precisam de reciclagem.",
      "Para tirar um treinamento de uso sem apagar o histórico, abra-o, clique em “Editar” e desligue “Ativo”.",
      "Só o gestor do setor e os administradores cadastram treinamentos, turmas e participantes.",
    ],
  },

  // ─── Avaliações de desempenho ─────────────────────────────────────────────
  {
    chave: "dp_avaliacoes",
    titulo: "Avaliações de desempenho",
    caminhos: ["/avaliacoes"],
    resumo:
      "Organiza as avaliações de desempenho em ciclos. Cada ciclo é uma grade com as notas por competência dos colaboradores avaliados e o plano de desenvolvimento de cada um.",
    secoes: [
      {
        titulo: "Cadastrar as competências",
        passos: [
          "Clique na aba “Competências”.",
          "Clique em “Nova competência”, preencha o “Nome da competência” e, se quiser, a “Descrição”.",
          "Clique em “Cadastrar”. A coluna “Uso” mostra em quantas avaliações cada uma já recebeu nota.",
          "Para mudar o nome ou a descrição, clique na competência. Desligar “Ativa” tira a competência da grade dos ciclos; as notas já dadas continuam.",
        ],
      },
      {
        titulo: "Abrir um ciclo de avaliação",
        passos: [
          "Clique em “Novo ciclo”.",
          "Na janela, preencha o “Nome do ciclo”, o “Início” e, se já souber, o “Fim”.",
          "Clique em “Criar ciclo”. O ciclo já abre, com a situação “Aberto”. Para voltar a ele, clique no ciclo, na aba “Ciclos”.",
        ],
      },
      {
        titulo: "Avaliar os colaboradores",
        passos: [
          "Dentro do ciclo, clique em “+ Avaliar colaboradores”, filtre pela “Empresa”, escolha as pessoas e clique em “Pôr na grade”.",
          "Na grade, digite a nota de 0 a 10 na coluna de cada competência. Ela grava ao sair da célula, e a média da linha muda na hora. Competência sem nota não entra na média.",
          "Clique no nome da pessoa para abrir o painel ao lado, preencha “Observações”, “Plano de desenvolvimento” e “Prazo de melhoria”, se for o caso, e clique em “Salvar”.",
        ],
      },
      {
        titulo: "Encerrar o ciclo",
        passos: [
          "Quando todas as avaliações estiverem feitas, abra o ciclo. A grade diz quantas pessoas ainda estão “sem nota”.",
          "No “⋯” do alto do ciclo, clique em “Encerrar ciclo” e confirme.",
          "Ele sai da lista dos abertos; para ver, escolha “Encerrados” em “Filtros”.",
        ],
      },
    ],
    dicas: [
      "As competências avaliadas ficam na aba “Competências”, nesta mesma tela. Quem gere as avaliações cadastra em “Nova competência”; sem nenhuma, não dá para avaliar.",
      "Depois de encerrado, o ciclo não recebe mais colaboradores e não reabre. As notas de quem já estava na grade ainda podem ser corrigidas por quem gere as avaliações.",
      "Para corrigir uma nota, mude o número na grade; apagar o número tira a nota.",
    ],
  },
];

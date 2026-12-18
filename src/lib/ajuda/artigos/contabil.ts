import type { ArtigoDeAjuda } from "../tipos";

// Os artigos do Contábil (05/11/2026), escritos a partir do código de cada
// tela. Os rótulos entre aspas curvas são os da tela: quando um botão mudar de
// nome, o texto muda junto.
export const ARTIGOS_CONTABEIS: ArtigoDeAjuda[] = [
  {
    chave: "contabil_revisao",
    titulo: "Revisão do fechamento",
    caminhos: ["/revisao-contabil"],
    resumo:
      "Confere os documentos do fechamento de uma empresa (balancete, balanço, DRE, razão, faturamento, serviços, entradas e guias do e-CAC) e aponta as inconsistências por item do manual de conferência do balanço.",
    secoes: [
      {
        titulo: "Como abrir um fechamento",
        passos: [
          "Abra “Revisão do fechamento” no menu do Contábil e clique em “Novo fechamento”.",
          "Escolha a empresa. Só aparecem as que têm CNPJ no cadastro, porque a revisão confere o CNPJ de cada documento.",
          "Informe o início e o fim do período. Se o regime mudou no meio do ano, abra um fechamento para cada parte.",
          "Confira o regime tributário declarado: ele vem do cadastro da empresa quando o cadastro diz qual é. Deixado como “Não informado”, a análise aponta “Regime tributário a confirmar”.",
          "Clique em “Abrir fechamento”.",
        ],
      },
      {
        titulo: "Como enviar e conferir os documentos",
        passos: [
          "Na aba “Documentos”, arraste os arquivos para a área de envio ou clique nela para escolher. Vale PDF com texto, Excel (.xlsx), CSV, TXT ou ZIP, até 10 MB por arquivo.",
          "Clique em “Enviar”. Cada arquivo é lido na chegada; o que não deu para ler fica na fila com o motivo.",
          "Confira na lista como cada arquivo foi reconhecido. “Só arquivado” quer dizer que o arquivo ficou guardado, mas não entra nas conferências.",
          "Clique em “Conferir leitura” para ver o que foi lido. No balancete, clique em “Corrigir” na linha lida errado e informe só o valor que mudou.",
          "Desligue “Na análise” no documento que não deve entrar, como uma versão antiga do balancete.",
        ],
      },
      {
        titulo: "Como executar a análise",
        passos: [
          "Abra a aba “Análise”.",
          "Se precisar, mude a “Tolerância das conferências”, em reais, e clique em “Salvar”.",
          "Clique em “Executar análise”. A tela mostra a posição identificada e cada teste, com estado, diferença, fórmula e fonte.",
          "Quando o fechamento, os documentos, uma correção ou a tolerância mudam, o aviso no topo pede uma nova execução: clique em “Executar de novo”.",
        ],
      },
      {
        titulo: "Como acompanhar as inconsistências",
        passos: [
          "Abra a aba “Inconsistências”. Use a busca, a gravidade e a natureza e clique em “Filtrar”.",
          "Clique em “Acompanhar” no achado.",
          "Informe o responsável, escolha o estado e escreva a anotação.",
          "Clique em “Salvar acompanhamento”. A anotação entra no relatório.",
        ],
      },
      {
        titulo: "Como baixar o relatório",
        passos: [
          "Abra a aba “Relatório” e confira a prévia.",
          "Clique em “Relatório (.md)” para o relatório completo, em “Pendências (.csv)” para a lista que abre no Excel, ou em “Execução (.json)” para guardar a execução inteira.",
          "Os relatórios das execuções anteriores ficam na aba “Análise”, em “Execuções”.",
        ],
      },
    ],
    dicas: [
      "A revisão não faz lançamentos, não ajusta saldos e não substitui o revisor. “Confere no escopo” não é aprovação, e teste não executado também não.",
      "Valor sob revisão não é perda confirmada.",
      "A aba “Manual” segue a ordem do Manual de Conferência do Balanço do time. Item em “Conferência manual” depende de sistema externo e também não é aprovação.",
      "PDF escaneado precisa passar por OCR antes. Planilha .xls precisa ser salva como .xlsx ou CSV.",
      "Uma execução nova começa sem acompanhamento, porque os achados são renumerados. O acompanhamento das anteriores fica no relatório delas.",
      "O mapeamento pelo manual, as gravidades e os critérios internos (saldo antigo acima de 90 dias, janela de 5 dias entre a guia e a baixa, pró-labore até o fim do mês seguinte) ainda estão em validação pelo time contábil.",
      "Excluir o fechamento é de quem coordena o setor e apaga os documentos, as análises e o acompanhamento juntos.",
    ],
  },
  {
    chave: "contabil_core",
    titulo: "Contábil Core",
    caminhos: ["/contabil-core"],
    resumo:
      "Importa o extrato bancário em OFX, PDF ou planilha, classifica as transações em lançamentos pelas regras e pelas contrapartes (o NEO) e gera o arquivo de importação de lançamentos do Domínio.",
    secoes: [
      {
        titulo: "Como importar um extrato",
        passos: [
          "Na aba “Configurações”, confira se a conta bancária está cadastrada e ligada à conta contábil do banco.",
          "Na aba “Importações”, escolha a conta bancária e o arquivo (OFX, PDF ou planilha) e clique em “Importar”.",
          "Se o arquivo for de outra conta, ele é recusado. Se não disser todos os dados da conta, confira e clique em “É desta conta: importar”.",
          "Confira o resultado: importadas, já existentes e recusadas por valor suspeito. O aviso de saldo aparece quando o fechamento não bate com o extrato anterior da conta.",
        ],
      },
      {
        titulo: "Como classificar",
        passos: [
          "Na aba “NEO”, escolha a competência e clique em “Rodar o NEO”. As regras classificam primeiro; o que sobra é classificado pela contraparte (CPF/CNPJ ou nome no histórico).",
          "O que ficou pendente aparece com o motivo. Marque as transações, escolha a conta, escreva o histórico e clique em “Classificar”.",
          "Para não repetir o trabalho no mês seguinte, cadastre uma regra na aba “Regras” com o trecho do histórico que se repete.",
          "Para desfazer uma classificação, abra a aba “Extrato” e clique em “Desfazer” na transação. Ela volta para a fila e espera decisão de uma pessoa.",
          "Na aba “NEO”, “Classificadas” lista o que o NEO e as pessoas já classificaram, com a conta e como (regra, contraparte ou manual); dali dá para reclassificar, compor ou desfazer. “Erros” mostra o motivo de cada erro, e “Desfeitas”, as classificações canceladas, quem cancelou e o motivo.",
          "No NEO e no Extrato, a busca fica à vista; a competência, a conta bancária, o débito ou crédito, o período (um recorte dentro da competência) e a faixa de valor ficam no botão “Filtros”: escolha e clique em “Aplicar”. O valor é sem sinal: para achar um débito de R$ 150,00, digite 150.",
        ],
      },
      {
        titulo: "Como gerar o arquivo do Domínio e as outras exportações",
        passos: [
          "Abra a aba “Registros” e, em “Arquivo”, escolha o que exportar: os lançamentos para o Domínio, os lançamentos contábeis, uma baixa de NF-e ou NFS-e, ou a simples conferência (transação × nota × comprovante).",
          "Escolha a competência e, se quiser, a conta bancária. No Domínio, escolha TXT para importar ou CSV e Excel para conferir; os outros saem em CSV ou Excel. Clique em “Baixar arquivo”.",
          "Leia os avisos: conta sem código reduzido não é importada pelo Domínio.",
          "Para exportar o extrato, filtre a aba “Extrato” e clique em “Excel” ou “CSV”: o arquivo traz as mesmas linhas da tela, sem a paginação.",
        ],
      },
      {
        titulo: "Como cuidar do plano de contas",
        passos: [
          "Na aba “Configurações”, em “Plano de contas”, busque pelo código, pelo reduzido ou pela descrição e filtre pelo tipo da conta.",
          "Para excluir várias contas, marque-as e clique em “Excluir marcadas”, ou em “Excluir todas” para o plano inteiro. A conta em uso (regra, contraparte, conta bancária, conta filha, lançamento ou gasto de cartão) fica, e as outras saem.",
          "Se a planilha do plano não traz a coluna “Tipo”, configure antes as faixas em “Faixas por tipo”: cada código recebe o tipo da faixa em que cai. Um código fora de toda faixa vira erro na importação, e faixas de tipos diferentes não podem se sobrepor.",
        ],
      },
      {
        titulo: "Como acompanhar o trabalho das empresas",
        passos: [
          "A aba “Painel” mostra a carteira do escritório na competência: em cada empresa, as transações importadas, as classificadas, as pendências, os erros e o valor pendente, com as de mais pendências primeiro. Clique na empresa para passar a trabalhar nela.",
          "A empresa se escolhe na faixa “Trabalhando em”, no alto da tela, como nas outras telas do Connect: as abas de empresas da faixa trocam a empresa aberta sem sair da aba do Contábil Core.",
          "Abaixo, os números da empresa aberta: as transações com e sem lançamento, a classificação por conta bancária e a atividade dos últimos meses.",
          "Na aba “NEO”, em “Conflitos e qualidade”, veja quantas classificações por regra tiveram a conta diferente da que a contraparte daria, os pares de contas e os maiores casos.",
        ],
      },
      {
        titulo: "Como gerar a DRE, o Balancete e o Livro Caixa",
        passos: [
          "Abra a aba “Relatórios” e escolha o relatório: “DRE”, “Balancete de Verificação” ou “Livro Caixa”.",
          "Em “Filtros”, escolha o período (as duas datas entram; sem datas, é todo o histórico) e clique em “Aplicar”. O “?” ao lado das abas diz o que o relatório soma.",
          "A DRE e o Balancete somam os lançamentos do razão de cada conta (a classificação desfeita não entra; a conta sintética mostra só o próprio movimento). O Livro Caixa percorre o extrato de cada conta bancária, com o saldo acumulado a partir do que veio antes do período.",
          "Clique em “Excel” para baixar a planilha do relatório ou em “Imprimir” para imprimir ou salvar em PDF.",
        ],
      },
      {
        titulo: "Como conciliar o Razão com o extrato",
        passos: [
          "Na aba “Conciliação”, em “Razão × extrato”, escolha a conta bancária e envie o “Razão da conta” (Excel ou PDF, de uma conta só).",
          "Se a conta é do Itaú, anexe também a “Consulta de pagamentos do SISPAG”: com ela, os lotes (TED e crédito em conta) são separados pagamento a pagamento.",
          "Clique em “Conciliar”. O Razão é cruzado com o extrato já importado desta conta no mesmo período, e a tela aponta as pendências. Nada é gravado até aqui.",
          "Para registrar quais lançamentos compõem o valor do banco, clique em “Revisar composição manualmente”. A revisão guarda o Razão, o relatório e as referências do Razão e do extrato; nenhum lançamento, saldo ou classificação do NEO muda.",
          "Na revisão, ponha um “Razão de apoio” (FGTS a recolher, impostos ou outras contas, inclusive de períodos anteriores) para buscar a composição das provisões.",
        ],
      },
      {
        titulo: "Como importar e associar notas fiscais",
        passos: [
          "Na aba “Notas”, clique em “Importar notas” ou arraste para a área os arquivos: XML de NF-e ou NFS-e, ZIP com vários XML, PDF do DANFe ou imagem.",
          "A nota precisa ter a empresa como emitente ou destinatária. A repetida é ignorada, e cada arquivo recusado aparece com o motivo.",
          "Nota com o selo “assinatura não conferida” foi autorizada pela SEFAZ, mas o arquivo foi alterado depois de assinado; passe o mouse no selo para ver o motivo. “OCR” é a nota lida de PDF ou imagem.",
          "Clique em “Associar” e escolha a transação pendente do extrato que paga ou recebe a nota. “Remover associação” desfaz; “Cancelar” tira a nota das associações.",
        ],
      },
      {
        titulo: "Como cadastrar comprovantes de pagamento",
        passos: [
          "Na aba “Comprovantes”, arraste para a área um ou vários PDFs ou imagens de comprovante (PIX, TED, DOC, boleto pago), ou clique em “Escolher arquivos”.",
          "Cada arquivo abre o cadastro com os campos lidos do comprovante. Revise o favorecido, o valor pago e as datas e clique em “Cadastrar comprovante” (na fila, “Salvar e continuar”; “Pular este” segue para o próximo).",
          "Nota fiscal e arquivo já cadastrado são pulados sozinhos, com o motivo. Se já existir um comprovante de mesmo valor, dia e favorecido, a tela pergunta: confirme só se forem dois pagamentos diferentes.",
          "Clique em “Associar” e escolha a transação pendente do extrato que o comprovante paga. “Remover associação” desfaz; “Excluir” tira o comprovante da lista, e o arquivo pode ser cadastrado de novo.",
        ],
      },
      {
        titulo: "Como lançar e distribuir a fatura do cartão",
        passos: [
          "Na aba “Cartões”, cadastre o cartão (nome, bandeira, dias de fechamento e vencimento) e clique em “Faturas”. Em “Nova fatura”, escolha a competência: cada cartão tem uma fatura por mês.",
          "Na fatura, lance os gastos à mão em “Novo gasto” ou importe o CSV (colunas data, descrição e valor) ou o PDF da fatura em “Importar CSV ou PDF”. O mesmo arquivo enviado de novo não duplica as compras.",
          "Para conferir antes de importar, use “Enviar PDF para revisão”, em “Documentos e revisão”: a leitura aparece como rascunho. Revise os itens e o total, marque que resolveu as pendências e clique em “Confirmar fonte principal” (substitui os gastos) ou “Manter só como complementar”.",
          "Feche a fatura e, em “Pagamento”, clique em “Associar pagamento”: escolha o débito do extrato com o valor exato do total. A fatura fica paga e não aceita mais gastos; “Desvincular pagamento” volta para fechada.",
          "Em “Distribuir o pagamento entre contas”, escolha a conta de cada gasto (ou divida um gasto entre contas), salve e clique em “Aplicar ao pagamento”, com o motivo. A transação do extrato ganha um lançamento para cada parte; “Desfazer a distribuição aplicada” devolve a classificação de antes.",
        ],
      },
    ],
    dicas: [
      "O módulo está sendo trazido do Contábil Core por partes. Até a virada, o trabalho do dia continua no Contábil Core.",
      "Antes da virada, quem coordena o setor pode clicar em “Pôr empresa” para testar com uma empresa do cadastro. As empresas, os planos de contas, as regras e os lançamentos de verdade chegam com a carga dos dados.",
      "A “Conciliação do financeiro” compara os documentos do financeiro com o extrato, o SISPAG ou o Razão — ou o Razão com o extrato detalhado e o SISPAG — sem alterar lançamentos, saldos ou o NEO.",
      "Na “Conciliação do financeiro”, a conta bancária e o período são obrigatórios: o período não é presumido pelo arquivo.",
      "Na aba “Notas”, a busca é pelo número; o tipo, a situação, o emitente, o CNPJ, a chave de acesso e a emissão ficam no botão “Filtros”.",
      "O PDF é lido pelo leitor do banco cadastrado na conta (BB, Bradesco, Itaú, Caixa, Sicredi, Sicoob, Santander, Inter, Stone e outros) e só entra se os saldos do extrato fecharem com os lançamentos.",
      "Na planilha (.xlsx, .xls ou .csv), o Connect acha as colunas pelo cabeçalho (Data, Histórico, Crédito, Débito, Valor, Saldo), e o saldo de cada linha confere os lançamentos.",
      "PDF que é imagem (sem texto selecionável) ainda não é lido: importe o OFX ou a planilha da conta.",
      "Desfazer uma importação inteira é de quem coordena o setor: os lançamentos das transações do arquivo são cancelados antes.",
      "PDF e imagem de nota fiscal são lidos pela IA do escritório, que vem desligada: até ela ser ligada, importe o XML da nota. Quem coordena liga em Configurações › “Leitura de documentos por IA”.",
      "O comprovante em PDF com texto é lido pelos rótulos (Favorecido, Valor pago, Data do pagamento), sem IA. A IA só entra quando os rótulos não acham o valor, e para a imagem e o PDF escaneado; desligada, preencha os campos à mão.",
      "Ao rodar, o NEO liga sozinho a nota fiscal e o comprovante que batem com a transação (valor com até R$ 0,01 de diferença; 7 dias para a nota e 3 para o comprovante, que só vale para débito), quando há exatamente um. Sem regra, a contraparte sai do CNPJ da nota (e o número dela vai no histórico) ou do comprovante.",
      "Desfazer a classificação de uma transação solta as notas e os comprovantes associados a ela; a nota volta para pendente.",
      "O PDF da fatura é lido pelo texto (data, descrição, parcela e valor) e conferido com o total declarado. A IA só entra quando o layout não é reconhecido, e para o PDF escaneado na revisão; vem desligada, e quem coordena liga em Configurações › “Leitura de documentos por IA”. Desligada, importe o CSV ou lance os gastos à mão.",
      "Se a classificação do pagamento mudar no NEO depois da distribuição aplicada, desfazer pede para “preservar a classificação atual”: o controle da fatura é encerrado sem mexer no que o NEO tem.",
      "Na aba “Conciliação”, em “Razão de fornecedores” (o antigo ConcilPro), vai o Razão de fornecedores (Excel ou PDF). O processamento roda em segundo plano: cada fornecedor sai com o total de compras e de pagamentos, o valor a pagar e a conciliação FIFO (os pagamentos abatem as notas mais antigas). Prefira o Excel: a leitura é exata e não usa IA. No PDF, o bloco que a leitura pelas colunas não fecha vai à IA, que vem desligada (Configurações › “Leitura de documentos por IA”); desligada, ele fica de fora e a tela avisa.",
      "Enviar de novo o mesmo Razão que terminou com erro, ou que não trouxe nenhum fornecedor, processa de novo. O que já foi concluído com fornecedores é recusado.",
    ],
  },
  // O SPED do Contábil (17/11/2026, melhoria-707): as frases que explicavam a
  // tela embaixo do título e de cada bloco vieram para cá. Desde 18/12/2026
  // (MIG-1085) os passos são telas do grupo "Lançamentos Domínio".
  {
    chave: "contabil_sped",
    titulo: "Lançamentos Domínio e SPED Contribuições",
    caminhos: ["/sped-contabil"],
    resumo:
      "O grupo “Lançamentos Domínio” do menu tem os sete passos do SPED Generator: das notas de entrada à planilha da Domínio, com o que ela já tem, os pagamentos sem nota, as saídas e o ano inteiro num ZIP. “SPED Contribuições”, em Obrigações, manda gerar a EFD Contribuições no motor do SPED.",
    secoes: [
      {
        titulo: "Preparar a empresa uma vez",
        passos: [
          "Escolha a empresa e o mês no alto da tela e abra “De-para contábil”, aba “Plano e contas”.",
          "Exporte o plano de contas na Domínio, abra no Excel e salve como .xlsx ou .csv. Clique em “Enviar plano de contas”. Enviar de novo substitui o plano inteiro.",
          "Na aba “Históricos da Domínio”, envie a relação de históricos padrões (salva como .xlsx ou .csv). A regra passa a mostrar a descrição do código.",
          "Em “Contas fixas”, preencha o débito que não depende do fornecedor (CT-e, NFS-e, imobilizado). Em branco, essas notas seguem a regra do fornecedor, como a NF-e.",
          "O código da filial na Domínio vem do cadastro da empresa, aba SPED: é um campo só, para as entradas, os pagamentos sem nota e as saídas.",
          "Em “Contas dos pagamentos sem nota”, confira os lançamentos-modelo de cada categoria. Eles vencem a regra da categoria; em branco, os pagamentos dela ficam pendentes.",
        ],
      },
      {
        titulo: "1. O que sobe e o que não sobe",
        passos: [
          "No alto, a conta do mês em documentos: entradas = já na Domínio + vão subir + não vão subir + fora do relatório. O selo diz se a conta fecha.",
          "Na aba “Contra a Domínio”, envie o SPED de ICMS/IPI da Domínio do mês (.txt, ou .zip quando passar de 100 MB) e o relatório de entradas dela (salvo como .xlsx ou .csv). O arquivo precisa ser do estabelecimento escolhido.",
          "O SPED casa as notas pela chave; o relatório de entradas, por número, série e valor. “Só na Domínio” são notas que ela tem e o Connect não: vale investigar.",
          "Por padrão tudo o que tem de-para sobe, como no SPED Generator (“Subir também o que a Domínio já tem” vem marcado). Desmarcado, o que a Domínio já tem fica fora dos lançamentos, para não duplicar (vale para a matriz e as filiais).",
        ],
      },
      {
        titulo: "2 e 3. Pendências e De-para contábil",
        passos: [
          "Em “Pendências”, cada linha é um fornecedor e CFOP sem regra, com a conta do plano parecida com o nome dele e a semelhança em porcentagem.",
          "Clique em “Notas e regra”: as notas e a regra abrem ao lado. “Gravar regra e ir à próxima” grava e abre a próxima pendência; “Próxima pendência” pula.",
          "O que não vai para a contabilidade sai por “Não vai para a contabilidade…”, com o motivo: só deste fornecedor ou o CFOP inteiro. Dá para reativar em De-para contábil › Regras.",
          "Para muitos de uma vez, use “Baixar pendências” e “Importar preenchidas”. Quem grava a regra é quem está logado; a coluna “Por” mostra quem foi.",
        ],
      },
      {
        titulo: "4. Relatório de lançamentos",
        passos: [
          "A faixa “Para a Domínio” tem uma linha por tipo de documento, com quantos lançamentos, o valor e se o arquivo vai ser aceito.",
          "Conta sem código reduzido trava o arquivo (a Domínio recusaria a planilha). Conta fora do plano, histórico fora da relação enviada e notas sem de-para só avisam.",
          "Os números e os arquivos seguem os filtros da lista, em todas as páginas.",
        ],
      },
      {
        titulo: "5. Pagamentos sem nota",
        passos: [
          "Em “Documentos”, abra “Enviar documentos”, escolha o “Tipo do documento” e envie os PDFs de um tipo de cada vez. Se o documento não traz data, preencha a “Pasta” (ex.: 05.2025 - RPA): ela dá a competência.",
          "O que a leitura não fechou, ou é imagem, fica em “Para conferir”, para “Corrigir” ou “Preencher à mão”.",
          "Em “Fora da regra”, clique em “Ver documento e regra”: o PDF abre ao lado, com a conta que falta. “Definir regra” grava e leva ao próximo.",
          "Em “Lançamentos prontos”, baixe a planilha da Domínio. Em “Regras”, defina o débito de cada categoria e, se houver, o crédito padrão.",
        ],
      },
      {
        titulo: "6 e 7. Saídas e Geração em lote",
        passos: [
          "Em “Saídas”, confira as contas de cada tipo: sai um lançamento por dia e por tipo, com o total emitido.",
          "Em “Geração em lote”, a tabela “O ano” mostra cada mês: entradas, já na Domínio, o que sobe, sem nota, dias de saída e a situação.",
          "“Baixar o ano” leva os doze meses num ZIP. Com “Subir também o que a Domínio já tem” desmarcado, as entradas do mês sem o SPED e sem o relatório de entradas da Domínio ficam fora, para não duplicar, e o _RESUMO.csv diz por quê. Para levar um mês mesmo assim, baixe-o pela linha dele.",
        ],
      },
      {
        titulo: "Gerar o SPED Contribuições",
        passos: [
          "No menu, abra “SPED Contribuições”, no grupo Obrigações.",
          "Confira as seções de fechamento, apuração e parâmetros. A escrituração reúne a matriz e as filiais da mesma raiz de CNPJ.",
          "Em “Gerar e acompanhar”, escolha a escrituração (original ou retificadora, com o recibo anterior) e clique em “Gerar no motor”.",
        ],
      },
    ],
    dicas: [
      "Na filial, plano, contas, históricos e regras são os da matriz. O SPED e o relatório de entradas da Domínio são de cada estabelecimento.",
      "A conta escolhida para um fornecedor sem CPF/CNPJ vale para todo pagamento com esse nome (sem acento, pontuação e LTDA/S.A. no fim).",
      "O crédito padrão de uma categoria só vale quando o fornecedor não tem conta pelo CPF/CNPJ, pelo nome ou no plano.",
      "No SPED Contribuições, as decisões e os parâmetros são os mesmos usados pelo Fiscal, e as alterações ficam registradas na auditoria.",
      "A sugestão de débito por CFOP preenche o débito ao cadastrar uma regra; o lançamento continua exigindo a confirmação da regra de fornecedor.",
      "Em “Importar regras”, use o arquivo de regras ou de pendências exportado na própria tela. Reenviar atualiza fornecedor + CFOP, e as linhas ainda sem contas são ignoradas.",
    ],
  },
  {
    chave: "contabil_lancamentos",
    titulo: "Lançamentos contábeis",
    caminhos: ["/contabil/lancamentos"],
    resumo:
      "O razão próprio do Connect: o plano de contas único da empresa, os lançamentos manuais em lote com débito e crédito, os históricos e lançamentos padrão e o arquivo do mês para a Domínio, que segue recebendo tudo até o fim dos testes dos setores.",
    secoes: [
      {
        titulo: "Como carregar o plano de contas",
        passos: [
          "Abra a aba “Plano de contas” e escolha a empresa. Na filial, o plano é o da matriz e vale para as filiais.",
          "Na Domínio, exporte o plano de contas e salve o .xls como .xlsx ou .csv no Excel.",
          "Clique em “Enviar plano da Domínio” e escolha o arquivo. A mesma carga atualiza o plano do de-para do SPED.",
          "Confira a máscara, a natureza (devedora ou credora) de cada conta e as analíticas sem código reduzido. Corrija pelo “Editar” da linha; a carga seguinte não desfaz natureza nem situação.",
          "Para inativar várias contas, marque as linhas, informe a data em “A partir de” e clique em “Inativar”.",
        ],
      },
      {
        titulo: "Como lançar um lote",
        passos: [
          "Na aba “Lançamentos”, escolha o mês e clique em “Novo lote”.",
          "Informe a data. Se houver, escolha um “Lançamento padrão” para trazer as partidas do modelo.",
          "Em cada partida, escolha a conta, D ou C, o valor e o histórico. O “Hist. padrão” preenche o texto; troque {documento} e {complemento} pelo valor.",
          "Use “Adicionar partida” para quantas contas precisar e confira a “Diferença D×C”. “Completar a diferença” cria a partida que falta para fechar.",
          "Clique em “Lançar”. O lote só grava com a soma dos débitos igual à dos créditos e com contas analíticas ativas na data.",
          "Para repetir um lote, abra o “⋯” da linha e clique em “Novo a partir deste”.",
        ],
      },
      {
        titulo: "Como cadastrar históricos e lançamentos padrão",
        passos: [
          "Na aba “Históricos padrão”, clique em “Novo histórico”, informe o código e o texto e clique em “Salvar histórico”. O texto aceita {data}, {mes}, {documento} e {complemento}.",
          "Na aba “Lançamentos padrão”, clique em “Novo lançamento padrão”, dê um nome e monte as partidas. O valor pode ficar vazio para ser preenchido ao lançar.",
        ],
      },
      {
        titulo: "Como mandar o mês para a Domínio",
        passos: [
          "Abra a aba “Exportar para a Domínio” e escolha o mês.",
          "Se aparecer “Contas sem código reduzido”, informe o código dessas contas no plano: os lotes com elas ficam fora do arquivo inteiros.",
          "Clique em “Baixar planilha (.xlsx)” ou “Baixar texto (.txt)” e importe na Domínio como os outros arquivos de lançamentos.",
        ],
      },
      {
        titulo: "Como fechar o mês e zerar o resultado",
        passos: [
          "Abra a aba “Encerramento”. A lista mostra os meses do ano escolhido, abertos ou fechados.",
          "Clique em “Fechar” no mês conferido. Com o mês fechado, nenhum lote com data nele é lançado, editado ou excluído.",
          "Para mudar um mês fechado, quem gere o Contábil clica em “Reabrir” e informa o motivo, que fica na auditoria.",
          "No “Zeramento do resultado”, informe a data (o último dia do exercício), a conta de apuração e, se precisar, os grupos de resultado, e clique em “Ver prévia”.",
          "Confira as contas zeradas e o lucro ou prejuízo e clique em “Lançar zeramento”. O lote entra com o selo “Zeramento” e não vai no arquivo para a Domínio.",
        ],
      },
    ],
    dicas: [
      "O lote de um débito e um crédito sai numa linha do arquivo; o de várias partidas sai uma linha por partida, com “S” em Inicia Lote na primeira.",
      "Centro de custo e filial são opcionais. Sem filial na partida, vai o código Matriz/Filial do cadastro da empresa (aba SPED); sem ele, o das contas fixas do SPED.",
      "Excluir um lote tira as partidas do razão e dos saldos; se ele já foi importado na Domínio, exclua lá também.",
    ],
  },
  {
    chave: "contabil_razao",
    titulo: "Razão e saldos",
    caminhos: ["/contabil/razao"],
    resumo: "O balancete do mês com as sintéticas, o razão de uma conta com o saldo anterior e o saldo corrido, e os livros (Diário, Razão e balancete) em PDF e planilha, a partir dos lançamentos feitos em Lançamentos contábeis.",
    secoes: [
      {
        titulo: "Como consultar os saldos",
        passos: [
          "Escolha a empresa e o mês. A aba “Saldos do mês” é o balancete: cada conta com saldo ou movimento (saldo anterior, débitos, créditos e saldo final) e, em negrito, as sintéticas com a soma das de baixo.",
          "O saldo sai com D (devedor) ou C (credor), como no razão da Domínio.",
          "Clique em “Ver razão” para abrir os lançamentos da conta.",
        ],
      },
      {
        titulo: "Como ver o razão de uma conta",
        passos: [
          "Abra a aba “Razão da conta” e escolha a conta pela classificação, pelo nome ou pelo código reduzido.",
          "Confira o saldo anterior, cada lançamento do mês com a contrapartida e o saldo depois de cada um.",
        ],
      },
      {
        titulo: "Como emitir os livros",
        passos: [
          "Abra a aba “Livros” e escolha o livro: Livro Diário, Livro Razão ou Balancete.",
          "Escolha o período em “De” e “Até” (até 12 meses) e, no Diário e no Razão, o “Número do livro”.",
          "Clique em “Baixar PDF” ou “Baixar planilha (.xlsx)”. O Diário e o Razão saem com o termo de abertura na primeira folha e o de encerramento na última, com o nome empresarial, o CNPJ, o NIRE do cadastro e o número de folhas.",
        ],
      },
    ],
    dicas: ["O razão mostra só o que foi lançado no Connect. O que está apenas na Domínio não aparece aqui."],
  },
];

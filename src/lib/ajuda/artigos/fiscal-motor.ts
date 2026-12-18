import type { ArtigoDeAjuda } from "../tipos";

// Os artigos das telas do motor SPED, do Orquestrador e da API (17/12/2026),
// escritos lendo o código de cada tela. Até aqui essas telas caíam no artigo
// "Motor SPED" (`fiscal_painel`) ou no das Configurações, e a Ceci não sabia
// explicar cada uma. Os rótulos entre aspas curvas são os da tela: quando um
// botão mudar de nome, o texto muda junto.
export const ARTIGOS_DO_MOTOR_FISCAL: readonly ArtigoDeAjuda[] = [
  // ─── Classificação (motor) ─────────────────────────────────────────────────
  {
    chave: "fiscal_classificacao",
    titulo: "Classificação (motor SPED)",
    caminhos: ["/sped-fiscal/motor/classificacao"],
    resumo:
      "As decisões de classificação gravadas no motor SPED: destinação e crédito dos produtos de entrada e a categoria e o crédito dos contratos e recibos. O próximo SPED gerado leva o que estiver gravado aqui.",
    secoes: [
      {
        titulo: "Classificar um produto",
        passos: [
          "No topo, escolha a raiz, o estabelecimento e a competência nos “Filtros”.",
          "Abra a aba “Produtos”. O bloco “Classificação do produto” traz as decisões de destinação; o “Crédito de ICMS por item”, o crédito de cada produto no estabelecimento.",
          "Clique em “Nova decisão” e preencha o fornecedor (“CNPJ do fornecedor”), o “Código do produto”, o “Tipo do item”, a “Destinação (CFOP)” e o “Crédito de PIS/COFINS” (“Seguir a destinação”, “Sim” ou “Não”).",
          "Clique em “Gravar no motor”. A decisão aparece na lista com quem decidiu.",
        ],
      },
      {
        titulo: "Corrigir ou apagar várias decisões",
        passos: [
          "Marque as linhas na coluna “Selecionar” ou clique em “Marcar todas”.",
          "Clique em “Editar selecionadas” para mudar todas de uma vez. Onde a decisão pode ser apagada, aparece também “Apagar selecionadas”.",
          "Para uma linha só, use “Editar” (ou “Apagar”, quando houver) na coluna “Ações”.",
          "Em “Últimas alterações registradas” fica quem mudou o quê, quando e de onde (Connect, painel do motor ou ferramenta).",
        ],
      },
      {
        titulo: "Classificar contratos e recibos",
        passos: [
          "Abra a aba “Contratos e recibos”.",
          "Em “Categoria do documento de apoio”, corrija a categoria com “Editar” na linha; em “Crédito do documento de apoio”, use “Nova decisão” para definir o crédito de um documento.",
          "Grave com “Gravar no motor”.",
        ],
      },
    ],
    dicas: [
      "A decisão vale para o próximo SPED gerado: o arquivo já gerado não muda sozinho. Gere de novo em “Executar”.",
      "Quando a escrita do SPED não está habilitada, a tela só consulta: aparece o aviso “Escrita do SPED não habilitada”.",
      "Quem não tem permissão de agir no módulo vê as decisões, mas sem os botões de gravar.",
      "Lista longa vem em páginas: use “Próxima página” e “Voltar ao início”.",
    ],
  },

  // ─── Executar (motor) ──────────────────────────────────────────────────────
  {
    chave: "fiscal_operacao",
    titulo: "Executar (motor SPED)",
    caminhos: ["/sped-fiscal/motor/operacao"],
    resumo:
      "Onde se pede ao motor SPED a extração dos documentos e a geração do arquivo, e onde se acompanha a fila e o histórico. Nada roda dentro do Connect: o pedido entra na fila e um agente do motor executa.",
    secoes: [
      {
        titulo: "Gerar o SPED do mês",
        passos: [
          "Abra a aba “Executar” e escolha a raiz, o estabelecimento e a competência no topo.",
          "No bloco “Gerar SPED”, escolha a “Escrituração”: “EFD ICMS/IPI” ou “EFD Contribuições · PIS/COFINS”.",
          "Em “Tipo do arquivo”, escolha “Original” ou “Substituto”. Se o período não for o mês todo, clique em “Ajustar para o mês inteiro”.",
          "Clique em “Solicitar geração”. O pedido aparece na “Fila do motor” com o estado “Na fila” e depois “Executando”.",
          "Quando terminar, a coluna “Resultado” mostra o link do arquivo (“Arquivo #…”), que abre em SPED gerados.",
        ],
      },
      {
        titulo: "Extrair os documentos ou tentar de novo os erros",
        passos: [
          "Em “Preparar pedido”, confira o “Estabelecimento”, o “Período” e as etapas da extração. “Pular entradas (SIEG)” deixa as entradas de fora.",
          "Abra o bloco “Extração paralela”, “Extração única” ou “Retentar erros” e ajuste os processos paralelos, se precisar.",
          "Clique no botão do bloco, como “Solicitar extração paralela”.",
        ],
      },
      {
        titulo: "Acompanhar e cancelar",
        passos: [
          "Na “Fila do motor”, clique em “Ver log” para acompanhar a execução. O log se atualiza sozinho enquanto ela roda.",
          "Para tirar um pedido que ainda está na fila, clique em “Cancelar”.",
          "Se aparecer “Sem sinal do agente”, quem gere o módulo pode clicar em “Destravar”: a execução vira erro e a fila anda.",
          "O que já terminou está em “Ver histórico” (aba “Histórico”), com os filtros “Estado” e “Ação”. De lá, “Nova execução” volta ao formulário.",
        ],
      },
    ],
    dicas: [
      "No EFD ICMS/IPI vale o estabelecimento escolhido; no EFD Contribuições, a raiz inteira pela matriz.",
      "“Gerar mesmo com erro pendente” e “Gerar mesmo sem documentos” existem só no ICMS/IPI: use só quando tiver certeza.",
      "“Destravar” não encerra processo nenhum: se o agente voltar e terminar, vale o resultado real.",
      "Sem escrita do SPED habilitada, ou sem permissão no seu perfil, os pedidos ficam desabilitados e a tela diz o motivo.",
    ],
  },

  // ─── Documentos e importações (motor) ──────────────────────────────────────
  {
    chave: "fiscal_acervo",
    titulo: "Documentos e importações (motor SPED)",
    caminhos: ["/sped-fiscal/motor/documentos"],
    resumo:
      "Os documentos fiscais que a sincronização com o SPED já trouxe para o Connect, de um estabelecimento por vez, na competência escolhida. Só leitura: o envio e os recusados ficam em “Enviar documentos”.",
    secoes: [
      {
        titulo: "Consultar os documentos do mês",
        passos: [
          "No topo, escolha a raiz, o estabelecimento e a competência. Sem estabelecimento, a tela pede para escolher um.",
          "Use os filtros “Tipo” (NF-e, NFC-e, NFS-e, CT-e) e “Sentido” (Entrada ou Saída).",
          "A lista mostra “Número”, “Tipo”, “Sentido”, “Participante”, “Emissão”, “Valor” e se tem “XML”.",
          "Para ver o documento inteiro, clique em “Abrir” na linha ou em “Abrir no acervo”, que leva aos Documentos fiscais com a mesma empresa e competência.",
        ],
      },
    ],
    dicas: [
      "Os documentos recusados na importação não entram aqui: ficam em “Enviar documentos”, na aba “Recusados”.",
      "O CT-e continua na consulta ao vivo do motor.",
      "O botão “Abrir” só aparece para quem tem o módulo Documentos fiscais.",
    ],
  },

  // ─── ICMS e IPI (motor) ────────────────────────────────────────────────────
  {
    chave: "fiscal_icms_ipi",
    titulo: "Apuração do ICMS e IPI (motor SPED)",
    caminhos: ["/sped-fiscal/motor/icms-ipi"],
    resumo:
      "A apuração do ICMS lida do último EFD ICMS/IPI gerado pelo motor, o demonstrativo do mês e os ajustes da apuração (E111) que entram no próximo arquivo. É por estabelecimento.",
    secoes: [
      {
        titulo: "Conferir a apuração",
        passos: [
          "No topo, escolha a raiz, o estabelecimento e a competência. Se o motor ainda não gerou o arquivo, a tela mostra “Nenhum SPED gerado” e o botão “Gerar em Executar”.",
          "Abra a aba “Apuração”. Em “Arquivo”, escolha a versão (a marcada “vigente” é a que vale).",
          "Confira o bloco “E110 · apuração do ICMS” e as “Conferências”: cada regra mostra “Esperado”, “No arquivo” e “Bate” ou “Diverge”.",
          "Nos blocos “CFOP · …”, clique em “Ver documentos” para abrir os documentos de um CFOP; “Fechar” recolhe a lista.",
          "No fim fica a “Cadeia do saldo credor”, competência por competência.",
        ],
      },
      {
        titulo: "Lançar um ajuste da apuração",
        passos: [
          "Abra a aba “Ajustes”.",
          "No bloco “Ajuste da apuração do ICMS”, clique em “Lançar ajuste”, preencha e clique em “Lançar no motor”.",
          "Para corrigir, use “Editar”; para tirar, “Apagar”.",
          "Gere o arquivo de novo em “Executar”: na aba “Apuração”, o aviso diz quantos ajustes mudaram depois da geração.",
        ],
      },
      {
        titulo: "Ver o demonstrativo",
        passos: [
          "Abra a aba “Demonstrativo” e escolha a versão do arquivo.",
          "Confira as “Saídas” e as “Entradas” por CFOP e os quadros “Débitos”, “Créditos” e “Apuração”.",
        ],
      },
    ],
    dicas: [
      "Use “Obrigação da apuração”, no topo, para trocar entre ICMS/IPI e PIS e COFINS.",
      "DCIP e DIME ficam em tela própria, no menu do SPED.",
      "O ajuste lançado não muda o arquivo já gerado: só o próximo.",
    ],
  },

  // ─── PIS e COFINS (motor) ──────────────────────────────────────────────────
  {
    chave: "fiscal_contribuicoes",
    titulo: "PIS e COFINS (motor SPED)",
    caminhos: ["/sped-fiscal/motor/contribuicoes"],
    resumo:
      "Os parâmetros e ajustes do EFD Contribuições gravados no motor (decisões por registro, ajustes do bloco M e parâmetros da competência) e o demonstrativo de PIS e COFINS. É pela raiz: a matriz e as filiais juntas.",
    secoes: [
      {
        titulo: "Gravar parâmetros e ajustes",
        passos: [
          "No topo, escolha a raiz e a competência. Aqui não há escolha de estabelecimento: vale a raiz inteira.",
          "Na parte “Parâmetros e ajustes” ficam três blocos: “Decisão por registro”, “Ajuste do bloco M” e “Parâmetros da competência”.",
          "Em “Ajuste do bloco M”, clique em “Lançar ajuste” e depois em “Lançar no motor”; em “Parâmetros da competência”, use “Nova decisão” e “Gravar no motor”.",
          "A “Decisão por registro” não tem lançamento novo: marque as linhas e use “Editar selecionadas” (CST, vínculo e base em lote) ou “Editar” na linha.",
        ],
      },
      {
        titulo: "Ver o demonstrativo",
        passos: [
          "Troque para “Demonstrativo” na faixa ao lado do título.",
          "Em “Visão”, escolha a competência ou “Ano inteiro”; em “Relatório”, “Entradas” ou “Saídas”; em “Ordenar por”, CST, CFOP ou valor.",
          "Confira os “Meses”, a “Conferência da cadeia” (os meses que não batem com o anterior) e a “Apuração” de PIS e de COFINS na ordem do bloco M.",
        ],
      },
    ],
    dicas: [
      "As decisões valem para o próximo EFD Contribuições gerado: gere de novo em “Executar”.",
      "O fechamento e o arquivo das Contribuições ficam nas outras partes da mesma faixa (“Fechamento”, “Gerar arquivo”).",
      "Valor sem número é “não levantado”, não zero.",
    ],
  },

  // ─── SPED gerados (motor) ──────────────────────────────────────────────────
  {
    chave: "fiscal_entregas",
    titulo: "SPED gerados",
    caminhos: ["/sped-fiscal/motor/entregas"],
    resumo:
      "Os arquivos que o motor gerou, a pré-validação no formato do PVA e o registro de qual arquivo valeu na entrega de cada competência — o nosso ou o da Domínio.",
    secoes: [
      {
        titulo: "Baixar, regerar ou registrar a entrega",
        passos: [
          "Na aba “SPED gerados”, filtre por “Obrigação” (EFD ICMS/IPI ou EFD Contribuições) e por “Vigência”.",
          "Na linha do arquivo, “Baixar” traz o .txt; “Ver” abre o detalhe.",
          "No detalhe, “Regerar” pede uma nova geração (o arquivo atual continua guardado) e “Registrar entrega” marca este arquivo como o entregue.",
          "Para um arquivo novo, clique em “Gerar novo SPED”, que leva a Executar.",
        ],
      },
      {
        titulo: "Pré-validar o arquivo",
        passos: [
          "Abra a aba “Validação”. O número ao lado do nome é quantos EFD ICMS/IPI do mês nunca passaram pela pré-validação.",
          "Clique em “Validar” na linha (ou “Revalidar”, se já rodou uma vez).",
          "Clique em “Ver resultado” para ver “Erros”, “Advertências” e o “Relatório no formato do PVA”, que dá para “Abrir” ou “Baixar .txt”.",
        ],
      },
      {
        titulo: "Conferir o que foi entregue",
        passos: [
          "Abra a aba “O que foi entregue”: por UF e competência, qual arquivo valeu, o débito e o motivo.",
          "Se a regra escolheu o lado errado, clique em “Marcar o nosso” ou “Marcar o da Domínio” e confirme.",
        ],
      },
    ],
    dicas: [
      "Quando há questão fiscal aberta que bloqueia a entrega da competência, aparece o aviso com “Ver as questões”.",
      "A validação do EFD Contribuições ainda não está ligada no motor: só o ICMS/IPI é validado.",
      "A marcação feita à mão vira escolha do fiscal: o recálculo pela regra não a sobrescreve.",
    ],
  },

  // ─── Conferência fiscal (endereço antigo) ──────────────────────────────────
  {
    chave: "fiscal_conferencia",
    titulo: "Conferência fiscal",
    caminhos: ["/sped-fiscal/motor/conferencia"],
    resumo:
      "A Conferência fiscal virou a “Prévia de fechamento”, do BPO. O endereço antigo continua funcionando e leva para lá, com a mesma competência.",
    secoes: [
      {
        titulo: "Onde está a conferência agora",
        passos: [
          "Abra a “Prévia de fechamento”, no menu do BPO, ou use o endereço antigo: ele leva para lá.",
          "A empresa é a que você está trabalhando, na faixa do topo; a competência vem junto do endereço antigo.",
          "O confronto de documentos abre na aba da Conferência do Omie.",
        ],
      },
    ],
    dicas: ["Quem não abre a Prévia de fechamento não abre este endereço."],
  },

  // ─── Configurações (motor) ─────────────────────────────────────────────────
  {
    chave: "fiscal_configuracoes",
    titulo: "Empresas no motor",
    caminhos: ["/sped-fiscal/motor/configuracoes"],
    resumo:
      "Os estabelecimentos da raiz que estão no motor SPED e como cada um se liga a uma empresa do Connect, pelo CNPJ. É aqui que se resolve a empresa que não aparece nas telas do SPED.",
    secoes: [
      {
        titulo: "Conferir o vínculo das empresas",
        passos: [
          "Escolha a raiz no topo.",
          "Em “Estabelecimentos no motor”, confira o “CNPJ”, as “Obrigações” e a “Situação” de cada um.",
          "Em “Divergências do vínculo” ficam os estabelecimentos sem empresa no Connect com o mesmo CNPJ, ou empresas que o motor não tem. Enquanto não forem resolvidas, eles não aparecem nas telas fiscais.",
          "Para resolver, cadastre ou corrija o CNPJ da empresa no Connect.",
        ],
      },
      {
        titulo: "Editar o cadastro de um estabelecimento",
        passos: [
          "Clique em “Editar” na linha do estabelecimento.",
          "Ajuste os dados e clique em “Salvar no motor”. Eles vão para os registros 0000, 0005 e 0100 dos próximos SPEDs.",
        ],
      },
    ],
    dicas: [
      "CNPJ, UF e situação só mudam no painel do motor.",
      "Editar deixa os SPEDs já gerados defasados: gere de novo os que precisarem.",
      "De-Para CFOP e Regras ficam em “Regras e De-Para”, no menu do SPED.",
      "A coluna “Ações” só aparece para quem gere o módulo e com a escrita do SPED habilitada.",
    ],
  },

  // ─── Orquestrador ──────────────────────────────────────────────────────────
  {
    chave: "tech_ops_center",
    titulo: "Orquestrador",
    caminhos: ["/ops"],
    resumo:
      "O painel dos robôs (automações) do escritório: quem está no ar, quem deu erro hoje, o histórico de cada arquivo processado e o cadastro dos sites e apps que a equipe usa.",
    secoes: [
      {
        titulo: "Ver como estão os robôs",
        passos: [
          "Abra o “Orquestrador” na aba “Robôs”.",
          "Os cartões do topo mostram “Online”, “Offline”, “Com erro hoje” e “Processados hoje”. Clique em “Online” ou “Offline” para ver só esses; “Ver todos” desfaz.",
          "Cada robô mostra os sucessos e os erros do dia. Online é sinal nos últimos 3 minutos; Instável é quando alguém sinalizou instabilidade; Offline, desativado ou sem sinal há 3 minutos ou mais.",
          "Use a busca “Buscar por nome ou responsável…” e o botão “Minhas” para ver só os robôs sob sua responsabilidade.",
          "No menu do cartão, “Ver detalhes” abre o último evento; “Copiar pasta de entrada” e “Copiar pasta de saída” copiam os caminhos.",
        ],
      },
      {
        titulo: "Consultar o histórico",
        passos: [
          "Clique em “Histórico”, no topo.",
          "Filtre por “Automação”, “Resultado” e “Data do processamento”. “Limpar filtros” volta tudo.",
          "Clique em “Ver detalhes” num evento para ver o arquivo, o cliente e a mensagem.",
        ],
      },
      {
        titulo: "Cadastrar um robô, site ou app",
        passos: [
          "Clique em “Novo robô” (na aba “Robôs”), “Novo site” ou “Novo app”.",
          "Preencha “Nome”, “Identificador”, “O que faz” e o “Dono”. No robô, informe também a “Pasta de entrada” e a “Pasta de saída”.",
          "Clique em “Cadastrar robô” (ou site, ou app). Para mudar depois, use “Editar automação”.",
        ],
      },
      {
        titulo: "Sinalizar uma instabilidade",
        passos: [
          "No menu do robô, clique em “Sinalizar instabilidade”.",
          "Descreva em “O que aconteceu?” e clique em “Sinalizar instabilidade”. O robô passa a aparecer como Instável.",
          "Quando resolver, abra “Revisar instabilidade” e clique em “Marcar como resolvida”.",
        ],
      },
    ],
    dicas: [
      "O dono do robô recebe uma notificação no Connect quando a automação registra um erro.",
      "O “O que faz” de sites e apps é o texto que a triagem dos chamados usa para avisar que algo já existe.",
      "Cadastrar, editar e sinalizar instabilidade pedem a permissão de gerir o módulo.",
    ],
  },

  // ─── API (leitura) ─────────────────────────────────────────────────────────
  {
    chave: "api_leitura",
    titulo: "API do Connect: chaves",
    caminhos: ["/admin/integracoes/api"],
    resumo:
      "As chaves que deixam outro sistema (o n8n, o Power BI, o ERP do cliente) ler os dados do escritório pela API do Connect. Cada chave tem os seus escopos, o ambiente, a validade e os IPs permitidos. Só o administrador abre esta tela.",
    secoes: [
      {
        titulo: "Criar uma chave",
        passos: [
          "Em Configurações › Integrações, abra a “API do Connect”, na aba “Chaves”.",
          "Clique em “Nova chave”.",
          "Dê um “Nome” que diga qual integração vai usar (por exemplo, “Power BI da controladoria”).",
          "Em “O que a chave pode fazer”, marque só o que a integração precisa. Escolha o “Ambiente” (“Produção” ou “Teste”), a “Validade” e, se quiser, os “IPs permitidos”.",
          "Clique em “Criar chave”, copie a chave e guarde num lugar seguro: ela não aparece de novo. O campo “Teste” traz um exemplo de chamada.",
          "Clique em “Concluir”.",
        ],
      },
      {
        titulo: "Trocar ou revogar uma chave",
        passos: [
          "No menu da chave, clique em “Trocar”: nasce uma chave nova com os mesmos escopos, e a antiga vale pelos dias escolhidos em “A antiga vale por mais”.",
          "Troque a chave na integração dentro desse prazo.",
          "Para cortar o acesso na hora, clique em “Revogar” e confirme em “Revogar chave”. Não dá para desfazer.",
        ],
      },
    ],
    dicas: [
      "Se a tela avisar que a API está desligada, ligue o módulo API (leitura) em Setores e módulos.",
      "Os cartões do topo mostram as chaves ativas e as chamadas do dia, contra o limite do plano.",
      "Com o escopo “Dados pessoais”, o CPF inteiro e a data de nascimento saem pela chave: marque só se a integração precisa (LGPD).",
      "Não cole a chave em chat, e-mail ou repositório.",
    ],
  },

  // ─── API (escrita) ─────────────────────────────────────────────────────────
  {
    chave: "api_escrita",
    titulo: "API do Connect: escrita e webhooks",
    caminhos: ["/admin/integracoes/api/escrita", "/admin/integracoes/api/webhooks"],
    resumo:
      "A parte da API que grava no Connect (abrir chamados, enviar arquivos, mover tarefas) e os webhooks, que avisam outro sistema quando algo muda. Pede o módulo API (escrita) ligado. Só o administrador abre.",
    secoes: [
      {
        titulo: "Dar à integração permissão de gravar",
        passos: [
          "Na “API do Connect”, aba “Chaves”, clique em “Nova chave” (a escrita usa as mesmas chaves da leitura).",
          "Em “O que a chave pode fazer”, marque os escopos de escrita: “Abrir e comentar chamados”, “Enviar arquivos” ou “Mover tarefas”.",
          "Clique em “Criar chave” e copie a chave. O que a integração gravar fica no nome da Integração.",
        ],
      },
      {
        titulo: "Cadastrar um webhook",
        passos: [
          "Abra a aba “Webhooks” e clique em “Novo webhook”.",
          "Preencha o “Nome” e o “Endereço” (https, público na internet) e marque os eventos que devem ser avisados.",
          "Clique em “Cadastrar webhook” e copie o “Segredo”: com ele o sistema que recebe confere a assinatura. Ele não aparece de novo.",
          "No menu do webhook, “Testar” manda um aviso de teste agora; “Ver entregas” mostra o que foi enviado, com “Reenviar” para o que falhou.",
        ],
      },
    ],
    dicas: [
      "“Pausar” para os avisos sem apagar; “Retomar” volta. “Excluir” apaga o webhook e o registro das entregas, sem volta.",
      "Se a tela avisar que o módulo API (escrita) está desligado, ligue em Setores e módulos.",
    ],
  },
];

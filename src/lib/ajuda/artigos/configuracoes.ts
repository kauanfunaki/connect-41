import type { ArtigoDeAjuda } from "../tipos";

// Os artigos de Configurações, Sua conta e Atendimento (17/11/2026,
// melhoria-707): as telas não tinham artigo, e as frases que explicavam cada
// uma (subtítulos, parágrafos fixos, textos embaixo dos campos) saíram da tela
// e vieram para cá. Os rótulos entre aspas curvas são os da tela: quando um
// botão mudar de nome, o texto muda junto.
export const ARTIGOS_DE_CONFIGURACOES: ArtigoDeAjuda[] = [
  // ─── Configurações do escritório ───────────────────────────────────────────
  {
    chave: "geral:configuracoes",
    titulo: "Configurações",
    caminhos: ["/admin"],
    resumo:
      "O que vale para todo o escritório, separado por assunto: dados do escritório, usuários e acessos, setores e módulos, portal do cliente, rotinas e cálculos, integrações e IA.",
    secoes: [
      {
        titulo: "Como achar uma configuração",
        passos: [
          "Clique na engrenagem do topo para abrir “Configurações” (no celular, no menu do seu nome). O administrador vê tudo; quem coordena um setor vê só “Obrigações por regime” e “Integrações”; para os outros, a engrenagem abre a própria conta.",
          "Escolha o assunto: “Escritório”, “Pessoas e acessos”, “Setores e módulos”, “Atendimento ao cliente”, “Obrigações e cálculos”, “Integrações e IA”. O Super Admin tem ainda “Plataforma”.",
          "Clique no item para abrir a tela. A sua própria conta fica em “Sua conta”, no menu do seu nome, no canto de cima.",
        ],
      },
      {
        titulo: "Como organizar um setor",
        passos: [
          "Em “Setores e módulos”, escolha o setor na lista.",
          "O setor escolhido tem quatro abas: “Módulos”, “Menu”, “Regras” e “Agenda e Meu dia”. Na aba “Menu” ficam “Ordem no menu” e, embaixo, “Telas do menu Geral”, que abre fechada: clique no título para abrir.",
          "Em “Módulos”, ligue ou desligue as telas que o setor opera; “Mover” e “Compartilhar” levam um módulo de um setor a outro. Passe o mouse no nome para ler o que o módulo faz. O selo “De…” marca o módulo que outro setor compartilhou (liga, desliga e move lá), e “Veio de…”, o que foi movido de outro setor. A chave inglesa, em toda linha, põe a tela em manutenção.",
          "Nas telas do DP com salário (Painel do DP, Colaboradores, Competência do mês, 13º salário, Férias e Rescisões), o “Compartilhar” ganha, depois de escolhido um setor, o bloco “Ver salário”, um interruptor por setor: desligado (o padrão), quem entra pela tela compartilhada vê “Restrito” no salário e nos valores da folha; ligado, vê quem do setor tem a permissão de ver salário.",
          "Na aba “Agenda e Meu dia”, diga se o setor usa reuniões e quais fontes de prazo a Agenda mostra para quem é dele. O coordenador muda o mesmo na Agenda, no botão “Agenda do setor”. Ao lado fica o “Horário da Agenda”, que vale para todo o escritório.",
          "Em “Telas do menu Geral”, diga onde cada tela aparece para o setor: no Geral, no bloco do próprio setor ou fora do menu. Em “Ordem no menu”, o menu do setor como fica: as setas, em “Posição”, sobem e descem os grupos e as telas, e o olho, em “No menu”, mostra ou esconde cada item, também os do Geral.",
          "Em “Editar setor”, escolha a cor e o ícone do símbolo do setor — o mesmo que aparece na lista de setores, no topo do Connect e na janela de troca de setor. Setor novo começa com um ícone genérico.",
          "Na aba “Regras”, em “Regras do setor”, veja e mude as telas do Geral que abrem uma do setor no lugar (na Tech, o Quadro de tarefas abre o Controle interno; no Recrutamento, o Atendimento abre o WhatsApp). “Nova troca” cria outra; o selo “Padrão do Connect” marca as que vêm do Connect. Ali também ficam “Empresas no RH”, que escolhe se o setor vê no DP só as empresas do escritório, só as clientes ou todas; “Empresas do escritório”, que marca a empresa da casa e vale para o escritório inteiro; e “Uma empresa por vez”.",
          "As pessoas do setor se escolhem em “Usuários”, na edição de cada uma.",
        ],
      },
      {
        titulo: "Como ver quem pode o quê",
        passos: [
          "Em “Pessoas e acessos”, abra “Permissões”.",
          "“Papéis” mostra o que cada papel faz — ver, agir, criar e editar, excluir, exportar e configurar o escritório — e onde: em todos os setores ou só nos setores da pessoa. A Diretoria vê e exporta tudo, sem gravar nada.",
          "“Pessoas” lista o papel, os setores e o setor de origem de cada um; “Editar” abre a pessoa em “Usuários”.",
          "“Telas por setor” mostra, para cada tela ligada, o setor dono, os que a compartilham e onde ela aparece no menu Geral. Para mudar, use “Mudar em Setores e módulos”.",
          "Em “Dados sensíveis”, ligue para cada papel quem vê salário, dados bancários, dados médicos e documentos pessoais.",
          "“Módulos” junta o que é do escritório nos Chamados, no Atendimento e na IA, e conta os registros com restrição própria (vagas, senhas, espaços e pastas); “Portal”, as telas bloqueadas para os clientes.",
        ],
      },
      {
        titulo: "Como configurar o portal do cliente",
        passos: [
          "Em “Acessos ao portal”, veja as contas de clientes que entram no portal; a busca acha a conta pelo nome, pelo e-mail ou pela empresa. Cada conta enxerga as empresas ligadas a ela e, com “incluir filiais”, as filiais delas, inclusive as cadastradas depois. Dá para criar e ligar acessos também na ficha de cada empresa, em “Acesso ao portal”.",
          "Uma conta nova nasce sem senha — nem quem cria sabe qual é. O cliente recebe por e-mail o link para definir a dele.",
          "Na aba “Telas” do Portal do cliente, libere cada tela do portal depois de testar. Uma tela bloqueada some do menu, do Início, da ajuda e do tutorial do portal; quem abrir pelo endereço vê “Esta tela ainda não está disponível”. Vale na hora e para todos os clientes; telas novas chegam liberadas, e Início, Minha conta e Ajuda ficam sempre liberadas.",
          "Para liberar ou bloquear uma tela só para uma empresa, use a ficha dela, aba “Acesso ao portal”, em “Configurar telas do portal”: a lista dela abre aqui, no alto, e a escolha da empresa vence a regra do escritório. A tela com exceção mostra aqui o selo “Liberada em…” ou “Bloqueada em…”, com quantas empresas. Quem tem acesso a várias empresas vê a tela que estiver liberada para alguma delas.",
          "Na aba da Ceci, ligue as empresas em que ela responde ao cliente sobre pendências, contas, processos, notas e solicitações.",
          "Em “Acessos ao portal”, embaixo da lista, escolha o “Lembrete padrão dos envios ao cliente”: o prazo de não lido que um envio novo já traz escolhido. Quem envia ainda troca, envio a envio, e os envios que já existem não mudam.",
          "Na aba “Assuntos das solicitações” do Portal do cliente, cadastre o que o cliente escolhe ao pedir algo pelo portal: o setor que atende, em quantos dias úteis a equipe responde e se aceita pedido por link público, de quem ainda não é cliente.",
        ],
      },
      {
        titulo: "Como cadastrar uma obrigação recorrente",
        passos: [
          "Em “Obrigações recorrentes”, cadastre DAS, DCTF, folha, título bancário diário, contas a receber semanais e afins: o Connect gera o item do kanban na frequência escolhida (diária, semanal, quinzenal ou mensal), com o vencimento prorrogado para o próximo dia útil.",
          "Em “Obrigações por regime”, cadastre a obrigação uma vez por setor e diga a que empresas ela se aplica — regime, sem movimento, funcionários, estado, cidade.",
          "O Connect gera as atividades das próximas competências no kanban do setor, com o responsável da empresa, e ajusta sozinho quando a empresa muda de regime.",
          "Com “Só empresas com o setor contratado”, o responsável do setor na empresa vira o responsável da atividade.",
          "Os dias úteis do prazo interno das obrigações por regime seguem os dias de trabalho de cada empresa (na ficha, em “Jornada”): o dia de segunda a sexta em que ela não trabalha não conta. A data legal e o vencimento das obrigações recorrentes não mudam: ficam no dia útil bancário.",
        ],
      },
      {
        titulo: "Como ligar uma integração",
        passos: [
          "Em “Integrações”, ficam os sistemas que o Connect opera e as contas ligadas a ele. Abra o bloco do sistema e preencha as credenciais.",
          "Marque “Conexão ligada” e salve. Desligada, nada é enviado nem buscado: a integração nunca nasce ligada, e ligar é um ato deliberado.",
          "Num segredo já guardado, deixe o campo em branco para manter o que está lá.",
          "Os agentes de IA ficam na tela Ceci, no menu da Tech: lá se vê quanto a IA fez e gastou no mês e se ajusta até onde cada agente pode ir. Em “Integrações” fica só a chave da IA, com o atalho “Abrir a Ceci” para quem tem o módulo Ceci no setor.",
        ],
      },
    ],
    dicas: [
      // Modelo de pastas e pasta de rede foram para o artigo dos Arquivos em
      // 02/12/2026 (MEL-945), junto com a tela.
      "Pedido por link público: quem ainda não é cliente preenche um formulário sem login, e o pedido chega ao setor como solicitação do assunto, numa empresa prospecto com o nome que a pessoa der.",
      "Feriados: os nacionais entram sozinhos todo ano. Em Escritório › Feriados, cadastre os estaduais, municipais, pontes e recessos do escritório.",
      "Permissões › Dados sensíveis: sem concessão explícita, ninguém vê salário, dados bancários, dados médicos e documentos pessoais — nem o administrador. Toda mudança fica na auditoria. O Super Admin (o suporte do Connect) sempre tem acesso e não aparece na matriz.",
      "Plano de contas: é o plano padrão que toda empresa herda, e é o que classifica o lançamento gerado a partir de um documento fiscal. Cada empresa ajusta o dela — categoria própria, o que não usa escondido, outra linha da DRE — em Cadastros financeiros › Categorias.",
      "Cálculo de rescisão: não se configura aqui. A rescisão é calculada no DP, em “Rescisões”, com as regras da lei.",
      "Telas em manutenção, em “Setores e módulos”, ficam bloqueadas para todos. No modo Bloqueio, a tela também sai do menu, da busca e das telas fixadas de quem não é da Tech. A Tech e o Super Admin abrem só para si, pelo próprio aviso, para testar; o administrador coloca e libera a manutenção, mas não abre a tela bloqueada.",
      "Tela nova chega ligada só ao setor Tech, com a etiqueta “Só na Tech”: ela não aparece para os outros setores, nem para administradores e Diretoria de fora da Tech. Para liberar, ligue a tela ao setor que vai usá-la, em “Compartilhar” ou “Mover para…”.",
      "“Uma empresa por vez”, nas “Regras do setor”: quem é do setor escolhe a empresa na faixa da empresa, no alto da tela, em “Escolher empresa”, e as telas passam a mostrar e gravar só ela, com a matriz e as filiais. Desligada, a faixa some para o setor.",
      "Agenda do setor: sem reuniões, a Agenda de quem é do setor abre em Prazos, sem convite para marcar reunião, e o Meu dia começa sem “Próximas reuniões” — cada pessoa ainda pode abrir a Semana e ligar o bloco no Meu dia dela. As fontes padrão valem para quem nunca escolheu as próprias; quem está em mais de um setor vê a soma, e cada fonte só aparece para quem abre a tela de onde ela vem.",
      "Ordem no menu: só o Super Admin muda, e vale para todos do setor. Uma tela fica sempre no grupo dela, a que veio de outra fica embaixo da tela de origem, e as que se ligarem depois entram no fim do grupo. O olho, na ponta de cada linha, esconde do menu do setor uma tela, um item do Geral ou uma tela de dentro de um menu (como Robôs, no Orquestrador) sem tirá-la do lugar: escondida, ela continua na lista com o olho fechado e o nome apagado, e um clique a mostra de novo. Esconder não bloqueia — quem tiver o endereço ainda abre.",
      "Telas do menu Geral: Início e Meu dia aparecem sempre. “Só no setor” é a tela que aparece quando o setor está escolhido no alto da tela, e “Módulo desligado”, a que não aparece para ninguém enquanto o módulo estiver desligado no escritório. O seletor tem “Geral”, o nome do setor e “Fora”. Escolher o nome do setor (Chamados, Solicitações, Atendimento, Arquivos e Agenda) tira a tela do Geral e a põe no bloco do setor quando ele está escolhido no alto da tela, como já vêm os Chamados na Tech e o Atendimento na Controladoria; em “Todos os setores” ela volta ao Geral. Fora tira a tela do menu, da busca (Ctrl+K) e das telas fixadas, mas não bloqueia — quem tiver o endereço ainda abre. Quem está em mais de um setor vê, em “Todos os setores”, as telas de todos os seus setores juntas; administradores veem ali o padrão do menu.",
      "Usuários: marque só os setores de que a pessoa precisa — todos marcados por padrão deixam a listagem poluída. O bloco “Atendimento” da pessoa diz quem ela é na equipe (o colaborador interno ligado à conta); ele só aparece com o Atendimento ligado no escritório.",
      "Portal do cliente, Ceci: ela só consulta o que o portal já mostra ao cliente, e só das empresas ligadas que estão no acesso dele. Não faz nada sozinha: quando o cliente precisa da equipe, prepara uma solicitação, que ele mesmo revisa e envia. Ligada na matriz, vale também para as filiais; cada cliente faz até 20 perguntas por dia.",
      "Envio com lembrete: se ninguém do cliente abrir o documento no prazo, sai um aviso só — o mesmo e-mail do envio, com o texto de lembrete, e o aviso no portal.",
      "Aparência do portal: a cor principal vai nos botões, no item aberto do menu, nos links e no cabeçalho das tabelas do portal. O logo troca na câmera da capa, no alto da tela de Dados do escritório (o nome e o CNPJ, no lápis ao lado do nome); quando ligado, fica no lugar do logo do Connect, também na entrada do portal e no topo dos e-mails ao cliente.",
      "Cores das áreas de uso: como no Omie, a cor diz o uso da tela (Finanças, Pessoas, Recrutamento…), não o setor. Aparece no ícone de cada item do menu, no traço do título e no cartão do número; no Connect da equipe, também na linha e na etiqueta do cabeçalho, no título, no botão principal e no cabeçalho das tabelas. Desligado, tudo fica na cor principal. Pessoas, Recrutamento e Escritório só aparecem no Connect da equipe.",
      "“Usar a cor principal também no Connect da equipe”: desligado, a equipe segue no azul do Connect onde a tela não tem área de uso. As cores das áreas valem para a equipe de qualquer jeito.",
      "Integrações › Chave de IA: a chave serve a todos os agentes de IA do Connect (triagem de currículo, atendimento do WhatsApp, resumos). Cada escritório usa a própria conta; sem a chave, a IA fica desligada. Os agentes, os tetos e o gasto ficam na Ceci, no menu da Tech (aba Agentes).",
      "Integrações › reuniões: a conta pessoal do Google Meet ou do Microsoft Teams serve para agendar reuniões direto das atividades do Quadro de tarefas, e vale só para quem conectou.",
      "Integrações › Omie por empresa: uma conta para cada empresa cliente do BPO. A App Key e o App Secret ficam no Omie da empresa, em Configurações › Aplicativos — login e senha não servem para a API. Em “Abrir”, a empresa mostra as etapas: 1 Testar lê a empresa no Omie e confere o CNPJ; 2 Prévia mostra, em números, o que entraria, sem gravar; 3 Importar grava as contas a pagar e a receber, que daí se atualizam sozinhas a cada 6 horas. As notas de saída entram no acervo fiscal a cada 30 minutos (ou em “Importar notas”, no “⋯” da empresa), inclusive as das filiais cadastradas com ela como matriz: cadastre a conta na matriz. Testar, ver a prévia e importar não mudam nada no Omie. Depois da importação, enquanto as contas da empresa são lidas do Omie, pagar, receber, desfazer a baixa, editar e incluir conta no Connect gravam no Omie dela, sempre com a prévia do que muda lá; o boleto e a NFS-e emitidos pelo Connect também. Quando o BPO passar a trabalhar só no Connect, use “Virar para o Connect”, no “⋯” da empresa: as contas passam a ser do Connect, e as notas emitidas no Omie continuam entrando.",
      // SPED, Orquestrador e GitHub: só o Super Admin vê os blocos (02/12/2026, MEL-945).
      "Integrações › SPED Generator (o motor SPED), Orquestrador e GitHub: são serviços do próprio Connect, não do escritório, e só o Super Admin (o suporte do Connect) vê esses blocos na tela.",
      "Integrações › GitHub: a autorização pede o escopo “repo”, mas o Connect só faz leituras. Ao trocar a conta, ela precisa ser autorizada de novo; o histórico é preservado.",
      "Integrações › Orquestrador: cadastre uma ou mais chaves para as automações do escritório; cada bot informa seu identificador (slug), e a chave completa só aparece ao gerar ou trocar.",
      "Integrações › SPED Generator: o “Gerar SPED” não usa os tokens — o pedido vai pela fila do Connect, e o agente do motor busca com uma chave do Orquestrador. O token de escrita libera as ações das telas do motor, como executar e gravar decisões, e o “Gerar SPED Contribuições” do Contábil; sem ele, essas telas só consultam.",
      "Ceci › Chamadas: cada chamada diz quem pediu, sobre o quê e como terminou — é a resposta para “por que esse texto apareceu nesta ficha”.",
      "Chat de IA no canto da tela: quem vê se escolhe na Ceci, aba “Quem usa”. Sem “Liberar para todos”, só coordenadores, administradores e a Diretoria; com ele, todo usuário. Em qualquer caso, a pessoa precisa ter acesso a alguma IA ligada, a do setor ou a Ajuda do Connect. Cada pessoa faz até 30 perguntas por dia, e as conversas são apagadas 90 dias depois da última mensagem.",
      "Avaliação das respostas do chat: mostra o que as pessoas acharam (útil ou não ajudou). As que não ajudaram aparecem com a pergunta, sem o nome de quem perguntou e sem o resto da conversa; quem marca é avisado disso na hora.",
      "O que a Ceci consulta: além dos dados do setor, toda Ceci acha arquivos pelo nome e diz a pasta, procura empresas, pessoas, tarefas e processos como a busca do topo, e lê as telas que a pessoa abre, com a mesma permissão dela. Acha também os anexos das outras telas (transferências, solicitações, pendências, processos, contas e tarefas) sem precisar saber a empresa. Responde “como estou indo?” com o desempenho do período, ao lado da equipe do mesmo setor: cada pessoa vê o próprio; o dos outros, só a coordenação e a diretoria. Senhas, certificados, Sua conta e Configurações ficam de fora.",
      "Orquestrador do chat: a Ceci de cada setor reconhece pergunta de outro setor e a passa adiante — para a Ceci daquele setor, se a pessoa tiver acesso, ou como sugestão de transferência. O painel mostra só contagens.",
      "Tags: ficam no Quadro de tarefas de cada setor, em “Configurar” › aba “Tags”, para quem coordena o setor. São reutilizáveis em todas as tarefas do mesmo setor.",
    ],
  },

  // ─── WhatsApp (os números por uso e o custo, 02/12/2026, FUN-966) ──────────
  {
    chave: "geral:whatsapp",
    titulo: "WhatsApp",
    caminhos: ["/admin/whatsapp"],
    resumo:
      "Os números de WhatsApp do escritório e do Recrutamento numa tela só: a situação de cada um, as mensagens enviadas e o gasto do mês, e o preço por mensagem do WhatsApp oficial.",
    secoes: [
      {
        titulo: "Como conectar ou mudar um número",
        passos: [
          "Em “Configurações”, abra “Integrações e IA” e clique em “WhatsApp” (ou no cartão “WhatsApp” de “Integrações”).",
          "Escolha a aba do uso: “Escritório” (o Atendimento) ou “Recrutamento”.",
          "Na linha do número, clique em “Configurar” (ou em “Conectar”, se ele ainda não tem conexão).",
          "Preencha os campos, marque “Conexão ligada” e clique em “Salvar”. Os segredos já guardados ficam como estão quando o campo fica em branco.",
          "Copie a “URL do webhook” e cadastre no provedor: na Meta, no painel de desenvolvedor do app; na Evolution, “Apontar avisos para o Connect” faz isso sozinho.",
        ],
      },
      {
        titulo: "Como informar o preço por mensagem",
        passos: [
          "Abra a aba “Custos” e desça até “Preço por mensagem”.",
          "Para cada categoria (Marketing, Utilidade, Autenticação, Serviço), digite o valor em reais dentro da janela de 24 h e fora dela, como na tabela de preços da Meta convertida para reais.",
          "Clique em “Salvar preços”. O novo preço vale para as mensagens a partir de agora; as que já saíram ficam com o preço de quando saíram.",
        ],
      },
    ],
    dicas: [
      "A Meta cobra por mensagem entregue, pela categoria do modelo. O Connect lê a categoria e se a mensagem foi cobrada no aviso de entrega que a Meta manda, e multiplica pelo preço da tabela.",
      "A janela de 24 h começa na última mensagem do cliente. Dentro dela, a resposta comum e o modelo de utilidade costumam sair de graça na Meta; marketing e autenticação são cobrados sempre.",
      "A Evolution não é oficial: serve para testes e para a transição até o número ir para a Meta, e não tem custo por mensagem. Número pessoal corre risco de bloqueio por volume.",
      "“Com problema” conta os números ligados que não estão funcionando: desconectados, com o provedor fora do ar ou faltando configurar. Número desligado é escolha, não problema.",
      "A tabela de preço é do escritório e vale para todos os números da Meta: a Meta cobra pela categoria e pelo país de quem recebe, igual para todos os números da mesma empresa.",
    ],
  },

  // ─── Backup da plataforma (09/12/2026, FUN-1296) ───────────────────────────
  {
    chave: "geral:backup",
    titulo: "Backup",
    caminhos: ["/admin/backup"],
    resumo:
      "O backup do banco e dos arquivos do Connect inteiro: se a cópia de hoje deu certo, quanto ocupa, quando é a próxima, os testes de restauração, o backup manual e os passos que só uma pessoa faz. Só o Super Admin vê.",
    secoes: [
      {
        titulo: "Como pedir uma cópia ou um teste agora",
        passos: [
          "Em “Configurações”, abra “Plataforma” e clique em “Backup” (ou no item “Backup” do menu da Tech).",
          "Clique em “Fazer cópia agora”, ou no “⋯” e em “Teste de restauração agora”.",
          "Leia o aviso: a cópia deixa o banco mais lento por alguns minutos e não pode coincidir com um migrate deploy. Escreva o motivo, se quiser, e clique em “Pedir a cópia” (ou “Pedir o teste”).",
          "O serviço de backup pega o pedido em até 5 minutos. O resultado aparece nas abas “Cópias” ou “Testes”; enquanto o serviço não pegou, “Cancelar pedido” tira da fila.",
        ],
      },
      {
        titulo: "Como baixar ou restaurar uma cópia",
        passos: [
          "Na aba “Cópias”, clique em “Ver o que entrou” na linha da cópia.",
          "Confira o banco (a última migration e as contagens) e as pastas: a que faltou aparece em vermelho.",
          "Copie os comandos com “Copiar” e rode no notebook, no PowerShell, com o Docker Desktop aberto e as chaves do restic tiradas do gerenciador de senhas.",
          "Para restaurar de verdade, siga o roteiro do incidente logo abaixo dos comandos: o Connect não restaura sozinho.",
        ],
      },
      {
        titulo: "Como registrar o backup manual",
        passos: [
          "Rode o backup-manual.ps1 no notebook. Ele grava um .json ao lado do .sql.gz.",
          "Na aba “Backup manual”, clique em “Registrar backup manual”.",
          "Arraste o .json para a janela (ou clique para escolher). Os campos se preenchem sozinhos: confira o arquivo, o SHA-256 e em que o script terminou.",
          "Diga onde a cópia cifrada ficou e clique em “Registrar”. Só os dados do arquivo sobem, nunca o dump.",
        ],
      },
      {
        titulo: "Como ligar o serviço de backup ao Connect",
        passos: [
          "Na aba “Como está configurado”, em “Chave do serviço”, clique em “Criar chave”.",
          "Copie a chave na hora: ela não aparece de novo.",
          "No EasyPanel, no serviço de backup, cole a chave em CONNECT_TOKEN e o endereço do Connect em CONNECT_URL, e reinicie o serviço.",
          "Volte à tela e confira o “Último contato do serviço”: ele pergunta por pedidos a cada 5 minutos.",
        ],
      },
    ],
    dicas: [
      "O Connect nunca guarda a senha do restic nem a chave do R2: por isso baixar e restaurar não são botões.",
      "A falha de uma cópia ou de um teste avisa no sino de todo Super Admin. Se o serviço parar de vez, quem avisa é o Healthchecks, no Slack.",
      "A retenção (14 diárias, 8 semanais, 12 mensais) e o horário só mudam nas variáveis do serviço de backup no EasyPanel.",
      "Em “Passos à mão”, “Feito hoje” grava a data e quem marcou; o passo que passou do prazo aparece como atrasado.",
    ],
  },

  // ─── Sua conta ─────────────────────────────────────────────────────────────
  {
    chave: "geral:sua-conta",
    titulo: "Sua conta",
    caminhos: ["/configuracoes"],
    resumo: "Sua conta neste workspace: foto, nome, tema e cor de destaque e senha.",
    secoes: [
      {
        titulo: "Como mudar o seu perfil",
        passos: [
          "Clique no seu nome, no canto da tela, e escolha “Sua conta”.",
          "Para trocar a foto, clique na câmera, no canto da foto, e escolha a imagem.",
          "Para trocar o nome, clique no lápis ao lado dele, digite e clique em “Salvar”.",
          "O e-mail de acesso só um administrador muda.",
        ],
      },
      {
        titulo: "Como trocar a senha",
        passos: [
          "Em “Sua conta”, vá até “Segurança”.",
          "Digite a senha atual e a nova duas vezes, com pelo menos 8 caracteres, e clique em “Alterar senha”.",
          "Todas as sessões abertas são encerradas — inclusive esta — e você entra de novo com a senha nova.",
        ],
      },
    ],
    dicas: [
      "O botão “Tema”, ao lado do seu nome, troca o modo (claro, escuro ou o do seu aparelho) e a cor de destaque.",
      "Os avisos e o som das notificações ficam na Central de notificações; o horário da grade, na própria Agenda.",
      "A cor de destaque muda a cor dos botões, da aba aberta e do item do menu, e o tom da lateral, só para você. As cores das áreas de uso não mudam.",
      // Os tokens saíram de Sua conta (02/12/2026, melhoria-957).
      "Os tokens de acesso para conectar a sua IA ficam no Controle interno, em “Configurar” › “Conectar IA”, no topo da tela. O artigo “Tokens de acesso e IA” explica o passo a passo.",
    ],
  },

  // ─── Atendimento (WhatsApp do escritório) ──────────────────────────────────
  {
    chave: "atendimento",
    titulo: "Atendimento",
    caminhos: ["/atendimento", "/admin/atendimento"],
    resumo:
      "O WhatsApp do escritório no Connect: toda conversa nova chega na triagem, que encaminha ao setor; quem não é da triagem vê as conversas do seu setor e as que estão com você.",
    secoes: [
      {
        titulo: "Como passar uma conversa a outro setor",
        passos: [
          "Abra a conversa e clique em “Encaminhar”.",
          "Escolha o setor e, se quiser, a pessoa. Sem pessoa, a conversa fica em “Sem responsável” até alguém do setor assumir.",
          "Quando é a triagem que encaminha, a conversa vai direto para o setor. Quando um setor pede para passar a outro, o pedido vai para a triagem aprovar; “A definir” deixa a triagem escolher.",
        ],
      },
      {
        titulo: "Como começar uma conversa",
        passos: [
          "Clique em “Nova conversa”.",
          "Busque o contato pelo nome ou pelo telefone. Só aparecem os contatos que já falaram pelo número do escritório ou foram ligados a uma empresa.",
          "Se alguém já estiver atendendo, a conversa continua com essa pessoa até ser passada ou encerrada.",
        ],
      },
      {
        titulo: "Como encerrar um atendimento",
        passos: [
          "Na conversa, clique em “Encerrar” e escolha o desfecho.",
          "Para pedir nota, marque “Pedir uma nota de 1 a 5 ao cliente”: a pergunta sai junto com a despedida, e a resposta com o número vira a nota do atendimento, sem reabrir a conversa.",
        ],
      },
    ],
    dicas: [
      "Na barra lateral, abra o grupo “Atendimento” e escolha “Atendimento”; no grupo fica também Solicitações. O número no grupo soma o que espera você nas duas; dentro dele, cada tela mostra o seu.",
      "“Métricas” mostra os atendimentos abertos no período. Os tempos são a mediana: o do meio, que um atendimento esquecido não distorce.",
      "No alto da lista, “Todas”, “Sem setor” e “Minhas”; os outros recortes (Pedidos, Aguardando, Encerradas…) ficam no seletor ao lado da busca. O filete à esquerda de cada conversa tem a cor do setor, e é cinza-escuro enquanto ela ainda não tem setor.",
      "As configurações ficam em Configurações › Atendimento. A aba “Canais” mostra os dois números, o do escritório e o do Recrutamento, com a situação de cada um; as outras abas (Horário, Equipe e setores, Desfechos, Mensagens prontas) valem para o WhatsApp do escritório. O número em si se conecta na tela de WhatsApp.",
      "As mensagens automáticas saem com a assinatura escolhida em Configurações › Atendimento › Horário; em branco, saem como “Atendimento 41”.",
      "Com as respostas automáticas desligadas, o Connect não manda nada sozinho: nem boas-vindas, nem fora do horário, nem a confirmação de quem pede para parar. As conversas chegam na triagem do mesmo jeito. Os textos só saem com elas ligadas, e texto vazio não manda nada.",
      "A sugestão de setor da Ceci na triagem não aparece na conversa: fica guardada ao lado do setor que a triagem escolheu, para medir se ela está aprendendo.",
      "O aviso de conversa nova vem desligado para cada pessoa: ligue só para quem precisa saber de cada conversa nova, e salve as configurações para valer.",
    ],
  },
];

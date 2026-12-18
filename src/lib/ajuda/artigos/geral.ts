import type { ArtigoDeAjuda } from "../tipos";

// Os artigos das telas gerais e de alguns módulos (02/10/2026), escritos a
// partir do código de cada tela. Os rótulos entre aspas curvas são os da tela:
// quando um botão mudar de nome, o texto muda junto.
export const ARTIGOS_GERAIS: ArtigoDeAjuda[] = [
  // ─── Início ────────────────────────────────────────────────────────────────
  {
    chave: "geral:inicio",
    titulo: "Início",
    caminhos: ["/home"],
    resumo:
      "O resumo do seu trabalho e do escritório: quatro números do seu setor no topo, painéis dos setores, o seu dia, as transferências que esperam o seu setor e as próximas reuniões.",
    secoes: [
      {
        titulo: "Como ler o Início",
        passos: [
          "Clique em “Início”, no topo da barra lateral. O logo do Connect, acima do menu, também leva ao Início.",
          "No alto ficam quatro cartões com os números do seu setor — no BPO, por exemplo, contas vencidas e aprovações; em “Todos os setores”, tarefas atrasadas, transferências, solicitações atrasadas e empresas ativas.",
          "Cada cartão mostra o número de agora, quanto ele mudou desde ontem (a seta para cima ou para baixo, em verde quando melhorou e em vermelho quando piorou) e uma linha com os últimos dias. Cartão novo mostra “sem histórico ainda” até juntar alguns dias.",
          "O cartão fica vermelho quando há algo atrasado ou vencido e âmbar quando há algo esperando você. Clique no cartão para abrir a tela de onde o número vem.",
          "Depois vêm os painéis com gráficos, como “Atividades por prazo”, e os painéis dos setores que você enxerga.",
          "No bloco “Meu dia”, clique em um item para abri-lo.",
          "Em “Transferências para o seu setor”, clique em “Abrir” para ver a transferência que espera o seu setor.",
        ],
      },
      {
        titulo: "Como trocar um cartão do topo",
        passos: [
          "Passe o mouse sobre o cartão e clique no lápis, no canto de cima. No celular e no modo “Personalizar”, o lápis já aparece.",
          "Em “Trocar este cartão”, busque pelo nome ou escolha na lista. Os números estão agrupados por setor, com o valor de agora ao lado; o atual tem um visto.",
          "Clique no número que você quer ver no lugar. Se ele já estava em outro cartão, os dois trocam de lugar.",
          "Para desfazer, abra o lápis do cartão e clique em “Voltar ao do setor”.",
        ],
      },
      {
        titulo: "Como definir os cartões do seu setor (coordenação)",
        passos: [
          "Entre no setor pelo seletor do topo.",
          "Clique no lápis do cartão e, em “Para quem”, escolha o padrão do setor (por exemplo, “Padrão do BPO”).",
          "Escolha o número. Todo mundo do setor passa a ver esse cartão, menos quem já trocou aquele cartão só para si.",
        ],
      },
      {
        titulo: "Como criar uma empresa, contato ou transferência pelo Início",
        passos: [
          "Clique em “Criar”, no canto superior direito.",
          "Escolha “Nova empresa”, “Novo contato” ou “Nova transferência”.",
          "Preencha o formulário que abrir e salve.",
        ],
      },
      {
        titulo: "Como personalizar o Início",
        passos: [
          "Clique em “Personalizar”, ao lado da data. O Início entra em edição, com uma faixa no topo.",
          "Arraste cada bloco pela alça para mudar a ordem dentro da faixa dele (ou selecione a alça e use as setas do teclado).",
          "Clique no olho de um bloco para escondê-lo. Os escondidos ficam listados embaixo: clique no nome para trazer de volta.",
          "Clique em “Concluir”. Para voltar ao modelo original, clique em “Restaurar padrão”; para desistir, em “Cancelar”.",
        ],
      },
    ],
    dicas: [
      "A personalização vale só para você: os colegas continuam vendo o Início do jeito deles.",
      "Os cartões do topo valem por setor: quem trabalha em dois setores tem quatro cartões em cada um.",
      "A lista do lápis só mostra os números das telas que você pode abrir.",
      "Só quem coordena o setor, o administrador e o Super Admin mudam o padrão do setor. A troca fica registrada na Auditoria.",
      "O botão “Criar” aparece para administradores e gestores de setor, só com as opções que o perfil permite.",
      "O bloco “Visão do workspace” aparece só para quem coordena setor ou administra o escritório.",
    ],
  },

  // ─── Meu dia ───────────────────────────────────────────────────────────────
  {
    chave: "geral:meu-dia",
    titulo: "Meu dia",
    caminhos: ["/tarefas"],
    resumo:
      "Tudo o que é seu, de todos os setores, numa tela só: processos, atividades do Quadro de tarefas, pendências, transferências e solicitações, na ordem do que é mais urgente.",
    secoes: [
      {
        titulo: "Como começar o dia pelo Meu dia",
        passos: [
          "Clique em “Meu dia”, logo abaixo de “Início” na barra lateral.",
          "Confira os números do topo: “Atrasados”, “Vencem em breve”, “Parados”, “Em andamento” e “Feitos na semana”.",
          "Comece pela lista “Pede você agora”: ela traz o que está atrasado, vencendo ou parado, do mais urgente para o menos urgente.",
          "Clique no título de um item para abri-lo. O ícone e o rótulo dizem de onde ele vem (processo, atividade, pendência, transferência ou solicitação) e a bolinha colorida mostra o setor.",
          "Depois, siga pelas listas “Em andamento” e “Para começar”.",
        ],
      },
      {
        titulo: "Como ver as reuniões e os prazos da semana",
        passos: [
          "Na coluna da direita, veja “Próximas reuniões” e clique em “Entrar” para abrir a chamada.",
          "Em “Prazos da semana”, confira os vencimentos dos seus setores nos próximos 7 dias, dia a dia. Entram só as fontes que estão ligadas na sua Agenda.",
          "Clique em “Abrir agenda” para ver tudo na Agenda.",
          "Para ver as tarefas de todos os seus setores, clique em “Todas as tarefas”, no topo da tela.",
        ],
      },
      {
        titulo: "Como escolher o que o Meu dia mostra",
        passos: [
          "No alto da tela, abra o “⋯” e clique em “Personalizar”. Os blocos ganham um contorno tracejado e aparece a faixa “Editando o Meu dia”.",
          "Arraste um bloco pela alça (os pontinhos à esquerda do nome) para trocar a ordem dentro da coluna. Pelo teclado: foque a alça e use as setas.",
          "Clique no olho de um bloco para escondê-lo.",
          "Na engrenagem das listas, ligue ou desligue o que entra nelas: atividades do Quadro de tarefas, processos, pendências com o cliente, solicitações e transferências.",
          "Clique em “Adicionar bloco”, no fim da coluna, para abrir a galeria: lá estão os blocos escondidos e os outros, como “Feitos na semana”, “Chamados que abri” e “Aniversários e ausências”. Se o seu setor tem modelos por função, escolha um em “Modelo”.",
          "Clique em “Concluir” para salvar. “Restaurar padrão” volta ao Meu dia de fábrica dos seus setores.",
        ],
      },
      {
        titulo: "Como acompanhar o time",
        passos: [
          "No topo da tela, troque de “Meu dia” para “Meu time”.",
          "As listas passam a mostrar o trabalho dos setores que você coordena, com o nome de quem responde por cada item.",
          "Em “Carga do time”, veja quantos itens cada pessoa tem em aberto, quantos estão atrasados e quantos estão parados.",
          "Fique de olho no aviso “sem responsável”: são itens que ninguém assumiu.",
          "No seu Meu dia, adicione pela galeria “Minha equipe hoje” (quem está fora hoje e quem tem atraso), “Carga por pessoa” e “Transferências a distribuir”.",
        ],
      },
    ],
    dicas: [
      "A opção “Meu time” só aparece para quem coordena setor ou administra o escritório.",
      "Com um setor escolhido no menu, as duas visões mostram só aquele setor.",
      "O Meu dia é só seu: ninguém o configura por você, e o que você arruma não muda o de ninguém. Quem está em mais de um setor começa com a soma do que os setores mostram.",
      "No setor que não faz reuniões, “Próximas reuniões” começa desligado. Se você tem reuniões mesmo assim, traga o bloco em “Personalizar”, pelo “Adicionar bloco”.",
    ],
  },

  // ─── Empresas ──────────────────────────────────────────────────────────────
  {
    chave: "geral:empresas",
    titulo: "Empresas",
    caminhos: ["/empresas"],
    resumo:
      "O cadastro das empresas atendidas pelo escritório: a lista com busca e filtros e a ficha de cada empresa, com filiais, pessoas, documentos, conversas e histórico.",
    secoes: [
      {
        titulo: "Como encontrar uma empresa",
        passos: [
          "Na barra lateral, clique em “Cadastros” e escolha “Empresas”.",
          "Digite parte do nome ou do ID no campo “Buscar por nome ou ID…”.",
          "Para trocar o status mostrado, clique em “Filtros” e escolha “Ativo”, “Prospecto”, “Inativo”, “Cancelado” ou “Todos, incluindo inativos”.",
          "Para filtrar por regime ou cidade, clique em “Filtros” e escolha “Regime” ou “Localização”.",
          "Se a empresa tiver filiais, clique na seta ao lado do nome para mostrá-las.",
        ],
      },
      {
        titulo: "Como consultar a ficha de uma empresa",
        passos: [
          "Clique no nome da empresa na lista.",
          "Embaixo do nome ficam a situação, o regime, o ano de abertura, a cidade e os setores que atendem a empresa.",
          "Em “Visão geral”, à esquerda, clique em “Gerar resumo” no “Resumo de IA” para ver, dos últimos 90 dias, “O que aconteceu” e o que pede “Atenção”; “Abrir” leva ao registro. À direita, o cadastro, nas abas “Cadastro”, “Contato”, “Fiscal” e “CRM”, e os “Serviços contratados”, com “+ Contratar setor”.",
          "Use as abas “Filiais”, “Contatos”, “Documentos”, “Conversas” e “Histórico” para o restante das informações. Em “Contatos”, “+ Novo contato” cadastra o contato já ligado à empresa; quem é do DP vê também os “Colaboradores no DP”.",
          "Administradores marcam a empresa do escritório no “⋯” do alto da ficha, em “Marcar como empresa do escritório”.",
          "Administradores veem também a aba “Acesso ao portal”: quem entra no portal do cliente e vê esta empresa.",
          "Na aba “RH & operação”, entre em “Sócios”, “Cargos”, “Departamentos”, “Benefícios”, “Turnos” e “Folha de pagamento”. “Envios ao cliente” abre a aba “Envios” de Solicitações, já filtrada nesta empresa.",
          "Para passar um assunto da empresa a outro setor, clique em “Solicitar transferência”.",
        ],
      },
      {
        titulo: "Como cadastrar uma empresa",
        passos: [
          "Na lista, clique em “Nova empresa”.",
          "Escolha o “Tipo de cadastro”. Com CNPJ, os dados se preenchem sozinhos ao completar os dígitos.",
          "Confira e complete os campos de cada etapa, clicando em “Avançar →”.",
          "Na última etapa, revise o resumo e clique em “Confirmar e salvar”.",
        ],
      },
      {
        titulo: "Como informar os dias de trabalho da empresa",
        passos: [
          "Na ficha da empresa, clique em “Editar” e vá à etapa “Responsáveis”.",
          "Em “Jornada”, marque os dias em que a empresa trabalha. Vem de segunda a sexta; qualquer combinação vale, como segunda a quinta ou sexta e sábado.",
          "Clique em “Salvar alterações”. A ficha mostra os dias em “Dias de trabalho”.",
          "Os dias valem no prazo interno das obrigações por regime (os dias úteis antes da data legal): o dia de segunda a sexta em que a empresa não trabalha não conta. As obrigações já geradas e ainda abertas se ajustam sozinhas.",
          "A data legal das obrigações e das guias não muda, nem o vencimento das obrigações recorrentes: continuam no dia útil bancário, de segunda a sexta menos os feriados. Sábado e domingo continuam fora dos prazos, mesmo para quem trabalha neles.",
          "No DP, o dia de segunda a sexta em que a empresa não trabalha entra como descanso no DSR e sai dos dias úteis do vale-transporte. O sábado segue o parâmetro “sábado como descanso” da Configuração da empresa do DP.",
        ],
      },
      {
        titulo: "Como dar acesso ao portal a uma empresa",
        passos: [
          "Na ficha da empresa, abra a aba “Acesso ao portal”.",
          "Para uma pessoa nova, clique em “Novo acesso”, preencha nome e e-mail e clique em “Criar acesso”. Ela recebe por e-mail o link para definir a senha.",
          "Se a pessoa já entra no portal por outra empresa, clique em “Ligar acesso existente”, busque pelo nome ou e-mail e clique em “Ligar”.",
          "Quando a empresa tem filiais, “Incluir as filiais” vem marcado: a pessoa vê também as filiais, inclusive as cadastradas depois.",
          "No “⋯” de cada linha: incluir ou tirar as filiais, desligar o acesso desta empresa (a conta continua), desativar ou excluir.",
          "Em “Configurar telas do portal”, no alto da aba, libere ou bloqueie uma tela só para esta empresa: o botão abre Configurações › Portal do cliente › Telas já nela, e “Como o escritório” volta à regra do escritório. Na matriz, vale também para as filiais que o acesso vê por ela.",
          "Quem tem acesso a várias empresas vê a tela que estiver liberada para alguma delas.",
        ],
      },
      {
        titulo: "Como inativar ou reativar uma empresa",
        passos: [
          "Na linha da empresa, clique em “Inativar” ao lado de “Editar”.",
          "Confirme na janela que abrir.",
          "Para trazer de volta, clique em “Filtros”, escolha “Inativo” e, no mesmo menu da linha, clique em “Reativar”.",
          "Para mudar várias de uma vez, marque as caixas à esquerda e use “Inativar”, ou escolha o novo status e clique em “Alterar status”.",
        ],
      },
      {
        titulo: "Como excluir uma empresa de vez",
        passos: [
          "Use para cadastro de teste ou feito por engano. Para tirar uma empresa de verdade da lista, inative.",
          "Na ficha da empresa, clique em “Excluir”. A janela mostra o que está ligado a ela: o que sai junto, o que fica sem o vínculo.",
          "Sem nada ligado, clique em “Excluir”. Com histórico (notas, lançamentos, vagas, documentos…), digite o nome da empresa e clique em “Excluir com tudo o que está ligado”.",
          "Para levar os funcionários junto, marque “Excluir também os funcionários desta empresa” antes de confirmar.",
          "Na lista, marque várias e clique em “Excluir”: saem só as sem histórico, e no fim aparece qual ficou e por quê.",
        ],
      },
    ],
    dicas: [
      "Por padrão a lista mostra só as empresas em operação. Inativas e canceladas ficam de fora: em “Filtros”, as abas “Ativas”, “Inativas” e “Todas” dizem quantas há em cada uma.",
      "Inativar não apaga nada: a empresa só sai da lista padrão e pode ser reativada depois.",
      "Cadastrar, editar e inativar empresas é para administradores e gestores de setor. Excluir de vez é só para administradores.",
      "Empresa com mais de 2.000 notas fiscais não pode ser excluída por aqui: é histórico de verdade. Inative.",
      "Quem vê cada empresa no portal se define em “Acesso ao portal”, na ficha dela, ou em Configurações › Portal do cliente.",
      "No cadastro, a etapa “SPED fiscal” é opcional: são os dados que vão no SPED da empresa, e o “?” de cada campo diz onde achar a informação.",
      "Os responsáveis de cada setor ficam no cartão “Serviços contratados” da ficha, e não no formulário: numa empresa nova, salve e use “+ Contratar setor” ali.",
      "Cada empresa tem um código curto, EMP e o número (EMP-301), ao lado do nome na ficha. Digite o código na busca (Ctrl+K) para abrir a empresa; um link antigo, como o de “empresa-301”, continua abrindo.",
      "O endereço do sócio é o que responde “Reside no local?” na viabilidade do Empresa Fácil. Sem CEP e número, a pergunta volta a ser respondida à mão.",
      "A “Folha de pagamento” da ficha é controle e conferência dos lançamentos, não motor de cálculo. A “Conferência assistida” aponta o que foge do histórico da empresa para revisão — não é cálculo trabalhista.",
      "Em “Cálculo de rescisão”, na ficha, cada campo mostra de onde vem o valor atual. O que você muda ali vale só para esta empresa e só nos campos alterados; o resto segue o padrão do escritório.",
    ],
  },

  // ─── Contatos (06/12/2026, MEL-1141: tomou o lugar de Pessoas no menu) ─────
  {
    chave: "geral:contatos",
    titulo: "Contatos",
    caminhos: ["/contatos"],
    resumo:
      "As pessoas de cada empresa cliente com quem o escritório fala: o administrativo, o financeiro, o sócio, quem recebe as guias. Todo usuário vê.",
    secoes: [
      {
        titulo: "Como encontrar um contato",
        passos: [
          "Na barra lateral, clique em “Cadastros” e escolha “Contatos”.",
          "Digite parte do nome, do e-mail ou do telefone na busca.",
          "Para ver só os contatos de uma empresa, ou só quem tem um papel, clique em “Filtros” e escolha a empresa ou o papel.",
        ],
      },
      {
        titulo: "Como cadastrar um contato",
        passos: [
          "Clique em “Novo contato”, no alto da tela.",
          "Preencha o nome e, se tiver, o e-mail e o telefone (só números, com o DDD).",
          "Em “Empresa”, digite o nome ou o CNPJ e escolha na lista; as filiais aparecem embaixo da matriz. Em “Papéis”, escolha um ou mais; em “Cargo na empresa”, escolha na lista ou “Outro…” para escrever. Para um contato de mais de uma empresa, clique em “Outra empresa”.",
          "Clique em “Cadastrar contato”.",
        ],
      },
      {
        titulo: "Como trazer os contatos do Acessórias",
        passos: [
          "Em Contatos, clique em “Trazer do Acessórias” (só o Administrador e o Super Admin veem) e em “Montar a prévia”. A leitura leva alguns minutos e continua mesmo se você sair da página.",
          "Na prévia, abra cada grupo para ver os contatos novos, os que ganham mais uma empresa, os que ganham o e-mail ou o telefone que faltava e os que ficam de fora, com o motivo.",
          "Se houver “Empresas que não estão no Connect”, abra o bloco, marque as que quer e clique em “Cadastrar no Connect”. Os dados vêm do Acessórias e, no que faltar, da Receita. A que já tem ficha inativa ou cancelada aparece com o link dela, e não é reativada. No fim, a prévia volta com os contatos dessas empresas.",
          "Para incluir os de nome só de função (como “Financeiro”) ou sem sobrenome que têm e-mail, marque a caixa no alto da prévia.",
          "Para incluir as pessoas do BPO, marque “Trazer também os contatos do BPO”. Cada uma entra uma vez, ligada às empresas que atende, e sem papel. Os outros e-mails do escritório continuam de fora.",
          "Clique em “Trazer” e confirme. Nada do que a equipe já preencheu é trocado, e rodar de novo não repete contato. A prévia vale por 7 dias.",
        ],
      },
      {
        titulo: "Como marcar o papel de vários contatos",
        passos: [
          "Marque os contatos na primeira coluna da lista; a caixa do cabeçalho marca a página inteira.",
          "Na barra que aparece embaixo, escolha o papel, como “Recebe guias”, e clique em “Marcar papel” ou “Tirar papel”.",
          "Com o filtro de empresa ligado, vale só para aquela empresa. Sem ele, vale para todas as empresas dos contatos marcados.",
          "Para a pessoa do BPO receber a guia só da empresa sem contato do cliente: marque antes os contatos dos clientes; depois busque “41bpo”, marque as pessoas e deixe ligada a caixa “Marcar só nas empresas sem ninguém que receba guias”.",
        ],
      },
      {
        titulo: "Como cadastrar contatos junto com a empresa",
        passos: [
          "No cadastro da empresa (nova ou em edição), vá ao passo “Contato”.",
          "Em “Contatos da empresa” (ou “Novos contatos”, na edição), clique em “Adicionar contato” para cada pessoa e preencha o nome e, se tiver, o e-mail, o telefone, os papéis e o cargo. A lixeira na linha do contato tira o bloco. Dá para salvar a empresa sem contato.",
          "Ao salvar a empresa, cada um entra em Contatos, ligado a ela. Bloco em branco não é salvo.",
        ],
      },
      {
        titulo: "Como editar, inativar ou excluir",
        passos: [
          "Na linha do contato, clique em “Editar”, mude o que precisar e clique em “Salvar contato”.",
          "Para tirar da lista sem apagar, abra o “⋯” da linha e escolha “Inativar”. Para trazer de volta, filtre a situação por “Inativos” e clique em “Reativar”.",
          "Excluir de vez fica no mesmo “⋯” e é só para administradores.",
        ],
      },
    ],
    dicas: [
      "Contato não tem CPF nem dado trabalhista. Quem trabalha na empresa cliente fica nos Colaboradores do DP.",
      "Cadastrar e editar contatos é para todo perfil, menos a Diretoria, que só lê.",
    ],
  },

  // ─── Pessoas (a equipe do escritório) ─────────────────────────────────────
  {
    chave: "geral:pessoas",
    titulo: "Equipe do escritório",
    caminhos: ["/pessoas"],
    resumo:
      "O cadastro dos funcionários internos do escritório, com a ficha de cada um: dados pessoais, vínculo, dados trabalhistas, documentos e histórico. Desde 06/12/2026 só quem cuida dos Colaboradores abre.",
    secoes: [
      {
        titulo: "Como encontrar uma pessoa",
        passos: [
          "Abra a lista da equipe pelo endereço /pessoas (saiu do menu Cadastros em 06/12/2026, quando ali entraram os Contatos).",
          "Digite parte do nome no campo “Buscar por nome…”.",
          "Para ver quem está inativo, clique em “Filtros” e, em “Situação”, escolha “Inativos” ou “Todos”.",
          "Clique no nome para abrir a ficha.",
        ],
      },
      {
        titulo: "Como consultar a ficha de uma pessoa",
        passos: [
          "Em “Visão geral”, veja identificação, contato, endereço e a “Conta de acesso” ao Connect.",
          "Em “Vínculo”, veja a empresa, o cargo e o departamento.",
          "Em “Dados trabalhistas”, veja admissão, jornada, carga horária e dependentes.",
          "Use “Documentos”, “Conversas” e “Histórico” para os arquivos, os atendimentos e as movimentações no Quadro de tarefas.",
          "Para passar um assunto da pessoa a outro setor, clique em “Solicitar transferência”.",
        ],
      },
      {
        titulo: "Como cadastrar um funcionário interno",
        passos: [
          "Na lista, clique em “Nova pessoa”.",
          "Preencha os dados de cada etapa e clique em “Avançar →”.",
          "Na última etapa, clique em “Confirmar e salvar”.",
          "Para mudar algo depois, abra a ficha e clique em “Editar”.",
        ],
      },
      {
        titulo: "Como inativar ou reativar uma pessoa",
        passos: [
          "Na linha da pessoa, clique em “Inativar” ao lado de “Editar”.",
          "Para inativar várias de uma vez, marque as caixas à esquerda e clique em “Inativar”.",
          "Para reativar, filtre por “Inativos” e escolha “Reativar” no mesmo menu da linha.",
        ],
      },
      {
        titulo: "Como excluir uma pessoa de vez",
        passos: [
          "Use para cadastro de teste, feito por engano, ou quando a pessoa pede a exclusão dos dados. Para afastar alguém de verdade, inative.",
          "Na ficha da pessoa, clique em “Excluir”. A janela mostra o que está ligado a ela: férias, folha, exames, documentos, candidaturas.",
          "Sem nada ligado, clique em “Excluir”. Com histórico, digite o nome da pessoa e clique em “Excluir com tudo o que está ligado”.",
          "A conta de acesso ao Connect, se houver, continua: para tirar o acesso, exclua ou inative o usuário em Configurações › Usuários.",
        ],
      },
    ],
    dicas: [
      "Esta lista é só da equipe do escritório, e só quem alcança os Colaboradores a abre. Os funcionários das empresas clientes ficam nos “Colaboradores” do DP; os contatos das empresas, em “Contatos”.",
      "Cada pessoa tem um código curto, PES e o número (PES-12), ao lado do nome na ficha. Digite o código na busca (Ctrl+K) para abrir a ficha.",
      "O vínculo da pessoa com a conta de acesso ao Connect é feito pelo administrador, nas configurações.",
      "Cadastrar, editar e inativar pessoas é para administradores e gestores de setor. Excluir de vez é só para administradores.",
      "O contato de empresa cliente guarda só a empresa, o cargo e o departamento: jornada, admissão e folha existem só para o colaborador interno, que é da equipe do escritório e não pede empresa, cargo nem departamento.",
      "Os benefícios entram na ficha depois que a pessoa é criada. Os documentos escolhidos no cadastro esperam e sobem quando você clica em “Confirmar e salvar”.",
      "A conta de acesso criada pela ficha nasce ligada a ela e aparece também em Configurações › Usuários. “Ou ligar a uma conta que já existe” é para quem já entrava no Connect antes de ganhar a ficha: a lista traz só as contas sem pessoa.",
      "Na conferência da rescisão, o Connect não calcula verbas: registre o que a contabilidade informou e o resultado da sua conferência. O prazo de pagamento é o do art. 477, § 6º, da CLT — 10 dias corridos do término do contrato. O “Cálculo de referência” é para comparar com o que a contabilidade enviou; registre a divergência quando houver.",
      "O eSocial S-2200 (cadastramento inicial do vínculo e admissão) da ficha é um rascunho para conferência: mostra o que já está preenchido e o que falta. Os campos pendentes se preenchem na ficha antes da geração oficial do evento.",
    ],
  },

  // ─── Transferências ────────────────────────────────────────────────────────
  {
    chave: "geral:transferencias",
    titulo: "Transferências",
    caminhos: ["/transferencias"],
    resumo:
      "O jeito de passar o assunto de uma empresa ou de um colaborador de um setor para outro, com assunto, prioridade, tarefas e responsável por setor, e acompanhar até a finalização.",
    secoes: [
      {
        titulo: "Como abrir uma transferência",
        passos: [
          "Clique em “+ Nova transferência” na tela de Transferências, ou em “Solicitar transferência” na ficha da empresa ou da pessoa.",
          "No passo 1, escolha a empresa ou o colaborador (vindo da ficha, já vem escolhido), o assunto e a prioridade. Cada bloco de assunto é um modelo e mostra os setores que ele envolve. Use a busca para achar um modelo, “Ver os outros” para ver todos, ou “Outro assunto” para escrever o seu.",
          "Clique em “Continuar”. No passo 2, “Setores e responsáveis”, confira os setores que recebem. Abra cada setor para conferir as tarefas que o modelo trouxe: tire o que não vale e acrescente o que faltar. Em “Responsável”, escolha quem cuida ou deixe “A coordenação do setor decide”, para a coordenação escolher.",
          "Clique em “Continuar”. No passo 3, “Detalhes do pedido”, responda o que o modelo pergunta (por exemplo, o que muda na alteração contratual ou a competência do fechamento). O modelo sem perguntas mostra só a Descrição. Os dados que já estão no cadastro da empresa, como regime e contato, não são perguntados de novo.",
          "Nos modelos com data-limite (distrato, encerramento, regularização municipal e estadual e a solicitação multissetorial), escolha o prazo no calendário. A transferência mostra a data, avisa quando faltam poucos dias e marca em vermelho quando o prazo vence.",
          "Escreva a “Descrição”, se quiser. Digite @ para mencionar um colega, que recebe uma notificação.",
          "Quando entra um cliente ou um CNPJ novo (abertura de empresa, migração, filial, configuração de empresa nova), o modelo exige o “Contrato de prestação de serviço”. Anexe no campo com esse nome, do computador ou dos Arquivos da empresa. Sem ele, a transferência não é enviada.",
          "Em “Documentos”, anexe arquivos do computador ou clique em “Escolher dos Arquivos da empresa” para levar uma cópia do que já está lá. Os do computador, com o contrato, somam até 9 MB no pedido; para mais, anexe depois de enviar.",
          "Clique em “Continuar”. No passo 4, confira o que cada setor vai receber: o aviso âmbar marca o setor sem tarefas. Use “Editar” para voltar ao passo certo.",
          "Clique em “Enviar transferência”. A transferência criada abre em seguida.",
        ],
      },
      {
        titulo: "Como acompanhar as transferências",
        passos: [
          "Abra “Transferências” na barra lateral.",
          "No alto, a aba “Em aberto” traz o que ainda tem setor trabalhando, e a “Finalizadas”, o que todos os setores já terminaram.",
          "Em “Em aberto”, o seletor na barra da tabela escolhe o que ver: o que chegou para o seu setor (“Para o meu setor”; para quem vê todos os setores, “Todos os setores”), o que está com você (“Comigo”) e o que você ou o seu setor pediu (“Enviadas”). Quem coordena um setor vê também “A distribuir”: as partes do setor que ainda estão sem responsável. O número em cada opção é quantas há nela.",
          "Use a busca para achar pelo assunto, pela empresa ou pelo CNPJ, e o “Filtros” para escolher a prioridade, o setor que recebe ou o responsável.",
          "Na coluna “Setores”, cada setor tem o seu sinal: nova, resolvendo, finalizada ou devolvida. O ponto azul antes do assunto marca a transferência que você ainda não abriu, e o relógio âmbar, a que tem setor sem finalizar há 3 dias ou mais. O selo vermelho “Devolvida” marca a que um setor devolveu para quem pediu responder.",
          "Clique em uma transferência para abri-la. No alto, a faixa mostra cada setor: com quem está e desde quando, quem finalizou, ou o motivo da devolução. O seu setor aparece destacado.",
        ],
      },
      {
        titulo: "Como atender uma transferência que chegou ao seu setor",
        passos: [
          "Abra a transferência pelo “Para o meu setor”, em “Em aberto”, pelo aviso no sino ou pelo botão “Abrir”, no Início.",
          "No cartão “Parte do” seu setor, à direita (no celular, logo abaixo da faixa), veja as tarefas do setor. Marque cada uma quando estiver feita: a faixa do alto mostra quantas já foram (“2 de 3 tarefas”).",
          "Se você coordena o setor, use “Responsáveis” para pôr ou tirar pessoas. Quem entra recebe um aviso; quem já estava não é avisado de novo. A transferência que chega sem responsável avisa só a coordenação, e fica em “A distribuir” até alguém ser escolhido.",
          "Clique em “Começar” quando o setor começar a trabalhar e em “Finalizar a parte” quando terminar.",
          "Se falta algo de quem pediu (um documento, uma informação), clique em “Devolver”, escreva o motivo e confirme. A parte volta para quem pediu, que é avisado, e sai da sua caixa até ser reenviada.",
          "Se a parte foi finalizada por engano, clique em “Reabrir a parte”.",
        ],
      },
      {
        titulo: "Como responder uma transferência devolvida",
        passos: [
          "Abra a transferência pelo aviso no sino ou pelo “Enviadas”, em “Em aberto”, onde ela aparece com o selo “Devolvida”.",
          "No cartão “Devolvida pelo” setor, leia o motivo.",
          "Escreva a sua resposta e clique em “Responder e reenviar”. A parte volta a ser nova para o setor, e quem responde por ela é avisado.",
        ],
      },
      {
        titulo: "Como anexar documentos a uma transferência aberta",
        passos: [
          "Abra a transferência e vá até “Documentos”. Use “Anexar” para mandar do computador ou “Dos Arquivos” para copiar o que já está nas pastas da empresa.",
          "Quem pediu e os responsáveis são avisados. Todos que veem a transferência baixam os documentos.",
          "Para tirar um documento, use o “⋯” dele. Tira quem anexou, quem pediu a transferência ou o administrador.",
          "O contrato de prestação de serviço leva o selo “Contrato” e não sai sem outro no lugar. Para trocar, anexe o novo, escolha “Marcar como contrato” no “⋯” dele e depois tire o antigo.",
        ],
      },
      {
        titulo: "Como mudar os modelos de transferência (Controladoria)",
        passos: [
          "Clique em “Modelos”, no alto de Transferências, ou abra a aba “Modelos de transferência” no Painel da Controladoria.",
          "Clique em “Novo modelo” ou em “Editar”. Escolha o nome, os setores que recebem, as tarefas de cada um (uma por linha), as perguntas e se o modelo pede prazo.",
          "Ligue “Exigir o contrato de prestação de serviço” nos modelos em que entra um cliente ou um CNPJ novo.",
          "Para tirar um modelo da lista, escolha “Excluir” no “⋯”. Ele vai para “Modelos excluídos”, no fim da tela, e volta com “Restaurar”.",
          "A mudança vale para as próximas transferências. As já enviadas não mudam.",
        ],
      },
      {
        titulo: "Como comentar numa transferência",
        passos: [
          "Abra a transferência e vá até “Atividade”.",
          "Escreva o comentário. Digite @ e escolha o nome para chamar um colega, que recebe um aviso.",
          "Clique em “Comentar” ou aperte Ctrl+Enter. Quem pediu e os responsáveis dos setores recebem um aviso.",
          "Abaixo da caixa fica o histórico, do mais novo para o mais antigo: quem pediu, começou, finalizou, devolveu, reenviou e comentou. Passe o mouse na hora para ver a data exata.",
        ],
      },
    ],
    dicas: [
      "A transferência fica “Nova” enquanto nenhum setor começou, “Finalizada” quando todos terminaram e “Resolvendo” no meio do caminho. Se algum setor devolveu a parte dele, ela fica “Devolvida” até quem pediu responder.",
      "Abrir transferência é para administradores e gestores de setor. Os botões de cada setor são do gestor daquele setor ou de quem é responsável. Responder uma devolução e editar o assunto, a descrição e a prioridade é de quem pediu, do gestor do setor que pediu e dos administradores.",
      "As tarefas e a instrução de um setor só aparecem para esse setor, para quem abriu a transferência e para os administradores. Marca as tarefas quem cuida da parte: a coordenação do setor e os responsáveis.",
      "Os modelos são da Controladoria: só ela e o administrador criam, editam e excluem. Os outros setores usam. Se um modelo não serve para o seu setor, fale com a Controladoria.",
      "As transferências abertas antes de 17/12/2026 não pedem o contrato de prestação de serviço e seguem como estavam. As de antes de 17/11/2026 não têm tarefas: mostram a instrução escrita.",
      "As transferências abertas antes de 10/11/2026 não têm histórico completo: a Atividade mostra o pedido e as finalizações pelas datas guardadas, com a marca “antes do histórico”.",
    ],
  },

  // ─── Agenda ────────────────────────────────────────────────────────────────
  {
    chave: "geral:agenda",
    titulo: "Agenda",
    caminhos: ["/agenda"],
    resumo:
      "Os prazos dos seus setores (obrigações, guias, atividades, contas, processos, férias e outros) e as suas reuniões: a lista do que vence, o mês inteiro e as grades de dia e de semana.",
    secoes: [
      {
        titulo: "Como navegar pela agenda",
        passos: [
          "Abra o Meu dia e, no “⋯” do alto da tela, clique em “Agenda”. (Se o seu setor trouxe a Agenda de volta ao menu, ela também fica na barra lateral.)",
          "Escolha a visão em “Prazos”, “Dia”, “Semana” ou “Mês”. Da próxima vez, a Agenda abre na última visão que você escolheu.",
          "Use as setas para ir ao período anterior ou ao próximo, e “Hoje” para voltar à data atual. O ícone de calendário ao lado (“Escolher data”) leva direto a uma data.",
          "Clique em um prazo para abrir o item na tela de onde ele vem.",
        ],
      },
      {
        titulo: "Como ver o que vence",
        passos: [
          "Clique em “Prazos”. A lista mostra o que vence de hoje a 30 dias, separado por dia.",
          "No alto aparecem os “Atrasados”: o que venceu nos últimos 30 dias e continua em aberto.",
          "Cada linha mostra de onde o prazo vem (a etiqueta colorida), o que é, a empresa e quem cuida. O selo “atrasada” avisa o que já passou do prazo, e “risco de multa”, a obrigação perto da data legal.",
          "Quando várias iguais vencem no mesmo dia, elas aparecem juntas, como “DCTFWeb · 6 empresas”. Clique em “Ver as 6” para abrir a lista.",
        ],
      },
      {
        titulo: "Como ver o mês",
        passos: [
          "Clique em “Mês”. Cada dia mostra até dois prazos ou reuniões; o “+” diz quantos ainda há.",          "Clique em um dia para ver tudo dele ao lado do calendário. O dia de hoje tem um contorno.",
          "Pelo teclado, as setas andam pelos dias e o dia escolhido abre ao lado.",
        ],
      },
      {
        titulo: "Como escolher de onde vêm os prazos",
        passos: [
          "Clique em “Mostrar”, na barra da agenda. A lista traz as fontes: “Obrigações”, “Guias”, “Tarefas” e as outras que você pode ver.",
          "Clique em uma fonte para tirar ou trazer de volta os prazos daquela fonte. A escolha fica salva para você.",
          "Para voltar ao padrão do seu setor, clique em “Restaurar padrão”, no pé da lista.",
        ],
      },
      {
        titulo: "Como dizer se o setor faz reuniões (coordenador)",
        passos: [
          "Na Agenda, clique em “Agenda do setor”, no alto da tela.",
          "Escolha o setor, se ele usa reuniões e quais fontes a Agenda mostra para quem é dele.",
          "Clique em “Salvar”. Para voltar ao padrão (usa reuniões e mostra todas as fontes), clique em “Restaurar padrão”.",
        ],
      },
      {
        titulo: "Como registrar um compromisso ou uma anotação",
        passos: [
          "Clique em “+ Novo” e em “Registro”. Se você não marca reunião, o “+ Novo” já abre o registro.",
          "Preencha o “Título”, o “Início” e o “Fim” — ou marque “Dia inteiro” e escolha o dia. A “Empresa” e a “Anotação” são opcionais.",
          "Em “Quem vê”, escolha “Público para o setor” (e o setor) para todo o setor ver na agenda, ou “Privado” para só você ver.",
          "Clique em “Registrar”. O registro aparece na Agenda, com a marca “Agenda”, e no Meu dia, em “Prazos da semana”. O privado leva um cadeado.",
          "Para mudar ou apagar, clique no registro. Só quem registrou muda ou apaga.",
        ],
      },
      {
        titulo: "Como agendar uma reunião",
        passos: [
          "Clique em “+ Novo” e em “Reunião”, ou clique em um horário vazio do calendário.",
          "Preencha “Título”, “Início” e “Fim” e escolha o “Provedor”: Google Meet ou Microsoft Teams.",
          "Se quiser, informe a “Empresa”, os “Cliente(s)” e os “Responsáveis” que participam.",
          "Clique em “Agendar”.",
        ],
      },
      {
        titulo: "Como entrar, editar ou excluir uma reunião",
        passos: [
          "Clique na reunião no calendário.",
          "Clique em “Entrar” para abrir a chamada, ou em “Copiar link” para mandar a alguém.",
          "Se foi você quem criou a reunião, clique em “Editar” para mudar título, horário, empresa ou participantes.",
          "Para cancelar uma reunião criada na Agenda, clique em “Excluir” e confirme. Excluir é só do Administrador ou do Super Admin.",
        ],
      },
      {
        titulo: "Como mudar o horário da grade",
        passos: [
          "Nas visões “Dia” e “Semana”, o horário da grade aparece num chip com relógio, ao lado das visões — “7h às 22h”, por exemplo. Clique nele para ir direto à configuração.",
          "Ou clique na sua foto, no alto da tela, e em “Sua conta”.",
          "Em “Agenda”, escolha “Usar o do escritório” ou “Definir o meu”.",
          "Para definir o seu, escolha o “Início” e o “Fim” e clique em “Salvar”. Um fim antes do início termina no dia seguinte — 22:00 às 6:00, por exemplo.",
        ],
      },
    ],
    dicas: [
      "No setor que não faz reuniões, a Agenda abre em “Prazos” e o Meu dia começa sem “Próximas reuniões”. As visões de dia e de semana continuam a um clique.",
      "Cada fonte só aparece para quem abre a tela de onde ela vem: as guias, para quem vê Guias do mês; as obrigações, para quem vê o quadro da atividade.",
      "Os botões que você liga e desliga valem também para “Prazos da semana”, no Meu dia.",
      "O horário padrão do escritório é definido por um administrador, em Configurações › Horário da Agenda.",
      "Quando o horário passa da meia-noite, a madrugada aparece na coluna do dia anterior: uma reunião à 1:00 de terça fica na coluna de segunda. Os prazos continuam no dia do calendário.",
      "Reunião fora do horário exibido não some: a grade avisa quantas ficaram de fora, e elas aparecem na visão de mês.",
      "O administrador também muda a Agenda de cada setor em Configurações › Setores e módulos.",
      "Para agendar, conecte antes a sua conta Google ou Microsoft: a janela de nova reunião traz o link “Configurações → Integrações”.",
      "Se aparecer o aviso de conta expirada, clique em “Reconectar agora”. Sem isso, as reuniões novas ficam sem link.",
      "Só gestores de setor e administradores criam reuniões. Cada pessoa vê as reuniões que criou ou para as quais foi chamada.",
    ],
  },

  // ─── Quadro de tarefas ─────────────────────────────────────────────────────
  // Chamava-se "Espaços" até 14/10/2026 e "Quadros" até 25/11/2026
  // (melhoria-842). A chave fica `geral:espacos`: é o endereço do artigo
  // (`/ajuda/geral:espacos`) e a chave do vídeo 27.
  {
    chave: "geral:espacos",
    titulo: "Quadro de tarefas",
    caminhos: ["/kanban", "/setor"],
    resumo:
      "As tarefas de cada setor, organizadas em espaços e pastas. Dentro de cada tarefa ficam as atividades, para ver em lista ou em kanban, cada uma com situação, responsáveis, prazo e comentários.",
    secoes: [
      {
        titulo: "Como encontrar uma tarefa",
        passos: [
          "Entre no setor e clique em “Quadro de tarefas”, no Geral da barra lateral, logo abaixo de “Cadastros”.",
          "Cada cartão é um espaço, com as tarefas logo abaixo do nome. Clique em uma tarefa para abri-la.",
          "Clique no nome do espaço para ver as “Pastas” e as “Tarefas” que estão nele — as das pastas também, com a pasta de cada uma.",
          "A tarefa abre em “Lista” e “Kanban” conforme o setor: quem coordena escolhe no Quadro de tarefas, em “Configurar”, na aba “Visão”, e vale para todos do setor.",
          "Use a busca e o botão “Filtros” para filtrar por “Responsável”, “Criador”, “Etiqueta”, “Prioridade” e “Prazo”.",
        ],
      },
      {
        titulo: "Como criar espaços, pastas, tarefas e atividades",
        passos: [
          "No Quadro de tarefas, clique em “Novo espaço”. Clique no quadrado com a inicial para escolher a cor e o ícone, dê um “Nome”, escolha a “Permissão padrão” e, se quiser, um modelo em “Usar modelo”. Clique em “Criar espaço”.",
          "Para criar uma lista ou uma pasta sem entrar no espaço, clique em “Criar”, ao lado de “Novo espaço”, escolha “Lista” ou “Pasta”, dê o nome, escolha onde fica e clique em “Criar lista” ou “Criar pasta”.",
          "Dentro do espaço, clique em “Nova pasta” ou “Nova lista”, dê um nome e clique em “Criar”.",
          "Para mudar o nome, a cor, o ícone ou a permissão do espaço, abra o espaço e clique em “Editar espaço”.",
          "Na tarefa, clique em “Editar estágios” para ajustar os estágios das colunas.",
          "Para criar uma atividade completa, clique em “Nova tarefa”, no topo da lista. Escolha a aba — “Tarefa”, “Reunião” ou “Recorrente” —, escreva o nome e preencha a descrição e os botões de situação, responsável, vencimento, prioridade e etiquetas. Em “Campos” ficam a empresa ou o colaborador, a capa e a estimativa. O clipe anexa arquivos.",
          "“Criar tarefa” cria e volta ao quadro; a seta ao lado dele tem “Criar e abrir” e “Criar e fazer outra”. Em “Modelos”, escolha um modelo do setor para preencher a janela, ou salve a tarefa que está preenchendo como modelo (datas e empresa não entram).",
          "Com a Ceci ligada para isso em Administração › IA, “Escrever com a Ceci” escreve um rascunho da descrição a partir do nome. Confira e ajuste antes de criar.",
          "No “Kanban”, “Adicionar atividade”, no pé de cada coluna, abre a mesma janela da “Nova tarefa”, já com a situação daquela coluna.",
          "Para o cadastro rápido, na visão “Lista”, clique em “Adicionar atividade” no grupo do status, digite o nome e aperte Enter.",
          "Para criar a atividade de uma empresa ou de um colaborador, abra o campo de “Adicionar atividade” e clique em “criar para uma empresa ou um colaborador”, embaixo dele; escolha quem é e clique em “Criar atividade”.",
          "Para criar uma subatividade, na visão “Lista”, passe o mouse na atividade e clique no “+” ao lado do nome; digite o nome e aperte Enter. A subatividade também pode ter subatividades, até 5 níveis abaixo da atividade.",
          "A seta à esquerda abre e fecha as subatividades de cada nível, e o número ao lado do nome (como “0/1”) mostra quantas das de baixo já estão concluídas. Com o nível aberto, “Adicionar subatividade” cria mais uma ali.",
        ],
      },
      {
        titulo: "Como trabalhar em uma atividade",
        passos: [
          "Clique no nome da atividade para abri-la. No “Kanban”, você também pode arrastar a atividade para outra coluna.",
          "Em “Situação”, escolha a etapa em que a atividade está.",
          "Em “Responsáveis”, marque quem faz a atividade; em “Participantes”, quem acompanha.",
          "A atividade nova começa com os campos “Vazio”. Preencha “Datas”, “Prioridade” e “Etiquetas”; os outros campos entram por “Adicionar campo”. As seções com conteúdo abrem abertas; as vazias ficam fechadas, com “Adicionar” na linha. Clique no título para recolher ou abrir — o navegador lembra como você deixou cada atividade.",
          "Para pôr uma capa colorida no cartão do “Kanban”, como no Trello, clique em “Capa”, na barra do topo da atividade, e escolha a cor. A cor aparece no topo do cartão e da atividade aberta. “Sem capa” tira a cor. A troca fica no histórico da atividade.",
          "Em “Comentários e atividade”, escreva no campo de comentário, use @ para mencionar alguém e clique em “Comentar”.",
          "Quando terminar, clique em “Concluir”, na barra do topo da atividade. Se ainda houver subatividades abertas, marque “Concluir também as subatividades abertas” para fechar todas juntas, ou desmarque para concluir só esta. Para desfazer, “Reabrir” fica no mesmo lugar; “Copiar link” e “Excluir tarefa” estão no “⋯”.",
        ],
      },
      {
        titulo: "Automáticos e criados pela equipe, no Quadro de tarefas",
        passos: [
          "No Quadro de tarefas, o que o sistema criou sozinho fica em “Automáticos”, no topo, com o selo “Automático”. Embaixo, em “Criados pela equipe”, ficam os espaços que vocês criaram.",
          "O espaço automático pode ser renomeado e mexido à mão, como qualquer outro: colunas, etiquetas, cartões. Ele não se exclui; para parar de receber cartões, desligue a abertura automática.",
          "Os processos societários são o primeiro automático: o espaço “Processos”, com a lista “Processos societários” e uma coluna por situação do processo.",
          "No comentário de qualquer tarefa do quadro, marque “Avisar a diretoria” quando for algo que os sócios precisam saber, como uma intercorrência que mexe no prazo. Embaixo, deixe marcadas só as pessoas que devem receber; começa com todas. O comentário mostra para quem vai. Só os marcados vão para a aba “Para a diretoria”, na Gestão, e para o resumo do dia.",
          "No cartão de processo, o selo “Automático · Processo nº” diz de onde ele veio. A coluna, o responsável, a prioridade e o prazo seguem o processo: arrastar o cartão para outra coluna não vale, e o aviso pede para registrar no processo. Clique em “Abrir processo” para ir até ele.",
        ],
      },
      {
        titulo: "Abertura automática: de onde as tarefas nascem sozinhas",
        passos: [
          "No Quadro de tarefas do setor, clique em “Configurar” e abra a aba “Abertura automática”. O botão aparece para quem coordena o setor.",
          "No alto, escolha o quadro no seletor com busca (dá para buscar pelo nome). Ao lado ficam quantos gatilhos ele tem e “Abrir quadro”. Logo abaixo, as colunas do quadro: clique em “Editar colunas” para mudar o nome, a cor, a ordem ou a quantidade.",
          "Clique em “Novo gatilho”. Em “Quando algo acontece”, escolha o evento (por exemplo, “Chamado chegou ao setor”), a coluna e o responsável, e clique em “Adicionar”. Um quadro pode ter vários gatilhos.",
          "Em “Numa data”, escolha se repete “Todo mês” ou “Toda semana” e o dia: um dia do mês, o 1º ao 19º dia útil ou o último dia útil (na semana, o dia da semana). Em “Fim de semana ou feriado”, diga se adia, antecipa ou mantém. Dê o “Título da tarefa” (“{mês}” vira 12/2026 e “{data}”, 10/12/2026) e, se quiser, um “Modelo de tarefa”, que traz a descrição, a prioridade e as etiquetas. Embaixo aparecem as próximas datas. A tarefa abre no dia, com o dia como prazo, uma por data.",
          "“A Ceci sugere” fica fechado: clique para ver o que o quadro abre à mão todo mês ou toda semana. “Criar gatilho” preenche o “Novo gatilho” com a sugestão; confira e clique em “Adicionar”. Para descrever com suas palavras, “Conversar com a Ceci” abre o chat do canto.",
          "Cada evento vira uma tarefa só, e só o que acontecer depois de ligado o gatilho. O interruptor liga e desliga; desligar não apaga as tarefas já abertas. Excluir fica no “⋯”.",
          "No Societário, “Licença a 30 dias de vencer” e “Certidão a 15 dias de vencer” abrem a tarefa de renovação com o vencimento como prazo. Renovada (com a data nova), a licença ou certidão abre outra tarefa no vencimento seguinte.",
          "“Solicitação do portal chegou ao setor” abre uma tarefa para cada solicitação que o cliente abrir num assunto do setor, com o prazo de resposta como prazo da tarefa.",
          "“Transferência chegou ao setor” abre uma tarefa assim que outro setor manda uma transferência, com a empresa ou a pessoa, a prioridade, o prazo e, na descrição, a instrução e as tarefas do setor. Se a transferência já vem com responsável, a tarefa fica com ele; senão, com o responsável do gatilho. Finalizar ou devolver continua sendo na transferência.",
          "No DP, “Rescisão registrada”, “Férias registradas” e “Afastamento lançado” abrem uma tarefa por lançamento, com a pessoa e a empresa no nome. O motivo do afastamento não vai para a tarefa.",
          "No Recrutamento, “Vaga aberta” e “Candidatura nova numa vaga” abrem uma tarefa por vaga ou por candidato. A de candidatura pode abrir muitas tarefas numa vaga concorrida: ligue num quadro próprio da triagem.",
          "No Fiscal, “SPED parou e precisa de alguém” abre uma tarefa quando a geração do SPED pelo agente para com um aviso, com o aviso na descrição.",
          "“Cliente respondeu a pendência” abre uma tarefa quando o cliente responde, pelo portal, uma pendência do setor — na primeira resposta; as seguintes ficam na conversa da pendência.",
          "No BPO, “Contas a pagar a 3 dias de vencer” abre uma tarefa por empresa e dia de vencimento, com as contas e o total; “Pagamento mandado para aprovação” abre uma por envio ao cliente.",
          "No Comercial, “Lead novo” abre uma tarefa por lead que entrar, com a origem (por exemplo, a ficha do portal).",
          "Embaixo, em “Outras origens do setor”, ficam os processos societários, as solicitações do cliente e as obrigações recorrentes e por regime, uma por linha, com a situação ao lado. Clique na linha para ver o que ela faz e o detalhe.",
          "Abra “Processos societários” para ligar ou desligar a abertura e escolher a “Lista onde o processo vira cartão”. Clique em “Salvar”.",
          "“Transferência recebida vira tarefa” e “Chamado recebido vira tarefa” começam desligadas. Abra a linha, ligue, escolha a “Lista onde a tarefa nasce” e clique em “Salvar”. Daí em diante, cada transferência (ou chamado) que chegar ao setor vira uma tarefa, com o responsável, o prazo e o link de volta; a tela da transferência e a do chamado mostram o link da tarefa. Finalizar a parte, ou resolver ou cancelar o chamado, conclui a tarefa. Concluir a tarefa no quadro não fecha a transferência nem o chamado. Uma origem nunca vira duas tarefas, nem com o gatilho do quadro ligado junto.",
          "Trocar a lista vale para os processos novos; os cartões que já existem ficam onde estão. Desligar não apaga cartão: os que já existem seguem acompanhando os processos.",
          "As outras origens se configuram na tela de cada uma. Use “Configurar os assuntos”, “Ver as obrigações” ou “Ver os modelos” para chegar até ela.",
        ],
      },
    ],
    dicas: [
      "Criar e editar espaços é para o gestor do setor e os administradores. O que os colaboradores fazem em cada espaço é a “Permissão padrão” dele: “Edição total” (criam e editam, e criam pastas), “Editar” (criam e editam, sem pastas), “Comentário” (só comentam) ou “Apenas exibição” (só veem).",
      "Excluir atividade, subatividade, comentário, item do checklist, coluna, espaço, pasta ou tarefa é só do Administrador ou do Super Admin, e não pode ser desfeito. Excluir uma atividade leva junto as subatividades de todos os níveis abaixo dela; a confirmação diz quantas são. Quem escreveu um comentário corrige pelo “Editar”.",
      "Hora apontada errada se corrige na atividade, em “Horas apontadas”: clique no lápis do lançamento.",
      "As tags que aparecem em “Etiquetas” se cadastram no Quadro de tarefas do setor, em “Configurar”, na aba “Tags”. O botão aparece para quem coordena o setor; excluir uma tag é só do Administrador.",
      "Cada tarefa tem um código curto, TAR e o número (TAR-77), no alto da tarefa aberta. Digite o código na busca (Ctrl+K) para abrir a tarefa no quadro dela.",
      "A tela “Todas as tarefas” reúne num lugar só as tarefas de todos os seus setores. Para chegar nela, clique em “Todas as tarefas”, no topo do Meu dia.",
    ],
  },

  // ─── Arquivos ──────────────────────────────────────────────────────────────
  {
    chave: "arquivos",
    titulo: "Arquivos",
    caminhos: ["/arquivos"],
    resumo:
      "As pastas de cada empresa e as do escritório. Cada empresa já nasce com as pastas do modelo e com “Enviados pelo cliente”, onde cai o que o cliente manda pelo portal. Pasta compartilhada aparece no portal do cliente, com tudo que está dentro.",
    secoes: [
      {
        titulo: "Como achar as pastas de uma empresa",
        passos: [
          "Na barra lateral, clique em “Arquivos”. Digite na caixa o nome ou o CNPJ da empresa: a lista mostra só as empresas que batem, na hora. Clique na empresa para abrir as pastas dela. Pela ficha da empresa, a aba “Arquivos” mostra as mesmas pastas.",
          "A lista mostra, de cada empresa, o CNPJ, quando chegou o último arquivo (“Hoje, 09:42”, “Ontem”) e quantos arquivos ela tem. A marca “envios novos” é o que o cliente mandou e ninguém da equipe abriu ainda: a empresa vem no topo, e o clique abre direto em “Enviados pelo cliente”.",
          "Clique no nome de uma coluna para pôr a lista nessa ordem, como no Explorador do Windows; a seta mostra a coluna e o sentido. Clique de novo para inverter. O Connect guarda a ordem que você escolheu: amanhã a lista abre igual. No celular, use o botão “Ordenar”, que tem também “Ordem de sempre”.",
          "Clique na linha de uma pasta para abrir. Para sair dela, use “Subir”, na barra em cima da lista, ou clique em qualquer nome do caminho ao lado. Embaixo do caminho ficam as pastas da empresa (Fiscal, Contábil, Enviados pelo cliente…): um clique troca de pasta sem voltar ao começo. As outras ficam em “Mais”.",
          "“Data de modificação” é a data do arquivo no computador ou na pasta de rede de onde ele veio. Quem mandou e quando aparece ao passar o mouse em “Enviado por”. Ao passar o mouse na linha do arquivo aparecem “Baixar” e o “⋯”.",
          "Para achar um arquivo sem saber a empresa, clique em “Procurar arquivo em todas as empresas”, ao lado da caixa. Escreva parte do nome, escolha a pasta (Fiscal, Guias, Certidões…) ou o período em “Chegou” e clique em “Procurar”. Pode levar alguns segundos. Clique no nome de uma coluna do resultado para reordenar.",
          "Dentro de uma empresa, a busca no topo olha o nome dos arquivos em todas as pastas dela.",
          "Para espiar o que tem numa pasta sem sair da lista, clique na setinha ▸ ao lado dela: as subpastas e os arquivos aparecem logo embaixo, recuados. Clique de novo (▾) para fechar, ou em “Recolher tudo”. Pelo teclado: → abre, ← fecha ou sobe para a pasta de cima, ↑ e ↓ andam. O Connect lembra o que estava aberto enquanto a aba do navegador estiver aberta.",
          "Para ver as fotos e os PDFs como cartões com a miniatura, troque de “Detalhes” para “Grade”, no canto direito da barra da lista. Na grade, “P”, “M” e “G” mudam o tamanho das miniaturas e “Ordenar” muda a ordem. O Connect lembra o modo de cada pasta para você: “Enviados pelo cliente” pode ficar em grade e o Fiscal continuar na lista. Numa pasta cheia de fotos e PDFs, aparece a sugestão “Ver em grade”, que você pode fechar.",
          "Clique num arquivo para ver a prévia ao lado da lista, sem sair da pasta: o PDF ou a foto, quem mandou, o tamanho e a data, com “Baixar” e “Abrir em nova aba”. As setas ← e → do teclado passam para o arquivo anterior e o seguinte; Esc fecha. Para abrir direto numa aba nova, clique com o Ctrl apertado.",
          "No início dos Arquivos, “Fixadas” e “Abertas por você” levam direto às pastas do seu dia a dia. Para fixar, clique no “⋯” da pasta e em “Fixar no início”; numa empresa, use “Fixar no início” ao lado da “Ficha da empresa”. As abertas entram sozinhas, as últimas oito. Cada pessoa vê só as suas.",
        ],
      },
      {
        titulo: "Como enviar arquivos e organizar",
        passos: [
          "Abra a pasta e clique em “Enviar arquivos”. Arraste os arquivos ou clique para escolher, e depois em “Enviar”. O tamanho máximo de cada arquivo aparece na área de envio: 100 MB, ou 10 MB no escritório que guarda os arquivos no próprio servidor.",
          "Também dá para arrastar os arquivos do computador direto para a lista: soltos na lista, vão para a pasta aberta; soltos em cima de uma pasta, vão para ela. Uma faixa em cima da lista diz para onde vão e se o cliente vê a pasta. O envio começa na hora.",
          "Para mudar algo de pasta, arraste a linha (ou a seleção) e solte em cima da pasta de destino. Se foi sem querer, clique em “Desfazer”, na faixa verde acima da lista.",
          "Entram PDF, imagem, XML, Word, Excel (também com macro, .xlsm), PowerPoint, RTF, ZIP, texto (TXT, CSV, OFX, SPED, retorno do banco) e os arquivos dos programas da Receita (.REC, .DEC, .DBK). Só PDF e imagem abrem na tela; os outros são baixados, e nada roda dentro do Connect.",
          "Para criar uma pasta, clique em “Nova pasta”. Em “Quem vê”, escolha um ou mais setores quando a pasta for só deles: quem é de um dos setores escolhidos vê a pasta e tudo que estiver dentro. Em branco, todos que veem a empresa.",
          "Para trocar quem vê uma pasta, use “Compartilhar” no “⋯” dela.",
          "No “⋯” de cada pasta ou arquivo, use “Renomear”, “Mover” ou “Mandar para a lixeira”. As pastas do modelo e “Enviados pelo cliente” não têm essas opções.",
          "O que vai para a lixeira fica 30 dias em “Lixeira”, no “⋯” do início dos Arquivos, e dá para restaurar: volta ao lugar de onde saiu. Depois disso some de vez.",
        ],
      },
      {
        titulo: "Como mover ou mandar para a lixeira vários arquivos de uma vez",
        passos: [
          "Abra a pasta e marque a caixa de cada pasta ou arquivo, ou a do cabeçalho da lista, para marcar tudo da página. Com a setinha ▸ aberta, dá para marcar arquivos de pastas diferentes de uma vez: a barra diz de quantas pastas eles vêm, e fechar a pasta não desmarca o que está dentro.",
          "A barra de cima da lista vira a barra da seleção. Clique em “Baixar (.zip)” para levar o que marcou num zip, em “Mover” e escolha a pasta, ou em “Mandar para a lixeira”. Só aparecem as pastas em que você pode mexer, da mesma empresa. “Renomear pelo padrão” e a lixeira valem só para arquivos; as pastas do modelo não mudam de lugar.",
          "Confira a prévia. O arquivo que não pode ir aparece primeiro, com o motivo, e fica como está: por exemplo, quando já existe outro com o mesmo nome na pasta de destino. Se o cliente passar a ver os arquivos, ou deixar de ver, a prévia avisa.",
          "Confirme no botão, que diz quantos arquivos mudam.",
          "Para voltar atrás, clique em “Desfazer”, na faixa verde acima da lista. Ela fica ali até você fechar, fazer outra ação em lote ou sair da tela. Depois disso, o que foi para a lixeira ainda pode ser restaurado por 30 dias.",
          "Em “Renomear pelo padrão”, o Connect lê até 25 notas por vez e monta o nome pelo mesmo padrão das regras automáticas.",
        ],
      },
      {
        titulo: "Como compartilhar uma pasta só com alguns setores",
        passos: [
          "Clique no “⋯” da pasta, na linha dela ou com ela aberta, e em “Compartilhar”.",
          "Em “Na equipe”, escolha “Só alguns setores”, marque os setores e clique em “Salvar”. Quem é de um deles vê a pasta e tudo que está dentro; os outros não a encontram. Para abrir de novo, escolha “Toda a equipe”.",
          "Você pode incluir qualquer setor, e um setor em que você trabalha precisa continuar na lista. Tirar um setor, só quem é dele ou o administrador.",
          "Se a janela avisar que um setor não vê uma pasta de cima, compartilhe a de cima com ele também: sem isso, ele não chega na de dentro.",
          "Nas pastas do modelo, como “Fiscal” e “Contábil”, só o administrador muda os setores. A mudança vale para aquela empresa e continua valendo se o modelo mudar depois.",
        ],
      },
      {
        titulo: "Como compartilhar uma pasta com o cliente",
        passos: [
          "Clique no “⋯” da pasta e em “Compartilhar”. Marque “O cliente também vê, no portal” e clique em “Salvar”. Para tirar do portal, desmarque.",
          "O cliente vê a pasta e tudo que está dentro dela, e baixa os arquivos. Ele não muda nem apaga nada.",
          "Para avisar, marque “Avisar o cliente agora” na mesma janela e clique em “Salvar e avisar”: vai um e-mail para quem tem acesso ao portal da empresa e um aviso no celular de quem ativou.",
          "Na linha de cada arquivo de uma pasta compartilhada aparece se o cliente abriu, quantas vezes e quando foi a última.",
        ],
      },
      {
        titulo: "O que acontece quando o cliente envia",
        passos: [
          "O cliente manda pelo portal, em “Arquivos” → “Enviar arquivos”. Tudo vai para “Enviados pelo cliente” da empresa.",
          "Os responsáveis da empresa em cada setor são avisados no sino. Sem responsável, o aviso vai para o setor que cuida dos Arquivos.",
          "Clique no aviso para abrir “Enviados pelo cliente” e mova cada arquivo para a pasta certa.",
        ],
      },
      {
        titulo: "Como ver os anexos que já estão no Connect",
        passos: [
          "Nas pastas de uma empresa, abra “Do Connect”. Ali estão os anexos das solicitações, pendências, processos do Societário, envios ao cliente, transferências, tarefas do quadro, contas a pagar e a receber e os documentos da ficha, por origem.",
          "Cada grupo começa fechado; clique para abrir. O nome baixa o arquivo, e a linha de baixo leva à solicitação, à pendência ou ao processo de onde ele veio.",
          "Para organizar, use “Guardar numa pasta” no “⋯”: uma cópia vai para a pasta escolhida, e o anexo continua onde estava.",
        ],
      },
      {
        titulo: "Como guardar um anexo nos Arquivos ao mesmo tempo",
        passos: [
          "Ao abrir uma pendência, mandar documento num processo ou criar um envio ao cliente, escolha a pasta em “Guardar também em Arquivos”. Ao responder uma solicitação ou uma pendência, use a lista “Não guardar em Arquivos”, ao lado do anexo, e escolha a pasta.",
          "O anexo segue no módulo como sempre, e uma cópia vai para a pasta da empresa.",
        ],
      },
      {
        titulo: "Como ligar a regra automática de uma pasta",
        passos: [
          "Abra a pasta, clique no “⋯” ao lado de “Enviar arquivos” e escolha “Regras desta pasta”. Configura quem coordena um dos setores da pasta; em pasta sem setor, quem coordena qualquer setor. Na pasta do escritório sem setor, quem coordena a Controladoria.",
          "Escolha o que a regra faz e clique em “Continuar”. “Renomear e organizar” troca o nome das notas ou separa os XMLs por empresa e mês. “Converter” cria um arquivo novo ao lado: o PDF de um XML, o TXT do Domínio ou a planilha do Omie. “Ler e tirar os dados” renomeia notas recebidas, contratos, folhas e recibos e guarda o que leu.",
          "Ajuste o que aparecer: o padrão do nome, a subpasta de destino, se vale para as subpastas. Use “Ver prévia” para ver como ficariam os arquivos mais novos da pasta, sem mudar nada.",
          "Clique em “Salvar regra”. Para parar, desligue “Regra ligada” e salve de novo: a regra fica guardada.",
          "A regra lê o que chega pela tela, pelo portal, pela API e pela pasta de rede, em até um minuto. O que os módulos do Connect guardam sozinhos, e o que a própria regra cria, não passa pela regra.",
          "O que der errado fica onde chegou, com o selo “Precisa de revisão” e o motivo. O mesmo arquivo, ou a mesma nota, enviado de novo fica com o selo “Duplicado”; o XML e o PDF da mesma nota não contam como repetidos. Nada é apagado. Depois de acertar, use “Tentar de novo na regra” no “⋯” do arquivo.",
          "Para receber um cartão quando um envio precisar de revisão, deixe ligado “Abrir cartão quando precisar de revisão” e escolha o “Setor do quadro”. No quadro desse setor, ligue o gatilho “Arquivo precisa de revisão (regra da pasta)”, na Abertura automática.",
          "O histórico de cada envio fica na mesma janela, em “Histórico”.",
        ],
      },
      {
        titulo: "Como ver todas as regras das pastas",
        passos: [
          "Abra “Regras das pastas”, em Arquivos. A tabela mostra as regras das pastas que você vê: a empresa, a pasta, o que a regra faz, o último arquivo lido e quantos estão para revisar. As que têm arquivo parado vêm primeiro.",
          "Procure pela empresa, pela pasta ou pelo que a regra faz. Em “Filtros”, escolha só as que têm arquivo para revisar, ou as desligadas.",
          "Clique em “Abrir regra” para mudar a regra ou ver o histórico.",
          "Para criar, clique em “Nova regra”, escolha a empresa (ou as pastas do escritório), abra a pasta onde os arquivos chegam e clique em “Usar”.",
        ],
      },
      {
        titulo: "Como baixar a planilha do que a regra leu",
        passos: [
          "Vale para as regras de notas, contratos, folha de pagamento e recibos de autônomo. Abra a regra e clique em “Baixar planilha do que a regra leu”.",
          "Vem uma linha por nota ou contrato; na folha, uma por funcionário; nos recibos, uma por recibo. Só entra o arquivo que ficou pronto e ainda está nos Arquivos.",
          "Nas notas recebidas, as retenções (PIS, COFINS, CSLL, IRRF e INSS) vêm zeradas: confira na nota antes de lançar.",
        ],
      },
      {
        titulo: "Quando a regra usa IA",
        passos: [
          "“Notas recebidas de fornecedores” e “Contratos” têm o selo “Usa IA”: o documento é enviado à IA que o escritório configurou. Um administrador precisa ligar as duas leituras em Configurações › Inteligência artificial.",
          "Cada regra tem um teto por mês. No teto, ela para de ler, e o que chegar fica para revisão até o mês virar ou alguém aumentar o teto.",
          "O Connect confere com o PDF o que a IA leu. Se o número, o valor ou o nome não aparecem no documento, o arquivo fica para revisão. No PDF escaneado não há com o que conferir: confira você.",
        ],
      },
      {
        titulo: "Como pôr vencimento num documento",
        passos: [
          "No “⋯” do arquivo, clique em “Vencimento”, escolha a data e salve.",
          "A linha do arquivo mostra quando vence; a 30 dias, o selo fica amarelo, e vencido, vermelho.",
          "Quem cuida da empresa é avisado 30 e 7 dias antes, no dia e quando vence. Em pasta de setor, o aviso vai para quem vê a pasta.",
        ],
      },
    ],
    dicas: [
      "Com os Arquivos ligados, a aba “Documentos” da ficha da empresa dá lugar à aba “Arquivos”. Os documentos que estavam lá aparecem em “Do Connect”, e os vencimentos deles continuam avisando.",
      "As “Pastas do escritório” são os arquivos da casa, fora das empresas: não aparecem no portal do cliente.",
      // Vieram do artigo de Configurações com a tela, em 02/12/2026 (MEL-945).
      "Modelo de pastas (no “⋯” do início dos Arquivos, para Administrador e Super Admin): são as pastas que toda empresa ganha nos Arquivos. Mudar o nome vale na hora para todas, e mudar os setores, para as que ainda seguem o modelo; pasta nova chega a cada empresa na próxima vez que alguém abrir os Arquivos dela. Além delas, toda empresa tem “Enviados pelo cliente”, e desligar uma pasta do modelo não tira a pasta de quem já tem.",
      "“Nasce compartilhada com o cliente”, no modelo de pastas, vale para as empresas que ganharem a pasta daqui em diante; em cada empresa a equipe pode mudar.",
      "Pasta de rede (no “⋯” do início dos Arquivos, para Administrador e Super Admin): o robô do escritório traz para os Arquivos o que a equipe põe na pasta da empresa na rede, nas pastas do modelo (no formato “CNPJ - Nome/Fiscal/2026/arquivo.pdf”). Só entra o que é das empresas ligadas ali: no interruptor de cada uma, ou em “Ligar empresas”, que aceita a busca, a escolha de várias e “Todas as ativas”, e pede confirmação.",
    ],
  },

  // ─── Solicitações dos clientes ────────────────────────────────────────────
  {
    chave: "portal_solicitacoes",
    titulo: "Solicitações",
    caminhos: ["/solicitacoes"],
    resumo:
      "A fila do que os clientes pedem pelo portal — documento, alteração ou qualquer outro assunto —, com o setor que atende, o responsável e o prazo de resposta prometido ao cliente. Na aba “Envios”, os documentos que o escritório manda a uma empresa, com a prova de leitura e o aceite.",
    secoes: [
      {
        titulo: "Como acompanhar a fila",
        passos: [
          "Na barra lateral, abra o grupo “Atendimento” e escolha “Solicitações”. A aba “Recebidas” mostra as que estão em aberto.",
          "Use os cartões “Novas”, “Minhas”, “Resposta atrasada” e “Aguardando cliente” para abrir cada recorte.",
          "Clique em “Filtros” para escolher a “Situação”, o “Setor”, a “Empresa” ou só as com resposta atrasada.",
          "Em cada linha, confira a data em “Resposta até” e o selo do prazo: “No prazo”, “Responder hoje” ou “Resposta atrasada”.",
          "Clique no número e no assunto da solicitação para abri-la.",
        ],
      },
      {
        titulo: "Como assumir ou encaminhar uma solicitação",
        passos: [
          "Abra a solicitação e leia o pedido e os anexos do cliente.",
          "Clique em “Assumir” para ficar como responsável.",
          "Se o assunto for de outro setor, clique em “Encaminhar”, escolha o “Setor”, explique o “Motivo” e clique em “Encaminhar”.",
        ],
      },
      {
        titulo: "Como responder ao cliente",
        passos: [
          "No fim da solicitação, escreva a “Mensagem” e, se precisar, inclua “Anexos”.",
          "Em “Depois de enviar”, escolha “Continua com a equipe”, “Aguardando o cliente” ou “Concluída”.",
          "Para falar só com a equipe, marque “Nota interna — o cliente não vê”.",
          "Clique em “Enviar”. O cliente recebe um e-mail avisando que há resposta, e o texto fica no portal.",
        ],
      },
      {
        titulo: "Como concluir, cancelar ou reabrir",
        passos: [
          "Clique em “Concluir” quando o pedido estiver resolvido e confirme. O cliente é avisado por e-mail.",
          "Use “Cancelar” só para pedido repetido ou aberto por engano, e explique o motivo numa resposta antes.",
          "Para retomar uma solicitação encerrada, clique em “Reabrir”: ela volta para a fila, em andamento.",
        ],
      },
      {
        titulo: "Como mandar um documento ao cliente",
        passos: [
          "Abra a aba “Envios” e clique em “Novo envio”. Pela ficha da empresa, “RH & operação” → “Envios ao cliente” abre a aba já filtrada nela.",
          "Escolha a “Empresa”, escreva o “Título” e o “Conteúdo” e, se precisar, anexe o arquivo. Marque “Pedir o aceite eletrônico do cliente” quando ele precisar concordar.",
          "Clique em “Salvar”. O envio fica como rascunho, e só você e a equipe o veem.",
          "Clique em “Publicar” e confirme. O documento aparece no portal do cliente, em “Documentos do escritório”, e quem pede aceite entra no “O que precisa de você” do Início dele.",
          "Se a empresa tem contato com “Recebe guias” (Cadastros → “Contatos”), use “Publicar e enviar”: o e-mail sai na hora para ele. “Só publicar” deixa apenas no portal.",
          "Para mandar depois, ou a outras pessoas, use “Enviar por e-mail”, que já traz os contatos da empresa: cada endereço recebe um link próprio para o documento, com a mesma prova de leitura e aceite do portal.",
          "Na ficha do envio, “Prova de recebimento” mostra cada abertura e download do anexo, pelo portal ou pelo link do e-mail, com data, hora e IP, e o aceite com o nome de quem aceitou.",
        ],
      },
      {
        titulo: "Como mandar um comunicado a vários clientes",
        passos: [
          "Abra a aba “Comunicados” e clique em “Novo comunicado”.",
          "Escolha o “Setor que comunica” (o cliente vê de qual setor veio), escreva o “Título”, que vai no assunto do e-mail, e o “Texto”, que fica inteiro no portal.",
          "Em “Para quem”, escolha “Empresas do setor”, “Empresas escolhidas” ou “Todas as empresas”. Na lista das escolhidas, marcar uma matriz marca as filiais dela junto; desmarque a filial que não deve receber.",
          "Clique em “Enviar comunicado” e confirme. Ele sai na hora para o portal das empresas, com um e-mail para cada pessoa com acesso a elas.",
          "Na ficha do comunicado, acompanhe em quantas empresas ele já foi lido.",
        ],
      },
    ],
    dicas: [
      "Na aba “Pedidos” fica o que o escritório pede aos clientes — documento, informação ou confirmação —, de todos os seus setores. O cliente responde pelo portal e é lembrado se o prazo passar.",
      "Cada pessoa vê as solicitações dos seus setores e as que estão com ela. Administradores veem todas.",
      "Envio publicado não se edita mais: o cliente precisa ver sempre o mesmo conteúdo. Para corrigir, crie outro envio.",
      "Os cartões da aba “Envios” abrem o que está parado: rascunhos, enviados que ninguém abriu e os que esperam o aceite.",
      "Os assuntos que o cliente escolhe, com o setor que atende e o prazo de resposta em dias úteis, são cadastrados pelo administrador em “Configurações” → “Portal do cliente” → “Assuntos das solicitações”.",
      "O motivo do encaminhamento e as notas internas nunca aparecem para o cliente.",
    ],
  },

  // ─── Avaliação da equipe (era "Conversas") ──────────────────────────────────
  // A tela Conversas saiu do menu da Controladoria em 04/12/2026 (MEL-1060): a
  // avaliação é o bloco "Avaliação da equipe" de Atendimento › Métricas, e
  // /conversas leva para lá. A chave segue a do módulo.
  {
    chave: "controladoria_conversas",
    titulo: "Avaliação da equipe",
    caminhos: ["/conversas", "/atendimento/metricas"],
    resumo:
      "A nota de cada atendente nas conversas do WhatsApp do escritório, em Atendimento › Métricas: escrita, dada pela IA, e tempo de resposta.",
    secoes: [
      {
        titulo: "Como ver a avaliação dos atendentes",
        passos: [
          "No Atendimento, clique em “Métricas” e desça até “Avaliação da equipe”.",
          "Confira os números de “Tratativa” (de quando a conversa chega ao setor até o encerramento — o trabalho do setor) e de “Triagem” (da chegada até o encaminhamento — o trabalho da triagem): atendimentos avaliados, nota média, escrita média e SLA médio.",
          "Clique no cartão de um atendente e escolha um atendimento da lista para ler a “Justificativa da IA”.",
          "Clique em “Abrir no Atendimento” para ler a conversa inteira.",
          "Em “Resumo geral”, clique em “Gerar resumo” para juntar os pontos que se repetem nas avaliações daquele atendente.",
        ],
      },
    ],
    dicas: [
      "A nota vai de 0 a 100 (escrita até 50 e SLA até 50) e sai sozinha quando o atendimento é encerrado, sempre que o Atendimento está ligado. Atendimento encerrado antes de a avaliação passar para o Atendimento não tem nota.",
      "A nota é de quem escreveu por último ao cliente em cada trecho. Mensagens automáticas e notas internas não contam.",
      "As Métricas abrem para a triagem e para quem foi escolhido para ver todos os atendimentos. A avaliação não segue o período escolhido: são as notas mais recentes.",
      "Gerar o resumo do atendente é para quem administra o escritório; tirar um atendimento da avaliação (um atendimento de teste, por exemplo), só para o Super Admin.",
    ],
  },

  // ─── Certificados digitais ─────────────────────────────────────────────────
  {
    chave: "tech_certificados",
    titulo: "Certificados digitais",
    caminhos: ["/certificados"],
    resumo:
      "Quando vence cada certificado digital A1 dos clientes, onde ele é usado, o que para se ele vencer e em qual entrada do cofre está a senha. O arquivo e a senha não ficam no Connect: ficam na pasta de rede e no cofre.",
    secoes: [
      {
        titulo: "Como ver o que precisa ser renovado",
        passos: [
          "Entre no setor e abra “Certificados digitais” na barra lateral.",
          "Confira os cartões “Vencidos”, “Vencem em 30 dias”, “Vencem em 60 dias” e “Sem empresa no Connect”. Clique em um para abrir a lista.",
          "A lista abre em “Todos em uso”, 50 por página. Para ver só o que precisa de atenção, clique no cartão “A renovar”: os vencidos e os que vencem nos próximos 60 dias.",
          "Para os outros recortes, clique em “Filtros” e escolha em “Situação”: “A renovar”, “Sem empresa no Connect” ou “Substituídos”.",
          "Use a coluna “Entrada do cofre” para achar a senha do certificado no cofre do escritório.",
        ],
      },
      {
        titulo: "Como buscar um certificado",
        passos: [
          "Digite no campo “Buscar por titular, documento ou entrada do cofre…” e aperte Enter.",
          "Para buscar pelo documento, digite pelo menos três números do CNPJ ou do CPF.",
          "Clique no nome do titular para abrir a ficha da empresa, quando ela estiver cadastrada.",
        ],
      },
      {
        titulo: "Como atualizar a lista",
        passos: [
          "Clique em “Importar relatório”.",
          "Escolha o arquivo .csv da conferência dos certificados.",
          "Confira a mensagem com quantos certificados entraram ou foram atualizados. A data da última importação fica no rodapé da lista.",
        ],
      },
    ],
    dicas: [
      "O vencimento é lido de dentro do certificado. Quando o mesmo CNPJ ou CPF ganha um certificado mais novo, o antigo vira “Substituído” e para de avisar.",
      "O setor recebe avisos 60, 30, 15 e 7 dias antes do vencimento e no próprio dia, dizendo o que para.",
      "Onde o certificado é usado: o ícone de atividade é uso registrado pelo Connect (robô do Societário e Integra Contador), que aparece sozinho e sai da lista depois de 90 dias parado; o lápis é uso marcado à mão por quem coordena, em “Editar”, para o que o Connect não vê sozinho.",
      "O uso é do CNPJ ou CPF: o certificado que vier na renovação herda os usos do anterior.",
      "O botão “Importar relatório” aparece para quem é do setor e para os administradores.",
    ],
  },

  // ─── Leads (Comercial, 05/10/2026) ─────────────────────────────────────────
  {
    chave: "comercial_leads",
    titulo: "Leads",
    caminhos: ["/leads"],
    resumo:
      "Quem quer ser cliente do escritório. Hoje os leads chegam pela ficha “Quero ser cliente” do login do portal, e o setor é avisado no sino.",
    secoes: [
      {
        titulo: "Como ver os leads que chegaram",
        passos: [
          "Entre no setor e abra “Leads” na barra lateral — ou clique no aviso “Novo lead” do sino, que abre o lead direto.",
          "A lista abre nos leads em aberto: os novos e os que estão em contato.",
          "Para ver os outros, clique em “Filtros” e escolha em “Situação”: “Viraram cliente”, “Descartados” ou “Todos”. Em “Responsável”, “Comigo” mostra só os seus.",
          "Clique na linha para abrir o lead.",
        ],
      },
      {
        titulo: "Como acompanhar um lead",
        passos: [
          "No lead, confira o contato: o e-mail abre o programa de e-mail, e “abrir no WhatsApp” abre a conversa com o número informado.",
          "Em “Acompanhamento”, escolha o responsável e mude a situação para “Em contato” quando falar com a pessoa.",
          "Escreva em “Observações” o que foi conversado e o que ficou combinado. Só a equipe vê.",
          "Clique em “Salvar”. Quando a pessoa fechar, mude para “Virou cliente”; quando não houver negócio, para “Descartado”.",
        ],
      },
      {
        titulo: "Como apagar os dados de um lead",
        passos: [
          "Use só quando a pessoa pedir para apagar os dados dela. Para tirar da fila, basta mudar a situação para “Descartado”.",
          "No lead, clique em “Excluir” e confirme em “Excluir de vez”. O lead e os avisos do sino sobre ele somem e não voltam.",
        ],
      },
    ],
    dicas: [
      "Quando chega um lead, todo mundo do setor é avisado no sino. Se o setor não tem ninguém, os administradores do escritório é que são avisados.",
      "Mudar a situação, o responsável e as observações fica na auditoria do escritório.",
      "“Excluir” aparece só para o Administrador e o Super Admin.",
    ],
  },

  // ─── Painel de Gestão ──────────────────────────────────────────────────────
  {
    chave: "gestao_painel",
    titulo: "Painel de Gestão",
    caminhos: ["/gestao"],
    resumo:
      "Todos os setores num lugar: o que começou, o que anda, o que parou e o que terminou, a carga de cada pessoa, os alertas de item parado e de prazo e as horas apontadas.",
    secoes: [
      {
        titulo: "Como ler o painel",
        passos: [
          "Entre no setor e abra “Painel de Gestão” na barra lateral. A aba “Painel” vem aberta.",
          "Para olhar um setor só, clique em “Filtros” e escolha o “Setor”.",
          "Confira os totais: “Iniciados”, “Em andamento”, “Paralisados”, “Concluídos (30 dias)” e “Sem responsável”.",
          "Em “Precisam de atenção”, veja os itens parados ou com prazo vencendo. Clique em “Ver todos” para a lista completa.",
          "Em “O ciclo do trabalho”, clique em qualquer item para abri-lo.",
        ],
      },
      {
        titulo: "Como trocar o responsável de um item",
        passos: [
          "Em “Precisam de atenção” ou na aba “Alertas”, ache o processo ou o card.",
          "No seletor de responsável, à direita do item, escolha a pessoa do setor.",
          "Para achar o que está sem dono, use a lista “Sem responsável” da aba “Coordenadores”.",
        ],
      },
      {
        titulo: "Como ajustar os alertas de cada setor",
        passos: [
          "Clique na aba “Alertas”.",
          "Em “Limites por setor”, preencha “Dias para parado” e “Aviso de prazo (dias)” na linha do setor.",
          "Clique em “Salvar” na mesma linha. Campo vazio usa o padrão.",
        ],
      },
      {
        titulo: "Como ver a carga das pessoas e as horas",
        passos: [
          "Na aba “Coordenadores”, veja quantos itens cada pessoa tem em aberto, por tipo, parados e com prazo vencido.",
          "Clique no nome da pessoa para ver os itens dela.",
          "Na aba “Horas de operação”, clique em “Filtros” para escolher “Setor”, “Período” e “Pessoa”.",
          "Veja as horas “Por setor” e “Por pessoa”, e clique em “Exportar CSV” para baixar os apontamentos.",
        ],
      },
      {
        titulo: "Para a diretoria: os comentários marcados para os sócios",
        passos: [
          "Na aba “Para a diretoria”, veja os comentários das tarefas do quadro marcados “Avisar a diretoria”, por tarefa ou processo, nos últimos 30 dias, com o nome de quem foi escolhido para receber. “Novo” é o que ainda não chegou a todos eles.",
          "Clique em “Abrir” para ir à tarefa ou ao processo, ou em “Ver no cartão” para ler o comentário no Quadro.",
          "Em “Prévia do resumo de hoje”, veja tudo o que é novo. Cada pessoa recebe só os comentários marcados para ela.",
          "O administrador escolhe em “Quem recebe” as pessoas que podem receber o resumo do dia; são elas que aparecem para marcar no comentário. O resumo sai por e-mail em dia útil, a partir das 17h, pelo e-mail do escritório; dia sem comentário marcado não manda nada.",
        ],
      },
    ],
    dicas: [
      "Administradores e quem é do setor Gestão veem todos os setores. O gestor de um setor vê só os setores que coordena.",
      "Só o gestor do setor ou o administrador muda os limites de alerta daquele setor.",
      "As horas entram pelo cronômetro ou pelo lançamento manual, no card e no processo. Para corrigir um lançamento, clique no lápis ao lado dele.",
      "Em “Limites por setor”, o campo vazio mostra o padrão. Processo esperando o órgão só conta como parado depois de 30 dias, e tarefa que ainda não começou só avisa pelo prazo.",
      "“Sem responsável”, na aba “Coordenadores”, lista o que está em aberto sem ninguém designado: os alertas desses itens vão para a coordenação do setor.",
      "Na aba “Produtividade”, entregue é o item concluído no período em que a pessoa responde (com dois responsáveis, conta para os dois), e no prazo é o que terminou até o dia do prazo, entre os que tinham prazo. As horas pelo cronômetro são as do relógio do Connect; o resto foi lançado à mão. Setores não se comparam: cada um entrega coisas diferentes.",
    ],
  },

  // ─── Cargos e Salários ─────────────────────────────────────────────────────
  {
    chave: "gestao_cargos_salarios",
    titulo: "Cargos e salários",
    caminhos: ["/cargos-salarios"],
    resumo:
      "A matriz de cargos de todas as empresas, agrupada por família e nível de senioridade, com as faixas salariais e os pontos da estrutura que precisam de correção.",
    secoes: [
      {
        titulo: "Como ler a matriz",
        passos: [
          "Entre no setor e abra “Cargos e salários” na barra lateral.",
          "Cada bloco é uma família de cargos, com a quantidade de cargos e de colaboradores.",
          "Em cada linha, veja o “Nível”, o “Cargo”, a “Empresa”, a “Área”, as “Pessoas” no cargo e a “Faixa salarial”.",
          "Para filtrar a família por nível, empresa ou área, clique em “Filtros”, acima da tabela.",
        ],
      },
      {
        titulo: "Como corrigir os pontos de atenção",
        passos: [
          "Leia o cartão “Pontos de atenção da estrutura”, no topo: degraus invertidos, nomes escritos de formas diferentes e cargos sem família ou nível.",
          "Clique no nome do cargo para abrir a ficha dele.",
          "Preencha “Família de cargos” e “Nível de senioridade” e ajuste a “Faixa salarial”: “Inicial”, “Intermediária” e “Final”.",
          "Clique em “Salvar”.",
        ],
      },
      {
        titulo: "Como cadastrar um cargo novo",
        passos: [
          "Abra a ficha da empresa em “Cadastros” → “Empresas”.",
          "Na aba “RH & operação”, clique em “Cargos”.",
          "Clique em “Novo cargo”, preencha os campos e clique em “Salvar”.",
        ],
      },
    ],
    dicas: [
      "A faixa salarial, na lista e na edição do cargo, e o aviso de degrau invertido só aparecem para quem tem permissão de ver salários.",
      "Degrau invertido é quando um nível mais alto começa com uma faixa menor que a do nível anterior, na mesma família.",
      "A matriz mostra só os cargos ativos.",
    ],
  },

  // ─── Indicadores de RH ─────────────────────────────────────────────────────
  {
    chave: "gestao_indicadores_rh",
    titulo: "Indicadores de RH",
    caminhos: ["/indicadores-rh"],
    resumo:
      "O painel de RH: quatro números no topo (headcount, turnover, absenteísmo e vagas abertas) e um gráfico mês a mês por tema — quadro, férias, horas extras e o funil do recrutamento —, calculados a partir do que é lançado no DP e no Recrutamento.",
    secoes: [
      {
        titulo: "Como ler os indicadores",
        passos: [
          "Entre no setor e abra “Indicadores de RH” na barra lateral.",
          "No topo ficam “Headcount”, “Turnover (12 meses)”, “Absenteísmo (30 dias)” e “Vagas abertas”. Leia a linha abaixo do número: ela diz o que ele conta.",
          "Embaixo, quatro gráficos: “Headcount, admissões e desligamentos”, as férias vencidas e a vencer no fim de cada mês, as “Horas extras por mês” e o “Funil do trimestre”.",
          "Para mudar o período dos gráficos, clique em “Filtros”, acima deles, e escolha “6 meses” ou “12 meses”. O funil é sempre do mês atual e dos dois anteriores.",
          "Passe o mouse sobre um mês para ver os números dele. Clique em “Abrir” no gráfico para ir à tela de onde os números saem.",
        ],
      },
      {
        titulo: "Como abrir os relatórios",
        passos: [
          "Role a tela até “Relatórios”.",
          "Clique em “Férias”, “Treinamentos”, “Pendências” ou “Distorções salariais”.",
          "Cada relatório traz a lista de quem precisa de ação: férias vencidas e a vencer, treinamentos vencidos, pendências em aberto ou salários fora da faixa do cargo.",
          "Férias: os períodos aquisitivos em aberto, por urgência — vencida é passivo consumado; a vencer ainda dá para programar. Treinamentos: a validade sai da data da turma e da validade do treinamento, e a reciclagem vencida vem no topo. Pendências: documento com vencimento, admissão em aberto e exame sem ASO conferido, numa lista só. Distorções salariais: o salário atual contra a faixa do cargo, só de quem está fora dela.",
        ],
      },
      {
        titulo: "Como exportar os indicadores",
        passos: [
          "Clique em “Exportar PDF” para um arquivo de leitura ou impressão.",
          "Clique em “Exportar Excel” para trabalhar os números numa planilha.",
          "Abra o arquivo baixado no seu computador.",
        ],
      },
    ],
    dicas: [
      "Os números vêm do que é lançado no DP e no Recrutamento: se um dado parece errado, corrija na origem.",
      "O relatório “Distorções salariais” e os “Custos” (folha e benefícios) só aparecem para quem tem permissão de ver salários.",
      "O número de férias vencidas fica em vermelho quando há alguma, porque é o que pede ação.",
      "O histórico sai das datas do cadastro (admissão, desligamento, volta das férias): uma data faltando ou errada muda os meses de antes.",
    ],
  },

  // ─── Valora ────────────────────────────────────────────────────────────────
  {
    chave: "gestao_valora",
    titulo: "Valora",
    caminhos: ["/valora"],
    resumo:
      "A precificação de honorários pelo custo real de atender: você simula com o cliente, vê o piso, o alvo e a tabela, salva a proposta e registra se ela foi ganha ou perdida.",
    secoes: [
      {
        titulo: "Como fazer uma simulação",
        passos: [
          "Entre no setor, abra “Valora” na barra lateral e clique em “Nova simulação”.",
          "Em “Cliente”, preencha o “Nome” e o “Regime”, marque os “Setores” que vão atender e, se for o caso, “Empresa sem movimento”.",
          "Preencha “Volumes”, “Operação” e “Situações que dão mais trabalho” com as respostas do cliente.",
          "Acompanhe o “Honorário mensal” ao lado: o alvo, o “Piso”, a “Tabela”, o “Custo”, as “Horas/mês” e a “Implantação (uma vez)”.",
          "Se já tiver um valor combinado, informe o “Preço oferecido (opcional)” e clique em “Salvar proposta”.",
        ],
      },
      {
        titulo: "Como registrar o retorno de uma proposta",
        passos: [
          "Na lista de propostas, clique em “Registrar retorno” na linha do cliente.",
          "Escolha a “Situação”: “Em aberto”, “Ganha” ou “Perdida”.",
          "Informe o “Preço oferecido”, o “Preço do concorrente” e, em “Motivo e observações”, o que o cliente disse.",
          "Se ele fechou, escolha a empresa dele em “Cliente no Connect”: sem ela, a proposta não entra no Diagnóstico da carteira.",
          "Clique em “Salvar”. Os cartões “Ganhas”, “Taxa de fechamento” e “Oferecido ÷ alvo” se atualizam.",
        ],
      },
      {
        titulo: "Como ajustar os parâmetros",
        passos: [
          "No alto da tela, abra o “⋯” e clique em “Parâmetros”.",
          "Em “Custo de cada setor”, informe o “Custo mensal da equipe”, a “Capacidade (h/mês)” e o “Fator” de cada setor.",
          "Em “Preço”, ajuste “Despesas fixas do escritório”, “Custos variáveis”, “Margem alvo”, “Margem mínima” e “Desconto máximo”.",
          "Clique em “Salvar parâmetros”.",
        ],
      },
    ],
    dicas: [
      "“Parâmetros” e “Diagnóstico da carteira” são só para o gestor do setor e os administradores, porque mostram custo de equipe e margem.",
      "O alvo de cada proposta é a foto do dia em que ela foi salva: mudar os parâmetros não reescreve propostas antigas.",
      "Enquanto os custos dos setores não forem informados em “Parâmetros”, o preço da simulação não serve para proposta.",
      "Na simulação, cada resposta do cliente liga uma atividade dos setores, e o honorário sai do tempo que ela custa. O percentual de cada situação que dá mais trabalho é o que o setor disse que ela acrescenta ao tempo dele; os minutos por atividade já vêm ajustados pela capacidade da equipe, e a complexidade entra depois, no total do setor. O “?” de “Piso” e “Tabela” diz o que cada um significa com os parâmetros atuais.",
      "Em “Parâmetros”, o custo mensal da equipe é salários, encargos e benefícios de quem atende cliente. A capacidade, o fator e o tempo de cada atividade vêm dos questionários dos setores e mudam quando eles são refeitos, não por ali; o fator encolhe os tempos declarados até a carteira caber nas horas da equipe.",
      "O “Diagnóstico da carteira” compara o que cada cliente paga com o que custou de verdade, pelas horas apontadas no período. Precisa de proposta ganha ligada a uma empresa (o campo “Cliente no Connect”, em “Registrar retorno”) e de horas apontadas nos cards e processos dela.",
    ],
  },

  // ─── Planejamento tributário ─────────────────────────────────────────────
  {
    chave: "contabil_planejamento",
    titulo: "Planejamento tributário",
    caminhos: ["/planejamento-tributario"],
    resumo:
      "Avaliações que comparam Simples Nacional, Simples híbrido, Lucro Presumido e Lucro Real de 2027 a 2033, com os dados da empresa e as premissas da reforma, e geram um relatório para o cliente.",
    secoes: [
      {
        titulo: "Como começar uma avaliação",
        passos: [
          "No setor Contábil, abra “Planejamento tributário” na barra lateral e clique em “Nova avaliação”.",
          "Escolha “Avaliação rápida”, para começar pelos totais, ou “Avaliação analítica”, para seguir as oito etapas.",
          "Em “Empresa do cadastro”, busque a empresa: nome, CNPJ, regime e UF vêm do cadastro. Para quem ainda não é cliente, use “Prospecto sem cadastro” e digite o nome.",
          "Escolha o “Ano dos dados” e clique em “Criar avaliação”.",
        ],
      },
      {
        titulo: "Como preencher os dados e as premissas",
        passos: [
          "Na aba “Dados”, informe os totais do período. Deixe em branco o que ainda não souber e use “Sem movimento: R$ 0” quando não houver valor.",
          "Para detalhar, clique em “Aprofundar esta avaliação” e siga as etapas: Empresa, Receitas, Operação, Pessoal, Contabilidade, Tributos e Caixa.",
          "Na aba “Premissas”, confira as hipóteses de CBS e IBS, as presunções, os créditos, a folha e as receitas por atividade.",
          "Ainda em “Premissas”, marque a elegibilidade de cada regime e “Utilizar estas premissas na comparação”.",
          "Clique em “Salvar” no topo. Mudar dados ou premissas depois pede para revisar as premissas de novo.",
        ],
      },
      {
        titulo: "Como ler o resultado e entregar o relatório",
        passos: [
          "Na aba “Resultado”, escolha o ano em “Projeção” e compare os quatro cartões; o selo “Menor carga neste cenário” aparece quando os quatro têm dados e as premissas foram revisadas.",
          "Use o gráfico da transição para ver os anos de 2027 a 2033 e baixe a tabela em CSV.",
          "Na aba “Relatório”, preencha o “Responsável” e a “Conclusão e observações”.",
          "Clique em “Imprimir / salvar PDF” para o cliente, ou em “Baixar relatório e memória” para o arquivo com a memória de cálculo.",
        ],
      },
    ],
    dicas: [
      "As alíquotas de CBS e IBS são hipóteses editáveis do estudo, não alíquotas oficiais confirmadas.",
      "Cada vez que você salva, uma versão fica guardada na aba “Histórico”, com uma foto dos dados e das premissas. “Abrir esta versão” carrega os valores antigos como rascunho, e ela só vira a atual quando você salva.",
      "Na avaliação rápida, informe cada valor uma vez: pessoal e impostos têm campos próprios. Na analítica, o Connect organiza os dados em etapas e pede só o que ainda falta.",
      "Marque “Atividade sujeita ao Fator R (III / V)” só nas atividades abrangidas por ele; a FS12 deve incluir os componentes legais da folha e dos encargos.",
      "“Revisei os dados e as premissas deste cenário” é um registro declaratório do responsável, não certificação fiscal. Alterar as premissas tira a marcação.",
      "Avaliações movidas para a lixeira guardam dados e histórico e podem ser restauradas na aba “Lixeira” da lista.",
      "O cálculo é anual: não faz apuração trimestral nem compensação automática de prejuízos, e diferença de carga não é economia garantida.",
    ],
  },

  // ─── Tokens de acesso e IA (05/11/2026) ────────────────────────────────────
  // Sem caminho: os tokens ficam no painel “Conectar IA” do Controle interno
  // (desde 02/12/2026, melhoria-957; antes, em “Sua conta”), e o “?” de lá é o
  // artigo do Controle interno. Chega-se pelo link do painel, pela dica do
  // artigo do Controle interno e pela central.
  {
    chave: "geral:tokens-de-acesso",
    titulo: "Tokens de acesso e IA",
    caminhos: [],
    resumo:
      "Conecte a sua IA (Claude Code, Codex, Cursor) ou um script ao Controle interno: com um token pessoal, ela consulta, registra e atualiza bugs, melhorias e novas funcionalidades em seu nome.",
    secoes: [
      {
        titulo: "Como criar um token",
        passos: [
          "Abra o “Controle interno”, clique em “Configurar”, no alto da tela, e em “Conectar IA”. Abre um painel ao lado.",
          "Dê um “Nome do token” que diga onde ele vai ser usado, como “Claude Code no notebook”.",
          "Em “O que o token pode fazer”, escolha “Consultar e registrar” ou “Só consultar”.",
          "Escolha a “Validade” e clique em “Criar token”.",
          "Copie o token na hora: depois que você clicar em “Concluir” ou sair da tela, ele não aparece de novo.",
        ],
      },
      {
        titulo: "Como conectar a sua IA",
        passos: [
          "Depois de copiar o token, clique em “Próximo: configurar”.",
          "Escolha a ferramenta — “Claude Code”, “Codex”, “Cursor” ou “Script” — e clique em “Copiar”. O texto já vem com o endereço do Connect e o seu token.",
          "No Claude Code, cole e rode o comando no terminal. No Codex, cole no arquivo “config.toml” da pasta “.codex”; no Cursor, no arquivo “mcp.json” da pasta “.cursor”. O painel diz onde fica cada um.",
          "Abra uma sessão nova da ferramenta e peça, por exemplo: “registre um bug no Controle interno: a busca de empresas não acha pelo CNPJ”.",
          "Quando terminar, clique em “Concluir”.",
        ],
      },
      {
        titulo: "Como revogar um token",
        passos: [
          "No Controle interno, clique em “Configurar” e em “Conectar IA”, e encontre o token em “Seus tokens”, embaixo no painel.",
          "Clique em “Revogar” e confirme. A IA ou o script que usava o token para de funcionar na hora.",
        ],
      },
    ],
    dicas: [
      "O token age com o seu acesso de hoje: se o seu papel ou os seus setores mudarem, o que ele pode fazer muda junto.",
      "Tudo o que a IA faz fica no histórico do item com o seu nome, e a Auditoria marca que veio pelo token.",
      "Todo token vence. Perto de vencer, ele aparece como “Vence em breve”; crie outro e revogue o antigo.",
      "O administrador vê os tokens ativos do escritório no mesmo painel, em “Tokens ativos do escritório”, e pode revogar qualquer um.",
      "Cada token mostra o que pode fazer, até quando vale e quando foi usado pela última vez.",
      "Trate o token como uma senha: não cole em chat, e-mail ou repositório.",
    ],
  },

  // ─── Academia (10/11/2026) ─────────────────────────────────────────────────
  {
    chave: "academia",
    titulo: "Academia",
    caminhos: ["/academia"],
    resumo:
      "Testes de digitação, de digitação de números, de lógica e de atalhos para treinar e disputar com os colegas, com desafio do dia, meta pessoal, conquistas, ranking do mês e de evolução, Feed da equipe, Hall dos campeões e certificado para o pódio. Nada daqui entra em avaliação de desempenho.",
    secoes: [
      {
        titulo: "Como fazer um teste",
        passos: [
          "Clique no chapéu de formatura, no alto da tela, e em “Treinar” — ou abra “Testes” dentro da Academia, o catálogo com os quatro testes.",
          "No cartão do teste, veja em “Valendo hoje” quais níveis estão livres e escolha “Valendo” (conta para o ranking) ou “Treino livre” (sem limite, fora do ranking).",
          "Escolha o nível — Fácil, Médio ou Difícil — e clique em “Começar”.",
          "Na digitação e nos números, o relógio de 60 segundos começa na primeira tecla. Colar não vale, e o que ficar sem digitar desconta da precisão.",
          "Na lógica, são 10 questões em 3 minutos. Use os números no alto para pular entre as questões e “Enviar respostas” no fim; quando o tempo acaba, o que estiver marcado é enviado.",
        ],
      },
      {
        titulo: "O Início: o seu progresso",
        passos: [
          "No alto, a sua sequência de dias de trabalho no desafio do dia, com o recorde e as últimas três semanas.",
          "Ao lado, o “Próximo passo”: uma sugestão do que fazer agora. A ordem é: o desafio do dia, se ainda não foi feito num dia de trabalho; o teste da sua meta, se ela está em andamento; um teste que você ainda não fez valendo no mês; o teste em que você está mais para baixo no ranking. Com tudo feito, o treino livre.",
          "O nível sugerido é o do seu melhor resultado do mês, se estiver livre; senão, o primeiro livre, do Fácil ao Difícil. “Outro teste” abre o catálogo.",
          "Embaixo, a sua meta, as suas posições no mês em cada teste (clique para abrir o ranking daquele teste) e as conquistas que estão perto de sair. Todas as conquistas ficam no bloco “Conquistas”, no fim da página.",
        ],
      },
      {
        titulo: "A tentativa valendo do dia",
        passos: [
          "Valendo, cada nível de cada teste tem uma tentativa por dia. O cartão do teste mostra quais já foram usadas hoje.",
          "A tentativa conta quando você termina. Se clicar em “Cancelar” ou sair no meio, ela volta: ao começar de novo no mesmo nível, vêm o mesmo texto ou as mesmas questões, com o tempo zerado.",
          "Quer treinar mais? Use o “Treino livre”: os mesmos testes, sem limite.",
        ],
      },
      {
        titulo: "Como funciona o ranking",
        passos: [
          "Abra “Ranking” e escolha o teste nas abas; filtre por mês, nível e setor.",
          "À esquerda fica o seu lado: a sua posição, quanto falta para passar quem está logo acima, a sua colocação em cada teste (clique para trocar de teste) e o seu número dia a dia nos últimos 30 dias.",
          "À direita, os 3 primeiros em cartões e, na tabela, do 4º ao 10º e a sua linha, se você estiver abaixo deles.",
          "Na digitação, a ordem é pelas palavras por minuto descontada a precisão; na lógica, pela precisão, e o empate vai para quem fez menos tentativas e em menos tempo.",
          "Em “Média de todos os testes”, cada teste conta o quanto a pessoa chegou do 1º lugar do mês (100% é empatar com ele); o teste que ela não fez vale 0.",
          "Para sair do ranking, desligue “Aparecer no ranking”. Você some da lista dos colegas e do post do ranking, e passa a ver só os seus números.",
          "Quem fica entre os 3 primeiros de um mês encerrado baixa o certificado de destaque em PDF, no aviso que aparece no ranking daquele mês.",
        ],
      },
      {
        titulo: "Como administrar (Administrador e coordenação da Tech)",
        passos: [
          "Abra a aba “Administração” da Academia.",
          "No topo, os números do banco: quantos textos e questões ativos há em cada nível, o que falta cadastrar e o prêmio do mês (com o do mês seguinte embaixo). Clique num número para abrir a aba dele.",
          "O mínimo é de 10 textos ativos por nível e de 20 questões ativas por nível (duas rodadas de lógica sem repetir questão). Abaixo disso, o nível aparece em âmbar no topo e na barra da lista.",
          "Na lista de textos, “Sorteado” é quantas vezes o texto saiu nas rodadas (valendo, treino e desafio do dia) e “Média” é o PPM médio de quem terminou a rodada com ele. Na de questões, “Sorteado” é em quantas rodadas a questão entrou.",
          "Em “Textos de digitação”, cadastre e edite os textos de cada nível. Para não sortear mais um texto, desligue em vez de excluir.",
          "Em “Questões de lógica”, escreva o enunciado, ponha uma imagem se precisar e cadastre de 2 a 6 alternativas — cada uma com texto, imagem ou os dois — marcando a certa.",
          "Em “Prêmio do mês”, escreva o prêmio do pódio (por exemplo, “Top 3 ganham chocolate”) e, se quiser, o da maior evolução. Eles aparecem no painel do topo, no Início e no ranking, e ficam gravados no Hall dos campeões quando o mês fecha. Deixe vazio para o mês não ter prêmio.",
        ],
      },
      {
        titulo: "Desafio do dia e sequência",
        passos: [
          "No Início da Academia (ou no painel do chapéu), clique em “Fazer o desafio”: é 1 minuto de digitação, com o mesmo texto para toda a equipe no dia.",
          "Uma vez por dia. Fazer o desafio conta a sua sequência de dias de trabalho; o resultado não entra no ranking do mês.",
          "Só os dias de trabalho do escritório contam: de segunda a sexta, fora os feriados cadastrados em “Feriados” (Administração). Sábado, domingo e feriado são opcionais: com o desafio feito, somam; sem ele, não quebram a sequência.",
          "Um dia de trabalho perdido por semana é perdoado (a folga da semana). O segundo dia perdido na mesma semana zera a sequência.",
          "Os dias em que você estava fora pelo DP — férias, afastamento, atestado e falta abonada lançados em DP › Colaboradores › Atestados e faltas — e a folga da escala não contam nem quebram a sequência, mesmo lançados depois do dia. A falta injustificada conta como dia perdido.",
          "No Início, o quadro mostra as últimas três semanas, de segunda a sexta: feito, perdido, feriado do escritório e hoje. Passe o mouse num dia para ver a data e o nome do feriado.",
          "A partir de 2 dias seguidos, a chama com o número aparece embaixo do chapéu de formatura, no topo da tela.",
        ],
      },
      {
        titulo: "Atalhos do Excel e do Connect",
        passos: [
          "Em “Testes”, abra “Atalhos do Excel e do Connect” e escolha o nível: o Médio inclui os do Fácil, e o Difícil, todos.",
          "A tela pede uma ação (“Copiar”, “Buscar no Connect”…) e você aperta o atalho. Cada atalho apertado passa para a próxima ação.",
          "Vale quantos acertos você faz em 60 segundos. No fim, aparece o atalho certo de cada erro.",
        ],
      },
      {
        titulo: "Meta pessoal",
        passos: [
          "No Início da Academia, em “Sua meta”, clique em “Definir uma meta”.",
          "Escolha o teste, o nível (ou qualquer um), o alvo — PPM na digitação, acertos na lógica e nos atalhos — e o prazo.",
          "O progresso é o seu melhor resultado valendo desde que a meta foi definida, e aparece também no painel do chapéu. Só você vê a sua meta.",
        ],
      },
      {
        titulo: "Evolução, placar por setor e Hall dos campeões",
        passos: [
          "No “Ranking”, troque a visão para “Evolução”: quem mais melhorou no mês contra a própria média dos 3 meses anteriores (os meses em que a pessoa fez o teste), com pelo menos 3 tentativas valendo no mês.",
          "Em “Por setor”, a média do melhor de cada pessoa do setor, o mesmo número do ranking geral. Só entram setores com pelo menos 3 pessoas no mês.",
          "O “Hall dos campeões” guarda, dos últimos 12 meses encerrados, o pódio de cada teste (o do ranking geral do mês) e a maior evolução da equipe, com o prêmio. Um mês entra no Hall quando fecha.",
          "No Hall, o mês que acabou de fechar aparece em destaque, com um cartão por teste: o campeão grande e o 2º e o 3º embaixo. Os meses anteriores ficam recolhidos, com os campeões na linha — clique no mês para abrir.",
          "No ranking geral do mês, na evolução e no Hall, o botão “Parabéns” manda um aviso para o colega, que chega no sino — um por pessoa, mês e tipo.",
        ],
      },
      {
        titulo: "Feed",
        passos: [
          "Abra a aba “Feed” da Academia: o que aconteceu com a equipe nos últimos 30 dias, agrupado por dia (Hoje, Ontem e a data).",
          "Cada linha é um acontecimento: uma conquista ganha, uma meta pessoal batida ou um recorde pessoal — o melhor resultado valendo da pessoa naquele teste e nível, passando o de antes.",
          "Use os botões no alto para ver só as conquistas, só as metas batidas ou só os recordes.",
          "Clique em “Parabéns” na linha para dar parabéns ao colega por aquele item. É um por pessoa e item; o número ao lado é quantos ele já recebeu, e o aviso chega no sino dele.",
          "Não há comentários: o Feed é só para comemorar.",
        ],
      },
      {
        titulo: "Conquistas",
        passos: [
          "Todas as conquistas ficam no bloco “Conquistas”, no fim do Início, com o que cada uma pede. As que você ainda não tem aparecem apagadas.",
          "As mais difíceis têm raridade: Rara, Épica ou Lendária.",
          "As de dias contam os dias de trabalho do escritório, como a sequência do desafio do dia: de segunda a sexta, fora os feriados.",
          "As do Hall (pódio e 1º lugar) saem quando o mês fecha. A “Mês sem falta” sai no último dia de trabalho do mês.",
          "Cada conquista nova vira um item do Feed no dia em que sai. As que você já tinha quando o Feed chegou continuam com você, mas não aparecem nele.",
        ],
      },
    ],
    dicas: [
      "Nada da Academia entra em avaliação de desempenho: é para treinar, aprender e disputar com os colegas.",
      "A Diretoria vê a Academia e o ranking, mas não faz os testes.",
      "Com “Aparecer no ranking” desligado, você também some da evolução, do placar por setor, do Hall e do Feed dos colegas, e não manda nem recebe parabéns.",
      "As imagens das questões aceitam JPG, PNG e WEBP de até 4 MB.",
      "Descreva no enunciado o que a imagem mostra: é o que o leitor de tela lê.",
    ],
  },

  // ─── Chamados (17/11/2026, melhoria-707) ───────────────────────────────────
  // Criado quando as explicações saíram das telas de Chamados: o subtítulo da
  // lista, o da abertura e os parágrafos da configuração vieram para cá.
  {
    chave: "helpdesk",
    titulo: "Chamados",
    caminhos: ["/chamados"],
    resumo:
      "Os pedidos de suporte da equipe ao setor que atende os chamados: você descreve o que precisa, a IA sugere o título e a categoria, e a equipe acompanha cada chamado até resolver, com prazo de atendimento por prioridade.",
    secoes: [
      {
        titulo: "Como abrir um chamado",
        passos: [
          "Abra “Chamados” e clique em “Novo chamado”.",
          "Escreva na “Descrição” o que você precisa, o sistema ou recurso envolvido e o que aconteceu. Escolha a prioridade e, se quiser, anexe arquivos em “Anexos”.",
          "Clique em “Continuar”. A IA lê o pedido e sugere o título e a categoria; isso costuma levar alguns segundos, e “Abrir sem esperar” abre o chamado sem a sugestão.",
          "Em “Confira antes de abrir”, ajuste o título e a categoria se precisar. Quando mais de um setor atende chamados, escolha também o “Setor que vai atender” — a IA sugere um.",
          "Se a categoria escolhida pede informações ou anexos, eles aparecem em “O que esta categoria pede”: os marcados com * são obrigatórios para abrir nela. Pela Ceci, ela pergunta essas informações na conversa antes de preparar o chamado.",
          "Se a IA fizer perguntas, responda o que souber: ajuda a equipe a começar sem precisar perguntar. Sem resposta, o chamado abre com o que você escreveu.",
          "Clique em “Abrir chamado”. Depois, a IA confere se já existe no Orquestrador algo que faça o pedido, e você é avisado no sino.",
        ],
      },
      {
        titulo: "Como acompanhar os chamados",
        passos: [
          "A lista mostra os chamados que você pode ver, com o total no alto.",
          "Use a busca para achar um chamado. Quando aparece a escolha “Buscar em”, dá para procurar pelo chamado, por quem abriu, pelo setor solicitante ou pelo responsável.",
          "Quem atende pode clicar em “Atribuídos a mim” para ver só os seus.",
          "Quando a equipe pede uma resposta sua e você não responde, o chamado manda um lembrete no 2º e no 4º dia útil e é encerrado no 5º. Depois de resolvido, você ainda pode responder por 3 dias úteis: a resposta reabre o chamado. Depois disso ele fica fechado, e o caminho é abrir um novo.",
          "Para encerrar, quem atende usa o seletor de situação: “Resolver o chamado” pede a solução e a confirmação da categoria (não resolve em “A classificar”); “Cancelar o chamado” pede o motivo. Quem pediu vê a solução ou o motivo no chamado.",
          "Quem pediu pode escrever no chamado em qualquer situação aberta, para acrescentar informação, sem esperar a equipe perguntar.",
          "Clique no chamado para abrir o atendimento, com a conversa, o prazo e as informações do pedido.",
          "Clique no nome de um anexo para ver o arquivo no próprio Connect, sem baixar: imagem com zoom (botões, roda do mouse ou clique duplo) e arraste quando ampliada; PDF com as páginas e o zoom do navegador; Word e Excel para leitura. O ícone ao lado do nome, ou “Baixar” na pré-visualização, baixa o arquivo original.",
        ],
      },
      // O período de teste (26/11/2026, funcionalidade-853).
      {
        titulo: "Como funciona o teste da entrega",
        passos: [
          "Ao entregar, quem atende clica em “Entregar para teste” (na situação ou no menu “…”), escolhe o prazo — 3, 5 ou 10 dias úteis, ou outra data — e, se quiser, conta o que testar, um item por linha. O chamado fica “Em teste” e o prazo de atendimento para.",
          "Quem abriu o chamado vê no alto dele o cartão “Sua vez: teste a entrega”, com o prazo, os dias que faltam e o que testar numa lista para ir marcando. Em “Como foi?”, escolhe: “Funcionou” conclui o chamado; “Funcionou, com ressalva” também conclui e registra a ressalva; “Não funcionou” volta para o atendimento. O comentário e as imagens (anexar ou colar com Ctrl+V) vão na própria faixa.",
          "“Não consegui testar agora”, no pé da faixa, pede o motivo e deixa a decisão com quem atende, que prorroga o prazo ou conclui.",
          "Se o prazo vence sem retorno, o chamado não conclui sozinho: fica marcado “Teste vencido” e o sino avisa. Quem atende pode prorrogar ou concluir sem retorno, e isso fica registrado.",
        ],
      },
      {
        titulo: "Como configurar as categorias, os prazos e quem atende (gestão)",
        // Em abas desde 02/12/2026 (melhoria-964): Categorias · Prazos · Setores.
        passos: [
          "Na lista, clique na engrenagem “Configurar chamados”. A tela tem três abas: “Categorias”, “Prazos” e “Setores”.",
          "Em “Categorias”, a tabela mostra cada categoria no seu grupo, o que a IA pergunta, quem aprova, os chamados dos últimos 90 dias e se está ativa. Clique em “Nova categoria” para criar, ou numa linha para editar.",
          "No painel da categoria, informe o “Nome”, o “Grupo” e se está “Ativa”. Em “O que a IA pergunta”, acrescente as informações que o chamado precisa ter (rótulo, tipo e se é obrigatória; no tipo “Lista”, as opções separadas por ponto e vírgula). Em “Anexos”, os arquivos que o chamado pede. Em “Aprovação”, quem aprova: ninguém, a coordenação de quem pede ou pessoas específicas. Clique em “Criar categoria” ou “Salvar”.",
          "Em “Prazos”, informe para cada prioridade a “Primeira resposta” e a “Resolução”, em horas úteis, e clique em “Salvar prazos”.",
          "Em “Setores”, marque os setores que atendem e clique em “Salvar setores”. Com mais de um, escolha o “Setor padrão”, que recebe o chamado de quem não escolhe.",
        ],
      },
    ],
    dicas: [
      "Quem é da equipe que atende vê e gerencia os chamados do setor. O gestor de outro setor vê os chamados que ele e o seu setor abriram; os demais, os que abriram.",
      "Cada setor marcado atende os chamados enviados a ele. Com mais de um, a IA propõe o setor na revisão e quem abre confirma; a equipe pode encaminhar o chamado depois.",
      "Os prazos contam em horas úteis: de segunda a quinta, das 8h às 18h, e na sexta, das 8h às 17h, no horário de Brasília. O ciclo começa em “Em andamento” e pausa nas situações de espera.",
      "A categoria nova entra na hora no “Novo chamado” e na triagem da IA. Desligada, some das duas, e os chamados que já estão nela continuam como estão.",
      "As categorias da lista padrão (as de Desenvolvimento, Infraestrutura e Suporte) não trocam de nome nem ficam sem grupo, porque o Connect as recria pelo nome; dá para desligar, mudar de grupo e editar as perguntas, os anexos e a aprovação. “A classificar”, para onde vai o chamado que a triagem não classificou, não se edita.",
      "Quem entrou num setor que passou a atender precisa sair e entrar de novo no Connect para ver a fila.",
      "Cada chamado tem um código curto, CHA e o número (CHA-45), no cartão e no protocolo. Na busca, o código, “#45” ou só “45” acham o chamado; um link antigo, como o de “chamado-45”, continua abrindo.",
    ],
  },

  // ─── Controle interno (17/11/2026, melhoria-707) ───────────────────────────
  {
    chave: "tech_controle_interno",
    titulo: "Controle interno",
    caminhos: ["/controle-interno"],
    resumo:
      "As melhorias, correções e próximos passos da equipe Tech: cada item com tipo, prioridade, sistema, situação, responsável, prazo e o critério de aceite para conferir antes de aprovar.",
    secoes: [
      {
        titulo: "Como registrar um item",
        passos: [
          "Clique em “Novo item”.",
          "Escreva o “Título” em uma frase e, na “Descrição”, onde acontece, o que se esperava e os passos para ver de novo.",
          "Se quiser, preencha o “Critério de aceite”: um rótulo por linha (Mudança, Antes de testar, Onde testar, Passos e Aprovado quando). Cada linha de “Aprovado quando” vira um ponto para conferir no item.",
          "Escolha o “Tipo”, a “Prioridade”, o “Sistema” (do cadastro do Orquestrador), a “Situação”, o “Responsável” e, se houver, o “Prazo”. Em “Evidências”, anexe prints de tela, PDFs ou planilhas.",
          "Clique em “Criar item”. O item entra na lista e no kanban.",
        ],
      },
      {
        titulo: "Como acompanhar",
        passos: [
          "Na aba “Itens”, troque entre “Lista” e “Kanban” em “Configurar”, no alto da tela. Os fechados ficam na aba “Histórico”.",
          "Use a busca e os filtros para achar um item por título, situação, tipo, prioridade, sistema, responsável ou prazo. A barra mostra até dois filtros; o resto fica no “+1”, “+2”. Com um filtro salvo aplicado, os filtros ficam dentro do nome dele: clique para ver e tirar cada um.",
          "Para concluir, mude a situação e informe, se houver, o PR e o commit da mudança.",
          "Clique em “Resumo” para ver o que a equipe concluiu, tem em andamento e planejou no período: os números, o gráfico por sistema e, no fim, os três itens mais recentes de cada lista, com o link para ver todos na lista. Troque o período e a pessoa no “Filtros” e baixe o PDF em “Exportar”.",
        ],
      },
    ],
    dicas: [
      "No Resumo, concluídos e cancelados contam pela data da mudança de situação; “em andamento” é a situação de agora.",
      "O “Tamanho” (P, M ou G) trava quando o item começa, e quem define é a coordenação da Tech. Nas Entregas, só a entrega que passou por “Em validação” e tem tamanho conta pontos.",
      "“Veio de” liga o item à entrega que o gerou: é o retrabalho daquela entrega.",
      "Para a sua IA (Claude Code, Codex, Cursor) ou um script registrar e atualizar itens em seu nome, clique em “Configurar”, no alto da tela, e em “Conectar IA”. O artigo “Tokens de acesso e IA” explica o passo a passo.",
      "Cada item tem um código curto: a sigla do tipo em três letras e o número, como FUN-816. As siglas são BUG (bug), MEL (melhoria), FUN (nova funcionalidade), TES (teste) e MIG (migração). Digite o código na busca para achar o item; o link do item também usa ele, e um link antigo, como o de “funcionalidade-816”, continua abrindo.",
    ],
  },

  // ─── Produtividade, o GitHub do time (17/12/2026: a única rota sem artigo) ──
  {
    chave: "tech_github_contributions",
    titulo: "Produtividade",
    caminhos: ["/produtividade"],
    resumo:
      "A atividade do time da Tech no GitHub: commits, pull requests, issues e revisões nos repositórios escolhidos, por dia e por pessoa, com o calendário de cada um.",
    secoes: [
      {
        titulo: "Como ver o que o time fez",
        passos: [
          "Abra Produtividade, no menu da Tech. A tela mostra os totais do período, o gráfico de cadência e as atividades mais recentes.",
          "Escolha o período em “De” e “Até” e, se quiser, digite o login de uma pessoa na busca.",
          "Clique num dia do calendário para ver as atividades dele, com o link de cada uma no GitHub.",
          "Em “Ver repositórios”, veja cada repositório, do mais ativo ao menos, com a contribuição de cada pessoa.",
        ],
      },
      {
        titulo: "Como entrar na contagem",
        passos: [
          "Em Sua conta, abra GitHub e clique em “Vincular conta GitHub”.",
          "Autorize no GitHub. Daí em diante, as suas contribuições aparecem com o seu nome do Connect.",
          "Por padrão a tela conta só quem vinculou a conta; “Mostrar todos” inclui os outros autores dos repositórios.",
        ],
      },
    ],
    dicas: [
      "A conexão com o GitHub e a escolha dos repositórios ficam em Configurações › Integrações › GitHub, com quem administra.",
      "Quem coordena a Tech organiza os times e as cores em “Times e cores”.",
      "O que cada pessoa entregou, junto com as contribuições dela, aparece também no Resumo do Controle interno.",
    ],
  },

  // ─── Ceci (17/11/2026, melhoria-707) ───────────────────────────────────────
  {
    chave: "tech_ceci",
    titulo: "Ceci",
    caminhos: ["/ceci"],
    resumo:
      "A casa da inteligência artificial do Connect, em abas: o Acompanhamento (como a assistente está indo), os Agentes, as Respostas avaliadas, as Chamadas e Quem usa o chat. Os números do Acompanhamento contam os últimos 30 dias; a evolução, as últimas 8 semanas.",
    secoes: [
      {
        titulo: "Como ler o Acompanhamento",
        passos: [
          "No alto ficam os totais dos últimos 30 dias: perguntas, respostas boas, chamadas com erro, tempo médio e custo.",
          "Em “Pontos importantes” está o que pede atenção primeiro.",
          "Em “Melhora”, a porcentagem de respostas boas entre as avaliadas, semana a semana, e a tabela das últimas 8 semanas. Passe o mouse numa coluna para ver os números da semana.",
          "Em “Processamento”, as chamadas de cada Ceci nos últimos 30 dias, com erros, tempo médio, P90 e custo.",
        ],
      },
      {
        titulo: "As outras abas",
        passos: [
          "Em “Agentes”, a Ceci de cada setor e as outras utilizações de IA, com o gasto do mês e quanto do teto já foi. O interruptor liga e desliga; “Configurar” muda os tetos e o modelo.",
          "Em “Respostas”, os números das avaliações por Ceci e as respostas com 👎, uma a uma, sem o nome de quem perguntou.",
          "Em “Chamadas”, as últimas chamadas de IA: quem pediu, sobre o quê e como terminou.",
          "Em “Quem usa”, quem vê o chat do canto da tela: só coordenadores, administradores e a Diretoria, ou todos.",
        ],
      },
    ],
    dicas: [
      "P90 é o tempo em que 9 de cada 10 respostas saíram.",
      "Ligar, desligar e configurar um agente e mudar quem usa o chat é do Administrador e do Super Admin. Quem mais abre a Ceci vê tudo isso sem mudar: o “Configurar” vira “Ver”.",
      "A chave da IA fica em Configurações › Integrações, com o atalho “Abrir a Ceci”. O endereço antigo da Inteligência artificial leva à aba correspondente daqui.",
    ],
  },

  // ─── Notificações (17/11/2026, melhoria-707) ───────────────────────────────
  {
    chave: "geral:notificacoes",
    titulo: "Notificações",
    caminhos: ["/notificacoes"],
    resumo:
      "Tudo o que chegou para você no sino, separado em abas: “Para mim” (o que alguém da equipe fez para você), “Clientes” (o que veio do portal, de candidatos e do WhatsApp) e “Alertas” (a rotina automática de prazos, vencimentos e varreduras).",
    secoes: [
      {
        titulo: "Como ler e organizar",
        passos: [
          "Clique no sino, no alto da tela, ou abra “Notificações”.",
          "Escolha a aba e, se quiser, mostre só as não lidas.",
          "Clique numa notificação para abrir o que ela avisa.",
          "Selecione várias para marcar como lidas, como não lidas ou arquivar. “Arquivar as lidas” limpa a aba de uma vez.",
          "O que você arquiva sai do sino e das abas sem ser apagado: fica em “Arquivadas”, e “Desarquivar” traz de volta.",
        ],
      },
      {
        titulo: "Como escolher o que cada aba mostra",
        passos: [
          "Clique em “Preferências”, no alto da tela. A janela abre em “O que cada aba mostra”.",
          "Desligue os tipos que você não quer ver, um a um ou o grupo inteiro.",
          "Clique em “Salvar”. O tipo desligado sai do sino e das abas e não manda aviso no celular, mas continua guardado: ligue de novo e ele volta, com o que chegou nesse meio-tempo.",
        ],
      },
      {
        titulo: "Como ligar o som e o aviso no aparelho",
        passos: [
          "Clique em “Preferências”, no alto da tela, e na aba “Som e aviso”.",
          "Ligue “Som ao chegar notificação”, escolha o som e ajuste o volume.",
          "Ligue “Aviso neste aparelho” para a notificação aparecer no canto da tela do computador (ou nas notificações do celular), como um programa instalado.",
          "Clique em “Testar” para conferir.",
        ],
      },
    ],
    dicas: [
      "O som e o aviso valem só para o navegador em que você ligou.",
      "Se o navegador bloqueou as notificações, libere no cadeado ao lado do endereço e recarregue a página.",
    ],
  },
];

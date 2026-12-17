// Artigos da base de conhecimento: telas de Recrutamento e Societário (as do DP: `dp.ts`).
//
// Escritos a partir do código das telas em 02/10/2026. Os nomes entre “ ” são
// os rótulos como aparecem na tela — se um botão mudar de nome, mude aqui.

import type { ArtigoDeAjuda } from "../tipos";

export const ARTIGOS_PESSOAS_E_PROCESSOS: ArtigoDeAjuda[] = [
  // ─── Recrutamento: Vagas ──────────────────────────────────────────────────
  {
    chave: "recrutamento_vagas",
    titulo: "Vagas",
    caminhos: ["/vagas"],
    resumo:
      "Lista as vagas do escritório e, dentro de cada uma, o funil de recrutamento com os candidatos, a triagem de currículos e os pareceres de entrevista.",
    secoes: [
      {
        titulo: "Criar uma vaga",
        passos: [
          "Clique em “Nova vaga”.",
          "Em “Dados da vaga”, preencha o “Título da vaga”, o “Setor” e a “Empresa”; complete “Cargo”, “Quantidade”, “Responsável” e “Prioridade”, se quiser.",
          "Para divulgar a vaga, em “Portal de vagas”, marque a caixa “Publicar no…” (ela traz o nome do portal) e preencha a “Descrição pública da vaga”, a “Modalidade”, o “Tipo de contrato” e o “Inscrições até”.",
          "Clique em “Salvar”.",
        ],
      },
      {
        titulo: "Divulgar o link da vaga",
        passos: [
          "Abra a vaga. Publicada no portal, ela mostra embaixo do título a faixa azul “Publicada no portal de vagas”.",
          "Clique em “Abrir página da vaga” para ver o que o candidato vê.",
          "Clique em “Copiar link” para colar o endereço onde quiser, ou em “WhatsApp” para mandar a vaga com a mensagem pronta.",
          "Se a vaga não está no portal, a linha “Não publicada no portal de vagas” diz o motivo e o que fazer.",
        ],
      },
      {
        titulo: "Vincular candidatos e movê-los pelo funil",
        passos: [
          "Abra a vaga e vá até “Funil de recrutamento”.",
          "Clique em “Adicionar candidato”. No painel, busque pelo nome, CPF ou e-mail, escolha a “Origem” (Indicação, Portal, WhatsApp, LinkedIn ou Outra…) e clique em “Vincular”.",
          "Se a pessoa ainda não está no banco e você coordena o Recrutamento, clique em “Não achou? Cadastrar novo candidato”, preencha o nome, o e-mail e o telefone (o currículo em PDF é opcional) e clique em “Cadastrar e vincular”. O resto do cadastro (CPF, endereço, documentos) fica na ficha do candidato.",
          "No topo de cada coluna aparecem quantos estão na etapa agora, quantos chegaram até ela e quantos passaram da etapa anterior.",
          "Arraste o cartão do candidato entre as etapas “Triagem”, “Entrevista”, “Teste”, “Proposta” e “Contratado”, ou escolha a etapa na lista do próprio cartão. Ao soltar em “Contratado”, confirme em “Contratar”: é isso que inicia a admissão.",
          "Para tirar alguém do funil, clique no botão “⋯” do cartão e escolha “Reprovar” ou “Desistiu”.",
          "Informe o “Motivo”, se quiser, e confirme. O candidato vai para a faixa de encerrados.",
        ],
      },
      {
        titulo: "Pontuar os currículos com a IA",
        passos: [
          "Na seção “Triagem de currículos”, clique em “Editar requisitos” (na primeira vez, os campos já vêm abertos). Escreva cada requisito em “Adicionar obrigatório” ou “Adicionar desejável” e tecle Enter. Obrigatório pesa o dobro. A IA confere o currículo contra cada requisito e aponta a evidência.",
          "Marque o peso nos três pontos ao lado de cada requisito: um é baixo, três é alto (clique para trocar). O “×” tira o requisito.",
          "Ajuste “Parcial a partir de” e “Compatível a partir de”, se quiser. A régua de 0 a 100 mostra onde começa cada faixa.",
          "Clique em “Salvar requisitos”.",
          "Clique em “Pontuar pendentes” para a IA dar nota aos currículos ainda sem nota, ou em “Reprocessar todas” para refazer todas.",
          "Acompanhe o andamento do lote. No funil, os candidatos de cada etapa ficam ordenados pela nota.",
        ],
      },
      {
        titulo: "Registrar um parecer de entrevista",
        passos: [
          "No cartão do candidato, clique em “Avaliar”.",
          "Em “Adicionar meu parecer”, dê as notas de “Comunicação”, “Conhecimento técnico”, “Fit cultural” e “Experiência”.",
          "Escolha a “Recomendação”: “Avançar”, “Talvez” ou “Reprovar”.",
          "Escreva “Observações”, se quiser, e clique em “Salvar parecer”.",
          "Os pareceres de todos aparecem em “Pareceres”, e a média em “Consolidado”.",
        ],
      },
    ],
    dicas: [
      "Contratar transforma o candidato em colaborador com a admissão em andamento. Ele aparece em DP › Colaboradores, na empresa da vaga, como “Sem contrato”. Enquanto o DP não começar a admissão, dá para voltar atrás: no “⋯” do cartão, clique em “Desfazer contratação”, e o cartão volta para Proposta.",
      "A nota da triagem só ordena os candidatos — nunca reprova ninguém: quem avança ou reprova é o recrutador.",
      "O que vai para a IA: o PDF inteiro do currículo, uma vez, com o nome, a foto e tudo que estiver nele. Ela separa só o perfil profissional, e a nota é dada em cima desse perfil, que é pedido sem nome, idade, cidade nem foto.",
      "Criar e editar a vaga e mexer nos requisitos é de quem coordena o setor da vaga e do administrador. Mover, reprovar ou contratar candidatos é deles e de quem coordena o Recrutamento, em vaga de qualquer setor. Quem atua na vaga adiciona candidatos, pontua os currículos e dá parecer.",
      "Localidade não entra nos requisitos da triagem: a IA não avalia a cidade, quem confere é o recrutador.",
      "A vaga aparece no portal enquanto estiver Aberta e até o dia de “Inscrições até”; depois, sai do portal sozinha. Sem “Cidade de trabalho”, vale a cidade da empresa.",
      "O botão “Perguntar à Ceci sobre esta vaga” abre a Ceci já com a vaga como assunto. Ela responde sobre os candidatos e sugere movimentos, mas não altera nada: cada sugestão só vale depois que você clica em “Aplicar”.",
    ],
  },

  // ─── Recrutamento: Candidatos ─────────────────────────────────────────────
  {
    chave: "recrutamento_candidatos",
    titulo: "Candidatos",
    caminhos: ["/candidatos"],
    resumo:
      "O banco de talentos do escritório: todos os candidatos, com ou sem vaga, com as candidaturas, os testes e os documentos de cada um.",
    secoes: [
      {
        titulo: "Cadastrar um candidato",
        passos: [
          "Clique em “Novo candidato”.",
          "Preencha o “Nome” e os demais dados em “Identificação”, “Contato” e “Endereço”.",
          "Clique em “Salvar”.",
        ],
      },
      {
        titulo: "Encontrar candidatos no banco",
        passos: [
          "Digite no campo de busca o nome, o e-mail ou o CPF.",
          "Use o filtro da coluna “Tags” para achar quem tem uma habilidade.",
          "Por padrão, a lista mostra só os ativos. Para ver os inativos, clique em “Filtros” e troque a “Situação”.",
          "Clique no nome do candidato para abrir a ficha.",
        ],
      },
      {
        titulo: "Ler o currículo e marcar habilidades",
        passos: [
          "Na ficha do candidato, em “Tags”, clique em “+ tag” e escolha as que descrevem a pessoa.",
          "No bloco “Currículo”, clique em “Ler com IA”. A IA lê o PDF, preenche os campos vazios da ficha e escreve um resumo profissional, que fica guardado no bloco.",
          "Em “Teste”, escolha o “Tipo de teste” e clique em “Enviar teste”.",
          "Em “Candidaturas”, cada vaga mostra a etapa em que a pessoa está. Clique em “Abrir candidatura” para ver os pareceres e as entrevistas.",
        ],
      },
      {
        titulo: "Corrigir os dados do candidato",
        passos: [
          "Em “Dados pessoais”, clique no lápis da parte que quer mudar: Identificação, Contato ou Endereço.",
          "Corrija os campos e clique em “Salvar”. Só aquela parte muda.",
        ],
      },
      {
        titulo: "Anexar documentos",
        passos: [
          "O bloco “Documentos” começa fechado e a linha já diz quantos arquivos há. Clique nele para ver a lista.",
          "Para anexar, clique em “Anexar”, escolha o arquivo, a categoria e, se for o caso, o vencimento e “Documento sensível”.",
          "Clique em “Anexar” na janela para enviar.",
        ],
      },
      {
        titulo: "Inativar e reativar candidatos",
        passos: [
          "Na lista, marque a caixa de seleção de cada candidato, ou “Selecionar todos”.",
          "Clique em “Inativar” e confirme.",
          "Para trazer de volta, clique em “Filtros”, troque a “Situação” para “Inativos”, marque os candidatos e clique em “Reativar”.",
        ],
      },
    ],
    dicas: [
      "A leitura do currículo precisa de um PDF: o enviado pela candidatura no portal ou um documento da categoria Currículo na ficha. Vale o mais recente. O currículo anexado pelo bloco “Currículo” entra nos documentos da ficha, nessa categoria.",
      "Marcar tags deixa o candidato fácil de achar no banco de talentos, mesmo que ele não avance na vaga atual.",
      "As tags do Recrutamento são cadastradas no Quadro de tarefas do Recrutamento, no botão “Tags”.",
    ],
  },

  // ─── Recrutamento: WhatsApp ───────────────────────────────────────────────
  {
    chave: "recrutamento_whatsapp",
    titulo: "WhatsApp",
    caminhos: ["/whatsapp"],
    resumo:
      "As conversas com candidatos no número de WhatsApp do Recrutamento. O assistente responde o que sabe e passa para uma pessoa o que sai do combinado.",
    secoes: [
      {
        titulo: "Encontrar a conversa que precisa de você",
        passos: [
          "Confira no topo o estado do número: um aviso em amarelo ou vermelho indica problema na conexão.",
          "Clique em “Sem responsável”, acima da lista, para ver as conversas que o assistente passou adiante e ninguém assumiu, ou em “Minhas” para ver as suas. O número ao lado é quantas há.",
          "Use a busca da lista para achar pelo nome, pelo telefone ou pela vaga. O balão azul com número à direita do cartão são as mensagens sem resposta.",
          "Clique no cartão para abrir a conversa no painel ao lado. Se o assistente passou para uma pessoa, o motivo aparece no topo do painel.",
          "No painel, use as setas ↑ e ↓ (ou as do teclado) para passar para a conversa anterior ou a próxima, e o X (ou Esc) para fechar.",
        ],
      },
      {
        titulo: "Assumir, responder e devolver uma conversa",
        passos: [
          "Clique em “Assumir”, abaixo do nome, para ficar com a conversa.",
          "Na aba “Conversa”, escreva no campo de resposta e clique em “Enviar” (ou Ctrl+Enter). Responder também assume a conversa, e o assistente para de responder nela.",
          "Para deixar a conversa sem responsável, clique no “…” do topo do painel e em “Soltar a conversa”.",
          "Para o assistente voltar a atender, clique no “…” e em “Devolver ao assistente”.",
        ],
      },
      {
        titulo: "Transferir ou encerrar várias conversas de uma vez",
        passos: [
          "Clique em “Selecionar”, ao lado da busca da lista.",
          "Marque as conversas, ou “Selecionar todas”, no fim da lista.",
          "Escolha para quem transferir ou como encerrar e clique no botão ao lado. Nada é enviado aos candidatos, e cada conversa passa pela mesma regra de quando é feita uma por vez: a que não puder, fica de fora com o motivo.",
        ],
      },
      {
        titulo: "Encerrar um atendimento",
        passos: [
          "Clique em “Encerrar atendimento”.",
          "Em “Como terminou este atendimento?”, escolha o desfecho, como “Resolvido” ou “Candidato parou de responder”.",
          "Clique em “Encerrar”. Nada é enviado ao candidato: a conversa volta ao assistente, sem responsável, e a próxima mensagem dele abre um novo atendimento.",
        ],
      },
      {
        titulo: "Ligar a conversa a uma candidatura",
        passos: [
          "Se a conversa ainda não está ligada, abra a aba “Ligar à candidatura”, embaixo do painel.",
          "Em “Quem é esta pessoa?”, escolha a candidatura. Só aparecem as candidaturas em andamento.",
          "Clique em “Ligar”. Só depois disso o assistente consulta o processo do candidato, e a nota da triagem aparece nos dados do painel.",
          "Se ligou à pessoa errada, clique no “…” do topo do painel e em “Desfazer o vínculo com a candidatura”.",
        ],
      },
    ],
    dicas: [
      "Se o candidato pediu para parar (situação “Não quer mensagens”), ninguém pode responder, assumir nem devolver a conversa ao assistente. Ela só volta quando o próprio candidato escrever de novo.",
      "Na situação “Fora da janela”, o WhatsApp não deixa retomar a conversa pela tela: ligue para o candidato ou aguarde ele escrever.",
      "Só quem assumiu a conversa pode soltá-la.",
      "Transferir uma conversa não manda nada ao candidato: ela passa a ser de quem recebe, e essa pessoa é avisada no sino.",
    ],
  },

  // ─── Recrutamento: Testes ─────────────────────────────────────────────────
  {
    chave: "recrutamento_testes",
    titulo: "Testes",
    caminhos: ["/testes"],
    resumo:
      "Envia testes de perfil comportamental (DISC) e de múltipla escolha para candidatos e reúne as respostas e os resultados. Os de múltipla escolha saem de modelos (Português, Matemática…) que se reaproveitam em vários candidatos.",
    secoes: [
      {
        titulo: "Enviar um teste a um candidato",
        passos: [
          "Clique em “Enviar teste”, à direita do título, e escolha o “Candidato” na janela.",
          "Em “Tipo de teste”, escolha “DISC (perfil comportamental)” ou um modelo de múltipla escolha.",
          "Clique em “Enviar teste”, no fim da janela. Se o candidato tiver e-mail cadastrado, o link vai por e-mail.",
          "Para ver o link, clique em “Abrir” na linha do teste. Ele vale por 7 dias.",
        ],
      },
      {
        titulo: "Acompanhar os resultados",
        passos: [
          "Clique no cartão “Aguardando resposta” ou “Respondidos” para recortar a lista.",
          "Use o filtro da coluna “Teste” para ver um tipo de teste só.",
          "Na coluna “Resultado”, veja o perfil DISC ou o percentual de acertos.",
          "Clique em “Abrir” para ver o resultado completo: no DISC, as barras, o gráfico de teia e o perfil explicado em palavras simples; no questionário, cada pergunta com a resposta dada e a certa, e o filtro “Erradas”.",
        ],
      },
      {
        titulo: "Mandar o link de novo ou pelo WhatsApp",
        passos: [
          "Clique em “Abrir” na linha do teste que está aguardando resposta.",
          "Use “Copiar” para colar o link onde quiser, ou “Mandar no WhatsApp”: a mensagem já vai com a vaga, o link e até quando ele vale.",
          "Embaixo, o prazo mostra quantos dias faltam. Se o link vencer, clique em “Gerar novo link”: o anterior deixa de funcionar e o novo vale por mais 7 dias.",
        ],
      },
      {
        titulo: "Criar um modelo de múltipla escolha",
        passos: [
          "Clique em “Modelos de teste” e depois em “Novo modelo”.",
          "Preencha o “Nome do modelo” e, se quiser, a “Descrição”.",
          "Escreva cada pergunta, preencha as alternativas e marque a correta.",
          "Use “Adicionar alternativa” e “Adicionar pergunta” para incluir mais.",
          "Clique em “Criar modelo”.",
        ],
      },
    ],
    dicas: [
      "Um modelo que já foi usado não pode ser excluído, só arquivado: botão “⋯” da linha e “Arquivar”.",
      "Você também pode enviar teste pela ficha do candidato ou pela candidatura dentro da vaga, no quadro “Teste”.",
      "O DISC mostra o jeito de trabalhar de cada pessoa. Não serve para aprovar ou reprovar.",
    ],
  },

  // ─── Societário: Processos ────────────────────────────────────────────────
  {
    chave: "societario_processos",
    titulo: "Processos",
    caminhos: ["/processos"],
    resumo:
      "A fila de processos societários — constituição, alteração contratual, baixa e alvarás — com o roteiro de etapas, os protocolos, as exigências e o prazo de cada um.",
    secoes: [
      {
        titulo: "Abrir um processo",
        passos: [
          "Clique em “Abrir processo”. A abertura tem três passos: “Empresa e tipo”, “O que o processo pede” e “Pedido ao cliente”.",
          "Busque a “Empresa” e escolha o “Tipo de processo”. O prazo previsto e as etapas do tipo aparecem no “Resumo”, ao lado. Tipo sem roteiro publicado não deixa continuar.",
          "Se quiser, preencha “Título” (o que diferencia este processo de outro do mesmo tipo na mesma empresa), “Responsável”, “Prioridade” e “Prazo combinado” (a data prometida ao cliente), e clique em “Continuar →”.",
          "Em “O que o processo pede”, a lista vem do checklist do roteiro do tipo. Marque o que já está com o escritório: o resto vai no pedido ao cliente.",
          "Em “Pedido ao cliente”, confira a “Mensagem”. Ela vai na conversa do processo: o cliente vê no portal e é avisado por e-mail.",
          "Clique em “Abrir processo”. Para abrir sem mandar nada ao cliente, use “Abrir sem pedir nada”, no passo “O que o processo pede”, ou desmarque “Mandar o pedido ao cliente ao abrir o processo” neste último passo.",
        ],
      },
      {
        titulo: "Andar com as etapas e o checklist",
        passos: [
          "Abra o processo pela fila e vá até “Roteiro”.",
          "Marque os itens do checklist da etapa à medida que forem feitos.",
          "Nas etapas que não vão a um órgão, clique em “Concluir”.",
          "Se uma etapa opcional não se aplicar a este processo, clique em “Não se aplica”.",
          "Quando todas as etapas estão encerradas, o processo é concluído sozinho.",
        ],
      },
      {
        titulo: "Protocolar e registrar a resposta do órgão",
        passos: [
          "Na etapa que vai a um órgão, informe o número em “Nº do protocolo (opcional)” e clique em “Protocolar”.",
          "Quando o órgão aprovar, clique em “Deferido”.",
          "Se o órgão devolver, clique em “Exigência”, descreva “O que o órgão exigiu”, informe o “Prazo do órgão” e clique em “Registrar exigência”.",
          "Depois de cumprir a exigência, clique em “Marcar como cumprida”.",
          "Para apresentar de novo ao órgão, clique em “Reapresentar”. Cada reapresentação conta como uma volta de exigência.",
        ],
      },
      {
        titulo: "Pausar, retomar ou encerrar um processo",
        passos: [
          "No alto do processo, clique na situação (“Em andamento ▾”) e em “Esperar o cliente” ou “Suspender” para pausá-lo; escreva o “Motivo” e clique em “Confirmar”.",
          "Para encerrar sem conclusão, clique na situação e escolha “Cancelar o processo” ou “Marcar como indeferido”.",
          "Escreva o “Motivo” e clique em “Indeferir” ou em “Cancelar o processo”.",
          "Para voltar a tocar o processo, clique em “Retomar”, ao lado do motivo.",
        ],
      },
      {
        titulo: "Conferir os avisos da Junta",
        passos: [
          "Abra “Avisos da Junta”, no grupo Operação do menu do Societário: o número ao lado do item é o de avisos pendentes. Quando há algum, a linha “Esperando você”, no alto de “Processos”, leva à mesma tela.",
          "Cada aviso é um e-mail do Empresa Fácil que chegou no endereço do Societário. O Connect lê o e-mail e sugere o desfecho.",
          "Confira o texto do órgão e clique em “Aplicar no protocolo”, ou em “Descartar” se não houver nada novo. Quem aplica é você.",
          "Os avisos pendentes de um processo também aparecem dentro dele, em “Avisos da Junta por e-mail”, para quem atua no setor.",
        ],
      },
      {
        titulo: "Gravar o NIRE e o quadro societário depois do registro",
        passos: [
          "Na constituição, alteração, distrato, reorganização ou baixa, o processo tem o cartão “Registro na Junta”.",
          "Antes, confira em “Sócios” se o quadro já está como ficou depois do ato: quem entrou, quem saiu, quotas e capital.",
          "No cartão, informe o NIRE e a data do registro e deixe marcado “Guardar o quadro societário de agora com esta data”. Clique em “Gravar na empresa”.",
          "O NIRE e a data vão para a ficha da empresa, e a foto dos sócios fica em Sócios › “Quadro societário por data”, com o que mudou desde a foto anterior.",
          "Em Sócios, “Dados societários” guarda também o capital social e o integralizado, o objeto social e o responsável legal. “Guardar o quadro de hoje” tira a foto fora de um processo.",
        ],
      },
      {
        titulo: "Revisar as propostas da Ceci",
        passos: [
          "No alto de “Processos”, abra o “⋯” e clique em “Ceci · Societário”. Ele aparece para a coordenação. Quando há proposta para revisar, a linha “Esperando você” leva direto a ela.",
          "Clique em “Rodar varredura” para a Ceci procurar as pendências do setor. A leitura de contrato social fica na tela de sócios de cada empresa: a IA lê participação, quotas, capital e quem administra.",
          "Em “Esperando revisão”, clique em “Revisar →” na proposta.",
          "Na varredura, desmarque o que não quer encaminhar e clique em “Encaminhar”. Encaminhar sobe a prioridade de cada processo para alta e avisa o responsável com o próximo passo.",
          "No contrato social, confira cada sócio com o contrato ao lado, corrija o que a IA leu errado e desmarque quem não deve entrar.",
          "Em “Qualidade da IA, últimos 6 meses”, veja quanto do que a IA propõe é aprovado como veio, quanto precisa de ajuste, quanto é rejeitado e quanto custou.",
        ],
      },
      {
        titulo: "Montar o roteiro de um tipo de processo",
        passos: [
          "No botão “⋯” do alto de “Processos”, escolha “Roteiros dos processos” e abra o tipo.",
          "As etapas ficam na ordem em que o processo anda. Marque “Corre junto com a etapa de cima” para as duas ficarem na mesma posição e serem liberadas ao mesmo tempo.",
          "Com “Órgão”, a etapa ganha o botão “Protocolar” no lugar de “Concluir” e se encerra quando o órgão defere. Com “Opcional”, o processo ganha o botão “Não se aplica” nesta etapa.",
          "No “Checklist”, liste o que a etapa pede. Nas etapas sem órgão, o item obrigatório trava o “Concluir” até ser marcado.",
          "Clique em “Publicar versão”. A versão nova vale para os processos abertos daqui em diante; os que estão em andamento continuam na versão em que começaram.",
        ],
      },
      {
        titulo: "Enviar os modelos de documento",
        passos: [
          "No botão “⋯” do alto de “Processos”, escolha “Modelos de documento”. A tela é da coordenação do setor.",
          "Clique em “Baixar a lista de campos (.docx)” para ver todos os campos que o Connect preenche, como {EMPRESA_RAZAO_SOCIAL} e {CAPITAL_SOCIAL_EXTENSO}.",
          "No .docx do contrato social, da alteração ou do distrato, escreva cada campo entre chaves onde o dado deve entrar. Para repetir um trecho por sócio, abra com {#SOCIOS} e feche com {/SOCIOS}.",
          "Clique em “Enviar modelo”, escolha o tipo, dê um nome e envie o arquivo. Se algum campo não for do Connect, a tela avisa: ele sai em branco.",
          "Em “Advogados e testemunhas”, cadastre quem costuma assinar, com CPF, RG e, no advogado, a OAB.",
        ],
      },
      {
        titulo: "Gerar um documento no processo",
        passos: [
          "No processo, em “Gerar documento”, escolha o modelo.",
          "Escolha o advogado e as duas testemunhas. A escolha fica gravada no processo.",
          "Se aparecer “Sai em branco”, falta aquele dado no cadastro da empresa ou dos sócios. Dá para gerar assim e completar no Word, ou corrigir antes na ficha da empresa.",
          "Clique em “Gerar e baixar”. O .docx sai preenchido com o cadastro de agora e fica guardado nos Arquivos da empresa, na pasta Societário. O cliente não vê.",
        ],
      },
      {
        titulo: "Escolher a cor de cada tipo de processo",
        passos: [
          "No botão “⋯” do alto de “Processos”, escolha “Roteiros dos processos”.",
          "Na coluna “Cor no quadro”, clique em “Cor” na linha do tipo e escolha uma das cores. “Sem cor” tira a cor do tipo.",
          "A cor aparece na faixa do cartão no “Kanban”, na etiqueta do tipo na fila e no alto do processo, sempre com o nome do tipo escrito.",
          "Sugestão, para seguir as cores que o setor já usava no Trello: roxo para Constituição, vermelho para Baixa, verde-limão para Alteração e Filial, amarelo para Alvará e Licenças, e rosa para os outros (regularização e avulsas).",
        ],
      },
      {
        titulo: "Ver o processo no Quadro de tarefas",
        passos: [
          "Todo processo vira um cartão no Quadro de tarefas do setor, sozinho, assim que é aberto. O padrão é o espaço “Processos”, na lista “Processos societários”; a coordenação do setor pode escolher outra lista em “Abertura automática”.",
          "Para abrir o cartão, clique em “Cartão no quadro”, no “Resumo” do processo, ou no ícone do quadro ao lado de “Abrir”, na linha da fila (no computador). A lista abre com o cartão por cima.",
          "No cartão, o selo “Automático · Processo nº” diz de onde ele veio, e “Abrir processo” volta para cá.",
          "A coluna, o responsável, a prioridade e o prazo do cartão vêm do processo e andam sozinhos: registre no processo, e o cartão acompanha.",
          "Comentário, etiqueta, anexo, checklist e capa ficam livres no cartão, para a equipe se organizar no quadro.",
        ],
      },
    ],
    dicas: [
      "Item obrigatório do checklist em aberto trava o “Concluir”. Nas etapas que vão a um órgão não há essa trava: confira o checklist antes de protocolar.",
      "O cliente vê no portal o motivo de pausa ou encerramento e tudo o que for escrito em “Abrir conversa e documentos”; a cada mensagem ele é avisado por e-mail. Para anotação interna, comente no cartão do processo, em “Cartão no quadro”. O bloco “Observações internas” é só de leitura e aparece nos processos que vieram do Trello.",
      "Quando a última etapa é a de envio ao cliente, feita pelo robô, o Connect avisa o cliente pelo portal e por e-mail e conclui a etapa sozinho. Sem usuário ativo no portal, ela fica com a equipe.",
      "O roteiro do processo é congelado na abertura, para o processo não mudar embaixo de quem está tocando ele. A versão aparece no pé da tela do processo.",
      "Em “Taxas”, lance a guia da Junta, o DAM ou a taxa do Bombeiros quando sair. Ligada da 2ª apresentação em diante, a taxa conta como custo das voltas do processo.",
      "As horas lançadas em “Horas trabalhadas” entram nas horas de operação da Gestão.",
      "Em “Pergunte à Ceci”, no fim de “Processos”, pergunte sobre a fila — o que está parado, o que está em exigência, o que dá para destravar — ou peça para abrir um processo. A Ceci lê os mesmos processos que você vê e não altera nada: toda mudança passa pelo seu clique na sugestão.",
      "“Kanban”, na barra da lista, mostra a mesma fila em colunas por situação. A coluna é a situação que os protocolos dizem: o cartão muda de coluna quando o desfecho é registrado no processo, e não arrastando. O “Ver no quadro”, no “⋯” de lá, leva à lista dos processos no Quadro de tarefas.",
      "O cartão do processo no quadro não conta na Gestão, no Meu dia nem nos alertas: o processo já conta, e o mesmo trabalho não entra duas vezes.",
    ],
  },

  // ─── Societário: Licenças ─────────────────────────────────────────────────
  {
    chave: "societario_licencas",
    titulo: "Licenças",
    caminhos: ["/licencas"],
    resumo:
      "Guarda as licenças das empresas — alvará, sanitária, ambiental, bombeiros — e monta a fila do que precisa ser renovado.",
    secoes: [
      {
        titulo: "Cadastrar uma licença",
        passos: [
          "Clique em “Nova licença”.",
          "Busque a “Empresa” e, em “Licença”, escolha uma sugestão ou escreva o nome que o órgão usa.",
          "Preencha “Órgão”, “Número”, “Emissão” e “Validade”. Deixe a validade em branco se a licença não vence (a inscrição municipal, por exemplo).",
          "Para não digitar, use “Ler do PDF”: a IA lê o alvará ou a licença e preenche número, emissão e validade. Nada é gravado antes de você conferir e salvar, e o PDF vai para Arquivos › Societário junto com a licença.",
          "Clique em “Cadastrar”.",
        ],
      },
      {
        titulo: "Importar licenças de uma planilha",
        passos: [
          "No alto da tela, abra o “⋯”, clique em “Importar planilha” e em “Baixar o modelo (.xlsx)”.",
          "Preencha o modelo do Connect: uma licença por linha, com o CNPJ da empresa.",
          "Suba a planilha e clique em “Conferir”. Antes de gravar, a tela mostra o que entra, o que já está cadastrado e o que tem erro.",
          "Clique em “Importar”. Só as novas são gravadas; as linhas com erro ficam de fora para corrigir e importar de novo.",
        ],
      },
      {
        titulo: "Receber os vencimentos por e-mail",
        passos: [
          "No alto da tela, abra o “⋯” e clique em “Avisos por e-mail”.",
          "Ligue “Enviar o e-mail diário” e escreva em “Quem recebe” um e-mail por linha, ou separados por vírgula.",
          "Clique em “Salvar” e, se quiser, em “Enviar teste” para mandar agora à lista salva o que está na janela hoje.",
          "O e-mail sai uma vez por dia, a partir das 7h, com uma tabela do que pede atenção. Cada documento entra uma vez por marco: o que já foi avisado não se repete no dia seguinte.",
        ],
      },
      {
        titulo: "Acompanhar o que precisa ser renovado",
        passos: [
          "A tela abre em “Precisa de ação”: as licenças vencidas e as que vencem nos próximos 60 dias.",
          "Clique nos cartões “Vencidas”, “A renovar” ou “Vigentes” para recortar a lista, ou use “Filtros” para ver “Todas”.",
          "Use os filtros das colunas “Empresa”, “Licença”, “Órgão” e “Validade” para achar uma licença.",
        ],
      },
      {
        titulo: "Atualizar ou revogar uma licença",
        passos: [
          "Clique em “Editar” na linha, ajuste os dados — por exemplo, a nova validade depois da renovação — e clique em “Salvar”.",
          "Para tirar a licença da fila, clique no botão “⋯” da linha, escolha “Revogar” e confirme.",
          "Se revogou por engano, use o botão “⋯” e escolha “Reativar”.",
        ],
      },
      {
        titulo: "Conferir as inscrições estaduais do Paraná",
        passos: [
          "Abra a aba “Inscrição estadual”. Na primeira vez, a coordenação do setor clica em “Ligar a conferência diária”: o Connect lê o arquivo do dia na hora.",
          "A lista abre no que pede atenção. Clique nos cartões “Fora de ativa”, “Não encontradas”, “Conferir cadastro”, “Sem inscrição” ou “Ativas” para recortar.",
          "Em “Conferir cadastro”, abra a empresa e corrija a inscrição ou o CNPJ: a inscrição gravada é de outro CNPJ na Receita, ou não é um número do Paraná.",
          "Quando a Receita tem uma inscrição ativa para o CNPJ, a linha mostra “Usar” com o número. Clique e confirme para gravar no cadastro.",
          "Para ler o arquivo fora da hora, a coordenação clica em “Atualizar agora”.",
        ],
      },
    ],
    dicas: [
      "As licenças entram na fila de renovação 60 dias antes de vencer.",
      "A conferência das inscrições estaduais roda todo dia a partir das 7h, com o arquivo que a Receita do Paraná publica de madrugada, e avisa o Societário quando alguma muda. A situação aparece também na ficha da empresa, em “Fiscal”. Só vale para empresas do Paraná.",
      "“Não encontrada” não quer dizer irregular: o arquivo da Receita não lista a inscrição baixada a pedido do contribuinte. Confira na Receita antes de tratar.",
      "Se o arquivo vier estranho, ou se muitos clientes mudarem de uma vez, nada é gravado: a tela mostra o motivo e a coordenação decide.",
      "No e-mail diário, as licenças entram a 90, 60 e 30 dias do vencimento e quando vencem (até 30 dias depois); as certidões, quando o módulo de Certidões está ligado.",
      "Revogar não apaga a licença: o histórico continua na empresa.",
    ],
  },

  // ─── Societário: Minha área ───────────────────────────────────────────────
  {
    chave: "societario_minha_area",
    titulo: "Minha área",
    caminhos: ["/societario/minha-area"],
    resumo:
      "O que está na sua mão, por prazo: os processos de que você é responsável, as exigências e taxas deles e as licenças vencendo nessas empresas.",
    secoes: [
      {
        titulo: "Ver o que vence primeiro",
        passos: [
          "Confira no topo os números de “Vencidos”, “Hoje” e “Próximos 7 dias”.",
          "Percorra a lista, agrupada em “Vencido”, “Hoje”, “Próximos 7 dias”, “Depois” e “Sem data”.",
          "Cada item diz se é exigência, taxa, licença ou prazo combinado com o cliente.",
          "Clique no item para abrir o processo — ou a visão societária da empresa, no caso de licença.",
        ],
      },
      {
        titulo: "Ver os seus processos",
        passos: [
          "Clique no cartão “Processos abertos” para ver, na fila de processos, só os que estão com você.",
          "Ou clique em “Meus processos no kanban” para vê-los em colunas por situação.",
          "Clique em um processo para abri-lo e continuar o roteiro.",
        ],
      },
    ],
    dicas: [
      "Só entra aqui o que é de processo em que você é o responsável. Para mudar o responsável, use “Editar dados” na tela do processo.",
    ],
  },

  // ─── Societário: Exigências e prazos ──────────────────────────────────────
  {
    chave: "societario_prazos",
    titulo: "Exigências e prazos",
    caminhos: ["/exigencias"],
    resumo:
      "Reúne as exigências de todos os processos e os protocolos parados no órgão. Os prazos (de órgão, taxa, licença e combinados com o cliente) ficam na Agenda geral.",
    secoes: [
      {
        titulo: "Acompanhar as exigências",
        passos: [
          "Na aba “Exigências”, a lista mostra as exigências abertas, com o prazo que o órgão deu.",
          "Clique em “Filtros” para ver as “Cumpridas” ou “Todas”, ou para escolher um “Responsável”.",
          "Clique no processo para abri-lo, ou no nome da empresa para ver a visão societária dela.",
          "Quando a exigência for cumprida, clique em “Marcar como cumprida”.",
        ],
      },
      {
        titulo: "Cobrar os protocolos parados",
        passos: [
          "Clique na aba “Protocolos parados”: estão ali os protocolos que esperam o órgão há mais tempo que o prazo do aviso.",
          "A coluna “Parado há” fica vermelha quando o protocolo já passou do dobro do prazo.",
          "Cobrou o órgão por telefone, e-mail ou no balcão? Clique em “Registrar cobrança”: a data e o seu nome vão para “Última cobrança”.",
          "Quem administra o setor escolhe, no alto da aba, depois de quantos dias o responsável é avisado.",
        ],
      },
      {
        titulo: "Ver os prazos na Agenda",
        passos: [
          "Clique em “Ver prazos na Agenda”, no alto da tela.",
          "A Agenda abre só com os prazos do Societário. Para ver os de todos os setores, clique em “Ver todos os setores”.",
        ],
      },
    ],
    dicas: [
      "A exigência nasce no roteiro do processo, quando um protocolo volta do órgão.",
      "Na coluna “Órgão”, o aviso de tentativa (por exemplo, “2ª tentativa”) indica que o processo já voltou antes.",
      "“Marcar como cumprida” só aparece enquanto o processo está aberto e para quem atua no setor.",
    ],
  },

  // ─── Societário: Relatórios ───────────────────────────────────────────────
  {
    chave: "societario_relatorios",
    titulo: "Relatórios",
    caminhos: ["/processos/relatorios"],
    resumo:
      "Indicadores do Societário: prazo cumprido por tipo de processo, voltas de exigência, produtividade por responsável e custo em taxas.",
    secoes: [
      {
        titulo: "Escolher o período",
        passos: [
          "Clique em “Filtros” e escolha o “Período”: “Últimos 30 dias”, “Últimos 90 dias” ou “Últimos 12 meses”.",
          "Os quadros consideram os processos abertos agora e os concluídos no período escolhido.",
          "Confira os cartões do topo: “Abertos agora”, “Abertos com prazo estourado”, os concluídos no período e “Processos com volta”.",
        ],
      },
      {
        titulo: "Ler os quadros",
        passos: [
          "Em “SLA por tipo”, compare os dias úteis consumidos com o previsto de cada tipo de processo. As voltas ficam na mesma linha porque são a causa do estouro.",
          "Em “Processos que mais voltaram”, veja os processos com reapresentação, do que mais voltou para o que menos voltou, e clique para abri-los.",
          "Em “Produtividade por responsável”, veja os concluídos no período ao lado da carteira aberta de cada pessoa.",
          "Em “Tempo por etapa”, veja quanto cada etapa do roteiro leva, por tipo de processo, nas etapas concluídas no período — em dias úteis, do início ao fim da etapa.",
          "Em “Custo em taxas por processo”, veja quanto cada processo custou em taxas e quanto disso veio de reapresentação.",
          "Embaixo de cada relatório, a frase de leitura diz o que o número quer dizer.",
        ],
      },
    ],
    dicas: [
      "Os prazos são contados em dias úteis, descontando os feriados do escritório.",
      "A produtividade conta para o responsável atual do processo: se o processo mudou de mãos, o crédito fica todo com quem está com ele agora.",
    ],
  },

  // ─── Societário: Painel ───────────────────────────────────────────────────
  // Os artigos abaixo vieram do texto que saiu das telas (17/11/2026, melhoria-707).
  {
    chave: "societario_painel",
    titulo: "Painel do Societário",
    caminhos: ["/processos/painel"],
    resumo:
      "O dia do setor numa tela: o que está parado, o que vence e o que pede alguém, em números no alto e numa fila do que fazer hoje.",
    secoes: [
      {
        titulo: "Filtrar o painel",
        passos: [
          "Clique em “Filtros” e escolha o responsável, o tipo de processo, o órgão ou a empresa. Os filtros valem para os números e para a lista.",
          "O painel abre em “Eu e sem responsável”: o que está com você e o que ainda não tem dono. Para ver o setor inteiro, escolha “Todos”.",
          "Para tirar um filtro, clique no “×” da etiqueta ao lado do botão.",
        ],
      },
      {
        titulo: "Ler os números e recortar a lista",
        passos: [
          "Confira os cartões do alto: “Protocolos parados”, “Exigências em 7 dias”, “Processos estourados” e “Licenças a renovar” — e “Certidões positivas”, quando o módulo está ligado.",
          "Clique num cartão para a lista mostrar só aquele número; clique de novo para voltar a ver tudo.",
          "Sem recorte, a lista vem agrupada por tipo, do mais urgente para o menos. Em cada grupo, “Ver todos” recorta a lista naquele tipo.",
        ],
      },
      {
        titulo: "Andar com a lista",
        passos: [
          "Clique no item, ou em “Abrir”, para ir ao processo, à licença ou à certidão.",
          "No protocolo parado, clique em “Registrar cobrança” depois de cobrar o órgão.",
        ],
      },
    ],
    dicas: [
      "Licença e certidão não têm responsável nem tipo de processo: aparecem em “Eu e sem responsável” e em “Sem responsável”, e saem da lista quando você escolhe um tipo.",
      "Quando a máquina das tarefas automáticas fica sem sinal, o painel avisa no alto.",
    ],
  },

  // ─── Societário: Avisos da Junta ──────────────────────────────────────────
  // Tela própria em Operação desde 06/12/2026 (MEL-1148).
  {
    chave: "societario_avisos",
    titulo: "Avisos da Junta",
    caminhos: ["/processos/avisos"],
    resumo:
      "Os e-mails da Junta Comercial que chegam no endereço do Societário, com o desfecho que o Connect leu e o protocolo a que cada um se refere, para você aplicar ou descartar.",
    secoes: [
      {
        titulo: "Conferir um aviso",
        passos: [
          "Na aba “Pendentes”, clique no aviso na lista. Ele abre ao lado, com o e-mail do órgão inteiro.",
          "Confira o texto e escolha o desfecho: “Registrar exigência” (com o que o órgão pediu e o prazo) ou “Marcar deferido”.",
          "Clique em “Aplicar no protocolo”. O próximo aviso pendente abre sozinho.",
          "Se o aviso não traz nada novo, ou não bateu com nenhum protocolo aberto, trate no processo e clique em “Descartar”.",
        ],
      },
      {
        titulo: "Ver os avisos já tratados",
        passos: [
          "Abra a aba “Aplicados” ou “Descartados”.",
          "Clique no aviso para ler o e-mail e ver quem aplicou ou descartou, e quando.",
        ],
      },
    ],
    dicas: [
      "O número ao lado de “Avisos da Junta” no menu é o de avisos pendentes.",
      "Cada aba mostra os 100 avisos mais recentes; o número da aba conta todos.",
      "Quem só lê o Societário vê os avisos, sem aplicar nem descartar.",
    ],
  },

  // ─── Societário: Acompanhamento dos processos ─────────────────────────────
  // Para sócios e diretoria, desde 06/12/2026 (MEL-1147).
  {
    chave: "societario_acompanhamento",
    titulo: "Acompanhamento dos processos",
    caminhos: ["/processos/acompanhamento"],
    resumo:
      "Todos os processos abertos do Societário numa tela só de leitura, para sócios e diretoria: quantos estão fora do prazo, onde cada um parou e em que situação está.",
    secoes: [
      {
        titulo: "Ler os números",
        passos: [
          "Confira os cartões do alto: “Abertos”, “Fora do prazo”, “Em exigência”, “Concluídos no mês” e o “Tempo médio” dos concluídos no mês, em dias úteis.",
          "Um processo em exigência que também passou do prazo conta nos dois números.",
        ],
      },
      {
        titulo: "Acompanhar cada processo",
        passos: [
          "Cada linha traz a empresa, o tipo e o responsável; a barra do prazo, com os dias úteis usados e o previsto do tipo (“9 de 4–7”); a etapa de agora; e a situação.",
          "A lista começa pelos fora do prazo, do que mais passou do previsto para o que menos; depois os em exigência, os no limite, os parados pelo cliente e os no prazo.",
          "Clique na empresa para abrir o processo, com o roteiro e a data de cada etapa.",
        ],
      },
      {
        titulo: "Filtrar",
        passos: [
          "Clique em “Filtros” e escolha o tipo de processo, o responsável ou a empresa. Os filtros valem para os números e para a lista.",
          "Para tirar um filtro, clique no “×” da etiqueta.",
        ],
      },
    ],
    dicas: [
      "A tela é só de leitura: a fila de trabalho do setor continua em “Processos”.",
      "Quem vê: o Societário, os administradores e a Diretoria. Quem é só de outro setor não abre a tela.",
      "Em Gestão › “Para a diretoria”, o botão “Acompanhamento dos processos” leva para cá.",
    ],
  },

  // ─── Societário: Órgãos ───────────────────────────────────────────────────
  {
    chave: "societario_orgaos",
    titulo: "Órgãos",
    caminhos: ["/processos/orgaos"],
    resumo:
      "Onde os processos esperam: os protocolos em cada órgão, há quanto tempo e quanto o órgão costuma levar para responder.",
    secoes: [
      {
        titulo: "Ver onde os processos esperam",
        passos: [
          "Confira os cartões do alto: “Protocolos esperando”, os parados, a “Resposta média” e os “Órgãos com protocolo”.",
          "Na tabela, cada órgão mostra quantos protocolos esperam, quantos estão parados, a resposta média, as voltas por protocolo e a última resposta.",
          "Clique em “Ver protocolos” para ver os protocolos que esperam naquele órgão, com a empresa, o número e há quantos dias.",
          "No protocolo parado, clique em “Registrar cobrança” depois de cobrar o órgão.",
        ],
      },
    ],
    dicas: [
      "Resposta média e voltas por protocolo contam os últimos 90 dias.",
      "Os protocolos parados também estão em “Exigências e prazos”, na aba “Protocolos parados”.",
    ],
  },

  // ─── Societário: Certidões ────────────────────────────────────────────────
  {
    chave: "societario_certidoes",
    titulo: "Certidões",
    caminhos: ["/certidoes"],
    resumo:
      "As certidões federal, FGTS, trabalhista, estadual e municipal de cada empresa da carteira, renovadas sozinhas a cada trimestre pela InfoSimples.",
    secoes: [
      {
        titulo: "Encontrar as certidões de uma empresa",
        passos: [
          "Busque a empresa pelo nome ou pelo CNPJ.",
          "Use os atalhos “Todas”, “Positivas a ver”, “Sem certidão” e “Vencendo em 15 dias” para recortar a lista. O número ao lado é quantas empresas há em cada um.",
          "Clique no nome da empresa (no celular, em “Ver certidões”) para abrir o painel com cada certidão, a situação e o PDF.",
        ],
      },
      {
        titulo: "Emitir uma certidão fora da rotina",
        passos: [
          "Na linha da empresa, clique em “Emitir” e escolha a certidão, ou “Emitir todas”. No painel da empresa, cada certidão tem o seu “Emitir”.",
          "Confirme. Cada emissão é uma consulta cobrada pela InfoSimples, e pode levar alguns minutos.",
          "Quando a certidão sai, o PDF aparece no painel da empresa, em “PDF”.",
        ],
      },
      {
        titulo: "Tratar uma certidão positiva",
        passos: [
          "Clique em “Positivas a ver” para ver as empresas com certidão positiva que ninguém do setor viu.",
          "Abra a empresa, confira o PDF e trate com o setor da certidão.",
          "Clique em “Marcar como vista”. A empresa sai do atalho “Positivas a ver”.",
        ],
      },
    ],
    dicas: [
      "Federal, FGTS e trabalhista valem para a raiz do CNPJ e saem pela matriz; a estadual do PR, uma por raiz entre os estabelecimentos do estado; a municipal, por estabelecimento em Curitiba.",
      "A rotina consulta um terço da carteira em cada mês do trimestre, para o custo ficar no mínimo da InfoSimples, e tenta de novo, até três vezes, a que não saiu.",
      "A certidão regular vai para Arquivos › Certidões, que o cliente vê no portal. A positiva fica em Arquivos › Societário até o setor decidir, e avisa o Societário e o setor da certidão.",
      "A certidão simplificada da Junta não entra: é paga a cada pedido.",
      "O cartão “Gasto no mês” soma só as consultas que a InfoSimples cobra, contra o teto configurado.",
    ],
  },

  // ─── Societário: Tarefas automáticas (era "Hub de robôs") ─────────────────
  {
    chave: "societario_robo",
    titulo: "Tarefas automáticas",
    caminhos: ["/robo"],
    resumo:
      "O que a máquina do TI faz nos sites dos órgãos: a fila, o que já foi e o que parou para alguém olhar. Hoje o robô do Societário imprime o alvará de Curitiba, lê a situação da inscrição estadual no PR e acompanha os protocolos do SIMA.",
    secoes: [
      {
        titulo: "Pedir a impressão do alvará",
        passos: [
          "Em “Licenças”, clique no botão “⋯” de uma licença de alvará e escolha “Imprimir pelo robô”.",
          "A tarefa entra na fila de Tarefas automáticas como “Na fila”. A máquina do TI busca a tarefa na próxima volta.",
          "Quando termina, clique em “Abrir o PDF” na linha. O PDF fica em Arquivos › Societário.",
        ],
      },
      {
        titulo: "Resolver o captcha do robô",
        passos: [
          "Quando o robô para no “Não sou um robô”, o aviso chega no sino e no celular, e a linha da tarefa mostra “Resolver o captcha”.",
          "Clique em “Resolver o captcha” e, na tela ao vivo, clique na caixa “Não sou um robô”. Se aparecer um desafio de imagens, clique nas imagens pedidas e depois em Verificar.",
          "O robô continua sozinho assim que o site liberar. Se o prazo acabar, a tarefa segue pelo caminho do PDF.",
        ],
      },
    ],
    dicas: [
      "Para tirar da fila uma tarefa que ainda não começou, clique em “Cancelar” na linha. Dá para pedir de novo pela licença.",
      "Se a máquina do robô não responde, nada é lido: ligue a máquina ou rode a tarefa robo-societario no Agendador de Tarefas.",
    ],
  },
];

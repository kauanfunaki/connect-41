# Chamados internos

O módulo `helpdesk` porta o atendimento do Hub para o Connect: categorias e formulários, anexos, checklist, responsáveis, participantes, fila, aprovações, reabertura, SLA e indicadores. Os dados pertencem a um escritório. Clientes do portal não acessam este módulo.

## Publicação e ativação

1. Na publicação autorizada, aplique as migrations com `npx prisma migrate deploy` no ambiente de destino. A migration `20261019210000_helpdesk` cria somente tabelas novas e suas chaves; não importa dados do Hub.
2. Publique o build normal do Connect, mantendo o volume persistente `storage/`.
3. Em **Configurações → Setores e módulos**, no setor Tech, encontre **Chamados**. Escolha um setor ativo que será responsável pelo atendimento e habilite o módulo. Ele nasce desligado e continua sujeito aos módulos liberados pelo plano contratado.
4. Em **Configurações → Setores e módulos → Chamados internos** (`/admin/modulos/helpdesk`), escolha os setores solicitantes. Marque os setores que podem abrir chamados. A seleção começa vazia; administradores continuam podendo abrir.
5. Em **Chamados → Configurar** (ícone de engrenagem), revise as categorias, os prazos e os setores. A tela tem três abas, por endereço (`?aba=categorias|prazos|setores`, padrão Categorias) — veja **Configurar chamados** abaixo.

Chamados começa desativado no controle de módulos. Ao ativá-lo, o atalho aparece para quem tem acesso, sem uma ocultação adicional por padrão no menu Geral. Personalizações de visibilidade feitas explicitamente pelo administrador continuam sendo respeitadas.

Desde 12/11/2026 (funcionalidade-640), um ou mais setores administram os chamados: o padrão é o dono do módulo (`TenantModule.sectorCode`) e os outros são os setores ligados (`TenantModuleSector`), escolhidos pelo administrador em **Chamados → Configurar**. Cada chamado guarda o setor que o atende (`handlingSectorCode`): a equipe desse setor vê e atende o chamado, e o administrador vê todos. Um setor com chamado em aberto só sai da lista depois de a equipe redirecionar esses chamados. Se um setor deixar de administrar, a equipe dele continua vendo os chamados que ficaram com ele, mas não atende mais; o administrador redireciona o que restou.

Para desativar, desligue o módulo em Módulos. Telas, ações e downloads ficam indisponíveis; chamados, anexos e rascunhos permanecem guardados. Reverter a versão da aplicação não exige apagar as tabelas adicionadas. Não remova a migration nem limpe históricos para fazer rollback.

## Quem vê e quem escreve

- Usuários de setores liberados abrem chamados, mesmo sem papel de gestor. O setor ativo no cabeçalho é um filtro de navegação, não uma concessão de acesso.
- Desde 27/10/2026, só a equipe do setor responsável e os administradores veem a fila inteira e as abas **Em Fila**, **Aguardando Usuário** e **Em Pausa**. Os demais veem só o que abriram, em **Abertos** e **Histórico**; o gestor do setor (coordenador) vê também tudo o que o setor dele abriu.
- Na lista desses usuários, o chamado que aguarda a resposta do solicitante fica destacado ("Aguardando sua resposta"), com um aviso no topo. Quem abriu recebe a notificação **Chamado aguardando sua resposta** quando o chamado entra nessa situação.
- A equipe do setor responsável atende a fila inteira, se adiciona como responsável (o **Adicionar** de Responsáveis, no chamado), muda a situação e registra mensagens e notas internas.
- O gestor responsável também adiciona e retira responsáveis e participantes, reordena a fila pelas setas de subir e descer na aba Em Fila da lista (a ordem vale para todos), ajusta prazos com justificativa e configura as políticas de SLA.
- Administradores têm acesso amplo. Somente leitura consulta, mas não modifica. Assinatura em somente leitura bloqueia gravações e análise por IA.
- Aprovadores selecionados consultam o chamado que precisam decidir. O solicitante não aprova a própria abertura.
- Notas, checklist e anexos internos só são entregues aos perfis com consulta interna. O download repete a autorização no servidor.

Remover um setor solicitante impede novas aberturas, preservando o acompanhamento dos chamados anteriores. A inclusão como responsável não substitui o vínculo com o setor atendente.

### A regra do escritório: quem abre e quem vê (04/12/2026, FUN-1071)

Uma regra para o escritório inteiro, na aba **Acesso** de Configurar chamados, em cartões de escolha. Só o administrador do escritório muda (`salvarRegraDoEscritorio`, tabela `helpdesk_acessos`); sem linha, vale o de sempre. As regras puras ficam em `src/lib/chamados/regraDoEscritorio.ts`.

- **Quem pode abrir chamado:**
  - **Todos do escritório** (padrão): o chamado vai direto para a triagem e a fila.
  - **Só a coordenação:** abre quem coordena algum setor, o administrador e a equipe que atende os chamados. Os outros veem "Neste escritório, quem abre chamado é a coordenação" e pedem ao coordenador.
  - **Todos, com aprovação da coordenação:** o chamado de quem não coordena o setor de onde sai espera a coordenação desse setor (ou o administrador) aprovar. Só então entra na fila. Se a categoria também pede aprovação, a dela vem depois da do escritório (`HelpdeskApproval.origem`: `ESCRITORIO` e depois `CATEGORIA`). O coordenador que abre pelo próprio setor não passa pela aprovação do escritório. Sem ninguém para aprovar, o chamado segue como sem a regra.
- **Quem vê os chamados de um setor:**
  - **Quem abriu e a coordenação** (padrão): cada pessoa vê os que abriu; o coordenador, todos do setor.
  - **Todo o setor:** quem é do setor vê os chamados que o setor abriu, sem responder neles.
- A equipe que atende, o administrador e a Diretoria continuam vendo tudo.
- **A fila só recebe o aprovado:** desde 04/12/2026 o chamado em **Aguardando aprovação** saiu da aba **Em Fila** e aparece em **Aguardando** (era "Aguardando Usuário"), junto do que espera quem pediu.

## Abertura e revisão por IA

### Como é desde 16/11/2026

O Novo chamado tem duas etapas (funcionalidade-702):

1. **Pedido.** Setor de origem, prioridade, descrição e anexos. Não há campo de título, categoria nem setor.
2. **Revisão.** Ao clicar em **Continuar**, a IA lê o pedido uma vez (`src/lib/chamados/revisao.ts`, rota `POST /api/chamados/revisao`) e propõe o título, a categoria e até três perguntas. A pessoa edita o título, confirma ou troca a categoria (ou escolhe **Deixar para a equipe classificar**) e responde às perguntas se quiser. Responder é opcional.

Com dois ou mais setores administrando, a revisão também mostra o **setor que vai atender**, proposto pela IA (funcionalidade-709). Se a IA ficar em dúvida, ela não escolhe: mostra uma pergunta que ajuda a decidir, e a pessoa escolhe o setor. Sem setor escolhido, o chamado não abre pela revisão.

Enquanto a IA lê o pedido, **Abrir sem esperar** abre o chamado como foi escrito, sem a revisão. Se a IA não responder, a etapa 2 abre sem sugestão, e a pessoa ainda confere o título.

O chamado nasce na hora, em **Aguardando triagem** (desde 10/11/2026, melhoria-575). A triagem roda depois da resposta (`src/lib/chamados/triagem-servidor.ts`):

- confere se algum robô, site ou app do Orquestrador já faz o pedido. Só aponta o item quando a IA diz que ele faz a ação pedida (bug-700);
- classifica o chamado, a não ser que a pessoa tenha passado pela revisão. Nesse caso vale a categoria confirmada, ou "a equipe classifica", e a IA não é perguntada de novo. O que foi aprovado fica em `_revisao`, no rascunho;
- as respostas às perguntas entram no fim da descrição, sob "Respostas às perguntas da triagem:".

- sem a revisão, com dois ou mais setores, a triagem pergunta à IA para qual setor o chamado vai. O chamado nasce no setor padrão e, se a IA escolher outro, vai para ele, com o evento "A triagem automática enviou o chamado para…" e o aviso à equipe nova. Na dúvida, fica no padrão.

### Enviar para outro setor

Desde 16/11/2026 (funcionalidade-709) o envio tem dois tipos, escolhidos pela equipe do setor que atende ou pelo administrador:

- **Para o outro setor continuar**: o setor de antes fez a parte dele. O chamado vai para o outro setor, e o de antes passa a **acompanhar** (`HelpdeskTicketSector`): vê o chamado, inclusive o que é interno, e é avisado das mudanças de situação, mas não atende. O que o outro setor precisa fazer é obrigatório.
- **O chamado está no setor errado**: o setor de antes sai, como era até 12/11.

Nos dois, os responsáveis saem, a equipe nova e quem abriu são avisados, e a linha do tempo mostra o tipo. Se o chamado voltar para um setor que acompanha, esse setor volta a atender e deixa de só acompanhar.

A revisão não grava nada: só o envio grava. Ela usa o agente **Triagem de chamados** e os mesmos tetos, com limite de dez revisões por pessoa por minuto.

### Como era até 10/11/2026

Os parágrafos abaixo descrevem a abertura com conversa e parecer, que saiu em 10/11/2026. Ficam como registro: os chamados daquele período guardam o parecer, e a equipe o lê na tela do chamado.


Preencha o setor de origem, o título e a descrição. A abertura não exige escolher categoria: ao enviar, a IA identifica o grupo e a categoria pelo conteúdo e pelas respostas do solicitante. O rascunho aceita categoria vazia e pode ser retomado pela lista. Campos e evidências específicos aparecem depois da classificação e continuam obrigatórios antes da abertura. O texto original é preservado.

No primeiro rascunho, o servidor prepara a lista padrão: **Desenvolvimento** (10 categorias), **Infraestrutura** (7) e **Suporte** (7), conforme `src/lib/chamados/catalogo.ts`. A preparação reutiliza nomes existentes, vincula categorias soltas ao grupo e preserva formulários, anexos, checklists, aprovações e desativações. Não altera chamados antigos nem exige nova migration. Grupos organizam a lista; a IA escolhe somente folhas ativas, com pais ativos. A lista e o detalhe mostram **Grupo › Categoria**; o filtro de um grupo inclui seus descendentes. A equipe pode corrigir a classificação em **Editar dados**.

Se não houver resposta válida de nenhum provedor ou faltar contexto para classificar, fica **A classificar**. O usuário pode detalhar o texto e tentar novamente ou enviar para classificação pela equipe. O sistema não inventa uma categoria. Essa categoria de contingência precisa permanecer ativa. Classificações ficam registradas no rascunho e no evento de abertura; editar título, descrição ou setor invalida a classificação anterior.

O rascunho não entra na fila, não inicia SLA e não gera pedido de aprovação nem notificações de atendimento. A conversa e o parecer ficam persistidos e são consultáveis no chamado após a abertura.

A IA verifica informação suficiente para **iniciar** o atendimento. Considera campos, descrição, evidências legíveis e respostas anteriores; não julga gramática nem exige diagnóstico técnico. Se faltar contexto, o chat apresenta perguntas. Cada resposta faz uma avaliação; não existe laço automático de chamadas. Perguntas idênticas já apresentadas são descartadas; se nenhuma pergunta nova restar, a análise fica indisponível e mantém o envio opcional. Com contexto suficiente, a abertura é concluída automaticamente.

**Enviar mesmo assim** dispensa a aprovação da IA. Se a análise estiver indisponível, use **Tentar análise novamente** ou **Enviar sem análise**. Essas opções não dispensam campos ou anexos obrigatórios nem aprovações de negócio.

Alterações nos dados ou anexos invalidam o parecer anterior. Escritas usam versões; duas abas não sobrescrevem silenciosamente o mesmo rascunho/chamado. A finalização é transacional e única por rascunho. Uma resposta atrasada da IA não envia uma versão que foi alterada. Se a conexão cair durante uma operação, recarregue para reconciliar o estado salvo antes de tentar novamente.

### Configuração da IA

1. Em **Integrações → Inteligência artificial**, cadastre a chave do próprio escritório — **OpenAI ou Anthropic**; o provedor configurado é a primeira tentativa. Ela permanece criptografada no servidor; não existe chave global neste módulo.
2. Na administração de agentes, habilite **Triagem de chamados** (`triagem_chamados`). O agente nasce desligado, usa a faixa `rapido` do catálogo (o modelo rápido do provedor configurado, o mesmo dos outros agentes dessa faixa) e aceita os overrides de modelo existentes.
3. Revise os tetos: padrão de **R$ 100 e 2.000 chamadas mensais**. A fundação existente controla consumo e auditoria das execuções.

Para usar a alternativa, um administrador acessa **Chamados → Configurar → IA alternativa para chamados**, cria uma chave em [Groq → API Keys](https://console.groq.com/keys), salva a chave e marca **Usar Groq quando a IA principal estiver indisponível**. A chave pertence ao escritório, fica cifrada em `TenantIntegration.configEnc` com a chave de instalação existente e nunca volta à tela. Atualização com campo vazio preserva a chave. Salvar a configuração não liga o agente: mantenha **Triagem de chamados** habilitado. Não é necessário instalar SDK ou mudar variáveis globais.

Em falha da IA principal (inclusive chave ausente), há uma tentativa na Groq com `openai/gpt-oss-20b`, JSON Schema estrito e timeout de 20 segundos. O fallback atende tanto classificação quanto revisão, somente com texto: não envia binários, não afirma ler anexos e marca a cobertura como ilegível. A disponibilidade e os limites gratuitos dependem do [plano e limites da conta Groq](https://console.groq.com/docs/rate-limits). Não há cadastro automático de conta/chave nem garantia de uso gratuito em conta paga. O formato segue a [documentação de saída estruturada da Groq](https://console.groq.com/docs/structured-outputs).

Agente desligado e tetos atingidos bloqueiam ambos os caminhos. Tentativas da Groq têm histórico em `IntegrationRun`, sem texto do chamado, chave ou corpo do erro; seu total mensal soma ao consumo de chamadas do agente antes de novas tentativas. Classificação e revisão são chamadas separadas e compartilham os tetos. Falha dos dois provedores preserva o envio opcional. Modelos externos precisam ser homologados com casos fictícios após cadastrar as chaves; testes simulados não comprovam acesso real.

Com OpenAI, a chamada usa Responses API com JSON Schema estrito e `store: false`; com Anthropic, Messages API com saída estruturada (`output_config.format` JSON Schema). Nos dois: teto de tokens de saída, validação Zod, timeout de 30 segundos, resposta incompleta ou recusada vira indisponível, e no máximo dez avaliações por usuário/escritório por minuto. Custo e tetos mensais passam pela mesma fundação de agentes (`executarAgente`). Não há repetição automática de chamadas pagas. `store: false` não substitui a política de retenção da conta da API; na Anthropic, a retenção é a da conta. Como o Anthropic só lê PDF, imagem e texto, DOCX (texto) e XLSX (até mil linhas por aba) são convertidos em texto no servidor antes do envio; o que não puder ser convertido vai como aviso e o modelo marca o anexo como ilegível. O limite por minuto acompanha a implantação atual em uma instância; precisa de armazenamento compartilhado se o Connect passar a usar várias réplicas.

### Pela Ceci, no chat do canto da tela

Desde 03/11/2026, toda Ceci da equipe (a de cada setor e a da Ajuda) consulta o Ops Center e abre chamado quando a conversa pede (`src/lib/ia/ferramentas-tech.ts`):

- **`sistemas_do_ops_center`** responde "já existe algo que faz X?", "quem cuida de Y?" e "o robô Z está funcionando?". Quem vê o Ops Center recebe a situação dos robôs (no ar, sem comunicação, desativado), os arquivos do dia e o último erro. Quem só pode abrir chamado recebe o mesmo catálogo que a triagem já mostra: itens ativos, o que fazem e o responsável.
- **`categorias_de_chamado`** devolve as categorias folha ativas (**Grupo › Categoria**), os campos e anexos que cada uma pede e os setores de onde a pessoa pode abrir. É a mesma regra do campo Setor da tela Novo chamado (`setoresQuePodemAbrir`).
- **Campos da categoria (02/12/2026, funcionalidade-981):** `propor_abrir_chamado` tem conferência antes do cartão (`preparar`): faltando campo obrigatório ou com resposta inválida (`problemasDosCampos`, `src/lib/chamados/regras.ts`), a proposta volta ao modelo com o que falta, e a Ceci pergunta, um por vez; categoria que pede anexo não vira cartão (a pessoa abre pela tela). Na tela Novo chamado, a revisão mostra **O que esta categoria pede** — os campos e os anexos da categoria escolhida —, e a abertura recusa a categoria confirmada sem eles; os anexos enviados ali levam a chave do pedido (`attachmentKey`), e o chamado guarda só as respostas da categoria escolhida (`dadosDaCategoria`).
- **`propor_abrir_chamado`** não grava. Vira um cartão no chat com categoria, título, descrição, setor e prioridade. A categoria e o setor aparecem pelo nome lido do banco. O chamado só é aberto quando a pessoa clica em **Abrir chamado**. O clique chama `abrirPelaCeci`: mesmo rascunho e mesma finalização da tela, com as mesmas regras de abertura, origem, categoria, formulário e aprovação. A triagem não reclassifica, porque a categoria foi confirmada na conversa (o evento de abertura registra `origem: "ceci"`). O rascunho que a pessoa deixou aberto na tela não é descartado. Categoria com anexo obrigatório não é proposta: a Ceci manda abrir pela tela.

Prompts, documentos e corpos de erro do provedor não são gravados nos logs da triagem. O histórico é dado funcional, protegido pelo acesso ao chamado. Conteúdo fornecido pelo usuário é tratado como dado não confiável, sem ferramentas, comandos ou navegação por links.

## Cópia no Hub

> Sai depois da migração dos chamados do Hub (07/12/2026, MIG-1189): o que tirar e como desligar antes está em [CHAMADOS-MIGRACAO-DO-HUB.md](./CHAMADOS-MIGRACAO-DO-HUB.md).

Desde 17/11/2026 (funcionalidade-711), o chamado aberto no Connect também abre no Hub, **só de ida**: a equipe continua atendendo no Connect, e o chamado guarda o link do de lá (linha **No Hub** nos dados do chamado).

- **Quando vai:** quando a triagem conclui (`src/lib/chamados/triagem-servidor.ts` → `levarAoHub`), já com o título e a categoria da triagem ou da revisão. Os chamados de antes não vão.
- **O que vai:** título, descrição, categoria (pelo nome; "A classificar" não vai), setor que pediu, setor que atende, prioridade, quem abriu (nome e e-mail), o protocolo curto e o link do Connect. O de-para é do Hub: categoria e setor com o mesmo nome; sem par, os padrões `CONNECT41_TICKET_CATEGORY_NAME` e `CONNECT41_REQUESTER_SECTOR_NAME` de lá. Quem abre no Hub é o usuário de sistema (`CONNECT41_SYSTEM_USER_EMAIL`).
- **Hub fora:** o chamado abre normal no Connect, fica pendente (`hubPending`) e o motor de alertas tenta de novo a cada 15 minutos, até 8 vezes. O motivo da última falha fica em `hubLastError` e no log (`[chamados] Hub, chamado …`). O Hub não duplica: o mesmo chamado do Connect devolve o que já existe.
- **Para ligar:** no Connect, `HUB_API_URL`, `HUB_SERVICE_TOKEN` (o token de integração do Hub, com escopo `connect41`), `HUB_CHAMADOS_ESCRITORIO` (o slug do escritório que manda, ex.: `41tech`) e `APP_PUBLIC_URL` (para o link de volta). No Hub, a rota `POST /api/integrations/connect41/tickets` (branch `feat/connect41-chamados` do 41-Tech-Hub) e as variáveis `CONNECT41_*` que a tela de login já usava. Sem as três primeiras, nada vai ao Hub.

## Histórico do Hub

> **Desde 07/12/2026 (MIG-1189):** os chamados do Hub passam a ser **chamados do Connect**, trazidos por `scripts/chamados/migrar-do-hub.ts`, na lista normal de `/chamados` com a marca **Hub** e o filtro **Origem**. `/chamados/configuracoes/historico` leva para `/chamados?aba=historico&origem=hub`. A cópia no Hub e o "Trazer do Hub" saem depois que a migração rodar na produção. Plano, passo a passo e a lista do que sai: [CHAMADOS-MIGRACAO-DO-HUB.md](./CHAMADOS-MIGRACAO-DO-HUB.md). Os casos abaixo continuam como exemplos da triagem.

Desde 17/11/2026, os chamados antigos do Hub viram **casos** para a triagem por IA aprender (`HelpdeskHistoricCase`, `src/lib/chamados/historico*.ts`). Não são chamados: não entram na fila, no SLA, nos indicadores nem na numeração.

- **Trazer:** em Chamados › Configurar › **Histórico do Hub**, o botão "Trazer do Hub" busca os chamados na rota `GET /api/integrations/connect41/historico` do Hub (branch `feat/connect41-chamados` do 41-Tech-Hub), com a mesma configuração da cópia no Hub. Os que vieram do próprio Connect ficam de fora; os já trazidos não se repetem. Senha (com ":" ou "="), e-mail, telefone e CPF/CNPJ saem do texto antes de gravar.
- **A IA lê** cada caso depois da resposta (`after()`), e o motor de alertas lê o que sobrar, 40 por vez: escreve o pedido e a solução em 1 ou 2 frases e sugere a categoria do Connect, olhando também as respostas da equipe. Três falhas seguidas mandam o caso para a revisão sem sugestão.
- **Situação:** a IA concorda com a categoria de quem pediu → **Confirmado** sozinho; discorda, não sabe ou o Hub não tem par → **A revisar**; texto que não deixa entender o pedido → **Descartado**.
- **Revisão:** quem gerencia os chamados escolhe, em cada caso a revisar, a categoria de quem pediu, a sugerida, outra, ou descarta. Dá para mudar depois um confirmado ou descartado.
- **Por que revisar:** na contagem de 17/11 (262 chamados de 16/03 a 16/11/2026), a equipe nunca corrigiu a categoria escolhida no Hub, então ela não serve de gabarito sozinha.
- **Exemplos na triagem (melhoria-766, 17/11/2026):** a classificação da triagem e a revisão antes de abrir recebem até 5 casos confirmados parecidos com o pedido, com a categoria que a equipe deu (`exemplosParaATriagem`, `casosParecidos`). Parecido = palavras em comum, pesando mais as raras; sem exemplo que valha, a IA classifica como antes, e falha na busca não segura a triagem. Nos 249 casos do Hub, com a reclassificação abaixo, o primeiro exemplo tem a categoria certa em 45% das vezes e algum dos cinco em 70% — é pista para a IA, não a decisão.
- **Categorias do histórico:** a análise dos 250 casos (17/11/2026) mostrou três assuntos espalhados por várias categorias, que viraram categorias no catálogo: **Suporte › Sistema Domínio** (o sistema contábil, 40 casos em 12 categorias), **Infraestrutura › Certificado Digital | Assinadores** e **Suporte › Acessórias | E-mails e Tarefas**. O texto da triagem, da revisão e da leitura do histórico explica as três (`DICAS_DAS_CATEGORIAS`). Os casos já confirmados desses assuntos foram passados para elas por UPDATE, depois do deploy.

## Arquivos

No chamado, os arquivos vão junto com a mensagem: o clipe abre o seletor (vários arquivos de uma vez) e **Ctrl+V** cola prints e arquivos na caixa de texto. Cada arquivo sobe antes da mensagem e fica ligado a ela (`HelpdeskAttachment.commentId`); a mensagem pode ser só de arquivos. "Somente a equipe" vale para a mensagem e os arquivos dela. Os arquivos da abertura aparecem na solicitação.

Upload autenticado de um arquivo por requisição, até 10 MB. Na abertura, até vinte anexos. Formatos: PDF, PNG/JPG, DOCX, XLSX, TXT, CSV, ZIP, MP4 e WEBM. Tipos são conferidos no servidor. Os arquivos ficam em `storage/helpdesk/<tenantId>/`, fora de `public/`, com nomes internos aleatórios.

A análise considera até cinco arquivos, 10 MB por arquivo e 20 MB no total, priorizando as evidências obrigatórias. ZIP e vídeos são guardados para atendimento, mas não interpretados pela IA. Arquivos ilegíveis ou ignorados aparecem na cobertura do parecer. DOCX tem cobertura de texto; XLSX/CSV têm cobertura parcial de até mil linhas por aba, sem gráficos embutidos. Não presuma que um anexo ignorado foi validado.

Falha na transação de upload desfaz o arquivo recém-gravado. Não existe rotina de limpeza automática de rascunhos ou histórico. Mantenha backup do banco e do volume de arquivos em conjunto.

## Configurar chamados

Desde 02/12/2026 (melhoria-964) a tela `/chamados/configuracoes` é de quem gerencia os chamados e tem três abas (o botão **Histórico do Hub** do cabeçalho saiu em 07/12/2026, MIG-1189 — ver "Histórico do Hub" acima):

- **Categorias** — tabela agrupada pelo grupo (a categoria-pai; as raízes com filhas são os grupos, e as raízes sem filhas vão em **Sem grupo**) com as colunas Categoria, **O que a IA pergunta** (os rótulos de `formSchema`, até três), Aprovação, **Chamados nos últimos 90 dias** (pela data de abertura) e Situação. Abrir a aba prepara a lista padrão (`prepararCatalogo`), como o primeiro rascunho. **Nova categoria** e o clique na linha abrem o painel lateral: nome, grupo, ativa, perguntas da IA (rótulo, tipo, obrigatória e, no tipo Lista, as opções separadas por ";"), anexos (`requiredAttachments`) e aprovação (nenhuma, coordenação de quem pede ou pessoas específicas). O painel grava por `salvarCategoria` (`src/lib/chamados/configuracao.ts`) e devolve como vieram o modelo da descrição, o modo de aplicá-lo, o checklist, as regras e a ajuda de cada campo e os formatos de cada anexo. A chave de uma pergunta ou anexo que já existe não muda (as respostas dos chamados antigos estão nela); a nova sai do rótulo (`chaveNova`).
- **Prazos** — uma tabela, uma linha por prioridade, com **Primeira resposta** e **Resolução** em horas úteis (aceita fração, como 1,5) e um **Salvar prazos** que grava as quatro numa transação (`salvarPoliticas`). O banco segue em minutos úteis; sem política gravada, vale o padrão (`SLA_PADRAO`).
- **Acesso** (era **Setores** até 04/12/2026, MEL-1070) — **Quem atende** (os setores que administram os chamados e o padrão, veja acima) e **Quem abre e quem vê** (a regra do escritório, FUN-1071). O endereço antigo `?aba=setores` abre Acesso.

A categoria criada entra na hora no **Novo chamado** e na triagem: as duas leem as categorias ativas do banco (`categoriasClassificaveis`), e não a lista do código. Regras da gravação: o nome não repete no escritório; uma categoria da lista padrão (`catalogo.ts`) não troca de nome e a filha dela não fica sem grupo, porque `prepararCatalogo` recria pelo nome; o grupo é uma raiz (não "A classificar") e um grupo não entra em outro. **A classificar** aparece na tabela sem edição. Os grupos não se editam pela tela.

## Atendimento e SLA

O fluxo mantém as situações do Hub: Aberto, Na fila, Em andamento, Aguardando usuário, Aguardando aprovação, Aguardando requerente, Em espera, Resolvido e Cancelado. O solicitante responde publicamente nas situações de espera correspondentes; a resposta devolve o atendimento à equipe.

Desde 02/12/2026 (funcionalidade-980), o SLA começa quando o chamado fica com o setor: no fim da triagem, na abertura sem triagem ou na aprovação (era só em **Em andamento**, posto à mão). A situação acompanha o que a equipe faz: **assumir**, ganhar responsável ou mandar a **primeira mensagem pública** tira o chamado de Aberto/Na fila para **Em andamento**; a primeira mensagem pública da equipe marca a primeira resposta do ciclo. O calendário é o do Hub — segunda a quinta das 08h às 18h e sexta das 08h às 17h, em Brasília, sem expediente nos fins de semana — **e sem os feriados do escritório**. Não usa o horário visual da Agenda nem depende do fuso do servidor. Os valores iniciais, em minutos úteis (a tela mostra em horas), são:

| Prioridade | Primeira resposta | Resolução |
|---|---:|---:|
| Baixa | 1.440 | 10.080 |
| Média | 480 | 4.320 |
| Alta | 240 | 1.440 |
| Urgente | 60 | 480 |

As situações de espera pausam o ciclo. A retomada acrescenta o tempo útil da pausa ao prazo calculado; um prazo ajustado manualmente é preservado. A primeira resposta é a primeira mensagem pública da equipe no ciclo (era gravada igual ao começo, e o indicador dava sempre no prazo). Alterar uma política vale para ciclos futuros, sem reescrever os anteriores.

Resolver pede a **solução** e a confirmação da categoria (não resolve em "A classificar"); cancelar pede o **motivo** (funcionalidade-980, 1ª parte). O chamado guarda a categoria de abertura e a de encerramento.

**Régua e fechamento (02/12/2026, funcionalidade-980, 3ª parte):** o chamado que espera quem pediu (Aguardando usuário/requerente) recebe lembrete no 2º e no 4º dia útil e, sem resposta, é resolvido no 5º com o texto "Encerrado por falta de retorno…". O Resolvido aceita a resposta de quem pediu por 3 dias úteis — a resposta reabre direto, em Em andamento, com prazo novo —; depois fica **Fechado** (`finalizedAt`), e Fechado não reabre: abre-se outro chamado. Os dias se ajustam em Configurar › Prazos › Lembretes e fechamento (`HelpdeskRegua`); o agendador dos alertas roda a régua (`rodarReguaDosChamados`). O pedido de reabertura com decisão do gestor saiu da tela; os pedidos pendentes de antes seguem para a decisão. Mudar para categoria que exige aprovação cria um novo pedido e pausa o atendimento; uma aprovação pendente precisa ser decidida antes de trocar a categoria novamente.

A conversa do chamado é uma linha do tempo única: mensagens, arquivos e eventos (situação, responsáveis, prazo, aprovação, fila…) em ordem, cada evento com quem fez e o quê. Notas e eventos internos aparecem marcados e só para quem tem consulta interna.

Na lista, a busca escolhe onde procurar — **Chamado** (título, descrição ou protocolo), **Setor** (solicitante) ou **Responsável** — e **Atribuídos a mim** fica junto da busca. Os parâmetros antigos `prioridade`, `categoria`, `setor` e `responsavel` continuam aceitos no endereço.

Indicadores e filtros respeitam o mesmo acesso da lista. Os tempos médios de encerramento são horas corridas; os prazos de SLA usam minutos úteis. A posição apresentada na lista é relativa ao recorte visível da pessoa.

## Notificações, alertas e diagnóstico

Eventos são persistidos junto com a operação, e as notificações saem após o commit, pelo sino/push existentes. O identificador estável por evento/destinatário evita duplicações. Falha de entrega mantém o evento pendente para retomada pelo motor de alertas. A mensagem de notificação não contém o corpo de uma nota interna, e o autor não recebe o próprio aviso.

O agendador já existente verifica SLA e retoma entregas pendentes apenas com o módulo ativo. Os avisos são a 75% do prazo e no vencimento, da primeira resposta e da resolução, um por aviso e ciclo (era só a resolução vencida). Nenhum agendador adicional é instalado.

Problemas comuns:

- **Módulo não aparece:** conferir plano, ativação, setor responsável ativo e seleção dos setores solicitantes. A configuração de visibilidade do menu Geral também pode esconder o atalho sem alterar permissões.
- **Não há categoria:** a lista padrão é preparada no primeiro rascunho; conferir se suas categorias e grupos estão ativos.
- **Não há aprovador:** cadastrar outra pessoa ativa ou um gestor do setor de origem. O solicitante é excluído da escolha de aprovadores.
- **A versão mudou:** atualizar a página; o sistema preserva a alteração confirmada e recusa sobrescrever a versão anterior.
- **IA indisponível:** conferir a chave principal, a alternativa Groq, o agente e os tetos. Sem classificação, o usuário pode enviar como A classificar.
- **Arquivo indisponível:** conferir o volume persistente e restaurar banco/arquivos do mesmo backup, preservando os registros.

## Verificações locais

`npm run test:helpdesk` executa regras e contratos simulados. A suíte de integração fica pulada sem configuração explícita; nunca utiliza `DATABASE_URL` de produção.

**Bateria da triagem (02/12/2026, TES-982):** `scripts/bateria-triagem.ts` passa cinco pedidos por categoria do catálogo padrão (`scripts/bateria-triagem/casos.ts`) pela classificação real da triagem (`classificar`, com os exemplos do histórico e a chave de IA do escritório) e escreve o relatório: categoria esperada × categoria da IA, taxa de acerto por categoria e os erros com a descrição usada (`montarRelatorio`, `src/lib/chamados/bateriaDaTriagem.ts`). Não abre chamado nem avisa ninguém; cada caso deixa só a execução do agente `triagem_chamados`. Roda apenas num banco cujo nome termina em `_verificacao` (outro, só com `--banco <nome>`). O modo de rodar está no cabeçalho do script.

Para o banco real descartável, crie um contêiner exclusivo, sem volumes de produção:

```powershell
docker run --rm --detach --name connect41-helpdesk-test --publish 127.0.0.1:33379:3306 --env MYSQL_ROOT_PASSWORD=helpdesk-fixture --env MYSQL_DATABASE=connect41 mysql:8.0 --skip-log-bin
$env:HELPDESK_TEST_DATABASE_URL = 'mysql://root:helpdesk-fixture@127.0.0.1:33379/connect41'
npm run test:helpdesk:db
$env:DATABASE_URL = $env:HELPDESK_TEST_DATABASE_URL
npm run build:local
npm run test:helpdesk:ui
docker stop connect41-helpdesk-test
```

Os scripts recusam qualquer destino fora de localhost:33379/connect41. O primeiro gera o schema somente quando o banco está vazio; não apaga tabelas existentes. O segundo usa sessão e pessoas fictícias, agente sem chave, servidor temporário na porta 33380 e Chromium/Edge headless. Ele encerra apenas o servidor que criou e guarda capturas e diagnóstico em `.local/helpdesk/`, ignorado pelo Git. A interface roda sobre uma cópia do pacote standalone do último build local, sem copiar `.env` ou `storage` e sem herdar credenciais de integração do terminal. Isso verifica o pacote real e não disputa o cache de um `next dev` já aberto. Refaça o build após alterar o código. Reserve a porta 33380 para o teste.

Complete também `npm test`, `npm run lint`, `npx tsc --noEmit` e `npm run build:local`. Para verificações que possam executar código de servidor, use `DATABASE_URL` explicitamente apontada para o contêiner de teste. Testes simulados e de banco não homologam respostas de um modelo real; essa avaliação deve usar casos fictícios e uma configuração de IA (OpenAI ou Anthropic) autorizada antes da ativação.

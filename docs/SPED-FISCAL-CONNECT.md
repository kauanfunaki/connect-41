# SPED Fiscal no Connect

As quatro áreas são independentes: Classificação, Apuração, Fechamento e Gerar SPED.

## Menu do Fiscal (desde 04/12/2026, MIG-1056)

O menu do setor Fiscal segue a barra do SPED Generator, para quem vem de lá não estranhar: **Progresso** solto e os grupos **Dados**, **SPED**, **Contribuições**, **Entrega** e **Operação**, com os nomes e a ordem do SPED Generator. O grupo que no SPED Generator se chama "Fiscal" aqui é **SPED**, porque o setor já é o Fiscal. Contábil e Financeiro, que estão na barra do SPED Generator, são do Contábil e do BPO.

O "Financeiro" do SPED Generator é a **Prévia de fechamento** do BPO desde 05/12/2026 (MIG-1084): item solto no alto do menu do BPO, em `/previa-de-fechamento`, com o módulo `bpo_previa_fechamento`. Era a "Conferência fiscal" do Fiscal (`/sped-fiscal/motor/conferencia`, que agora leva para lá); o `fiscal_conferencia` ficou no catálogo só pelas linhas do banco, fora do menu e de Setores e módulos.

Entram só as telas que o Connect já tem (abordagem A da página de opções: telas novas em fases, sem link para o SPED Generator). A regra está em `menuDoFiscal` (`src/lib/fiscal/menu-sped.ts`), e cada tela só aparece com o módulo dela ligado:

| Grupo | Tela (nome do SPED Generator) | Abre no Connect |
|---|---|---|
| — | Progresso | o Progresso do mês (`/sped-fiscal/motor`), da empresa da faixa "Trabalhando em" e da competência do alto. Desde 06/12/2026 (MEL-1132, seções 5 e 7, alternativa A) é também a Cobertura e as Questões fiscais do mês: no alto, CT-e de saída e NF-e de entrada contra o mês anterior, com o veredito e os motivos do motor, o "Apurar cobertura" (`agir` no acervo e o token de escrita) e o CT-e por dia e por série num bloco recolhido; sem cobertura, cada tipo diz "Nada ainda" e leva a Enviar documentos. Depois as etapas Documentos, Classificação, Apuração, SPED e Entrega numa faixa, cada uma levando à sua tela (a Entrega diz quantas questões abertas a travam); o cartão Questões do mês (abertas, "Nova questão", Responder e Reabrir; as respondidas recolhidas; "Ver todas as questões"); e embaixo, carregando depois, as extrações do mês (erros de extração e as importações com documentos da competência) e a cobertura dos 12 meses do ano
| Dados | Importações, Enviar documentos | Enviar documentos (`/sped-fiscal/enviar`, fase 2), abas Importações e Enviar documentos; a quarentena do motor é a aba Recusados. O antigo `?aba=importacoes` de Documentos e importações leva para cá |
| Dados | Cobertura | virou o alto do Progresso em 06/12/2026 (MEL-1132): `/sped-fiscal/cobertura` leva ao Progresso com a empresa do estabelecimento e a competência; o antigo `?aba=cobertura` de Documentos e importações também. Sai do menu no PR do menu |
| Dados | Documentos | Documentos fiscais (sai do menu comum do setor), abas Documentos (com o "Baixar todos em ZIP" da lista filtrada, até 2.000 documentos) e Conferir uma lista de chaves (`?aba=chaves`, fase 4): No sistema, Só no catálogo, Não encontrada e Chave inválida, as não encontradas por emitente e mês, e o CSV e os XML para baixar |
| Dados | NFS-e | NFS-e (`/sped-fiscal/nfse`, fase 3), da raiz: a faixa (catalogadas, competências, sem XML e canceladas, pelo motor) e as abas Por competência (o resumo do motor), Retenções (CSRF, IRRF, INSS e ISS por competência e sentido, De/Até de até 12 meses e "Baixar planilha") e Notas (as NFS-e da competência). Retenções e Notas vêm do acervo do Connect: a retenção da NFS-e que chegou pelo índice do SPED, sem o XML, aparece como "não lida", nunca como zero |
| Dados | Contratos e recibos | Classificação › Documentos sem nota |
| SPED | Classificação, Apuração, Livros fiscais | as etapas do SPED (Livros fiscais é a visão Livro fiscal da Apuração) |
| SPED | De-Para CFOP, Regras | Regras e De-Para (`/sped-fiscal/regras`, fase 4, desenho B), só consulta, com o módulo `fiscal_configuracoes`: a aba De-Para CFOP (a padrão) com a busca por CFOP, definição ou descrição e a tabela Definição, Descrição e CFOPs; a aba Regras (`?aba=regras`) com os números (Regras, Sem procedência, Chaves ambíguas) e a tabela Tipo, Chave, Resultado, Descrição e Procedência. A fonte é o de-para e o desempate que a escrituração local usa (`src/lib/fiscal/sped/local/depara.json` e `desempate.json`, lidos por `src/lib/fiscal/sped/regras.ts`); o motor não tem as regras na API. Os arquivos não trazem a procedência de cada regra: o "Anotar" de cada linha (05/12/2026, para quem age em `fiscal_configuracoes`) grava a procedência e a observação no Connect (`sped_fiscal_rule_sources`, pela chave da regra: `cfop:<CFOP>`, `padrao:<CFOP>`, `ncm:<prefixo>:<definição>`), com quem anotou e quando; em branco, a anotação sai. Só o porquê: o que a regra faz continua vindo dos arquivos. Os antigos `?aba=depara`, `?aba=regras` e `?aba=cfop` das Configurações fiscais levam para cá |
| SPED | DCIP e DIME | DCIP e DIME (`/sped-fiscal/dcip-dime`, fase 3), só filiais de SC: o que vai para a DIME (Quadro 46, item 075 do Quadro 09 e Quadro 12) com o aviso dos lançamentos sem item da DIME, a lista dos lançamentos com "Remover" e o "Novo lançamento" numa janela. São os ajustes da apuração no motor (`ajuste_apuracao`): gravar pede o token de escrita. O antigo `?aba=dcip-dime` do ICMS e IPI do motor leva para cá |
| Contribuições | Parâmetros e ajustes, Fechamento, Demonstrativo, SPED Contribuições | a área Contribuições (fase 3, desenho B): o mesmo cabeçalho e a mesma faixa de abas em quatro rotas — Parâmetros e ajustes (`/sped-fiscal/motor/contribuicoes`, decisões por registro, ajustes do bloco M e parâmetros do motor), Fechamento (a etapa local `/sped-fiscal/fechamento`), Demonstrativo (`?aba=demonstrativo` do motor) e SPED Contribuições (`/sped-fiscal/gerar?obrigacao=contribuicoes`, com as 12 competências do ano). As abas levam a raiz ou a empresa e a competência (`src/lib/fiscal/sped/contribuicoes.ts`) |
| Entrega | SPED gerados, O que foi entregue | SPED gerados do motor (`/sped-fiscal/motor/entregas`, fase 2), abas SPED gerados, Validação (`?aba=validacao`, fase 4: o veredito, os números, o relatório no formato do PVA e o Validar/Revalidar; o número na aba são os nunca pré-validados) e O que foi entregue (`?aba=entregas`). SPED da Domínio fica de fora: a API do motor para o Connect não lê o arquivo da Domínio nem a comparação |
| Operação | Executar, Execuções, Erros | o Executar (`/sped-fiscal/executar`): "Gerar SPED" no alto, pela fila do Connect, e as abas Fila, Execuções (o histórico do motor) e Erros (os erros de extração do mês, com o Retentar erros) |
| Operação | Empresas | as empresas do Connect (`/empresas`). A ficha da empresa tem a aba SPED (fase 4, desenho A), para quem vê alguma tela do SPED e só em empresa com CNPJ: perfil (EFD), inscrição estadual, município IBGE e código na Domínio (0000/0005), o responsável com CPF e CRC (0100) e o código de receita e o dia de vencimento do ICMS (E116). Os sete primeiros são do cadastro da empresa e pedem escrita; os dois do ICMS são do perfil fiscal guardado no SPED, o mesmo do "Editar perfil fiscal", e pedem a gestão de `fiscal_configuracoes`. Sem segundo cadastro: quem altera é o usuário logado |
| Operação | Questões fiscais | Questões fiscais (`/sped-fiscal/questoes`, 05/12/2026), com o módulo `fiscal_operacao`: as perguntas ao fiscal, guardadas no Connect (`sped_fiscal_questions`; a API do motor não as tem). Raiz, estabelecimento e competência no alto; a questão vale para o estabelecimento ou a raiz toda, e para a competência ou qualquer uma. Os números Abertas, Respondidas e Bloqueiam a entrega filtram a lista (Pergunta, Empresa, Comp., Valor, Situação, Por); "Nova questão" abre a janela (pergunta, contexto, valor envolvido, empresa, competência e "bloqueia a entrega"), e cada linha abre o painel para responder ou reabrir (a resposta anterior fica). Quem pergunta e quem responde é o usuário logado. As abas SPED gerados e Validação da Entrega avisam quantas questões abertas bloqueiam a entrega da competência, com o link para elas. Desde 06/12/2026 (MEL-1132) as questões da empresa no mês ficam no Progresso; `/sped-fiscal/questoes` leva ao Progresso, e a lista da raiz inteira continua em `/sped-fiscal/questoes?todas=1` ("Ver todas as questões" no Progresso e o aviso da Entrega). Sai do menu no PR do menu |

Ainda sem tela no Connect, para as próximas fases: SPED da Domínio (sem fonte na API do motor). Os desenhos escolhidos para cada tela estão na página de opções de 04/12 (registrada no MIG-1056).

As etapas abrem com a empresa e a competência escolhidas. A empresa e o período ficam no topo do conteúdo, sem repetir as quatro áreas em abas na página. Trocar de empresa mantém a área aberta; os filtros específicos são reiniciados. O seletor segue a última empresa e o foco do BPO. O ano serve à análise; ao abrir Gerar SPED a partir de um ano, janeiro daquele ano aparece explicitamente para seleção do mês desejado.

Classificação, Apuração e Fechamento usam o banco e o servidor do Connect. Não precisam de integração SPED nem de TXT previamente gerado. A prévia fictícia anterior e as telas antigas continuam nos seus endereços, isoladas no grupo de rotas `(legado)`.

## Operação

1. Escolha a empresa e complete o Perfil fiscal: as obrigações e, para o EFD ICMS/IPI, o código de receita e o dia do vencimento do ICMS. UF, regime e inscrição estadual vêm do cadastro da empresa e aparecem no perfil só para leitura. O cadastro não decide uma obrigação em função da existência da empresa no motor. Para gerar o arquivo, complete no cadastro da empresa o endereço e a etapa "SPED fiscal": município IBGE, perfil, atividade e contabilista. O contabilista pode ficar como padrão do escritório.
2. Abra **Importar documentos e consultar resultados** em uma das três áreas locais. Envie XML, ZIP, TXT SPED, CSV ou XLSX no modelo fornecido. Cada envio aceita até 25 MiB. ZIP: até 2000 arquivos e 128 MiB descompactados. PDFs são anexos privados, sem extração automática.
3. Consulte os resultados de cada arquivo. A pausa aguarda o lote atual; cancelar preserva os registros anteriores. Retomar continua pelo cursor. Uma lease no banco evita dois executores para o mesmo item. O processamento avança em lotes de até 50 registros por solicitação, acionados pela tela; reabrir a tela permite retomar.
4. Classifique produtos individualmente ou em lote (desde 04/12/2026, MIG-1056, abas Produtos de entrada, A regra em vigor, Documentos sem nota e Decisões já registradas). Clicar num produto abre a decisão num painel à direita (destinação, CFOP de entrada, crédito PIS/COFINS, crédito de ICMS e as notas do produto), com **Gravar** e **Próximo a decidir**; quem decide é o usuário logado. A barra de lote, com produtos marcados, muda destinação, CFOP de entrada e crédito PIS/COFINS; o crédito de ICMS é só no painel. No lote, “manter” preserva as decisões anteriores e campos vazios não apagam informações. Destinação, CFOP e decisão de crédito PIS/COFINS valem para fornecedor/produto na raiz. O crédito de ICMS vale para estabelecimento e mês; no lote o valor é por produto. No ano, o valor é rateado pelo ICMS das competências, com resíduo preservado e parcelas não negativas. A opção de restaurar o crédito original remove o override, mantendo o histórico auditado.
5. Nos documentos sem nota, informe os dados, anexe o PDF importado, decida crédito e natureza, e confira o pagamento. Rejeição exige motivo. Contrato de locação é cadastro, não pagamento no faturamento.
6. Consulte a Apuração e faça os ajustes. No alto, sempre à vista, as conferências e o imposto a recolher de cada tributo; nas abas, Apuração (E110), Conferências, Saídas, Ajustes (E111), Entradas e Livros fiscais (`?vista=livro`). O E110 mostra o que a escrituração local já separa; os ajustes por documento (C197/D197) e o Demonstrativo no formato da Domínio ainda não têm fonte nela. **Parâmetros e saldos** pertence à competência mensal. Não informado é diferente de zero. Uma decisão de tributação de item fica na sua empresa e competência, preservando o XML original.
7. Confira o Fechamento por empresa ou explicitamente pela raiz. Duplicidades são candidatas à revisão: não há exclusão automática nem travamento obrigatório das outras áreas.
8. Exporte Excel ou CSV. Excel inclui as tabelas da área; o CSV segue a visão selecionada. Identificadores permanecem texto, CSV usa UTF-8 com BOM e `;`, e os valores decimais são explícitos. Não é um leiaute de importação específico de outro fornecedor.

## Regras e referências

Dinheiro é mantido como decimal textual e calculado em unidades inteiras com BigInt. A apresentação também preserva os centavos. O CFOP espelha o prefixo do emitente e usa as tabelas de de-para/desempate do sped-generator, sem importar sua base particular da Domínio. Classificações não resolvidas ficam pendentes.

O crédito de PIS/COFINS de entrada não é concedido pela simples existência do imposto no XML do fornecedor: exige decisão e tributação fiscal conferida do item. XMLs com dados não levantados, leiautes incompletos e regras sem informação suficiente ficam identificados; não se inventam bases ou alíquotas.

Créditos de apoio de pagamentos aceitos e marcados “S” são derivados por categoria/tributo. Categorias de pessoa física seguem a lista de transporte da origem; outras pessoas físicas não recebem crédito automaticamente. As alíquotas comuns e de motorista precisam ser confirmadas nos parâmetros locais, sem aplicar a todos os clientes uma exceção anual do antigo painel. Há rastreabilidade dos documentos que originaram os ajustes.

O TXT conserva seus registros de referência e preenche o que puder ser recuperado. Os totais calculados vêm dos documentos e decisões, não do E110 importado. Documento analítico sem itens permanece incompleto. Reimportação de XML complementa o TXT da mesma chave; o TXT não rebaixa os itens do XML. Outro conteúdo da mesma fonte é conflito e preserva o anterior.

O acervo `FiscalDocument` é reaproveitado por identidade, sem editar vínculos financeiros. A escrituração usa vínculo próprio por estabelecimento; uma transferência entre empresas cadastradas não exige duplicar o documento original. Decisões são auditadas com antes/depois, autor e data. Alteração concorrente de revisão exige atualizar a tela.

Documentos que já estavam no acervo antes da escrituração aparecem no Fechamento como aguardando itens. Valores ausentes continuam ausentes; esses registros não são somados como zero nem incluídos silenciosamente na apuração. A importação do XML/TXT vincula a mesma identidade e completa o que estiver disponível.

## Implantação — responsabilidade do Kauan

1. Revisar as migrations aditivas `20261030120000_sped_fiscal_connect`, `20261106150000_sped_fiscal_generations` e `20261106140000_campos_sped_da_empresa`. As duas primeiras criam somente tabelas `sped_fiscal_*`; a terceira acrescenta colunas opcionais em `companies` e cria `tenant_sped_configs`. Aplicá-las pelo fluxo autorizado de deploy, **antes** do código: a tela do Gerar lê a tabela das gerações. Nenhuma migration de produção é executada pelo roteiro local.
2. Manter o volume privado `storage/`, incluindo `storage/sped-fiscal`, persistente e no backup. Originais, anexos, filas e os arquivos gerados (`storage/sped-fiscal/<escritório>/gerados/`) não são apagados automaticamente.
3. Conferir os módulos do escritório e os planos que usam lista restrita. O novo `fiscal_fechamento` é independente; ICMS/IPI e Contribuições mantêm suas permissões. Importação usa `fiscal_acervo`; perfil usa gestão de `fiscal_configuracoes`. O Gerar SPED usa `fiscal_operacao`, e o agente exige o Ops Center (`tech_ops_center`) ligado.
4. Cadastrar o agente do motor como automação do Ops Center e implementar no motor o [contrato da geração pelo agente](SPED-GERACAO-PELO-AGENTE.md) (06/11/2026): o Connect guarda o pedido e o agente vem buscar, sem o app do EasyPanel.
5. Homologar separadamente os resultados fiscais com as referências do escritório e a geração no motor adaptado, com validação no PVA. A navegação local e o agente de teste (`scripts/local/agente-sped-de-teste.mjs`) não comprovam homologação fiscal ou transmissão real.

## Verificação isolada

Se já usa o Connect em `localhost:3100`, o banco local da porta 3307 precisa das
novas tabelas. O laboratório da porta 3127 é separado e não o atualiza. Para
conferir sem alterar dados: `node scripts/local/atualizar-sped-fiscal.mjs`.
Para fazer backup e acrescentar somente as tabelas SPED ausentes:
`node scripts/local/atualizar-sped-fiscal.mjs --aplicar`. Esse comando recusa
bancos externos, não recria a base nem executa seeds ou outras migrations.
Recarregue a página após a preparação.

O lançador `node scripts/local/sped-fiscal-qa.mjs <comando>` usa exclusivamente o MySQL descartável na porta **33381**, sem aproveitar o banco 3307 nem suas integrações. O servidor de QA usa a porta **3127**, build e configuração TypeScript sob `.local/sped-fiscal/`.

Os testes MySQL requerem `SPED_FISCAL_TEST_DATABASE_URL` explicitamente na porta 33381; sem ela são ignorados, não aprovados. `scripts/local/preparar-sped-fiscal-qa.mjs` cria o schema apenas se esse banco estiver vazio e preserva uma preparação existente. As capturas e resultados de navegador ficam em `.local/sped-fiscal/`.

Com Node, dependências do lockfile e Docker já disponíveis, execute na raiz do repositório. Na primeira preparação, crie o contêiner abaixo; se `connect-sped-fiscal-qa` já existir, confira sua porta e reutilize-o com `docker start connect-sped-fiscal-qa`, sem remover dados:

```powershell
docker run --name connect-sped-fiscal-qa --label codex.task=sped-fiscal -e MYSQL_ROOT_PASSWORD=sped-fiscal-fictional-only -e MYSQL_DATABASE=connect41 -p 127.0.0.1:33381:3306 -d mysql:8.4
# Aguarde o MySQL ficar pronto antes da preparação.
node scripts/local/sped-fiscal-qa.mjs node scripts/local/preparar-sped-fiscal-qa.mjs
node scripts/local/sped-fiscal-qa.mjs node node_modules/vitest/vitest.mjs run src/lib/fiscal/sped/local
node scripts/local/sped-fiscal-qa.mjs npm run build
node scripts/local/sped-fiscal-qa.mjs node .local/sped-fiscal/next/standalone/server.js
```

Abra `http://127.0.0.1:3127`. Em outro terminal, `node scripts/test-sped-fiscal-ui.mjs` confere o servidor iniciado, usando Chrome ou Edge instalado. O lançador cria a configuração TypeScript isolada; o preparo gera o SQL a partir do schema instalado. Não é necessário copiar arquivos de `.local` de outra máquina. Pare o servidor com Ctrl+C e o laboratório com `docker stop connect-sped-fiscal-qa` quando terminar. A base local usual permanece preservada.

Conta exclusivamente fictícia desse laboratório: `fiscal.qa@example.invalid`, senha `SpedFiscalQA-Only-2026`. É preparada pelos testes de banco; não corresponde a uma conta ou credencial de produção.

Verificações: TypeScript, ESLint, Vitest, comparação com os analisadores Python sobre a amostra fictícia, testes reais de banco, roteiro Playwright `scripts/test-sped-fiscal-ui.mjs` e build standalone. O contrato HTTP é testado com respostas simuladas; o motor remoto não é modificado por esta entrega.

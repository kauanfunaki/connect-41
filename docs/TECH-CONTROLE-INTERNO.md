# Controle interno do Tech

Módulo `tech_controle_interno`, em `/controle-interno`, exclusivo do Tech e administradores. Ative em **Configurações → Setores e módulos → Tech → Controle interno**. Continua independente de Chamados e Ops Center; nasce desligado.

Os mesmos itens aparecem em **Lista**, **Kanban** e **Agenda**. Os filtros e a visualização ficam no endereço. A agenda usa o prazo, permite navegar entre meses e separa os itens sem prazo. No Kanban, arraste o cartão ou use o seletor de situação. Mudanças são confirmadas no servidor e registram autor, data e valores anteriores. Edições concorrentes pedem atualização da página.

Tipos: Bug, Melhoria, Nova funcionalidade, Teste e Migração. Responsável e prazo são opcionais. O vínculo pode ser Sem sistema, Novo sistema ou um sistema do **Ops Center** (robô, site ou app). Desde 29/10/2026 não há cadastro de sistemas no Controle interno: o que é cadastrado no Ops Center aparece na hora no campo Sistema, que tem busca por digitação. Sistemas inativos no Ops Center permanecem nos itens que já os usam e não recebem novos vínculos. Os vínculos com o cadastro anterior (`tech_internal_tools`) continuam visíveis nos itens que já os tinham. Usuários Somente leitura podem consultar, sem gravar.

**Histórico:** cada criação e alteração de item grava quem fez, o que mudou (valor anterior e novo) e quando. O detalhe do item mostra a linha do tempo dele, junto com os comentários; a visão **Histórico**, ao lado de Lista, Kanban e Agenda, mostra o módulo inteiro por dia: hora, pessoa, item e cada campo alterado (valor anterior riscado e valor novo), com busca pelo título do item, filtro por pessoa e 50 registros por página.

Clicar em qualquer ponto de um item (linha da lista, cartão do celular, Kanban, Agenda ou registro do histórico) abre o item. A situação é a exceção: muda ali mesmo.

A lista pagina 50 itens. Kanban e agenda paginam 500 itens, com navegação explícita quando o recorte ultrapassa esse volume. A contagem por coluna corresponde à página exibida. A agenda considera o mês escolhido mais os itens sem prazo, respeitando os filtros.

## Concluído em, PR e o Resumo por pessoa (a visão Entregas saiu)

Desde 02/12/2026 (melhoria-956) a visão Entregas não existe mais. O item tem a data de conclusão (`completedAt`, gravada quando vai para Concluído e limpa se reabre; a migration `20261203010000_tech_interno_concluido_em` preencheu os já concluídos pela última mudança de situação para "Concluído" no histórico). Na lista, o filtro **Concluído em** (este mês, mês passado, este trimestre, trimestre passado, últimos 90 dias, este ano, ou o intervalo que vem do Resumo, `?concluido=AAAA-MM-DD_AAAA-MM-DD`) e as colunas **Concluído em** (com o filtro, ou com a situação Concluído ou Todos) e **PR**. O endereço antigo, `/controle-interno/entregas?periodo=`, abre a lista com o mesmo período e todos os responsáveis. O **Exportar** da barra da lista baixa a lista filtrada (todas as páginas) em Excel ou CSV.

Os números por pessoa (pontos, ciclo, voltas, retrabalho, chamados no prazo) e o GitHub de cada um estão no **Resumo** (`/controle-interno/resumo`), com o filtro de Pessoa; o Exportar de lá baixa os concluídos do período em Excel ou CSV e o resumo em PDF. A Produtividade ficou só com o GitHub do time.

### Como era (16/11 a 02/12/2026)

Desde 16/11/2026 (melhoria-706) as Entregas são a quarta visão do Controle interno, depois de Lista, Kanban e Histórico, em `/controle-interno/entregas`. Mostram os itens concluídos no período (este trimestre, o passado ou os últimos 90 dias), com pessoa, data, tamanho, pontos, ciclo, voltas da validação, de onde veio e retrabalho. O seletor de período e o total (itens e pontos) ficam na barra da tabela; a regra dos pontos, no rodapé. O item aberto de lá volta para lá, no mesmo período.

Antes era a tela "Entregas da Tech", do módulo `tech_entregas`, no menu do Tech. O módulo saiu do catálogo: a visão abre para quem vê o Controle interno (`tech_controle_interno`), o item do menu que fica aceso é o Controle interno, e a manutenção do Controle interno vale para ela. Não houve migration: a linha de `tech_entregas` que um escritório tenha em `tenant_modules` (ou num plano, nas telas fixadas, na ordem do menu ou na manutenção) fica sem efeito, porque essas leituras partem do catálogo. O atalho para a Produtividade aparece só para quem vê o módulo do GitHub.

## Implantação

Aplicar `20261021160000_tech_internal` em ambiente autorizado antes de publicar. A migration apenas cria quatro tabelas e suas relações; não remove dados. Depois, `20261029140000_tech_interno_sistemas_do_ops`: acrescenta ao item as colunas do vínculo com o Ops Center e índices; também não remove dados. Ativar o módulo no escritório após publicar. Planos que usam uma lista restrita de módulos também precisam permitir `tech_controle_interno`.

## Verificação local

`node node_modules/vitest/vitest.mjs run src/lib/tech-interno`

Para verificar banco, defina `OPS_TEST_DATABASE_URL` para MySQL descartável **localhost:33379/connect41**, então execute `node scripts/test-tech-ops-db.mjs`. Esse comando prepara apenas uma base vazia ou aplica as duas migrations desta entrega quando suas tabelas ainda não existem. Nunca use uma base de demonstração que queira preservar como banco descartável.

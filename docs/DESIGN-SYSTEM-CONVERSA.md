# Design system — Conversa

Escrito em 06/12/2026, com o MEL-1138 (ponto 8 do relatório "Ajustes Connect":
o chat das Solicitações com o cliente) e o MEL-1140 (ponto 15: padrão comum
entre o chat do Atendimento e o do WhatsApp do Recrutamento). Escolha do Kauan
nos dois: a alternativa A da página de opções.

## 1. Um desenho só para as conversas

O Connect tem três conversas: o Atendimento (WhatsApp do escritório), o
WhatsApp do Recrutamento e a conversa com o cliente das Solicitações e das
Pendências ao cliente (o portal). As três usam as mesmas peças. O que muda por
módulo fica **fora** delas: o painel (empresa, candidatura, solicitação) e as
ações do cabeçalho (assumir, transferir, encerrar, concluir).

| Peça | Onde | Para quê |
|---|---|---|
| `BolhaDaConversa` | `shared/PecasDaConversa` | A mensagem. `entrada` (cliente, candidato) à esquerda, em superfície; `saida` (equipe, assistente) à direita, na tinta da marca. Quem mandou vai dentro, no alto; a hora e a situação do envio, no pé. `tom="bloqueada"` para o rascunho que não saiu; `antiga` para o atendimento anterior. |
| `NotaInternaNaConversa` | idem | Tracejada, na largura toda, e sempre com "só a equipe vê". |
| `AnexoNaBolha` | idem | A imagem (quando a rota serve a prévia) ou a faixa com nome, tamanho e o ícone de baixar. |
| `SeparadorDeDia` | idem | A data, no meio da conversa. **A bolha leva só a hora.** |
| `MarcaNaConversa` | idem | Linha inteira com texto: onde um atendimento começou ou terminou. |
| `ConversaVazia`, `NoLugarDoCompositor` | idem | Sem mensagens; no lugar da caixa de escrever, o motivo de não dar para escrever. |
| `AreaDaConversa` | `shared/AreaDaConversa` | A área das mensagens: rola por dentro, abre no fim, acompanha mensagem nova e encosta a conversa curta embaixo. |
| `CompositorDaConversa`, `CampoDaMensagem`, `BotaoDeMensagensPadrao` | `shared/CompositorDaConversa` | A caixa de escrever, parada embaixo: abas do modo (Responder ao cliente · Nota interna), a linha de como a mensagem sai, o campo, as ferramentas à esquerda (Anexar, Mensagens padrão) e as ações à direita (o "Depois", o Enviar). Avisos (janela de 24 h, modelo da Meta, erro) acima da moldura. |
| `TelaDeConversa` | `shared/TelaDeConversa` | A tela de um registro com conversa: a conversa à esquerda e a ficha num painel à direita (a solicitação, a pendência). |

Regras:

- Texto da bolha no papel `text-ui`, autor e hora em `text-micro` — nas três
  conversas. (O feed de blocos das Solicitações usava `text-body`, 08/10/2026;
  na bolha vale o tamanho dos outros dois chats.)
- A nota interna é aba do compositor, não caixa de marcar.
- O envio é de cada módulo: as peças não chamam action nem rota. O campo, o
  atalho de teclado (Enter no Atendimento, Ctrl+Enter no Recrutamento e nas
  Solicitações) e o que vai junto (anexo, "Depois", pasta dos Arquivos) ficam
  com quem usa.
- Recurso novo de conversa (lido, digitando, emoji, busca na conversa, a
  sugestão da Ceci) entra nas peças, uma vez, e vale nas três.
- O portal usa as mesmas bolhas (`ConversaDaPendencia`), com a caixa de
  resposta dele (`ResponderPendencia`, alvo de toque de 44 px).

## 2. A conversa rola por dentro; a coluna ao lado não estica

Observação do Kauan na escolha (06/12/2026): "tomar cuidado para o caso de a
conversa se estender e descer, levando a seção da direita junto e esticando ela
desnecessariamente. Isso acontece com outras áreas do Connect."

Por isso, toda conversa — e, de modo geral, todo conteúdo que cresce numa tela
de duas colunas:

1. **Tem altura limitada à janela e rola por dentro.** A tela vai num
   `PageContainer` com `lg:h-full lg:flex lg:flex-col` (a altura vem do casco do
   app, sem conta de `100dvh` menos o topo), e a área que cresce fica com
   `flex-1 min-h-0` até a `AreaDaConversa`. A caixa de escrever fica parada
   embaixo. Abaixo de 24rem de altura a página volta a rolar, em vez de
   espremer a conversa.
2. **A coluna lateral não estica com a principal.** A grade de duas colunas usa
   `items-start` (o padrão do CSS, `stretch`, é o que estica o painel até a
   altura da conversa); o painel tem a altura do próprio conteúdo e, se passar
   da tela, rola sozinho (`max-h-full overflow-y-auto`). Nada de `h-full` no
   cartão do painel.
3. No celular, uma coisa embaixo da outra: a conversa com no máximo a altura da
   tela, e depois o painel.

O `TelaDeConversa` já faz os três. Tela nova de duas colunas com conteúdo que
cresce parte dele, ou repete as três regras.

## 3. Onde está em uso (06/12/2026)

- **Solicitações › Recebidas** (`/solicitacoes/[id]`) e **Pedidos/Pendências**
  (`/pendencias/[id]`): `TelaDeConversa`, com a ficha (responsável, prazo,
  cartão no quadro, lembretes) e as ações no painel. As abas Comunicados, Envios
  e Aprovações não têm conversa.
- **Atendimento** e **WhatsApp do Recrutamento**: as bolhas, o separador do dia
  e o compositor dentro da caixa de conversas (`conversas/caixa`), que já tinha
  altura fixa desde 14/10/2026.
- **Processos** e **Conversa com o cliente** (equipe e portal) e o detalhe das
  Solicitações e Pendências do portal: as bolhas, com o formulário de resposta de
  antes.

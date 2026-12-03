# Design system — abas e filtros

Regras de 02/12/2026 (melhoria-994). Complementam `docs/PLANO-CORRECAO-DESIGN.md`.

## Aba desabilitada e dica por aba

- `Tabs` (`disabled`, `dica`) e `AbasDeLink` (`desabilitada`, `dica`): a aba que existe mas não abre agora fica apagada, sem link, e as setas do teclado a pulam. Diga o motivo na `dica`.
- A `dica` usa a dica do app (`data-dica`: mouse, foco e toque). Serve também para dizer o que a aba mostra, quando o rótulo não basta (as abas das Notificações).
- O nome da fileira para o leitor de tela: `aria-label` na `Tabs` (03/12/2026, melhoria-995) e na `AbasDeLink`. Use quando não há um título logo acima dizendo o que as abas escolhem ("Tipo de mensagem" na caixa de escrever do Atendimento).
- Não monte uma fileira de abas com as peças do `desenhoDaAba` só para ter uma aba desabilitada: use o componente.

## Filtro com valor padrão

- `FiltrosDaTela`, campo com `padrao: "<valor>"`: a opção com esse valor é o "sem filtro". A lista fica na ordem natural das opções ("Dia, Semana, Mês, Ano"), e não com o vazio primeiro; escolher o padrão tira o parâmetro da URL.
- O padrão escrito à mão na URL (`?dias=30`, quando 30 é o padrão) não conta como filtro ligado: sem etiqueta com "×" e sem número no botão "Filtros".
- Sem `padrao`, vale o de sempre: o `vazioLabel` ("Todos", "Em aberto") vem primeiro.

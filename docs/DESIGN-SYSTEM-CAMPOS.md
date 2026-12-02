# Design system — campos e buscas

Regras do Connect para o tamanho do texto nos campos de formulário e para as caixas de busca.
Escritas em 02/12/2026 (melhoria-973, Fase 8 dos Ajustes Gerais; decisões 28 e 54 do Kauan).
Complementam as regras de 30/09 em `docs/PLANO-CORRECAO-DESIGN.md`.

## 1. Campo no tamanho do rótulo

- O rótulo do `CampoForm` é `text-label` (14px).
- O texto do campo é `text-input`, que vale **14px do `sm` para cima e 16px no celular**.
  - No computador, rótulo e valor ficam no mesmo degrau: o valor não parece maior que o nome dele.
  - No celular, 16px é o mínimo para o iPhone não dar zoom ao focar o campo. Não baixe.
- A regra mora num lugar só, o token `--fs-input` em `src/app/globals.css` (o `@media (width >= 40rem)`
  logo depois da escala). Valem por ela: `Input`, `Select`, `Textarea`, as caixas de
  data/mês/hora/período/número (`classesDaCaixa`), o `SearchableSelect` e a busca do topo.
- Não crave `text-[16px]`, `text-fs-6` nem `text-label` num campo para "acertar" o tamanho: use
  `text-input`, ou o `compact` do componente (13px, `text-ui`) nas barras densas.
- Rótulo de campo é sempre o do `CampoForm` (ou, numa barra de filtro, o painel do `FiltrosDaTela`/
  `FilterButton`). Rótulo à mão em 11–13px sobre um campo maior é o erro que esta regra corrige.

## 2. Caixa de busca

- Use o `CampoDeBusca` (`src/components/ui/CampoDeBusca.tsx`): lupa, `type="search"` e o "limpar"
  próprio. `Input` cru com `type="search"` não.
- **Compacta por padrão** (32px, 13px): a busca mora na barra da lista, junto dos botões de 32px.
- A grande (`compact={false}`, 36px) é exceção e precisa de motivo:
  - a busca-herói de uma tela cujo assunto é buscar (a Central de Ajuda);
  - o site público (carreiras);
  - o portal do cliente, que é usado no celular.
- **O placeholder cabe na caixa.** A 13px cabem, com a lupa e o limpar:

  | Largura | Caracteres no placeholder |
  |---|---|
  | `w-56` | até ~22 |
  | `w-72` | até ~28 |
  | `w-80` | até ~34 |
  | `w-96` | até ~46 |

  Passou? Encurte para os campos que a pessoa mais busca, sem o "Buscar por…" (a lupa já diz), ou
  alargue a caixa. Exemplo, quando ajuda, vai no `title` (dica), não no placeholder.
- Placeholder sem largura (`flex-1`) também segue a tabela pela menor largura que a barra chega a ter.

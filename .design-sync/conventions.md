## Connect 41 — como montar com este kit

Reescrito em 18/12/2026 (MEL-1473) a partir de `docs/DESIGN-SYSTEM.md`. **O código manda:** o kit espelha `src/components/ui`, `src/components/shared` e `src/components/shell` e os tokens de `src/app/globals.css`. Use a peça do kit; não redesenhe botão, campo, selo, rodapé, aba, tabela nem cartão à mão. Protótipo montado fora destas regras cai no teste-guarda do design system quando vira código.

**Sem provider.** O tema escuro é o atributo `data-theme="dark"` (ou `"light"`) no elemento raiz; todos os tokens trocam sozinhos. Não há nada a importar para isso.

### Texto: pelo papel, nunca pelo tamanho

| Papel | Uso |
|---|---|
| `text-display` | título da página (o `PageHeader` já usa) |
| `text-section` | título de seção da página |
| `text-card-title`, `text-dialog-title` | título dentro do cartão; título da janela |
| `text-body` | texto de leitura |
| `text-label`, `text-input` | rótulo e valor de campo |
| `text-ui` | nível denso: linha compacta, meta, botão médio |
| `text-helper` | ajuda embaixo do campo, frase de vazio |
| `text-micro`, `text-badge` | cabeçalho de tabela, rótulo em caixa alta, selo |
| `text-metric` | valor do cartão de número |

Sem `text-[13px]`, sem `text-sm`/`text-xs`/`text-lg`. Família: `font-sans` (IBM Plex Sans), `font-mono` com `tnum` para número em coluna.

### Cor: pelo token

- Fundo: `bg-canvas` (página), `bg-surface` (cartão), `bg-surface-2` (apoio), `bg-surface-elevated` (janela), `bg-brand` (ação principal).
- Texto: `text-fg`, `text-fg-secondary`, `text-fg-muted`, `text-on-brand` (sobre a marca).
- Borda: `border-border`, `border-border-strong`, `border-border-soft`.
- Situação: `success`, `warning`, `danger`, `info`. A letra sobre a tinta da situação é o tom `-fg` (`text-success-fg`, `text-warning-fg`, `text-danger-fg`); fundo e borda no tom cheio.
- A cor da área de uso (`var(--c41-grupo-<área>)`) marca o lugar: menu, aba, título e o ponto da categoria.

Nada de hex, `rgb()`, `text-white`, `bg-black/40` nem cor da paleta do Tailwind (`text-blue-500` não existe aqui). A cor nunca é a única informação: o texto diz o que é.

### Raio e sombra: pela escala

- Raio: `rounded-sm` (6px, chip e elemento miúdo), `rounded-md` (10px, campo, botão, controle), `rounded-lg` (16px, cartão, janela, painel). `rounded-xl`/`rounded-2xl` não existem na escala.
- Sombra: `shadow-xs` (cartão, casco da tabela, botão), `shadow-sm` (controle ligado), `shadow-md` (cartão-atalho no hover), `shadow-lg` (painel flutuante, menu, janela). `shadow-xl`/`shadow-2xl` não existem na escala.
- Nada de valor entre colchetes (`p-[7px]`, `w-[312px]`, `rounded-[5px]`, `shadow-[…]`): a escala do Tailwind ou o token por `var(--…)`.

### A peça de cada coisa

| Para | Use | Não use |
|---|---|---|
| Ação | `Button` (`primary`, `secondary`, `ghost`, `danger`, `adicionar`, `link`), `IconButton` | `<button>` com classes |
| Situação de um registro | `Selo tom="sucesso"` (e `neutro`, `marca`, `atencao`, `perigo`) | pílula `span rounded-full` |
| Categoria (tipo, origem, setor) | `Selo` neutro com `ponto="var(--c41-grupo-…)"` | `Badge` (saiu, 18/12/2026) |
| Menu, painel suspenso | `Popover` com `ItemDoMenu`; o "⋯" é o `MenuDeMaisAcoes` | `Dropdown` (saiu, 18/12/2026) |
| Escolher digitando | `EscolhaComBusca`; várias, `EscolhaMultipla`; empresa num formulário, `CampoDeEmpresa` | `SearchableSelect` (saiu, 18/12/2026) |
| Abas | `AbasDeLink` (por endereço) e `Tabs` (no lugar), as duas na `FileiraDeAbas`; no cartão da lista, `CartaoComAbas` | `SegmentedControl` como aba |
| Trocar a visão (Lista/Quadro, Dia/Semana) ou o escopo | `SegmentedControl` | — |
| Título da tela e da ficha | `PageHeader` (`meta`, `voltar`, `action`) | `<h1>` à mão |
| Lista | `CascoDaTabela` + `TabelaPadrao`, `CabecalhoDeAcoes`, `TextoDaCelula`, `FiltrosDaTela` | `<table>` solta, `.c41-tabela` à mão |
| Detalhe em seções | `SecaoDaTela` + `ParesRotuloValor` | `div` com `border rounded-lg bg-surface` |
| Cartão | `Card` | cartão à mão (`div`, `section`, `li`, `article`) |
| Números antes da lista | `FaixaDeTotais` | grade de cartões à mão |
| Janela | `Modal`, `SlideOver`; rodapé `FormFooter` (formulário) ou `RodapeDaJanela` | `div justify-end` com botões |
| Aviso na tela | `Aviso tom="…"` | caixa colorida à mão |
| Vazio | `EmptyState` (lista), `VazioDeSecao` (seção) | frase solta |

Densidade de computador: barras e botões de 32/36px; o alvo de 44px só onde há toque (portal, celular).

### Exemplo: situação, categoria e ação

```tsx
<Selo tom="sucesso">Ativa</Selo>
<Selo ponto="var(--c41-grupo-financeiro)">Lucro presumido</Selo>
<Button>Salvar</Button>
<Button variant="secondary">Cancelar</Button>
```

As receitas de tela inteira (lista, detalhe em seções, passo a passo, painel com totais, abas) estão em `docs/DESIGN-SYSTEM-RECEITAS.md`, e os previews deste kit mostram cada peça montada do jeito certo.

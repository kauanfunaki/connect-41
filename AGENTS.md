<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Design system do Connect

Antes de criar ou mudar tela, componente ou fluxo de interface, leia `docs/DESIGN-SYSTEM.md`: ele diz onde estão os tokens (`src/app/globals.css`), os componentes (`src/components/ui`, `src/components/shared`) e as regras escritas, e como o padrão muda.

- Antes de montar a tela, escolha a receita em `docs/DESIGN-SYSTEM-RECEITAS.md` (lista, detalhe em seções, passo a passo, painel com totais, abas) e parta do esqueleto dela.
- O código manda: use o componente existente; não monte botão, campo, rodapé, aba, tabela ou cartão à mão.
- Tela nova ou redesenhada leva no PR a captura ao lado de uma tela de referência da mesma receita.
- Texto pelos papéis `text-*`, cor pelos tokens `--color-*`, raio e sombra pela escala. Nada de tamanho ou cor fixos.
- Mudança de padrão vai no mesmo PR como componente **e** regra escrita num `docs/DESIGN-SYSTEM-*.md`, e o índice é atualizado.
- O PR com interface termina com a lista das decisões de UX/UI.

# Design system — receitas de tela

Escrito em 10/12/2026 (MEL-1322). As peças estão em `src/components/ui` e
`src/components/shared`, e as regras de cada peça nos `DESIGN-SYSTEM-*.md`.
Faltava o molde da tela inteira: cada tela nova (do Kauan, do Victor ou de um
agente) remontava a lista, o detalhe e o roteiro de um jeito, e passava na
guarda porque usava as peças certas na montagem errada. A tela do Backup
importava o `TabelaPadrao` e ainda tinha a célula na largura toda e a coluna
sem cabeçalho (BUG-1321).

**Antes de montar uma tela, escolha a receita.** As receitas saem das telas
que já estão no padrão. Não é visual novo. Uma tela pode juntar mais de uma
receita (o Backup é painel + abas, e cada aba é lista, seções ou passo a
passo). Se nenhuma servir, isso é mudança de padrão: siga o procedimento da
seção 3 do [índice](./DESIGN-SYSTEM.md), sem inventar a montagem na tela.

Tela nova ou redesenhada leva no PR a **captura ao lado da tela de referência
da mesma receita** (a "Tela real" de cada receita abaixo), na mesma largura.

| Receita | Quando | Tela de referência |
|---|---|---|
| [1. Lista](#1-lista) | Registros do mesmo tipo, com busca e filtro | Contatos, `/contatos` |
| [2. Detalhe ou configuração em seções](#2-detalhe-ou-configuração-em-seções) | Um registro ou os ajustes de um módulo | Backup › Como está configurado; item do Estoque |
| [3. Passo a passo com comando](#3-passo-a-passo-com-comando) | O que a pessoa faz fora da tela, numa ordem | Backup › Cópias › Como baixar ou restaurar |
| [4. Painel com faixa de totais e tira](#4-painel-com-faixa-de-totais-e-tira) | Os números e a saúde de uma rotina antes da lista | Backup (topo); Estoque |
| [5. Abas](#5-abas) | Partes da mesma tela que não cabem juntas | Auditoria; Backup |

## 1. Lista

**Quando usar:** registros do mesmo tipo que a pessoa procura, filtra e abre
(contatos, itens, cópias, pedidos).

```tsx
<PageContainer>
  <PageHeader title="Contatos" action={<NovoContato … />} />
  <CascoDaTabela
    contagem={contarItens(total, "contato", "contatos")}
    busca={<DebouncedSearchInput placeholder="Nome, e-mail ou telefone" className="w-72 max-w-full" />}
    filtros={<FiltrosDaTela naBarra situacao={…} campos={[…]} />}
  >
    {linhas.length === 0 ? (
      <EmptyState icon={…} title="Nenhum contato encontrado" description="Tente outra busca ou tire um filtro." />
    ) : (
      <TabelaPadrao>
        <table className="w-full">
          <thead>
            <tr>
              <th>Nome</th>
              <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
              <CabecalhoDeAcoes />
            </tr>
          </thead>
          <tbody>{/* uma <td> por coluna, em toda linha */}</tbody>
        </table>
      </TabelaPadrao>
    )}
  </CascoDaTabela>
  <Pagination … />
</PageContainer>
```

**Componentes:** `PageHeader`, `CascoDaTabela` (barra com busca, Filtros e
contagem), `FiltrosDaTela`, `TabelaPadrao` / `TabelaNoDesktop padrao`,
`CabecalhoDeAcoes`, `TextoDaCelula`, `COLUNA_PELO_CONTEUDO`, `EmptyState`,
`Pagination`. A ação de criar fica no `PageHeader`. Quando a lista é uma parte
da tela e não a tela toda, a ação vai na `ListaComTitulo`.

**Tela real:** `src/app/(app)/contatos/page.tsx`. Também o Estoque
(`src/app/(app)/estoque/page.tsx`) e as tabelas do Backup.

**Não fazer:**

- `colSpan` na largura toda para a linha que falhou ou para o "nenhum
  resultado". A situação vai numa coluna, com o selo e o motivo no
  `TextoDaCelula`. A lista vazia é o `EmptyState` **no lugar** da tabela,
  dentro do casco. Regra `linha-na-largura-toda`.
- `<th>` vazio na coluna dos botões: use `CabecalhoDeAcoes` (regra
  `coluna-sem-cabecalho`).
- Barra de busca e filtros fora do casco, `FilterButton` com painel próprio,
  `<table>` solta ou moldura `div` com borda em volta da tabela.
- Toda linha tem uma `<td>` por coluna. A célula sem dado leva "—" em
  `text-fg-muted`.

Regras: [tabelas](./DESIGN-SYSTEM-TABELAS.md),
[filtros da lista](./DESIGN-SYSTEM-FILTROS-DA-LISTA.md),
[vazio](./DESIGN-SYSTEM-VAZIO.md).

## 2. Detalhe ou configuração em seções

**Quando usar:** um registro aberto (o item do estoque, a cópia do backup) ou
os ajustes de um módulo (como o serviço está configurado). São blocos de
dados, texto curto e formulário, cada um com título.

```tsx
<PageContainer>
  <PageHeader title="…" voltar={…} meta="…" />
  <div className="flex flex-col gap-4">
    <SecaoDaTela id="backup-servico" titulo="O serviço de backup">
      <ParesRotuloValor
        disposicao="grade"
        pares={[
          { rotulo: "Horário", valor: "Todo dia às 03:15" },
          { rotulo: "Destino", valor: destino ?? "—" },
          { rotulo: "Pastas copiadas", valor: <Selos … />, largo: true },
        ]}
      />
      <Aviso tom="info">De onde vêm os valores e onde se mudam.</Aviso>
    </SecaoDaTela>
    <SecaoDaTela id="backup-chave" titulo="Chave do serviço" descricao="Para que serve, numa frase." acao={<Button …>Trocar</Button>}>
      …
    </SecaoDaTela>
  </div>
</PageContainer>
```

**Componentes:**

- `SecaoDaTela` (`ui/SecaoDaTela.tsx`, 10/12/2026): o `Card as="section"`
  com `p-5`, `space-y-4`, o `<h2>` em `text-card-title` ligado pelo
  `aria-labelledby`, a `descricao` em `text-helper` e a `acao` à direita do
  título.
- Desde 18/12/2026, MEL-1473 (lote 3), a `SecaoDaTela` tem mais duas formas.
  As cópias saíram: o `configuracoes/SecaoDeConfiguracao` e o
  `portal/TituloDeSecao`.
  - `ajuda`: a explicação no "?" ao lado do título (a dica do app,
    `AjudaDoCampo`), no lugar da `descricao`. É o bloco das telas de
    configuração (Sua conta, Empresa, Workspace, a configuração do DP, os
    Chamados). Os blocos se empilham num `div` com `flex flex-col gap-4`.
  - `semCartao`: a mesma seção sem a moldura, com o título em
    `text-section`, 12px acima do que vem embaixo. É o título de seção do
    portal (Início, Cobrança, Fluxo de caixa, Sua conta, o processo).
  - Dois blocos lado a lado na mesma altura: `className="h-full flex
    flex-col"` e o formulário de dentro com `flex-1`, o rodapé em `mt-auto`.
- Não é a `SecaoDaTela`: o rótulo em caixa alta (`c41-rotulo`) que separa as
  partes de um painel lateral (`SecaoDoPainel` dos Honorários) ou os grupos de
  uma ficha (o contrato do Omie). Esse é um grupo dentro do painel, sem `h2`.
- `ParesRotuloValor` (`ui/ParesRotuloValor.tsx`, 10/12/2026): a `<dl>` dos
  dados. Em `lado` (padrão), o rótulo em caixa alta à esquerda, para o
  detalhe de um registro. Em `grade`, o rótulo pequeno em cima, em 1 a 3
  colunas, para a configuração. O par com valor `null` sai.
- Dentro da seção: `FormSection` para partes, `BlocoRecolhivel` (fechado, com
  o resumo) para o que é longo, `VazioDeSecao` para a seção sem dado,
  `FormFooter` no formulário.
- A ficha com os números em cima, a informação à esquerda e as ações à
  direita segue o [cabeçalho](./DESIGN-SYSTEM-CABECALHO.md) (nota fiscal).
- Lista dentro do detalhe: `ListaComTitulo`.

**Tela real:** `src/app/(app)/admin/backup/page.tsx` (aba Como está
configurado, e "O que entrou" em pares ao lado). Também
`src/app/(app)/estoque/[id]/page.tsx` (Dados e Histórico).

**Não fazer:**

- Cartão à mão (`<div className="rounded-lg border … bg-surface">`) nem
  `Card as="section"` com `<h2>` e `id` escritos a cada tela. Regra
  `cartao-a-mao`.
- O título da seção em `text-section` numa tela e em `text-card-title` na
  outra. A seção é `text-card-title`; só a seção sem cartão (`semCartao`)
  leva `text-section`.
- Uma `Secao` ou um `TituloDeSecao` local de novo. Use a `SecaoDaTela`.
- `<dl>` com rótulo e valor montados à mão, nem rótulo e valor num `<p>`
  "Rótulo: valor".
- Seções em abas quando são partes de um cadastro. Ficam em blocos
  ([recolhível](./DESIGN-SYSTEM-RECOLHIVEL.md)).

## 3. Passo a passo com comando

**Quando usar:** a tela ensina algo que a pessoa faz **fora dela**, numa ordem:
rodar comandos no notebook, ligar outro serviço, restaurar num incidente.

```tsx
<FormSection title="Restaurar de verdade (incidente)" descricao="Por que não é um botão.">
  <Aviso tom="atencao" icone={<TriangleAlert />}>O que não pode passar despercebido.</Aviso>
  <PassosNumerados
    aria-label="Restaurar de verdade"
    passos={comandos.map((c) => ({
      chave: c.rotulo,
      conteudo: (
        <>
          <p>{c.rotulo}</p>
          <CodigoParaCopiar codigo={c.codigo} />
        </>
      ),
    }))}
  />
</FormSection>
```

**Componentes:** `PassosNumerados` (o número no círculo, o `<ol>` para o
leitor de tela), `CodigoParaCopiar` sem rótulo embaixo da frase, `Aviso`
**antes** dos passos, uma `FormSection` por parte e o `BlocoRecolhivel`
fechado quando o roteiro é longo.

**Tela real:** `src/app/(app)/admin/backup/page.tsx`: o "Como baixar ou
restaurar" (aba Cópias) e o "Como ligar o Healthchecks ao Slack" (aba Como
está configurado).

**Não fazer:** texto corrido com os comandos no meio. `<ol className="list-decimal">`
em letra miúda. Número escrito na frase ("1. …"). Comando sem o "Copiar". O
aviso de risco no meio dos passos. Usar `EtapasNumeradas` ou `Stepper`, que
são navegação. Regra: [passo a passo](./DESIGN-SYSTEM-PASSO-A-PASSO.md).

## 4. Painel com faixa de totais e tira

**Quando usar:** a tela abre respondendo "como está?" antes da lista. Os
números do módulo (a repor, vencidos, última cópia boa) e, numa rotina diária,
a saúde dos últimos dias.

```tsx
<PageContainer>
  <PageHeader title="Backup" meta="…" action={<AcoesDoBackup … />} />
  <Aviso tom={…}><strong>{situacao.titulo}</strong> {situacao.frase}</Aviso>
  <FaixaDeTotais
    className="mb-4"
    itens={[
      { rotulo: "Última cópia boa", valor: "há 3 h", icone: <CircleCheck />, tom: "text-success-fg", detalhe: "levou 4 min" },
      { rotulo: "A repor", valor: "2", icone: <PackageMinus />, href: href("repor"), ativo: recorte === "repor" },
    ]}
  />
  <FaixaDaTira className="mb-5" titulo="Últimos 14 dias" resumo="14 de 14 certas" rotulo="As cópias dos últimos 14 dias" dias={…} />
  <AbasDeLink … /> {/* ou direto o CascoDaTabela */}
</PageContainer>
```

**Componentes:** `FaixaDeTotais` (os `MetricCard` numa fileira, de 2 a 5
números, o cartão como atalho do recorte com `href` e `ativo`; o destaque na
faixa larga e a grade pela largura do maior valor, sem cortar o número, desde
16/12/2026, MEL-1380), `FaixaDaTira`
(a `TiraDeDias` no centro, com o resumo por escrito), `Aviso` para a frase de
situação, `ColunasDoPeriodo` para a evolução mês a mês (eixos com nome e
escala, mês sem valor como vaga; 16/12/2026, MEL-1382). Abaixo vem a
receita 1 ou a 5.

**Tela real:** `src/app/(app)/admin/backup/page.tsx` (frase, quatro números,
tira e abas) e `src/app/(app)/estoque/page.tsx` (faixa que recorta a lista).

**Não fazer:** cartões de número montados à mão em `grid`. Número sem
rótulo. Cor como única informação (o `tom` acompanha o texto do `detalhe`).
Faixa de totais **e** abas com a mesma contagem (escolha uma, veja
[abas e filtros](./DESIGN-SYSTEM-ABAS-E-FILTROS.md)). Tira solta à esquerda,
sem a `FaixaDaTira` ([tira de dias](./DESIGN-SYSTEM-TIRA-DE-DIAS.md)).

## 5. Abas

**Quando usar:** partes da mesma tela que não cabem juntas e que a pessoa olha
uma de cada vez (Cópias · Testes · Backup manual; Atividade · Acessos ·
Exclusões).

```tsx
<AbasDeLink
  ativa={aba}
  aria-label="Partes do backup"
  abas={[
    { chave: "copias", rotulo: "Cópias", href: href("copias"), icone: <Database size={16} />, contagem: copias.length },
    { chave: "config", rotulo: "Como está configurado", href: href("config"), icone: <Settings2 size={16} /> },
  ]}
/>
{aba === "copias" && <CascoDaTabela …>…</CascoDaTabela>}
{aba === "config" && <SecaoDaTela …>…</SecaoDaTela>}
```

**Componentes:** `AbasDeLink` (a aba no endereço, `?aba=…`; é o padrão em
tela do servidor), `Tabs` (estado no cliente, dentro de janela ou painel),
`CartaoComAbas` (o seletor da lista no topo do cartão). As três desenham a
fileira pela `FileiraDeAbas`, que rola no celular. A aba desabilitada leva o
motivo na `dica`.

**Tela real:** `src/app/(app)/admin/auditoria/page.tsx` (abas com contagem e
os filtros de cada aba) e `src/app/(app)/admin/backup/page.tsx`.

**Não fazer:** `SegmentedControl` ou pílulas no lugar de aba para recortar a
fila ([abas e filtros](./DESIGN-SYSTEM-ABAS-E-FILTROS.md)). Fileira de
botões estilizada à mão. Aba que muda a tela sem mudar o endereço numa
página do servidor. Seções de um cadastro em abas (use a receita 2).

## O que a guarda confere da montagem

Desde 10/12/2026 o teste-guarda (seção 5 do [índice](./DESIGN-SYSTEM.md))
também falha com `cartao-a-mao`, `linha-na-largura-toda` e
`coluna-sem-cabecalho`. Ele não vê se a receita certa foi escolhida. Isso fica
para a captura ao lado da tela de referência, no PR.

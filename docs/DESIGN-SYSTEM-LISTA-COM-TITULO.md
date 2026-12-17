# Lista com linha de título — a ação com a lista que ela muda

06/12/2026, Controle interno **MEL-1139** (Ajustes Connect, ponto 9: Arquivos,
alternativa A, com as observações do Kauan). Nasceu nos Arquivos e vale para
toda lista em cartão (não tabela) que tem uma ação de criar item.

## A regra

**A ação que cria um item da lista mora na linha de título da lista, não na
barra do alto da tela.** O componente é o `ListaComTitulo`
(`src/components/shared/ListaComTitulo.tsx`):

| Peça | Prop | Observação |
|---|---|---|
| Nome da lista | `titulo` | "Pastas", "Documentos". É o `<h2>` da lista e o nome da região. |
| Quantos itens | `contagem` e `rotuloDaContagem` | O total da lista (não o da página), no `Contador`. O rótulo é o que o leitor de tela ouve ("4 itens"). Lista que mistura coisas (pastas e arquivos) diz cada uma por escrito no `detalhe` ("4 pastas e 12 arquivos"), sem o `Contador` (17/12/2026, MEL-1403). |
| Ação de criar | `acao` | Um botão `secondary` `xs` ("+ Nova pasta"), à direita. |
| A lista | `children` | O `<ul className="divide-y divide-border">` sem moldura própria, ou o `EmptyState`. |

- O vazio fica na mesma moldura, embaixo do título (regra da
  [lista vazia](./DESIGN-SYSTEM-VAZIO.md)): a ação continua à vista, e o texto
  do vazio diz onde ela está ("aqui em cima").
- A barra do alto da tela fica com a busca e as ações da tela ou do registro
  aberto ("Enviar arquivos", "⋯").

## Números e estados em peça, não em texto solto

Na linha de um item, contagem e estado são peças do design system:

- quantos itens: `Contador` só quando o título da coluna ou da lista já diz o
  quê. Onde a pessoa pode ler o número de dois jeitos (arquivos ou pastas, esta
  pasta ou a empresa toda), o `Selo tom="neutro"` diz por escrito: "128
  arquivos em 4 pastas", "1.234 arquivos"; zero é "Vazia" (17/12/2026,
  MEL-1403: nos Arquivos o número somava pastas e arquivos);
- quem vê, situação de leitura ("Cliente não abriu" em `atencao`, "Cliente
  abriu 2×" em `sucesso`, com a última vez na dica): `Selo`;
- o aviso de que algo não está na lista (os ex-clientes, que não vêm da pasta
  de rede): `Selo tom="neutro"` com o ícone de informação ao lado do título, e
  a frase inteira na dica e em `sr-only` (`SeloSemExClientes`).

## Ações que se confundem

- Baixar e enviar não ficam lado a lado como botões: o download da pasta
  (.zip) vai para o "⋯" da pasta (`MenuDeMaisAcoes` com `sempreMenu`, para não
  virar botão quando é a única ação), e o "Enviar arquivos" fica como a ação
  principal (observação do Kauan, 06/12/2026).
- Estado que se troca em outra tela é rótulo, não botão: dentro da pasta,
  quem vê é um selo, e a dica diz onde trocar ("⋯ › Compartilhar" na linha da
  pasta, na tela de cima).
- Enviar arquivos abre no `Modal`, no centro, e não fecha no meio do envio.

- O item do "⋯" que abre uma janela fecha o menu (`fechaAoEscolher`), para ele
  não ficar por cima dela. A exceção é o item que desenha a própria janela
  dentro do menu, que fecharia junto (17/12/2026).

## Cabeçalho do registro nos Arquivos

O cabeçalho é o da ficha (`PageHeader` com `imagem` e `meta`: logo ou iniciais,
situação, documento para copiar e cidade), com o "Ficha da empresa" no `action`.
A busca, o caminho e o "Voltar" ficam na barra do casco, colados na lista
(17/12/2026, MEL-1418): ver
[a lista de arquivos](./DESIGN-SYSTEM-TABELAS.md).

## As abas da ficha da empresa abrem com o cartão de título

Regra de 07/12/2026 (Notion 07/12, pontos 27 e 28, opção A, MEL-1204 e
MEL-1205). Cada aba da ficha começa por um `ListaComTitulo` que conta a história
dela na linha de título, e não por título e botões soltos:

- **Contatos** (era "Pessoas"): "Contatos da empresa" com a contagem, o "+ Novo
  contato" (já com a empresa escolhida) e os contatos em cartões (rosto, cargo,
  papéis em `Selo`, e-mail e telefone); "Colaboradores no DP" com a contagem, o
  "Ver no DP" e o quadro numa linha (rostos e a situação). Esse grupo só existe
  para quem alcança o módulo dos Colaboradores (o DP, os setores do "Também
  em…" e o administrador): `veColaboradoresNaFicha`.
- **SPED**: "Cadastro do SPED" com "N de 3 prontas" em selo e a
  `BarraDeProgresso`; cada seção é um `BlocoRecolhivel` fechado, com "Pronto",
  "Falta o …" ou "Faltam N campos" na linha.
- **Conversas**: a contagem e "N em aberto" no título; cada atendimento no
  visual da caixa do Atendimento (rosto, nome, situação, setor com a bolinha da
  cor dele e a prévia da última mensagem).
- **Histórico**: "No Quadro de tarefas" com a contagem e, embaixo, a "Linha do
  tempo" agrupada por mês, com o filtro por tipo (um `Select compact`) na linha
  de título.
- **Acesso ao portal**: o título e os botões na linha de título, a explicação
  embaixo; a contagem fica na barra da tabela.

Vazio de grupo dentro do cartão é o `VazioDeSecao`.

## Onde já vale

As abas da ficha da empresa, os blocos do DP e os dos treinamentos.
Nos Arquivos a lista passou a ser tabela em 17/12/2026 (MEL-1418).

## O "?" e o detalhe na linha de título (09/12/2026, MEL-1280)

- `dica`: o "como funciona" no "?" ao lado do título, nunca em parágrafo embaixo.
- `detalhe`: um dado curto em cinza na mesma linha ("Vale hoje a de março").
- Os blocos do DP (`dp2/Secao`) passaram a ser esta peça, com o conteúdo num respiro de `p-4`. Ver [DP](./DESIGN-SYSTEM-DP.md).

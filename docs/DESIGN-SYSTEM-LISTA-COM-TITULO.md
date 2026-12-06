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
| Quantos itens | `contagem` e `rotuloDaContagem` | O total da lista (não o da página), no `Contador`. O rótulo é o que o leitor de tela ouve ("4 itens"). |
| Ação de criar | `acao` | Um botão `secondary` `xs` ("+ Nova pasta"), à direita. |
| A lista | `children` | O `<ul className="divide-y divide-border">` sem moldura própria, ou o `EmptyState`. |

- O vazio fica na mesma moldura, embaixo do título (regra da
  [lista vazia](./DESIGN-SYSTEM-VAZIO.md)): a ação continua à vista, e o texto
  do vazio diz onde ela está ("aqui em cima").
- A barra do alto da tela fica com a busca e as ações da tela ou do registro
  aberto ("Enviar arquivos", "⋯").

## Números e estados em peça, não em texto solto

Na linha de um item, contagem e estado são peças do design system:

- quantos itens: `Contador` (com `sr-only` dizendo o quê); zero é
  `Selo tom="neutro"` ("Vazia");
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

## Cabeçalho do registro numa linha com a busca

Nos Arquivos da empresa o cabeçalho é o da ficha (`PageHeader` com `imagem` e
`meta`: logo ou iniciais, situação, documento para copiar, cidade e uso), e a
busca e o "Ficha da empresa" vão no `action` dele — numa linha só, para
economizar a fileira que a busca ocupava embaixo do título.

## Onde já vale

Arquivos: a empresa, as pastas do escritório e a aba Arquivos da ficha da
empresa (`NavegadorDeArquivos`).

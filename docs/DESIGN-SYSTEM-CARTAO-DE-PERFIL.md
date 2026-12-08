# Cartão de perfil — a pessoa por trás do nome

Escrito em 08/12/2026 (FUN-1193, desenho A do estudo "perfil entre usuários",
aprovado pelo Kauan). Componentes: `shared/CartaoDaPessoa`,
`shared/ConteudoDoCartaoDePerfil`, `shared/ProvedorDoCartaoDePerfil` e
`configuracoes/OQueOsColegasVeem`. Regras do que aparece: `lib/perfil/cartao.ts`.

## A regra

**Todo nome ou foto de um colega do escritório abre o cartão de perfil.** Quem
mostra uma pessoa (avatar, nome, menção, responsável) embrulha o que já estava
na tela no `CartaoDaPessoa`, com o id do usuário:

```tsx
<CartaoDaPessoa usuarioId={c.userId} nome={c.nome} repete>
  <AvatarImage src={c.fotoUrl} name={c.nome} size={32} />
</CartaoDaPessoa>
<CartaoDaPessoa usuarioId={c.userId} nome={c.nome}>{c.nome}</CartaoDaPessoa>
```

- **Um ponto de parada por pessoa.** Foto e nome lado a lado: o nome é o botão
  (Tab e leitor de tela, "Abrir o cartão de Ana"); a foto leva `repete` — abre
  com o mouse e o toque, mas fica fora do Tab e do leitor. Foto e nome no mesmo
  bloco (a ficha do responsável, a linha do ranking): um `CartaoDaPessoa` só em
  volta dos dois.
- **Sem caixa.** O gatilho é um botão sem fundo nem borda, que sublinha no
  passar do mouse e tem o foco visível da marca. Não muda o desenho da linha.
- **O clique não sobe.** Abrir o cartão não abre a linha em volta (a linha da
  tabela que leva à ficha, o cartão que é link).
- **Não dentro de outro controle.** Nada de cartão dentro de um `<a>`, de um
  `<button>` ou de um cartão arrastável (o Quadro de tarefas): a linha inteira
  já faz outra coisa. Nesses lugares a pessoa continua sem cartão.
- **Só usuário do escritório.** Pessoa do Hub, contato do cliente e
  responsável em texto livre não têm id de usuário: passe `null`, e o nome fica
  como texto.
- **Só no app interno.** O provedor fica no layout do grupo `(app)`. No portal
  do cliente, nas páginas públicas e nos testes não há provedor, e o
  `CartaoDaPessoa` devolve o conteúdo como estava.

## O cartão

Um `Popover` (o painel do `FilterButton`, 288 px), Esc e clique fora fecham.

1. **No alto:** a foto de 48 px (ou as iniciais), o nome e os setores ativos
   (`SetoresDaPessoa`, até 3 chips e "+N"; quem vê o escritório inteiro,
   "Todos os setores").
2. **Os campos que a pessoa ligou**, um por linha no desenho do painel de
   filtros: o rótulo em caixa alta (`c41-rotulo`) e o valor embaixo — Cargo, No
   escritório desde (mês e ano), Aniversário (dia e mês), Pode me perguntar
   sobre. O que está desligado não aparece, nem como "Não informado".
3. **Conquistas mais raras:** até 3, Lendária antes de Épica, Rara e Comum,
   com o ícone da conquista e o `SeloDaRaridade`. Quem saiu do ranking da
   Academia não mostra nenhuma.
4. **No próprio cartão**, o link "Mudar o que os colegas veem", para Sua conta.

Enquanto busca, o esqueleto da foto e de duas linhas; sem acesso (outro
escritório, conta desativada, o técnico "Integração"), o `VazioDeSecao` com
"Não deu para abrir o cartão desta pessoa." — a mesma frase para todos os
casos, sem dizer qual.

**Nunca no cartão:** salário, CPF e documentos, dado do DP além do cargo e do
mês/ano de entrada, ano de nascimento, férias, atestados e faltas, ofensiva da
Academia, tarefas e chamados da pessoa, link para a ficha. O tipo do cartão não
tem campo para nada disso (o teste confere as chaves).

## Sua conta › "O que os colegas veem"

Um bloco de configuração (`SecaoDeConfiguracao`) com a lista de ajustes
(`LinhaDeAjuste`) e o "Salvar" no pé; ao lado, em telas largas, a prévia do
cartão como os colegas veem, mudando junto com as chaves.

- **Tudo nasce desligado** e só a própria pessoa liga; o administrador não liga
  por ela.
- **Opção sem dado aparece travada, com o caminho**: o aniversário pelo bloco
  Aniversário da mesma tela; a entrada e o cargo pela ficha de colaborador, que
  o DP completa.
- **"Pode me perguntar sobre"** é texto de até 120 caracteres, com o contador
  "N de 120" à direita da linha; desligar guarda o texto, que volta ao religar.
- A auditoria registra quais opções mudaram, sem a data nem o texto.

## Onde já vale (08/12/2026)

Academia (Feed, Hall dos campeões, pódio, ranking, média e evolução),
mensagens e responsáveis/participantes do chamado, comentários e menções das
tarefas, responsáveis da parte de uma transferência e as pessoas no cabeçalho de
Setores (cada foto abre o cartão; o círculo do fim leva a Usuários).

Ficaram de fora, por estarem dentro de um link ou de um botão: a Atividade do
Início, o cartão da lista de chamados, o Quadro de tarefas, o seletor de
responsável e o menu do usuário.

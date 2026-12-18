# Virada do Contábil Core (MIG-1461)

Roteiro do dia em que o setor Contábil deixa o Contábil Core (o sistema original) e passa a
trabalhar no módulo Contábil Core do Connect. O porte, a carga e a conferência estão descritos em
`docs/CONTABIL-CORE.md` (seções "Blocos e virada" e "Carga dos dados"); este arquivo é só a ordem
dos passos, as conferências e a volta atrás.

Quem faz: o Kauan (a carga e o liga/desliga na produção são dele), com o Ângelo conferindo os
números. A data é combinada com o Ângelo e com a coordenação do Contábil.

## Antes do dia

1. **Data marcada** e avisada ao Contábil: no dia da virada, ninguém lança no Contábil Core original
   depois do horário combinado (a carga é um retrato; o que for lançado lá depois não vem).
2. **Volume do armazenamento.** A carga grava arquivos em `storage/contabil-core/` (financeiro,
   comprovantes, faturas). No EasyPanel, essa pasta precisa estar num volume, senão o próximo deploy
   apaga tudo. Conferir antes, no serviço do Connect: `storage/contabil-core` aparece em Volumes.
3. **Usuário somente leitura** no PostgreSQL do original
   (`scripts/contabil-core/usuario-somente-leitura.sql`), já criado no ensaio.
4. **Ensaio da véspera** (sem `--gravar`), para ver se apareceu empresa sem par, pessoa sem par ou
   linha que as travas do Connect recusariam. Corrigir no original, pela tela de lá, o que der.
5. **PR da virada pronto e não mergeado**: tira o aviso "Até a virada, continue usando o Contábil
   Core" (`src/app/(app)/contabil-core/page.tsx`) e o texto "As empresas chegam com a carga dos dados
   no dia da virada". Sem migration.

## No dia

As variáveis da carga vão por ambiente, nunca por argumento (ver o cabeçalho de
`scripts/contabil-core/carga.ts`): `CARGA_ORIGEM_URL`, `CARGA_ORIGEM_SSL`, `CARGA_TENANT_ID`,
`DATABASE_URL`. Rodar da pasta raiz do Connect onde o `storage/` é o do volume de produção.

1. **Simular:** `npx tsx --require ./scripts/contabil-core/sem-server-only.cjs scripts/contabil-core/carga.ts`
   (sem `--gravar`). Ler as contagens e o relatório (arquivo local, fora do git).
2. **Gravar:** o mesmo comando com `--gravar`. Código de saída 1 quer dizer linha pulada ou recusada:
   ler `puladas` no relatório e decidir se segue.
3. **Conferir:** `scripts/contabil-core/conferir-carga.ts` (só lê os dois lados). Com
   `--dominio=<pasta>`, compara também o TXT do Domínio gerado para cada arquivo.
4. **Conferência do Ângelo:** uma empresa grande e uma pequena — saldo das contas bancárias, NEO
   pendente, última exportação para o Domínio e a conciliação do último mês batem com o original.
5. **Ligar** os módulos para o escritório (Configurações › Módulos): `contabil_core`; a revisão do
   fechamento (`contabil_revisao`) só depois de validada com o time (MEL-1466).
6. **Mergear e publicar** o PR da virada.
7. **Menu:** quem já tinha a ordem do menu salva usa "Restaurar padrão" para ver os grupos novos do
   Contábil (a ordem salva passa por cima da estrutura nova).
8. **Original em somente leitura:** o Contábil Core original fica no ar só para consulta.

## Depois da virada: nunca rodar a carga de novo

A carga é um espelho: cada linha entra com o id do original e **sobrescreve** o que estiver no
Connect. Depois que o Contábil começar a trabalhar no Connect, rodar a carga apagaria o trabalho
feito aqui nas empresas espelhadas. Tirar o acesso do usuário somente leitura ao fim do dia.

## Volta atrás

- **No mesmo dia, antes de alguém trabalhar no Connect:** desligar `contabil_core` nos Módulos e
  avisar o Contábil para voltar ao original. O espelho fica no banco e não atrapalha; a próxima
  tentativa roda a carga de novo por cima.
- **Depois que o Contábil trabalhou no Connect:** não há volta automática. O que foi lançado no
  Connect teria de ser refeito no original. Por isso a conferência (passo 4) vem antes de ligar.

# Solicitações finalizadas do Acessórias nas Transferências (MIG-1440)

Pedido do Kauan (17/12/2026): trazer as solicitações já finalizadas do Acessórias para dentro das Transferências. Entram todas, internas e externas, com as mensagens e os anexos. A que não tem empresa no Connect fica de fora, com o motivo no relatório.

## Como cada uma entra

| No Acessórias | No Connect |
|---|---|
| Abertura e finalização | As datas da transferência e da parte do setor, que entra Finalizada |
| Departamento | O setor que recebe. "Solicitações internas", "Dpto interno" e "Sucesso do cliente" não têm setor igual e vão para a Controladoria; `--setor=` troca |
| Quem abriu | Quem pediu, pelo e-mail. Sem usuário no Connect, fica o nome de lá (`originRequester`), e o lado de origem mostra "Cliente" ou "Acessórias" |
| Primeira mensagem, junto com a abertura | A descrição |
| As outras mensagens | Comentários na Atividade, com o autor e a data de lá, sem o "Comentário:" que o Acessórias põe na frente |
| Mudanças de status, responsável e prazo, que lá são mensagens | Os eventos do Connect: começou, finalizou, reabriu, mudou os responsáveis, editou. "Aguardando o cliente" fica como comentário |
| Anexos | Documentos da transferência |
| Número, tipo, departamento, responsáveis, contatos, prazo, avaliação | "Dados do pedido" |

- Nada avisa ninguém: sem notificação, e-mail, tarefa aberta, prazo nem portal.
- `handoffs.origin = 'acessorias'` e `originId` marcam a origem e são únicos no escritório: rodar de novo pula o que já veio.
- O histórico trazido fica fora do tempo de resposta e das entregas da Controladoria, da Gestão e do resumo do dia da equipe (`SO_DO_CONNECT`, `src/lib/handoffs.ts`). Indicador novo que conte transferências usa o mesmo filtro.
- A exigência do contrato de prestação de serviço (MEL-1438) é da abertura pela tela e não vale para este histórico.

## Passo a passo

Na pasta do repositório, com a `main` atualizada e o `.env` apontando para a produção.

1. **Migration antes do deploy**: `npx prisma migrate deploy`. Conferir `20261217190000_transferencias_origem`.
2. **Backup** do banco.
3. `npx prisma generate`
4. **Simular** (não grava):
   ```
   npx tsx --env-file=.env scripts/acessorias/importar-solicitacoes.ts --reler
   ```
   Conferir o relatório em `.local/acessorias-solicitacoes`. Para deixar alguma de fora, `--pular=<números>`, também nos passos seguintes.
5. **Amostra** de 10, espalhadas pelos anos. No fim, o script diz quanto tempo a carga inteira leva nesse ritmo:
   ```
   npx tsx --env-file=.env scripts/acessorias/importar-solicitacoes.ts --gravar --quem=<seu e-mail no Connect> --limite=10
   ```
6. **Copiar os arquivos** (abaixo) e abrir algumas em Transferências › Finalizadas.
7. **Carga inteira**: o mesmo comando, sem `--limite`. Se cair, rodar de novo continua de onde parou.
8. Copiar os arquivos de novo. Apagar a cópia local e a pasta `.local/acessorias-solicitacoes`, que têm dado de cliente.

### Os arquivos

Sem as variáveis `ARQUIVOS_S3_*`, o script grava em `storage/drive/<id do escritório>/` da pasta de onde roda e mostra o caminho no fim. Copie o conteúdo para o volume `storage/drive/<id do escritório>/` do app **logo em seguida**: até lá, o download desses documentos não abre. O token do bucket só aceita a máquina do app, então na máquina local o caminho é este. Disco e bucket convivem (docs/ARQUIVOS-NO-R2.md).

## O que pode ficar de fora

- **Empresa não está no Connect**: cadastre a empresa e rode de novo.
- **Anexo que não baixou**: a solicitação inteira fica para a próxima rodada. Se o arquivo não existir mais lá, `--aceitar-sem-anexo` a traz sem ele, e o relatório diz qual.
- **Anexo de formato que o Connect não aceita** (programa, por exemplo) ou acima de 100 MB: a transferência entra sem ele, e o relatório diz qual.

## Desfazer

As trazidas se acham por `origin = 'acessorias'`. Voltar é restaurar o backup; não há "desfazer" automático.

# Situação da inscrição estadual pelo arquivo da Receita do PR

Escrito em 16/12/2026 (MEL-1371). O código está em `src/lib/societario/ieDoPr/`
e a tela em Licenças › Inscrição estadual (`/licencas/inscricao-estadual`).

## De onde vem

A Receita do Paraná publica, todo dia de madrugada, dois ZIPs com as inscrições
do CAD/ICMS. Um GET comum basta: sem login, sem captcha e sem certificado.

| Arquivo | Endereço | Em 16/12/2026 |
|---|---|---|
| Ativos | `http://processos.fazenda.pr.gov.br/arquivos/ativos` | 484.518 linhas |
| Cancelados e paralisados | `http://processos.fazenda.pr.gov.br/arquivos/cancelados` | 118.757 linhas |

Uma linha por inscrição: `IE;CNPJ;AAAAMM;código;CEP;CNAE`. O primeiro dígito do
código é a situação (1 ativo, 7 paralisado, 8 baixado, 9 cancelado), em todos os
4.169 códigos da tabela da Receita.

O que não está escrito na fonte:

- o que é o `AAAAMM`. Nos cancelados parece o mês da situação; a tela o mostra
  como "Mês no arquivo" e diz isso na nota;
- a inscrição baixada a pedido do contribuinte não aparece em nenhum dos dois.
  Por isso "não encontrada" não é tratada como irregular.

Só há HTTP: o HTTPS não responde. Por isso o conteúdo é tratado como não
confiável.

## A rodada

Uma rodada boa por dia, a partir das 7h de Brasília, no agendador dos alertas.
Se falhar, tenta de novo até três vezes, com duas horas entre elas. Os ZIPs são
baixados uma vez para todos os escritórios com a conferência ligada.

Entram as empresas ativas, jurídicas e do PR. O que cada uma recebe:

| Resultado | Quando | O que muda |
|---|---|---|
| Encontrada | A inscrição está no arquivo, com o CNPJ do cadastro | Grava a situação |
| Não encontrada | Não está em nenhum dos dois | Situação "não encontrada" |
| Outro CNPJ, fora do padrão, sem CNPJ | O cadastro precisa de conferência | A situação gravada não muda |
| Sem inscrição | O cadastro está sem, e a Receita tem uma ativa para o CNPJ | Só sugere; quem grava é uma pessoa |

## O que derruba a rodada inteira

Nada é gravado antes de tudo isto passar:

- ZIP de mais de 30 MB, texto de mais de 120 MB, mais de um arquivo dentro ou
  soma de verificação errada;
- menos de 300 mil ativos ou de 60 mil cancelados;
- mais de 20 linhas fora do formato. Com uma a vinte, a rodada segue, mas
  nenhuma empresa vira "não encontrada" nela;
- arquivo mais antigo que o da última rodada, ou com data no futuro;
- quantidade de linhas mais de 5% diferente da última rodada boa (a folga cresce
  0,2 ponto por dia parado, para a trava não se fechar para sempre);
- pelo efeito na carteira: mais de 10 empresas **e** mais de 10% das ativas
  saindo de ativa de uma vez, ou menos de 30% das inscrições achadas. Só nesta a
  coordenação pode clicar em "Já conferi, aplicar".

Os números estão em `regras.ts`. O motivo da recusa fica em `ie_rodadas` e
aparece na tela.

## Avisos

A primeira rodada manda um resumo só ao Societário. Depois, um aviso por empresa
que mudou; com mais de cinco no mesmo dia, um resumo. A recusa avisa na última
tentativa do dia, ou na primeira quando é pelo efeito na carteira.

## Ligar e desligar

Nasce desligada. A coordenação do Societário liga na tela, e ligar já faz a
primeira conferência. Ligada, o robô deixa de ler o CICAD (`vigiar_ie`).

Medido em 16/12/2026 com os arquivos do dia e 323 empresas de teste: 7,5 s na
primeira rodada (a leitura dos dois arquivos leva menos de 1 s; o resto é gravar
a carteira) e uns 40 MB de memória a mais.

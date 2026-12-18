// As miniaturas da grade para os arquivos que já estavam nos Arquivos antes
// dela (18/12/2026, MEL-1478, decisão I3). Rodada única, em lotes, retomável.
//
//   npx tsx --env-file=.env scripts/miniaturas-dos-arquivos.ts --simular             # só conta
//   npx tsx --env-file=.env scripts/miniaturas-dos-arquivos.ts --limite=500          # gera 500
//   npx tsx --env-file=.env scripts/miniaturas-dos-arquivos.ts --limite=20000 --lote=100
//   npx tsx --env-file=.env scripts/miniaturas-dos-arquivos.ts --refazer-falhas      # tenta de novo as que falharam
//
// O .env precisa do DATABASE_URL da produção e das quatro ARQUIVOS_S3_* (o
// bucket R2 dos Arquivos, docs/ARQUIVOS-NO-R2.md) — sem elas, os arquivos do
// bucket dão "falhou" e a miniatura iria para o disco local. Só PDF e foto,
// fora da lixeira, até 40 MB. Cada arquivo tentado fica anotado no banco
// (`thumbnailAt`): parar no meio (Ctrl+C) e rodar de novo continua de onde
// parou. Os arquivos que chegam pela tela, pelo portal, pela API e pela pasta
// de rede já ganham a miniatura sozinhos; este script é só para os antigos (e
// os que ficaram de fora da fila numa carga grande da rede).
//
// Imprime só contagens, nunca nome de arquivo ou de cliente.

import { armazenamentoDoDrive } from "../src/lib/drive/servidor";
import { dependenciasDeVerdade, gerarMiniaturasAntigas, lerArgumentos } from "../src/lib/drive/miniaturasAntigas";

const opcoes = lerArgumentos(process.argv.slice(2));
if ("erro" in opcoes) {
  console.error(opcoes.erro);
  process.exit(1);
}

const inicio = Date.now();
gerarMiniaturasAntigas(opcoes, dependenciasDeVerdade(armazenamentoDoDrive, (t) => console.log(t)))
  .then((r) => {
    const mb = (r.bytes / 1024 / 1024).toFixed(1);
    const segundos = Math.round((Date.now() - inicio) / 1000);
    if (opcoes.simular) {
      console.log(`Simulação: ${r.vistos} arquivos (${mb} MB) ganhariam miniatura nesta rodada (limite ${opcoes.limite}). Nada foi lido nem gravado.`);
      return;
    }
    console.log(`Pronto em ${segundos} s: ${r.vistos} arquivos (${mb} MB) — ${r.gerada} com miniatura, ${r["sem-miniatura"]} sem tipo, ${r.falhou} falharam, ${r.sumiu} sumiram.`);
    if (r.vistos >= opcoes.limite) console.log("Chegou ao limite: rode de novo para continuar de onde parou.");
  })
  .catch((err) => {
    console.error("Falhou:", err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => process.exit());

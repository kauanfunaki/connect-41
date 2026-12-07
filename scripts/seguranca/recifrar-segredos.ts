// Recifra os segredos do banco com a chave atual (MEL-1157, 07/12/2026).
//
//   npx tsx --env-file=.env scripts/seguranca/recifrar-segredos.ts            # prévia: só conta
//   npx tsx --env-file=.env scripts/seguranca/recifrar-segredos.ts --aplicar  # regrava
//
// Para que serve:
// - Depois de trocar a SECRETS_ENCRYPTION_KEY: a chave de antes vai para a
//   SECRETS_ENCRYPTION_KEY_PREVIOUS, a nova entra na SECRETS_ENCRYPTION_KEY, e
//   este script regrava tudo com a nova. Quando a prévia disser "a recifrar: 0"
//   e "ilegível: 0" em todas as colunas, a _PREVIOUS pode sair.
// - Uma vez depois do deploy do MEL-1157: passa o formato antigo (sem id da
//   chave) para o novo, cifra o usuário e o endereço das senhas do Apoio que
//   estavam em texto e passa os tokens antigos dos links de documento para o
//   hash (o servidor também faz esta última parte ao subir).
//
// O .env usado precisa das MESMAS chaves do EasyPanel (atual e, numa troca, a
// anterior). Com outra chave, a prévia mostra tudo "ilegível" e nada é
// gravado. Imprime só contagens, nunca valor. Passo a passo da troca:
// docs/SEGREDOS-CIFRADOS.md.

import { problemaDaChaveDosSegredos } from "../../src/lib/crypto";
import { recifrarSegredos } from "../../src/lib/seguranca/recifrar";
import { hashearTokensAntigos } from "../../src/lib/envios/tokensAntigos";

const aplicar = process.argv.includes("--aplicar");

async function main() {
  const problema = problemaDaChaveDosSegredos();
  if (problema) {
    // A chave nova tem de ser forte antes de regravar tudo com ela.
    console.error(`Recusado: ${problema}`);
    process.exitCode = 1;
    return;
  }
  console.log(aplicar ? "Regravando com a chave atual.\n" : "Prévia (nada é gravado). Para regravar, rode de novo com --aplicar.\n");
  const colunas = await recifrarSegredos({ aplicar });
  for (const c of colunas) {
    const partes = [
      `na chave atual: ${c["na-chave-atual"]}`,
      `a recifrar: ${c["a-recifrar"]}`,
      `a cifrar (texto antigo): ${c["a-cifrar"]}`,
      `ilegível: ${c.ilegivel}`,
      `vazio: ${c.vazio}`,
      ...(aplicar ? [`gravados: ${c.gravados}`, `mudaram no meio-tempo: ${c.mudaram}`] : []),
    ];
    console.log(`${c.coluna}\n  ${partes.join(" · ")}`);
  }
  const links = await hashearTokensAntigos({ aplicar });
  console.log(`\nLinks de documento com token em texto: ${links.emTexto}${aplicar ? ` · passados para o hash: ${links.passados}` : ""}`);
  const ilegiveis = colunas.reduce((s, c) => s + c.ilegivel, 0);
  if (ilegiveis > 0) {
    console.log(`\nAtenção: ${ilegiveis} valor(es) não abrem com nenhuma das chaves configuradas. Confira a SECRETS_ENCRYPTION_KEY e a SECRETS_ENCRYPTION_KEY_PREVIOUS antes de tirar a anterior.`);
  }
}

main()
  .catch((err) => {
    console.error("Falhou:", err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => process.exit());

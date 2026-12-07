import { problemaDaChaveDosSegredos } from "@/lib/crypto";

/**
 * A chave dos segredos na subida do servidor (MEL-1157, 07/12/2026): curta,
 * ausente ou o valor de exemplo do .env.example, o servidor de produção não
 * sobe — cifrar com ela seria guardar o segredo do cliente atrás de uma chave
 * adivinhável. Fora da produção, só avisa. Chamada por src/instrumentation.ts.
 */
export function exigirChaveForteAoSubir(producao: boolean): void {
  const problema = problemaDaChaveDosSegredos();
  if (!problema) return;
  if (producao) {
    console.error(`[MEL-1157] O servidor não sobe: ${problema} Passo a passo em docs/SEGREDOS-CIFRADOS.md.`);
    process.exit(1);
  }
  console.warn(`[MEL-1157] ${problema}`);
}

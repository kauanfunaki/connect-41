// O Omie simulado para testar no localhost (08/12/2026, MEL-1150 fase 1): liga
// na subida do servidor (src/instrumentation.ts) quando `OMIE_SIMULADO` aponta
// uma pasta, fora da produção e com o banco na própria máquina. As regras estão
// em ./simuladoRegras.ts; as respostas de exemplo, em scripts/omie-simulado/.
//
// Ligado, toda chamada ao Omie do servidor (`chamarOmie`, e a fila por cima
// dele) responde dos arquivos — nada sai para o Omie de verdade. Os scripts
// (`npx tsx scripts/…`) não passam pela subida do servidor e não são afetados.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { motivoParaNaoSimular, respostaDaMemoria, respostaDoArquivo, type MemoriaDoOmieSimulado, type RespostaSimulada } from "./simuladoRegras";
import { ehChamadaDasContas, novoEstadoDasContas, respostaDasContas, semearDasContas, type EstadoDasContasSimuladas } from "./simuladoDasContas";
import { ehChamadaDosContratos, novoEstadoDosContratos, respostaDosContratos, semearDosContratos, type EstadoDosContratosSimulados } from "./simuladoDosContratos";
import { ehChamadaDasOS, novoEstadoDasOS, respostaDasOS, semearDasOS, type EstadoDasOSSimuladas } from "./simuladoDasOS";

/** A chave do transporte em `globalThis` — a que `chamarOmie` procura. */
export const CHAVE_DO_OMIE_SIMULADO = "__connectOmieSimulado";

async function lerArquivo(pasta: string, modulo: string, call: string): Promise<unknown | undefined> {
  // O serviço é "financas/mf": só letras e barras (conferido em `chamarOmie`); o método, só letras.
  if (!/^[A-Za-z]+$/.test(call)) return undefined;
  try {
    return JSON.parse(await readFile(path.join(pasta, ...modulo.split("/"), `${call}.json`), "utf8"));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw err;
  }
}

/**
 * Um `fetch` que responde como o Omie, dos arquivos da pasta e da memória.
 * As contas a pagar e a receber (08/12/2026, fase 2) vivem num Omie de bolso
 * (`simuladoDasContas.ts`), semeado com os títulos de
 * `financas/mf/ListarMovimentos.json`; o arquivo de um método das contas só
 * responde quando um caso dele bate (os erros de exemplo).
 */
export function fetchDoOmieSimulado(
  pasta: string,
  memoria: MemoriaDoOmieSimulado = new Map(),
  contas: EstadoDasContasSimuladas = novoEstadoDasContas(),
  contratos: EstadoDosContratosSimulados = novoEstadoDosContratos(),
  ordens: EstadoDasOSSimuladas = novoEstadoDasOS(),
  /**
   * O CNPJ que a conta simulada diz ter (`OMIE_SIMULADO_CNPJ`, MEL-1292): a Nova
   * NFS-e só emite pela empresa cujo documento está na conta
   * (`conferirEmissor`), e o arquivo `geral/empresas/ListarEmpresas.json` tem
   * um CNPJ inventado. Com ele, a empresa local de teste emite.
   */
  cnpjDaConta: string | null = null
): typeof fetch {
  const semearContas = async () => {
    if (contas.semeado) return;
    const movimentos = await lerArquivo(pasta, "financas/mf", "ListarMovimentos");
    semearDasContas(contas, movimentos === undefined ? {} : (respostaDoArquivo(movimentos, {})?.corpo ?? {}));
  };
  return (async (url: string | URL | Request, init?: RequestInit) => {
    const endereco = typeof url === "string" ? url : url instanceof URL ? url.href : url.url;
    const modulo = endereco.replace(/^https?:\/\/[^/]+\/api\/v1\//, "").replace(/\/+$/, "");
    const { call, param } = JSON.parse(String(init?.body ?? "{}")) as { call: string; param?: Record<string, unknown>[] };
    const p = param?.[0] ?? {};
    let r: RespostaSimulada | null = null;
    if (ehChamadaDasOS(modulo)) {
      // As ordens de serviço da Nova NFS-e (09/12/2026, MEL-1292): um Omie de
      // bolso semeado com servicos/os/ListarOS.json, que confere a estrutura
      // do IncluirOS contra a documentação.
      if (!ordens.semeado) {
        const lista = await lerArquivo(pasta, "servicos/os", "ListarOS");
        semearDasOS(ordens, lista === undefined ? {} : (respostaDoArquivo(lista, {})?.corpo ?? {}));
      }
      r = respostaDasOS(ordens, modulo, call, p);
    } else if (ehChamadaDosContratos(modulo)) {
      // Os contratos de serviço (08/12/2026, FUN-1262): um Omie de bolso como o
      // das contas, semeado com servicos/contrato/ListarContratos.json. Faturar
      // cria a conta a receber nas contas simuladas.
      if (!contratos.semeado) {
        const lista = await lerArquivo(pasta, "servicos/contrato", "ListarContratos");
        semearDosContratos(contratos, lista === undefined ? {} : (respostaDoArquivo(lista, {})?.corpo ?? {}));
      }
      await semearContas();
      r = respostaDosContratos(contratos, contas, modulo, call, p);
    } else if (ehChamadaDasContas(modulo, call, p)) {
      if (modulo !== "financas/mf") {
        const doMetodo = await lerArquivo(pasta, modulo, call);
        r = doMetodo === undefined ? null : respostaDoArquivo(doMetodo, p);
      }
      if (!r) {
        await semearContas();
        r = respostaDasContas(contas, modulo, call, p);
      }
    } else {
      const arquivo = await lerArquivo(pasta, modulo, call);
      r = (arquivo === undefined ? null : respostaDoArquivo(arquivo, p)) ?? respostaDaMemoria(memoria, modulo, call, p);
    }
    const doc = (cnpjDaConta ?? "").replace(/\D/g, "");
    if (doc.length === 14 && modulo === "geral/empresas" && call === "ListarEmpresas" && r.status === 200) {
      const corpo = r.corpo as { empresas_cadastro?: Record<string, unknown>[] };
      if (Array.isArray(corpo.empresas_cadastro) && corpo.empresas_cadastro[0]) {
        r = { ...r, corpo: { ...corpo, empresas_cadastro: [{ ...corpo.empresas_cadastro[0], cnpj: doc }, ...corpo.empresas_cadastro.slice(1)] } };
      }
    }
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
}

/** Liga o Omie simulado, se a configuração deixa. Chamado uma vez, na subida do servidor. */
export function ligarOmieSimuladoSePedido(env: NodeJS.ProcessEnv = process.env): void {
  if (!env.OMIE_SIMULADO) return;
  const motivo = motivoParaNaoSimular(env);
  if (motivo) {
    console.warn(`[Omie simulado] desligado: ${motivo}.`);
    return;
  }
  const pasta = path.resolve(env.OMIE_SIMULADO);
  (globalThis as Record<string, unknown>)[CHAVE_DO_OMIE_SIMULADO] = fetchDoOmieSimulado(pasta, undefined, undefined, undefined, undefined, env.OMIE_SIMULADO_CNPJ ?? null);
  console.warn(`[Omie simulado] LIGADO: as chamadas ao Omie respondem de ${pasta}. Nada sai para o Omie de verdade.`);
}

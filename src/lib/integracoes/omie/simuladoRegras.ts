// O Omie simulado para testar no localhost — as regras puras (08/12/2026,
// MEL-1150 fase 1). A leitura dos arquivos e o liga-desliga estão em
// ./simulado.ts; o transporte que o usa, em `chamarOmie` (./cliente.ts).
//
// Para o Kauan testar no localhost, antes do PR, o que lê e o que grava no
// Omie sem uma conta de verdade: cada chamada responde de um arquivo JSON da
// pasta do `OMIE_SIMULADO` (`<pasta>/<serviço>/<método>.json`, por exemplo
// `financas/mf/ListarMovimentos.json`). Sem arquivo:
//
// - listagem (`Listar…`, `Pesquisar…`): uma página vazia;
// - gravação (`Incluir…`, `Alterar…`, `Lancar…`, `Cancelar…`, `Faturar…`,
//   `Upsert…`, `Excluir…`, `Concluir…`): grava na memória do servidor e
//   responde sucesso — e o mesmo código de integração de novo responde "já
//   cadastrado", como o Omie;
// - consulta (`Consultar…`): o registro gravado na memória, pelo código de
//   integração ou pelo código do Omie; senão, "não cadastrado".
//
// O arquivo é a resposta, como o Omie a manda; com `faultstring`, é um erro
// (HTTP 500). Para responder conforme o pedido: `{ "casos": [{ "quando":
// { "cTpLancamento": "CC" }, "resposta": … }], "padrao": … }` — o primeiro
// caso cujos campos batem com os do pedido.

export type RespostaSimulada = { status: number; corpo: unknown };

type Registro = Record<string, unknown>;

/** O que o Omie simulado gravou, por serviço — vive enquanto o servidor estiver de pé. */
export type MemoriaDoOmieSimulado = Map<string, Registro[]>;

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

const GRAVACAO = /^(Incluir|Alterar|Upsert|Lancar|Cancelar|Faturar|Excluir|Concluir|Reverter|Encerra|Gerar|Prorrogar)/;
const LISTAGEM = /^(Listar|Pesquisar)/;
const CONSULTA = /^(Consultar|Obter|Status)/;

/** Os campos de código de integração que o Omie usa (`codigo_lancamento_integracao`, `cCodIntOS`, `codInt`…). */
const ehCampoDeIntegracao = (k: string) => /integracao|^cCodInt|^codInt/i.test(k);
/** Os códigos do Omie (`codigo_lancamento_omie`, `nCodOS`…). */
const ehCampoDoOmie = (k: string) => /_omie$|^nCod/.test(k);

function bate(param: Record<string, unknown>, quando: Record<string, unknown>): boolean {
  return Object.entries(quando).every(([k, v]) => String(param[k] ?? "") === String(v ?? ""));
}

function falha(mensagem: string): RespostaSimulada {
  return { status: 500, corpo: { faultstring: mensagem, faultcode: "SOAP-ENV:Client-Simulado" } };
}

/**
 * O arquivo da chamada, já lido, vira a resposta. Com `casos` e sem `padrao`,
 * o pedido que não bate com caso nenhum devolve `null`: segue para a memória
 * do Omie simulado (é como se faz um erro de exemplo só para um pedido — o
 * "observacao": "erro" das contas, 08/12/2026).
 */
export function respostaDoArquivo(arquivo: unknown, param: Record<string, unknown>): RespostaSimulada | null {
  const o = obj(arquivo);
  let corpo: unknown = arquivo;
  if (Array.isArray(o.casos) || "padrao" in o) {
    const caso = (Array.isArray(o.casos) ? o.casos : []).map(obj).find((c) => bate(param, obj(c.quando)));
    if (!caso && !("padrao" in o)) return null;
    corpo = caso ? caso.resposta : o.padrao;
  }
  if (typeof obj(corpo).faultstring === "string") return { status: 500, corpo };
  return { status: 200, corpo: corpo ?? {} };
}

/**
 * A resposta de uma chamada sem arquivo, pela memória do Omie simulado. A
 * gravação nova ganha um código do Omie (a partir de 900001) e responde no
 * formato das contas (`codigo_status` "0").
 */
export function respostaDaMemoria(memoria: MemoriaDoOmieSimulado, modulo: string, call: string, param: Record<string, unknown>): RespostaSimulada {
  const registros = memoria.get(modulo) ?? [];
  memoria.set(modulo, registros);
  if (LISTAGEM.test(call)) return { status: 200, corpo: { pagina: 1, total_de_paginas: 1, registros: 0, total_de_registros: 0 } };

  const chaveDeIntegracao = Object.keys(param).find(ehCampoDeIntegracao);
  const codigoDeIntegracao = chaveDeIntegracao ? String(param[chaveDeIntegracao] ?? "") : "";
  const chaveDoOmie = Object.keys(param).find(ehCampoDoOmie);
  const acharRegistro = () =>
    registros.find(
      (r) =>
        (codigoDeIntegracao && Object.entries(r).some(([k, v]) => ehCampoDeIntegracao(k) && String(v) === codigoDeIntegracao)) ||
        (chaveDoOmie && String(r[chaveDoOmie] ?? "") === String(param[chaveDoOmie]))
    );

  if (CONSULTA.test(call)) {
    const r = acharRegistro();
    return r ? { status: 200, corpo: r } : falha("ERROR: Registro não cadastrado! (Omie simulado)");
  }
  if (GRAVACAO.test(call)) {
    const existente = acharRegistro();
    if (/^Incluir/.test(call) && existente && codigoDeIntegracao) {
      return falha(`ERROR: Registro já cadastrado para o código de integração [${codigoDeIntegracao}] ! (Omie simulado)`);
    }
    if (existente) {
      Object.assign(existente, param);
      return { status: 200, corpo: { ...existente, codigo_status: "0", descricao_status: `${call} feito (Omie simulado).` } };
    }
    const codigoDoOmie = 900001 + [...memoria.values()].reduce((n, l) => n + l.length, 0);
    const novo: Registro = { ...param, codigo_lancamento_omie: codigoDoOmie };
    registros.push(novo);
    return {
      status: 200,
      corpo: {
        codigo_lancamento_omie: codigoDoOmie,
        ...(chaveDeIntegracao ? { [chaveDeIntegracao]: codigoDeIntegracao } : {}),
        codigo_status: "0",
        descricao_status: `${call} feito (Omie simulado).`,
      },
    };
  }
  return falha(`ERROR: O Omie simulado não tem resposta para ${modulo} ${call} — crie o arquivo ${modulo}/${call}.json.`);
}

/** A pasta só vale fora da produção e com o banco na própria máquina. */
export function motivoParaNaoSimular(env: { NODE_ENV?: string; OMIE_SIMULADO?: string; DATABASE_URL?: string }): string | null {
  if (!env.OMIE_SIMULADO) return "OMIE_SIMULADO não definido";
  if (env.NODE_ENV === "production") return "em produção o Omie simulado nunca liga";
  let host = "";
  try {
    host = new URL(env.DATABASE_URL ?? "").hostname;
  } catch {
    return "DATABASE_URL ilegível";
  }
  if (!["localhost", "127.0.0.1", "::1", "[::1]", "host.docker.internal"].includes(host)) {
    return `o banco (${host || "sem host"}) não é desta máquina — o Omie simulado só liga com banco local, para dado de mentira não ir para um banco de verdade`;
  }
  return null;
}

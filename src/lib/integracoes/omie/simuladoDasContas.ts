// O Omie simulado das contas a pagar e a receber (08/12/2026, MEL-1150 fase 2,
// módulo 4) — para o Kauan testar no localhost incluir, editar, dar baixa e
// desfazer sem uma conta do Omie de verdade. Puro; quem o liga é
// ./simulado.ts, com o mesmo `OMIE_SIMULADO` da fase 1.
//
// As contas vivem na memória do servidor, como um Omie de bolso: começam com
// os títulos do arquivo `financas/mf/ListarMovimentos.json` da pasta (os
// mesmos que a leitura importa) e mudam com cada gravação. Por isso a leitura
// ("Ler agora") vê o que foi gravado — sem isto, a baixa feita no Connect
// sumiria na leitura seguinte, porque o arquivo não muda. Reiniciar o next dev
// volta tudo ao arquivo.
//
// Responde, no formato da documentação (ver ./contasNoOmie.ts):
//   financas/contapagar e financas/contareceber: Incluir…, Alterar…,
//     Consultar…, LancarPagamento/LancarRecebimento,
//     CancelarPagamento/CancelarRecebimento;
//   financas/mf ListarMovimentos: os títulos (com `nCodTitulo`, só o dele) e,
//     com `cTpLancamento: "BX"`, as baixas de um título. As linhas de conta
//     corrente (`"CC"`) continuam vindo do arquivo.
// Como o Omie: o mesmo código de integração de novo responde "já cadastrado",
// título baixado não se altera, baixa acima do saldo é recusada.
//
// Desde 08/12/2026 (FUN-1263), a conta a receber tem também o boleto e o PIX
// (financas/contareceberboleto e financas/pix, em ./simuladoDosBoletos.ts); o
// `cNumBoleto` do arquivo é o boleto gerado direto no Omie.

import type { RespostaSimulada } from "./simuladoRegras";
import { SERVICO_DO_BOLETO, SERVICO_DO_PIX } from "./boletosNoOmie";
import { codigoDeBarrasSimulado, respostaDosBoletos } from "./simuladoDosBoletos";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const texto = (v: unknown): string => (v === null || v === undefined || typeof v === "object" ? "" : String(v).trim());
const numero = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(texto(v).replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};
const centavos = (v: unknown) => Math.round(numero(v) * 100);

type BaixaSimulada = {
  codigo_baixa: number;
  codigo_baixa_integracao: string;
  valor: number;
  juros: number;
  multa: number;
  desconto: number;
  data: string;
  conta: unknown;
  cancelada: boolean;
};

/** O boleto de uma conta a receber no Omie de bolso (08/12/2026, FUN-1263 — ver ./simuladoDosBoletos.ts). */
export type BoletoSimulado = { numero: string; numeroBancario: string; codigoBarras: string; emissao: string; vencimento: string; cancelado: boolean };
export type PixSimulado = { id: number; codigoDeIntegracao: string; valor: number; copiaCola: string; status: "REGISTRADO" | "LIQUIDADO" | "CANCELADO"; emissao: string };

export type ContaSimulada = {
  natureza: "P" | "R";
  /** O cadastro como o Omie o devolve no Consultar…. */
  cadastro: Obj;
  cancelada: boolean;
  baixas: BaixaSimulada[];
  /** O CNPJ do fornecedor, quando veio do arquivo (a leitura o usa). */
  documento: string;
  alterada: { dAlt: string; hAlt: string };
  boleto?: BoletoSimulado;
  pix?: PixSimulado[];
};

export type EstadoDasContasSimuladas = { contas: Map<string, ContaSimulada>; proximo: number; semeado: boolean };

export function novoEstadoDasContas(): EstadoDasContasSimuladas {
  return { contas: new Map(), proximo: 900001, semeado: false };
}

function agoraNoOmie(agora: Date): { dAlt: string; hAlt: string } {
  const sp = new Date(agora.getTime() - 3 * 60 * 60 * 1000).toISOString();
  return { dAlt: `${sp.slice(8, 10)}/${sp.slice(5, 7)}/${sp.slice(0, 4)}`, hAlt: sp.slice(11, 19) };
}

function falha(mensagem: string): RespostaSimulada {
  return { status: 500, corpo: { faultstring: mensagem, faultcode: "SOAP-ENV:Client-Simulado" } };
}

const ok = (corpo: Obj): RespostaSimulada => ({ status: 200, corpo });

/** Os títulos do arquivo de movimentos viram as contas iniciais (uma vez por servidor). */
export function semearDasContas(estado: EstadoDasContasSimuladas, corpoDosMovimentos: unknown, agora = new Date()): void {
  if (estado.semeado) return;
  estado.semeado = true;
  const lista = obj(corpoDosMovimentos).movimentos;
  for (const item of Array.isArray(lista) ? lista : []) {
    const d = obj(obj(item).detalhes);
    const r = obj(obj(item).resumo);
    const id = texto(d.nCodTitulo);
    const natureza = texto(d.cNatureza).toUpperCase();
    if (!id || (natureza !== "P" && natureza !== "R") || estado.contas.has(id)) continue;
    const status = texto(d.cStatus).toUpperCase().replace(/[\s_]/g, "");
    const conta: ContaSimulada = {
      natureza,
      cadastro: {
        codigo_lancamento_omie: Number(id),
        codigo_lancamento_integracao: "",
        codigo_cliente_fornecedor: d.nCodCliente ?? null,
        data_vencimento: texto(d.dDtVenc),
        data_previsao: texto(d.dDtPrevisao) || texto(d.dDtVenc),
        data_emissao: texto(d.dDtEmissao),
        valor_documento: numero(d.nValorTitulo),
        codigo_categoria: texto(d.cCodCateg),
        // Sem o campo no arquivo, sem o campo na resposta: a leitura distingue "sem projeto" de "não sei".
        ...("cCodProjeto" in d ? { codigo_projeto: d.cCodProjeto } : {}),
        // O contrato de serviço do título (08/12/2026, FUN-1262).
        ...("nCodCtr" in d ? { nCodCtr: d.nCodCtr, cNumCtr: texto(d.cNumCtr) } : {}),
        id_conta_corrente: d.nCodCC ?? 0,
        numero_documento: texto(d.cNumTitulo),
        observacao: "",
      },
      cancelada: status === "CANCELADO",
      baixas: [],
      documento: texto(d.cCPFCNPJCliente),
      alterada: agoraNoOmie(agora),
    };
    const pago = status === "PAGO" || status === "RECEBIDO" || texto(r.cLiquidado).toUpperCase() === "S" ? numero(d.nValorTitulo) : numero(r.nValPago);
    if (pago > 0) {
      conta.baixas.push({
        codigo_baixa: 800000 + estado.contas.size,
        codigo_baixa_integracao: "",
        valor: pago,
        juros: 0,
        multa: 0,
        desconto: 0,
        data: texto(d.dDtPagamento) || texto(d.dDtVenc),
        conta: d.nCodCC ?? 0,
        cancelada: false,
      });
    }
    // O boleto gerado direto no Omie (08/12/2026, FUN-1263): o `cNumBoleto` do arquivo.
    const numeroDoBoleto = texto(d.cNumBoleto);
    if (natureza === "R" && numeroDoBoleto) {
      conta.boleto = {
        numero: numeroDoBoleto,
        numeroBancario: `1${numeroDoBoleto.padStart(10, "0")}`,
        codigoBarras: texto(d.cCodigoBarras) || codigoDeBarrasSimulado(texto(d.dDtVenc), Math.round(numero(d.nValorTitulo) * 100), numeroDoBoleto),
        emissao: texto(d.dDtEmissao),
        vencimento: texto(d.dDtVenc),
        cancelado: false,
      };
    }
    estado.contas.set(id, conta);
  }
}

/**
 * Uma conta nova no Omie de bolso, criada por outro serviço simulado — a conta
 * a receber que o faturamento de um contrato gera (08/12/2026, FUN-1262), com
 * o `nCodCtr` dele. Devolve o código do título.
 */
export function incluirTituloSimulado(
  estado: EstadoDasContasSimuladas,
  p: { natureza: "P" | "R"; cliente: unknown; valor: number; vencimento: string; emissao: string; categoria: string; numeroDocumento: string; contrato?: { nCodCtr: number; cNumCtr: string } },
  agora = new Date()
): number {
  const id = estado.proximo++;
  estado.contas.set(String(id), {
    natureza: p.natureza,
    cadastro: {
      codigo_lancamento_omie: id,
      codigo_lancamento_integracao: "",
      codigo_cliente_fornecedor: p.cliente,
      data_vencimento: p.vencimento,
      data_previsao: p.vencimento,
      data_emissao: p.emissao,
      valor_documento: p.valor,
      codigo_categoria: p.categoria,
      codigo_projeto: 0,
      id_conta_corrente: 0,
      numero_documento: p.numeroDocumento,
      observacao: "",
      ...(p.contrato ? { nCodCtr: p.contrato.nCodCtr, cNumCtr: p.contrato.cNumCtr } : {}),
    },
    cancelada: false,
    baixas: [],
    documento: "",
    alterada: agoraNoOmie(agora),
  });
  return id;
}

const valendo = (c: ContaSimulada) => c.baixas.filter((b) => !b.cancelada);
const pagoCentavos = (c: ContaSimulada) => valendo(c).reduce((s, b) => s + Math.round(b.valor * 100), 0);
const boletoValendo = (c: ContaSimulada) => (c.boleto && !c.boleto.cancelado ? c.boleto : null);

function statusDoTitulo(c: ContaSimulada): string {
  if (c.cancelada) return "CANCELADO";
  const pago = pagoCentavos(c);
  const valor = centavos(c.cadastro.valor_documento);
  if (pago >= valor && valor > 0) return c.natureza === "P" ? "PAGO" : "RECEBIDO";
  if (pago > 0) return "PAGTO PARCIAL";
  return "A VENCER";
}

function consulta(c: ContaSimulada): Obj {
  const b = boletoValendo(c);
  return {
    ...c.cadastro,
    status_titulo: statusDoTitulo(c),
    info: { dInc: c.alterada.dAlt, hInc: c.alterada.hAlt, ...c.alterada, uAlt: "SIMULADO" },
    // A estrutura `boleto` do conta_receber_cadastro (só a receber).
    ...(c.natureza === "R" ? { boleto: { cGerado: b ? "S" : "N", dDtEmBol: b?.emissao ?? "", cNumBoleto: b?.numero ?? "", cNumBancario: b?.numeroBancario ?? "", nPerJuros: 0, nPerMulta: 0 } } : {}),
  };
}

function movimento(id: string, c: ContaSimulada): Obj {
  const valor = numero(c.cadastro.valor_documento);
  const pago = pagoCentavos(c) / 100;
  const ultima = valendo(c).at(-1);
  const distribuicao = Array.isArray(c.cadastro.distribuicao) ? (c.cadastro.distribuicao as unknown[]).map(obj) : [];
  return {
    detalhes: {
      nCodTitulo: Number(id),
      cNumTitulo: texto(c.cadastro.numero_documento),
      dDtEmissao: texto(c.cadastro.data_emissao),
      dDtVenc: texto(c.cadastro.data_vencimento),
      dDtPrevisao: texto(c.cadastro.data_previsao) || texto(c.cadastro.data_vencimento),
      dDtPagamento: pago > 0 ? (ultima?.data ?? "") : "",
      nCodCliente: c.cadastro.codigo_cliente_fornecedor ?? null,
      cCPFCNPJCliente: c.documento,
      cNatureza: c.natureza,
      cStatus: statusDoTitulo(c).replace(" ", "_"),
      nValorTitulo: valor,
      cCodCateg: texto(c.cadastro.codigo_categoria),
      cNumDocFiscal: "",
      nCodCC: c.cadastro.id_conta_corrente ?? 0,
      ...("codigo_projeto" in c.cadastro ? { cCodProjeto: c.cadastro.codigo_projeto } : {}),
      // O boleto do título (só a receber), como a leitura o lê.
      ...(c.natureza === "R" ? { cNumBoleto: boletoValendo(c)?.numero ?? "", cCodigoBarras: boletoValendo(c)?.codigoBarras ?? "" } : {}),
      ...("nCodCtr" in c.cadastro ? { nCodCtr: c.cadastro.nCodCtr, cNumCtr: texto(c.cadastro.cNumCtr) } : {}),
    },
    resumo: { cLiquidado: pago >= valor ? "S" : "N", nValPago: pago, nValAberto: Math.max(0, valor - pago) },
    ...(distribuicao.length > 0
      ? { departamentos: distribuicao.map((d) => ({ cCodDepartamento: texto(d.cCodDep), nDistrPercentual: numero(d.nPerDep), nDistrValor: numero(d.nValDep) })) }
      : {}),
  };
}

function acharConta(estado: EstadoDasContasSimuladas, param: Obj, natureza: "P" | "R" | null): [string, ContaSimulada] | null {
  const omie = texto(param.codigo_lancamento_omie ?? param.codigo_lancamento);
  const integracao = texto(param.codigo_lancamento_integracao);
  for (const [id, c] of estado.contas) {
    if (natureza && c.natureza !== natureza) continue;
    if ((omie && omie !== "0" && id === omie) || (integracao && texto(c.cadastro.codigo_lancamento_integracao) === integracao)) return [id, c];
  }
  return null;
}

/** A chamada é das contas (e não das linhas de conta corrente, que vêm do arquivo)? */
export function ehChamadaDasContas(modulo: string, call: string, param: Obj): boolean {
  if (modulo === "financas/contapagar" || modulo === "financas/contareceber") return true;
  if (modulo === SERVICO_DO_BOLETO.modulo || modulo === SERVICO_DO_PIX.modulo) return true;
  return modulo === "financas/mf" && call === "ListarMovimentos" && texto(param.cTpLancamento).toUpperCase() !== "CC";
}

const CAMPOS_DA_CHAVE = new Set(["codigo_lancamento_omie", "codigo_lancamento_integracao"]);

export function respostaDasContas(estado: EstadoDasContasSimuladas, modulo: string, call: string, param: Obj, agora = new Date()): RespostaSimulada {
  if (modulo === SERVICO_DO_BOLETO.modulo || modulo === SERVICO_DO_PIX.modulo) return respostaDosBoletos(estado, modulo, call, param, agora);
  const natureza: "P" | "R" | null = modulo === "financas/contapagar" ? "P" : modulo === "financas/contareceber" ? "R" : null;
  const nome = natureza === "R" ? "Conta a receber" : "Conta a pagar";

  if (call === "ListarMovimentos") {
    const titulo = texto(param.nCodTitulo);
    if (texto(param.cTpLancamento).toUpperCase() === "BX") {
      const c = titulo ? estado.contas.get(titulo) : undefined;
      const movimentos = c
        ? valendo(c).map((b) => ({
            // O valor do movimento em `nValorMovCC`, como a leitura das parciais lê.
            detalhes: { nCodTitulo: Number(titulo), nCodBaixa: b.codigo_baixa, dDtPagamento: b.data, cNatureza: c.natureza, nCodCC: b.conta, nValorMovCC: b.valor },
            resumo: { nValPago: b.valor },
          }))
        : [];
      return ok({ nPagina: 1, nTotPaginas: 1, nRegistros: movimentos.length, nTotRegistros: movimentos.length, movimentos });
    }
    const movimentos = [...estado.contas.entries()].filter(([id]) => !titulo || id === titulo).map(([id, c]) => movimento(id, c));
    return ok({ nPagina: 1, nTotPaginas: 1, nRegistros: movimentos.length, nTotRegistros: movimentos.length, movimentos });
  }
  if (!natureza) return falha(`ERROR: O Omie simulado não tem resposta para ${modulo} ${call}.`);

  if (/^Incluir/.test(call)) {
    const integracao = texto(param.codigo_lancamento_integracao);
    if (integracao && acharConta(estado, { codigo_lancamento_integracao: integracao }, null)) {
      return falha(`ERROR: ${nome} já cadastrada para o código de integração [${integracao}] ! (Omie simulado)`);
    }
    for (const campo of ["codigo_cliente_fornecedor", "data_vencimento", "valor_documento", "codigo_categoria"]) {
      if (!texto(param[campo])) return falha(`ERROR: O campo [${campo}] não foi informado! (Omie simulado)`);
    }
    const id = String(estado.proximo++);
    estado.contas.set(id, {
      natureza,
      cadastro: { codigo_projeto: 0, id_conta_corrente: 0, ...param, codigo_lancamento_omie: Number(id) },
      // (A inclusão pela API sempre diz o projeto: zero é "sem projeto".)
      cancelada: false,
      baixas: [],
      documento: "",
      alterada: agoraNoOmie(agora),
    });
    return ok({ codigo_lancamento_omie: Number(id), codigo_lancamento_integracao: integracao, codigo_status: "0", descricao_status: "Lançamento cadastrado com sucesso! (Omie simulado)" });
  }

  if (/^Consultar/.test(call)) {
    const achada = acharConta(estado, param, natureza);
    return achada ? ok(consulta(achada[1])) : falha("ERROR: Lançamento não cadastrado! (Omie simulado)");
  }

  if (/^Alterar/.test(call)) {
    const achada = acharConta(estado, param, natureza);
    if (!achada) return falha("ERROR: Lançamento não cadastrado! (Omie simulado)");
    const [id, c] = achada;
    if (c.cancelada) return falha("ERROR: Não é possível alterar um título cancelado! (Omie simulado)");
    if (pagoCentavos(c) >= centavos(c.cadastro.valor_documento)) return falha("ERROR: Não é possível alterar um título já baixado! (Omie simulado)");
    for (const [k, v] of Object.entries(param)) if (!CAMPOS_DA_CHAVE.has(k)) c.cadastro[k] = v;
    c.alterada = agoraNoOmie(agora);
    return ok({ codigo_lancamento_omie: Number(id), codigo_lancamento_integracao: texto(c.cadastro.codigo_lancamento_integracao), codigo_status: "0", descricao_status: "Lançamento alterado com sucesso! (Omie simulado)" });
  }

  if (/^Lancar/.test(call)) {
    const achada = acharConta(estado, param, natureza);
    if (!achada) return falha("ERROR: Lançamento não cadastrado! (Omie simulado)");
    const [id, c] = achada;
    const integracao = texto(param.codigo_baixa_integracao);
    if (integracao && [...estado.contas.values()].some((x) => valendo(x).some((b) => b.codigo_baixa_integracao === integracao))) {
      return falha(`ERROR: Baixa já cadastrada para o código de integração [${integracao}] ! (Omie simulado)`);
    }
    if (c.cancelada) return falha("ERROR: Título cancelado não recebe baixa! (Omie simulado)");
    const aberto = centavos(c.cadastro.valor_documento) - pagoCentavos(c);
    const valor = centavos(param.valor);
    if (valor <= 0) return falha("ERROR: O campo [valor] não foi informado! (Omie simulado)");
    if (valor > aberto) return falha("ERROR: O valor da baixa é maior que o saldo em aberto do título! (Omie simulado)");
    if (!texto(param.codigo_conta_corrente)) return falha("ERROR: O campo [codigo_conta_corrente] não foi informado! (Omie simulado)");
    const baixa: BaixaSimulada = {
      codigo_baixa: estado.proximo++,
      codigo_baixa_integracao: integracao,
      valor: valor / 100,
      juros: numero(param.juros),
      multa: numero(param.multa),
      desconto: numero(param.desconto),
      data: texto(param.data),
      conta: param.codigo_conta_corrente,
      cancelada: false,
    };
    c.baixas.push(baixa);
    c.alterada = agoraNoOmie(agora);
    const liquidado = pagoCentavos(c) >= centavos(c.cadastro.valor_documento);
    return ok({
      codigo_lancamento: Number(id),
      codigo_lancamento_integracao: texto(c.cadastro.codigo_lancamento_integracao),
      codigo_baixa: baixa.codigo_baixa,
      codigo_baixa_integracao: integracao,
      liquidado: liquidado ? "S" : "N",
      valor_baixado: baixa.valor,
      codigo_status: "0",
      descricao_status: natureza === "P" ? "Pagamento lançado com sucesso! (Omie simulado)" : "Recebimento lançado com sucesso! (Omie simulado)",
    });
  }

  if (/^Cancelar/.test(call)) {
    const codigo = texto(param.codigo_baixa);
    for (const c of estado.contas.values()) {
      if (c.natureza !== natureza) continue;
      const b = c.baixas.find((x) => String(x.codigo_baixa) === codigo && !x.cancelada);
      if (!b) continue;
      b.cancelada = true;
      c.alterada = agoraNoOmie(agora);
      return ok({ codigo_baixa: b.codigo_baixa, codigo_baixa_integracao: b.codigo_baixa_integracao, codigo_status: "0", descricao_status: natureza === "P" ? "Pagamento cancelado com sucesso! (Omie simulado)" : "Recebimento cancelado com sucesso! (Omie simulado)" });
    }
    return falha("ERROR: Baixa não cadastrada! (Omie simulado)");
  }

  return falha(`ERROR: O Omie simulado não tem resposta para ${modulo} ${call}.`);
}

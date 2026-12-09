// O Omie simulado dos boletos e do PIX (08/12/2026, FUN-1263) — o boleto e o
// PIX vivem na conta a receber do Omie de bolso (./simuladoDasContas.ts), e a
// leitura e o Consultar do título os mostram. Puro; responde no formato da
// documentação (ver ./boletosNoOmie.ts):
//
//   financas/contareceberboleto: GerarBoleto, ObterBoleto, ProrrogarBoleto,
//     CancelarBoleto — pelo `nCodTitulo`;
//   financas/pix: GerarPix, ObterPix, CancelarPix.
//
// Como o Omie (o que se sabe dele): a conta corrente do título precisa emitir
// boleto — a "Banco simulado" (4455001) emite; sem conta, ou outra conta (a do
// SIM-108), o GerarBoleto recusa com o erro, e é por ele que o Connect fica
// sabendo (não há consulta da conta antes: o `bol_sn` não diz se ela emite,
// medição de 09/12/2026). Gerar de novo com o boleto valendo devolve o mesmo. O
// mesmo `cCodIntPix` de novo responde "já cadastrado". CancelarPix sem
// `lDel: false` cancela a conta junto, como o padrão do Omie.
//
// O link do PDF aponta para um endereço `.invalid` (não existe): no
// localhost, "Abrir PDF" abre uma aba que não carrega — nada sai para o Omie.

import { modulo11DoBoleto } from "./boletosNoOmie";
import type { RespostaSimulada } from "./simuladoRegras";
import type { BoletoSimulado, ContaSimulada, EstadoDasContasSimuladas, PixSimulado } from "./simuladoDasContas";

type Obj = Record<string, unknown>;
const texto = (v: unknown): string => (v === null || v === undefined || typeof v === "object" ? "" : String(v).trim());
const numero = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(texto(v).replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};
const centavos = (v: unknown) => Math.round(numero(v) * 100);

/** As contas correntes do Omie simulado que emitem boleto. */
export const CONTAS_COM_BOLETO = new Set(["4455001"]);

function falha(mensagem: string): RespostaSimulada {
  return { status: 500, corpo: { faultstring: mensagem, faultcode: "SOAP-ENV:Client-Simulado" } };
}
const ok = (corpo: Obj): RespostaSimulada => ({ status: 200, corpo });

const dataOmie = (d: Date) => {
  const sp = new Date(d.getTime() - 3 * 60 * 60 * 1000).toISOString();
  return `${sp.slice(8, 10)}/${sp.slice(5, 7)}/${sp.slice(0, 4)}`;
};
const chave = (dataDoOmie: string) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dataDoOmie);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
};

/**
 * Um código de barras de 44 dígitos coerente (banco 999, o fator de
 * vencimento da regra de 2025 e o dígito geral pelo módulo 11): a linha
 * digitável que o Connect monta dele confere.
 */
export function codigoDeBarrasSimulado(vencimentoDoOmie: string, valorCentavos: number, nossoNumero: string): string {
  const k = chave(vencimentoDoOmie) ?? "2026-12-31";
  const dias = Math.round((Date.parse(`${k}T00:00:00Z`) - Date.parse("2025-02-22T00:00:00Z")) / 86_400_000);
  const fator = String(1000 + Math.max(0, dias) % 9000).padStart(4, "0");
  const valor = String(Math.max(0, Math.min(9_999_999_999, valorCentavos))).padStart(10, "0");
  const livre = `${"0".repeat(25)}${nossoNumero.replace(/\D/g, "")}`.slice(-25);
  const sem = `9999${fator}${valor}${livre}`;
  const dv = modulo11DoBoleto(sem);
  return `${sem.slice(0, 4)}${dv}${sem.slice(4)}`;
}

function acharReceber(estado: EstadoDasContasSimuladas, param: Obj): [string, ContaSimulada] | null {
  const id = texto(param.nCodTitulo);
  const c = id ? estado.contas.get(id) : undefined;
  if (c && c.natureza === "R") return [id, c];
  return null;
}

const aberto = (c: ContaSimulada) => centavos(c.cadastro.valor_documento) - c.baixas.filter((b) => !b.cancelada).reduce((s, b) => s + Math.round(b.valor * 100), 0);

function respostaDoBoleto(id: string, b: BoletoSimulado, mensagem: string): RespostaSimulada {
  return ok({
    cLinkBoleto: `https://boleto.simulado.invalid/${id}-${b.numero}.pdf`,
    cCodStatus: "0",
    cDesStatus: `${mensagem} (Omie simulado)`,
    dDtEmBol: b.emissao,
    cNumBoleto: b.numero,
    cCodBarras: b.codigoBarras,
    nPerJuros: 1,
    nPerMulta: 2,
    cNumBancario: b.numeroBancario,
    dDescontoCond1: "",
    vDescontoCond1: 0,
  });
}

function respostaDoPix(id: string, p: PixSimulado, mensagem: string | null): RespostaSimulada {
  return ok({
    nIdPix: p.id,
    cCodIntPix: p.codigoDeIntegracao,
    nCodTitulo: Number(id),
    vValor: p.valor,
    dEmissao: p.emissao,
    cUrlPix: `https://pix.simulado.invalid/${p.id}.pdf`,
    cQrCode: p.copiaCola,
    cCopiaCola: p.copiaCola,
    cStatus: p.status,
    ...(mensagem ? { cCodStatus: "0", cDescStatus: `${mensagem} (Omie simulado)` } : {}),
  });
}

export function respostaDosBoletos(estado: EstadoDasContasSimuladas, modulo: string, call: string, param: Obj, agora = new Date()): RespostaSimulada {
  if (modulo === "financas/pix") return respostaDoPixSimulado(estado, call, param, agora);

  const achada = acharReceber(estado, param);
  if (!achada) return falha("ERROR: Título não cadastrado! (Omie simulado)");
  const [id, c] = achada;
  const valendo = c.boleto && !c.boleto.cancelado ? c.boleto : null;

  if (call === "GerarBoleto") {
    if (c.cancelada) return falha("ERROR: Título cancelado não gera boleto! (Omie simulado)");
    if (aberto(c) <= 0) return falha("ERROR: Título já liquidado! (Omie simulado)");
    if (valendo) return respostaDoBoleto(id, valendo, "Boleto já gerado para o título");
    const conta = texto(c.cadastro.id_conta_corrente);
    if (!conta || conta === "0") return falha("ERROR: O título não tem conta corrente informada para a cobrança! (Omie simulado)");
    if (!CONTAS_COM_BOLETO.has(conta)) return falha("ERROR: A conta corrente do título não está configurada para emitir boletos! (Omie simulado)");
    const seq = String(estado.proximo++);
    const vencimento = texto(c.cadastro.data_vencimento);
    const b: BoletoSimulado = {
      numero: seq.padStart(8, "0"),
      numeroBancario: `1${seq.padStart(10, "0")}`,
      codigoBarras: codigoDeBarrasSimulado(vencimento, aberto(c), seq),
      emissao: dataOmie(agora),
      vencimento,
      cancelado: false,
    };
    c.boleto = b;
    return respostaDoBoleto(id, b, "Boleto gerado com sucesso!");
  }

  if (call === "ObterBoleto") {
    if (!valendo) return falha("ERROR: Não existe boleto gerado para este título! (Omie simulado)");
    return respostaDoBoleto(id, valendo, "Boleto obtido com sucesso!");
  }

  if (call === "ProrrogarBoleto") {
    if (!valendo) return falha("ERROR: Não existe boleto gerado para este título! (Omie simulado)");
    const novo = texto(param.dDtVenc);
    const k = chave(novo);
    if (!k) return falha("ERROR: O campo [dDtVenc] não foi informado! (Omie simulado)");
    if (k < (chave(dataOmie(agora)) ?? k)) return falha("ERROR: A nova data de vencimento não pode ser anterior a hoje! (Omie simulado)");
    valendo.vencimento = novo;
    valendo.codigoBarras = codigoDeBarrasSimulado(novo, aberto(c), valendo.numero);
    c.cadastro.data_vencimento = novo;
    c.cadastro.data_previsao = novo;
    return respostaDoBoleto(id, valendo, "Boleto prorrogado com sucesso!");
  }

  if (call === "CancelarBoleto") {
    if (!valendo) return falha("ERROR: Não existe boleto gerado para este título! (Omie simulado)");
    valendo.cancelado = true;
    return ok({ cCodStatus: "0", cDesStatus: "Boleto cancelado com sucesso! (Omie simulado)" });
  }

  return falha(`ERROR: O Omie simulado não tem resposta para ${modulo} ${call}.`);
}

function respostaDoPixSimulado(estado: EstadoDasContasSimuladas, call: string, param: Obj, agora: Date): RespostaSimulada {
  const todos = [...estado.contas.entries()].flatMap(([id, c]) => (c.pix ?? []).map((p) => ({ id, c, p })));
  const achar = () => {
    const nId = texto(param.nIdPix);
    const cod = texto(param.cCodIntPix);
    const tit = texto(param.nCodTitulo);
    return (
      todos.find((x) => (nId && nId !== "0" && String(x.p.id) === nId) || (cod && x.p.codigoDeIntegracao === cod)) ??
      (tit ? [...todos].reverse().find((x) => x.id === tit) : undefined) ??
      null
    );
  };

  if (call === "GerarPix") {
    const cod = texto(param.cCodIntPix);
    if (cod && todos.some((x) => x.p.codigoDeIntegracao === cod)) return falha(`ERROR: PIX já cadastrado para o código de integração [${cod}] ! (Omie simulado)`);
    const achada = acharReceber(estado, param);
    if (!achada) return falha("ERROR: Título não cadastrado! (Omie simulado)");
    const [id, c] = achada;
    if (c.cancelada) return falha("ERROR: Título cancelado não gera PIX! (Omie simulado)");
    const valor = centavos(param.vValor);
    if (valor <= 0) return falha("ERROR: O campo [vValor] não foi informado! (Omie simulado)");
    if (valor > aberto(c)) return falha("ERROR: O valor do PIX é maior que o saldo em aberto do título! (Omie simulado)");
    const p: PixSimulado = {
      id: estado.proximo++,
      codigoDeIntegracao: cod,
      valor: valor / 100,
      copiaCola: `00020101021226860014br.gov.bcb.pix2564pix.simulado.invalid/qr/${id}${String(valor).padStart(10, "0")}5204000053039865802BR5913OMIE SIMULADO6009SAO PAULO6304ABCD`,
      status: "REGISTRADO",
      emissao: dataOmie(agora),
    };
    c.pix = [...(c.pix ?? []), p];
    return respostaDoPix(id, p, "PIX gerado com sucesso!");
  }

  if (call === "ObterPix" || call === "ObterStatusPix") {
    const x = achar();
    return x ? respostaDoPix(x.id, x.p, null) : falha("ERROR: PIX não cadastrado! (Omie simulado)");
  }

  if (call === "CancelarPix") {
    const x = achar();
    if (!x) return falha("ERROR: PIX não cadastrado! (Omie simulado)");
    if (x.p.status !== "REGISTRADO") return falha(`ERROR: PIX ${x.p.status.toLowerCase()} não pode ser cancelado! (Omie simulado)`);
    x.p.status = "CANCELADO";
    // Como o Omie: sem lDel false, a conta a receber vai junto.
    if (param.lDel !== false && texto(param.lDel).toLowerCase() !== "false") x.c.cancelada = true;
    return ok({ cCodStatus: "0", cDescStatus: "PIX cancelado com sucesso! (Omie simulado)" });
  }

  return falha(`ERROR: O Omie simulado não tem resposta para financas/pix ${call}.`);
}

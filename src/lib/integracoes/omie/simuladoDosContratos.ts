// O Omie simulado dos Contratos de Serviço (08/12/2026, FUN-1262) — para o
// Kauan testar no localhost incluir, alterar, ativar, suspender, faturar e o
// lote do mês sem uma conta do Omie de verdade. Puro; quem o liga é
// ./simulado.ts, com o mesmo `OMIE_SIMULADO`.
//
// Os contratos vivem na memória do servidor, como um Omie de bolso: começam
// com os do arquivo `servicos/contrato/ListarContratos.json` da pasta e mudam
// com cada gravação — a leitura ("Atualizar do Omie") vê o que foi gravado.
// Faturar um contrato cria, nas contas simuladas (`simuladoDasContas.ts`), a
// conta a receber com o `nCodCtr` dele: a leitura das contas a liga ao
// contrato, como o Omie faria. Reiniciar o next dev volta tudo ao arquivo.
//
// Responde, no formato da documentação (ver ./contratos.ts):
//   servicos/contrato: ListarContratos, ConsultarContrato, IncluirContrato,
//     AlterarContrato, UpsertContrato;
//   servicos/contratofat: AtivarContrato, SuspenderContrato,
//     ReativarContrato, CancelarContrato, FaturarContrato, ObterContratos;
//   servicos/contratolote: FaturarLoteContrato, StatusLoteContrato.
// O `servicos/contratotpfat` vem do arquivo. Como o Omie: o mesmo código de
// integração de novo responde "já cadastrado", contrato fora da situação certa
// é recusado, e faturar duas vezes no mês também. Erro de exemplo: número do
// contrato "ERRO" na inclusão ou na alteração.

import type { RespostaSimulada } from "./simuladoRegras";
import { incluirTituloSimulado, type EstadoDasContasSimuladas } from "./simuladoDasContas";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const texto = (v: unknown): string => (v === null || v === undefined || typeof v === "object" ? "" : String(v).trim());
const numero = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(texto(v).replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

type ContratoSimulado = { cadastro: Obj; faturadoEm: string | null };

export type EstadoDosContratosSimulados = { contratos: Map<string, ContratoSimulado>; proximo: number; lotes: Map<string, Obj>; semeado: boolean };

export function novoEstadoDosContratos(): EstadoDosContratosSimulados {
  return { contratos: new Map(), proximo: 700001, lotes: new Map(), semeado: false };
}

const falha = (mensagem: string): RespostaSimulada => ({ status: 500, corpo: { faultstring: mensagem, faultcode: "SOAP-ENV:Client-Simulado" } });
const ok = (corpo: Obj): RespostaSimulada => ({ status: 200, corpo });

function hojeEmSaoPaulo(agora: Date): string {
  return new Date(agora.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
const chaveDoOmie = (d: string) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(d);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
};
const dataDoOmie = (key: string) => `${key.slice(8, 10)}/${key.slice(5, 7)}/${key.slice(0, 4)}`;

/** Os contratos do arquivo viram os iniciais (uma vez por servidor). */
export function semearDosContratos(estado: EstadoDosContratosSimulados, corpoDaLista: unknown): void {
  if (estado.semeado) return;
  estado.semeado = true;
  const lista = obj(corpoDaLista).contratoCadastro;
  for (const item of Array.isArray(lista) ? lista : []) {
    const c = structuredClone(obj(item));
    const id = texto(obj(c.cabecalho).nCodCtr);
    if (id && id !== "0") estado.contratos.set(id, { cadastro: c, faturadoEm: null });
  }
}

function acharContrato(estado: EstadoDosContratosSimulados, param: Obj): [string, ContratoSimulado] | null {
  const chave = obj(param.contratoChave);
  const cab = obj(param.cabecalho);
  const id = texto(chave.nCodCtr ?? cab.nCodCtr ?? param.nCodCtr);
  const integracao = texto(chave.cCodIntCtr ?? cab.cCodIntCtr);
  for (const [k, c] of estado.contratos) {
    if ((id && id !== "0" && k === id) || (integracao && texto(obj(c.cadastro.cabecalho).cCodIntCtr) === integracao)) return [k, c];
  }
  return null;
}

/** O valor do mês, como o Omie calcula: a soma dos itens. */
function recalcular(c: Obj): void {
  const itens = Array.isArray(c.itensContrato) ? c.itensContrato.map(obj) : [];
  let total = 0;
  for (const it of itens) {
    const ic = obj(it.itemCabecalho);
    const t = Math.round(numero(ic.quant || 1) * numero(ic.valorUnit) * 100) / 100;
    ic.valorTotal = t;
    it.itemCabecalho = ic;
    total += t;
  }
  obj(c.cabecalho).nValTotMes = Math.round(total * 100) / 100;
}

function situacao(c: ContratoSimulado): string {
  return texto(obj(c.cadastro.cabecalho).cCodSit) || "00";
}

/** A etapa 20 do ObterContratos: ativo, na vigência, com o dia já chegado e não faturado no mês. */
function aFaturar(c: ContratoSimulado, hoje: string): boolean {
  const cab = obj(c.cadastro.cabecalho);
  if (situacao(c) !== "10") return false;
  if (c.faturadoEm && c.faturadoEm.slice(0, 7) === hoje.slice(0, 7)) return false;
  const inicio = chaveDoOmie(texto(cab.dVigInicial));
  const fim = chaveDoOmie(texto(cab.dVigFinal));
  if ((inicio && inicio > hoje) || (fim && fim < hoje)) return false;
  return numero(cab.nDiaFat) <= Number(hoje.slice(8, 10));
}

function faturar(estado: EstadoDosContratosSimulados, contas: EstadoDasContasSimuladas | null, id: string, c: ContratoSimulado, hoje: string): number {
  const cab = obj(c.cadastro.cabecalho);
  const inf = obj(c.cadastro.infAdic);
  const venc = obj(c.cadastro.vencTextos);
  c.faturadoEm = hoje;
  const os = estado.proximo++;
  // A conta a receber que o faturamento gera, ligada ao contrato pelo nCodCtr.
  if (contas) {
    let vencimento = hoje;
    if (texto(venc.cTpVenc) === "002" && numero(venc.nDiaFixo) > 0) vencimento = `${hoje.slice(0, 8)}${String(Math.min(28, numero(venc.nDiaFixo))).padStart(2, "0")}`;
    else if (numero(venc.nDias) > 0) {
      const d = new Date(`${hoje}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() + numero(venc.nDias));
      vencimento = d.toISOString().slice(0, 10);
    }
    if (vencimento < hoje) {
      const d = new Date(`${vencimento}T12:00:00Z`);
      d.setUTCMonth(d.getUTCMonth() + 1);
      vencimento = d.toISOString().slice(0, 10);
    }
    incluirTituloSimulado(contas, {
      natureza: "R",
      cliente: cab.nCodCli ?? null,
      valor: numero(cab.nValTotMes),
      vencimento: dataDoOmie(vencimento),
      emissao: dataDoOmie(hoje),
      categoria: texto(inf.cCodCateg),
      numeroDocumento: `NFS-${os}`.slice(0, 20),
      contrato: { nCodCtr: Number(id), cNumCtr: texto(cab.cNumCtr) },
    });
  }
  return os;
}

/** Aplica o pedido de alteração por cima do contrato (o cabeçalho campo a campo; as outras partes, inteiras; os itens pelo codItem). */
function aplicar(estado: EstadoDosContratosSimulados, alvo: Obj, param: Obj): void {
  const cab = obj(alvo.cabecalho);
  for (const [k, v] of Object.entries(obj(param.cabecalho))) if (k !== "nCodCtr" && k !== "cCodIntCtr") cab[k] = v;
  alvo.cabecalho = cab;
  for (const parte of ["departamentos", "infAdic", "vencTextos", "emailCliente", "observacoes"]) if (parte in param) alvo[parte] = structuredClone(param[parte]);
  if (Array.isArray(param.itensContrato)) {
    const atuais = Array.isArray(alvo.itensContrato) ? alvo.itensContrato.map(obj) : [];
    for (const novo of param.itensContrato.map(obj)) {
      const ic = obj(novo.itemCabecalho);
      const existente = ic.codItem ? atuais.find((a) => texto(obj(a.itemCabecalho).codItem) === texto(ic.codItem)) : undefined;
      if (existente) {
        Object.assign(obj(existente.itemCabecalho), ic);
        if (novo.itemDescrServ) existente.itemDescrServ = structuredClone(novo.itemDescrServ);
      } else {
        atuais.push({ ...structuredClone(novo), itemCabecalho: { ...ic, codItem: estado.proximo++ } });
      }
    }
    alvo.itensContrato = atuais;
  }
  recalcular(alvo);
}

export function ehChamadaDosContratos(modulo: string): boolean {
  return modulo === "servicos/contrato" || modulo === "servicos/contratofat" || modulo === "servicos/contratolote";
}

export function respostaDosContratos(estado: EstadoDosContratosSimulados, contas: EstadoDasContasSimuladas | null, modulo: string, call: string, param: Obj, agora = new Date()): RespostaSimulada {
  const hoje = hojeEmSaoPaulo(agora);
  const status = (desc: string, id: string | number, extra: Obj = {}) => ok({ ...extra, nCodCtr: Number(id), cCodStatus: "0", cDescStatus: `${desc} (Omie simulado)` });

  if (modulo === "servicos/contrato") {
    if (call === "ListarContratos") {
      const lista = [...estado.contratos.values()].map((c) => structuredClone(c.cadastro));
      return ok({ pagina: 1, total_de_paginas: 1, registros: lista.length, total_de_registros: lista.length, contratoCadastro: lista });
    }
    if (call === "ConsultarContrato") {
      const achado = acharContrato(estado, param);
      return achado ? ok(structuredClone(achado[1].cadastro)) : falha("ERROR: Contrato não cadastrado! (Omie simulado)");
    }
    if (call === "IncluirContrato" || (call === "UpsertContrato" && !acharContrato(estado, param))) {
      const cab = obj(param.cabecalho);
      const integracao = texto(cab.cCodIntCtr);
      if (integracao && acharContrato(estado, { contratoChave: { cCodIntCtr: integracao } })) {
        return falha(`ERROR: Contrato de serviço já cadastrado para o código de integração [${integracao}] ! (Omie simulado)`);
      }
      if (texto(cab.cNumCtr).toUpperCase() === "ERRO") return falha("ERROR: O número do contrato [ERRO] é inválido! (Omie simulado: erro de exemplo)");
      if (!texto(cab.nCodCli)) return falha("ERROR: O campo [nCodCli] não foi informado! (Omie simulado)");
      if (!texto(obj(param.infAdic).cCodCateg)) return falha("ERROR: O campo [cCodCateg] não foi informado! (Omie simulado)");
      if (!Array.isArray(param.itensContrato) || param.itensContrato.length === 0) return falha("ERROR: Informe pelo menos um item no contrato! (Omie simulado)");
      const id = String(estado.proximo++);
      const cadastro = structuredClone(param);
      const c = obj(cadastro.cabecalho);
      c.nCodCtr = Number(id);
      c.cCodSit = texto(c.cCodSit) || "00";
      cadastro.cabecalho = c;
      cadastro.itensContrato = (param.itensContrato as unknown[]).map((it) => {
        const o = structuredClone(obj(it));
        o.itemCabecalho = { ...obj(o.itemCabecalho), codItem: estado.proximo++ };
        return o;
      });
      recalcular(cadastro);
      estado.contratos.set(id, { cadastro, faturadoEm: null });
      return ok({ cCodIntCtr: integracao, nCodCtr: Number(id), cCodStatus: "0", cDescStatus: "Contrato cadastrado com sucesso! (Omie simulado)" });
    }
    if (call === "AlterarContrato" || call === "UpsertContrato") {
      const achado = acharContrato(estado, param);
      if (!achado) return falha("ERROR: Contrato não cadastrado! (Omie simulado)");
      const [id, c] = achado;
      if (situacao(c) === "99") return falha("ERROR: Não é possível alterar um contrato cancelado! (Omie simulado)");
      if (texto(obj(param.cabecalho).cNumCtr).toUpperCase() === "ERRO") return falha("ERROR: O número do contrato [ERRO] é inválido! (Omie simulado: erro de exemplo)");
      aplicar(estado, c.cadastro, param);
      return ok({ cCodIntCtr: texto(obj(c.cadastro.cabecalho).cCodIntCtr), nCodCtr: Number(id), cCodStatus: "0", cDescStatus: "Contrato alterado com sucesso! (Omie simulado)" });
    }
  }

  if (modulo === "servicos/contratofat") {
    if (call === "ObterContratos") {
      const etapa = texto(param.cEtapa);
      const lista = [...estado.contratos.entries()]
        .filter(([, c]) => etapa === "10" || (etapa === "20" && aFaturar(c, hoje)) || (etapa === "30" && !!c.faturadoEm && c.faturadoEm.slice(0, 7) === hoje.slice(0, 7)))
        .map(([id, c]) => ({ nCodCtr: Number(id), cNumCtr: texto(obj(c.cadastro.cabecalho).cNumCtr) }));
      return ok({ cEtapa: etapa, listaContratos: lista });
    }
    const achado = acharContrato(estado, param);
    if (!achado) return falha("ERROR: Contrato não cadastrado! (Omie simulado)");
    const [id, c] = achado;
    const cab = obj(c.cadastro.cabecalho);
    const de = situacao(c);
    const mudar = (de_: string[], para: string, desc: string) => {
      if (!de_.includes(de)) return falha(`ERROR: Não é possível ${desc.toLowerCase()} um contrato nesta situação [${de}]! (Omie simulado)`);
      cab.cCodSit = para;
      return status(`Contrato ${desc.toLowerCase()} com sucesso!`, id);
    };
    if (call === "AtivarContrato") return mudar(["00"], "10", "Ativado");
    if (call === "SuspenderContrato") return mudar(["10"], "90", "Suspenso");
    if (call === "ReativarContrato") return mudar(["90"], "10", "Reativado");
    if (call === "CancelarContrato") return mudar(["00", "10", "90"], "99", "Cancelado");
    if (call === "FaturarContrato") {
      if (!aFaturar(c, hoje)) return falha("ERROR: O contrato não está disponível para faturamento! (Omie simulado)");
      const os = faturar(estado, contas, id, c, hoje);
      return status("Contrato faturado com sucesso!", id, { nCodOS: os });
    }
  }

  if (modulo === "servicos/contratolote") {
    if (call === "FaturarLoteContrato") {
      const codigo = texto(param.cCodIntLote);
      if (codigo && estado.lotes.has(codigo)) return falha(`ERROR: Lote já cadastrado para o código de integração [${codigo}] ! (Omie simulado)`);
      const alvos = [...estado.contratos.entries()].filter(([, c]) => aFaturar(c, hoje));
      for (const [id, c] of alvos) faturar(estado, contas, id, c, hoje);
      const lote = { nIdLoteFat: estado.proximo++, nQtdeTotal: alvos.length, nQtdeProcessadas: alvos.length, cOrigem: "API", cStatus: "DONE" };
      if (codigo) estado.lotes.set(codigo, lote);
      return ok({ nQtdeFat: alvos.length, nIdLoteFat: lote.nIdLoteFat, cCodStatus: "0", cDesStatus: `Lote faturado com ${alvos.length} contrato(s) (Omie simulado)` });
    }
    if (call === "StatusLoteContrato") {
      const lote = [...estado.lotes.values()].find((l) => texto(l.nIdLoteFat) === texto(param.nIdLoteFat));
      return lote ? ok(lote) : falha("ERROR: Lote não encontrado! (Omie simulado)");
    }
  }

  return falha(`ERROR: O Omie simulado não tem resposta para ${modulo} ${call}.`);
}

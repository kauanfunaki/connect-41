// A apuração da EFD-Reinf pelo acervo de notas (30/11/2026, funcionalidade-902). Puro.
//
// A EFD-Reinf é a escrituração das retenções: o que a empresa reteve de quem
// prestou serviço a ela, e o que os clientes dela retiveram. Sai por
// competência, em séries de eventos:
//
// - R-2010 (série R-2000): INSS retido nos serviços TOMADOS — a empresa
//   contratou cessão de mão de obra ou empreitada e reteve os 11% do prestador.
//   Um evento por prestador (CNPJ), com as notas dele no mês.
// - R-2020 (série R-2000): INSS retido nos serviços PRESTADOS — o cliente
//   (tomador) reteve os 11% da empresa. Um evento por tomador.
// - R-4020 (série R-4000): IR e CSRF (CSLL, PIS e COFINS) retidos nos
//   pagamentos a pessoa JURÍDICA. Um evento por beneficiário. Pagamento a
//   pessoa física é o R-4010, que não sai do acervo de notas.
// - R-2099 e R-4099: o fechamento de cada série no mês, que devolve o recibo.
//
// O acervo dá a nota, o prestador, o tomador e as retenções declaradas no XML
// da NFS-e (`retentionsByTax`). O que ele não dá, e o painel avisa: o tipo de
// serviço do R-2010/R-2020 (tabela 06), a natureza do rendimento do R-4020
// (tabela 01) e a data do pagamento — o fato gerador da série R-4000 é o
// pagamento ou crédito, não a emissão; o painel agrupa pela competência da
// nota, que é o mesmo mês quando a nota é paga no mês.
//
// Dinheiro em centavos inteiros.

export const TRIBUTOS_DA_REINF = ["INSS", "IRRF", "CSLL", "PIS", "COFINS"] as const;
export type TributoDaReinf = (typeof TRIBUTOS_DA_REINF)[number];

export type NotaDoAcervo = {
  id: string;
  numero: string;
  serie: string | null;
  /** "AAAA-MM-DD". */
  emitidaEm: string;
  prestador: { documento: string; nome: string };
  tomador: { documento: string | null; nome: string | null };
  brutoCentavos: number | null;
  /** O `retentionsByTax` como foi guardado: tributo → decimal ("15.00"). */
  retencoes: unknown;
  cancelada: boolean;
};

export type NotaNoEvento = { id: string; numero: string; serie: string | null; emitidaEm: string; brutoCentavos: number; retidoCentavos: number };

export type LinhaDoEvento = {
  /** O CNPJ do prestador (R-2010), do tomador (R-2020) ou do beneficiário (R-4020). */
  documento: string;
  nome: string;
  notas: NotaNoEvento[];
  brutoCentavos: number;
  /** O INSS (R-2010/R-2020) ou a soma de IR e CSRF (R-4020). */
  retidoCentavos: number;
  /** Só no R-4020: cada tributo. */
  porTributo: Partial<Record<TributoDaReinf, number>>;
};

export type Pendencia = { notaId: string; numero: string; texto: string };

export type ApuracaoDaReinf = {
  r2010: LinhaDoEvento[];
  r2020: LinhaDoEvento[];
  r4020: LinhaDoEvento[];
  pendencias: Pendencia[];
  /** NFS-e da competência lidas (sem as canceladas). */
  notasLidas: number;
};

const so = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");

/** As retenções da nota em centavos; `null` se o guardado não for legível (tributo desconhecido ou valor que não é decimal). */
export function retencoesEmCentavos(guardado: unknown): Partial<Record<TributoDaReinf | "ISS", number>> | null {
  if (guardado === null || guardado === undefined) return {};
  if (typeof guardado !== "object" || Array.isArray(guardado)) return null;
  const r: Partial<Record<TributoDaReinf | "ISS", number>> = {};
  for (const [chave, valor] of Object.entries(guardado as Record<string, unknown>)) {
    if (![...TRIBUTOS_DA_REINF, "ISS"].includes(chave)) return null;
    if (typeof valor !== "string" || !/^\d+(\.\d{1,2})?$/.test(valor.trim())) return null;
    const [inteiro, fracao = ""] = valor.trim().split(".");
    const centavos = Number(inteiro) * 100 + Number((fracao + "00").slice(0, 2));
    if (centavos > 0) r[chave as TributoDaReinf | "ISS"] = centavos;
  }
  return r;
}

/** De que lado a empresa está na nota: emitiu (prestou) ou recebeu (tomou). Pelo CNPJ inteiro; senão, pela raiz. */
export function ladoDaEmpresa(cnpjDaEmpresa: string, nota: Pick<NotaDoAcervo, "prestador" | "tomador">): "PRESTOU" | "TOMOU" | null {
  const cnpj = so(cnpjDaEmpresa);
  const prest = so(nota.prestador.documento);
  const tom = so(nota.tomador.documento);
  if (cnpj.length !== 14) return null;
  if (prest === cnpj) return "PRESTOU";
  if (tom === cnpj) return "TOMOU";
  const raiz = cnpj.slice(0, 8);
  if (prest.length === 14 && prest.slice(0, 8) === raiz) return "PRESTOU";
  if (tom.length === 14 && tom.slice(0, 8) === raiz) return "TOMOU";
  return null;
}

function juntar(mapa: Map<string, LinhaDoEvento>, documento: string, nome: string, nota: NotaNoEvento, porTributo?: Partial<Record<TributoDaReinf, number>>) {
  let linha = mapa.get(documento);
  if (!linha) {
    linha = { documento, nome, notas: [], brutoCentavos: 0, retidoCentavos: 0, porTributo: {} };
    mapa.set(documento, linha);
  }
  linha.notas.push(nota);
  linha.brutoCentavos += nota.brutoCentavos;
  linha.retidoCentavos += nota.retidoCentavos;
  for (const [t, v] of Object.entries(porTributo ?? {})) linha.porTributo[t as TributoDaReinf] = (linha.porTributo[t as TributoDaReinf] ?? 0) + (v ?? 0);
}

const ordenar = (m: Map<string, LinhaDoEvento>) =>
  [...m.values()]
    .map((l) => ({ ...l, notas: [...l.notas].sort((a, b) => a.emitidaEm.localeCompare(b.emitidaEm) || a.numero.localeCompare(b.numero, "pt-BR", { numeric: true })) }))
    .sort((a, b) => b.retidoCentavos - a.retidoCentavos || a.nome.localeCompare(b.nome, "pt-BR"));

/** As NFS-e da empresa na competência → o que vai em cada evento, e o que falta para ir. */
export function apurarReinf(cnpjDaEmpresa: string, notas: readonly NotaDoAcervo[]): ApuracaoDaReinf {
  const r2010 = new Map<string, LinhaDoEvento>();
  const r2020 = new Map<string, LinhaDoEvento>();
  const r4020 = new Map<string, LinhaDoEvento>();
  const pendencias: Pendencia[] = [];
  let lidas = 0;

  for (const n of notas) {
    if (n.cancelada) continue;
    lidas++;
    const pend = (texto: string) => pendencias.push({ notaId: n.id, numero: n.numero, texto });
    const ret = retencoesEmCentavos(n.retencoes);
    if (ret === null) {
      pend("As retenções do XML não foram lidas: confira a nota e informe à mão no Domínio ou no programa da Reinf.");
      continue;
    }
    const inss = ret.INSS ?? 0;
    const federais = { IRRF: ret.IRRF ?? 0, CSLL: ret.CSLL ?? 0, PIS: ret.PIS ?? 0, COFINS: ret.COFINS ?? 0 };
    const somaFederais = federais.IRRF + federais.CSLL + federais.PIS + federais.COFINS;
    if (inss === 0 && somaFederais === 0) continue;

    const lado = ladoDaEmpresa(cnpjDaEmpresa, n);
    if (!lado) {
      pend("A empresa não aparece como prestadora nem como tomadora desta nota.");
      continue;
    }
    if (n.brutoCentavos === null || n.brutoCentavos <= 0) {
      pend("A nota não tem o valor bruto: o evento precisa dele.");
      continue;
    }
    const base = { id: n.id, numero: n.numero, serie: n.serie, emitidaEm: n.emitidaEm, brutoCentavos: n.brutoCentavos };

    if (lado === "TOMOU") {
      const prestador = so(n.prestador.documento);
      if (prestador.length !== 14) {
        if (inss > 0 || somaFederais > 0) pend("O prestador é pessoa física: a retenção vai no R-4010 (ou no eSocial), não sai do acervo de notas.");
        continue;
      }
      if (inss > 0) juntar(r2010, prestador, n.prestador.nome, { ...base, retidoCentavos: inss });
      if (somaFederais > 0) {
        const porTributo = Object.fromEntries(Object.entries(federais).filter(([, v]) => v > 0)) as Partial<Record<TributoDaReinf, number>>;
        juntar(r4020, prestador, n.prestador.nome, { ...base, retidoCentavos: somaFederais }, porTributo);
      }
    } else {
      // Nos serviços prestados, só o INSS retido pelo tomador vira evento da empresa (R-2020).
      // IR e CSRF retidos pelo cliente são declarados por ele, no R-4020 dele.
      if (inss === 0) continue;
      const tomador = so(n.tomador.documento);
      if (tomador.length !== 14) {
        pend("A nota tem INSS retido, mas o tomador não tem CNPJ: confira o XML.");
        continue;
      }
      juntar(r2020, tomador, n.tomador.nome ?? tomador, { ...base, retidoCentavos: inss });
    }
  }

  return { r2010: ordenar(r2010), r2020: ordenar(r2020), r4020: ordenar(r4020), pendencias, notasLidas: lidas };
}

// ─── O fechamento ───────────────────────────────────────────────────────────

export const SERIES = ["R2000", "R4000"] as const;
export type SerieDaReinf = (typeof SERIES)[number];

export const ROTULO_DA_SERIE: Record<SerieDaReinf, { serie: string; fechamento: string; eventos: string }> = {
  R2000: { serie: "Série R-2000", fechamento: "R-2099", eventos: "R-2010 e R-2020" },
  R4000: { serie: "Série R-4000", fechamento: "R-4099", eventos: "R-4020" },
};

export const ehSerie = (v: unknown): v is SerieDaReinf => typeof v === "string" && (SERIES as readonly string[]).includes(v);

/** O resumo que se guarda no fechamento, para avisar se a apuração mudou depois. */
export type ResumoDaSerie = { eventos: number; brutoCentavos: number; retidoCentavos: number };

export function resumoDaSerie(a: ApuracaoDaReinf, serie: SerieDaReinf): ResumoDaSerie {
  const linhas = serie === "R2000" ? [...a.r2010, ...a.r2020] : a.r4020;
  return {
    eventos: linhas.length,
    brutoCentavos: linhas.reduce((s, l) => s + l.brutoCentavos, 0),
    retidoCentavos: linhas.reduce((s, l) => s + l.retidoCentavos, 0),
  };
}

export function lerResumo(v: unknown): ResumoDaSerie | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const n = (x: unknown) => (typeof x === "number" && Number.isInteger(x) ? x : null);
  const eventos = n(o.eventos);
  const bruto = n(o.brutoCentavos);
  const retido = n(o.retidoCentavos);
  return eventos === null || bruto === null || retido === null ? null : { eventos, brutoCentavos: bruto, retidoCentavos: retido };
}

export const mudouDepoisDoFechamento = (guardado: ResumoDaSerie | null, agora: ResumoDaSerie) =>
  guardado !== null && (guardado.eventos !== agora.eventos || guardado.brutoCentavos !== agora.brutoCentavos || guardado.retidoCentavos !== agora.retidoCentavos);

/**
 * O recibo do fechamento (R-2099/R-4099): o número que a Receita devolve no
 * formato "1234-AB-1234-1234-1234" (dígitos e letras com traços), e a data do
 * envio. `hoje` é "AAAA-MM-DD".
 */
export function lerRegistroDoFechamento(
  campos: { serie?: string; competencia?: string; recibo?: string; enviadoEm?: string; semMovimento?: string },
  hoje: string
): { ok: true; serie: SerieDaReinf; competencia: string; recibo: string; enviadoEm: string; semMovimento: boolean } | { ok: false; erro: string } {
  if (!ehSerie(campos.serie)) return { ok: false, erro: "Série da Reinf desconhecida." };
  const competencia = (campos.competencia ?? "").trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(competencia)) return { ok: false, erro: "Competência inválida." };
  if (competencia > hoje.slice(0, 7)) return { ok: false, erro: "Não dá para fechar uma competência que ainda não chegou." };
  const recibo = (campos.recibo ?? "").trim().toUpperCase().replace(/\s+/g, "");
  if (!/^[0-9A-Z][0-9A-Z.\-]{4,58}[0-9A-Z]$/.test(recibo)) return { ok: false, erro: "Informe o número do recibo que a Receita devolveu no fechamento." };
  const enviadoEm = (campos.enviadoEm ?? "").trim();
  const d = new Date(`${enviadoEm}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(enviadoEm) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== enviadoEm) return { ok: false, erro: "Informe a data do envio." };
  if (enviadoEm > hoje) return { ok: false, erro: "A data do envio não pode ser depois de hoje." };
  if (enviadoEm.slice(0, 7) < competencia) return { ok: false, erro: "O fechamento é enviado depois da competência, não antes." };
  return { ok: true, serie: campos.serie, competencia, recibo, enviadoEm, semMovimento: campos.semMovimento === "1" || campos.semMovimento === "on" };
}

/** O prazo da Reinf: dia 15 do mês seguinte (antecipa para o dia útil anterior; aqui, só o dia 15). */
export function prazoDaCompetencia(competencia: string): string {
  const [a, m] = competencia.split("-").map(Number);
  const ano = m === 12 ? a + 1 : a;
  const mes = m === 12 ? 1 : m + 1;
  return `${ano}-${String(mes).padStart(2, "0")}-15`;
}

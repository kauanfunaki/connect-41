// O relatório pronto "Faturamento das notas emitidas" (09/12/2026, MEL-1291,
// retorno do BPO no CHA-21): as NF-e, NFC-e e NFS-e que a empresa emitiu no
// período, autorizadas e canceladas, com o total por cliente e por mês.
//
// Diferente do Faturamento do mês (`prontosDoBpo.ts`), que é o fechamento —
// só as autorizadas, nota a nota, com o total geral —, aqui a cancelada
// aparece com a situação (e fica fora do total), e o quadro cliente × mês
// mostra quem comprou quanto ao longo do período.
//
// De onde vêm as notas: o acervo do Fiscal (as lidas do Omie, as do SPED e as
// de XML enviado) e as NFS-e emitidas pelo Connect (a Emissão de NFS-e, com o
// Omie por baixo). A emitida pelo Connect que entrou no acervo aparece uma vez
// só, como "Emitida pelo Connect"; a que não entrou (o acervo recusou ou
// ainda não ligou) entra pela própria emissão, se o acervo não tiver a mesma
// NFS-e pelo número.
//
// A nota de entrada que a própria empresa emite (CFOP 1, 2 ou 3, a devolução)
// entra subtraindo, como no Faturamento do mês.
//
// Puro.

import { formatCnpj, formatCpf, formatarCompetencia, formatarReaisDeCentavos } from "@/lib/format";
import type { AbaDaTabela, ColunaDaTabela } from "@/lib/planilha/tabelaDoExcel";
import type { BlocoDoPdf } from "@/lib/dp2/tabelaPdf";
import { ROTULO_DO_TIPO, TIPOS_DO_FATURAMENTO, cfopsPorExtenso, diaPorExtenso, ehEntrada, type TipoDaNotaEmitida } from "./prontosDoBpo";
import { lerPeriodoEmDias, noPeriodo, periodoDoAtalho, porNoEndereco } from "./periodoDosProntos";

export type OrigemDaNota = "omie" | "connect" | "sped" | "upload";
export const ORIGENS_DA_NOTA: readonly OrigemDaNota[] = ["omie", "connect", "sped", "upload"];
export const ROTULO_DA_ORIGEM: Record<OrigemDaNota, string> = {
  omie: "Lida do Omie",
  connect: "Emitida pelo Connect",
  sped: "SPED",
  upload: "XML enviado",
};

export type SituacaoDaNotaEmitida = "AUTORIZADA" | "CANCELADA";
export const SITUACOES_DA_NOTA_EMITIDA: readonly SituacaoDaNotaEmitida[] = ["AUTORIZADA", "CANCELADA"];
export const ROTULO_DA_SITUACAO_DA_NOTA: Record<SituacaoDaNotaEmitida, string> = { AUTORIZADA: "Autorizada", CANCELADA: "Cancelada" };

export type NotaEmitida = {
  id: string;
  tipo: TipoDaNotaEmitida;
  numero: string;
  serie: string | null;
  /** O dia da emissão em São Paulo, "AAAA-MM-DD". */
  emissao: string;
  cliente: string | null;
  /** O CNPJ ou CPF do cliente, só os dígitos. */
  clienteDocumento: string | null;
  cfops: string | null;
  situacao: SituacaoDaNotaEmitida;
  /** Nulo na nota que chegou sem valor (a linha parcial do índice do SPED). */
  centavos: number | null;
  origem: OrigemDaNota;
};

// ─── As fontes ───────────────────────────────────────────────────────────────

/** A origem da linha do acervo: a ligada a uma emissão do Connect é "Emitida pelo Connect". */
export function origemDoAcervo(origem: "SPED" | "UPLOAD" | "OMIE", emitidaPeloConnect: boolean): OrigemDaNota {
  if (emitidaPeloConnect) return "connect";
  return origem === "OMIE" ? "omie" : origem === "SPED" ? "sped" : "upload";
}

/** Uma NFS-e emitida pelo Connect, como a emissão a guarda (`OmieEmissao`). */
export type EmissaoDoConnect = {
  id: string;
  estado: "ENVIANDO" | "PROCESSANDO" | "AUTORIZADA" | "REJEITADA" | "CANCELADA";
  /** "H": homologação, o ambiente de teste do Omie — não existe na prefeitura. */
  ambiente: string | null;
  nfseNumero: string | null;
  tomadorNome: string;
  tomadorDocumento: string | null;
  centavos: number;
  /** O dia da emissão: o do faturamento, ou o do pedido. */
  emissao: string;
};

/**
 * A emissão do Connect vira nota do relatório quando a prefeitura deu o número
 * (autorizada, ou cancelada depois). Na fila, recusada ou de homologação, não
 * é nota.
 */
export function notaDaEmissao(e: EmissaoDoConnect): NotaEmitida | null {
  if ((e.estado !== "AUTORIZADA" && e.estado !== "CANCELADA") || !e.nfseNumero || e.ambiente === "H") return null;
  return {
    id: `emissao:${e.id}`,
    tipo: "NFSE",
    numero: e.nfseNumero.replace(/^0+(?=\d)/, ""),
    serie: null,
    emissao: e.emissao,
    cliente: e.tomadorNome,
    clienteDocumento: e.tomadorDocumento,
    cfops: null,
    situacao: e.estado,
    centavos: e.centavos,
    origem: "connect",
  };
}

/**
 * As notas do acervo e as emissões do Connect que não entraram nele, sem
 * repetir: a NFS-e da emissão sai quando o acervo já tem uma NFS-e com o
 * mesmo número.
 */
export function juntarNotasEmitidas(doAcervo: readonly NotaEmitida[], emissoes: readonly EmissaoDoConnect[]): NotaEmitida[] {
  const nfseNoAcervo = new Set(doAcervo.filter((n) => n.tipo === "NFSE").map((n) => n.numero.replace(/^0+(?=\d)/, "")));
  const doConnect = emissoes.map(notaDaEmissao).filter((n): n is NotaEmitida => n !== null && !nfseNoAcervo.has(n.numero));
  return [...doAcervo, ...doConnect];
}

// ─── Os filtros ──────────────────────────────────────────────────────────────

/** O cliente sem nome nem documento, no filtro. */
export const SEM_CLIENTE = "sem";

export type FiltrosDasNotasEmitidas = {
  tipo: TipoDaNotaEmitida | null;
  situacao: SituacaoDaNotaEmitida | null;
  origem: OrigemDaNota | null;
  /** A chave do cliente (`chaveDoCliente`), ou `null` (todos). */
  cliente: string | null;
  /** A emissão, em dias "AAAA-MM-DD". */
  de: string;
  ate: string;
};

const textoSemAcento = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/**
 * A chave do cliente: o documento (só dígitos); sem ele, o nome sem acento
 * nem caixa, com "n:" na frente; sem os dois, `SEM_CLIENTE`.
 */
export function chaveDoCliente(n: Pick<NotaEmitida, "cliente" | "clienteDocumento">): string {
  const doc = (n.clienteDocumento ?? "").replace(/\D/g, "");
  if (doc) return doc;
  const nome = textoSemAcento(n.cliente ?? "");
  return nome ? `n:${nome}`.slice(0, 120) : SEM_CLIENTE;
}

/** A chave do cliente vinda do endereço: documento, "n:" com o nome, ou "sem". Conferida letra a letra. */
function clienteValido(v: string | undefined): string | null {
  if (!v || v.length > 120) return null;
  if (v === SEM_CLIENTE || /^\d{11}$|^\d{14}$/.test(v)) return v;
  if (v.startsWith("n:") && v.length > 2) {
    for (const c of v) if (c < " " || c === "\u007f") return null;
    return v;
  }
  return null;
}

/** Os filtros do endereço. Sem período, este ano: o quadro por cliente e mês é o que o BPO olha. */
export function lerFiltrosDasNotasEmitidas(p: Record<string, string | undefined>, hojeKey: string): FiltrosDasNotasEmitidas {
  const { de, ate } = lerPeriodoEmDias(p, periodoDoAtalho("Este ano", hojeKey));
  return {
    tipo: (TIPOS_DO_FATURAMENTO as readonly string[]).includes(p.tipo ?? "") ? (p.tipo as TipoDaNotaEmitida) : null,
    situacao: (SITUACOES_DA_NOTA_EMITIDA as readonly string[]).includes(p.situacao ?? "") ? (p.situacao as SituacaoDaNotaEmitida) : null,
    origem: (ORIGENS_DA_NOTA as readonly string[]).includes(p.origem ?? "") ? (p.origem as OrigemDaNota) : null,
    cliente: clienteValido(p.cliente),
    de,
    ate,
  };
}

export function paramsDasNotasEmitidas(f: FiltrosDasNotasEmitidas, empresa: string | null): URLSearchParams {
  const q = new URLSearchParams();
  if (empresa) q.set("empresa", empresa);
  if (f.tipo) q.set("tipo", f.tipo);
  if (f.situacao) q.set("situacao", f.situacao);
  if (f.origem) q.set("origem", f.origem);
  if (f.cliente) q.set("cliente", f.cliente);
  return porNoEndereco(q, f);
}

// ─── As linhas e o resumo ───────────────────────────────────────────────────

export type LinhaDaNotaEmitida = NotaEmitida & {
  clienteChave: string;
  /** O nome que a linha mostra ("Sem cliente" quando a nota não diz). */
  clienteNome: string;
  entrada: boolean;
  /** O valor com o sinal do total: a entrada subtrai, a cancelada não conta. */
  centavosNoTotal: number;
};

const ROTULO_SEM_CLIENTE = "Sem cliente";

/** As linhas, da mais antiga para a mais nova, como o fechamento. */
export function linhasDasNotasEmitidas(notas: readonly NotaEmitida[]): LinhaDaNotaEmitida[] {
  return notas
    .map((n) => {
      const entrada = ehEntrada(n.cfops);
      const valor = Math.abs(n.centavos ?? 0);
      return {
        ...n,
        clienteChave: chaveDoCliente(n),
        clienteNome: n.cliente?.trim() || ROTULO_SEM_CLIENTE,
        entrada,
        centavosNoTotal: n.situacao === "CANCELADA" ? 0 : entrada ? -valor : valor,
      };
    })
    .sort(
      (a, b) =>
        a.emissao.localeCompare(b.emissao) || a.tipo.localeCompare(b.tipo) || a.numero.localeCompare(b.numero, "pt-BR", { numeric: true }) || a.id.localeCompare(b.id)
    );
}

/** O recorte do Filtros e do período. */
export function filtrarNotasEmitidas(linhas: readonly LinhaDaNotaEmitida[], f: FiltrosDasNotasEmitidas): LinhaDaNotaEmitida[] {
  return linhas.filter(
    (l) =>
      noPeriodo(l.emissao, f) &&
      (!f.tipo || l.tipo === f.tipo) &&
      (!f.situacao || l.situacao === f.situacao) &&
      (!f.origem || l.origem === f.origem) &&
      (!f.cliente || l.clienteChave === f.cliente)
  );
}

export type LinhaDoCliente = { chave: string; cliente: string; documento: string | null; notas: number; canceladas: number; valores: number[]; centavos: number };

export type ResumoDasNotasEmitidas = {
  /** As autorizadas: quantas e o total (saídas menos entradas). */
  autorizadas: { n: number; centavos: number };
  /** As canceladas: quantas e quanto somavam (fora do total). */
  canceladas: { n: number; centavos: number };
  porTipo: Record<TipoDaNotaEmitida, number>;
  /** Clientes com nota autorizada. */
  clientes: number;
  semValor: number;
  /** Os meses da emissão que têm nota, em ordem. */
  meses: string[];
  /** Um cliente por linha, do que mais comprou para o que menos. */
  porCliente: LinhaDoCliente[];
  totalPorMes: number[];
};

/** O quadro cliente × mês da emissão, com o total de cada cliente e de cada mês (só as autorizadas). */
export function resumirNotasEmitidas(linhas: readonly LinhaDaNotaEmitida[]): ResumoDasNotasEmitidas {
  const meses = [...new Set(linhas.map((l) => l.emissao.slice(0, 7)))].sort();
  const indice = new Map(meses.map((m, i) => [m, i]));
  const r: ResumoDasNotasEmitidas = {
    autorizadas: { n: 0, centavos: 0 },
    canceladas: { n: 0, centavos: 0 },
    porTipo: { NFE: 0, NFCE: 0, NFSE: 0 },
    clientes: 0,
    semValor: 0,
    meses,
    porCliente: [],
    totalPorMes: meses.map(() => 0),
  };
  const clientes = new Map<string, LinhaDoCliente>();
  for (const l of linhas) {
    const c = clientes.get(l.clienteChave) ?? {
      chave: l.clienteChave,
      cliente: l.clienteNome,
      documento: l.clienteDocumento,
      notas: 0,
      canceladas: 0,
      valores: meses.map(() => 0),
      centavos: 0,
    };
    clientes.set(l.clienteChave, c);
    if (l.situacao === "CANCELADA") {
      r.canceladas.n += 1;
      r.canceladas.centavos += Math.abs(l.centavos ?? 0);
      c.canceladas += 1;
      continue;
    }
    const m = indice.get(l.emissao.slice(0, 7))!;
    r.autorizadas.n += 1;
    r.autorizadas.centavos += l.centavosNoTotal;
    r.porTipo[l.tipo] += 1;
    if (l.centavos === null) r.semValor += 1;
    r.totalPorMes[m]! += l.centavosNoTotal;
    c.notas += 1;
    c.valores[m]! += l.centavosNoTotal;
    c.centavos += l.centavosNoTotal;
  }
  r.porCliente = [...clientes.values()].sort((a, b) => b.centavos - a.centavos || a.cliente.localeCompare(b.cliente, "pt-BR"));
  r.clientes = r.porCliente.filter((c) => c.notas > 0).length;
  return r;
}

/** As opções do Filtros › Cliente: os clientes do período, por nome, com quantas notas. */
export function clientesDasNotas(linhas: readonly LinhaDaNotaEmitida[]): { chave: string; nome: string; n: number }[] {
  const m = new Map<string, { chave: string; nome: string; n: number }>();
  for (const l of linhas) {
    const c = m.get(l.clienteChave) ?? { chave: l.clienteChave, nome: l.clienteNome, n: 0 };
    c.n += 1;
    m.set(l.clienteChave, c);
  }
  return [...m.values()].sort((a, b) => (a.chave === SEM_CLIENTE ? 1 : b.chave === SEM_CLIENTE ? -1 : a.nome.localeCompare(b.nome, "pt-BR")));
}

/**
 * Os primeiros clientes do quadro na tela e a soma dos outros (a exportação
 * leva todos). `null` quando cabem todos.
 */
export function clientesDoQuadro(r: ResumoDasNotasEmitidas, limite: number): { mostrados: LinhaDoCliente[]; outros: { clientes: number; notas: number; valores: number[]; centavos: number } | null } {
  if (r.porCliente.length <= limite) return { mostrados: r.porCliente, outros: null };
  const resto = r.porCliente.slice(limite);
  return {
    mostrados: r.porCliente.slice(0, limite),
    outros: {
      clientes: resto.length,
      notas: resto.reduce((s, c) => s + c.notas, 0),
      valores: r.meses.map((_, i) => resto.reduce((s, c) => s + c.valores[i]!, 0)),
      centavos: resto.reduce((s, c) => s + c.centavos, 0),
    },
  };
}

// ─── Excel, CSV e PDF ────────────────────────────────────────────────────────

/** O CNPJ ou o CPF, com a máscara; sem documento, vazio. */
export function documentoPorExtenso(doc: string | null): string {
  const d = (doc ?? "").replace(/\D/g, "");
  return d.length === 14 ? formatCnpj(d) : d.length === 11 ? formatCpf(d) : d;
}

const nomeDaNotaCurto = (l: Pick<NotaEmitida, "numero" | "serie">) => `${l.numero}${l.serie ? `/${l.serie}` : ""}`;

export function abaDasNotasEmitidas(linhas: readonly LinhaDaNotaEmitida[]): AbaDaTabela {
  return {
    aba: "Notas",
    tabela: "NotasEmitidas",
    colunas: [
      { nome: "Data de emissão", tipo: "data" },
      { nome: "Tipo", tipo: "texto", largura: 8 },
      { nome: "Nota fiscal", tipo: "texto", largura: 14 },
      { nome: "Situação", tipo: "texto", largura: 12 },
      { nome: "Cliente", tipo: "texto", largura: 40 },
      { nome: "CNPJ/CPF do cliente", tipo: "texto", largura: 20 },
      { nome: "CFOP", tipo: "texto", largura: 16 },
      { nome: "Operação", tipo: "texto", largura: 10 },
      { nome: "Origem", tipo: "texto", largura: 20 },
      { nome: "Total da nota", tipo: "reais", largura: 16 },
      { nome: "No total do faturamento", tipo: "reais", largura: 18 },
    ],
    linhas: linhas.map((l) => [
      l.emissao,
      ROTULO_DO_TIPO[l.tipo],
      nomeDaNotaCurto(l),
      ROTULO_DA_SITUACAO_DA_NOTA[l.situacao],
      l.clienteNome,
      documentoPorExtenso(l.clienteDocumento),
      cfopsPorExtenso(l.cfops),
      l.entrada ? "Entrada" : "Saída",
      ROTULO_DA_ORIGEM[l.origem],
      l.centavos,
      l.centavosNoTotal,
    ]),
    semLinhas: "Nenhuma nota emitida neste recorte.",
  };
}

export function abaDoQuadroDosClientes(r: ResumoDasNotasEmitidas): AbaDaTabela {
  return {
    aba: "Por cliente e mês",
    tabela: "FaturamentoPorClienteEMes",
    colunas: [
      { nome: "Cliente", tipo: "texto", largura: 40 },
      { nome: "CNPJ/CPF", tipo: "texto", largura: 20 },
      { nome: "Notas autorizadas", tipo: "inteiro" },
      { nome: "Canceladas", tipo: "inteiro" },
      ...r.meses.map((m): ColunaDaTabela => ({ nome: formatarCompetencia(m), tipo: "reais" })),
      { nome: "Total", tipo: "reais", largura: 16 },
    ],
    linhas: r.porCliente.map((c) => [c.cliente, documentoPorExtenso(c.documento), c.notas, c.canceladas, ...c.valores, c.centavos]),
    semLinhas: "Nenhuma nota emitida neste recorte.",
  };
}

/** O CSV: as notas (a mesma aba "Notas"). */
export function tabelaDasNotasEmitidas(linhas: readonly LinhaDaNotaEmitida[]) {
  const aba = abaDasNotasEmitidas(linhas);
  return { colunas: aba.colunas, linhas: aba.linhas };
}

const reais = (centavos: number) => formatarReaisDeCentavos(centavos).replace(/ /g, " ");

/** O PDF: os totais, o quadro por cliente e mês e as notas. */
export function blocosDasNotasEmitidas(linhas: readonly LinhaDaNotaEmitida[], r: ResumoDasNotasEmitidas, cabecalho: [string, string][]): BlocoDoPdf[] {
  return [
    { tipo: "titulo", texto: "Faturamento das notas emitidas" },
    { tipo: "pares", pares: cabecalho },
    { tipo: "espaco" },
    {
      tipo: "pares",
      pares: [
        ["Faturado (autorizadas)", `${reais(r.autorizadas.centavos)} (${r.autorizadas.n} ${r.autorizadas.n === 1 ? "nota" : "notas"})`],
        ["Canceladas (fora do total)", `${r.canceladas.n} - ${reais(r.canceladas.centavos)}`],
        ["Clientes", String(r.clientes)],
      ],
    },
    { tipo: "espaco" },
    { tipo: "titulo", texto: "Por cliente e mês da emissão" },
    {
      tipo: "tabela",
      colunas: [{ titulo: "Cliente", peso: 5 }, { titulo: "Notas", peso: 1.2, direita: true }, ...r.meses.map((m) => ({ titulo: formatarCompetencia(m), peso: 2, direita: true })), { titulo: "Total", peso: 2.2, direita: true }],
      linhas: [
        ...r.porCliente.filter((c) => c.notas > 0).map((c) => ({ celulas: [c.cliente, String(c.notas), ...c.valores.map(reais), reais(c.centavos)] })),
        { celulas: ["Total geral", String(r.autorizadas.n), ...r.totalPorMes.map(reais), reais(r.autorizadas.centavos)], negrito: true },
      ],
    },
    { tipo: "titulo", texto: "Notas" },
    {
      tipo: "tabela",
      colunas: [
        { titulo: "Emissão", peso: 1.6 },
        { titulo: "Nota fiscal", peso: 2 },
        { titulo: "Situação", peso: 1.6 },
        { titulo: "Cliente", peso: 5 },
        { titulo: "Origem", peso: 2.2 },
        { titulo: "Total da nota", peso: 2.2, direita: true },
      ],
      linhas: [
        ...linhas.map((l) => ({
          celulas: [
            diaPorExtenso(l.emissao),
            `${ROTULO_DO_TIPO[l.tipo]} ${nomeDaNotaCurto(l)}`,
            ROTULO_DA_SITUACAO_DA_NOTA[l.situacao],
            l.clienteNome,
            ROTULO_DA_ORIGEM[l.origem],
            l.centavos === null ? "" : reais(l.situacao === "CANCELADA" ? Math.abs(l.centavos) : l.centavosNoTotal),
          ],
        })),
        { celulas: ["Total faturado", "", "", "", "", reais(r.autorizadas.centavos)], negrito: true },
      ],
    },
  ];
}

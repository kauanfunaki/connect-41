// O lado servidor da ECD (18/12/2026, FUN-897): junta o plano único, os lotes
// do ano da matriz e das filiais (escrituração centralizada), os saldos de
// abertura, os meses fechados e o cadastro da empresa. As regras e os
// registros estão em `ecd.ts`.

import "server-only";
import { getPrisma } from "@/lib/prisma";
import { centavosDeDecimal } from "@/lib/financeiro/contas";
import { competenciasDoAno } from "@/lib/contabil/lote";
import { dataDoKey, dataKeyDe, planoDaEmpresa } from "./servidor";
import { gruposDeResultado, ORIGEM_DO_ZERAMENTO } from "./encerramento";
import { planoReferencialDaEmpresa } from "./referencial";
import { conferirEcd, qualificacaoDoResponsavel, registrosDaEcd, type EntradaDaEcd, type LoteDaEcd, type ProblemaDaEcd, type SignatarioDaEcd } from "./ecd";
import type { Natureza } from "./plano";

export type EcdMontada = {
  entrada: EntradaDaEcd;
  /** A matriz e as filiais que entram no livro. */
  estabelecimentos: number;
  problemas: ProblemaDaEcd[];
  contagem: { registro: string; quantidade: number }[];
  linhas: string[];
};

/** Saldo (D − C) por conta das partidas que casam com o filtro. */
async function saldosPorConta(tenantId: string, where: object): Promise<Map<string, number>> {
  const grupos = await getPrisma().contabilPartida.groupBy({ by: ["contaId", "natureza"], where: { tenantId, ...where }, _sum: { valor: true } });
  const saldos = new Map<string, number>();
  for (const g of grupos) {
    const v = g._sum.valor ? centavosDeDecimal(g._sum.valor) : 0;
    saldos.set(g.contaId, (saldos.get(g.contaId) ?? 0) + (g.natureza === "D" ? v : -v));
  }
  return saldos;
}

/** A ECD do ano da empresa base (a matriz), com a conferência e os registros prontos. */
export async function montarEcd(tenantId: string, baseId: string, ano: number, numeroLivro: number): Promise<EcdMontada | null> {
  const prisma = getPrisma();
  const [empresa, filiais, plano] = await Promise.all([
    prisma.company.findFirst({
      where: { id: baseId, tenantId },
      select: {
        name: true, cnpj: true, stateCode: true, stateRegistration: true, codMunicipioIbge: true, municipalRegistration: true, nire: true, juntaRegistradoEm: true, city: true, taxRegimeKind: true,
        contabilistaNome: true, contabilistaCpf: true, contabilistaCrc: true, responsavelLegalNome: true, responsavelLegalCpf: true, responsavelLegalCargo: true, responsavelLegalEmail: true,
      },
    }),
    prisma.company.findMany({ where: { tenantId, parentCompanyId: baseId }, select: { id: true, cnpj: true, number: true } }),
    planoDaEmpresa(tenantId, baseId),
  ]);
  if (!empresa) return null;
  const estabelecimentos = [{ id: baseId, cnpj: empresa.cnpj, number: 0 }, ...filiais];
  const ids = estabelecimentos.map((e) => e.id);
  const inicio = dataDoKey(`${ano}-01-01`);
  const fim = dataDoKey(`${ano + 1}-01-01`);
  const inicioAnterior = dataDoKey(`${ano - 1}-01-01`);

  const [saldosIniciais, resultadoAnterior, lotesDoBanco, fechados] = await Promise.all([
    saldosPorConta(tenantId, { data: { lt: inicio }, lote: { companyId: { in: ids } } }),
    saldosPorConta(tenantId, { data: { gte: inicioAnterior, lt: inicio }, lote: { companyId: { in: ids }, origem: { not: ORIGEM_DO_ZERAMENTO } } }),
    prisma.contabilLote.findMany({
      where: { tenantId, companyId: { in: ids }, data: { gte: inicio, lt: fim } },
      orderBy: [{ data: "asc" }, { numero: "asc" }],
      select: { companyId: true, numero: true, data: true, origem: true, partidas: { orderBy: { ordem: "asc" }, select: { contaId: true, natureza: true, valor: true, historico: true } } },
    }),
    prisma.contabilPeriodoFechado.findMany({ where: { tenantId, companyId: { in: ids }, competencia: { startsWith: `${ano}-` } }, select: { companyId: true, competencia: true } }),
  ]);

  // Com filial, o número do lote leva o estabelecimento na frente ("0002-15"): a sequência é por empresa.
  const sufixo = new Map(estabelecimentos.map((e) => {
    const digitos = (e.cnpj ?? "").replace(/\D/g, "");
    return [e.id, digitos.length === 14 ? digitos.slice(8, 12) : `E${e.number}`];
  }));
  const comFiliais = filiais.length > 0;
  const lotes: LoteDaEcd[] = lotesDoBanco.map((l) => ({
    numero: comFiliais ? `${sufixo.get(l.companyId)}-${l.numero}` : String(l.numero),
    dataKey: dataKeyDe(l.data),
    encerramento: l.origem === ORIGEM_DO_ZERAMENTO,
    partidas: l.partidas.map((p) => ({ contaId: p.contaId, natureza: p.natureza as Natureza, centavos: centavosDeDecimal(p.valor), historico: p.historico })),
  }));

  // Meses abertos: os da matriz e os das filiais que lançaram no ano.
  const comLote = new Set([baseId, ...lotesDoBanco.map((l) => l.companyId)]);
  const fechadosPor = new Set(fechados.map((f) => `${f.companyId}:${f.competencia}`));
  const mesesAbertos: string[] = [];
  for (const e of estabelecimentos) {
    if (!comLote.has(e.id)) continue;
    const abertos = competenciasDoAno(ano).filter((c) => !fechadosPor.has(`${e.id}:${c}`)).map((c) => `${c.slice(5)}/${c.slice(0, 4)}`);
    if (abertos.length) mesesAbertos.push(`${e.id === baseId ? "Matriz" : `Filial ${sufixo.get(e.id)}`}: ${abertos.join(", ")}`);
  }

  const responsavel = qualificacaoDoResponsavel(empresa.responsavelLegalCargo);
  const crc = (empresa.contabilistaCrc ?? "").trim();
  const signatarios: SignatarioDaEcd[] = [
    {
      nome: empresa.contabilistaNome?.trim() ?? "", cpf: empresa.contabilistaCpf ?? "", qualificacao: "Contador", codigo: "900",
      crc, ufCrc: crc.match(/^[0-9]?([A-Z]{2})/i)?.[1]?.toUpperCase() ?? "", email: "", fone: "", responsavelLegal: false,
    },
    {
      nome: empresa.responsavelLegalNome?.trim() ?? "", cpf: empresa.responsavelLegalCpf ?? "", qualificacao: responsavel.qualificacao, codigo: responsavel.codigo,
      crc: "", ufCrc: "", email: empresa.responsavelLegalEmail?.trim() ?? "", fone: "", responsavelLegal: true,
    },
  ];

  const entrada: EntradaDaEcd = {
    ano, numeroLivro,
    planoReferencial: planoReferencialDaEmpresa(plano.planoReferencial, empresa.taxRegimeKind),
    empresa: {
      nome: empresa.name, cnpj: empresa.cnpj ?? "", uf: (empresa.stateCode ?? "").toUpperCase(), ie: empresa.stateRegistration ?? "", codMunicipio: empresa.codMunicipioIbge ?? "",
      im: empresa.municipalRegistration ?? "", nire: empresa.nire?.trim() ?? "", dataArquivamento: empresa.juntaRegistradoEm ? dataKeyDe(empresa.juntaRegistradoEm) : null, cidade: empresa.city?.trim() ?? "",
    },
    contas: plano.contas.map((c) => ({ id: c.id, classificacao: c.classificacao, descricao: c.descricao, analitica: c.analitica, nivel: c.nivel, referencial: c.referencial ?? null })),
    saldosIniciais, lotes, resultadoAnterior, signatarios,
    // Os mesmos grupos padrão do zeramento: o zeramento não guarda os grupos escolhidos.
    gruposDeResultado: gruposDeResultado(null),
    mesesAbertos,
  };
  const { linhas, contagem } = registrosDaEcd(entrada);
  return { entrada, estabelecimentos: estabelecimentos.length, problemas: conferirEcd(entrada), contagem, linhas };
}

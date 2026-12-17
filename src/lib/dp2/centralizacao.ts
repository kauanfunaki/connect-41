// Empresa centralizadora (30/11/2026, funcionalidade-758).
//
// A DCTFWeb é do CNPJ raiz: a matriz (ou a filial escolhida) que centraliza
// declara e recolhe a folha de todos os estabelecimentos. Aqui sai a apuração
// de cada estabelecimento centralizado na competência do mês, para a tela da
// centralizadora somar e conferir o DARF consolidado.

import { getPrisma } from "@/lib/prisma";
import { nomeExibicao } from "@/lib/companyName";
import { apurarCompetencia } from "./apuracao";
import { regimeDaCategoria } from "./categorias";
import type { Encargos, ItemDoHolerite } from "./mensal";
import { rescisoesNaApuracao } from "./rescisaoNaApuracaoServidor";
import { configDaEmpresa } from "./servidor";

export type ApuracaoDoEstabelecimento = {
  companyId: string;
  nome: string;
  /** A competência do mês no estabelecimento (nula se ainda não existe ou não foi calculada). */
  situacao: string | null;
  inssARecolher: number;
  cprb: number;
  irrfARecolher: number;
  fgts: number;
};

const n = (v: unknown) => Number(v ?? 0);

/** As empresas centralizadas nesta e a apuração de cada uma no mês (folha mensal). */
export async function apuracaoDasCentralizadas(tenantId: string, companyId: string, ano: number, mes: number): Promise<ApuracaoDoEstabelecimento[]> {
  const prisma = getPrisma();
  const configs = await prisma.dp2EmpresaConfig.findMany({ where: { tenantId, centralizadoraId: companyId }, select: { companyId: true } });
  if (configs.length === 0) return [];
  const ids = configs.map((c) => c.companyId);
  const [empresas, comps] = await Promise.all([
    prisma.company.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, name: true, tradeName: true, displayName: true } }),
    prisma.dp2Competencia.findMany({ where: { tenantId, companyId: { in: ids }, ano, mes, tipo: "MENSAL" }, select: { id: true, companyId: true, situacao: true } }),
  ]);
  const saida: ApuracaoDoEstabelecimento[] = [];
  for (const e of empresas) {
    const comp = comps.find((c) => c.companyId === e.id);
    const linha: ApuracaoDoEstabelecimento = { companyId: e.id, nome: nomeExibicao(e), situacao: comp?.situacao ?? null, inssARecolher: 0, cprb: 0, irrfARecolher: 0, fgts: 0 };
    if (comp) {
      const [calculos, informacoes, cfg] = await Promise.all([
        prisma.dp2Calculo.findMany({ where: { tenantId, competenciaId: comp.id }, include: { person: { select: { dp2Vinculo: { select: { categoria: true } } } } } }),
        prisma.dp2InformacaoDaApuracao.findMany({ where: { tenantId, competenciaId: comp.id }, select: { tipo: true, valor: true } }),
        configDaEmpresa(tenantId, e.id),
      ]);
      // As rescisões do mês no estabelecimento, como na apuração da centralizadora (FUN-1277).
      const rescisoes = await rescisoesNaApuracao(tenantId, e.id, ano, mes, cfg.empresa);
      if (calculos.length || rescisoes.calculos.length) {
        const a = apurarCompetencia({
          calculos: [...calculos.map((c) => ({
            proventos: n(c.proventos),
            inss: n(c.inss),
            irrf: n(c.irrf),
            encargos: c.encargos as unknown as Encargos,
            itens: (c.itens as unknown as ItemDoHolerite[]) ?? [],
            empregado: regimeDaCategoria(c.person.dp2Vinculo?.categoria) === "CLT",
          })), ...rescisoes.calculos],
          informacoes: informacoes.map((i) => ({ tipo: i.tipo, valor: n(i.valor) })),
          pisSobreFolha: cfg.pisSobreFolha,
          cprb: cfg.empresa.cprbAliquota ? { aliquota: cfg.empresa.cprbAliquota, ano } : null,
          concomitante: cfg.concomitante,
        });
        linha.inssARecolher = a.inssARecolher;
        linha.cprb = a.cprb;
        linha.irrfARecolher = a.irrfARecolher;
        linha.fgts = Math.round(calculos.reduce((s, c) => s + n(c.fgts), 0) * 100) / 100;
      }
    }
    saida.push(linha);
  }
  return saida.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

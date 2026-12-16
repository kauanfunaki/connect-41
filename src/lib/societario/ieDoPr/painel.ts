// A leitura da tela das inscrições estaduais e da ficha da empresa (16/12/2026,
// MEL-1371). A carteira do PR cabe numa consulta leve; a busca e os recortes
// andam sobre ela, no servidor, como nas Certidões.

import { getPrisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import type { TomDoSelo } from "@/components/ui/Selo";
import { nomeExibicao } from "@/lib/companyName";
import { formatCnpj } from "@/lib/format";
import { casaComABusca } from "@/lib/certidoes/lista-regras";
import { isPrismaMissingTableError } from "@/lib/prismaErrors";
import { PRAZO_DA_RODADA_MS } from "./regras";
import { EMPRESAS_DA_ROTINA } from "./servidor";
import { parteDaEmpresa, RECORTES, textoDaLeitura, type LeituraGravada, type Recorte } from "./tela";

export const POR_PAGINA = 50;

export type LinhaDaIE = {
  companyId: string;
  number: number;
  empresa: string;
  logoUrl: string | null;
  cnpj: string;
  inscricao: string | null;
  selo: string;
  tom: TomDoSelo;
  frase: string;
  sugestao: string | null;
};

export type PainelDasIEs = {
  ligada: boolean;
  /** A última rodada boa: a data do arquivo da Receita e quando foi lido. */
  boa: { arquivoDe: Date; em: Date } | null;
  /** A última tentativa, quando não foi boa. */
  falha: { motivo: string; podeAplicar: boolean; em: Date } | null;
  andando: boolean;
  contagens: Record<Recorte, number>;
  linhas: LinhaDaIE[];
  total: number;
  pagina: number;
  totalDePaginas: number;
  /** As empresas do PR que a rotina olha. */
  carteira: number;
};

const DA_LEITURA = { inscricao: true, resultado: true, mes: true, sugestao: true, arquivoDe: true, lidaEm: true } as const;

export async function painelDasIEs(
  tenantId: string,
  escopo: Prisma.CompanyWhereInput,
  pedido: { busca: string; recorte: Recorte; pagina: number; agora: Date },
): Promise<PainelDasIEs> {
  const prisma = getPrisma();
  const [config, ultima, boa, empresas] = await Promise.all([
    prisma.tenantSocietarioConfig.findUnique({ where: { tenantId }, select: { ieDoArquivoPr: true } }),
    prisma.ieRodada.findFirst({ where: { tenantId }, orderBy: { createdAt: "desc" }, select: { status: true, motivo: true, podeAplicar: true, createdAt: true } }),
    prisma.ieRodada.findFirst({ where: { tenantId, status: "CONCLUIDA" }, orderBy: { createdAt: "desc" }, select: { arquivoDe: true, createdAt: true } }),
    prisma.company.findMany({
      where: { AND: [{ tenantId, ...EMPRESAS_DA_ROTINA }, escopo] },
      orderBy: { name: "asc" },
      select: {
        id: true,
        number: true,
        name: true,
        displayName: true,
        logoUrl: true,
        cnpj: true,
        stateRegistration: true,
        stateRegistrationStatus: true,
        leituraDaIE: { select: DA_LEITURA },
      },
    }),
  ]);

  const contagens = Object.fromEntries(RECORTES.map((r) => [r, 0])) as Record<Recorte, number>;
  const noRecorte: typeof empresas = [];
  for (const e of empresas) {
    const parte = parteDaEmpresa(e.leituraDaIE, e.stateRegistrationStatus, e.stateRegistration);
    if (!parte) continue;
    contagens[parte]++;
    if (parte !== "ativas") contagens.atencao++;
    const entra = pedido.recorte === "atencao" ? parte !== "ativas" : parte === pedido.recorte;
    if (entra && casaComABusca(pedido.busca, e)) noRecorte.push(e);
  }

  const totalDePaginas = Math.max(1, Math.ceil(noRecorte.length / POR_PAGINA));
  const pagina = Math.min(Math.max(1, pedido.pagina), totalDePaginas);
  const andando = ultima?.status === "RODANDO" && pedido.agora.getTime() - ultima.createdAt.getTime() < PRAZO_DA_RODADA_MS;
  return {
    ligada: config?.ieDoArquivoPr ?? false,
    boa: boa?.arquivoDe ? { arquivoDe: boa.arquivoDe, em: boa.createdAt } : null,
    falha: ultima && ultima.status !== "CONCLUIDA" && !andando ? { motivo: ultima.motivo ?? "Ela parou no meio.", podeAplicar: ultima.podeAplicar, em: ultima.createdAt } : null,
    andando,
    contagens,
    linhas: noRecorte.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA).map((e) => ({
      companyId: e.id,
      number: e.number,
      empresa: nomeExibicao(e),
      logoUrl: e.logoUrl,
      cnpj: formatCnpj(e.cnpj),
      inscricao: e.stateRegistration,
      ...textoDaLeitura(e.leituraDaIE!, e.stateRegistrationStatus),
      sugestao: e.leituraDaIE!.sugestao,
    })),
    total: noRecorte.length,
    pagina,
    totalDePaginas,
    carteira: empresas.length,
  };
}

/** A leitura da ficha da empresa. Sem a tabela no banco, a ficha segue sem ela. */
export async function leituraDaFicha(tenantId: string, companyId: string): Promise<LeituraGravada | null> {
  try {
    return await getPrisma().ieLeitura.findFirst({ where: { tenantId, companyId }, select: DA_LEITURA });
  } catch (err) {
    if (isPrismaMissingTableError(err)) return null;
    throw err;
  }
}

// Leitura de licenças e taxas.

import { getPrisma } from "@/lib/prisma";
import {
  ordenarLicencas,
  contarPendentes,
  custoEmTaxas,
  situacaoDaLicenca,
  buscarLicencas,
  AVISO_EM_DIAS,
  type CustoDoProcesso,
  type SituacaoDaLicenca,
} from "@/lib/societario/licencas";
import {
  ehTaxaDoBombeiros,
  arquivarTaxaDeBombeiros,
  contatosDaEmpresa,
  destinatarios,
} from "@/lib/societario/arquivamento";
import { caminhoDaGuia } from "@/lib/societario/guias";

export type LinhaDeLicenca = {
  id: string;
  companyId: string;
  empresaNome: string;
  /** Para a busca e a coluna Cidade (03/11/2026): a licença é da empresa, e não do órgão. */
  empresaCnpj: string | null;
  cidade: string | null;
  uf: string | null;
  kind: string;
  number: string | null;
  organId: string | null;
  orgaoNome: string | null;
  issuedAt: Date | null;
  expiresAt: Date | null;
  revokedAt: Date | null;
  notes: string | null;
};

const CAMPOS_DA_LINHA = {
  id: true,
  companyId: true,
  kind: true,
  number: true,
  organId: true,
  issuedAt: true,
  expiresAt: true,
  revokedAt: true,
  notes: true,
  company: { select: { name: true, tradeName: true, cnpj: true, city: true, stateCode: true } },
  organ: { select: { name: true, acronym: true } },
} as const;

type LinhaDoBanco = {
  id: string;
  companyId: string;
  kind: string;
  number: string | null;
  organId: string | null;
  issuedAt: Date | null;
  expiresAt: Date | null;
  revokedAt: Date | null;
  notes: string | null;
  company: { name: string; tradeName: string | null; cnpj: string | null; city: string | null; stateCode: string | null };
  organ: { name: string; acronym: string | null } | null;
};

function paraLinha(l: LinhaDoBanco): LinhaDeLicenca {
  return {
    id: l.id,
    companyId: l.companyId,
    empresaNome: l.company.tradeName || l.company.name,
    empresaCnpj: l.company.cnpj,
    cidade: l.company.city?.trim() || null,
    uf: l.company.stateCode?.trim() || null,
    kind: l.kind,
    number: l.number,
    organId: l.organId,
    orgaoNome: l.organ ? l.organ.acronym || l.organ.name : null,
    issuedAt: l.issuedAt,
    expiresAt: l.expiresAt,
    revokedAt: l.revokedAt,
    notes: l.notes,
  };
}

/**
 * As licenças de uma empresa, já na ordem da fila de renovação (ficha da
 * empresa). A tela de Licenças, que é do escritório inteiro, usa
 * `paginaDeLicencas`.
 */
export async function listarLicencas(
  tenantId: string,
  hoje: Date,
  companyId?: string
): Promise<LinhaDeLicenca[]> {
  const linhas = await getPrisma().license.findMany({
    where: { tenantId, companyId: companyId || undefined },
    select: CAMPOS_DA_LINHA,
  });
  return ordenarLicencas(linhas.map(paraLinha), hoje);
}

export type PaginaDeLicencas = {
  /** Só as licenças da página, completas e na ordem da fila. */
  linhas: LinhaDeLicenca[];
  /** Quantas passam no recorte e na busca. */
  total: number;
  pagina: number;
  totalDePaginas: number;
  /** O escritório tem alguma licença (para a tela vazia dizer "cadastre" ou "troque o filtro"). */
  temAlguma: boolean;
  /** Os totais dos cartões: da carteira inteira, sem recorte nem busca. */
  vencidas: number;
  aRenovar: number;
  vigentes: number;
};

/**
 * Uma página da tela de Licenças (12/11/2026, bug-645).
 *
 * Antes a tela lia todas as licenças com observações, empresa e órgão e cortava
 * as 50 da página em memória: 1,6 s por página. Agora os totais, o recorte e a
 * ordem saem só da validade e da revogação (a situação depende do dia em São
 * Paulo, por isso é decidida aqui, e não no SQL), e os dados completos são
 * lidos só das licenças da página. A empresa só entra na primeira leitura
 * quando há busca, que procura por nome, cidade e CNPJ.
 */
export async function paginaDeLicencas(
  tenantId: string,
  hoje: Date,
  opcoes: {
    busca?: string | null;
    /** Quais situações a página mostra; sem ela, todas. */
    noRecorte?: (s: SituacaoDaLicenca) => boolean;
    pagina: number;
    porPagina: number;
  }
): Promise<PaginaDeLicencas> {
  const prisma = getPrisma();
  const busca = opcoes.busca?.trim() || null;

  const todas = busca
    ? (
        await prisma.license.findMany({
          where: { tenantId },
          select: {
            id: true,
            expiresAt: true,
            revokedAt: true,
            company: { select: { name: true, tradeName: true, cnpj: true, city: true } },
          },
        })
      ).map((l) => ({
        id: l.id,
        expiresAt: l.expiresAt,
        revokedAt: l.revokedAt,
        empresaNome: l.company.tradeName || l.company.name,
        empresaCnpj: l.company.cnpj,
        cidade: l.company.city?.trim() || null,
      }))
    : (await prisma.license.findMany({ where: { tenantId }, select: { id: true, expiresAt: true, revokedAt: true } })).map((l) => ({
        ...l,
        empresaNome: "",
        empresaCnpj: null,
        cidade: null,
      }));

  const { vencidas, aRenovar } = contarPendentes(todas, hoje);
  const vigentes = todas.filter((l) => situacaoDaLicenca(l, hoje) === "vigente").length;

  const achadas = buscarLicencas(todas, busca);
  const filtradas = ordenarLicencas(
    opcoes.noRecorte ? achadas.filter((l) => opcoes.noRecorte!(situacaoDaLicenca(l, hoje))) : achadas,
    hoje
  );

  const totalDePaginas = Math.max(1, Math.ceil(filtradas.length / opcoes.porPagina));
  const pagina = Math.min(Math.max(1, opcoes.pagina), totalDePaginas);
  const ids = filtradas.slice((pagina - 1) * opcoes.porPagina, pagina * opcoes.porPagina).map((l) => l.id);

  const completas = ids.length
    ? await prisma.license.findMany({ where: { tenantId, id: { in: ids } }, select: CAMPOS_DA_LINHA })
    : [];
  const porId = new Map(completas.map((l) => [l.id, paraLinha(l)]));
  // Na ordem da fila; uma licença apagada entre as duas leituras só some da página.
  const linhas = ids.map((id) => porId.get(id)).filter((l): l is LinhaDeLicenca => l !== undefined);

  return { linhas, total: filtradas.length, pagina, totalDePaginas, temAlguma: todas.length > 0, vencidas, aRenovar, vigentes };
}

export type LicencaARenovar = {
  id: string;
  kind: string;
  empresaNome: string;
  expiresAt: Date;
  revokedAt: null;
  /** Para os filtros do painel do Societário (06/12/2026, MEL-1148). */
  companyId: string;
  orgao: { id: string; nome: string } | null;
};

/**
 * Só as licenças vencidas ou dentro do aviso de renovação — o painel do
 * Societário (05/11/2026). Antes ele lia a carteira inteira, com o texto das
 * observações, para contar estas. A data de corte tem um dia de folga, porque
 * `situacaoDaLicenca` conta por dia de calendário em São Paulo; a situação de
 * cada linha continua sendo decidida por ela.
 */
export async function licencasARenovar(tenantId: string, hoje: Date): Promise<LicencaARenovar[]> {
  const corte = new Date(hoje.getTime() + (AVISO_EM_DIAS + 1) * 86_400_000);
  const linhas = await getPrisma().license.findMany({
    where: { tenantId, revokedAt: null, expiresAt: { not: null, lte: corte } },
    select: { id: true, kind: true, expiresAt: true, companyId: true, organ: { select: { id: true, name: true } }, company: { select: { name: true, tradeName: true } } },
    orderBy: { expiresAt: "asc" },
  });
  return linhas
    .map((l) => ({
      id: l.id,
      kind: l.kind,
      empresaNome: l.company.tradeName || l.company.name,
      expiresAt: l.expiresAt!,
      revokedAt: null,
      companyId: l.companyId,
      orgao: l.organ ? { id: l.organ.id, nome: l.organ.name } : null,
    }))
    .filter((l) => {
      const s = situacaoDaLicenca(l, hoje);
      return s === "vencida" || s === "a_renovar";
    });
}

/**
 * O que a tela mostra **antes** de enviar a guia ao cliente.
 *
 * Calculado no servidor com as mesmas funções que a action usa, para a prévia
 * e o envio não discordarem: "vai para 2 de 3" na tela e três e-mails saindo
 * seria a confirmação mentindo.
 */
export type EnvioDaTaxa = {
  caminho: string;
  para: string[];
  descartados: { rotulo: string; motivo: string }[];
  /** Já existe guia guardada deste armazenamento. Não confere o disco. */
  temGuia: boolean;
};

export type TaxaNaTela = {
  id: string;
  description: string;
  amountCents: number;
  dueDate: Date | null;
  paidAt: Date | null;
  documentUrl: string | null;
  /** A tentativa do protocolo que gerou a guia. Nulo em taxa avulsa. */
  attempt: number | null;
  orgaoNome: string | null;
  /** Prévia do envio ao cliente. Só a taxa do Bombeiros tem — ver `ehTaxaDoBombeiros`. */
  envio: EnvioDaTaxa | null;
};

/** As taxas de um processo, com o custo somado — inclusive o das voltas. */
export async function taxasDoProcesso(
  tenantId: string,
  processId: string
): Promise<{ taxas: TaxaNaTela[]; custo: CustoDoProcesso }> {
  const prisma = getPrisma();
  const linhas = await prisma.processFee.findMany({
    where: { tenantId, processId },
    orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      description: true,
      amountCents: true,
      dueDate: true,
      paidAt: true,
      documentUrl: true,
      protocol: { select: { attempt: true, organ: { select: { name: true, acronym: true } } } },
    },
  });

  const doBombeiros = (t: (typeof linhas)[number]) =>
    ehTaxaDoBombeiros(t.protocol?.organ ? { sigla: t.protocol.organ.acronym, nome: t.protocol.organ.name } : null);

  // Os contatos só são buscados quando há o que enviar — é a mesma empresa para
  // todas as taxas do processo, então uma consulta serve a todas.
  const empresa = linhas.some(doBombeiros)
    ? (
        await prisma.process.findFirst({
          where: { id: processId, tenantId },
          select: {
            company: {
              select: {
                name: true,
                email: true,
                people: { where: { active: true, isInternal: false }, select: { name: true, email: true } },
              },
            },
          },
        })
      )?.company ?? null
    : null;
  const contatos = empresa ? destinatarios(contatosDaEmpresa(empresa, empresa.people)) : null;
  const hoje = new Date();

  const taxas: TaxaNaTela[] = linhas.map((t) => ({
    id: t.id,
    description: t.description,
    amountCents: t.amountCents,
    dueDate: t.dueDate,
    paidAt: t.paidAt,
    documentUrl: t.documentUrl,
    attempt: t.protocol?.attempt ?? null,
    orgaoNome: t.protocol?.organ ? t.protocol.organ.acronym || t.protocol.organ.name : null,
    envio:
      empresa && contatos && doBombeiros(t)
        ? {
            caminho: arquivarTaxaDeBombeiros(empresa.name, t.dueDate, hoje).caminho,
            para: contatos.para,
            descartados: contatos.descartados,
            temGuia: t.documentUrl !== null && caminhoDaGuia(tenantId, t.documentUrl) !== null,
          }
        : null,
  }));

  return {
    taxas,
    custo: custoEmTaxas(
      taxas.map((t) => ({ amountCents: t.amountCents, paidAt: t.paidAt, attempt: t.attempt }))
    ),
  };
}

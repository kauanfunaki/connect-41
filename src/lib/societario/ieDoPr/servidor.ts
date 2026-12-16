// A rodada do arquivo da Receita do PR, no banco (16/12/2026, MEL-1371): quem
// está com a rotina ligada, a trava da rodada, a gravação por empresa e os
// avisos. A regra está em ./regras.ts e o download em ./baixar.ts.
//
// Nada é gravado nas empresas antes de os dois arquivos passarem por todas as
// travas e a carteira inteira estar casada.

import { getPrisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { saoPauloParts } from "@/lib/agenda";
import { notifySector } from "@/lib/notifications";
import { isPrismaUniqueError } from "@/lib/prismaErrors";
import { SO_EMPRESA_DE_VERDADE } from "@/lib/demonstracao/marca";
import { ehSituacaoDaIE, UF_DA_VIGILANCIA, type SituacaoDaIE } from "../inscricaoEstadual";
import { gravarMudancaDaIE } from "../inscricaoEstadualServidor";
import { baixarOsDois, ErroDoArquivo, lerOsDois, type Pacotes } from "./baixar";
import {
  AVISOS_POR_RODADA,
  casarEmpresa,
  cnpjLimpo,
  ESPERA_DO_ATUALIZAR_MS,
  ieDoPr,
  motivoParaRecusar,
  motivoPelaCarteira,
  PRAZO_DA_RODADA_MS,
  tentativaDaVez,
  TENTATIVAS_POR_DIA,
  type Leitura,
} from "./regras";
import { digitosDaIE } from "./tela";

const SETOR = "societario";

/** As empresas que a rotina olha: ativas, do PR, jurídicas e de verdade. */
export const EMPRESAS_DA_ROTINA = {
  status: "ACTIVE",
  stateCode: UF_DA_VIGILANCIA,
  kind: "PESSOA_JURIDICA",
  ...SO_EMPRESA_DE_VERDADE,
} satisfies Prisma.CompanyWhereInput;

/** A rotina está ligada neste escritório? Ligada, o robô não lê mais o CICAD. */
export async function ieDoArquivoLigada(tenantId: string): Promise<boolean> {
  const c = await getPrisma().tenantSocietarioConfig.findUnique({ where: { tenantId }, select: { ieDoArquivoPr: true } });
  return c?.ieDoArquivoPr ?? false;
}

export type FimDaRodada =
  | { tipo: "concluida"; empresas: number; mudaram: number; arquivoDe: Date }
  | { tipo: "recusada"; motivo: string; podeAplicar: boolean }
  | { tipo: "ocupada"; motivo: string };

type Pedido = {
  tenantId: string;
  chave: string;
  userId?: string | null;
  /** A coordenação conferiu a recusa pelo efeito na carteira e mandou aplicar. */
  aceitarACarteira?: boolean;
  /** Os dois ZIPs, baixados uma vez para todos os escritórios da passada. */
  pacotes: () => Promise<Pacotes>;
  agora: Date;
};

/** Uma rodada: reserva a chave, baixa, confere, grava e registra como terminou. */
async function rodar(p: Pedido): Promise<FimDaRodada> {
  const prisma = getPrisma();
  let id: string;
  try {
    id = (await prisma.ieRodada.create({ data: { tenantId: p.tenantId, chave: p.chave, requestedById: p.userId ?? null, createdAt: p.agora }, select: { id: true } })).id;
  } catch (err) {
    if (isPrismaUniqueError(err)) return { tipo: "ocupada", motivo: "A conferência já foi pedida há pouco. Veja o resultado em alguns minutos." };
    throw err;
  }
  const terminar = (data: Prisma.IeRodadaUpdateManyMutationInput) =>
    prisma.ieRodada.updateMany({ where: { id, tenantId: p.tenantId }, data: { ...data, finishedAt: new Date() } });

  try {
    const r = await conferir(p);
    if ("recusa" in r) {
      await terminar({ status: "ABORTADA", motivo: r.recusa.slice(0, 300), podeAplicar: r.podeAplicar });
      return { tipo: "recusada", motivo: r.recusa, podeAplicar: r.podeAplicar };
    }
    await terminar({ status: "CONCLUIDA", ...r.numeros });
    return { tipo: "concluida", empresas: r.numeros.empresas, mudaram: r.numeros.mudaram, arquivoDe: r.numeros.arquivoDe };
  } catch (err) {
    if (err instanceof ErroDoArquivo) {
      await terminar({ status: err.tipo === "rede" ? "FALHOU" : "ABORTADA", motivo: err.message.slice(0, 300) });
      return { tipo: "recusada", motivo: err.message, podeAplicar: false };
    }
    console.error("[ie-do-pr] falha na rodada", err instanceof Error ? err.message : err);
    const motivo = "O Connect não conseguiu gravar a conferência.";
    await terminar({ status: "FALHOU", motivo });
    return { tipo: "recusada", motivo, podeAplicar: false };
  }
}

type Numeros = { arquivoDe: Date; linhasAtivos: number; linhasCancelados: number; empresas: number; mudaram: number };

async function conferir(p: Pedido): Promise<{ recusa: string; podeAplicar: boolean } | { numeros: Numeros }> {
  const prisma = getPrisma();
  const { tenantId, agora } = p;
  const [empresas, lidasAntes, anterior] = await Promise.all([
    prisma.company.findMany({
      where: { tenantId, ...EMPRESAS_DA_ROTINA },
      select: { id: true, name: true, displayName: true, cnpj: true, stateRegistration: true, stateRegistrationStatus: true },
    }),
    prisma.ieLeitura.findMany({ where: { tenantId }, select: { companyId: true, inscricao: true } }),
    prisma.ieRodada.findFirst({
      where: { tenantId, status: "CONCLUIDA" },
      orderBy: { createdAt: "desc" },
      select: { linhasAtivos: true, linhasCancelados: true, arquivoDe: true, createdAt: true },
    }),
  ]);

  const ies = new Set(empresas.map((e) => ieDoPr(e.stateRegistration)).filter((v): v is string => v !== null));
  const cnpjs = new Set(empresas.map((e) => cnpjLimpo(e.cnpj)).filter((v): v is string => v !== null));
  const { achados, contagem } = await lerOsDois(await p.pacotes(), { ies, cnpjs });

  const recusa = motivoParaRecusar(
    contagem,
    anterior?.arquivoDe && anterior.linhasAtivos !== null && anterior.linhasCancelados !== null
      ? { linhasAtivos: anterior.linhasAtivos, linhasCancelados: anterior.linhasCancelados, arquivoDe: anterior.arquivoDe, em: anterior.createdAt }
      : null,
    agora,
  );
  if (recusa) return { recusa, podeAplicar: false };

  // A linha que não deu para ler pode ser a de um cliente: com alguma no
  // arquivo, "não encontrada" não é conclusão, e essas empresas ficam como estavam.
  const semConclusao = contagem.ativos.estranhas + contagem.cancelados.estranhas > 0;
  const inscricaoLida = new Map(lidasAntes.map((l) => [l.companyId, l.inscricao]));
  const casadas = empresas.flatMap((e) => {
    const leitura = casarEmpresa(e, achados);
    if (!leitura || (leitura.resultado === "AUSENTE" && semConclusao)) return [];
    const digitos = digitosDaIE(e.stateRegistration);
    // O cadastro mudou de inscrição desde a última leitura: a situação gravada era da outra.
    const mesmaIE = !inscricaoLida.has(e.id) || inscricaoLida.get(e.id) === digitos;
    const antes = mesmaIE && ehSituacaoDaIE(e.stateRegistrationStatus) ? e.stateRegistrationStatus : null;
    return [{ empresa: e, leitura, digitos, antes }];
  });

  const mudancas = casadas.filter((c): c is typeof c & { leitura: Leitura & { situacao: SituacaoDaIE } } => c.leitura.situacao !== null && c.leitura.situacao !== c.antes);
  const pelaCarteira = motivoPelaCarteira({
    comInscricao: ies.size,
    achadas: casadas.filter((c) => c.leitura.resultado === "ENCONTRADA").length,
    ativasAntes: casadas.filter((c) => c.antes === "ATIVA").length,
    saindoDeAtiva: mudancas.filter((c) => c.antes === "ATIVA").length,
  });
  if (pelaCarteira && !p.aceitarACarteira) return { recusa: `${pelaCarteira} Confira algumas na Receita antes de aplicar.`, podeAplicar: true };

  const arquivoDe = contagem.ativos.arquivoDe < contagem.cancelados.arquivoDe ? contagem.ativos.arquivoDe : contagem.cancelados.arquivoDe;

  // Primeira rodada: a carteira inteira é novidade, e vai um resumo só. Depois,
  // um aviso por empresa que mudou, até o limite; acima dele, resumo de novo.
  const queAvisam = mudancas.filter((c) => c.antes !== null || c.leitura.situacao !== "ATIVA");
  const resumir = !anterior || queAvisam.length > AVISOS_POR_RODADA;
  for (const c of mudancas) {
    await gravarMudancaDaIE({
      tenantId,
      empresa: c.empresa,
      anterior: c.antes,
      nova: c.leitura.situacao,
      lidaEm: agora,
      rotina: "ieDoArquivoDoPr",
      texto: c.leitura.codigo ? `Código ${c.leitura.codigo} no arquivo da Receita do PR` : "Fora dos arquivos da Receita do PR",
      avisar: !resumir,
    });
  }
  const mudou = new Set(mudancas.map((c) => c.empresa.id));
  const iguais = casadas.filter((c) => c.leitura.situacao !== null && !mudou.has(c.empresa.id)).map((c) => c.empresa.id);
  await prisma.$transaction([
    prisma.company.updateMany({ where: { tenantId, id: { in: iguais } }, data: { stateRegistrationCheckedAt: agora } }),
    prisma.ieLeitura.deleteMany({ where: { tenantId, ...(semConclusao ? { companyId: { in: casadas.map((c) => c.empresa.id) } } : {}) } }),
    prisma.ieLeitura.createMany({
      data: casadas.map((c) => ({
        companyId: c.empresa.id,
        tenantId,
        inscricao: c.digitos,
        resultado: c.leitura.resultado,
        codigo: c.leitura.codigo,
        mes: c.leitura.mes,
        sugestao: c.leitura.sugestao,
        arquivoDe,
        lidaEm: agora,
      })),
    }),
  ]);

  if (resumir) await avisarResumo(tenantId, !anterior, casadas.map((c) => c.leitura), queAvisam.length);
  return { numeros: { arquivoDe, linhasAtivos: contagem.ativos.linhas, linhasCancelados: contagem.cancelados.linhas, empresas: casadas.length, mudaram: mudancas.length } };
}

async function avisarResumo(tenantId: string, primeira: boolean, leituras: Leitura[], mudancas: number) {
  const pedem = leituras.filter((l) => l.resultado !== "ENCONTRADA" || l.situacao !== "ATIVA").length;
  if (leituras.length === 0 || (!primeira && mudancas === 0)) return;
  await notifySector(SETOR, {
    tenantId,
    type: "IE_RESUMO",
    message: primeira
      ? `Primeira conferência das inscrições estaduais no arquivo da Receita do PR: ${leituras.length} empresas lidas, ${pedem} pedem atenção`
      : `${mudancas} inscrições estaduais mudaram de situação na Receita do PR`,
  });
}

// ─── Quem chama ──────────────────────────────────────────────────────────────

/** Os ZIPs baixados no máximo uma vez, quando o primeiro escritório pedir. */
function umDownloadSo(): () => Promise<Pacotes> {
  let pedido: Promise<Pacotes> | null = null;
  return () => (pedido ??= baixarOsDois());
}

/**
 * A passada do agendador (a cada 15 minutos): os escritórios com a rotina
 * ligada que ainda não têm a rodada boa de hoje. Fora da hora, duas consultas.
 */
export async function rodarRotinaDaIE(agora: Date = new Date()): Promise<{ rodadas: number; recusadas: number }> {
  const prisma = getPrisma();
  const ligados = await prisma.tenantSocietarioConfig.findMany({ where: { ieDoArquivoPr: true, tenant: { active: true } }, select: { tenantId: true } });
  const pacotes = umDownloadSo();
  let rodadas = 0;
  let recusadas = 0;
  const { dateKey, hour } = saoPauloParts(agora);
  for (const { tenantId } of ligados) {
    const doDia = await prisma.ieRodada.findMany({
      where: { tenantId, createdAt: { gte: new Date(`${dateKey}T00:00:00-03:00`) } },
      select: { status: true, chave: true, createdAt: true, podeAplicar: true },
    });
    const vez = tentativaDaVez(doDia.map((r) => ({ status: r.status, automatica: r.chave.startsWith("AUTO:"), createdAt: r.createdAt })), hour, agora);
    if (vez === null) continue;
    const fim = await rodar({ tenantId, chave: `AUTO:${dateKey}:${vez}`, pacotes, agora });
    if (fim.tipo === "ocupada") continue;
    rodadas++;
    if (fim.tipo !== "recusada") continue;
    recusadas++;
    // A recusa pelo conteúdo avisa na última tentativa do dia: a Receita pode
    // ter sido pega no meio da gravação do arquivo. A da carteira avisa logo, porque espera alguém.
    const primeiraPelaCarteira = fim.podeAplicar && !doDia.some((r) => r.podeAplicar);
    if (primeiraPelaCarteira || (!fim.podeAplicar && vez === TENTATIVAS_POR_DIA)) {
      await notifySector(SETOR, {
        tenantId,
        type: "IE_ARQUIVO_RECUSADO",
        message: `A conferência das inscrições estaduais de hoje não foi aplicada. ${fim.motivo}`,
      });
    }
  }
  return { rodadas, recusadas };
}

/** "Atualizar agora" e o "Ligar": uma vez a cada meia hora por escritório. */
export async function atualizarAgora(tenantId: string, userId: string, opcoes: { aceitarACarteira?: boolean } = {}, agora: Date = new Date()): Promise<FimDaRodada> {
  const ultima = await getPrisma().ieRodada.findFirst({ where: { tenantId }, orderBy: { createdAt: "desc" }, select: { status: true, createdAt: true, podeAplicar: true } });
  const idade = ultima ? agora.getTime() - ultima.createdAt.getTime() : Infinity;
  if (ultima?.status === "RODANDO" && idade < PRAZO_DA_RODADA_MS) return { tipo: "ocupada", motivo: "Uma conferência está em andamento. Veja o resultado em alguns minutos." };
  const aplicando = !!opcoes.aceitarACarteira && !!ultima?.podeAplicar;
  if (!aplicando && idade < ESPERA_DO_ATUALIZAR_MS) {
    return { tipo: "ocupada", motivo: `A última conferência foi há menos de meia hora. A Receita publica um arquivo por dia: tente de novo em ${Math.ceil((ESPERA_DO_ATUALIZAR_MS - idade) / 60_000)} min.` };
  }
  // A chave por minuto barra o clique duplo.
  const chave = `${aplicando ? "ACEITE" : "MANUAL"}:${Math.floor(agora.getTime() / 60_000)}`;
  return rodar({ tenantId, chave, userId, aceitarACarteira: aplicando, pacotes: umDownloadSo(), agora });
}

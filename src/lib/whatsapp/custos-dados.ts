// O banco da tela de WhatsApp (02/12/2026, FUN-966): os números por uso, o
// mês de cada um, a tabela de preço e a gravação da cobrança que a Meta manda
// no status de envio. A regra é de `custos.ts`.

import { getPrisma } from "@/lib/prisma";
import { lerConfig } from "@/lib/integracoes/data";
import { camposFaltando, integracaoDoCatalogo } from "@/lib/integracoes/catalogo";
import { inicioDoMesEmSaoPaulo } from "@/lib/ia/execucao";
import { isPrismaMissingColumnError, isPrismaMissingTableError } from "@/lib/prismaErrors";
import { ehDoAtendimento, provedorDaIntegracao } from "@/lib/whatsapp/provedores";
import { avaliarConexao, type SaudeDaConexao } from "@/lib/whatsapp/saude";
import { saudeDasConexoes } from "@/lib/whatsapp/data";
import {
  CODIGOS_DO_WHATSAPP,
  apurarCusto,
  codigoDoWhatsapp,
  ehDaMeta,
  saiuNaJanela,
  trechosDeVigencia,
  type CobrancaDoStatus,
  type CustoApurado,
  type GrupoCobrado,
  type PrecoGravado,
  type ProvedorDoNumero,
  type UsoDoNumero,
} from "@/lib/whatsapp/custos";

/** A migration do custo (20261202170000_whatsapp_custos) ainda não rodou neste banco? */
function migrationPendente(err: unknown): boolean {
  return isPrismaMissingTableError(err) || isPrismaMissingColumnError(err);
}

// ─── A cobrança do status ───────────────────────────────────────────────────

/**
 * Grava na mensagem enviada a cobrança que a Meta mandou no status.
 *
 * Só a primeira leitura grava: o "enviada" e o "entregue" trazem o mesmo preço,
 * e a janela é calculada uma vez. A mensagem que ainda não tem o id da Meta
 * gravado (o status chegou antes do fim do envio) fica para o próximo status.
 * Nunca lança: é chamada no meio do webhook, que responde 200 de qualquer jeito.
 */
export async function gravarCobrancas(
  conexao: { tenantId: string; integrationCode: string },
  cobrancas: CobrancaDoStatus[]
): Promise<number> {
  if (!ehDaMeta(conexao.integrationCode) || cobrancas.length === 0) return 0;
  const prisma = getPrisma();
  const doAtendimento = ehDoAtendimento(conexao.integrationCode);
  let gravadas = 0;
  for (const c of cobrancas) {
    try {
      const dados = { cobrancaCategoria: c.categoria, cobrancaTipo: c.tipo, cobravel: c.cobravel };
      if (doAtendimento) {
        const m = await prisma.atendimentoMensagem.findFirst({
          where: { waMessageId: c.waMessageId, tenantId: conexao.tenantId, direcao: "SAIDA" },
          select: { id: true, conversaId: true, createdAt: true, cobrancaCategoria: true, cobravel: true },
        });
        if (!m || m.cobravel !== null) continue;
        const ultima = await prisma.atendimentoMensagem.findFirst({
          where: { conversaId: m.conversaId, direcao: "ENTRADA", createdAt: { lte: m.createdAt } },
          orderBy: { createdAt: "desc" },
          select: { createdAt: true },
        });
        await prisma.atendimentoMensagem.update({
          where: { id: m.id },
          data: { ...dados, cobrancaNaJanela: saiuNaJanela({ tipo: c.tipo, enviadaEm: m.createdAt, ultimaEntradaAntes: ultima?.createdAt ?? null }) },
        });
      } else {
        const m = await prisma.whatsappMessage.findFirst({
          where: { waMessageId: c.waMessageId, tenantId: conexao.tenantId, direction: "SAIDA" },
          select: { id: true, threadId: true, createdAt: true, cobravel: true },
        });
        if (!m || m.cobravel !== null) continue;
        const ultima = await prisma.whatsappMessage.findFirst({
          where: { threadId: m.threadId, direction: "ENTRADA", createdAt: { lte: m.createdAt } },
          orderBy: { createdAt: "desc" },
          select: { createdAt: true },
        });
        await prisma.whatsappMessage.update({
          where: { id: m.id },
          data: { ...dados, cobrancaNaJanela: saiuNaJanela({ tipo: c.tipo, enviadaEm: m.createdAt, ultimaEntradaAntes: ultima?.createdAt ?? null }) },
        });
      }
      gravadas++;
    } catch (err) {
      // Banco sem a migration: nada a gravar até ela rodar, sem barulho a cada status.
      if (migrationPendente(err)) return gravadas;
      console.error("[whatsapp:cobranca] falha ao gravar", c.waMessageId, err);
    }
  }
  return gravadas;
}

// ─── A tabela de preço ──────────────────────────────────────────────────────

/** As linhas da tabela de preço do escritório, da mais antiga à mais nova. `null` = migration pendente. */
export async function listarPrecos(tenantId: string): Promise<PrecoGravado[] | null> {
  try {
    const linhas = await getPrisma().whatsappPreco.findMany({
      where: { tenantId },
      orderBy: { vigenteDesde: "asc" },
      select: { categoria: true, dentroDaJanela: true, foraDaJanela: true, vigenteDesde: true },
    });
    return linhas.map((l) => ({
      categoria: l.categoria,
      dentroDaJanela: Number(l.dentroDaJanela),
      foraDaJanela: Number(l.foraDaJanela),
      vigenteDesde: l.vigenteDesde,
    }));
  } catch (err) {
    if (migrationPendente(err)) return null;
    throw err;
  }
}

// ─── Os números ─────────────────────────────────────────────────────────────

export type NumeroNaTela = {
  /** O id da conexão, ou nulo para o código ainda sem conexão (o "Conectar"). */
  id: string | null;
  codigo: string;
  uso: UsoDoNumero;
  provedor: ProvedorDoNumero;
  rotulo: string;
  /** O nome da instância da Evolution, quando há. */
  instancia: string | null;
  conectada: boolean;
  ligada: boolean;
  faltando: string[];
  lastError: string | null;
  /** Nula sem conexão. */
  saude: SaudeDaConexao | null;
  problema: boolean;
  enviadas: number;
  /** Nulo na Evolution (sem custo) e com a migration pendente. */
  custo: CustoApurado | null;
};

export type PainelDoWhatsapp = {
  inicio: Date;
  numeros: NumeroNaTela[];
  /** `null` = a migration do custo ainda não rodou: a tela segue, sem custo. */
  precos: PrecoGravado[] | null;
};

/** Enviadas (que saíram de fato) no mês, de uma conexão. */
async function enviadasNoMes(tenantId: string, id: string, atendimento: boolean, inicio: Date): Promise<number> {
  const prisma = getPrisma();
  return atendimento
    ? prisma.atendimentoMensagem.count({
        where: { tenantId, direcao: "SAIDA", status: "ENVIADA", interna: false, createdAt: { gte: inicio }, conversa: { integrationId: id } },
      })
    : prisma.whatsappMessage.count({
        where: { tenantId, direction: "SAIDA", status: "ENVIADA", createdAt: { gte: inicio }, thread: { integrationId: id } },
      });
}

/**
 * As mensagens cobradas de uma conexão no período, agrupadas por categoria e
 * janela, em cada trecho em que a tabela de preço não mudou.
 */
async function gruposCobrados(
  tenantId: string,
  id: string,
  atendimento: boolean,
  precos: PrecoGravado[],
  inicio: Date,
  fim: Date
): Promise<GrupoCobrado[]> {
  const prisma = getPrisma();
  const grupos: GrupoCobrado[] = [];
  for (const t of trechosDeVigencia(precos, inicio, fim)) {
    const linhas = atendimento
      ? await prisma.atendimentoMensagem.groupBy({
          by: ["cobrancaCategoria", "cobrancaNaJanela"],
          where: { tenantId, direcao: "SAIDA", cobravel: true, createdAt: { gte: t.de, lt: t.ate }, conversa: { integrationId: id } },
          _count: { _all: true },
        })
      : await prisma.whatsappMessage.groupBy({
          by: ["cobrancaCategoria", "cobrancaNaJanela"],
          where: { tenantId, direction: "SAIDA", cobravel: true, createdAt: { gte: t.de, lt: t.ate }, thread: { integrationId: id } },
          _count: { _all: true },
        });
    for (const l of linhas) grupos.push({ categoria: l.cobrancaCategoria, naJanela: l.cobrancaNaJanela, quantidade: l._count._all, em: t.de });
  }
  return grupos;
}

/** A saúde de um número do escritório: o estado do provedor e a última falha de envio. */
async function saudeDoEscritorio(
  tenantId: string,
  c: { id: string; integrationCode: string; enabled: boolean; configEnc: string },
  agora: Date
): Promise<SaudeDaConexao> {
  const provedor = provedorDaIntegracao(c.integrationCode);
  const [estado, falha] = await Promise.all([
    c.enabled && provedor?.consultarConexao ? provedor.consultarConexao(lerConfig(c.configEnc)) : Promise.resolve(null),
    getPrisma().atendimentoMensagem.findFirst({
      where: { tenantId, direcao: "SAIDA", status: "FALHOU", conversa: { integrationId: c.id } },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true, erro: true },
    }),
  ]);
  return avaliarConexao(
    {
      ligada: c.enabled,
      estado: provedor?.consultarConexao ? estado : null,
      ultimaFalha: falha ? { em: falha.createdAt, erro: falha.erro } : null,
      esperandoRobo: 0,
    },
    agora
  );
}

/**
 * A saúde dos números do Atendimento, por conexão: o mesmo veredito da tela de
 * WhatsApp, para a configuração do Atendimento (04/12/2026, bug-1025). Lá o
 * selo mostrava só a chave de ligar ("Ligado") e escondia o número caído.
 */
export async function saudeDosNumerosDoEscritorio(
  tenantId: string,
  agora: Date
): Promise<Map<string, { saude: SaudeDaConexao; faltando: string[] }>> {
  const conexoes = await getPrisma().tenantIntegration.findMany({
    where: { tenantId, integrationCode: { in: CODIGOS_DO_WHATSAPP.map((c) => c.codigo) } },
    select: { id: true, integrationCode: true, enabled: true, configEnc: true },
  });
  const pares = await Promise.all(
    conexoes
      .filter((c) => ehDoAtendimento(c.integrationCode))
      .map(async (c) => {
        const def = integracaoDoCatalogo(c.integrationCode);
        const faltando = def ? camposFaltando(def, lerConfig(c.configEnc)) : [];
        return [c.id, { saude: await saudeDoEscritorio(tenantId, c, agora), faltando }] as const;
      })
  );
  return new Map(pares);
}

/**
 * Tudo da tela de WhatsApp: cada número (os quatro códigos, por uso), o mês de
 * cada um e a tabela de preço. O estado do provedor é consultado na hora, como
 * na caixa do Recrutamento.
 */
export async function painelDoWhatsapp(tenantId: string, agora: Date, soDaConexao?: string): Promise<PainelDoWhatsapp> {
  const prisma = getPrisma();
  const inicio = inicioDoMesEmSaoPaulo(agora);
  const [conexoes, precos] = await Promise.all([
    prisma.tenantIntegration.findMany({
      where: {
        tenantId,
        integrationCode: { in: CODIGOS_DO_WHATSAPP.map((c) => c.codigo) },
        // A página de um número lê só ele.
        ...(soDaConexao ? { id: soDaConexao } : {}),
      },
      orderBy: [{ createdAt: "asc" }],
      select: { id: true, integrationCode: true, label: true, enabled: true, configEnc: true, lastError: true },
    }),
    listarPrecos(tenantId),
  ]);
  const temRecrutamento = conexoes.some((c) => codigoDoWhatsapp(c.integrationCode)?.uso === "recrutamento");
  const saudeDoRecrutamento = temRecrutamento ? await saudeDasConexoes(tenantId, agora) : [];

  const numeros = await Promise.all(
    conexoes.map(async (c): Promise<NumeroNaTela> => {
      const cod = codigoDoWhatsapp(c.integrationCode)!;
      const def = integracaoDoCatalogo(c.integrationCode);
      const config = lerConfig(c.configEnc);
      const atendimento = ehDoAtendimento(c.integrationCode);
      const faltando = def ? camposFaltando(def, config) : [];
      const [saude, enviadas, custo] = await Promise.all([
        atendimento
          ? saudeDoEscritorio(tenantId, c, agora)
          : Promise.resolve(saudeDoRecrutamento.find((s) => s.id === c.id)?.saude ?? null),
        enviadasNoMes(tenantId, c.id, atendimento, inicio),
        cod.provedor === "meta" && precos
          ? gruposCobrados(tenantId, c.id, atendimento, precos, inicio, agora)
              .then((g) => apurarCusto(g, precos))
              .catch((err) => {
                if (migrationPendente(err)) return null;
                throw err;
              })
          : Promise.resolve(null),
      ]);
      return {
        id: c.id,
        codigo: c.integrationCode,
        uso: cod.uso,
        provedor: cod.provedor,
        rotulo: c.label ?? def?.label ?? c.integrationCode,
        instancia: config.instance ?? null,
        conectada: true,
        ligada: c.enabled,
        faltando,
        lastError: c.lastError,
        saude,
        // Desligado é escolha, não problema: conta só o número ligado que não funciona.
        problema: c.enabled && (saude?.nivel === "problema" || faltando.length > 0),
        enviadas,
        custo,
      };
    })
  );

  return { inicio, numeros, precos };
}

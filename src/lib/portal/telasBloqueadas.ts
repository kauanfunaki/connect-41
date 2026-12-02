// As telas do portal que o escritório ainda não liberou (14/10/2026): a leitura
// do banco e a pergunta que cada tela faz antes de consultar os dados dela.
//
// Pedido do Kauan: os primeiros clientes testam o portal antes de toda tela
// estar validada (algumas nem têm dados ainda), e as telas vão sendo liberadas
// conforme o escritório testa. Quem bloqueia é o administrador, em
// Administração › Portal do cliente › Telas liberadas; vale para todos os
// acessos do escritório.
//
// Desde 02/12/2026 (FUN-968) uma empresa pode ter a exceção dela — a tela
// liberada ou bloqueada só para ela, na ficha da empresa, aba "Acesso ao
// portal". Quem pergunta pelo cliente diz de quem é a pergunta (`para`): a
// conta do portal (as empresas do acesso) ou uma empresa. Sem `para`, a regra
// do escritório. A regra das exceções está em `telasPorEmpresa.ts`.
//
// Onde o bloqueio pega:
// - o menu, o Início, a ajuda e o tutorial passam as bloqueadas para
//   `telasVisiveis` (telas.ts) e deixam de falar da tela;
// - cada tela (e cada download dela) pergunta `telaBloqueadaNoPortal` no
//   servidor, antes de qualquer consulta, e mostra `TelaIndisponivel` (ou 404,
//   no download). A pergunta é da tela, e não do layout: o layout não roda de
//   novo a cada navegação entre telas, e o link do e-mail cai direto na tela.
//
// Nunca derruba o portal: sem a tabela (deploy antes da migration) ou com o
// banco recusando a leitura, nada fica bloqueado — o portal de antes. Sem a
// tabela das exceções, vale só a regra do escritório.

import { cache } from "react";
import { getPrisma } from "@/lib/prisma";
import { isPrismaMissingTableError } from "@/lib/prismaErrors";
import { lerEmpresasDaConta } from "./empresasDaContaDb";
import { telaBloqueavel } from "./telas";
import { bloqueadasDoAcesso, type EmpresaDaPergunta, type ExcecaoDeTela } from "./telasPorEmpresa";

/** `sem-tabela`: a migration ainda não rodou. `erro`: o banco recusou a leitura. */
export type SituacaoDasTelasBloqueadas = "ok" | "sem-tabela" | "erro";

export type LeituraDasTelasBloqueadas = {
  bloqueadas: ReadonlySet<string>;
  situacao: SituacaoDasTelasBloqueadas;
};

/** De quem é a pergunta: a conta do portal (as empresas do acesso dela) ou uma empresa. */
export type ParaQuem = { conta: string } | { empresa: string };

// A falta da tabela se repete em toda tela do portal até a migration rodar:
// avisa uma vez por processo, e não a cada requisição.
let avisouSemTabela = false;
let avisouSemTabelaDasExcecoes = false;

/** As telas bloqueadas pelo escritório, sem as exceções das empresas. Nunca lança. */
async function lerDoEscritorio(tenantId: string): Promise<LeituraDasTelasBloqueadas> {
  try {
    const linhas = await getPrisma().portalTelaBloqueada.findMany({ where: { tenantId }, select: { href: true } });
    return { bloqueadas: new Set(linhas.map((l) => l.href).filter(telaBloqueavel)), situacao: "ok" };
  } catch (err) {
    if (isPrismaMissingTableError(err)) {
      if (!avisouSemTabela) {
        avisouSemTabela = true;
        console.warn("[portal] tabela portal_telas_bloqueadas ainda não existe: nenhuma tela bloqueada até rodar a migration.");
      }
      return { bloqueadas: new Set(), situacao: "sem-tabela" };
    }
    console.error("[portal] telas bloqueadas", err);
    return { bloqueadas: new Set(), situacao: "erro" };
  }
}

export type LeituraDasExcecoes = { excecoes: ExcecaoDeTela[]; situacao: SituacaoDasTelasBloqueadas };

/**
 * As exceções por empresa do escritório — de todas as empresas, ou só das
 * pedidas. Nunca lança: sem a tabela (migration desta entrega que ainda não
 * rodou) ou com erro, nenhuma exceção.
 */
export async function lerExcecoesDeTelas(tenantId: string, companyIds?: readonly string[]): Promise<LeituraDasExcecoes> {
  if (!tenantId || (companyIds && companyIds.length === 0)) return { excecoes: [], situacao: "ok" };
  try {
    const linhas = await getPrisma().portalTelaDaEmpresa.findMany({
      where: { tenantId, ...(companyIds ? { companyId: { in: [...companyIds] } } : {}) },
      select: { companyId: true, href: true, liberada: true },
    });
    return { excecoes: linhas.filter((l) => telaBloqueavel(l.href)), situacao: "ok" };
  } catch (err) {
    if (isPrismaMissingTableError(err)) {
      if (!avisouSemTabelaDasExcecoes) {
        avisouSemTabelaDasExcecoes = true;
        console.warn("[portal] tabela portal_telas_empresa ainda não existe: só a regra do escritório até rodar a migration.");
      }
      return { excecoes: [], situacao: "sem-tabela" };
    }
    console.error("[portal] telas por empresa", err);
    return { excecoes: [], situacao: "erro" };
  }
}

/**
 * As empresas da pergunta, com a matriz de quem o acesso vê pela matriz (a
 * exceção da matriz vale para essas filiais). Erro ao ler: nenhuma — vale o
 * escritório.
 */
async function empresasDaPergunta(tenantId: string, para: ParaQuem): Promise<EmpresaDaPergunta[]> {
  try {
    if ("empresa" in para) {
      if (!para.empresa) return [];
      const empresa = await getPrisma().company.findFirst({ where: { tenantId, id: para.empresa }, select: { parentCompanyId: true } });
      return [{ id: para.empresa, matrizId: empresa?.parentCompanyId ?? null }];
    }
    if (!para.conta) return [];
    const daConta = await lerEmpresasDaConta(tenantId, para.conta);
    return [...daConta].map(([id, via]) => ({ id, matrizId: via.tipo === "matriz" ? via.matrizId : null }));
  } catch (err) {
    console.error("[portal] empresas da pergunta das telas", err);
    return [];
  }
}

/**
 * As telas bloqueadas, só as que existem no catálogo e podem ser bloqueadas —
 * uma linha antiga de tela que saiu do catálogo, ou do Início, não esconde
 * nada. Com `para`, já com as exceções das empresas (ver `bloqueadasDoAcesso`).
 * Nunca lança.
 */
export async function lerTelasBloqueadas(tenantId: string, para?: ParaQuem): Promise<LeituraDasTelasBloqueadas> {
  if (!tenantId) return { bloqueadas: new Set(), situacao: "ok" };
  const doEscritorio = await lerDoEscritorio(tenantId);
  if (!para) return doEscritorio;
  const empresas = await empresasDaPergunta(tenantId, para);
  if (empresas.length === 0) return doEscritorio;
  const ids = [...new Set(empresas.flatMap((e) => (e.matrizId ? [e.id, e.matrizId] : [e.id])))];
  const { excecoes } = await lerExcecoesDeTelas(tenantId, ids);
  return { bloqueadas: bloqueadasDoAcesso(doEscritorio.bloqueadas, excecoes, empresas), situacao: doEscritorio.situacao };
}

// `cache` compara argumento por argumento, com `===`: o `para` vira dois textos.
const bloqueadasEmCache = cache(async (tenantId: string, tipo: "" | "conta" | "empresa", id: string): Promise<ReadonlySet<string>> => {
  const para: ParaQuem | undefined = tipo === "conta" ? { conta: id } : tipo === "empresa" ? { empresa: id } : undefined;
  return (await lerTelasBloqueadas(tenantId, para)).bloqueadas;
});

/**
 * As bloqueadas, uma leitura por requisição: o layout, a tela e o tutorial
 * fazem a mesma pergunta na mesma renderização. Fora de uma renderização
 * (rota de download), só repassa.
 */
export async function telasBloqueadasDoPortal(tenantId: string, para?: ParaQuem): Promise<ReadonlySet<string>> {
  if (!para) return bloqueadasEmCache(tenantId, "", "");
  return "conta" in para ? bloqueadasEmCache(tenantId, "conta", para.conta) : bloqueadasEmCache(tenantId, "empresa", para.empresa);
}

/** A tela está bloqueada para este cliente (a conta do portal) ou esta empresa? Sem `para`, pela regra do escritório. */
export async function telaBloqueadaNoPortal(tenantId: string, href: string, para?: ParaQuem): Promise<boolean> {
  return (await telasBloqueadasDoPortal(tenantId, para)).has(href);
}

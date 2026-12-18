// Os atalhos do início dos Arquivos (18/12/2026, MEL-1477, H1) — a leitura e a
// gravação nas preferências da pessoa, e a conferência do acesso. A regra pura
// está em ./atalhos.ts.
//
// O que fica guardado é só o id. A cada leitura, a pasta passa pela régua de
// abrir a pasta (o caminho existe, nada dele está na lixeira e cada lista de
// setores tem um setor da pessoa): a que ela deixou de ver some da faixa sem
// apagar nada, e volta se o acesso voltar.

import { getPrisma } from "@/lib/prisma";
import type { AuthContext } from "@/lib/auth/context";
import { nomeExibicao } from "@/lib/companyName";
import { CHAVES_DE_PREFERENCIA, gravarPreferencia, lerPreferencia } from "@/lib/preferencias/servidor";
import { caminhoDaPasta, CHAVE_ENVIADOS, equipeAlcancaCaminho, mapaDePastas } from "./regras";
import { pastasDoEscopo } from "./servidor";
import { ROTULO_DAS_INTERNAS, enderecoDaPasta } from "./tela";
import { alternarFixada, lerFixadas, lerRecentes, registrarRecente, type AtalhoNaTela, type Fixada } from "./atalhos";

/** As pastas pedidas que a pessoa vê, cada uma com o caminho e a dona. */
async function pastasQueVe(ctx: AuthContext, ids: readonly string[]) {
  if (ids.length === 0) return new Map<string, { titulo: string; companyId: string | null; enviados: boolean }>();
  const achadas = await getPrisma().driveFolder.findMany({
    where: { tenantId: ctx.tenantId, id: { in: [...ids] }, deletedAt: null },
    select: { id: true, companyId: true },
  });
  const escopos = [...new Set(achadas.map((a) => a.companyId))];
  const mapas = new Map(await Promise.all(escopos.map(async (c) => [c, mapaDePastas(await pastasDoEscopo(ctx.tenantId, c))] as const)));
  const saida = new Map<string, { titulo: string; companyId: string | null; enviados: boolean }>();
  for (const a of achadas) {
    const caminho = caminhoDaPasta(a.id, mapas.get(a.companyId)!);
    if (!caminho || !equipeAlcancaCaminho(ctx, caminho)) continue;
    saida.set(a.id, { titulo: caminho.map((p) => p.name).join(" › "), companyId: a.companyId, enviados: caminho.at(-1)!.systemKey === CHAVE_ENVIADOS });
  }
  return saida;
}

const hrefDaPasta = (companyId: string | null, id: string) => enderecoDaPasta(companyId ? `/arquivos/empresa/${companyId}` : "/arquivos/internas", id);

/**
 * As duas faixas do início dos Arquivos, prontas para a tela: as fixadas, na
 * ordem em que a pessoa fixou, e as abertas por ela, a mais recente primeiro
 * (sem as que já estão nas fixadas). Só o que a pessoa ainda vê.
 */
export async function atalhosDosArquivos(ctx: AuthContext): Promise<{ fixadas: AtalhoNaTela[]; recentes: AtalhoNaTela[] }> {
  const [fixadas, recentes] = await Promise.all([
    lerPreferencia(ctx, CHAVES_DE_PREFERENCIA.fixadasDosArquivos).then(lerFixadas),
    lerPreferencia(ctx, CHAVES_DE_PREFERENCIA.recentesDosArquivos).then(lerRecentes),
  ]);
  if (fixadas.length + recentes.length === 0) return { fixadas: [], recentes: [] };
  const idsDePastas = [...fixadas.filter((f) => f.tipo === "pasta").map((f) => f.id), ...recentes.map((r) => r.id)];
  const pastas = await pastasQueVe(ctx, idsDePastas);
  const idsDeEmpresas = [...new Set([...fixadas.filter((f) => f.tipo === "empresa").map((f) => f.id), ...[...pastas.values()].flatMap((p) => (p.companyId ? [p.companyId] : []))])];
  const empresas = idsDeEmpresas.length
    ? await getPrisma().company.findMany({ where: { tenantId: ctx.tenantId, id: { in: idsDeEmpresas } }, select: { id: true, name: true, displayName: true } })
    : [];
  const nome = new Map(empresas.map((e) => [e.id, nomeExibicao(e)]));

  const daPasta = (id: string, em: string | null): AtalhoNaTela | null => {
    const p = pastas.get(id);
    if (!p || (p.companyId && !nome.has(p.companyId))) return null;
    return { tipo: "pasta", id, titulo: p.titulo, onde: p.companyId ? nome.get(p.companyId)! : ROTULO_DAS_INTERNAS, href: hrefDaPasta(p.companyId, id), enviados: p.enviados, em };
  };
  const naFaixa = fixadas.flatMap((f): AtalhoNaTela[] => {
    if (f.tipo === "pasta") return [daPasta(f.id, null)].filter((x): x is AtalhoNaTela => x !== null);
    const n = nome.get(f.id);
    return n ? [{ tipo: "empresa", id: f.id, titulo: n, onde: "Empresa", href: `/arquivos/empresa/${f.id}`, enviados: false, em: null }] : [];
  });
  const fixadasIds = new Set(fixadas.filter((f) => f.tipo === "pasta").map((f) => f.id));
  return {
    fixadas: naFaixa,
    recentes: recentes.filter((r) => !fixadasIds.has(r.id)).flatMap((r) => [daPasta(r.id, r.em)].filter((x): x is AtalhoNaTela => x !== null)),
  };
}

/** O que a pessoa fixou, para o "Fixar" e o "Desafixar" dos menus. */
export async function fixadasDaPessoa(ctx: AuthContext): Promise<Fixada[]> {
  return lerFixadas(await lerPreferencia(ctx, CHAVES_DE_PREFERENCIA.fixadasDosArquivos));
}

/** Fixa ou desafixa (já conferido por quem chama). `cheia`: já há o máximo. */
export async function gravarFixada(ctx: AuthContext, item: Fixada, fixar: boolean): Promise<{ ok: boolean; cheia: boolean }> {
  const { lista, cheia } = alternarFixada(await fixadasDaPessoa(ctx), item, fixar);
  if (cheia) return { ok: false, cheia };
  return { ok: await gravarPreferencia(ctx, CHAVES_DE_PREFERENCIA.fixadasDosArquivos, lista), cheia: false };
}

/** A pasta que a pessoa acabou de abrir vai para o topo das "Abertas por você". Erro não derruba a tela. */
export async function registrarAbertura(ctx: AuthContext, pastaId: string, agora = new Date()): Promise<void> {
  const lista = lerRecentes(await lerPreferencia(ctx, CHAVES_DE_PREFERENCIA.recentesDosArquivos));
  const nova = registrarRecente(lista, pastaId, agora);
  if (nova) await gravarPreferencia(ctx, CHAVES_DE_PREFERENCIA.recentesDosArquivos, nova);
}

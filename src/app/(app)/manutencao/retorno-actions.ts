"use server";

import { getAuthContext } from "@/lib/auth/context";
import { getPrisma } from "@/lib/prisma";
import { getModuleDef } from "@/lib/module-catalog";
import { setoresDoModulo } from "@/lib/modules";
import { ROLE_LABELS } from "@/lib/roles";
import { lerTelasEmManutencao } from "@/lib/manutencao/leitura";
import { modoQueVale, telaDoCaminho } from "@/lib/manutencao/regras";
import {
  IMAGEM_MAXIMA_DO_RETORNO_MB,
  TEXTO_MAXIMO_DO_RETORNO,
  TIPOS_DE_RETORNO,
  descricaoDoRetorno,
  idCurtoDoEndereco,
  lerEnderecoDoRetorno,
  lerTipoDeRetorno,
  tituloDoRetorno,
} from "@/lib/manutencao/retorno";
import { MODULO_TECH_INTERNO } from "@/lib/tech-interno/regras";
import { salvarItem, type AtorTech } from "@/lib/tech-interno/servidor";
import { anexarArquivo } from "@/lib/tech-interno/anexos";
import { repositorioDoConnect } from "@/lib/tech-interno/conferenciaDaEntregaServidor";
import type { AuthContext } from "@/lib/auth/context";

// O "Contar o que achou" da faixa de tela em teste (04/12/2026, FUN-1038): o
// retorno vira um item do Controle interno — Pendente, Média, sem responsável,
// no sistema Connect —, com a imagem da tela anexada, quando a pessoa manda.
//
// Quem manda é qualquer pessoa que abre a tela, e quase ninguém é da Tech. O
// item nasce pela mesma camada que as telas, a API e o MCP usam (`salvarItem`
// e `anexarArquivo`), com a pessoa como autora no histórico e na Auditoria. Só
// a porta muda: a ação entra no Controle interno como alguém do setor dele, no
// nível de criar item, e só para isto — o que vai no item (tipo, situação,
// prioridade, sistema, sem responsável) é decidido aqui, não por quem manda. E
// só se a tela estiver em teste agora: fora disso, a ação recusa.

export type RespostaDoRetorno = { ok: true; idCurto: string; aviso?: string } | { error: string };

const IMAGEM = /\.(png|jpe?g|webp)$/i;

/**
 * O sistema Connect no cadastro do Orquestrador: o site ativo com o
 * repositório do Connect (o mesmo do "Conferir"), ou, sem repositório
 * cadastrado, o site ativo chamado "Connect". Sem nenhum, o item fica sem
 * sistema — a Tech completa.
 */
async function sistemaDoConnect(tenantId: string): Promise<string | null> {
  const db = getPrisma();
  const pelos = await db.opsSite.findMany({
    where: { tenantId, isActive: true, OR: [{ repository: repositorioDoConnect() }, { name: "Connect" }] },
    select: { id: true, repository: true },
    orderBy: { createdAt: "asc" },
  });
  const site = pelos.find((s) => s.repository === repositorioDoConnect()) ?? pelos[0];
  return site ? `site:${site.id}` : null;
}

/** Os setores de quem manda, pelo nome; sem setor, o papel ("Administrador"). */
async function setoresDeQuemManda(ctx: AuthContext): Promise<string[]> {
  if (!ctx.sectors.length) return [ROLE_LABELS[ctx.role] ?? ctx.role];
  const setores = await getPrisma().sector.findMany({
    where: { tenantId: ctx.tenantId, code: { in: ctx.sectors } },
    select: { code: true, label: true },
    orderBy: { order: "asc" },
  });
  return ctx.sectors.map((c) => setores.find((s) => s.code === c)?.label ?? c);
}

export async function mandarRetornoDaTela(form: FormData): Promise<RespostaDoRetorno> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !ctx.userId) return { error: "Entre de novo no Connect para mandar." };

  const tipo = lerTipoDeRetorno(form.get("tipo"));
  if (!tipo) return { error: "Escolha se algo deu errado ou se é uma sugestão." };
  const texto = String(form.get("texto") ?? "").trim();
  if (!texto) return { error: "Conte o que aconteceu." };
  if (texto.length > TEXTO_MAXIMO_DO_RETORNO) return { error: `O texto cabe em ${TEXTO_MAXIMO_DO_RETORNO} caracteres.` };

  const lido = lerEnderecoDoRetorno(form.get("endereco"));
  const tela = lido ? telaDoCaminho(lido.caminho) : null;
  const def = tela ? getModuleDef(tela) : undefined;
  if (!lido || !tela || !def) return { error: "Não deu para saber de que tela é o retorno. Recarregue a página e tente de novo." };

  const agora = new Date();
  const { telas } = await lerTelasEmManutencao(ctx.tenantId);
  const manutencao = telas.find((t) => t.moduleCode === tela);
  if (!manutencao || modoQueVale(manutencao, agora) !== "teste") {
    return { error: "Esta tela não está mais em teste. Para contar um problema, abra um chamado." };
  }

  const arquivo = form.get("imagem");
  const imagem = arquivo instanceof File && arquivo.size > 0 ? arquivo : null;
  if (imagem && !IMAGEM.test(imagem.name)) return { error: "A imagem precisa ser PNG, JPG ou WEBP." };
  if (imagem && imagem.size > IMAGEM_MAXIMA_DO_RETORNO_MB * 1024 * 1024) return { error: `A imagem passa de ${IMAGEM_MAXIMA_DO_RETORNO_MB} MB.` };

  const db = getPrisma();
  const [pessoa, setores, setoresDoControle, sistema] = await Promise.all([
    db.user.findFirst({ where: { id: ctx.userId, tenantId: ctx.tenantId, active: true }, select: { name: true } }),
    setoresDeQuemManda(ctx),
    setoresDoModulo(ctx.tenantId, MODULO_TECH_INTERNO),
    sistemaDoConnect(ctx.tenantId),
  ]);
  if (!pessoa) return { error: "Entre de novo no Connect para mandar." };
  if (!setoresDoControle?.length) return { error: "O Controle interno da Tech está desligado neste escritório." };

  // A porta do Controle interno só para esta criação (ver o topo do arquivo).
  const ator: AtorTech = { ...ctx, role: "SECTOR_USER", sectors: setoresDoControle };
  const r = await salvarItem(ator, {
    title: tituloDoRetorno({ tela: def.label, texto }),
    description: descricaoDoRetorno({
      tipo,
      texto,
      tela: def.label,
      endereco: lido.endereco,
      quem: { nome: pessoa.name, setores },
      quando: agora,
      aviso: manutencao.motivo,
    }),
    type: TIPOS_DE_RETORNO[tipo].tipo,
    priority: 1,
    status: "PENDING",
    systemMode: sistema ? "EXISTING" : "NONE",
    systemKey: sistema,
    assigneeId: null,
  });
  if ("error" in r) return { error: r.error };
  const idCurto = idCurtoDoEndereco(r.endereco);

  if (!imagem) return { ok: true, idCurto };
  try {
    const anexo = await anexarArquivo(ator, r.id, imagem);
    if (anexo.ok) return { ok: true, idCurto };
    return { ok: true, idCurto, aviso: `A imagem não foi junto: ${anexo.erro}` };
  } catch (err) {
    console.error("[manutencao] imagem do retorno", err instanceof Error ? err.message : "falha");
    return { ok: true, idCurto, aviso: "A imagem não foi junto. O texto chegou." };
  }
}

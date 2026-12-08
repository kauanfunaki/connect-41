// Os atendimentos do WhatsApp do escritório de uma empresa ou pessoa, para a
// aba Conversas das fichas (02/12/2026, MIG-967). A aba lia as conversas do
// Chatwoot; agora lê o Atendimento próprio, pelo contato ligado ao cadastro.

import type { AuthContext } from "@/lib/auth/context";
import { getPrisma } from "@/lib/prisma";
import { getSectorMaps } from "@/lib/sectors";
import { configDoAtendimento } from "./contexto";
import { podeVerCiclo } from "./acesso";
import { ROTULO_DA_SITUACAO, previa, type Situacao } from "./regras";
import { nomesDosContatos, telefoneLegivel } from "./dados";

export type AtendimentoDoCadastro = {
  id: string;
  abertoEm: Date;
  situacao: Situacao;
  situacaoRotulo: string;
  setor: string | null;
  /** A cor do setor, para a marca na lista (Notion 07/12/2026, ponto 28). */
  setorCor: string | null;
  /** Quem escreveu: a pessoa ligada ao contato, o nome anotado ou o do WhatsApp, ou o telefone. */
  contato: string;
  /** O começo da última mensagem trocada com o cliente (sem as notas internas). */
  previa: string;
  atendente: string | null;
  desfecho: string | null;
};

const MAXIMO = 20;

/**
 * Os últimos atendimentos dos contatos ligados ao cadastro — na empresa, também
 * os das pessoas que trabalham nela, como era com o Chatwoot. Só os que a
 * pessoa pode abrir no Atendimento: a linha leva para a conversa lá. Com o
 * Atendimento desligado, nenhuma tabela dele é lida.
 */
export async function atendimentosDoCadastro(
  ctx: AuthContext,
  alvo: { companyId: string } | { personId: string }
): Promise<AtendimentoDoCadastro[]> {
  const cfg = await configDoAtendimento(ctx.tenantId);
  if (!cfg.enabled) return [];
  const prisma = getPrisma();

  const pessoas =
    "companyId" in alvo
      ? (await prisma.person.findMany({ where: { tenantId: ctx.tenantId, currentCompanyId: alvo.companyId }, select: { id: true } })).map((p) => p.id)
      : [alvo.personId];
  const contatos = await prisma.atendimentoContato.findMany({
    where: {
      tenantId: ctx.tenantId,
      OR: [...("companyId" in alvo ? [{ companyId: alvo.companyId }] : []), ...(pessoas.length ? [{ personId: { in: pessoas } }] : [])],
    },
    select: { id: true },
  });
  if (contatos.length === 0) return [];

  const ciclos = await prisma.atendimentoCiclo.findMany({
    where: { tenantId: ctx.tenantId, conversa: { contatoId: { in: contatos.map((c) => c.id) } } },
    orderBy: { abertoEm: "desc" },
    take: MAXIMO,
    select: {
      id: true,
      situacao: true,
      sectorCode: true,
      assignedToId: true,
      encerradoPorId: true,
      abertoEm: true,
      desfechoTexto: true,
      conversa: { select: { contato: { select: { waPhone: true, nomeNoWhatsapp: true, nome: true, companyId: true, personId: true } } } },
    },
  });
  const visiveis = ciclos.filter((c) => podeVerCiclo(ctx, cfg, { sectorCode: c.sectorCode, assignedToId: c.assignedToId, situacao: c.situacao as Situacao }));
  if (visiveis.length === 0) return [];

  const ids = [...new Set(visiveis.map((c) => c.assignedToId ?? c.encerradoPorId).filter((x): x is string => !!x))];
  // A última mensagem de cada atendimento, para a prévia (uma leitura, como a caixa do Atendimento).
  const [usuarios, setores, ultimas, nomeDe] = await Promise.all([
    ids.length ? prisma.user.findMany({ where: { tenantId: ctx.tenantId, id: { in: ids } }, select: { id: true, name: true } }) : Promise.resolve([]),
    getSectorMaps(ctx.tenantId),
    prisma.atendimentoMensagem.findMany({
      where: { cicloId: { in: visiveis.map((c) => c.id) }, interna: false },
      orderBy: { createdAt: "desc" },
      distinct: ["cicloId"],
      select: { cicloId: true, body: true, midiaNome: true },
    }),
    nomesDosContatos(ctx.tenantId, visiveis.map((c) => c.conversa.contato)),
  ]);
  const usuarioDe = new Map(usuarios.map((u) => [u.id, u.name]));
  const ultimaDe = new Map(ultimas.map((m) => [m.cicloId, m]));

  return visiveis.map((c) => {
    const situacao = c.situacao as Situacao;
    const quem = c.assignedToId ?? c.encerradoPorId;
    const n = nomeDe(c.conversa.contato);
    const ultima = ultimaDe.get(c.id);
    return {
      id: c.id,
      abertoEm: c.abertoEm,
      situacao,
      situacaoRotulo: ROTULO_DA_SITUACAO[situacao],
      setor: c.sectorCode ? (setores.labels[c.sectorCode] ?? c.sectorCode) : null,
      setorCor: c.sectorCode ? (setores.colors[c.sectorCode] ?? null) : null,
      // Na ficha da empresa o nome dela se repetiria em toda linha: vale quem falou.
      contato: n.pessoa ?? c.conversa.contato.nome ?? c.conversa.contato.nomeNoWhatsapp ?? telefoneLegivel(c.conversa.contato.waPhone),
      previa: ultima ? previa(ultima.body || ultima.midiaNome || "") : "",
      atendente: quem ? (usuarioDe.get(quem) ?? null) : null,
      desfecho: c.desfechoTexto,
    };
  });
}

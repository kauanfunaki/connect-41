import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { AuthContext } from "@/lib/auth/context";
import type { ConfigDeAcesso } from "@/lib/chamados/acesso";
import { permissoesDaTela } from "@/lib/chamados/permissoesDaTela";
import { STATUS } from "@/lib/chamados/regras";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));
vi.mock("@/app/(app)/chamados/actions", () => ({ mudar: vi.fn(), responder: vi.fn() }));
vi.mock("@/app/(app)/chamados/triagem-actions", () => ({ situacaoDaTriagem: vi.fn() }));
vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ success: () => {}, error: () => {} }) }));

import { DetalheDoChamado } from "./DetalheDoChamado";

beforeAll(() => vi.stubGlobal("React", React));
afterAll(() => vi.unstubAllGlobals());

// BUG-726 (17/11/2026): quem é só do Societário abria o chamado e caía em "Algo
// deu errado nesta página". A tela é montada aqui com as permissões que a página
// calcula (`permissoesDaTela`) para o AuthContext dessa pessoa, e com o chamado
// como o `detalhe` devolve para quem não vê o que é interno: sem checklist, sem
// as mensagens, os arquivos e os eventos da equipe.
type Props = React.ComponentProps<typeof DetalheDoChamado>;
type Chamado = Props["chamado"];
const quando = new Date("2026-12-01T13:00:00.000Z"), depois = new Date("2026-12-01T15:00:00.000Z");
const ANA = "u-ana", BEATRIZ = "u-beatriz", COORDENADORA = "u-coordenadora", ATENDENTE = "u-atendente";
const societario = (userId: string, role: AuthContext["role"] = "SECTOR_USER"): AuthContext => ({ userId, tenantId: "tn", homeTenantId: "tn", role, sectors: ["societario"], activeSector: "societario", subscriptionReadOnly: false, canSelfRegularizeSubscription: false });
const config = (quemVe: "QUEM_ABRIU" | "SETOR" = "QUEM_ABRIU"): ConfigDeAcesso => ({ enabled: true, sectorCode: "tech", sectorCodes: ["tech", "controladoria"], regra: { quemAbre: "TODOS", quemVe } });

const evento = (id: string, type: string, data: unknown, actorId: string | null = ATENDENTE) => ({ id, tenantId: "tn", ticketId: "t1", type, actorId, data, internal: false, createdAt: depois });
const TRIAGEM = { existente: { ref: "robo:1", tipo: "robo", nome: "Robô de minutas", responsavel: "Carlos Souza", endereco: null, noOps: "/ops/robo-1", detalhe: null, match: "similar", reason: "Gera minutas." }, categoria: null, semCategoria: "contexto", justificativa: "Faltou o tipo de alteração." };
/** O chamado completo, como a pessoa de fora do setor que atende o recebe. */
function chamado(status: string, extra: Partial<Record<string, unknown>> = {}): Chamado {
  return {
    id: "t1", tenantId: "tn", number: 45, draftId: "d1", title: "Alteração contratual", description: "Preciso da minuta da alteração.", categoryId: "c1",
    requesterSectorCode: "societario", handlingSectorCode: "tech", createdById: ANA, status, priority: "ALTA",
    requestData: { cnpj: "00.000.000/0001-00" }, tags: ["contrato"], approverIds: [], approvalRequired: status === "AGUARDANDO_APROVACAO", approvalStatus: status === "AGUARDANDO_APROVACAO" ? "PENDING" : "NOT_REQUIRED",
    queueOrder: status === "NA_FILA" ? 2 : null, version: 3, createdAt: quando, updatedAt: depois, closedAt: ["RESOLVIDO", "CANCELADO"].includes(status) ? depois : null,
    hubTicketId: null, hubTicketUrl: null, hubSentAt: null, hubPending: true, hubAttempts: 1, hubLastError: "Hub fora", testDueAt: status === "EM_TESTE" ? new Date("2026-12-08T02:59:59.000Z") : null,
    testStartedAt: status === "EM_TESTE" ? depois : null, testInstructions: status === "EM_TESTE" ? "Gerar a minuta." : null, testFeedback: null, openingCategoryId: "c1", closingCategoryId: null,
    closingNote: ["RESOLVIDO", "CANCELADO"].includes(status) ? "Minuta enviada." : null, pendingSince: null, finalizedAt: null,
    category: { id: "c1", tenantId: "tn", name: "Contratos", parentId: null },
    assignees: [{ ticketId: "t1", userId: ATENDENTE }, { ticketId: "t1", userId: "u-inativo" }], participants: [{ ticketId: "t1", userId: BEATRIZ }],
    followingSectors: [{ ticketId: "t1", sectorCode: "controladoria", createdAt: quando }],
    cycles: [{ id: "cy1", cycleNumber: 1, openedAt: quando, firstResponseDueAt: depois, resolutionDueAt: new Date("2026-12-03T13:00:00.000Z"), firstResponseAt: depois, resolvedAt: null, pausedAt: null, pausedMinutes: 0, manualDeadline: false }],
    checklist: [],
    comments: [{ id: "m1", authorId: ATENDENTE, body: "Estou olhando.", internal: false, createdAt: depois }, { id: "m2", authorId: "u-inativo", body: "", internal: false, createdAt: depois }],
    attachments: [
      { id: "a1", fileName: "contrato.pdf", mimeType: "application/pdf", sizeBytes: 2048, internal: false, commentId: null, uploadedById: ANA, createdAt: quando },
      { id: "a2", fileName: "minuta.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", sizeBytes: 5_000_000, internal: false, commentId: "m2", uploadedById: "u-inativo", createdAt: depois },
    ],
    events: [
      evento("e1", "created", {}, ANA), evento("e2", "triagem", TRIAGEM, null), evento("e3", "status", { to: "EM_ANDAMENTO" }), evento("e4", "assignees", { userIds: [ATENDENTE] }),
      evento("e5", "participants", { userIds: [BEATRIZ] }), evento("e6", "priority", { priority: "ALTA" }), evento("e7", "setor", { tipo: "continuar", fromLabel: "Controladoria", toLabel: "Tech", motivo: "Segue." }),
      evento("e8", "teste", { acao: "pedido", ate: "2026-12-07" }), evento("e9", "approval", { aprovado: true }), evento("e10", "sla", { tipo: "vencido" }, null), evento("e11", "desconhecido", null),
      evento("e12", "comment", { commentId: "m1" }),
    ],
    approvals: [{ id: "ap1", cycleNumber: 1, status: "APPROVED", decidedById: COORDENADORA, note: "Ok.", origem: "ESCRITORIO" }],
    reopenRequests: status === "RESOLVIDO" ? [{ id: "r1", requestedById: ANA, reason: "Voltou.", status: "PENDING", createdAt: depois, decidedById: null, decidedAt: null, note: null }] : [],
    draft: { id: "d1", review: { status: "sufficient", summary: "Pedido completo.", questions: [], attachments: [], existente: null }, messages: [{ id: "dm1", role: "assistant", body: "Pedido completo.", createdAt: quando }] },
    ...extra,
  } as unknown as Chamado;
}
const USUARIOS: Props["usuarios"] = [ANA, BEATRIZ, COORDENADORA].map(id => ({ id, name: `Pessoa ${id}`, photoUrl: null, atendente: false })).concat({ id: ATENDENTE, name: "Atendente", photoUrl: null, atendente: true });
function tela(ctx: AuthContext, cfg: ConfigDeAcesso, t: Chamado) {
  const permissoes = permissoesDaTela(ctx, cfg, { ...t, approverIds: [] }, false);
  return { permissoes, html: renderToStaticMarkup(React.createElement(DetalheDoChamado, {
    chamado: t, eu: ctx.userId, agora: quando.toISOString(), usuarios: USUARIOS, categorias: [{ id: "c1", name: "Contratos", parentId: null, formSchema: [{ key: "cnpj", label: "CNPJ" }] }] as unknown as Props["categorias"],
    setores: [{ code: "societario", label: "Societário" }, { code: "tech", label: "Tech" }, { code: "controladoria", label: "Controladoria" }],
    setoresQueAtendem: cfg.sectorCodes.map(code => ({ code, label: code })), prazosDoTeste: null, permissoes,
  })) };
}

describe("DetalheDoChamado — quem é só do Societário (BUG-726)", () => {
  const pessoas: [string, AuthContext, ConfigDeAcesso][] = [
    ["quem abriu", societario(ANA), config()],
    ["a colega, com \"Todo o setor\" (FUN-1071)", societario(BEATRIZ), config("SETOR")],
    ["a coordenação do setor", societario(COORDENADORA, "SECTOR_ADMIN"), config()],
  ];
  for (const [quem, ctx, cfg] of pessoas) {
    it(`${quem} abre o chamado em qualquer situação, sem o que é interno`, () => {
      for (const status of STATUS) {
        const { html, permissoes } = tela(ctx, cfg, chamado(status));
        expect(permissoes.interno, status).toBe(false);
        expect(html, status).toContain("Alteração contratual");
        expect(html, status).not.toContain("Checklist interno");
        expect(html, status).not.toContain("Conversa da triagem");
      }
    });
  }
  it("o setor que encaminhou para outro continuar vê o que é interno, como a consulta entrega (FUN-709)", () => {
    // A página calculava o `interno` sem os setores que acompanham, e o `detalhe`
    // com eles: quem acompanha recebia o checklist e a triagem, e a tela escondia.
    const controladoria: AuthContext = { ...societario("u-controladoria"), sectors: ["controladoria"], activeSector: "controladoria" };
    const item = { id: "k1", key: "conferir", label: "Conferir o contrato", done: false };
    const { html, permissoes } = tela(controladoria, config(), chamado("EM_ANDAMENTO", { checklist: [item] }));
    expect(permissoes.interno).toBe(true);
    expect(permissoes.operar).toBe(false);
    expect(html).toContain("Checklist interno");
  });
  it("a coordenação responde pelo setor; a colega só acompanha", () => {
    expect(tela(societario(COORDENADORA, "SECTOR_ADMIN"), config(), chamado("ABERTO")).permissoes.responder).toBe(true);
    expect(tela(societario(BEATRIZ), config("SETOR"), chamado("ABERTO")).permissoes.responder).toBe(false);
  });
});

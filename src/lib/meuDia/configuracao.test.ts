import { describe, expect, it } from "vitest";
import { DEFAULT_TASK_WIDGETS, padraoDoSetor, serializeTaskWidgets, TASK_WIDGETS, type TaskWidgetKey } from "@/lib/taskWidgets";
import { blocoDisponivel, blocosDaPessoa, blocosDisponiveis, podeConfigurarOSetor, setoresQueConfigura, type ModulosDoMeuDia } from "./configuracao";

const coordenador = { userId: "c", role: "SECTOR_ADMIN" as const, sectors: ["bpo"] };
const colaborador = { userId: "u", role: "SECTOR_USER" as const, sectors: ["bpo"] };
const admin = { userId: "a", role: "ADMIN" as const, sectors: [] };

// O padrão do setor que ficou é o da Agenda: o do Meu dia saiu em 09/12/2026
// (MEL-1282), com o "Configurar" da equipe.
describe("quem configura o padrão do setor (Agenda)", () => {
  it("Admin e Super Admin: o padrão de qualquer setor", () => {
    expect(podeConfigurarOSetor(admin, "bpo")).toBe(true);
    expect(podeConfigurarOSetor({ role: "SUPER_ADMIN", sectors: [] }, "dp")).toBe(true);
  });

  // 10/11/2026 (pedido do Kauan): o coordenador também define o padrão do setor dele.
  it("o coordenador configura o padrão do setor dele, e só dele", () => {
    expect(podeConfigurarOSetor(coordenador, "bpo")).toBe(true);
    expect(podeConfigurarOSetor(coordenador, "fiscal")).toBe(false);
  });

  it("colaborador e somente leitura não configuram setor", () => {
    expect(podeConfigurarOSetor(colaborador, "bpo")).toBe(false);
    expect(podeConfigurarOSetor({ role: "READONLY", sectors: ["bpo"] }, "bpo")).toBe(false);
  });

  it("os setores do “Padrão do setor”: todos para o admin, os dele para o coordenador", () => {
    const setores = [{ code: "bpo" }, { code: "fiscal" }, { code: "dp" }];
    expect(setoresQueConfigura(admin, setores).map((s) => s.code)).toEqual(["bpo", "fiscal", "dp"]);
    expect(setoresQueConfigura(coordenador, setores).map((s) => s.code)).toEqual(["bpo"]);
    expect(setoresQueConfigura(colaborador, setores)).toEqual([]);
  });
});

// O Meu dia é só da pessoa (09/12/2026, MEL-1282): o que ela arrumou no
// "Personalizar" sobre o padrão do código; sem padrão gravado por setor.
describe("blocosDaPessoa", () => {
  it("a configuração da pessoa vale mais que o padrão", () => {
    expect(blocosDaPessoa(serializeTaskWidgets(["reunioes"]), ["bpo"])).toEqual(["reunioes"]);
  });

  it("sem a dela, o padrão do código — sem reuniões no setor que não usa", () => {
    expect(blocosDaPessoa(null, ["dp"])).toEqual(DEFAULT_TASK_WIDGETS);
    expect(blocosDaPessoa(null, ["dp"], () => padraoDoSetor(false))).not.toContain("reunioes");
    expect(blocosDaPessoa(null, ["dp"], () => padraoDoSetor(true))).toContain("reunioes");
  });

  it("a da pessoa pode ser vazia de propósito", () => {
    expect(blocosDaPessoa(serializeTaskWidgets([]), ["bpo"])).toEqual([]);
  });

  // Pessoa > código, chave a chave: a lista antiga da pessoa só fala das três
  // chaves de antes; as novas seguem o padrão dos setores dela.
  it("o que a configuração da pessoa não conhece segue o padrão", () => {
    const blocos = blocosDaPessoa(JSON.stringify(["reunioes"]), ["fiscal"], () => padraoDoSetor(false));
    expect(blocos).toContain("reunioes");
    expect(blocos).toContain("prazos-semana");
    expect(blocos).not.toContain("transferencias");
  });

  it("o que ela não alcança não aparece, nem se ela ligou", () => {
    const disponiveis = blocosDisponiveis({ role: "SECTOR_USER", sectors: ["fiscal"] }, ligados());
    const semBpo = blocosDaPessoa(null, ["fiscal"], undefined, disponiveis);
    expect(semBpo).toContain("fiscal-guias");
    expect(semBpo).not.toContain("bpo-contas-hoje");
    const ligouOBpo = blocosDaPessoa(serializeTaskWidgets(["bpo-contas-hoje", "agora"]), ["fiscal"], undefined, disponiveis);
    expect(ligouOBpo).toEqual(["agora"]);
  });

  // Antes de 09/12/2026 o cadeado do setor ficava por cima da escolha dela.
  it("sem cadeado: o que ela esconde fica escondido", () => {
    expect(blocosDaPessoa(serializeTaskWidgets([]), ["fiscal"], undefined, ["agora", "fiscal-obrigacoes"])).toEqual([]);
  });
});

// 02/12/2026 (FUN-948): o catálogo por setor, o cadeado e quem alcança cada bloco.
const def = (k: TaskWidgetKey) => TASK_WIDGETS.find((w) => w.key === k)!;
const ligados = (extra: Record<string, { ligado: boolean; setores: string[] }> = {}): ModulosDoMeuDia =>
  new Map(
    Object.entries({
      bpo_contas_pagar: { ligado: true, setores: ["bpo"] },
      bpo_conciliacao: { ligado: true, setores: ["bpo"] },
      bpo_aprovacoes: { ligado: true, setores: ["bpo"] },
      fiscal_autorizacoes: { ligado: true, setores: ["fiscal"] },
      societario_minha_area: { ligado: true, setores: ["societario"] },
      // 2C-2 (02/12/2026)
      // Os blocos do DP pedem as telas do DP único desde 07/12/2026 (MIG-1173, etapa 2).
      dp2_colaboradores: { ligado: true, setores: ["dp"] },
      dp2_ferias: { ligado: true, setores: ["dp"] },
      dp2_rescisoes: { ligado: true, setores: ["dp"] },
      dp2_painel: { ligado: true, setores: ["dp"] },
      dp2_competencia: { ligado: true, setores: ["dp"] },
      contabil_revisao: { ligado: true, setores: ["contabil"] },
      societario_licencas: { ligado: true, setores: ["societario"] },
      societario_certidoes: { ligado: true, setores: ["societario"] },
      recrutamento_vagas: { ligado: true, setores: ["recrutamento"] },
      ...extra,
    })
  );

describe("blocoDisponivel", () => {
  it("o bloco de setor só para quem é do setor", () => {
    const bpo = { role: "SECTOR_USER" as const, sectors: ["bpo"] };
    expect(blocoDisponivel(def("bpo-contas-hoje"), bpo, ligados())).toBe(true);
    expect(blocoDisponivel(def("fiscal-guias"), bpo, ligados())).toBe(false);
    expect(blocoDisponivel(def("fiscal-obrigacoes"), bpo, ligados())).toBe(false);
    expect(blocoDisponivel(def("agora"), bpo, ligados())).toBe(true);
  });

  // As obrigações do ano do Contábil (18/12/2026, FUN-1465): o mesmo bloco das do Fiscal.
  it("as obrigações da semana também para quem é do Contábil", () => {
    expect(blocoDisponivel(def("fiscal-obrigacoes"), { role: "SECTOR_USER", sectors: ["contabil"] }, ligados())).toBe(true);
    expect(blocoDisponivel(def("fiscal-obrigacoes"), { role: "SECTOR_USER", sectors: ["fiscal"] }, ligados())).toBe(true);
    expect(blocoDisponivel(def("fiscal-obrigacoes"), { role: "SECTOR_USER", sectors: ["dp"] }, ligados())).toBe(false);
  });

  // A galeria (07/12/2026, MEL-1185): os blocos da equipe são de quem coordena.
  it("bloco da equipe só para quem tem o Meu time; os pessoais, para todos", () => {
    const colaborador = { role: "SECTOR_USER" as const, sectors: ["contabil"] };
    const coordenador = { role: "SECTOR_ADMIN" as const, sectors: ["contabil"] };
    for (const k of ["equipe-hoje", "carga-por-pessoa", "contabil-transferencias"] as const) {
      expect(blocoDisponivel(def(k), colaborador, ligados()), k).toBe(false);
      expect(blocoDisponivel(def(k), coordenador, ligados()), k).toBe(true);
      expect(blocoDisponivel(def(k), { role: "ADMIN", sectors: [] }, ligados()), k).toBe(true);
    }
    // As transferências a distribuir valem para a coordenação de qualquer setor.
    expect(blocoDisponivel(def("contabil-transferencias"), { role: "SECTOR_ADMIN", sectors: ["fiscal"] }, ligados())).toBe(true);
    for (const k of ["feitos-semana", "solicitacoes-atrasadas", "chamados-abertos", "aniversarios-ausencias"] as const) {
      expect(blocoDisponivel(def(k), colaborador, ligados()), k).toBe(true);
    }
  });

  it("módulo desligado tira o bloco", () => {
    const bpo = { role: "SECTOR_USER" as const, sectors: ["bpo"] };
    expect(blocoDisponivel(def("bpo-conciliacao"), bpo, ligados({ bpo_conciliacao: { ligado: false, setores: ["bpo"] } }))).toBe(false);
  });

  it("o módulo que mudou de setor leva o bloco junto", () => {
    const fin = { role: "SECTOR_USER" as const, sectors: ["financeiro"] };
    expect(blocoDisponivel(def("bpo-contas-hoje"), fin, ligados({ bpo_contas_pagar: { ligado: true, setores: ["financeiro"] } }))).toBe(true);
  });

  it("bloco que pede agir some para o somente leitura", () => {
    expect(blocoDisponivel(def("bpo-contas-hoje"), { role: "READONLY", sectors: [] }, ligados())).toBe(false);
    expect(blocoDisponivel(def("bpo-conciliacao"), { role: "READONLY", sectors: [] }, ligados())).toBe(true);
  });

  it("“No Societário, com você” só para quem age no Societário", () => {
    expect(blocoDisponivel(def("societario"), { role: "SECTOR_USER", sectors: ["fiscal"] }, ligados())).toBe(false);
    expect(blocoDisponivel(def("societario"), { role: "SECTOR_USER", sectors: ["societario"] }, ligados())).toBe(true);
  });

  it("o admin sem setor alcança todos; a pessoa do setor, só os dele", () => {
    expect(blocosDisponiveis({ role: "ADMIN", sectors: [] }, ligados())).toEqual(TASK_WIDGETS.map((w) => w.key));
    const doFiscal = blocosDisponiveis({ role: "SECTOR_USER", sectors: ["fiscal"] }, ligados());
    expect(doFiscal).toContain("fiscal-guias");
    expect(doFiscal).not.toContain("bpo-contas-hoje");
    expect(doFiscal).not.toContain("societario");
  });
});

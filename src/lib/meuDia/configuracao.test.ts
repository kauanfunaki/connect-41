import { describe, expect, it } from "vitest";
import { DEFAULT_TASK_WIDGETS, padraoDoSetor, serializeTaskWidgets, TASK_WIDGETS, type TaskWidgetKey } from "@/lib/taskWidgets";
import {
  blocoDisponivel,
  blocosDaPessoa,
  blocosDisponiveis,
  blocosDisponiveisNoSetor,
  blocosDoSetor,
  fixosDaPessoa,
  podeConfigurarAPessoa,
  podeConfigurarOSetor,
  setoresQueConfigura,
  type ModulosDoMeuDia,
} from "./configuracao";

const coordenador = { userId: "c", role: "SECTOR_ADMIN" as const, sectors: ["bpo"] };
const colaborador = { userId: "u", role: "SECTOR_USER" as const, sectors: ["bpo"] };
const admin = { userId: "a", role: "ADMIN" as const, sectors: [] };

describe("quem configura o Meu dia", () => {
  it("cada um o seu", () => {
    expect(podeConfigurarAPessoa(colaborador, { id: "u", role: "SECTOR_USER", sectors: ["bpo"] })).toBe(true);
  });

  it("o coordenador, o dos colaboradores dos setores dele — não o de outro coordenador nem o de outro setor", () => {
    expect(podeConfigurarAPessoa(coordenador, { id: "u", role: "SECTOR_USER", sectors: ["bpo", "fiscal"] })).toBe(true);
    expect(podeConfigurarAPessoa(coordenador, { id: "x", role: "SECTOR_USER", sectors: ["dp"] })).toBe(false);
    expect(podeConfigurarAPessoa(coordenador, { id: "y", role: "SECTOR_ADMIN", sectors: ["bpo"] })).toBe(false);
  });

  it("o colaborador não mexe no dos outros", () => {
    expect(podeConfigurarAPessoa(colaborador, { id: "z", role: "SECTOR_USER", sectors: ["bpo"] })).toBe(false);
  });

  it("Admin e Super Admin: qualquer pessoa e o padrão de qualquer setor", () => {
    expect(podeConfigurarAPessoa(admin, { id: "y", role: "SECTOR_ADMIN", sectors: ["dp"] })).toBe(true);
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

describe("blocosDoSetor", () => {
  it("sem configuração, o padrão do código — sem reuniões no setor que não usa", () => {
    expect(blocosDoSetor(null, true)).toEqual(DEFAULT_TASK_WIDGETS);
    expect(blocosDoSetor(null, false)).not.toContain("reunioes");
  });

  it("a configuração gravada vale mais que o código", () => {
    expect(blocosDoSetor(serializeTaskWidgets(["reunioes"]), false)).toEqual(["reunioes"]);
  });

  it("a lista antiga do setor decide as três chaves de antes; as novas vêm do código", () => {
    const blocos = blocosDoSetor(JSON.stringify(["cards-kanban"]), true);
    expect(blocos).toContain("cards-kanban");
    expect(blocos).not.toContain("transferencias");
    expect(blocos).not.toContain("reunioes");
    expect(blocos).toContain("prazos-semana");
  });
});

describe("blocosDaPessoa", () => {
  const porSetor = { bpo: ["cards-kanban" as const] };

  it("a configuração da pessoa vale mais que a do setor", () => {
    expect(blocosDaPessoa(serializeTaskWidgets(["reunioes"]), ["bpo"], porSetor)).toEqual(["reunioes"]);
  });

  it("sem a dela, a do setor; sem setor configurado, o padrão do código", () => {
    expect(blocosDaPessoa(null, ["bpo"], porSetor)).toEqual(["cards-kanban"]);
    expect(blocosDaPessoa(null, ["dp"], porSetor)).toEqual(DEFAULT_TASK_WIDGETS);
    expect(blocosDaPessoa(null, ["dp"], porSetor, () => padraoDoSetor(false))).not.toContain("reunioes");
  });

  it("a da pessoa pode ser vazia de propósito", () => {
    expect(blocosDaPessoa(serializeTaskWidgets([]), ["bpo"], porSetor)).toEqual([]);
  });

  // Pessoa > setor > código, chave a chave: a lista antiga da pessoa só fala
  // das três chaves de antes; as novas seguem o setor dela.
  it("o que a configuração da pessoa não conhece segue o setor", () => {
    const doSetor = { fiscal: padraoDoSetor(false).filter((k) => k !== "societario") };
    const blocos = blocosDaPessoa(JSON.stringify(["reunioes"]), ["fiscal"], doSetor);
    expect(blocos).toContain("reunioes");
    expect(blocos).toContain("prazos-semana");
    expect(blocos).not.toContain("societario");
    expect(blocos).not.toContain("transferencias");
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

  it("o admin sem setor alcança todos; o padrão do setor vê como uma pessoa do setor", () => {
    expect(blocosDisponiveis({ role: "ADMIN", sectors: [] }, ligados())).toEqual(TASK_WIDGETS.map((w) => w.key));
    const doFiscal = blocosDisponiveisNoSetor("fiscal", ligados());
    expect(doFiscal).toContain("fiscal-guias");
    expect(doFiscal).not.toContain("bpo-contas-hoje");
    expect(doFiscal).not.toContain("societario");
  });
});

describe("o cadeado do padrão do setor", () => {
  it("o fixo de um setor vale para todos os setores da pessoa somados", () => {
    expect(fixosDaPessoa(["bpo", "fiscal"], { bpo: ["agora"], fiscal: ["fiscal-obrigacoes"] })).toEqual(["agora", "fiscal-obrigacoes"]);
    expect(fixosDaPessoa(["dp"], { bpo: ["agora"] })).toEqual([]);
  });

  it("a pessoa não desliga o fixo, e o que ela não alcança não aparece", () => {
    const desligouTudo = serializeTaskWidgets([]);
    expect(blocosDaPessoa(desligouTudo, ["fiscal"], {}, undefined, { fixos: ["fiscal-obrigacoes"] })).toEqual(["fiscal-obrigacoes"]);
    const semBpo = blocosDaPessoa(null, ["fiscal"], {}, undefined, { disponiveis: blocosDisponiveisNoSetor("fiscal", ligados()) });
    expect(semBpo).toContain("fiscal-guias");
    expect(semBpo).not.toContain("bpo-contas-hoje");
  });

  it("o padrão do setor lê os próprios fixos como visíveis", () => {
    const gravado = serializeTaskWidgets([], { fixos: ["agora"] });
    expect(blocosDoSetor(gravado, true)).toEqual(["agora"]);
  });
});

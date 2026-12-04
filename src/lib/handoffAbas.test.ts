import { describe, expect, it } from "vitest";
import type { HandoffPriority, HandoffSectorStatus } from "@/generated/prisma/enums";
import {
  abaDaVisao,
  abasVisiveis,
  digitosDaBusca,
  lerVisao,
  quemVeAsTransferencias,
  recortePadrao,
  recortesVisiveis,
  rotuloDaAba,
  rotuloDoRecorte,
  setoresADistribuir,
  setoresDaCaixa,
  whereDaBusca,
  whereDaVisao,
  whereDosFiltros,
  type QuemVeAsTransferencias,
  type RecorteDaTransferencia,
} from "./handoffAbas";

// Um avaliador mínimo do filtro do Prisma, só com o que as abas usam — como o
// de `handoffs.test.ts`. Chave que ele não conhece falha o teste, para o filtro
// não crescer sem o avaliador acompanhar. `every` em relação vazia é verdadeiro,
// como no banco.
type Setor = { sectorCode: string; status: HandoffSectorStatus; assignees: string[] };
type Transferencia = {
  requestedBy: string;
  fromSector: string;
  priority: HandoffPriority;
  subject: string | null;
  entityType: "COMPANY" | "PERSON";
  entityId: string;
  sectors: Setor[];
};
type Filtro = Record<string, unknown>;

function casaValor(valor: string, filtro: unknown): boolean {
  if (typeof filtro === "string") return valor === filtro;
  const f = filtro as { in?: string[]; not?: string; contains?: string };
  const chaves = Object.keys(f);
  if (chaves.some((k) => !["in", "not", "contains"].includes(k))) throw new Error(`operador não suportado: ${chaves.join(",")}`);
  if (f.in !== undefined && !f.in.includes(valor)) return false;
  if (f.not !== undefined && valor === f.not) return false;
  if (f.contains !== undefined && !valor.toLowerCase().includes(f.contains.toLowerCase())) return false;
  return true;
}

function casaSetor(s: Setor, filtro: Filtro): boolean {
  return Object.entries(filtro).every(([chave, valor]) => {
    if (chave === "sectorCode") return casaValor(s.sectorCode, valor);
    if (chave === "status") return casaValor(s.status, valor);
    if (chave === "assignees") {
      const { some, none, ...resto } = valor as { some?: { userId: unknown }; none?: Record<string, never> };
      if (Object.keys(resto).length > 0 || (!some && !none)) throw new Error("filtro de responsável não suportado");
      if (none) {
        if (Object.keys(none).length > 0) throw new Error("none com condição não suportado");
        return s.assignees.length === 0;
      }
      return s.assignees.some((u) => casaValor(u, some!.userId));
    }
    throw new Error(`chave de setor não suportada: ${chave}`);
  });
}

function casa(t: Transferencia, filtro: Filtro): boolean {
  return Object.entries(filtro).every(([chave, valor]) => {
    if (chave === "AND") return (valor as Filtro[]).every((f) => casa(t, f));
    if (chave === "OR") return (valor as Filtro[]).some((f) => casa(t, f));
    if (chave === "sectors") {
      return Object.entries(valor as Filtro).every(([op, sub]) => {
        if (op === "some") return t.sectors.some((s) => casaSetor(s, sub as Filtro));
        if (op === "every") return t.sectors.every((s) => casaSetor(s, sub as Filtro));
        throw new Error(`operador não suportado: ${op}`);
      });
    }
    if (chave === "subject") return t.subject !== null && casaValor(t.subject, valor);
    if (chave === "requestedBy" || chave === "fromSector" || chave === "priority" || chave === "entityType" || chave === "entityId") {
      return casaValor(t[chave], valor);
    }
    throw new Error(`chave não suportada: ${chave}`);
  });
}

const EU = "u-eu";
const OUTRA = "u-outra";

function t(parcial: Partial<Transferencia> & { sectors: Setor[] }): Transferencia {
  return { requestedBy: OUTRA, fromSector: "comercial", priority: "MEDIUM", subject: null, entityType: "COMPANY", entityId: "c1", ...parcial };
}
const setor = (sectorCode: string, status: HandoffSectorStatus, assignees: string[] = []): Setor => ({ sectorCode, status, assignees });

// Um acervo pequeno que cobre os casos de cada aba.
const ACERVO: Record<string, Transferencia> = {
  paraOFiscalNova: t({ sectors: [setor("fiscal", "NEW")] }),
  paraOFiscalResolvendo: t({ sectors: [setor("fiscal", "IN_PROGRESS", [OUTRA]), setor("contabil", "NEW")] }),
  fiscalJaFinalizou: t({ sectors: [setor("fiscal", "DONE"), setor("contabil", "IN_PROGRESS")] }),
  soContabil: t({ sectors: [setor("contabil", "NEW")] }),
  comigoNoContabil: t({ sectors: [setor("contabil", "IN_PROGRESS", [EU])] }),
  comigoJaFinalizado: t({ sectors: [setor("contabil", "DONE", [EU]), setor("dp", "NEW")] }),
  pedidaPorMim: t({ requestedBy: EU, fromSector: "dp", sectors: [setor("contabil", "NEW")] }),
  pedidaPeloFiscal: t({ fromSector: "fiscal", sectors: [setor("dp", "IN_PROGRESS")] }),
  pedidaPorMimFinalizada: t({ requestedBy: EU, sectors: [setor("contabil", "DONE"), setor("dp", "DONE")] }),
  finalizadaDoFiscal: t({ sectors: [setor("fiscal", "DONE")] }),
  // Devolvidas (10/11/2026): a parte está com quem pediu.
  fiscalDevolveu: t({ sectors: [setor("fiscal", "RETURNED", [EU])] }),
  fiscalDevolveuAMim: t({ requestedBy: EU, fromSector: "dp", sectors: [setor("fiscal", "RETURNED"), setor("contabil", "DONE")] }),
};

// O recorte da aba "Em aberto", ou "finalizadas" para a aba Finalizadas (melhoria-958).
function quaisCasam(o: RecorteDaTransferencia | "finalizadas", quem: QuemVeAsTransferencias): string[] {
  const visao = o === "finalizadas" ? ({ aba: "finalizadas", recorte: null } as const) : ({ aba: "aberto", recorte: o } as const);
  const filtro = whereDaVisao(visao, quem) as Filtro;
  return Object.entries(ACERVO)
    .filter(([, x]) => casa(x, filtro))
    .map(([nome]) => nome)
    .sort();
}

const DO_FISCAL: QuemVeAsTransferencias = { userId: EU, setores: ["fiscal"], setorAtivo: null, visaoGeral: false };
const DE_DOIS_SETORES: QuemVeAsTransferencias = { userId: EU, setores: ["fiscal", "contabil"], setorAtivo: null, visaoGeral: false };
const ADMIN_EM_TODOS: QuemVeAsTransferencias = { userId: EU, setores: [], setorAtivo: null, visaoGeral: true };

describe("recorte Para o meu setor", () => {
  it("é o que chegou para o setor da pessoa e ele ainda não finalizou", () => {
    expect(quaisCasam("setor", DO_FISCAL)).toEqual(["paraOFiscalNova", "paraOFiscalResolvendo"]);
  });

  it("com dois setores e nenhum ativo, olha os dois", () => {
    expect(quaisCasam("setor", DE_DOIS_SETORES)).toEqual(
      ["comigoNoContabil", "fiscalJaFinalizou", "paraOFiscalNova", "paraOFiscalResolvendo", "pedidaPorMim", "soContabil"].sort()
    );
  });

  it("com um setor ativo, olha só ele", () => {
    expect(quaisCasam("setor", { ...DE_DOIS_SETORES, setorAtivo: "fiscal" })).toEqual(["paraOFiscalNova", "paraOFiscalResolvendo"]);
  });

  it("o administrador em Todos os setores vê tudo o que tem parte com algum setor (nova ou resolvendo)", () => {
    expect(setoresDaCaixa(ADMIN_EM_TODOS)).toBeNull();
    expect(quaisCasam("setor", ADMIN_EM_TODOS)).toEqual(
      Object.entries(ACERVO)
        .filter(([, x]) => x.sectors.some((s) => s.status === "NEW" || s.status === "IN_PROGRESS"))
        .map(([n]) => n)
        .sort()
    );
  });

  it("a parte devolvida sai da caixa do setor: está com quem pediu", () => {
    for (const quem of [DO_FISCAL, DE_DOIS_SETORES, ADMIN_EM_TODOS]) {
      expect(quaisCasam("setor", quem)).not.toContain("fiscalDevolveu");
      expect(quaisCasam("setor", quem)).not.toContain("fiscalDevolveuAMim");
    }
  });

  it("quem não tem setor nenhum não vê nada (e o recorte nem aparece)", () => {
    const semSetor = { userId: EU, setores: [], setorAtivo: null, visaoGeral: false };
    expect(quaisCasam("setor", semSetor)).toEqual([]);
    expect(recortesVisiveis(semSetor)).toEqual(["comigo", "enviadas"]);
  });

  it("para quem vê a caixa de todos os setores, o rótulo é Todos os setores (melhoria-958)", () => {
    expect(rotuloDoRecorte("setor", ADMIN_EM_TODOS)).toBe("Todos os setores");
    expect(rotuloDoRecorte("setor", { ...ADMIN_EM_TODOS, setorAtivo: "fiscal" })).toBe("Para o meu setor");
    expect(rotuloDoRecorte("setor", DO_FISCAL)).toBe("Para o meu setor");
    expect(rotuloDoRecorte("setor", DE_DOIS_SETORES)).toBe("Para o meu setor");
    expect(rotuloDoRecorte("comigo", ADMIN_EM_TODOS)).toBe("Comigo");
  });
});

// "A coordenação do setor decide" (17/11/2026, melhoria-705).
describe("recorte A distribuir", () => {
  const COORDENA_O_FISCAL: QuemVeAsTransferencias = { ...DO_FISCAL, coordena: ["fiscal"] };

  it("é a parte sem responsável, ainda com o setor, num setor que a pessoa coordena", () => {
    expect(quaisCasam("distribuir", COORDENA_O_FISCAL)).toEqual(["paraOFiscalNova"]);
  });

  it("a parte com responsável, a finalizada e a devolvida não entram", () => {
    const casam = quaisCasam("distribuir", { ...COORDENA_O_FISCAL, coordena: ["fiscal", "contabil"] });
    expect(casam).toEqual(["fiscalJaFinalizou", "paraOFiscalNova", "paraOFiscalResolvendo", "pedidaPorMim", "soContabil"].sort());
    expect(casam).not.toContain("comigoNoContabil");
    expect(casam).not.toContain("fiscalDevolveuAMim");
  });

  it("o administrador vê as de todos os setores; com setor ativo, as dele", () => {
    const admin = { ...ADMIN_EM_TODOS, coordena: null };
    expect(setoresADistribuir(admin)).toBeNull();
    expect(quaisCasam("distribuir", admin)).toContain("soContabil");
    expect(setoresADistribuir({ ...admin, setorAtivo: "fiscal" })).toEqual(["fiscal"]);
  });

  it("a coordenação em setor ativo que ela coordena olha só ele; em outro, todos os dela", () => {
    const deDois = { ...DE_DOIS_SETORES, coordena: ["fiscal", "contabil"] };
    expect(setoresADistribuir({ ...deDois, setorAtivo: "contabil" })).toEqual(["contabil"]);
    expect(setoresADistribuir({ ...deDois, setorAtivo: "dp" })).toEqual(["fiscal", "contabil"]);
  });

  it("só aparece para quem coordena algum setor ou administra", () => {
    expect(recortesVisiveis(DO_FISCAL)).not.toContain("distribuir");
    expect(recortesVisiveis(COORDENA_O_FISCAL)).toEqual(["setor", "distribuir", "comigo", "enviadas"]);
    expect(recortesVisiveis({ ...ADMIN_EM_TODOS, coordena: null })).toContain("distribuir");
    // O somente leitura tem visão geral, mas não coordena.
    expect(recortesVisiveis({ ...ADMIN_EM_TODOS, coordena: [] })).toEqual(["setor", "comigo", "enviadas"]);
    // Nem pela URL nova, nem pela antiga, quem não coordena chega nele.
    expect(lerVisao({ recorte: "distribuir" }, DO_FISCAL)).toEqual({ aba: "aberto", recorte: "setor" });
    expect(lerVisao({ aba: "distribuir" }, DO_FISCAL)).toEqual({ aba: "aberto", recorte: "setor" });
    expect(lerVisao({ aba: "distribuir" }, COORDENA_O_FISCAL)).toEqual({ aba: "aberto", recorte: "distribuir" });
  });
});

describe("recorte Comigo", () => {
  it("é onde a pessoa responde por um setor que ainda não finalizou", () => {
    expect(quaisCasam("comigo", DO_FISCAL)).toEqual(["comigoNoContabil"]);
  });

  it("não depende do setor ativo", () => {
    expect(quaisCasam("comigo", { ...DO_FISCAL, setorAtivo: "fiscal" })).toEqual(["comigoNoContabil"]);
  });

  it("a parte devolvida sai de Comigo, mesmo com a pessoa responsável por ela", () => {
    expect(ACERVO.fiscalDevolveu.sectors[0].assignees).toContain(EU);
    expect(quaisCasam("comigo", DO_FISCAL)).not.toContain("fiscalDevolveu");
  });
});

describe("recorte Enviadas", () => {
  it("é o que a pessoa ou o setor dela pediu, com algum setor em aberto — devolvida incluída", () => {
    expect(quaisCasam("enviadas", DO_FISCAL)).toEqual(["fiscalDevolveuAMim", "pedidaPeloFiscal", "pedidaPorMim"]);
  });

  it("para o administrador em Todos os setores, só o que ele pediu — não a casa inteira", () => {
    expect(quaisCasam("enviadas", ADMIN_EM_TODOS)).toEqual(["fiscalDevolveuAMim", "pedidaPorMim"]);
  });

  it("com setor ativo, a origem é o setor ativo", () => {
    expect(quaisCasam("enviadas", { ...DE_DOIS_SETORES, setorAtivo: "contabil" })).toEqual(["fiscalDevolveuAMim", "pedidaPorMim"]);
  });

  it("a devolvida que outro setor pediu não entra nas Enviadas de quem não pediu", () => {
    expect(quaisCasam("enviadas", DO_FISCAL)).not.toContain("fiscalDevolveu");
  });
});

describe("aba Finalizadas", () => {
  it("é a transferência em que todos os setores finalizaram — a devolvida não", () => {
    expect(quaisCasam("finalizadas", DO_FISCAL)).toEqual(["finalizadaDoFiscal", "pedidaPorMimFinalizada"]);
  });
});

describe("as abas juntas", () => {
  it("nenhum recorte da aba Em aberto traz o finalizado por todos, e Finalizadas só traz isso", () => {
    for (const quem of [DO_FISCAL, DE_DOIS_SETORES, { ...ADMIN_EM_TODOS, coordena: null }]) {
      const finalizadas = new Set(quaisCasam("finalizadas", quem));
      for (const recorte of ["setor", "distribuir", "comigo", "enviadas"] as const) {
        expect(quaisCasam(recorte, quem).filter((n) => finalizadas.has(n))).toEqual([]);
      }
    }
  });
});

const SEM_SETOR: QuemVeAsTransferencias = { userId: EU, setores: [], setorAtivo: null, visaoGeral: false };

describe("recortePadrao", () => {
  it("cada perfil abre no recorte de quando eram abas: Para o meu setor, ou Enviadas sem caixa de setor", () => {
    expect(recortePadrao(DO_FISCAL)).toBe("setor");
    expect(recortePadrao({ ...DO_FISCAL, coordena: ["fiscal"] })).toBe("setor");
    expect(recortePadrao({ ...ADMIN_EM_TODOS, coordena: null })).toBe("setor");
    expect(recortePadrao(SEM_SETOR)).toBe("enviadas");
  });
});

// Os recortes voltaram a ser abas (04/12/2026, Ajustes Gerais 2, ponto 12).
describe("as abas da tela", () => {
  it("são os recortes de quem olha e Finalizadas por último", () => {
    expect(abasVisiveis(DO_FISCAL)).toEqual(["setor", "comigo", "enviadas", "finalizadas"]);
    expect(abasVisiveis({ ...DO_FISCAL, coordena: ["fiscal"] })).toEqual(["setor", "distribuir", "comigo", "enviadas", "finalizadas"]);
    expect(abasVisiveis(SEM_SETOR)).toEqual(["comigo", "enviadas", "finalizadas"]);
  });

  it("a aba de uma visão é o recorte, ou Finalizadas", () => {
    expect(abaDaVisao({ aba: "aberto", recorte: "comigo" })).toBe("comigo");
    expect(abaDaVisao({ aba: "finalizadas", recorte: null })).toBe("finalizadas");
    expect(abaDaVisao(lerVisao({ recorte: "enviadas" }, DO_FISCAL))).toBe("enviadas");
  });

  it("o rótulo é o do recorte, com Todos os setores na visão geral", () => {
    expect(rotuloDaAba("finalizadas", DO_FISCAL)).toBe("Finalizadas");
    expect(rotuloDaAba("setor", DO_FISCAL)).toBe("Para o meu setor");
    expect(rotuloDaAba("setor", ADMIN_EM_TODOS)).toBe("Todos os setores");
  });
});

describe("lerVisao", () => {
  it("sem nada na URL, abre Em aberto no recorte padrão", () => {
    expect(lerVisao({}, DO_FISCAL)).toEqual({ aba: "aberto", recorte: "setor" });
    expect(lerVisao({}, SEM_SETOR)).toEqual({ aba: "aberto", recorte: "enviadas" });
    expect(lerVisao({ aba: "aberto" }, DO_FISCAL)).toEqual({ aba: "aberto", recorte: "setor" });
  });

  it("o recorte da URL nova vale quando a pessoa o vê; o desconhecido volta ao padrão", () => {
    expect(lerVisao({ recorte: "comigo" }, DO_FISCAL)).toEqual({ aba: "aberto", recorte: "comigo" });
    expect(lerVisao({ aba: "aberto", recorte: "enviadas" }, DO_FISCAL)).toEqual({ aba: "aberto", recorte: "enviadas" });
    expect(lerVisao({ recorte: "lixo" }, DO_FISCAL)).toEqual({ aba: "aberto", recorte: "setor" });
    expect(lerVisao({ aba: "lixo" }, DO_FISCAL)).toEqual({ aba: "aberto", recorte: "setor" });
  });

  it("os endereços de quando os recortes eram abas abrem o recorte certo", () => {
    expect(lerVisao({ aba: "setor" }, DO_FISCAL)).toEqual({ aba: "aberto", recorte: "setor" });
    expect(lerVisao({ aba: "comigo" }, DO_FISCAL)).toEqual({ aba: "aberto", recorte: "comigo" });
    expect(lerVisao({ aba: "enviadas" }, DO_FISCAL)).toEqual({ aba: "aberto", recorte: "enviadas" });
    expect(lerVisao({ aba: "finalizadas" }, DO_FISCAL)).toEqual({ aba: "finalizadas", recorte: null });
  });

  it("Finalizadas não leva recorte", () => {
    expect(lerVisao({ aba: "finalizadas", recorte: "comigo" }, DO_FISCAL)).toEqual({ aba: "finalizadas", recorte: null });
  });

  it("quem não tem caixa de setor abre em Enviadas, e não chega no recorte escondido pela URL", () => {
    expect(lerVisao({ aba: "setor" }, SEM_SETOR)).toEqual({ aba: "aberto", recorte: "enviadas" });
    expect(lerVisao({ recorte: "setor" }, SEM_SETOR)).toEqual({ aba: "aberto", recorte: "enviadas" });
  });
});

describe("quemVeAsTransferencias", () => {
  it("tira do contexto o que as abas usam; READONLY tem visão geral", () => {
    expect(quemVeAsTransferencias({ userId: "u1", sectors: ["dp"], activeSector: "dp", role: "SECTOR_ADMIN" })).toEqual({
      userId: "u1",
      setores: ["dp"],
      setorAtivo: "dp",
      visaoGeral: false,
      coordena: ["dp"],
    });
    expect(quemVeAsTransferencias({ userId: "u1", sectors: [], activeSector: null, role: "READONLY" }).visaoGeral).toBe(true);
    // Quem coordena: a coordenação nos setores dela, o administrador em todos, o somente leitura em nenhum.
    expect(quemVeAsTransferencias({ userId: "u1", sectors: ["dp"], activeSector: null, role: "SECTOR_USER" }).coordena).toEqual([]);
    expect(quemVeAsTransferencias({ userId: "u1", sectors: [], activeSector: null, role: "ADMIN" }).coordena).toBeNull();
    expect(quemVeAsTransferencias({ userId: "u1", sectors: [], activeSector: null, role: "READONLY" }).coordena).toEqual([]);
  });
});

describe("filtros e busca", () => {
  it("prioridade, setor que recebe e responsável", () => {
    const filtro = { AND: whereDosFiltros({ prioridade: "HIGH", setor: "contabil", responsavel: EU }) };
    const alta = t({ priority: "HIGH", sectors: [setor("contabil", "NEW", [EU])] });
    expect(casa(alta, filtro)).toBe(true);
    expect(casa({ ...alta, priority: "LOW" }, filtro)).toBe(false);
    expect(casa(t({ priority: "HIGH", sectors: [setor("fiscal", "NEW", [EU])] }), filtro)).toBe(false);
    expect(whereDosFiltros({})).toEqual([]);
  });

  it("busca no assunto e nas empresas e pessoas achadas pelo nome ou documento", () => {
    const filtro = whereDaBusca("baixa", { empresas: ["c9"], pessoas: ["p1"] }) as Filtro;
    expect(casa(t({ subject: "Baixa de CNPJ", sectors: [] }), filtro)).toBe(true);
    expect(casa(t({ entityId: "c9", sectors: [] }), filtro)).toBe(true);
    expect(casa(t({ entityType: "PERSON", entityId: "p1", sectors: [] }), filtro)).toBe(true);
    // O id de pessoa não casa como empresa.
    expect(casa(t({ entityType: "COMPANY", entityId: "p1", sectors: [] }), filtro)).toBe(false);
    expect(casa(t({ subject: null, sectors: [] }), whereDaBusca("baixa", { empresas: [], pessoas: [] }) as Filtro)).toBe(false);
  });

  it("dígitos da busca só a partir de 3", () => {
    expect(digitosDaBusca("12.345.678/0001-90")).toBe("12345678000190");
    expect(digitosDaBusca("ab1")).toBeNull();
    expect(digitosDaBusca("Padaria")).toBeNull();
  });
});

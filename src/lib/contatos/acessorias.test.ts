import { describe, expect, it } from "vitest";
import { comOsDoBpo, empresaDaFicha, planejarContatos, type ContatoNoConnect, type EmpresaLida } from "./acessorias";

// Os contatos do Acessórias para os Contatos (16/12/2026, FUN-1372). Nomes e CNPJs inventados.
const A = { id: "emp-a", nome: "Empresa A" };
const B = { id: "emp-b", nome: "Empresa B" };
const CNPJ_A = "11111111000111";
const CNPJ_B = "22222222000122";
const empresas = new Map([[CNPJ_A, A], [CNPJ_B, B]]);
const ana = { nome: "Ana Souza", email: "ana@cliente.test", telefone: "(41) 99999-0001" };
const plano = (lidas: EmpresaLida[], existentes: ContatoNoConnect[] = [], comGenericos = false) => planejarContatos(lidas, empresas, existentes, { comGenericos });
const em = (cnpj: string, ...contatos: EmpresaLida["contatos"]): EmpresaLida => ({ cnpj, nome: "Empresa", contatos });

describe("a ficha do Acessórias", () => {
  it("lê o CNPJ, o e-mail (o primeiro que serve) e o telefone com DDD", () => {
    const e = empresaDaFicha({
      Identificador: "11.111.111/0001-11",
      Razao: "Empresa A",
      ContatosNaEmpresa: [
        { Nome: " Ana  Souza ", "E-mail": "ruim; ANA@cliente.test", Celular: "5541999990001" },
        { Nome: "Beto Lima", "E-mail": "", Celular: "123" },
      ],
    });
    expect(e).toEqual({ cnpj: CNPJ_A, nome: "Empresa A", contatos: [ana, { nome: "Beto Lima", email: null, telefone: null }] });
  });

  it("pessoa física fica de fora", () => {
    expect(empresaDaFicha({ Identificador: "111.111.111-11", ContatosNaEmpresa: [] })).toBeNull();
  });
});

describe("o plano", () => {
  it("a mesma pessoa em duas empresas é um contato com duas ligações", () => {
    const p = plano([em(CNPJ_A, ana), em(CNPJ_B, ana)]);
    expect(p.criar).toEqual([{ ...ana, empresas: [A, B] }]);
  });

  it("rodar de novo não cria nem liga nada", () => {
    const p = plano([em(CNPJ_A, ana)], [{ id: "c1", nome: "Ana Souza", email: "Ana@cliente.test", telefone: "(41) 99999-0001", empresas: ["emp-a"] }]);
    expect(p).toMatchObject({ criar: [], ligar: [], completar: [], iguais: 1 });
  });

  it("completa só o vazio e nunca troca o que a equipe preencheu", () => {
    const p = plano([em(CNPJ_A, ana)], [{ id: "c1", nome: "Ana S. Souza", email: "ana@cliente.test", telefone: "(41) 3333-0000", empresas: ["emp-a"] }]);
    expect(p.completar).toEqual([]);
    const q = plano([em(CNPJ_B, ana)], [{ id: "c1", nome: "Ana S. Souza", email: "ana@cliente.test", telefone: null, empresas: ["emp-a"] }]);
    expect(q.criar).toEqual([]);
    expect(q.ligar).toEqual([{ contactId: "c1", nome: "Ana S. Souza", empresa: B }]);
    expect(q.completar).toEqual([{ contactId: "c1", nome: "Ana S. Souza", email: null, telefone: ana.telefone }]);
  });

  it("sem e-mail, o telefone só junta com o mesmo nome", () => {
    const beto = { nome: "Beto Lima", email: null, telefone: ana.telefone };
    const p = plano([em(CNPJ_A, beto)], [{ id: "c1", nome: "Ana Souza", email: null, telefone: ana.telefone, empresas: ["emp-a"] }]);
    expect(p.criar).toHaveLength(1);
    expect(plano([em(CNPJ_B, beto)], [{ id: "c2", nome: "BETO LIMA", email: null, telefone: "41999990001", empresas: ["emp-a"] }]).ligar).toHaveLength(1);
  });

  it("diz por que cada um ficou de fora", () => {
    const p = plano([
      em("33333333000133", ana),
      em(CNPJ_A, { nome: "Financeiro", email: "fin@cliente.test", telefone: null }, { nome: "Carla Dias", email: null, telefone: null }, { nome: "", email: null, telefone: null }),
    ]);
    expect(p.criar).toEqual([]);
    expect(p.descartados.map((d) => d.motivo)).toEqual(["fora_do_connect", "nome_generico", "sem_dados", "sem_nome"]);
    expect(p.genericosComEmail).toBe(1);
  });

  it("com a caixa marcada, o de nome de função entra se tiver e-mail", () => {
    const p = plano([em(CNPJ_A, { nome: "Financeiro", email: "fin@cliente.test", telefone: null }, { nome: "Contato", email: null, telefone: ana.telefone })], [], true);
    expect(p.criar.map((c) => c.nome)).toEqual(["Financeiro"]);
    expect(p.descartados).toHaveLength(1);
  });
});

describe("os contatos do BPO", () => {
  const doBpo = (nome: string) => ({ nome, email: "exemplo@41bpo.com.br", telefone: null });
  const lidas = [em(CNPJ_A, doBpo("BPO")), em(CNPJ_B, doBpo("Dora Reis"), { nome: "Pessoa Exemplo", email: "exemplo@41contabil.com.br", telefone: null })];
  const com = (l: EmpresaLida[], comBpo: boolean, existentes: ContatoNoConnect[] = []) => planejarContatos(l, empresas, existentes, { comGenericos: false, comBpo });

  it("sem a caixa, ficam de fora num grupo só deles", () => {
    const p = com(lidas, false);
    expect(p.criar).toEqual([]);
    expect(p.descartados.map((d) => d.motivo)).toEqual(["bpo", "bpo", "da_casa"]);
    expect(p.doBpo).toBe(1);
  });

  it("com a caixa, um contato por e-mail, com o nome de gente, ligado às empresas; o resto do escritório não entra", () => {
    const p = com(lidas, true);
    expect(p.criar).toEqual([{ ...doBpo("Dora Reis"), empresas: [A, B] }]);
    expect(p.descartados.map((d) => d.motivo)).toEqual(["da_casa"]);
  });

  it("quem já está em Contatos só ganha as empresas que faltam", () => {
    const p = com(lidas, true, [{ id: "c1", nome: "Dora", email: "exemplo@41bpo.com.br", telefone: null, empresas: ["emp-a"] }]);
    expect(p.criar).toEqual([]);
    expect(p.ligar.map((l) => l.empresa.id)).toEqual(["emp-b"]);
  });

  it("a escolha confirmada vale na gravação, que corre depois", () => {
    expect(com(comOsDoBpo(lidas), false).criar).toHaveLength(1);
  });
});

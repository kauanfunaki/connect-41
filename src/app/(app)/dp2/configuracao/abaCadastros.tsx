import Link from "next/link";
import { Plus } from "lucide-react";
import { getPrisma } from "@/lib/prisma";
import { horasDoHorario } from "@/lib/dp2/horarios";
import { lerFaixas } from "@/lib/dp2/niveis";
import { brl } from "@/lib/dp2/tela";
import { cboComTraco, ocupacaoDoCbo } from "@/lib/dp2/tabelasDaConfiguracao";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { Checkbox } from "@/components/ui/Checkbox";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { Selo } from "@/components/ui/Selo";
import { GradeEditavel } from "@/components/ui/GradeEditavel";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import { CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { SubtituloComDica } from "@/components/dp2/Secao";
import { criarHorarioAction, criarNivelAction, excluirFuncaoAction, excluirHorarioAction, excluirNivelAction } from "../actions";
import { editarHorarioAction, editarNivelAction, salvarCargoOuFuncaoAction } from "../acoes/configuracao";
import { CamposDoCargoOuFuncao, CamposDoHorario } from "./campos";
import { JanelaDaConfiguracao, LinhaQueAbre, MenuDaLinha } from "./pecas";
import { casaComABusca, enderecoDaConfiguracao, type ContextoDaAba } from "./endereco";

const fmt = (v: number, casas = 2) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: 4 }).format(v);

export type ParametrosDosCadastros = {
  novo?: string;
  cargo?: string;
  funcao?: string;
  horario?: string;
  nivel?: string;
  tipo?: string;
  buscaCargos?: string;
  buscaHorarios?: string;
  buscaNiveis?: string;
};

const COLUNAS_DO_NIVEL = [
  { rotulo: "Classe", exemplo: "A" },
  { rotulo: "Referência", exemplo: "1" },
  { rotulo: "Meses de casa", exemplo: "0" },
  { rotulo: "Valor", modo: "decimal" as const, prefixo: "R$", exemplo: "2.500,00" },
];

/**
 * Aba Cadastros (CFG1): cargos e funções, horários e níveis salariais. Cada
 * lista no casco (CFG3, X9), com "+ Novo" na barra, a contagem e a busca; a
 * linha abre a janela para editar (X10) e o "⋯" tem o Excluir, travado com o
 * motivo quando um contrato usa (X12). Cargo e função numa janela só, com o
 * tipo em cartões (CAR1) e o CBO pelo nome da ocupação (CAR2).
 */
export async function AbaCadastros({ ctx, p }: { ctx: ContextoDaAba; p: ParametrosDosCadastros }) {
  const prisma = getPrisma();
  const [cargos, funcoes, horarios, niveis] = await Promise.all([
    prisma.cargo.findMany({ where: { tenantId: ctx.tenantId, companyId: ctx.empresaId, active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, cbo: true, _count: { select: { people: true } } } }),
    prisma.dp2Funcao.findMany({ where: { tenantId: ctx.tenantId, companyId: ctx.empresaId }, orderBy: { nome: "asc" } }),
    prisma.dp2Horario.findMany({ where: { tenantId: ctx.tenantId, companyId: ctx.empresaId }, orderBy: { nome: "asc" } }),
    prisma.dp2NivelSalarial.findMany({ where: { tenantId: ctx.tenantId, companyId: ctx.empresaId }, orderBy: { nome: "asc" } }),
  ]);
  const [porFuncao, porHorario, porNivel] = await Promise.all([
    prisma.dp2Vinculo.groupBy({ by: ["funcaoId"], where: { tenantId: ctx.tenantId, funcaoId: { in: funcoes.map((f) => f.id) } }, _count: { _all: true } }),
    prisma.dp2Vinculo.groupBy({ by: ["horarioId"], where: { tenantId: ctx.tenantId, horarioId: { in: horarios.map((h) => h.id) } }, _count: { _all: true } }),
    prisma.dp2Vinculo.groupBy({ by: ["nivelId"], where: { tenantId: ctx.tenantId, nivelId: { in: niveis.map((n) => n.id) } }, _count: { _all: true } }),
  ]);
  const usoDaFuncao = new Map(porFuncao.map((g) => [g.funcaoId, g._count._all]));
  const usoDoHorario = new Map(porHorario.map((g) => [g.horarioId, g._count._all]));
  const usoDoNivel = new Map(porNivel.map((g) => [g.nivelId, g._count._all]));
  const editavel = !ctx.somenteLeitura;
  const aqui = (campos: Record<string, string | undefined> = {}) =>
    enderecoDaConfiguracao(ctx.empresaDoEndereco, { aba: "cadastros", tipo: p.tipo, buscaCargos: p.buscaCargos, buscaHorarios: p.buscaHorarios, buscaNiveis: p.buscaNiveis, ...campos });

  // Cargos e funções numa lista só, com o tipo no selo e no filtro (CAR1).
  const tipo = p.tipo === "cargo" || p.tipo === "funcao" ? p.tipo : null;
  const linhasDeCargo = [
    ...cargos.map((c) => ({ id: c.id, tipo: "cargo" as const, nome: c.name, cbo: c.cbo, contratos: c._count.people, href: aqui({ cargo: c.id }) })),
    ...funcoes.map((f) => ({ id: f.id, tipo: "funcao" as const, nome: f.nome, cbo: f.cbo as string | null, contratos: usoDaFuncao.get(f.id) ?? 0, href: aqui({ funcao: f.id }) })),
  ]
    .filter((l) => (!tipo || l.tipo === tipo) && casaComABusca(p.buscaCargos ?? "", l.nome, l.cbo, ocupacaoDoCbo(l.cbo)?.titulo))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const horariosVisiveis = horarios.filter((h) => casaComABusca(p.buscaHorarios ?? "", h.nome));
  const niveisVisiveis = niveis.filter((n) => casaComABusca(p.buscaNiveis ?? "", n.nome));

  const cargoAberto = p.cargo ? cargos.find((c) => c.id === p.cargo) : undefined;
  const funcaoAberta = p.funcao ? funcoes.find((f) => f.id === p.funcao) : undefined;
  const horarioAberto = p.horario ? horarios.find((h) => h.id === p.horario) : undefined;
  const nivelAberto = p.nivel ? niveis.find((n) => n.id === p.nivel) : undefined;
  const textoDasFaixas = (faixas: unknown) =>
    lerFaixas(faixas)
      .map((f) => `${f.classe}; ${f.referencia}; ${f.meses}; ${fmt(f.valor)}`)
      .join("\n");

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3">
        <SubtituloComDica titulo="Cargos e funções" dica="O cargo (o mesmo catálogo do RH) e a função, cada um com o CBO 2002. O contrato escolhe os dois; o S-2200 leva o nome e o CBO do cargo e da função." />
        <CascoDaTabela
          contagem={contarItens(linhasDeCargo.length, "cargo ou função", "cargos e funções")}
          busca={<DebouncedSearchInput paramName="buscaCargos" placeholder="Buscar cargo, função ou CBO" aria-label="Buscar cargo ou função" className="w-full" />}
          filtros={
            <FiltrosDaTela
              naBarra
              campos={[
                {
                  chave: "tipo",
                  rotulo: "Tipo",
                  vazioLabel: "Cargos e funções",
                  opcoes: [
                    { value: "cargo", label: "Só cargos" },
                    { value: "funcao", label: "Só funções" },
                  ],
                },
              ]}
            />
          }
          acoes={
            editavel && (
              <Button href={aqui({ novo: "cargo" })} scroll={false} size="sm">
                <Plus size={14} aria-hidden /> Novo
              </Button>
            )
          }
        >
          {linhasDeCargo.length === 0 ? (
            <EmptyState title={p.buscaCargos || tipo ? "Nada com essa busca" : "Nenhum cargo ou função"} description="O contrato escolhe o cargo e a função da empresa; o S-2200 leva o CBO deles." />
          ) : (
            <TabelaPadrao>
              <table className="w-full min-w-160">
                <thead>
                  <tr>
                    <th>Nome</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Tipo</th>
                    <th>Ocupação (CBO)</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Contratos</th>
                    <CabecalhoDeAcoes />
                  </tr>
                </thead>
                <tbody>
                  {linhasDeCargo.map((l) => {
                    const celulas = (
                      <>
                        <td>
                          {editavel ? (
                            <Link href={l.href} scroll={false} className="font-medium text-fg hover:underline">
                              <TextoDaCelula largura="max-w-72">{l.nome}</TextoDaCelula>
                            </Link>
                          ) : (
                            <TextoDaCelula largura="max-w-72" className="font-medium">
                              {l.nome}
                            </TextoDaCelula>
                          )}
                        </td>
                        <td className={COLUNA_PELO_CONTEUDO}>
                          <Selo tom={l.tipo === "cargo" ? "marca" : "neutro"}>{l.tipo === "cargo" ? "Cargo" : "Função"}</Selo>
                        </td>
                        <td>
                          {l.cbo ? (
                            <span>
                              <span className="tabular-nums">{cboComTraco(l.cbo)}</span>
                              {ocupacaoDoCbo(l.cbo) && <span className="text-fg-muted"> · {ocupacaoDoCbo(l.cbo)?.titulo}</span>}
                            </span>
                          ) : (
                            <span className="text-fg-muted">Sem CBO</span>
                          )}
                        </td>
                        <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{l.contratos}</td>
                        <td className={COLUNA_PELO_CONTEUDO}>
                          {editavel && l.tipo === "funcao" && (
                            <MenuDaLinha
                              acao={excluirFuncaoAction}
                              campos={{ funcaoId: l.id }}
                              titulo="Excluir a função?"
                              texto={`A função "${l.nome}" sai da lista da empresa.`}
                              travado={l.contratos > 0 ? `Em ${l.contratos} contrato(s): troque a função deles antes.` : null}
                            />
                          )}
                        </td>
                      </>
                    );
                    return editavel ? (
                      <LinhaQueAbre key={`${l.tipo}-${l.id}`} href={l.href}>
                        {celulas}
                      </LinhaQueAbre>
                    ) : (
                      <tr key={`${l.tipo}-${l.id}`} className="border-b border-border-soft">
                        {celulas}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
        </CascoDaTabela>
      </section>

      <section className="flex flex-col gap-3">
        <SubtituloComDica titulo="Horários de trabalho" dica="O contrato de cada colaborador escolhe um horário: as horas por mês do cálculo e a jornada do eSocial saem dele." />
        <CascoDaTabela
          contagem={contarItens(horariosVisiveis.length, "horário", "horários")}
          busca={<DebouncedSearchInput paramName="buscaHorarios" placeholder="Buscar horário" aria-label="Buscar horário" className="w-full" />}
          acoes={
            editavel && (
              <Button href={aqui({ novo: "horario" })} scroll={false} size="sm">
                <Plus size={14} aria-hidden /> Novo horário
              </Button>
            )
          }
        >
          {horariosVisiveis.length === 0 ? (
            <EmptyState title={p.buscaHorarios ? "Nenhum horário com essa busca" : "Nenhum horário"} description="O contrato escolhe o horário: as horas por mês e a jornada do eSocial saem dele." />
          ) : (
            <TabelaPadrao>
              <table className="w-full min-w-160">
                <thead>
                  <tr>
                    <th>Horário</th>
                    <th>Jornada</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Horas</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Contratos</th>
                    <CabecalhoDeAcoes />
                  </tr>
                </thead>
                <tbody>
                  {horariosVisiveis.map((h) => {
                    const horas = horasDoHorario(h);
                    const uso = usoDoHorario.get(h.id) ?? 0;
                    const href = aqui({ horario: h.id });
                    const celulas = (
                      <>
                        <td>
                          {editavel ? (
                            <Link href={href} scroll={false} className="font-medium text-fg hover:underline">
                              {h.nome}
                            </Link>
                          ) : (
                            <span className="font-medium">{h.nome}</span>
                          )}
                        </td>
                        <td>{horas.descricao}</td>
                        <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>
                          {fmt(horas.semanais, 0)} h/semana · {horas.mensais} h/mês
                        </td>
                        <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{uso}</td>
                        <td className={COLUNA_PELO_CONTEUDO}>
                          {editavel && (
                            <MenuDaLinha
                              acao={excluirHorarioAction}
                              campos={{ horarioId: h.id }}
                              titulo="Excluir o horário?"
                              texto={`O horário "${h.nome}" sai da lista da empresa.`}
                              travado={uso > 0 ? `Em ${uso} contrato(s): troque o horário deles antes.` : null}
                            />
                          )}
                        </td>
                      </>
                    );
                    return editavel ? (
                      <LinhaQueAbre key={h.id} href={href}>
                        {celulas}
                      </LinhaQueAbre>
                    ) : (
                      <tr key={h.id} className="border-b border-border-soft">
                        {celulas}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
        </CascoDaTabela>
      </section>

      <section className="flex flex-col gap-3">
        <SubtituloComDica
          titulo="Níveis salariais"
          dica="As faixas de classe e referência com o tempo de casa e o valor. O contrato escolhe o nível; em DP › Colaboradores, Aplicar níveis leva o salário de cada um para a faixa do tempo de casa."
        />
        <CascoDaTabela
          contagem={contarItens(niveisVisiveis.length, "nível", "níveis")}
          busca={<DebouncedSearchInput paramName="buscaNiveis" placeholder="Buscar nível" aria-label="Buscar nível" className="w-full" />}
          acoes={
            editavel && (
              <Button href={aqui({ novo: "nivel" })} scroll={false} size="sm">
                <Plus size={14} aria-hidden /> Novo nível
              </Button>
            )
          }
        >
          {niveisVisiveis.length === 0 ? (
            <EmptyState title={p.buscaNiveis ? "Nenhum nível com essa busca" : "Nenhum nível salarial"} description="Com níveis, o contrato escolhe a faixa e o salário acompanha o tempo de casa." />
          ) : (
            <TabelaPadrao>
              <table className="w-full min-w-160">
                <thead>
                  <tr>
                    <th>Nível</th>
                    <th>Faixas</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Contratos</th>
                    <CabecalhoDeAcoes />
                  </tr>
                </thead>
                <tbody>
                  {niveisVisiveis.map((nv) => {
                    const faixas = lerFaixas(nv.faixas);
                    const valores = faixas.map((f) => f.valor);
                    const uso = usoDoNivel.get(nv.id) ?? 0;
                    const href = aqui({ nivel: nv.id });
                    const celulas = (
                      <>
                        <td>
                          {editavel ? (
                            <Link href={href} scroll={false} className="font-medium text-fg hover:underline">
                              {nv.nome}
                            </Link>
                          ) : (
                            <span className="font-medium">{nv.nome}</span>
                          )}
                          {nv.horaAula && (
                            <Selo tom="marca" className="ml-2">
                              Professor · hora-aula
                            </Selo>
                          )}
                        </td>
                        <td className="tabular-nums">
                          {faixas.length} {faixas.length === 1 ? "faixa" : "faixas"}
                          {valores.length > 0 && <span className="text-fg-muted"> · de {brl(Math.min(...valores))} a {brl(Math.max(...valores))}</span>}
                        </td>
                        <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{uso}</td>
                        <td className={COLUNA_PELO_CONTEUDO}>
                          {editavel && (
                            <MenuDaLinha
                              acao={excluirNivelAction}
                              campos={{ nivelId: nv.id }}
                              titulo="Excluir o nível?"
                              texto={`O nível "${nv.nome}" sai da lista${uso > 0 ? ` e dos ${uso} contrato(s) ligados a ele (o salário de cada um continua o mesmo)` : ""}.`}
                            />
                          )}
                        </td>
                      </>
                    );
                    return editavel ? (
                      <LinhaQueAbre key={nv.id} href={href}>
                        {celulas}
                      </LinhaQueAbre>
                    ) : (
                      <tr key={nv.id} className="border-b border-border-soft">
                        {celulas}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
        </CascoDaTabela>
      </section>

      {editavel && p.novo === "cargo" && (
        <JanelaDaConfiguracao titulo="Novo cargo ou função" acao={salvarCargoOuFuncaoAction} rotulo="Cadastrar" fecharHref={aqui()}>
          <input type="hidden" name="companyId" value={ctx.empresaId} />
          <CamposDoCargoOuFuncao tipo={tipo === "funcao" ? "FUNCAO" : "CARGO"} editando={false} nome="" cbo="" descricao="" />
        </JanelaDaConfiguracao>
      )}
      {editavel && cargoAberto && (
        <JanelaDaConfiguracao titulo={`Cargo: ${cargoAberto.name}`} acao={salvarCargoOuFuncaoAction} rotulo="Salvar alterações" fecharHref={aqui()}>
          <input type="hidden" name="companyId" value={ctx.empresaId} />
          <input type="hidden" name="id" value={cargoAberto.id} />
          <CamposDoCargoOuFuncao tipo="CARGO" editando nome={cargoAberto.name} cbo={cargoAberto.cbo ?? ""} descricao="" />
          <p className="text-helper text-fg-muted">O cargo é o mesmo do catálogo do RH: o nome muda também em Cargos e salários e na ficha da empresa.</p>
        </JanelaDaConfiguracao>
      )}
      {editavel && funcaoAberta && (
        <JanelaDaConfiguracao titulo={`Função: ${funcaoAberta.nome}`} acao={salvarCargoOuFuncaoAction} rotulo="Salvar alterações" fecharHref={aqui()}>
          <input type="hidden" name="companyId" value={ctx.empresaId} />
          <input type="hidden" name="id" value={funcaoAberta.id} />
          <CamposDoCargoOuFuncao tipo="FUNCAO" editando nome={funcaoAberta.nome} cbo={funcaoAberta.cbo} descricao={funcaoAberta.descricao ?? ""} />
        </JanelaDaConfiguracao>
      )}
      {editavel && p.novo === "horario" && (
        <JanelaDaConfiguracao titulo="Novo horário" acao={criarHorarioAction} rotulo="Criar horário" fecharHref={aqui()}>
          <input type="hidden" name="companyId" value={ctx.empresaId} />
          <CamposDoHorario />
        </JanelaDaConfiguracao>
      )}
      {editavel && horarioAberto && (
        <JanelaDaConfiguracao titulo={`Horário: ${horarioAberto.nome}`} acao={editarHorarioAction} rotulo="Salvar alterações" fecharHref={aqui()}>
          <input type="hidden" name="horarioId" value={horarioAberto.id} />
          <CamposDoHorario
            horario={{ nome: horarioAberto.nome, dias: horarioAberto.dias, entrada: horarioAberto.entrada, saida: horarioAberto.saida, intervaloMinutos: horarioAberto.intervaloMinutos, tipoJornada: horarioAberto.tipoJornada }}
          />
        </JanelaDaConfiguracao>
      )}
      {editavel && (p.novo === "nivel" || nivelAberto) && (
        <JanelaDaConfiguracao
          titulo={nivelAberto ? `Nível: ${nivelAberto.nome}` : "Novo nível salarial"}
          acao={nivelAberto ? editarNivelAction : criarNivelAction}
          rotulo={nivelAberto ? "Salvar alterações" : "Cadastrar nível"}
          fecharHref={aqui()}
          largura="max-w-3xl"
        >
          <input type="hidden" name={nivelAberto ? "nivelId" : "companyId"} value={nivelAberto ? nivelAberto.id : ctx.empresaId} />
          <CampoForm label="Nome" htmlFor="nivel-nome">
            <Input id="nivel-nome" name="nome" maxLength={80} placeholder="Operacional" defaultValue={nivelAberto?.nome ?? ""} required />
          </CampoForm>
          <GradeEditavel name="faixas" rotulo="Faixas do nível" colunas={COLUNAS_DO_NIVEL} valor={nivelAberto ? textoDasFaixas(nivelAberto.faixas) : ""} />
          {/* Grade salarial do professor (funcionalidade-773). */}
          <Checkbox id="nivel-horaAula" name="horaAula" defaultChecked={nivelAberto?.horaAula ?? false} label="Grade de professor: o valor das faixas é o da hora-aula (só para contratos de professor)" />
        </JanelaDaConfiguracao>
      )}
    </div>
  );
}

import { Plus, Users } from "lucide-react";
import { AcaoNoAlto } from "@/components/shared/AcaoNoAlto";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { TabelaPadrao, CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";
import { PrazoDaLinha, type SituacaoDoPrazo } from "@/components/shared/PrazoDaLinha";
import { EscolhaComBusca } from "@/components/shared/EscolhaComBusca";
import { JanelaDeAcaoDoDp2 } from "@/components/dp2/JanelaDeAcaoDoDp2";
import { MenuDeAcoesDaLinha, type ItemDaLinha } from "@/components/dp2/MenuDeAcoesDaLinha";
import { EmptyState } from "@/components/ui/EmptyState";
import { Selo } from "@/components/ui/Selo";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoData } from "@/components/ui/CampoData";
import { Checkbox } from "@/components/ui/Checkbox";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { RadioGroup } from "@/components/ui/RadioGroup";
import { formatCalendarDate, formatCpf } from "@/lib/format";
import { PARENTESCOS } from "@/lib/dp2/dependentes";
import { vencimentoDoDependente, type SituacaoDoVencimento } from "@/lib/dp2/utilitarios";
import { cadastrarDependenteAction, excluirDependenteAction } from "@/app/(app)/dp/acoes/dependentes";
import { contarDependentesEmDiaAction, renovarDependentesAction } from "@/app/(app)/dp/actions";
import { CampoComMascara } from "@/components/dp2/CampoComMascara";

export type DependenteDaLista = {
  id: string;
  personId: string;
  name: string;
  cpf: string | null;
  birthDate: Date | null;
  relationship: string;
  isIRDependent: boolean;
  isSalarioFamilia: boolean;
  vencimentoSalarioFamilia: Date | null;
  vencimentoIrrf: Date | null;
};

// O prazo do dependente pela regra das tabelas de prazo (D4, 06/12/2026,
// MEL-1083): selo no vencido e no que vence em 30 dias (com os dias); "Em dia"
// e "Sem data" em texto. "Sem direito" continua selo: pede tirar o vínculo.
const ROTULOS_DO_VENCIMENTO = { vencido: "Vencido", longe: "Em dia", semData: "Sem data" };
const DIA_EM_MS = 86_400_000;
function PrazoDoDependente({ situacao, vence, hoje }: { situacao: SituacaoDoVencimento; vence: string | null; hoje: string }) {
  if (situacao === "SEM_DIREITO") return <Selo tom="neutro">Sem direito</Selo>;
  const prazo: SituacaoDoPrazo | null =
    situacao === "VENCIDO"
      ? { tipo: "vencido" }
      : situacao === "VENCE_EM_BREVE" && vence
        ? { tipo: "perto", dias: Math.max(0, Math.round((Date.parse(vence) - Date.parse(hoje)) / DIA_EM_MS)) }
        : situacao === "EM_DIA"
          ? { tipo: "longe" }
          : null;
  return <PrazoDaLinha situacao={prazo} rotulos={ROTULOS_DO_VENCIMENTO} />;
}

const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const dataBr = (s: string) => s.split("-").reverse().join("/");

/**
 * Os dependentes dos colaboradores (07/12/2026; D1 e D2 da página de opções do
 * DP, 09/12/2026, MEL-1280): o DP é o lugar dos dependentes — a ficha mostra em
 * leitura e o contrato conta sozinho os em dia. Uma lista só, no casco, com os
 * vencimentos do salário-família e do IRRF como coluna de prazo (`PrazoDaLinha`):
 * acabou a seção "Dependentes: vencimentos" à parte. Cadastrar e renovar em
 * janelas; "Atualizar os contratos" (no "⋯" da barra) refaz a conta de todos de uma vez.
 */
export function DependentesDoDp2({
  empresaId,
  podeAgir,
  colaboradores,
  dependentes,
  nomeDaPessoa,
  hoje,
  colaborador,
}: {
  empresaId: string;
  podeAgir: boolean;
  colaboradores: readonly { id: string; nome: string }[];
  dependentes: readonly DependenteDaLista[];
  nomeDaPessoa: ReadonlyMap<string, string>;
  hoje: string;
  /** O filtro por colaborador, que é também quem já vem escolhido no cadastro (X14). */
  colaborador?: string;
}) {
  const visiveis = dependentes.filter((d) => !colaborador || d.personId === colaborador);
  const comPrazo = visiveis.map((d) => ({
    d,
    v: vencimentoDoDependente(
      {
        id: d.id,
        nome: d.name,
        nascimento: iso(d.birthDate),
        filho: d.relationship === "FILHO" || d.relationship === "ENTEADO",
        salarioFamilia: d.isSalarioFamilia,
        irrf: d.isIRDependent,
        vencimentoSalarioFamilia: iso(d.vencimentoSalarioFamilia),
        vencimentoIrrf: iso(d.vencimentoIrrf),
      },
      hoje
    ),
  }));
  const renovaveis = dependentes.filter((d) => d.isSalarioFamilia || d.isIRDependent);
  const inicial = colaborador && colaboradores.some((c) => c.id === colaborador) ? colaborador : "";
  // As ferramentas da lista no "⋯" da barra (MEL-1349, 15/12/2026): o
  // "Atualizar os contratos" era um formulário solto na barra, com a margem de
  // cima do botão do formulário, e ficava mais baixo que o Filtros. Na barra
  // fica o Filtros; a contagem, à direita. O "+ Cadastrar dependente" vai ao
  // alto da tela (17/12/2026, MEL-1416).
  const ferramentas: ItemDaLinha[] = [
    ...(renovaveis.length > 0
      ? [
          {
            tipo: "janela" as const,
            rotulo: "Renovar comprovantes…",
            titulo: "Renovar comprovantes",
            acao: renovarDependentesAction,
            rotuloDoBotao: "Renovar os marcados",
            ocultos: { companyId: empresaId },
            campos: (
              <div className="flex flex-col gap-4">
                <p className="text-helper text-fg-muted">
                  O salário-família pede o atestado de vacinação (até 6 anos, todo ano) ou a frequência escolar (todo semestre); o filho sai do IRRF aos 21 anos (24 se estudante).
                </p>
                <RadioGroup
                  name="campo"
                  legenda="Renovar"
                  variante="linha"
                  valorInicial="SALARIO_FAMILIA"
                  opcoes={[
                    { valor: "SALARIO_FAMILIA", rotulo: "Comprovante do salário-família" },
                    { valor: "IRRF", rotulo: "Dependência no IRRF (estudante até 24 anos)" },
                  ]}
                />
                <CampoForm label="Vale até" htmlFor="ren-vence" required>
                  <CampoData id="ren-vence" name="vence" required />
                </CampoForm>
                <fieldset className="flex flex-col gap-2">
                  <legend className="mb-1 text-label font-medium text-fg">Dependentes</legend>
                  {renovaveis.map((d) => (
                    <Checkbox key={d.id} id={`ren-${d.id}`} name="dependenteId" value={d.id} label={`${d.name} (de ${nomeDaPessoa.get(d.personId) ?? "—"})`} />
                  ))}
                </fieldset>
              </div>
            ),
          },
        ]
      : []),
    { tipo: "acao" as const, rotulo: "Atualizar os contratos", acao: contarDependentesEmDiaAction, campos: { companyId: empresaId } },
  ];

  return (
    <CascoDaTabela
      contagem={contarItens(visiveis.length, "dependente", "dependentes")}
      filtros={<FiltrosDaTela naBarra campos={[{ chave: "colaborador", rotulo: "Colaborador", vazioLabel: "Todos", opcoes: colaboradores.map((c) => ({ value: c.id, label: c.nome })) }]} />}
      acoes={
        podeAgir ? (
          <>
            {colaboradores.length > 0 && (
              <AcaoNoAlto>
                <JanelaDeAcaoDoDp2
                  acao={cadastrarDependenteAction}
                  titulo="Cadastrar dependente"
                  apoio="Quem entra no plano de saúde, na ficha de registro e no S-1210. Para o IRRF e o salário-família, o eSocial pede o CPF."
                  rotulo="Cadastrar o dependente"
                  botao={{ rotulo: "Cadastrar dependente", variante: "primary", tamanho: "sm", icone: <Plus size={14} aria-hidden="true" /> }}
                  ocultos={{ companyId: empresaId }}
                >
                  <div className="flex flex-col gap-4">
                    <CampoForm label="Colaborador" htmlFor="dep-personId" required>
                      <EscolhaComBusca id="dep-personId" name="personId" required defaultValue={inicial} placeholder="Digite o nome…" opcoes={colaboradores.map((c) => ({ value: c.id, label: c.nome }))} />
                    </CampoForm>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <CampoForm label="Nome do dependente" htmlFor="dep-nome" required className="sm:col-span-2">
                        <Input id="dep-nome" name="nome" maxLength={180} required />
                      </CampoForm>
                      <CampoForm label="Parentesco" htmlFor="dep-parentesco">
                        <Select id="dep-parentesco" name="parentesco" defaultValue="FILHO">
                          {Object.entries(PARENTESCOS).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v}
                            </option>
                          ))}
                        </Select>
                      </CampoForm>
                      <CampoForm label="Nascimento" htmlFor="dep-nascimento">
                        <CampoData id="dep-nascimento" name="nascimento" />
                      </CampoForm>
                      <CampoForm label="CPF" htmlFor="dep-cpf" dica="Obrigatório para o IRRF e o salário-família.">
                        <CampoComMascara id="dep-cpf" name="cpf" mascara="cpf" />
                      </CampoForm>
                    </div>
                    <div className="flex flex-wrap gap-x-6 gap-y-2">
                      <Checkbox id="dep-irrf" name="irrf" label="Dependente no IRRF" />
                      <Checkbox id="dep-salarioFamilia" name="salarioFamilia" label="Salário-família (filho até 14 anos)" />
                    </div>
                  </div>
                </JanelaDeAcaoDoDp2>
              </AcaoNoAlto>
            )}
            <MenuDeAcoesDaLinha rotulo="Mais ações dos dependentes" itens={ferramentas} />
          </>
        ) : undefined
      }
    >
      {visiveis.length === 0 ? (
        <EmptyState icon={<Users />} title="Nenhum dependente cadastrado" description="Os dependentes entram no plano de saúde, na ficha de registro, no S-1210 e na conta do IRRF e do salário-família do contrato." />
      ) : (
        <TabelaPadrao>
          <table className="w-full min-w-5xl">
            <thead>
              <tr>
                <th>Colaborador</th>
                <th>Dependente</th>
                <th className={COLUNA_PELO_CONTEUDO}>Parentesco</th>
                <th className={COLUNA_PELO_CONTEUDO}>CPF</th>
                <th className={COLUNA_PELO_CONTEUDO}>Nascimento</th>
                <th className={COLUNA_PELO_CONTEUDO}>Salário-família</th>
                <th className={COLUNA_PELO_CONTEUDO}>IRRF</th>
                <CabecalhoDeAcoes />
              </tr>
            </thead>
            <tbody>
              {comPrazo.map(({ d, v }) => (
                <tr key={d.id}>
                  <td>{nomeDaPessoa.get(d.personId) ?? "—"}</td>
                  <td className="font-medium">{d.name}</td>
                  <td className={COLUNA_PELO_CONTEUDO}>{PARENTESCOS[d.relationship as keyof typeof PARENTESCOS] ?? d.relationship}</td>
                  <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{d.cpf ? formatCpf(d.cpf) : "—"}</td>
                  <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{d.birthDate ? formatCalendarDate(d.birthDate) : "—"}</td>
                  <td className={COLUNA_PELO_CONTEUDO}>
                    {v.salarioFamilia ? (
                      <>
                        <PrazoDoDependente situacao={v.salarioFamilia.situacao} vence={v.salarioFamilia.vence} hoje={hoje} />
                        <span className="block text-helper text-fg-muted">
                          {v.salarioFamilia.comprovante}
                          {v.salarioFamilia.vence ? ` · até ${dataBr(v.salarioFamilia.vence)}` : ""}
                        </span>
                      </>
                    ) : (
                      <span className="text-fg-muted">—</span>
                    )}
                  </td>
                  <td className={COLUNA_PELO_CONTEUDO}>
                    {v.irrf ? (
                      <>
                        <PrazoDoDependente situacao={v.irrf.situacao} vence={v.irrf.vence} hoje={hoje} />
                        <span className="block text-helper text-fg-muted">
                          {v.irrf.motivo}
                          {v.irrf.vence ? ` · até ${dataBr(v.irrf.vence)}` : ""}
                        </span>
                      </>
                    ) : (
                      <span className="text-fg-muted">—</span>
                    )}
                  </td>
                  <td className={`${COLUNA_PELO_CONTEUDO} text-right`}>
                    {podeAgir && (
                      <MenuDeAcoesDaLinha
                        rotulo={`Mais ações de ${d.name}`}
                        itens={[
                          {
                            tipo: "acao",
                            rotulo: "Excluir",
                            perigo: true,
                            acao: excluirDependenteAction,
                            campos: { companyId: empresaId, dependenteId: d.id },
                            confirmar: { titulo: "Excluir o dependente?", texto: `${d.name} sai dos dependentes. Quem está num plano de saúde precisa sair da adesão antes.`, rotulo: "Excluir" },
                          },
                        ]}
                      />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaPadrao>
      )}
    </CascoDaTabela>
  );
}

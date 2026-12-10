import Link from "next/link";
import { HardHat, Plus, Stethoscope, Warehouse } from "lucide-react";
import { getPrisma } from "@/lib/prisma";
import { responsaveisDeSst } from "@/lib/dp2/esocial/servidor";
import { lerAgentesComDescricao } from "@/lib/dp2/esocial/sst";
import { situacaoDoCa } from "@/lib/dp2/sst";
import { agenteDoCodigo } from "@/lib/dp2/tabelasDaConfiguracao";
import { SecaoDeConfiguracao, BlocosDeConfiguracao } from "@/components/configuracoes/SecaoDeConfiguracao";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoData } from "@/components/ui/CampoData";
import { CartaoComAbas } from "@/components/ui/CartaoComAbas";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { Selo } from "@/components/ui/Selo";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import { CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { criarAmbienteAction, criarEpiAction, criarMedicoAction, excluirAmbienteAction, excluirEpiAction, excluirMedicoAction, salvarResponsaveisDeSstAction } from "../actions";
import { editarAmbienteAction, editarEpiAction, editarMedicoAction } from "../acoes/configuracao";
import { CamposDoAmbiente, CamposDosResponsaveis } from "./campos";
import { FormularioDoBloco, JanelaDaConfiguracao, LinhaQueAbre, MenuDaLinha } from "./pecas";
import { casaComABusca, enderecoDaConfiguracao, type ContextoDaAba } from "./endereco";

const NOME_EPC_EPI: Record<string, string> = { "0": "Não se aplica", "1": "Não utiliza", "2": "Utiliza" };

export type ParametrosDaSst = { lista?: string; novo?: string; medico?: string; ambiente?: string; epi?: string; buscaSst?: string };

const LISTAS = ["medicos", "ambientes", "epi"] as const;
type Lista = (typeof LISTAS)[number];

/** Os agentes do ambiente por nome ("Ruído, Sílica livre"), com o código do que não está na lista. */
function agentesPorNome(texto: string): string {
  const { agentes } = lerAgentesComDescricao(texto);
  return agentes.map((a) => (a.descricao ? `${agenteDoCodigo(a.codigo)?.nome ?? a.codigo} (${a.descricao})` : (agenteDoCodigo(a.codigo)?.nome ?? a.codigo))).join(", ");
}

/**
 * Aba SST (CFG1, SST1): os responsáveis no alto, com o médico do PCMSO
 * escolhido da lista de médicos, e as listas Médicos · Ambientes · EPI num
 * cartão com abas. Cada lista no casco com "+ Novo", a linha abre a janela
 * para editar (CFG3) e os agentes nocivos se escolhem pelo nome (SST2).
 */
export async function AbaSst({ ctx, p }: { ctx: ContextoDaAba; p: ParametrosDaSst }) {
  const prisma = getPrisma();
  const [sst, medicos, ambientes, epis] = await Promise.all([
    responsaveisDeSst(ctx.tenantId, ctx.empresaId),
    prisma.dp2Medico.findMany({ where: { tenantId: ctx.tenantId, companyId: ctx.empresaId }, orderBy: { nome: "asc" } }),
    prisma.dp2Ambiente.findMany({ where: { tenantId: ctx.tenantId, companyId: ctx.empresaId }, orderBy: { nome: "asc" } }),
    prisma.dp2Epi.findMany({ where: { tenantId: ctx.tenantId, companyId: ctx.empresaId }, orderBy: { nome: "asc" }, include: { _count: { select: { entregas: true } } } }),
  ]);
  const lista: Lista = (LISTAS as readonly string[]).includes(p.lista ?? "") ? (p.lista as Lista) : "medicos";
  const editavel = !ctx.somenteLeitura;
  const busca = p.buscaSst ?? "";
  const aqui = (campos: Record<string, string | undefined> = {}) => enderecoDaConfiguracao(ctx.empresaDoEndereco, { aba: "sst", lista, buscaSst: p.buscaSst, ...campos });
  const daLista = (l: Lista) => enderecoDaConfiguracao(ctx.empresaDoEndereco, { aba: "sst", lista: l });
  const hoje = new Date().toISOString().slice(0, 10);
  const medicosVisiveis = medicos.filter((m) => casaComABusca(busca, m.nome, m.crm));
  const ambientesVisiveis = ambientes.filter((a) => casaComABusca(busca, a.nome, a.atividade, agentesPorNome(a.agentes)));
  const episVisiveis = epis.filter((e) => casaComABusca(busca, e.nome, e.ca));
  const medicoAberto = p.medico ? medicos.find((m) => m.id === p.medico) : undefined;
  const ambienteAberto = p.ambiente ? ambientes.find((a) => a.id === p.ambiente) : undefined;
  const epiAberto = p.epi ? epis.find((e) => e.id === p.epi) : undefined;
  const linha = (key: string, href: string, celulas: React.ReactNode) =>
    editavel ? (
      <LinhaQueAbre key={key} href={href}>
        {celulas}
      </LinhaQueAbre>
    ) : (
      <tr key={key} className="border-b border-border-soft">
        {celulas}
      </tr>
    );
  const nome = (href: string, texto: string) =>
    editavel ? (
      <Link href={href} scroll={false} className="font-medium text-fg hover:underline">
        <TextoDaCelula largura="max-w-72">{texto}</TextoDaCelula>
      </Link>
    ) : (
      <TextoDaCelula largura="max-w-72" className="font-medium">
        {texto}
      </TextoDaCelula>
    );
  const novo = (rotulo: string, qual: string) =>
    editavel && (
      <Button href={aqui({ novo: qual })} scroll={false} size="sm">
        <Plus size={14} aria-hidden /> {rotulo}
      </Button>
    );
  const buscaDaLista = (placeholder: string) => <DebouncedSearchInput paramName="buscaSst" placeholder={placeholder} aria-label={placeholder} className="w-full" />;

  return (
    <BlocosDeConfiguracao>
      <SecaoDeConfiguracao titulo="Responsáveis" descricao="O médico responsável pelo PCMSO (S-2220) e o responsável pelos registros ambientais do LTCAT (S-2240).">
        <FormularioDoBloco acao={salvarResponsaveisDeSstAction} escondidos={{ companyId: ctx.empresaId }} rotulo="Salvar responsáveis" somenteLeitura={ctx.somenteLeitura}>
          <CamposDosResponsaveis sst={sst} medicos={medicos.map((m) => ({ id: m.id, nome: m.nome, crm: m.crm, uf: m.uf }))} />
        </FormularioDoBloco>
      </SecaoDeConfiguracao>

      <CartaoComAbas
        aria-label="Cadastros de saúde e segurança"
        ativa={lista}
        abas={[
          { chave: "medicos", rotulo: "Médicos", href: daLista("medicos"), icone: <Stethoscope />, contagem: medicos.length, dica: "Os médicos que assinam o ASO" },
          { chave: "ambientes", rotulo: "Ambientes", href: daLista("ambientes"), icone: <Warehouse />, contagem: ambientes.length, dica: "Os setores do LTCAT, com os agentes nocivos" },
          { chave: "epi", rotulo: "EPI", href: daLista("epi"), icone: <HardHat />, contagem: epis.length, dica: "Os equipamentos de proteção, com o CA" },
        ]}
      >
        {lista === "medicos" && (
          <CascoDaTabela contagem={contarItens(medicosVisiveis.length, "médico", "médicos")} busca={buscaDaLista("Buscar médico")} acoes={novo("Novo médico", "medico")}>
            {medicosVisiveis.length === 0 ? (
              <EmptyState title={busca ? "Nenhum médico com essa busca" : "Nenhum médico"} description="Os médicos que assinam o ASO. No S-2220 (DP › eSocial), escolha o médico em vez de digitar nome e CRM." />
            ) : (
              <TabelaPadrao>
                <table className="w-full">
                  <thead>
                    <tr>
                      <th>Médico</th>
                      <th className={COLUNA_PELO_CONTEUDO}>CRM</th>
                      <CabecalhoDeAcoes />
                    </tr>
                  </thead>
                  <tbody>
                    {medicosVisiveis.map((m) =>
                      linha(
                        m.id,
                        aqui({ medico: m.id }),
                        <>
                          <td>{nome(aqui({ medico: m.id }), m.nome)}</td>
                          <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>
                            {m.crm}/{m.uf}
                          </td>
                          <td className={COLUNA_PELO_CONTEUDO}>
                            {editavel && <MenuDaLinha acao={excluirMedicoAction} campos={{ medicoId: m.id }} titulo="Excluir o médico?" texto={`${m.nome} sai da lista. Os ASOs já gerados ficam como estão.`} />}
                          </td>
                        </>
                      )
                    )}
                  </tbody>
                </table>
              </TabelaPadrao>
            )}
          </CascoDaTabela>
        )}
        {lista === "ambientes" && (
          <CascoDaTabela contagem={contarItens(ambientesVisiveis.length, "ambiente", "ambientes")} busca={buscaDaLista("Buscar ambiente ou agente")} acoes={novo("Novo ambiente", "ambiente")}>
            {ambientesVisiveis.length === 0 ? (
              <EmptyState title={busca ? "Nenhum ambiente com essa busca" : "Nenhum ambiente"} description="Os setores do LTCAT, com os agentes nocivos e o uso de EPC e EPI. O S-2240 do colaborador sai do ambiente escolhido." />
            ) : (
              <TabelaPadrao>
                <table className="w-full min-w-160">
                  <thead>
                    <tr>
                      <th>Ambiente</th>
                      <th>Agentes nocivos</th>
                      <th className={COLUNA_PELO_CONTEUDO}>EPC / EPI</th>
                      <CabecalhoDeAcoes />
                    </tr>
                  </thead>
                  <tbody>
                    {ambientesVisiveis.map((amb) =>
                      linha(
                        amb.id,
                        aqui({ ambiente: amb.id }),
                        <>
                          <td>
                            {nome(aqui({ ambiente: amb.id }), amb.nome)}
                            {amb.atividade && (
                              <TextoDaCelula largura="max-w-72" className="text-helper text-fg-muted" title={amb.atividade}>
                                {amb.atividade}
                              </TextoDaCelula>
                            )}
                          </td>
                          <td>{amb.agentes ? <TextoDaCelula largura="max-w-80">{agentesPorNome(amb.agentes)}</TextoDaCelula> : <span className="text-fg-muted">Sem agente nocivo</span>}</td>
                          <td className={COLUNA_PELO_CONTEUDO}>
                            {NOME_EPC_EPI[amb.usaEpc] ?? "—"} / {NOME_EPC_EPI[amb.usaEpi] ?? "—"}
                          </td>
                          <td className={COLUNA_PELO_CONTEUDO}>
                            {editavel && (
                              <MenuDaLinha
                                acao={excluirAmbienteAction}
                                campos={{ ambienteId: amb.id }}
                                titulo="Excluir o ambiente?"
                                texto={`O ambiente "${amb.nome}" sai da lista e dos contratos ligados a ele. Os S-2240 já gerados ficam como estão.`}
                              />
                            )}
                          </td>
                        </>
                      )
                    )}
                  </tbody>
                </table>
              </TabelaPadrao>
            )}
          </CascoDaTabela>
        )}
        {lista === "epi" && (
          <CascoDaTabela contagem={contarItens(episVisiveis.length, "EPI", "EPIs")} busca={buscaDaLista("Buscar EPI ou CA")} acoes={novo("Novo EPI", "epi")}>
            {episVisiveis.length === 0 ? (
              <EmptyState title={busca ? "Nenhum EPI com essa busca" : "Nenhum EPI"} description="O EPI com o número do CA e a validade. A entrega a cada colaborador e a ficha para assinatura ficam em DP › Colaboradores." />
            ) : (
              <TabelaPadrao>
                <table className="w-full min-w-160">
                  <thead>
                    <tr>
                      <th>EPI</th>
                      <th className={COLUNA_PELO_CONTEUDO}>CA</th>
                      <th>Validade do CA</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Entregas</th>
                      <CabecalhoDeAcoes />
                    </tr>
                  </thead>
                  <tbody>
                    {episVisiveis.map((e) => {
                      const ca = situacaoDoCa(e.validadeCa ? e.validadeCa.toISOString().slice(0, 10) : null, hoje);
                      return linha(
                        e.id,
                        aqui({ epi: e.id }),
                        <>
                          <td>{nome(aqui({ epi: e.id }), e.nome)}</td>
                          <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{e.ca}</td>
                          <td>
                            {/* Selo só no que pede atenção (X20): o CA vencido ou perto de vencer. */}
                            {ca.tom === "vencido" || ca.tom === "vence" ? <Selo tom={ca.tom === "vencido" ? "perigo" : "atencao"}>{ca.texto}</Selo> : <span className="text-fg-muted">{ca.texto}</span>}
                          </td>
                          <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{e._count.entregas}</td>
                          <td className={COLUNA_PELO_CONTEUDO}>
                            {editavel && (
                              <MenuDaLinha
                                acao={excluirEpiAction}
                                campos={{ epiId: e.id }}
                                titulo="Excluir o EPI?"
                                texto={`O EPI "${e.nome}" sai da lista da empresa.`}
                                travado={e._count.entregas > 0 ? "Já entregue a colaboradores: a ficha de controle precisa dele." : null}
                              />
                            )}
                          </td>
                        </>
                      );
                    })}
                  </tbody>
                </table>
              </TabelaPadrao>
            )}
          </CascoDaTabela>
        )}
      </CartaoComAbas>

      {editavel && (p.novo === "medico" || medicoAberto) && (
        <JanelaDaConfiguracao
          titulo={medicoAberto ? `Médico: ${medicoAberto.nome}` : "Novo médico"}
          acao={medicoAberto ? editarMedicoAction : criarMedicoAction}
          rotulo={medicoAberto ? "Salvar alterações" : "Cadastrar médico"}
          fecharHref={aqui()}
          largura="max-w-lg"
        >
          <input type="hidden" name={medicoAberto ? "medicoId" : "companyId"} value={medicoAberto ? medicoAberto.id : ctx.empresaId} />
          <CampoForm label="Nome" htmlFor="med-nome">
            <Input id="med-nome" name="nome" maxLength={70} defaultValue={medicoAberto?.nome ?? ""} required />
          </CampoForm>
          <div className="grid gap-4 sm:grid-cols-2">
            <CampoForm label="CRM" htmlFor="med-crm">
              <Input id="med-crm" name="crm" inputMode="numeric" maxLength={10} defaultValue={medicoAberto?.crm ?? ""} required />
            </CampoForm>
            <CampoForm label="UF do CRM" htmlFor="med-uf">
              <Input id="med-uf" name="uf" maxLength={2} defaultValue={medicoAberto?.uf ?? ""} required />
            </CampoForm>
          </div>
        </JanelaDaConfiguracao>
      )}
      {editavel && (p.novo === "ambiente" || ambienteAberto) && (
        <JanelaDaConfiguracao
          titulo={ambienteAberto ? `Ambiente: ${ambienteAberto.nome}` : "Novo ambiente de trabalho"}
          acao={ambienteAberto ? editarAmbienteAction : criarAmbienteAction}
          rotulo={ambienteAberto ? "Salvar alterações" : "Cadastrar ambiente"}
          fecharHref={aqui()}
        >
          <input type="hidden" name={ambienteAberto ? "ambienteId" : "companyId"} value={ambienteAberto ? ambienteAberto.id : ctx.empresaId} />
          <CamposDoAmbiente ambiente={ambienteAberto ? { nome: ambienteAberto.nome, atividade: ambienteAberto.atividade, agentes: ambienteAberto.agentes, usaEpc: ambienteAberto.usaEpc, usaEpi: ambienteAberto.usaEpi } : undefined} />
        </JanelaDaConfiguracao>
      )}
      {editavel && (p.novo === "epi" || epiAberto) && (
        <JanelaDaConfiguracao titulo={epiAberto ? `EPI: ${epiAberto.nome}` : "Novo EPI"} acao={epiAberto ? editarEpiAction : criarEpiAction} rotulo={epiAberto ? "Salvar alterações" : "Cadastrar EPI"} fecharHref={aqui()} largura="max-w-lg">
          <input type="hidden" name={epiAberto ? "epiId" : "companyId"} value={epiAberto ? epiAberto.id : ctx.empresaId} />
          <CampoForm label="Nome" htmlFor="epi-nome">
            <Input id="epi-nome" name="nome" maxLength={120} placeholder="Luva térmica" defaultValue={epiAberto?.nome ?? ""} required />
          </CampoForm>
          <div className="grid gap-4 sm:grid-cols-2">
            <CampoForm label="Número do CA" htmlFor="epi-ca" dica={epiAberto && epiAberto._count.entregas > 0 ? "Já entregue: o CA novo é outro EPI." : "O Certificado de Aprovação, só números."}>
              <Input id="epi-ca" name="ca" inputMode="numeric" maxLength={10} defaultValue={epiAberto?.ca ?? ""} readOnly={!!epiAberto && epiAberto._count.entregas > 0} required />
            </CampoForm>
            <CampoForm label="Validade do CA" htmlFor="epi-validade">
              <CampoData id="epi-validade" name="validadeCa" defaultValue={epiAberto?.validadeCa ? epiAberto.validadeCa.toISOString().slice(0, 10) : undefined} />
            </CampoForm>
          </div>
        </JanelaDaConfiguracao>
      )}
    </BlocosDeConfiguracao>
  );
}

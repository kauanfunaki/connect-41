import Link from "next/link";
import { getPrisma } from "@/lib/prisma";
import { responsaveisDeSst } from "@/lib/dp2/esocial/servidor";
import { lerAgentesComDescricao } from "@/lib/dp2/esocial/sst";
import { situacaoDoCa } from "@/lib/dp2/sst";
import { agenteDoCodigo } from "@/lib/dp2/tabelasDaConfiguracao";
import { SecaoDeConfiguracao, BlocosDeConfiguracao } from "@/components/configuracoes/SecaoDeConfiguracao";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoData } from "@/components/ui/CampoData";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { Selo } from "@/components/ui/Selo";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { SubtituloComDica } from "@/components/dp2/Secao";
import { CampoComMascara } from "@/components/dp2/CampoComMascara";
import { CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { criarAmbienteAction, criarEpiAction, criarMedicoAction, excluirAmbienteAction, excluirEpiAction, excluirMedicoAction, salvarResponsaveisDeSstAction } from "../actions";
import { editarAmbienteAction, editarEpiAction, editarMedicoAction } from "../acoes/configuracao";
import { CamposDoAmbiente, CamposDosResponsaveis } from "./campos";
import { FormularioDoBloco, JanelaDaConfiguracao, LinhaQueAbre, MenuDaLinha } from "./pecas";
import { casaComABusca, enderecoDaConfiguracao, type ContextoDaAba } from "./endereco";
import { CadastrarNaSst, type TipoDaSst } from "./cadastrarNaSst";

const NOME_EPC_EPI: Record<string, string> = { "0": "Não se aplica", "1": "Não utiliza", "2": "Utiliza" };

export type ParametrosDaSst = { tipoSst?: string; novo?: string; medico?: string; ambiente?: string; epi?: string; buscaSst?: string };

const TIPOS = ["medico", "ambiente", "epi"] as const satisfies readonly TipoDaSst[];
const NOME_DO_TIPO: Record<TipoDaSst, string> = { medico: "Médico", ambiente: "Ambiente", epi: "EPI" };

type LinhaDaSst = { tipo: TipoDaSst; id: string; nome: string; apoio?: string | null; href: string; busca: (string | null | undefined)[]; detalhe: React.ReactNode; menu: React.ReactNode };

/** Os agentes do ambiente por nome ("Ruído, Sílica livre"), com o código do que não está na lista. */
function agentesPorNome(texto: string): string {
  const { agentes } = lerAgentesComDescricao(texto);
  return agentes.map((a) => (a.descricao ? `${agenteDoCodigo(a.codigo)?.nome ?? a.codigo} (${a.descricao})` : (agenteDoCodigo(a.codigo)?.nome ?? a.codigo))).join(", ");
}

/**
 * Aba SST (CFG1, SST1): os responsáveis no alto, com o médico do PCMSO
 * escolhido da lista de médicos, e os médicos, ambientes e EPIs embaixo. A
 * linha abre a janela para editar (CFG3) e os agentes nocivos se escolhem pelo
 * nome (SST2).
 *
 * Desde 15/12/2026 (MEL-1349) é uma lista só, no casco, com o tipo no Filtros
 * (`?tipoSst=`) ao lado da busca, no lugar das abas Médicos · Ambientes · EPI.
 * O "+ Cadastrar ▾" escolhe o tipo e abre a janela dele; a linha abre a janela
 * do tipo do registro. As ações de servidor são as mesmas de antes.
 */
export async function AbaSst({ ctx, p }: { ctx: ContextoDaAba; p: ParametrosDaSst }) {
  const prisma = getPrisma();
  const [sst, medicos, ambientes, epis] = await Promise.all([
    responsaveisDeSst(ctx.tenantId, ctx.empresaId),
    prisma.dp2Medico.findMany({ where: { tenantId: ctx.tenantId, companyId: ctx.empresaId }, orderBy: { nome: "asc" } }),
    prisma.dp2Ambiente.findMany({ where: { tenantId: ctx.tenantId, companyId: ctx.empresaId }, orderBy: { nome: "asc" } }),
    prisma.dp2Epi.findMany({ where: { tenantId: ctx.tenantId, companyId: ctx.empresaId }, orderBy: { nome: "asc" }, include: { _count: { select: { entregas: true } } } }),
  ]);
  // O tipo no Filtros (15/12/2026, MEL-1349).
  const tipo: TipoDaSst | "" = (TIPOS as readonly string[]).includes(p.tipoSst ?? "") ? (p.tipoSst as TipoDaSst) : "";
  const editavel = !ctx.somenteLeitura;
  const busca = p.buscaSst ?? "";
  const aqui = (campos: Record<string, string | undefined> = {}) => enderecoDaConfiguracao(ctx.empresaDoEndereco, { aba: "sst", tipoSst: tipo || undefined, buscaSst: p.buscaSst, ...campos });
  const hoje = new Date().toISOString().slice(0, 10);
  const contagens: Record<TipoDaSst, number> = { medico: medicos.length, ambiente: ambientes.length, epi: epis.length };
  const medicoAberto = p.medico ? medicos.find((m) => m.id === p.medico) : undefined;
  const ambienteAberto = p.ambiente ? ambientes.find((a) => a.id === p.ambiente) : undefined;
  const epiAberto = p.epi ? epis.find((e) => e.id === p.epi) : undefined;
  // A lista única: médicos, ambientes e EPIs, cada linha com o detalhe do tipo e
  // o excluir dele; a linha abre a janela do tipo.
  const linhas: LinhaDaSst[] = [
    ...medicos.map(
      (m): LinhaDaSst => ({
        tipo: "medico",
        id: m.id,
        nome: m.nome,
        href: aqui({ medico: m.id }),
        busca: [m.nome, m.crm],
        detalhe: (
          <span className="tabular-nums">
            CRM {m.crm}/{m.uf}
          </span>
        ),
        menu: <MenuDaLinha acao={excluirMedicoAction} campos={{ medicoId: m.id }} titulo="Excluir o médico?" texto={`${m.nome} sai da lista. Os ASOs já gerados ficam como estão.`} />,
      })
    ),
    ...ambientes.map(
      (amb): LinhaDaSst => ({
        tipo: "ambiente",
        id: amb.id,
        nome: amb.nome,
        apoio: amb.atividade,
        href: aqui({ ambiente: amb.id }),
        busca: [amb.nome, amb.atividade, agentesPorNome(amb.agentes)],
        detalhe: (
          <span className="flex flex-col items-center">
            {amb.agentes ? <TextoDaCelula largura="max-w-80">{agentesPorNome(amb.agentes)}</TextoDaCelula> : <span className="text-fg-muted">Sem agente nocivo</span>}
            <span className="text-helper text-fg-muted">
              EPC: {NOME_EPC_EPI[amb.usaEpc] ?? "—"} · EPI: {NOME_EPC_EPI[amb.usaEpi] ?? "—"}
            </span>
          </span>
        ),
        menu: (
          <MenuDaLinha
            acao={excluirAmbienteAction}
            campos={{ ambienteId: amb.id }}
            titulo="Excluir o ambiente?"
            texto={`O ambiente "${amb.nome}" sai da lista e dos contratos ligados a ele. Os S-2240 já gerados ficam como estão.`}
          />
        ),
      })
    ),
    ...epis.map((e): LinhaDaSst => {
      const ca = situacaoDoCa(e.validadeCa ? e.validadeCa.toISOString().slice(0, 10) : null, hoje);
      return {
        tipo: "epi",
        id: e.id,
        nome: e.nome,
        href: aqui({ epi: e.id }),
        busca: [e.nome, e.ca],
        detalhe: (
          <span className="inline-flex flex-wrap items-center justify-center gap-2">
            <span className="tabular-nums">CA {e.ca}</span>
            {/* Selo só no que pede atenção (X20): o CA vencido ou perto de vencer. */}
            {ca.tom === "vencido" || ca.tom === "vence" ? <Selo tom={ca.tom === "vencido" ? "perigo" : "atencao"}>{ca.texto}</Selo> : <span className="text-fg-muted">{ca.texto}</span>}
            <span className="text-fg-muted">· {contarItens(e._count.entregas, "entrega", "entregas")}</span>
          </span>
        ),
        menu: (
          <MenuDaLinha
            acao={excluirEpiAction}
            campos={{ epiId: e.id }}
            titulo="Excluir o EPI?"
            texto={`O EPI "${e.nome}" sai da lista da empresa.`}
            travado={e._count.entregas > 0 ? "Já entregue a colaboradores: a ficha de controle precisa dele." : null}
          />
        ),
      };
    }),
  ].filter((l) => (!tipo || l.tipo === tipo) && casaComABusca(busca, ...l.busca));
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

  return (
    <BlocosDeConfiguracao>
      <SecaoDeConfiguracao titulo="Responsáveis" descricao="O médico responsável pelo PCMSO (S-2220) e o responsável pelos registros ambientais do LTCAT (S-2240).">
        <FormularioDoBloco acao={salvarResponsaveisDeSstAction} escondidos={{ companyId: ctx.empresaId }} rotulo="Salvar responsáveis" somenteLeitura={ctx.somenteLeitura}>
          <CamposDosResponsaveis sst={sst} medicos={medicos.map((m) => ({ id: m.id, nome: m.nome, crm: m.crm, uf: m.uf }))} />
        </FormularioDoBloco>
      </SecaoDeConfiguracao>

      <section className="flex flex-col gap-3">
        <SubtituloComDica titulo="Médicos, ambientes e EPI" dica="Os médicos que assinam o ASO (S-2220), os ambientes do LTCAT com os agentes nocivos (S-2240) e os EPIs com o CA. Numa lista só, com o tipo no Filtros." />
        <CascoDaTabela
          contagem={contarItens(linhas.length, "cadastro", "cadastros")}
          busca={<DebouncedSearchInput paramName="buscaSst" placeholder="Buscar nome, CRM, agente ou CA" aria-label="Buscar médico, ambiente ou EPI" className="w-full" />}
          filtros={
            <FiltrosDaTela
              naBarra
              campos={[
                {
                  chave: "tipoSst",
                  rotulo: "Tipo",
                  vazioLabel: "Todos",
                  opcoes: TIPOS.map((t) => ({ value: t, label: NOME_DO_TIPO[t], n: contagens[t] })),
                },
              ]}
            />
          }
          acoes={editavel && <CadastrarNaSst hrefs={{ medico: aqui({ novo: "medico" }), ambiente: aqui({ novo: "ambiente" }), epi: aqui({ novo: "epi" }) }} />}
        >
          {linhas.length === 0 ? (
            <EmptyState
              title={busca || tipo ? "Nada com essa busca" : "Nenhum médico, ambiente ou EPI"}
              description={
                busca || tipo
                  ? "Confira o termo ou tire o filtro de tipo."
                  : "Os médicos que assinam o ASO, os ambientes do LTCAT com os agentes nocivos e os EPIs com o CA. No S-2220 (DP › eSocial), escolha o médico em vez de digitar nome e CRM."
              }
            />
          ) : (
            <TabelaPadrao>
              <table className="w-full min-w-160">
                <thead>
                  <tr>
                    <th>Nome</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Tipo</th>
                    <th>Detalhe</th>
                    <CabecalhoDeAcoes />
                  </tr>
                </thead>
                <tbody>
                  {linhas.map((l) =>
                    linha(
                      `${l.tipo}-${l.id}`,
                      l.href,
                      <>
                        <td>
                          {nome(l.href, l.nome)}
                          {l.apoio && (
                            <TextoDaCelula largura="max-w-72" className="text-helper text-fg-muted" title={l.apoio}>
                              {l.apoio}
                            </TextoDaCelula>
                          )}
                        </td>
                        <td className={COLUNA_PELO_CONTEUDO}>
                          <Selo tom="neutro">{NOME_DO_TIPO[l.tipo]}</Selo>
                        </td>
                        <td>{l.detalhe}</td>
                        <td className={COLUNA_PELO_CONTEUDO}>{editavel && l.menu}</td>
                      </>
                    )
                  )}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
        </CascoDaTabela>
      </section>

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
              <CampoComMascara id="med-crm" name="crm" mascara="digitos" maxDigitos={10} defaultValue={medicoAberto?.crm ?? ""} required />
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
              <CampoComMascara id="epi-ca" name="ca" mascara="digitos" maxDigitos={10} defaultValue={epiAberto?.ca ?? ""} readOnly={!!epiAberto && epiAberto._count.entregas > 0} required />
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

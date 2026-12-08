import { Building2 } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { EmptyState } from "@/components/ui/EmptyState";
import { CampoForm } from "@/components/ui/CampoForm";
import { Select } from "@/components/ui/Select";
import { Input } from "@/components/ui/Input";
import { Checkbox } from "@/components/ui/Checkbox";
import { Aviso } from "@/components/ui/Aviso";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { FormularioDoDp2 } from "@/components/dp2/Formulario";
import { Secao, TD, TH, TR } from "@/components/dp2/Secao";
import { TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { horasDoHorario, NOMES_DOS_DIAS } from "@/lib/dp2/horarios";
import { getPrisma } from "@/lib/prisma";
import { configDaEmpresa } from "@/lib/dp2/servidor";
import { responsaveisDeSst } from "@/lib/dp2/esocial/servidor";
import { aliquotaPatronal } from "@/lib/dp2/mensal";
import { abrirTelaDeEmpresaDoDp2, brl } from "@/lib/dp2/tela";
import { Button } from "@/components/ui/Button";
import { FORMAS_DE_PAGAMENTO, PASSOS_DE_ARREDONDAMENTO } from "@/lib/dp2/parametrosDaEmpresa";
import { nomeExibicao } from "@/lib/companyName";
import { CampoDeEmpresa } from "@/components/shared/CampoDeEmpresa";
import { opcoesDeEmpresa } from "@/lib/empresas/opcoesDoSeletor";
import { aplicarPerfilDeEmpresaAction, criarFuncaoAction, excluirFuncaoAction, excluirPerfilDeEmpresaAction, salvarCargoDoDp2Action, salvarPerfilDeEmpresaAction } from "../actions";
import { criarAmbienteAction, criarEpiAction, criarHorarioAction, criarMedicoAction, criarNivelAction, excluirNivelAction, excluirAmbienteAction, excluirEpiAction, excluirMedicoAction, excluirHorarioAction, salvarConfigDaEmpresaAction, salvarResponsaveisDeSstAction } from "../actions";
import { situacaoDoCa } from "@/lib/dp2/sst";
import { lerFaixas } from "@/lib/dp2/niveis";
import { contribuicaoPatronal, faixasGravadas, vencimentoPatronal } from "@/lib/dp2/grcsu";
import { Textarea } from "@/components/ui/Textarea";
import { REGRAS_MOVEIS, dataNoAno, ehRegraMovel, feriadosDaEmpresa } from "@/lib/dp2/feriados";
import { FERIADOS_DO_BRASIL } from "@/lib/dp2/feriadosDoBrasil";
import { cadastrarFeriadoAction, excluirFeriadoAction, importarFeriadosAction } from "../actions";
import { CampoData } from "@/components/ui/CampoData";
import { Selo } from "@/components/ui/Selo";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

const NOME_EPC_EPI: Record<string, string> = { "0": "Não se aplica", "1": "Não utiliza", "2": "Utiliza" };

const fmt = (v: number, casas = 2) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: 4 }).format(v);

/** Como o DP 2 calcula a empresa em foco (11/11/2026): convenção coletiva e encargos patronais. */
export default async function ConfiguracaoDaEmpresaNoDp2({ searchParams }: { searchParams: Promise<{ empresa?: string; feriados?: string }> }) {
  const params = await searchParams;
  const tela = await abrirTelaDeEmpresaDoDp2("dp2_configuracao", params.empresa);
  const cabecalho = <PageHeader title="Configuração da empresa" />;
  if (!tela.empresa) {
    return (
      <PageContainer>
        {cabecalho}
        <FiltroDaEmpresa foco={tela.foco} />
        {tela.temEmpresas ? <EscolhaAEmpresa escolha={tela.escolha} /> : <EmptyState icon={<Building2 />} title="Nenhuma empresa ativa" />}
      </PageContainer>
    );
  }
  const [cfg, convencoes, sst, horarios] = await Promise.all([
    configDaEmpresa(tela.tenantId, tela.empresa.id),
    getPrisma().dp2Convencao.findMany({ where: { tenantId: tela.tenantId, ativa: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true } }),
    responsaveisDeSst(tela.tenantId, tela.empresa.id),
    // Horários de trabalho (funcionalidade-752), com quantos contratos usam cada um.
    getPrisma().dp2Horario.findMany({ where: { tenantId: tela.tenantId, companyId: tela.empresa.id }, orderBy: { nome: "asc" } }),
  ]);
  const usoDoHorario = new Map(
    (
      await getPrisma().dp2Vinculo.groupBy({ by: ["horarioId"], where: { tenantId: tela.tenantId, horarioId: { in: horarios.map((h) => h.id) } }, _count: { _all: true } })
    ).map((g) => [g.horarioId, g._count._all])
  );
  const patronal = aliquotaPatronal(cfg.empresa, new Date().getUTCFullYear());
  // Parâmetros (funcionalidade-758): as empresas do mesmo CNPJ raiz (centralizadora), as centralizadas
  // nesta, os perfis do escritório e os cargos e funções da empresa.
  const raiz = (tela.empresa.cnpj ?? "").replace(/\D/g, "").slice(0, 8);
  const [doGrupo, configsCentralizadas, perfis, cargos, funcoes] = await Promise.all([
    raiz.length === 8
      ? getPrisma().company.findMany({ where: { tenantId: tela.tenantId, id: { not: tela.empresa.id } }, select: { id: true, cnpj: true, name: true, tradeName: true, displayName: true, logoUrl: true, parentCompanyId: true } })
      : Promise.resolve([]),
    getPrisma().dp2EmpresaConfig.findMany({ where: { tenantId: tela.tenantId, centralizadoraId: tela.empresa.id }, select: { companyId: true } }),
    getPrisma().dp2PerfilDeEmpresa.findMany({ where: { tenantId: tela.tenantId }, orderBy: { nome: "asc" }, select: { id: true, nome: true } }),
    getPrisma().cargo.findMany({ where: { tenantId: tela.tenantId, companyId: tela.empresa.id, active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, cbo: true, _count: { select: { people: true } } } }),
    getPrisma().dp2Funcao.findMany({ where: { tenantId: tela.tenantId, companyId: tela.empresa.id }, orderBy: { nome: "asc" } }),
  ]);
  const mesmaRaiz = doGrupo.filter((c) => (c.cnpj ?? "").replace(/\D/g, "").slice(0, 8) === raiz).map((c) => ({ id: c.id, nome: nomeExibicao(c), cnpj: c.cnpj, logoUrl: c.logoUrl, parentCompanyId: c.parentCompanyId }));
  const centralizadas = doGrupo.filter((c) => configsCentralizadas.some((x) => x.companyId === c.id)).map((c) => ({ id: c.id, nome: nomeExibicao(c) }));
  const usoDaFuncao = new Map(
    (await getPrisma().dp2Vinculo.groupBy({ by: ["funcaoId"], where: { tenantId: tela.tenantId, funcaoId: { in: funcoes.map((f) => f.id) } }, _count: { _all: true } })).map((g) => [g.funcaoId, g._count._all])
  );
  // Cadastros de SST (funcionalidade-761): ambientes de trabalho e EPIs.
  const [ambientes, epis, medicos] = await Promise.all([
    getPrisma().dp2Ambiente.findMany({ where: { tenantId: tela.tenantId, companyId: tela.empresa.id }, orderBy: { nome: "asc" } }),
    getPrisma().dp2Epi.findMany({ where: { tenantId: tela.tenantId, companyId: tela.empresa.id }, orderBy: { nome: "asc" }, include: { _count: { select: { entregas: true } } } }),
    getPrisma().dp2Medico.findMany({ where: { tenantId: tela.tenantId, companyId: tela.empresa.id }, orderBy: { nome: "asc" } }),
  ]);
  const hoje = new Date().toISOString().slice(0, 10);
  // Feriados estaduais e municipais (funcionalidade-863): a base do Connect e os cadastrados, os desta empresa no ano.
  // O ano da lista vem do endereço (08/12/2026): em dezembro o DP já cadastra e confere os do ano seguinte.
  const anoDeHoje = Number(hoje.slice(0, 4));
  const anoPedido = Number(params.feriados);
  const anoDosFeriados = Number.isInteger(anoPedido) && Math.abs(anoPedido - anoDeHoje) <= 5 ? anoPedido : anoDeHoje;
  const linkDoAno = (ano: number) => `/dp2/configuracao?${params.empresa ? `empresa=${encodeURIComponent(params.empresa)}&` : ""}feriados=${ano}`;
  const fichaDoLocal = await getPrisma().company.findFirst({ where: { id: tela.empresa.id, tenantId: tela.tenantId }, select: { stateCode: true, city: true, codMunicipioIbge: true } });
  const empresaComLocal = { uf: fichaDoLocal?.stateCode?.toUpperCase() ?? null, cidade: fichaDoLocal?.city ?? null, ibge: fichaDoLocal?.codMunicipioIbge ?? null };
  const localDaEmpresa = empresaComLocal.uf ? `${empresaComLocal.cidade ? `${empresaComLocal.cidade}/` : ""}${empresaComLocal.uf}${empresaComLocal.ibge ? ` (IBGE ${empresaComLocal.ibge})` : " (sem o código IBGE do município)"}` : "sem UF no cadastro";
  const feriadosCadastrados = empresaComLocal.uf ? await getPrisma().dp2Feriado.findMany({ where: { tenantId: tela.tenantId, uf: empresaComLocal.uf } }) : [];
  const feriadosDaEmpresaNoAno = feriadosDaEmpresa(
    [
      ...feriadosCadastrados.map((f) => ({
        id: f.id as string | undefined,
        nome: f.nome,
        uf: f.uf,
        codMunicipioIbge: f.codMunicipioIbge,
        municipio: f.municipio,
        data: f.data ? f.data.toISOString().slice(0, 10) : null,
        fixo: f.fixo,
        regra: ehRegraMovel(f.regra) ? f.regra : null,
        lei: "",
      })),
      ...FERIADOS_DO_BRASIL.map((f) => ({ ...f, id: undefined as string | undefined, municipio: f.municipio ?? null })),
    ],
    { uf: empresaComLocal.uf, codMunicipioIbge: empresaComLocal.ibge, cidade: empresaComLocal.cidade }
  )
    .map((f) => ({ ...f, dataNoAno: dataNoAno(f, anoDosFeriados) }))
    .filter((f): f is typeof f & { dataNoAno: string } => f.dataNoAno !== null)
    .sort((a, b) => a.dataNoAno.localeCompare(b.dataNoAno));
  const rotina = await getPrisma().dp2EmpresaConfig.findFirst({ where: { tenantId: tela.tenantId, companyId: tela.empresa.id }, select: { rotinaDia: true, rotinaCalcular: true, rotinaUltima: true } });
  // Contribuição sindical patronal (funcionalidade-774): o sindicato, a opção, o capital e a conta.
  const [sindicatosPatronais, cfgSindical, fichaDaEmpresa] = await Promise.all([
    getPrisma().dp2SindicatoPatronal.findMany({ where: { tenantId: tela.tenantId }, orderBy: { nome: "asc" } }),
    getPrisma().dp2EmpresaConfig.findFirst({ where: { tenantId: tela.tenantId, companyId: tela.empresa.id }, select: { sindicatoPatronalId: true, recolhePatronal: true, capitalSindical: true } }),
    getPrisma().company.findFirst({ where: { id: tela.empresa.id, tenantId: tela.tenantId }, select: { capitalSocial: true } }),
  ]);
  const sindicatoDaEmpresa = sindicatosPatronais.find((x) => x.id === cfgSindical?.sindicatoPatronalId) ?? null;
  const capitalParaSindical = cfgSindical?.capitalSindical != null ? Number(cfgSindical.capitalSindical) : fichaDaEmpresa?.capitalSocial != null ? Number(fichaDaEmpresa.capitalSocial) : null;
  const patronalSindical =
    sindicatoDaEmpresa && capitalParaSindical
      ? contribuicaoPatronal(capitalParaSindical, faixasGravadas(sindicatoDaEmpresa.faixas), sindicatoDaEmpresa.minimo !== null ? Number(sindicatoDaEmpresa.minimo) : null)
      : null;
  const anoAtual = Number(hoje.slice(0, 4));
  // Níveis salariais (funcionalidade-760), com quantos contratos usam cada um.
  const niveis = await getPrisma().dp2NivelSalarial.findMany({ where: { tenantId: tela.tenantId, companyId: tela.empresa.id }, orderBy: { nome: "asc" } });
  const usoDoNivel = new Map(
    (await getPrisma().dp2Vinculo.groupBy({ by: ["nivelId"], where: { tenantId: tela.tenantId, nivelId: { in: niveis.map((nv) => nv.id) } }, _count: { _all: true } })).map((g) => [g.nivelId, g._count._all])
  );

  return (
    <PageContainer>
      {cabecalho}
      <FiltroDaEmpresa foco={tela.foco} />
      {!cfg.configurada && (
        <Aviso tom="info" className="mb-5">
          Esta empresa ainda não foi configurada: o cálculo usa a CLT (hora extra 50% e 100%, noturno 20%), RAT 2%, FAP 1 e terceiros 5,8%.
        </Aviso>
      )}
      <Secao titulo={tela.empresa.nome} detalhe={`Patronal ${fmt(patronal)}% sobre a folha${cfg.empresa.patronalNoDas ? " (no DAS)" : ""} + FGTS`}>
        {tela.podeAgir ? (
          <FormularioDoDp2 acao={salvarConfigDaEmpresaAction} rotulo="Salvar configuração">
            <input type="hidden" name="companyId" value={tela.empresa.id} />
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <CampoForm
                label="Convenção coletiva"
                htmlFor="convencaoId"
                className="sm:col-span-2"
                dica="Cadastre em DP › Convenções coletivas."
              >
                <Select id="convencaoId" name="convencaoId" defaultValue={cfg.convencaoId ?? ""}>
                  <option value="">Sem convenção (CLT)</option>
                  {convencoes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </Select>
              </CampoForm>
              <CampoForm label="RAT (%)" htmlFor="ratAliquota" dica="1, 2 ou 3, pelo CNAE.">
                <Input id="ratAliquota" name="ratAliquota" inputMode="decimal" defaultValue={fmt(cfg.empresa.ratAliquota)} />
              </CampoForm>
              <CampoForm label="FAP" htmlFor="fap" dica="Entre 0,5 e 2.">
                <Input id="fap" name="fap" inputMode="decimal" defaultValue={fmt(cfg.empresa.fap, 4)} />
              </CampoForm>
              <CampoForm label="Terceiros (%)" htmlFor="terceirosAliquota" dica="Salário-educação, Sistema S… (FPAS).">
                <Input id="terceirosAliquota" name="terceirosAliquota" inputMode="decimal" defaultValue={fmt(cfg.empresa.terceirosAliquota)} />
              </CampoForm>
            </div>
            <h3 className="text-fs-3 font-semibold text-fg mt-5 mb-2">eSocial</h3>
            <div className="grid gap-4 sm:grid-cols-3">
              <CampoForm label="FPAS" htmlFor="fpas" dica="3 dígitos, da atividade (515 é comércio).">
                <Input id="fpas" name="fpas" inputMode="numeric" maxLength={3} placeholder="515" defaultValue={cfg.esocial?.fpas ?? ""} />
              </CampoForm>
              <CampoForm label="Código de terceiros" htmlFor="codTercs">
                <Input id="codTercs" name="codTercs" inputMode="numeric" maxLength={4} placeholder="0115" defaultValue={cfg.esocial?.codTercs ?? ""} />
              </CampoForm>
              <CampoForm label="Classificação tributária" htmlFor="classTrib" dica="Tabela 8. Vazio: pelo regime (Simples 01/02, MEI 04, demais 99). Simples com o anexo IV junto de outros anexos: 03, com as receitas do mês na apuração.">
                <Input id="classTrib" name="classTrib" inputMode="numeric" maxLength={2} defaultValue={cfg.esocial?.classTrib ?? ""} />
              </CampoForm>
            </div>

                <h3 className="text-fs-3 font-semibold text-fg mt-5 mb-2">Conta pagadora (de onde sai o salário no arquivo do banco)</h3>
                <div className="grid gap-4 grid-cols-[90px_1fr_70px] sm:grid-cols-[90px_1fr_70px_1.3fr_70px]">
                  <CampoForm label="Banco" htmlFor="bancoCodigo" dica="O código de 3 dígitos do banco.">
                    <Input id="bancoCodigo" name="bancoCodigo" inputMode="numeric" maxLength={3} placeholder="341" defaultValue={cfg.pagadora?.bancoCodigo ?? ""} />
                  </CampoForm>
                  <CampoForm label="Agência" htmlFor="agencia">
                    <Input id="agencia" name="agencia" inputMode="numeric" maxLength={10} defaultValue={cfg.pagadora?.agencia ?? ""} />
                  </CampoForm>
                  <CampoForm label="Dígito" htmlFor="agenciaDigito">
                    <Input id="agenciaDigito" name="agenciaDigito" maxLength={2} defaultValue={cfg.pagadora?.agenciaDigito ?? ""} />
                  </CampoForm>
                  <CampoForm label="Conta" htmlFor="conta">
                    <Input id="conta" name="conta" inputMode="numeric" maxLength={20} defaultValue={cfg.pagadora?.conta ?? ""} />
                  </CampoForm>
                  <CampoForm label="Dígito" htmlFor="contaDigito">
                    <Input id="contaDigito" name="contaDigito" maxLength={2} defaultValue={cfg.pagadora?.contaDigito ?? ""} />
                  </CampoForm>
                </div>
            <CampoForm label="Convênio de pagamentos" htmlFor="convenio" className="mt-4 max-w-sm" dica="O código que o banco dá à empresa para o pagamento por arquivo.">
              <Input id="convenio" name="convenio" maxLength={20} defaultValue={cfg.pagadora?.convenio ?? ""} />
            </CampoForm>
            <div className="mt-4">
              <Checkbox
                id="patronalNoDas"
                name="patronalNoDas"
                defaultChecked={cfg.empresa.patronalNoDas}
                label="Simples Nacional com a contribuição patronal no DAS (anexos I, II, III e V)"
              />
            </div>
            <div className="mt-3">
              <Checkbox
                id="pisSobreFolha"
                name="pisSobreFolha"
                defaultChecked={cfg.pisSobreFolha}
                label="Entidade sem fins lucrativos: PIS de 1% sobre a folha de salários"
                helper="Entra na apuração da competência, com as compensações de PIS do mês."
              />
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <CampoForm label="Adiantamento (% do salário)" htmlFor="adiantamentoPercentual" dica="O vale do meio do mês (40% é o comum). Em branco, a empresa não paga adiantamento.">
                <Input
                  id="adiantamentoPercentual"
                  name="adiantamentoPercentual"
                  inputMode="decimal"
                  defaultValue={cfg.adiantamento ? fmt(cfg.adiantamento.percentual) : ""}
                />
              </CampoForm>
              <CampoForm label="Dia do adiantamento" htmlFor="adiantamentoDia">
                <Input id="adiantamentoDia" name="adiantamentoDia" inputMode="numeric" maxLength={2} defaultValue={cfg.adiantamento ? String(cfg.adiantamento.dia) : ""} />
              </CampoForm>
            </div>
            <h3 className="text-fs-3 font-semibold text-fg mt-5 mb-2">Parâmetros da folha</h3>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <CampoForm label="Pagamento da folha" htmlFor="pagamentoForma" dica="É a data padrão do S-1210 (decide o mês do IRRF).">
                <Select id="pagamentoForma" name="pagamentoForma" defaultValue={cfg.parametros.pagamento?.forma ?? ""}>
                  <option value="">Não definido</option>
                  {Object.entries(FORMAS_DE_PAGAMENTO).map(([k, t]) => (
                    <option key={k} value={k}>
                      {t}
                    </option>
                  ))}
                </Select>
              </CampoForm>
              <CampoForm label="Dia (no dia fixo)" htmlFor="pagamentoDia">
                <Input id="pagamentoDia" name="pagamentoDia" inputMode="numeric" maxLength={2} defaultValue={cfg.parametros.pagamento?.dia != null ? String(cfg.parametros.pagamento.dia) : ""} />
              </CampoForm>
              <CampoForm label="Arredondar o líquido" htmlFor="arredondamento" dica="Completa o líquido até o múltiplo e desconta a diferença no mês seguinte.">
                <Select id="arredondamento" name="arredondamento" defaultValue={cfg.empresa.arredondamento ? String(cfg.empresa.arredondamento) : ""}>
                  <option value="">Não arredonda</option>
                  {PASSOS_DE_ARREDONDAMENTO.map((p) => (
                    <option key={p} value={String(p)}>
                      Múltiplo de R$ {p}
                    </option>
                  ))}
                </Select>
              </CampoForm>
              <CampoForm label="CPRB (desoneração, %)" htmlFor="cprbAliquota" dica="A alíquota da atividade (Lei 12.546/2011). Em branco, a empresa não é desonerada.">
                <Input id="cprbAliquota" name="cprbAliquota" inputMode="decimal" defaultValue={cfg.empresa.cprbAliquota ? fmt(cfg.empresa.cprbAliquota) : ""} />
              </CampoForm>
              <CampoForm label="Sindicato patronal" htmlFor="sindicatoPatronalId" dica="Os sindicatos ficam em DP › Convenções coletivas, com a tabela da contribuição patronal.">
                <Select id="sindicatoPatronalId" name="sindicatoPatronalId" defaultValue={cfgSindical?.sindicatoPatronalId ?? ""}>
                  <option value="">Sem sindicato patronal</option>
                  {sindicatosPatronais.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.nome}
                    </option>
                  ))}
                </Select>
              </CampoForm>
              <CampoForm label="Capital para a contribuição sindical" htmlFor="capitalSindical" dica="Em branco, o capital social da ficha da empresa. Filial em outra base: o capital atribuído a ela (CLT art. 581).">
                <Input id="capitalSindical" name="capitalSindical" inputMode="decimal" prefix="R$" defaultValue={cfgSindical?.capitalSindical != null ? fmt(Number(cfgSindical.capitalSindical)) : ""} />
              </CampoForm>
              <CampoForm label="Empresa centralizadora" htmlFor="centralizadoraId" className="sm:col-span-2" dica="A matriz (ou filial) do mesmo CNPJ raiz que concentra a apuração e a DCTFWeb desta.">
                {/* O campo de empresa de todo formulário (escolha 19.4, 08/12/2026). */}
                <CampoDeEmpresa
                  id="centralizadoraId"
                  name="centralizadoraId"
                  opcoes={opcoesDeEmpresa(mesmaRaiz)}
                  defaultValue={cfg.parametros.centralizadoraId ?? ""}
                  vazioLabel="Não é centralizada"
                  placeholder="Não é centralizada"
                  lembrarRecentes={false}
                />
              </CampoForm>
            </div>
            <div className="mt-3">
              <Checkbox
                id="sabadoDescanso"
                name="sabadoDescanso"
                defaultChecked={cfg.parametros.sabadoDescanso}
                label="Sábado conta como descanso no DSR (empresa que não trabalha no sábado)"
                helper="O sábado sai dos dias úteis (DSR sobre as horas extras e vale-transporte) e entra nos dias de descanso."
              />
            </div>
            <div className="mt-3">
              <Checkbox
                id="recolhePatronal"
                name="recolhePatronal"
                defaultChecked={cfgSindical?.recolhePatronal ?? false}
                label="Recolhe a contribuição sindical patronal"
                helper="Desde a Lei 13.467/2017 só recolhe a empresa que opta (CLT art. 587), em janeiro, pela tabela do sindicato patronal sobre o capital."
              />
            </div>
            {/* Rotina automática (funcionalidade-765). */}
            <h3 className="text-fs-3 font-semibold text-fg mt-5 mb-2">Rotina automática</h3>
            <div className="grid gap-4 sm:grid-cols-[180px_1fr] items-end">
              <CampoForm label="Dia do mês" htmlFor="rotinaDia" dica="1 a 28. Nesse dia, a competência mensal do mês abre sozinha. Em branco, sem rotina.">
                <Input id="rotinaDia" name="rotinaDia" inputMode="numeric" maxLength={2} defaultValue={rotina?.rotinaDia != null ? String(rotina.rotinaDia) : ""} />
              </CampoForm>
              <Checkbox
                id="rotinaCalcular"
                name="rotinaCalcular"
                defaultChecked={rotina?.rotinaCalcular ?? false}
                label="Calcular a competência também (com as rubricas fixas dos contratos)"
                helper={rotina?.rotinaUltima ? `Última rotina: ${rotina.rotinaUltima.split("-").reverse().join("/")}.` : "A competência fechada não é recalculada."}
              />
            </div>
          </FormularioDoDp2>
        ) : (
          <p className="text-fs-3 text-fg-muted">Você pode ver, mas não alterar a configuração.</p>
        )}
      </Secao>
      {centralizadas.length > 0 && (
        <Aviso tom="info" className="mt-5">
          Esta empresa centraliza a apuração de: {centralizadas.map((c) => c.nome).join(", ")}. A competência daqui mostra a apuração consolidada para a DCTFWeb.
        </Aviso>
      )}
      <Secao titulo="Perfis de empresa" className="mt-5" apoio="Os parâmetros da folha guardados como modelo: convenção, encargos, adiantamento, pagamento, arredondamento, DSR e desoneração. Aplicar um perfil não muda a conta pagadora, a SST nem a centralização.">
        {perfis.length > 0 && (
          <ul className="mb-4 flex flex-wrap gap-2">
            {perfis.map((p) => (
              <li key={p.id} className="flex items-center gap-2 rounded-md border border-border px-3 py-1.5 text-fs-3">
                {p.nome}
                {tela.podeAgir && (
                  <FormularioDoDp2
                    acao={excluirPerfilDeEmpresaAction}
                    rotulo="Excluir"
                    rotuloEnviando="Excluindo…"
                    variante="secondary"
                    tamanho="sm"
                    confirmar={{ titulo: "Excluir o perfil?", texto: `O perfil "${p.nome}" sai da lista. As empresas que o usaram continuam com os parâmetros.`, rotulo: "Excluir" }}
                  >
                    <input type="hidden" name="perfilId" value={p.id} />
                  </FormularioDoDp2>
                )}
              </li>
            ))}
          </ul>
        )}
        {tela.podeAgir && (
          <div className="grid gap-5 lg:grid-cols-2">
            <FormularioDoDp2 acao={salvarPerfilDeEmpresaAction} rotulo="Guardar como perfil" rotuloEnviando="Guardando…" variante="secondary">
              <input type="hidden" name="companyId" value={tela.empresa.id} />
              <CampoForm label="Nome do perfil" htmlFor="perfil-nome" dica="Com o mesmo nome, o perfil é atualizado.">
                <Input id="perfil-nome" name="nome" maxLength={80} placeholder="Comércio de Curitiba" required />
              </CampoForm>
            </FormularioDoDp2>
            {perfis.length > 0 && (
              <FormularioDoDp2
                acao={aplicarPerfilDeEmpresaAction}
                rotulo="Aplicar nesta empresa"
                rotuloEnviando="Aplicando…"
                variante="secondary"
                confirmar={{ titulo: "Aplicar o perfil?", texto: "Os parâmetros da folha desta empresa passam a ser os do perfil.", rotulo: "Aplicar" }}
              >
                <input type="hidden" name="companyId" value={tela.empresa.id} />
                <CampoForm label="Perfil" htmlFor="perfil-id">
                  <Select id="perfil-id" name="perfilId" defaultValue={perfis[0].id}>
                    {perfis.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nome}
                      </option>
                    ))}
                  </Select>
                </CampoForm>
              </FormularioDoDp2>
            )}
          </div>
        )}
      </Secao>
      <Secao titulo="Cargos e funções" className="mt-5" apoio="O cargo (o mesmo catálogo do RH) e a função, cada um com o CBO 2002. O contrato escolhe os dois; o S-2200 leva o nome e o CBO do cargo e da função. Para tirar o CBO de um cargo, apague o código e salve.">
        {(cargos.length > 0 || funcoes.length > 0) && (
          <TabelaPadrao className="mb-4">
            <table className="w-full min-w-[560px]">
              <thead>
                <tr>
                  <th className={TH}>Cargo ou função</th>
                  <th className={TH}>CBO</th>
                  <th className={TH}>Contratos</th>
                  <th className={TH}>
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {cargos.map((c) => (
                  <tr key={c.id} className={TR}>
                    <td className={TD}>
                      <Selo tom="neutro">Cargo</Selo> <span className="font-medium">{c.name}</span>
                    </td>
                    <td className={`${TD} tabular-nums`}>{c.cbo ?? <span className="text-fg-muted">sem CBO</span>}</td>
                    <td className={`${TD} tabular-nums`}>{c._count.people}</td>
                    <td className={TD}>
                      {tela.podeAgir && (
                        <FormularioDoDp2 acao={salvarCargoDoDp2Action} rotulo="Salvar CBO" rotuloEnviando="Salvando…" variante="secondary" tamanho="sm" className="flex items-end justify-end gap-2">
                          <input type="hidden" name="companyId" value={tela.empresa!.id} />
                          <input type="hidden" name="cargoId" value={c.id} />
                          <input type="hidden" name="nome" value={c.name} />
                          <Input id={`cbo-${c.id}`} name="cbo" inputMode="numeric" maxLength={7} defaultValue={c.cbo ?? ""} placeholder="CBO" className="w-24" aria-label={`CBO de ${c.name}`} />
                        </FormularioDoDp2>
                      )}
                    </td>
                  </tr>
                ))}
                {funcoes.map((f) => (
                  <tr key={f.id} className={TR}>
                    <td className={TD}>
                      <Selo tom="neutro">Função</Selo> <span className="font-medium">{f.nome}</span>
                    </td>
                    <td className={`${TD} tabular-nums`}>{f.cbo}</td>
                    <td className={`${TD} tabular-nums`}>{usoDaFuncao.get(f.id) ?? 0}</td>
                    <td className={TD}>
                      {tela.podeAgir && !usoDaFuncao.get(f.id) && (
                        <FormularioDoDp2
                          acao={excluirFuncaoAction}
                          rotulo="Excluir"
                          rotuloEnviando="Excluindo…"
                          variante="secondary"
                          tamanho="sm"
                          confirmar={{ titulo: "Excluir a função?", texto: `A função "${f.nome}" sai da lista da empresa.`, rotulo: "Excluir" }}
                        >
                          <input type="hidden" name="funcaoId" value={f.id} />
                        </FormularioDoDp2>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
        {tela.podeAgir && (
          <div className="grid gap-5 lg:grid-cols-2">
            <FormularioDoDp2 acao={salvarCargoDoDp2Action} rotulo="Cadastrar cargo" rotuloEnviando="Cadastrando…" variante="secondary">
              <input type="hidden" name="companyId" value={tela.empresa.id} />
              <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
                <CampoForm label="Cargo" htmlFor="cargo-nome">
                  <Input id="cargo-nome" name="nome" maxLength={100} required />
                </CampoForm>
                <CampoForm label="CBO" htmlFor="cargo-cbo">
                  <Input id="cargo-cbo" name="cbo" inputMode="numeric" maxLength={7} placeholder="4110-10" required />
                </CampoForm>
              </div>
            </FormularioDoDp2>
            <FormularioDoDp2 acao={criarFuncaoAction} rotulo="Cadastrar função" rotuloEnviando="Cadastrando…" variante="secondary">
              <input type="hidden" name="companyId" value={tela.empresa.id} />
              <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
                <CampoForm label="Função" htmlFor="funcao-nome">
                  <Input id="funcao-nome" name="nome" maxLength={100} required />
                </CampoForm>
                <CampoForm label="CBO" htmlFor="funcao-cbo">
                  <Input id="funcao-cbo" name="cbo" inputMode="numeric" maxLength={7} required />
                </CampoForm>
              </div>
              <CampoForm label="Atividades" htmlFor="funcao-descricao" className="mt-3">
                <Input id="funcao-descricao" name="descricao" maxLength={999} />
              </CampoForm>
            </FormularioDoDp2>
          </div>
        )}
      </Secao>
      <Secao titulo="Horários de trabalho" className="mt-5" apoio="O contrato de cada colaborador escolhe um horário: as horas por mês do cálculo e a jornada do eSocial saem dele.">
        {horarios.length > 0 && (
          <TabelaPadrao className="mb-4">
            <table className="w-full min-w-[640px]">
              <thead>
                <tr>
                  <th className={TH}>Horário</th>
                  <th className={TH}>Jornada</th>
                  <th className={TH}>Horas</th>
                  <th className={TH}>Contratos</th>
                  <th className={TH}>
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {horarios.map((h) => {
                  const horas = horasDoHorario(h);
                  const uso = usoDoHorario.get(h.id) ?? 0;
                  return (
                    <tr key={h.id} className={TR}>
                      <td className={`${TD} font-medium`}>{h.nome}</td>
                      <td className={TD}>{horas.descricao}</td>
                      <td className={`${TD} tabular-nums whitespace-nowrap`}>
                        {fmt(horas.semanais, 0)} h/semana · {horas.mensais} h/mês
                      </td>
                      <td className={`${TD} tabular-nums`}>{uso}</td>
                      <td className={TD}>
                        {tela.podeAgir && uso === 0 && (
                          <FormularioDoDp2
                            acao={excluirHorarioAction}
                            rotulo="Excluir"
                            rotuloEnviando="Excluindo…"
                            variante="secondary"
                            tamanho="sm"
                            confirmar={{ titulo: "Excluir o horário?", texto: `O horário "${h.nome}" sai da lista da empresa.`, rotulo: "Excluir" }}
                          >
                            <input type="hidden" name="horarioId" value={h.id} />
                          </FormularioDoDp2>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
        {tela.podeAgir && (
          <FormularioDoDp2 acao={criarHorarioAction} rotulo="Criar horário" rotuloEnviando="Criando…" variante="secondary">
            <input type="hidden" name="companyId" value={tela.empresa.id} />
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <CampoForm label="Nome" htmlFor="horario-nome">
                <Input id="horario-nome" name="nome" maxLength={80} placeholder="Comercial 44 h" required />
              </CampoForm>
              <CampoForm label="Entrada" htmlFor="horario-entrada">
                <Input id="horario-entrada" name="entrada" placeholder="08:00" defaultValue="08:00" required />
              </CampoForm>
              <CampoForm label="Saída" htmlFor="horario-saida">
                <Input id="horario-saida" name="saida" placeholder="17:48" defaultValue="17:48" required />
              </CampoForm>
              <CampoForm label="Intervalo (minutos)" htmlFor="horario-intervalo">
                <Input id="horario-intervalo" name="intervalo" inputMode="numeric" defaultValue="60" />
              </CampoForm>
            </div>
            <fieldset className="mt-4">
              <legend className="text-label text-fg-secondary mb-2">Dias da semana</legend>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {NOMES_DOS_DIAS.map((d, i) => (
                  <Checkbox key={d} id={`horario-dia-${i}`} name="dias" value={String(i)} label={d[0].toUpperCase() + d.slice(1)} defaultChecked={i < 5} />
                ))}
              </div>
            </fieldset>
            <CampoForm label="Tipo de jornada (eSocial)" htmlFor="horario-tipo" className="mt-4 max-w-sm">
              <Select id="horario-tipo" name="tipoJornada" defaultValue="9">
                <option value="9">9 · Demais tipos de jornada</option>
                <option value="2">2 · 12 x 36</option>
                <option value="3">3 · Fixa, com folga fixa no domingo</option>
              </Select>
            </CampoForm>
          </FormularioDoDp2>
        )}
      </Secao>
      <Secao titulo="Saúde e segurança (eSocial)" className="mt-5">
        {tela.podeAgir ? (
          <FormularioDoDp2 acao={salvarResponsaveisDeSstAction} rotulo="Salvar responsáveis">
            <input type="hidden" name="companyId" value={tela.empresa.id} />
            <h3 className="text-fs-3 font-semibold text-fg mb-3">Médico do PCMSO</h3>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mb-5">
              <CampoForm label="Nome" htmlFor="medicoNome">
                <Input id="medicoNome" name="medicoNome" maxLength={70} defaultValue={sst.medicoNome ?? ""} />
              </CampoForm>
              <CampoForm label="CPF" htmlFor="medicoCpf">
                <Input id="medicoCpf" name="medicoCpf" inputMode="numeric" maxLength={14} defaultValue={sst.medicoCpf ?? ""} />
              </CampoForm>
              <CampoForm label="CRM" htmlFor="medicoCrm">
                <Input id="medicoCrm" name="medicoCrm" inputMode="numeric" maxLength={10} defaultValue={sst.medicoCrm ?? ""} />
              </CampoForm>
              <CampoForm label="UF do CRM" htmlFor="medicoUf">
                <Input id="medicoUf" name="medicoUf" maxLength={2} defaultValue={sst.medicoUf ?? ""} />
              </CampoForm>
            </div>
            <h3 className="text-fs-3 font-semibold text-fg mb-3">Responsável pelos registros ambientais</h3>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <CampoForm label="Nome" htmlFor="ambientalNome">
                <Input id="ambientalNome" name="ambientalNome" maxLength={70} defaultValue={sst.ambientalNome ?? ""} />
              </CampoForm>
              <CampoForm label="CPF" htmlFor="ambientalCpf">
                <Input id="ambientalCpf" name="ambientalCpf" inputMode="numeric" maxLength={14} defaultValue={sst.ambientalCpf ?? ""} />
              </CampoForm>
              <CampoForm label="Órgão de classe" htmlFor="ambientalOrgao">
                <Select id="ambientalOrgao" name="ambientalOrgao" defaultValue={sst.ambientalOrgao ?? "4"}>
                  <option value="1">CRM</option>
                  <option value="4">CREA</option>
                  <option value="9">Outro</option>
                </Select>
              </CampoForm>
              <CampoForm label="Qual órgão (se outro)" htmlFor="ambientalOrgaoNome">
                <Input id="ambientalOrgaoNome" name="ambientalOrgaoNome" maxLength={20} defaultValue={sst.ambientalOrgaoNome ?? ""} />
              </CampoForm>
              <CampoForm label="Número no órgão" htmlFor="ambientalNumero">
                <Input id="ambientalNumero" name="ambientalNumero" maxLength={14} defaultValue={sst.ambientalNumero ?? ""} />
              </CampoForm>
              <CampoForm label="UF" htmlFor="ambientalUf">
                <Input id="ambientalUf" name="ambientalUf" maxLength={2} defaultValue={sst.ambientalUf ?? ""} />
              </CampoForm>
            </div>
          </FormularioDoDp2>
        ) : (
          <p className="text-fs-3 text-fg-muted">
            PCMSO: {sst.medicoNome ?? "não informado"} · Registros ambientais: {sst.ambientalNome ?? "não informado"}
          </p>
        )}
      </Secao>
      <Secao titulo="Níveis salariais" className="mt-5" apoio="As faixas de classe e referência com o tempo de casa e o valor. O contrato escolhe o nível; em DP › Colaboradores, Aplicar níveis leva o salário de cada um para a faixa do tempo de casa.">
        {niveis.length > 0 && (
          <TabelaPadrao className="mb-4">
            <table className="w-full min-w-[640px]">
              <thead>
                <tr>
                  <th className={TH}>Nível</th>
                  <th className={TH}>Faixas (tempo de casa → valor)</th>
                  <th className={TH}>Contratos</th>
                  <th className={TH}>
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {niveis.map((nv) => (
                  <tr key={nv.id} className={TR}>
                    <td className={`${TD} font-medium`}>
                      {nv.nome}
                      {nv.horaAula && (
                        <Selo tom="marca" className="ml-2">
                          Professor · hora-aula
                        </Selo>
                      )}
                    </td>
                    <td className={`${TD} tabular-nums`}>
                      {lerFaixas(nv.faixas)
                        .map((f) => `${f.classe}${f.referencia}: ${f.meses} m → ${fmt(f.valor)}`)
                        .join(" · ")}
                    </td>
                    <td className={`${TD} tabular-nums`}>{usoDoNivel.get(nv.id) ?? 0}</td>
                    <td className={TD}>
                      {tela.podeAgir && (
                        <FormularioDoDp2
                          acao={excluirNivelAction}
                          rotulo="Excluir"
                          rotuloEnviando="Excluindo…"
                          variante="secondary"
                          tamanho="sm"
                          confirmar={{ titulo: "Excluir o nível?", texto: `O nível "${nv.nome}" sai da lista e dos contratos ligados a ele (o salário de cada um continua o mesmo).`, rotulo: "Excluir" }}
                        >
                          <input type="hidden" name="nivelId" value={nv.id} />
                        </FormularioDoDp2>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
        {tela.podeAgir && (
          <FormularioDoDp2 acao={criarNivelAction} rotulo="Cadastrar nível" rotuloEnviando="Cadastrando…" variante="secondary">
            <input type="hidden" name="companyId" value={tela.empresa.id} />
            <div className="grid gap-4 sm:grid-cols-3">
              <CampoForm label="Nome" htmlFor="nivel-nome">
                <Input id="nivel-nome" name="nome" maxLength={80} placeholder="Operacional" required />
              </CampoForm>
              <CampoForm label="Faixas, uma por linha" htmlFor="nivel-faixas" className="sm:col-span-2" dica="classe; referência; meses de casa; valor. Ex.: A; 1; 0; 2.500,00 e, na linha de baixo, A; 2; 12; 2.700,00.">
                <Textarea id="nivel-faixas" name="faixas" rows={4} placeholder={"A; 1; 0; 2.500,00\nA; 2; 12; 2.700,00\nB; 1; 36; 3.100,00"} required />
              </CampoForm>
            </div>
            <div className="mt-3">
              {/* Grade salarial do professor (funcionalidade-773). */}
              <Checkbox id="nivel-horaAula" name="horaAula" label="Grade de professor: o valor das faixas é o da hora-aula (só para contratos de professor)" />
            </div>
          </FormularioDoDp2>
        )}
      </Secao>
      <Secao
        titulo="Contribuição sindical"
        className="mt-5"
        apoio="A guia GRCSU: a patronal de janeiro, pela tabela do sindicato patronal sobre o capital, e a avulsa, com o valor informado. A dos empregados sai na competência do mês do desconto (Saídas da folha). O boleto com código de barras é emitido no site da Caixa com os dados do PDF."
      >
        {!sindicatoDaEmpresa ? (
          <p className="text-fs-3 text-fg-muted">Escolha o sindicato patronal da empresa acima para calcular a contribuição patronal.</p>
        ) : !capitalParaSindical ? (
          <Aviso tom="atencao">Sem capital social: informe o capital na ficha da empresa (Sócios) ou o capital para a contribuição sindical acima.</Aviso>
        ) : patronalSindical ? (
          <div className="space-y-2 text-fs-3">
            <p>
              <span className="font-semibold">{sindicatoDaEmpresa.nome}</span>: contribuição patronal de <span className="font-semibold">{brl(patronalSindical.valor)}</span> sobre o capital de {brl(capitalParaSindical)}, com vencimento em{" "}
              {vencimentoPatronal(anoAtual + 1).split("-").reverse().join("/")} para o exercício de {anoAtual + 1}.
            </p>
            <p className="text-fs-2 text-fg-muted">{patronalSindical.memoria}</p>
            {!cfgSindical?.recolhePatronal && <p className="text-fs-2 text-fg-muted">A empresa não marcou que recolhe a patronal: a guia sai só se pedir.</p>}
            <div className="flex flex-wrap gap-2 pt-1">
              {[anoAtual, anoAtual + 1].map((ano) => (
                <Button key={ano} href={`/api/dp2/grcsu?empresa=${tela.empresa!.id}&tipo=PATRONAL&ano=${ano}`} variant="secondary" size="sm" download>
                  GRCSU patronal {ano} (PDF)
                </Button>
              ))}
            </div>
          </div>
        ) : (
          <Aviso tom="atencao">A tabela do sindicato patronal está vazia: cadastre as faixas em DP › Convenções coletivas.</Aviso>
        )}
        <h3 className="mt-6 mb-2 font-semibold text-fg text-fs-3">GRCSU avulsa</h3>
        <form action="/api/dp2/grcsu" method="get" target="_blank" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5 items-end">
          <input type="hidden" name="empresa" value={tela.empresa.id} />
          <input type="hidden" name="avulsa" value="1" />
          <CampoForm label="Guia" htmlFor="av-tipo">
            <Select id="av-tipo" name="tipo" defaultValue="PATRONAL">
              <option value="PATRONAL">Patronal</option>
              <option value="EMPREGADOS">Empregados</option>
            </Select>
          </CampoForm>
          <CampoForm label="Referência" htmlFor="av-ref">
            <Input id="av-ref" name="referencia" maxLength={60} placeholder="Exercício de 2026" required />
          </CampoForm>
          <CampoForm label="Valor" htmlFor="av-valor">
            <Input id="av-valor" name="valor" inputMode="decimal" prefix="R$" required />
          </CampoForm>
          <CampoForm label="Vencimento" htmlFor="av-venc">
            <CampoData id="av-venc" name="vencimento" required />
          </CampoForm>
          <Button type="submit" variant="secondary">
            Gerar a GRCSU avulsa
          </Button>
        </form>
      </Secao>
      <Secao
        titulo="Feriados estaduais e municipais"
        className="mt-5"
        apoio={`Somam aos nacionais nos dias úteis e de descanso do mês: o DSR sobre as horas extras, o vale-transporte e a contagem de dias. A base do Connect traz os estaduais das 27 UFs e os municipais das capitais; os dos demais municípios se cadastram aqui, um a um ou por planilha.`}
        detalhe={localDaEmpresa}
        acao={
          <div className="flex items-center gap-2">
            <Button href={linkDoAno(anoDosFeriados - 1)} variant="ghost" size="sm" aria-label={`Feriados de ${anoDosFeriados - 1}`}>
              ← {anoDosFeriados - 1}
            </Button>
            <Button href={linkDoAno(anoDosFeriados + 1)} variant="ghost" size="sm" aria-label={`Feriados de ${anoDosFeriados + 1}`}>
              {anoDosFeriados + 1} →
            </Button>
          </div>
        }
      >
        {feriadosDaEmpresaNoAno.length > 0 ? (
          <TabelaPadrao className="mb-4">
            <table className="w-full min-w-[640px]">
              <thead>
                <tr>
                  <th className={TH}>Data em {anoDosFeriados}</th>
                  <th className={TH}>Feriado</th>
                  <th className={TH}>Abrangência</th>
                  <th className={TH}>Origem</th>
                  <th className={TH}>
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {feriadosDaEmpresaNoAno.map((f) => (
                  <tr key={`${f.id ?? f.nome}-${f.dataNoAno}`} className={TR}>
                    <td className={`${TD} tabular-nums`}>{f.dataNoAno.split("-").reverse().join("/")}</td>
                    <td className={TD}>
                      {f.nome}
                      {f.regra && <div className="text-fs-2 text-fg-muted">Móvel ({REGRAS_MOVEIS[f.regra].nome.toLowerCase()})</div>}
                    </td>
                    <td className={TD}>{f.codMunicipioIbge ? `Municipal${f.municipio ? ` · ${f.municipio}` : ""}` : `Estadual · ${f.uf}`}</td>
                    <td className={TD}>{f.id ? "Cadastrado" : <span title={f.lei}>Base do Connect{f.lei ? ` · ${f.lei}` : ""}</span>}</td>
                    <td className={TD}>
                      {f.id && tela.podeAgir && (
                        <FormularioDoDp2
                          acao={excluirFeriadoAction}
                          rotulo="Excluir"
                          rotuloEnviando="Excluindo…"
                          variante="secondary"
                          tamanho="sm"
                          confirmar={{ titulo: "Excluir o feriado?", texto: `"${f.nome}" deixa de contar no DSR e no vale-transporte.`, rotulo: "Excluir" }}
                        >
                          <input type="hidden" name="id" value={f.id} />
                        </FormularioDoDp2>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
        ) : (
          <VazioDeSecao>Nenhum feriado estadual ou municipal para esta empresa em {anoDosFeriados}.</VazioDeSecao>
        )}
        {tela.podeAgir && (
          <>
            {!empresaComLocal.uf && <Aviso tom="atencao" className="mb-4">Sem a UF no cadastro da empresa, os feriados locais não entram: atualize o endereço pelo CNPJ.</Aviso>}
            {empresaComLocal.uf && (
              <FormularioDoDp2 acao={cadastrarFeriadoAction} rotulo="Cadastrar feriado" rotuloEnviando="Cadastrando…" variante="secondary">
                <input type="hidden" name="uf" value={empresaComLocal.uf} />
                {empresaComLocal.ibge && <input type="hidden" name="codMunicipioIbge" value={empresaComLocal.ibge} />}
                <input type="hidden" name="municipio" value={empresaComLocal.cidade ?? ""} />
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5 items-end">
                  <CampoForm label="Abrangência" htmlFor="fer-abrangencia">
                    <Select id="fer-abrangencia" name="abrangencia" defaultValue={empresaComLocal.ibge ? "MUNICIPAL" : "ESTADUAL"}>
                      <option value="MUNICIPAL">Município ({empresaComLocal.cidade ?? empresaComLocal.ibge ?? "da empresa"})</option>
                      <option value="ESTADUAL">Estado ({empresaComLocal.uf})</option>
                    </Select>
                  </CampoForm>
                  {!empresaComLocal.ibge && (
                    <CampoForm label="Código IBGE do município" htmlFor="fer-ibge" dica="O cadastro da empresa está sem ele. Só para o municipal.">
                      <Input id="fer-ibge" name="codMunicipioIbge" inputMode="numeric" maxLength={7} placeholder="4106902" />
                    </CampoForm>
                  )}
                  <CampoForm label="Repete" htmlFor="fer-tipo">
                    <Select id="fer-tipo" name="tipo" defaultValue="FIXO">
                      <option value="FIXO">Todo ano, no mesmo dia</option>
                      <option value="UNICO">Só na data</option>
                      <option value="MOVEL">Móvel pela Páscoa</option>
                    </Select>
                  </CampoForm>
                  <CampoForm label="Data" htmlFor="fer-data" dica="Para o fixo e o de data única.">
                    <CampoData id="fer-data" name="data" />
                  </CampoForm>
                  <CampoForm label="Móvel" htmlFor="fer-regra" dica="Só para o móvel.">
                    <Select id="fer-regra" name="regra" defaultValue="">
                      <option value="">—</option>
                      {Object.entries(REGRAS_MOVEIS).map(([k, r]) => (
                        <option key={k} value={k}>
                          {r.nome}
                        </option>
                      ))}
                    </Select>
                  </CampoForm>
                  <CampoForm label="Nome" htmlFor="fer-nome">
                    <Input id="fer-nome" name="nome" maxLength={120} placeholder="Aniversário da cidade" />
                  </CampoForm>
                </div>
              </FormularioDoDp2>
            )}
            <h3 className="mt-6 mb-2 font-semibold text-fg text-fs-3">Importar por planilha (qualquer UF ou município)</h3>
            <FormularioDoDp2 acao={importarFeriadosAction} rotulo="Importar" rotuloEnviando="Importando…" variante="secondary">
              <input type="hidden" name="companyId" value={tela.empresa.id} />
              <CampoForm
                label="Linhas da planilha"
                htmlFor="fer-planilha"
                dica="Uma por linha, separadas por ; ou tabulação: UF; código IBGE (vazio = estadual); município; data (DD/MM todo ano, DD/MM/AAAA só nesse ano) ou CORPUS_CHRISTI, CARNAVAL_SEGUNDA, CARNAVAL_TERCA, QUARTA_CINZAS; nome. Os que já estão cadastrados não repetem."
              >
                <Textarea id="fer-planilha" name="planilha" rows={4} placeholder={"UF;IBGE;Município;Data;Nome\nSP;3509502;Campinas;14/07;Aniversário de Campinas\nSP;3509502;Campinas;CORPUS_CHRISTI;Corpus Christi"} />
              </CampoForm>
            </FormularioDoDp2>
          </>
        )}
      </Secao>
      <Secao titulo="Médicos do ASO" className="mt-5" apoio="Os médicos que assinam os atestados de saúde ocupacional. No S-2220 (DP › eSocial), escolha o médico em vez de digitar nome e CRM.">
        {medicos.length > 0 && (
          <TabelaPadrao className="mb-4">
            <table className="w-full min-w-[480px]">
              <thead>
                <tr>
                  <th className={TH}>Médico</th>
                  <th className={TH}>CRM</th>
                  <th className={TH}>
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {medicos.map((m) => (
                  <tr key={m.id} className={TR}>
                    <td className={`${TD} font-medium`}>{m.nome}</td>
                    <td className={`${TD} tabular-nums`}>
                      {m.crm}/{m.uf}
                    </td>
                    <td className={TD}>
                      {tela.podeAgir && (
                        <FormularioDoDp2
                          acao={excluirMedicoAction}
                          rotulo="Excluir"
                          rotuloEnviando="Excluindo…"
                          variante="secondary"
                          tamanho="sm"
                          confirmar={{ titulo: "Excluir o médico?", texto: `${m.nome} sai da lista. Os ASOs já gerados ficam como estão.`, rotulo: "Excluir" }}
                        >
                          <input type="hidden" name="medicoId" value={m.id} />
                        </FormularioDoDp2>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
        {tela.podeAgir && (
          <FormularioDoDp2 acao={criarMedicoAction} rotulo="Cadastrar médico" rotuloEnviando="Cadastrando…" variante="secondary">
            <input type="hidden" name="companyId" value={tela.empresa.id} />
            <div className="grid gap-4 sm:grid-cols-3">
              <CampoForm label="Nome" htmlFor="med-nome">
                <Input id="med-nome" name="nome" maxLength={70} required />
              </CampoForm>
              <CampoForm label="CRM" htmlFor="med-crm">
                <Input id="med-crm" name="crm" inputMode="numeric" maxLength={10} required />
              </CampoForm>
              <CampoForm label="UF do CRM" htmlFor="med-uf">
                <Input id="med-uf" name="uf" maxLength={2} required />
              </CampoForm>
            </div>
          </FormularioDoDp2>
        )}
      </Secao>
      <Secao titulo="Ambientes de trabalho" className="mt-5" apoio="Os setores do LTCAT, com os agentes nocivos (Tabela 24) e o uso de EPC e EPI. O S-2240 do colaborador sai do ambiente escolhido em DP › eSocial.">
        {ambientes.length > 0 && (
          <TabelaPadrao className="mb-4">
            <table className="w-full min-w-[640px]">
              <thead>
                <tr>
                  <th className={TH}>Ambiente</th>
                  <th className={TH}>Agentes nocivos</th>
                  <th className={TH}>EPC / EPI</th>
                  <th className={TH}>
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {ambientes.map((amb) => (
                  <tr key={amb.id} className={TR}>
                    <td className={TD}>
                      <span className="font-medium">{amb.nome}</span>
                      {amb.atividade && <span className="block text-fg-muted max-w-[360px] truncate" title={amb.atividade}>{amb.atividade}</span>}
                    </td>
                    <td className={`${TD} tabular-nums`}>{amb.agentes || "Sem agente nocivo"}</td>
                    <td className={TD}>
                      {NOME_EPC_EPI[amb.usaEpc] ?? "—"} / {NOME_EPC_EPI[amb.usaEpi] ?? "—"}
                    </td>
                    <td className={TD}>
                      {tela.podeAgir && (
                        <FormularioDoDp2
                          acao={excluirAmbienteAction}
                          rotulo="Excluir"
                          rotuloEnviando="Excluindo…"
                          variante="secondary"
                          tamanho="sm"
                          confirmar={{ titulo: "Excluir o ambiente?", texto: `O ambiente "${amb.nome}" sai da lista. Os S-2240 já gerados ficam como estão.`, rotulo: "Excluir" }}
                        >
                          <input type="hidden" name="ambienteId" value={amb.id} />
                        </FormularioDoDp2>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
        {tela.podeAgir && (
          <FormularioDoDp2 acao={criarAmbienteAction} rotulo="Cadastrar ambiente" rotuloEnviando="Cadastrando…" variante="secondary">
            <input type="hidden" name="companyId" value={tela.empresa.id} />
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <CampoForm label="Nome (setor)" htmlFor="amb-nome">
                <Input id="amb-nome" name="nome" maxLength={100} placeholder="Produção" required />
              </CampoForm>
              <CampoForm label="Agentes nocivos (Tabela 24)" htmlFor="amb-agentes" dica='Separados por vírgula. Os códigos "outros" (como 01.18.001) pedem a descrição depois de ":", como em 01.18.001: poeira de farinha. Sem agente nocivo, deixe vazio.'>
                <Input id="amb-agentes" name="agentes" placeholder="01.18.001: poeira de farinha, 02.01.006" />
              </CampoForm>
              <CampoForm label="EPC" htmlFor="amb-epc">
                <Select id="amb-epc" name="usaEpc" defaultValue="0">
                  {Object.entries(NOME_EPC_EPI).map(([k, r]) => (
                    <option key={k} value={k}>
                      {r}
                    </option>
                  ))}
                </Select>
              </CampoForm>
              <CampoForm label="EPI" htmlFor="amb-epi">
                <Select id="amb-epi" name="usaEpi" defaultValue="0">
                  {Object.entries(NOME_EPC_EPI).map(([k, r]) => (
                    <option key={k} value={k}>
                      {r}
                    </option>
                  ))}
                </Select>
              </CampoForm>
              <CampoForm label="Atividade" htmlFor="amb-atividade" className="sm:col-span-2 lg:col-span-4">
                <Input id="amb-atividade" name="atividade" maxLength={999} placeholder="Descrição da atividade, como no LTCAT" />
              </CampoForm>
            </div>
          </FormularioDoDp2>
        )}
      </Secao>
      <Secao titulo="Equipamentos de proteção individual (EPI)" className="mt-5" apoio="O EPI com o número do CA e a validade. A entrega a cada colaborador e a ficha para assinatura ficam em DP › Colaboradores.">
        {epis.length > 0 && (
          <TabelaPadrao className="mb-4">
            <table className="w-full min-w-[640px]">
              <thead>
                <tr>
                  <th className={TH}>EPI</th>
                  <th className={TH}>CA</th>
                  <th className={TH}>Validade do CA</th>
                  <th className={TH}>Entregas</th>
                  <th className={TH}>
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {epis.map((e) => {
                  const ca = situacaoDoCa(e.validadeCa ? e.validadeCa.toISOString().slice(0, 10) : null, hoje);
                  return (
                    <tr key={e.id} className={TR}>
                      <td className={`${TD} font-medium`}>{e.nome}</td>
                      <td className={`${TD} tabular-nums`}>{e.ca}</td>
                      <td className={TD}>
                        <Selo tom={ca.tom === "vencido" ? "perigo" : ca.tom === "vence" ? "atencao" : ca.tom === "ok" ? "sucesso" : "neutro"}>{ca.texto}</Selo>
                      </td>
                      <td className={`${TD} tabular-nums`}>{e._count.entregas}</td>
                      <td className={TD}>
                        {tela.podeAgir && e._count.entregas === 0 && (
                          <FormularioDoDp2
                            acao={excluirEpiAction}
                            rotulo="Excluir"
                            rotuloEnviando="Excluindo…"
                            variante="secondary"
                            tamanho="sm"
                            confirmar={{ titulo: "Excluir o EPI?", texto: `O EPI "${e.nome}" sai da lista da empresa.`, rotulo: "Excluir" }}
                          >
                            <input type="hidden" name="epiId" value={e.id} />
                          </FormularioDoDp2>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
        {tela.podeAgir && (
          <FormularioDoDp2 acao={criarEpiAction} rotulo="Cadastrar EPI" rotuloEnviando="Cadastrando…" variante="secondary">
            <input type="hidden" name="companyId" value={tela.empresa.id} />
            <div className="grid gap-4 sm:grid-cols-3">
              <CampoForm label="Nome" htmlFor="epi-nome">
                <Input id="epi-nome" name="nome" maxLength={120} placeholder="Luva térmica" required />
              </CampoForm>
              <CampoForm label="Número do CA" htmlFor="epi-ca">
                <Input id="epi-ca" name="ca" inputMode="numeric" maxLength={10} required />
              </CampoForm>
              <CampoForm label="Validade do CA" htmlFor="epi-validade">
                <CampoData id="epi-validade" name="validadeCa" />
              </CampoForm>
            </div>
          </FormularioDoDp2>
        )}
      </Secao>
    </PageContainer>
  );
}

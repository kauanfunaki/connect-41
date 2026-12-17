import Link from "next/link";
import { CircleCheck, FileSignature, Hourglass, List, Plus, Search, Users } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { EmptyState } from "@/components/ui/EmptyState";
import { Aviso } from "@/components/ui/Aviso";
import { AvisoDaPessoaForaDaTela } from "@/components/dp2/AvisoDaPessoaForaDaTela";
import { salarioRestrito } from "@/lib/dp2/salarioRestritoServidor";
import { TEXTO_DO_SALARIO_RESTRITO } from "@/lib/dp2/salarioRestrito";
import { pessoaPedidaForaDaTela } from "@/lib/dp/irParaODpServidor";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { CampoData } from "@/components/ui/CampoData";
import { Checkbox } from "@/components/ui/Checkbox";
import { Select } from "@/components/ui/Select";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { CampoComMascara } from "@/components/dp2/CampoComMascara";
import { DocumentosDoRegistro } from "@/components/dp2/DocumentosDoRegistro";
import { JanelaDoGrupo } from "@/components/dp2/JanelaDoGrupo";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import { Pagination } from "@/components/shared/Pagination";
import { CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { ModalDoDp2 } from "@/components/dp2/ModalDoDp2";
import { MaisAcoesDaLinha, type ItemDaLinha } from "@/components/dp2/MaisAcoesDaLinha";
import { TD, TD_NUM, TH, TH_NUM, TR } from "@/components/dp2/Secao";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { getPrisma } from "@/lib/prisma";
import { calcularRescisaoDaPessoa } from "@/lib/dp2/rescisaoServidor";
import { Recibo, type LinhaDeRecibo } from "@/components/dp2/Recibo";
import { formatCalendarDate } from "@/lib/format";
import { ehDomestico, semVinculo } from "@/lib/dp2/categorias";
import { conferenciaGravada, recusaDaConferencia } from "@/lib/dp2/conferenciaDoFgts";
import { motivoTemAviso, recusaDoAvisoPrevio, recusaDoSeguro } from "@/lib/dp2/rescisaoDocumentos";
import { diasDeAvisoPrevio } from "@/lib/rescisao/avos";
import { FGTS_MULTA_PCT } from "@/lib/rescisao/constantes";
import { conferirMultaDoFgtsAction, gravarRescisoesEmGrupoAction, guardarDocumentosDaRescisaoAction } from "../acoes/rescisoes";
import { colaboradoresDaEmpresa } from "@/lib/dp2/servidor";
import { lerInteiro, lerNumero } from "@/lib/dp2/entrada";
import { MOTIVO_LABEL, type MotivoCanonico } from "@/lib/rescisao/motivos";
import { abrirTelaDeEmpresaDoDp2, brl } from "@/lib/dp2/tela";
import { podeNoModulo } from "@/lib/auth/modulo";
import { FormularioDoDp2 } from "@/components/dp2/Formulario";
import { acertarPagamentoDaRescisaoAction, excluirRescisaoAction, gerarDesligamentoAction, gravarRescisaoAction } from "../actions";
import { dataBr, prazoDaRescisao } from "@/lib/dp2/dataDePagamento";
import { deduzidosDaRescisao } from "../ferias/deduzidos";
import { JanelaDeRescisao, type Deduzido } from "./JanelaDeRescisao";

const NOME_DO_AVISO: Record<string, string> = { INDENIZADO: "indenizado", TRABALHADO: "trabalhado", DISPENSADO: "dispensado" };
/** O S-2299 na coluna "eSocial" (RES3): o selo diz a situação; o código vai na dica. */
const SELO_DO_S2299: Record<string, { texto: string; tom: TomDoSelo }> = {
  PENDENCIA: { texto: "Com pendência", tom: "atencao" },
  PRONTO: { texto: "Pronto", tom: "marca" },
  ENVIADO: { texto: "Enviado", tom: "sucesso" },
  ACEITO: { texto: "Enviado", tom: "sucesso" },
  REJEITADO: { texto: "Rejeitado", tom: "perigo" },
};

type Params = {
  empresa?: string;
  pessoa?: string;
  desligamento?: string;
  motivo?: string;
  aviso?: string;
  vencidos?: string;
  faltas?: string;
  saldoFgts?: string;
  adiantado?: string;
  nova?: string;
  passo?: string;
  aba?: string;
  search?: string;
  page?: string;
  rescisao?: string;
  acertar?: string;
  conferir?: string;
  grupo?: string;
  dataAviso?: string;
  departamento?: string;
};

/** Os campos da janela da rescisão em grupo que refazem a prévia. */
const PARAMETROS_DO_GRUPO = ["desligamento", "motivo", "aviso", "dataAviso", "departamento"] as const;
const urlDoDocumento = (id: string, tipo: "TRCT" | "AVISO_PREVIO" | "SEGURO") => `/api/dp2/rescisoes?id=${encodeURIComponent(id)}&tipo=${tipo}`;

type Aba = "em-andamento" | "pagas" | "todas";
const ABAS: Aba[] = ["em-andamento", "pagas", "todas"];
const POR_PAGINA = 30;
const MOTIVOS = Object.keys(MOTIVO_LABEL) as MotivoCanonico[];
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR");
const decimal = (n: number) => n.toFixed(2).replace(".", ",");

/**
 * Rescisões no DP (11/11/2026): as verbas do cálculo de rescisão do Connect
 * com INSS, IRRF e FGTS pelas tabelas do DP. Desde 25/11/2026
 * (funcionalidade-746, entrega 2.3) grava a rescisão, liga ao desligamento em
 * andamento e gera o S-2299 a partir dela; quem tem rescisão no mês sai da
 * folha mensal.
 *
 * Desde 09/12/2026 (MEL-1280, escolhas RES1, RES2, RES3, X9, X12 e X16 da
 * página de opções do DP) a tela é a lista no casco ("Em andamento · Pagas ·
 * Todas"), e "+ Nova rescisão" abre a janela em passos (`JanelaDeRescisao`).
 * A coluna "eSocial" tem o selo do S-2299 e "Gerar o evento" é o botão da
 * linha; o "⋯" leva o "Acertar a data do pagamento", o "Refazer" e o Excluir.
 * "Paga" é a rescisão cuja data do pagamento (a acertada ou, sem ela, o prazo
 * de 10 dias) já passou.
 *
 * Desde 17/12/2026 (FUN-1277): o TRCT com a quitação, a carta do aviso prévio e
 * os dados do seguro-desemprego em PDF saem da linha e do termo aberto,
 * "Conferir a multa do FGTS" refaz a conta do FGTS Digital e "Em grupo" grava
 * vários desligamentos de uma vez.
 */
export default async function RescisoesDoDp2({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const tela = await abrirTelaDeEmpresaDoDp2("dp2_rescisoes", params.empresa);
  if (!tela.empresa) {
    return (
      <PageContainer>
        <PageHeader title="Rescisões" />
        <FiltroDaEmpresa foco={tela.foco} />
        {tela.temEmpresas ? <EscolhaAEmpresa escolha={tela.escolha} /> : <EmptyState icon={<FileSignature />} title="Nenhuma empresa ativa" />}
      </PageContainer>
    );
  }
  const empresaId = tela.empresa.id;
  const aba: Aba = ABAS.includes(params.aba as Aba) ? (params.aba as Aba) : "em-andamento";
  const raiz = `/dp/rescisoes?empresa=${empresaId}`;
  const daAba = (a: Aba) => (a === "em-andamento" ? raiz : `${raiz}&aba=${a}`);
  const fecharHref = `${daAba(aba)}${params.search ? `&search=${encodeURIComponent(params.search)}` : ""}${params.page ? `&page=${params.page}` : ""}`;

  // Sócio, autônomo e estagiário não têm rescisão: o término sai no eSocial (S-2399).
  const pessoas = (await colaboradoresDaEmpresa(tela.tenantId, empresaId)).filter((p) => p.dp2Vinculo && !semVinculo(p.dp2Vinculo.categoria));
  const pessoa = params.pessoa ? pessoas.find((p) => p.id === params.pessoa) : undefined;
  // A pessoa do atalho que não está na lista (sem contrato, sem vínculo, outra empresa): a tela diz por quê (08/12/2026, BUG-1273).
  const foraDaTela = params.pessoa && !pessoa ? await pessoaPedidaForaDaTela(tela.ctx, params.pessoa, "rescisao", empresaId) : null;

  const comEsocial = await podeNoModulo(tela.ctx, "dp2_esocial", "agir");
  const prisma = getPrisma();
  const gravadas = await prisma.dp2Rescisao.findMany({
    where: { tenantId: tela.tenantId, companyId: empresaId },
    include: { person: { select: { name: true, dp2Vinculo: { select: { categoria: true } } } } },
    orderBy: { desligamento: "desc" },
  });
  const eventos = await prisma.dp2EventoEsocial.findMany({
    where: { tenantId: tela.tenantId, id: { in: gravadas.map((g) => g.eventoEsocialId).filter((x): x is string => !!x) } },
    select: { id: true, situacao: true },
  });
  const situacaoDoEvento = new Map(eventos.map((e) => [e.id, e.situacao]));

  // O salário restrito (a regra em src/lib/dp2/salarioRestrito.ts), como em
  // Colaboradores e na Competência — decisão do Kauan de 08/12/2026 (BUG-1273,
  // item 13): restrito, a simulação (o termo, tirado do salário) não sai, e o
  // líquido e o FGTS das gravadas ficam "Restrito".
  const restrito = await salarioRestrito(tela.ctx, "dp2_rescisoes", tela.setores, tela.empresa.id);

  const hojeIso = new Date().toISOString().slice(0, 10);
  const pagamentoDe = (g: { dataPagamento: Date | null; desligamento: Date }) => (g.dataPagamento ? g.dataPagamento.toISOString().slice(0, 10) : prazoDaRescisao(g.desligamento.toISOString().slice(0, 10)));
  const pagas = gravadas.filter((g) => pagamentoDe(g) <= hojeIso);
  const emAndamento = gravadas.filter((g) => pagamentoDe(g) > hojeIso);

  const podeSimular = tela.podeAgir && !restrito && pessoas.length > 0;
  const novaHref = (extra = "") => `${raiz}${aba === "em-andamento" ? "" : `&aba=${aba}`}&nova=1${extra}`;
  const grupoHref = `${raiz}${aba === "em-andamento" ? "" : `&aba=${aba}`}&grupo=1`;
  const cabecalho = (
    <PageHeader
      title="Rescisões"
      action={
        pessoas.length > 0 && !restrito && (tela.podeAgir || tela.semFolha) ? (
          tela.podeAgir ? (
            <div className="flex items-center gap-2">
              <Button href={grupoHref} scroll={false} variant="secondary">
                <Users size={14} aria-hidden="true" />
                Em grupo
              </Button>
              <Button href={novaHref()} scroll={false}>
                <Plus size={14} aria-hidden="true" />
                Nova rescisão
              </Button>
            </div>
          ) : (
            // Quem chega pelo "Também em…" vê o botão desabilitado com o motivo (BUG-1273).
            <Button disabled title={tela.semFolha ?? undefined}>
              <Plus size={14} aria-hidden="true" />
              Nova rescisão
            </Button>
          )
        ) : undefined
      }
    />
  );

  // ─── A janela da nova rescisão (o simulador de antes) ────────────────────
  let janela: React.ReactNode = null;
  if (podeSimular && (params.nova === "1" || !!pessoa)) {
    const desligamento = ISO.test(params.desligamento ?? "")
      ? params.desligamento!
      : pessoa?.dismissalDate
        ? pessoa.dismissalDate.toISOString().slice(0, 10)
        : "";
    const motivo = (MOTIVOS as string[]).includes(params.motivo ?? "") ? (params.motivo as MotivoCanonico) : "DISPENSA_SEM_JUSTA_CAUSA";
    const aviso = params.aviso === "TRABALHADO" || params.aviso === "DISPENSADO" ? params.aviso : "INDENIZADO";
    const completo = !!pessoa && desligamento !== "";
    const passo: 1 | 2 = params.passo === "2" && completo ? 2 : 1;
    let deduzidos: { vencidos: Deduzido; faltas: Deduzido; adiantado: Deduzido; saldoFgts: Deduzido | null } | null = null;
    // A data do aviso: no indenizado, o último dia; no trabalhado, os dias devidos antes dele.
    const avisoAuto =
      passo === 2 && pessoa?.admissionDate && motivoTemAviso(motivo)
        ? aviso === "TRABALHADO"
          ? new Date(new Date(`${desligamento}T00:00:00.000Z`).getTime() - (motivo === "PEDIDO_DEMISSAO" ? 30 : diasDeAvisoPrevio(pessoa.admissionDate, new Date(`${desligamento}T00:00:00.000Z`))) * 86_400_000).toISOString().slice(0, 10)
          : desligamento
        : "";
    let recibo: React.ReactNode = null;
    let podeGravar = false;
    const jaGravada = pessoa ? gravadas.find((g) => g.personId === pessoa.id && !g.reintegradoEm) : undefined;
    if (passo === 2 && pessoa) {
      const auto = await deduzidosDaRescisao(tela.tenantId, empresaId, pessoa, desligamento);
      const vencidos = Math.max(0, Math.min(2, lerInteiro(params.vencidos ?? "") ?? auto.vencidos));
      const faltas = Math.max(0, lerInteiro(params.faltas ?? "") ?? auto.faltas);
      const adiantadoAuto = auto.adiantado ? decimal(auto.adiantado.valor) : "";
      const adiantado = params.adiantado !== undefined ? lerNumero(params.adiantado) ?? 0 : (auto.adiantado?.valor ?? 0);
      const saldoFgts = params.saldoFgts !== undefined ? lerNumero(params.saldoFgts) : (auto.saldoFgts?.valor ?? null);
      deduzidos = {
        vencidos: { automatico: String(auto.vencidos), valor: String(vencidos), texto: auto.vencidos === 0 ? "Nenhuma" : `${auto.vencidos} ${auto.vencidos === 1 ? "período" : "períodos"}`, origem: "dos períodos aquisitivos" },
        faltas: { automatico: String(auto.faltas), valor: String(faltas), texto: auto.faltas === 0 ? "Nenhuma" : `${auto.faltas} ${auto.faltas === 1 ? "falta" : "faltas"}`, origem: "de Atestados e faltas" },
        adiantado: {
          automatico: adiantadoAuto,
          valor: params.adiantado ?? adiantadoAuto,
          texto: auto.adiantado ? brl(auto.adiantado.valor) : "",
          origem: auto.adiantado ? `da 1ª parcela de ${auto.adiantado.ano}` : "",
          vazio: "Nada pago na 1ª parcela fechada",
        },
        // O saldo de antes do DP, da Implantação (FUN-1274); sem ele, o campo fica aberto.
        saldoFgts: auto.saldoFgts ? { automatico: decimal(auto.saldoFgts.valor), valor: params.saldoFgts ?? decimal(auto.saldoFgts.valor), texto: brl(auto.saldoFgts.valor), origem: auto.saldoFgts.memoria } : null,
      };
      if (!restrito && pessoa?.dp2Vinculo && desligamento) {
        const r = await calcularRescisaoDaPessoa(tela.tenantId, pessoa, {
          desligamento,
          motivo,
          aviso,
          vencidos,
          faltas,
          saldoFgts,
          adiantado,
        });
        if (!r.ok) {
          recibo = (
            <Aviso tom="perigo">
              {pessoa.name}: {r.erro}
            </Aviso>
          );
        } else {
          const c = r.calculo;
          podeGravar = true;
          recibo = (
            <>
              <p className="text-ui text-fg-muted mb-3">
                Admitido em {formatCalendarDate(pessoa.admissionDate!)} · FGTS na guia {brl(c.fgts)}
                {c.multaFgts !== null ? ` + multa ${brl(c.multaFgts)}` : ""}
              </p>
              {c.faltando.length > 0 && (
                <Aviso tom="info" className="mb-3">
                  {c.faltando.join(" ")}
                </Aviso>
              )}
              <Recibo
                linhas={c.linhas.map((l) => ({ nome: l.nome, valor: l.valor, tipo: l.tipo, memoria: l.memoria, motivo: l.motivo }))}
                proventos={c.proventos}
                descontos={c.descontos}
                liquido={c.liquido}
                alertas={c.alertas}
              />
              <BlocoRecolhivel className="mt-4" titulo="Média de variáveis" resumo="como foi calculada">
                <p className="text-ui text-fg-muted">{r.media.memoria}</p>
              </BlocoRecolhivel>
            </>
          );
        }
      }
    }
    janela = (
      <JanelaDeRescisao
        key="nova"
        acao={gravarRescisaoAction}
        excluir={excluirRescisaoAction}
        companyId={empresaId}
        endereco={novaHref()}
        fecharHref={fecharHref}
        gravadaHref={daAba("em-andamento")}
        pessoas={pessoas.map((p) => ({ value: p.id, label: p.name }))}
        motivos={MOTIVOS.map((m) => ({ value: m, label: MOTIVO_LABEL[m] }))}
        campos={{ pessoa: pessoa?.id ?? "", desligamento, motivo, aviso }}
        passo={passo}
        deduzidos={deduzidos}
        dataAviso={motivoTemAviso(motivo) ? avisoAuto : null}
        saldoFgts={params.saldoFgts ?? ""}
        jaGravada={
          jaGravada && pessoa
            ? { id: jaGravada.id, texto: `${pessoa.name} já tem rescisão gravada (desligamento em ${formatCalendarDate(jaGravada.desligamento)}). Para gravar esta, refaça: a gravada é excluída.` }
            : null
        }
        podeGravar={podeGravar}
        recibo={recibo}
      />
    );
  }

  // ─── Em grupo (FUN-1277) ─────────────────────────────────────────────────
  let grupo: React.ReactNode = null;
  if (podeSimular && params.grupo === "1") {
    const motivo = (MOTIVOS as string[]).includes(params.motivo ?? "") ? (params.motivo as MotivoCanonico) : "DISPENSA_SEM_JUSTA_CAUSA";
    const aviso = params.aviso === "TRABALHADO" || params.aviso === "DISPENSADO" ? params.aviso : "INDENIZADO";
    const desligamento = ISO.test(params.desligamento ?? "") ? params.desligamento! : "";
    const departamento = params.departamento ?? "";
    const jaTem = new Set(gravadas.filter((g) => !g.reintegradoEm).map((g) => g.personId));
    const candidatas = pessoas.filter((p) => !jaTem.has(p.id) && !p.dismissalDate);
    const departamentos = [...new Set(candidatas.map((p) => p.dp2Vinculo?.departamento).filter((d): d is string => !!d))].sort((a, b) => a.localeCompare(b, "pt-BR"));
    const previa: { id: string; nome: string; vencidos: number; faltas: number; adiantado: number; liquido: number | null; avisos: string[]; motivo: string | null }[] = [];
    if (desligamento) {
      for (const p of candidatas.filter((x) => !departamento || x.dp2Vinculo?.departamento === departamento)) {
        const d = await deduzidosDaRescisao(tela.tenantId, empresaId, p, desligamento);
        const adiantado = d.adiantado?.valor ?? 0;
        const base = { id: p.id, nome: p.name, vencidos: d.vencidos, faltas: d.faltas, adiantado };
        const admissaoDepois = p.admissionDate !== null && p.admissionDate.toISOString().slice(0, 10) > desligamento;
        const r = admissaoDepois ? ({ ok: false, erro: "Admissão depois do desligamento." } as const) : await calcularRescisaoDaPessoa(tela.tenantId, p, { desligamento, motivo, aviso, vencidos: d.vencidos, faltas: d.faltas, saldoFgts: d.saldoFgts?.valor ?? null, adiantado });
        previa.push(r.ok ? { ...base, liquido: r.calculo.liquido, avisos: r.calculo.alertas, motivo: null } : { ...base, liquido: null, avisos: [], motivo: r.erro });
      }
    }
    grupo = (
      <JanelaDoGrupo
        key="grupo"
        titulo="Rescisão em grupo"
        acao={gravarRescisoesEmGrupoAction}
        companyId={empresaId}
        endereco={grupoHref}
        fecharHref={fecharHref}
        gravadaHref={daAba("em-andamento")}
        parametros={PARAMETROS_DO_GRUPO}
        previaDe={desligamento ? PARAMETROS_DO_GRUPO.map((p) => params[p] ?? "") : null}
        rotulo="Gravar as rescisões"
        podeGravar={previa.some((l) => l.liquido !== null)}
        previa={
          !desligamento ? (
            <VazioDeSecao>Preencha o último dia e o motivo e veja a prévia: o líquido de cada um, e quem fica de fora.</VazioDeSecao>
          ) : previa.length === 0 ? (
            <VazioDeSecao>Ninguém ativo sem rescisão gravada neste recorte.</VazioDeSecao>
          ) : (
            <>
              <Aviso tom="atencao" className="mb-4">
                Gravar desliga da empresa cada colaborador marcado e tira todos da folha do mês. Para rever um caso antes (férias vencidas, faltas, 13º), use “Nova rescisão”. O saldo do FGTS vem da Implantação; de quem não tem, informe depois, em “Conferir a multa do FGTS”.
              </Aviso>
              <TabelaPadrao key={PARAMETROS_DO_GRUPO.map((p) => params[p] ?? "").join("|")}>
                <table className="w-full">
                  <thead>
                    <tr>
                      <th className={TH}>Colaborador</th>
                      <th className={TH_NUM}>Férias vencidas</th>
                      <th className={TH_NUM}>Faltas</th>
                      <th className={TH_NUM}>13º adiantado</th>
                      <th className={TH_NUM}>Líquido</th>
                      <th className={TH}>Observação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previa.map((l) => (
                      <tr key={l.id} className={TR}>
                        <td className={TD}>
                          <Checkbox id={`grupo-${l.id}`} name="pessoas" value={l.id} disabled={l.liquido === null} label={l.nome} />
                        </td>
                        <td className={TD_NUM}>{l.vencidos}</td>
                        <td className={TD_NUM}>{l.faltas}</td>
                        <td className={TD_NUM}>{l.adiantado > 0 ? brl(l.adiantado) : "—"}</td>
                        <td className={TD_NUM}>{l.liquido === null ? "—" : brl(l.liquido)}</td>
                        <td className={`${TD} text-helper text-fg-muted max-w-md`}>{l.motivo ?? l.avisos.join(" ")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TabelaPadrao>
            </>
          )
        }
      >
        <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <CampoForm label="Último dia trabalhado" htmlFor="grupo-desligamento" required>
            <CampoData id="grupo-desligamento" name="desligamento" defaultValue={desligamento} required />
          </CampoForm>
          <CampoForm label="Motivo" htmlFor="grupo-motivo">
            <Select id="grupo-motivo" name="motivo" defaultValue={motivo}>
              {MOTIVOS.map((m) => (
                <option key={m} value={m}>
                  {MOTIVO_LABEL[m]}
                </option>
              ))}
            </Select>
          </CampoForm>
          <CampoForm label="Aviso prévio" htmlFor="grupo-aviso">
            <Select id="grupo-aviso" name="aviso" defaultValue={aviso}>
              <option value="INDENIZADO">Indenizado</option>
              <option value="TRABALHADO">Trabalhado</option>
              <option value="DISPENSADO">Dispensado</option>
            </Select>
          </CampoForm>
          <CampoForm label="Data do aviso" htmlFor="grupo-data-aviso" dica="Vai no TRCT e na carta. Em branco, sai para preencher à mão.">
            <CampoData id="grupo-data-aviso" name="dataAviso" defaultValue={ISO.test(params.dataAviso ?? "") ? params.dataAviso! : ""} />
          </CampoForm>
          <CampoForm label="Departamento" htmlFor="grupo-departamento">
            <Select id="grupo-departamento" name="departamento" defaultValue={departamento} disabled={departamentos.length === 0}>
              <option value="">{departamentos.length === 0 ? "Cadastre no contrato, em Colaboradores" : "Todos"}</option>
              {departamentos.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </Select>
          </CampoForm>
        </div>
      </JanelaDoGrupo>
    );
  }

  // ─── Os documentos e a conferência da multa de cada gravada (FUN-1277) ───
  const documentosDe = (g: (typeof gravadas)[number]) => {
    const motivo = g.motivo as MotivoCanonico;
    return [
      ...(restrito ? [] : [{ tipo: "TRCT" as const, botao: "TRCT e quitação", menu: "Baixar o TRCT e a quitação" }]),
      ...(recusaDoAvisoPrevio(motivo) ? [] : [{ tipo: "AVISO_PREVIO" as const, botao: "Aviso prévio", menu: "Baixar o aviso prévio" }]),
      ...(restrito || recusaDoSeguro(motivo) ? [] : [{ tipo: "SEGURO" as const, botao: "Dados do seguro-desemprego", menu: "Baixar os dados do seguro" }]),
    ];
  };
  const temMulta = (g: (typeof gravadas)[number]) => recusaDaConferencia(g.motivo as MotivoCanonico, ehDomestico(g.person.dp2Vinculo?.categoria)) === null;
  const daConferencia = tela.podeAgir && !restrito && params.conferir ? gravadas.find((g) => g.id === params.conferir && temMulta(g)) : undefined;
  const anterior = daConferencia ? conferenciaGravada(daConferencia.conferenciaFgts) : null;
  const conferencia = daConferencia && (
    <ModalDoDp2
      titulo="Conferir a multa do FGTS"
      apoio={`Rescisão de ${daConferencia.person.name} · FGTS das verbas ${brl(Number(daConferencia.fgts))} · multa de ${FGTS_MULTA_PCT[daConferencia.motivo as MotivoCanonico] * 100}%`}
      acao={conferirMultaDoFgtsAction}
      rotulo="Conferir"
      fecharHref={`${fecharHref}&rescisao=${daConferencia.id}`}
    >
      <input type="hidden" name="rescisaoId" value={daConferencia.id} />
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <CampoForm label="Base para fins rescisórios" htmlFor="fgts-base" required dica="O valor que a Caixa informa para o trabalhador, usado no FGTS Digital em Remunerações para fins rescisórios.">
          <CampoComMascara id="fgts-base" name="base" mascara="dinheiro" defaultValue={anterior ? decimal(anterior.base) : daConferencia.saldoFgts !== null ? decimal(Number(daConferencia.saldoFgts)) : ""} required />
        </CampoForm>
        <CampoForm label="Multa na guia" htmlFor="fgts-guia" required dica="A indenização compensatória que o FGTS Digital calculou.">
          <CampoComMascara id="fgts-guia" name="multaNaGuia" mascara="dinheiro" defaultValue={anterior ? decimal(anterior.multaNaGuia) : ""} required />
        </CampoForm>
        <CampoForm label="FGTS do mês anterior fora da base" htmlFor="fgts-mes-anterior" dica="Se o depósito do mês anterior ainda não aparece na base, informe o valor. Em branco, já está nela.">
          <CampoComMascara id="fgts-mes-anterior" name="mesAnterior" mascara="dinheiro" defaultValue={anterior && anterior.mesAnterior > 0 ? decimal(anterior.mesAnterior) : ""} />
        </CampoForm>
        <div className="sm:col-span-2">
          <Checkbox id="fgts-inclui" name="incluiVerbas" defaultChecked={anterior?.incluiVerbas ?? false} label="A base já inclui o FGTS das verbas da rescisão" helper="Sem marcar, o Connect soma o FGTS do mês da rescisão, do 13º e do aviso indenizado, como o FGTS Digital faz." />
        </div>
      </div>
    </ModalDoDp2>
  );

  // ─── O termo gravado, ao abrir a linha ───────────────────────────────────
  const aberta = params.rescisao ? gravadas.find((g) => g.id === params.rescisao) : undefined;
  const conferenciaAberta = aberta ? conferenciaGravada(aberta.conferenciaFgts) : null;
  const termoGravado = aberta && (
    <ModalDoDp2 titulo={`Rescisão de ${aberta.person.name}`} fecharHref={fecharHref}>
      <p className="text-ui text-fg-muted mb-3">
        {MOTIVO_LABEL[aberta.motivo as MotivoCanonico] ?? aberta.motivo} · aviso {NOME_DO_AVISO[aberta.aviso] ?? aberta.aviso} · desligado em {formatCalendarDate(aberta.desligamento)} · pagamento{" "}
        {aberta.dataPagamento ? `em ${formatCalendarDate(aberta.dataPagamento)}` : `até ${dataBr(prazoDaRescisao(aberta.desligamento.toISOString().slice(0, 10)))}`} · férias vencidas {aberta.periodosVencidos} · faltas {aberta.faltas}
        {aberta.dataAviso ? ` · aviso dado em ${formatCalendarDate(aberta.dataAviso)}` : ""}
        {aberta.reintegradoEm ? ` · reintegrado(a) em ${formatCalendarDate(aberta.reintegradoEm)}, na folha desde ${formatCalendarDate(aberta.reintegradoDesde!)}` : ""}
      </p>
      <div className="mb-4">
        <DocumentosDoRegistro
          documentos={documentosDe(aberta).map((d) => ({ rotulo: d.botao, url: urlDoDocumento(aberta.id, d.tipo) }))}
          guardar={tela.podeAgir && !restrito ? { acao: guardarDocumentosDaRescisaoAction, campos: { rescisaoId: aberta.id } } : undefined}
        />
      </div>
      {!restrito && conferenciaAberta && (
        <Aviso tom={conferenciaAberta.bate ? "sucesso" : "perigo"} className="mb-4">
          {conferenciaAberta.bate
            ? `Multa do FGTS conferida com a guia: ${brl(conferenciaAberta.multaNaGuia)}.`
            : `A multa na guia é ${brl(conferenciaAberta.multaNaGuia)} e o esperado é ${brl(conferenciaAberta.esperada)} (diferença de ${brl(conferenciaAberta.diferenca)}).`}{" "}
          Conta: {conferenciaAberta.memoria}.
        </Aviso>
      )}
      {restrito ? (
        <Aviso tom="neutro">
          <strong className="font-medium">Salário restrito.</strong> {TEXTO_DO_SALARIO_RESTRITO[restrito]}
        </Aviso>
      ) : (
        <Recibo
          linhas={Array.isArray(aberta.linhas) ? (aberta.linhas as unknown as LinhaDeRecibo[]) : []}
          proventos={Number(aberta.proventos)}
          descontos={Number(aberta.descontos)}
          liquido={Number(aberta.liquido)}
          alertas={Array.isArray(aberta.alertas) ? (aberta.alertas as unknown as string[]) : []}
        />
      )}
    </ModalDoDp2>
  );

  // ─── Acertar a data em que a rescisão foi paga (melhoria-866) ───────────
  const doAcerto = tela.podeAgir && params.acertar ? gravadas.find((g) => g.id === params.acertar) : undefined;
  const acerto = doAcerto && (
    <ModalDoDp2
      titulo="Acertar a data do pagamento"
      apoio={`Rescisão de ${doAcerto.person.name} · desligamento em ${formatCalendarDate(doAcerto.desligamento)}`}
      acao={acertarPagamentoDaRescisaoAction}
      rotulo="Acertar a data"
      fecharHref={fecharHref}
    >
      <input type="hidden" name="rescisaoId" value={doAcerto.id} />
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <CampoForm label="Nova data do pagamento" htmlFor="acertoDataPagamento" required>
          <CampoData id="acertoDataPagamento" name="dataPagamento" defaultValue={pagamentoDe(doAcerto)} required />
        </CampoForm>
        <CampoForm label="Motivo" htmlFor="acertoMotivo" required>
          <Input id="acertoMotivo" name="motivo" placeholder="Ex.: pago no dia seguinte" required />
        </CampoForm>
      </div>
    </ModalDoDp2>
  );

  // ─── A lista ─────────────────────────────────────────────────────────────
  const termo = params.search?.trim() ? semAcento(params.search.trim()) : "";
  const daLista = (aba === "pagas" ? pagas : aba === "todas" ? gravadas : emAndamento).filter((g) => !termo || semAcento(g.person.name).includes(termo));
  const pagina = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const naPagina = daLista.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);
  const abas = [
    { chave: "em-andamento", rotulo: "Em andamento", href: daAba("em-andamento"), icone: <Hourglass />, contagem: emAndamento.length, dica: "A data do pagamento ainda não chegou." },
    { chave: "pagas", rotulo: "Pagas", href: daAba("pagas"), icone: <CircleCheck />, contagem: pagas.length },
    { chave: "todas", rotulo: "Todas", href: daAba("todas"), icone: <List />, contagem: gravadas.length },
  ];
  const itensDaLinha = (g: (typeof gravadas)[number]): ItemDaLinha[] => [
    ...documentosDe(g).map((d) => ({ rotulo: d.menu, baixar: urlDoDocumento(g.id, d.tipo) })),
    ...(restrito ? [] : [{ rotulo: "Guardar nos Arquivos", acao: guardarDocumentosDaRescisaoAction, campos: { rescisaoId: g.id }, icone: "guardar" as const }]),
    ...(!restrito && temMulta(g) ? [{ rotulo: "Conferir a multa do FGTS", href: `${fecharHref}&conferir=${g.id}`, icone: "conferir" as const }] : []),
    { rotulo: "Acertar a data do pagamento", href: `${fecharHref}&acertar=${g.id}`, icone: "data" },
    ...(podeSimular && !g.reintegradoEm
      ? [
          {
            rotulo: "Refazer",
            href: novaHref(`&pessoa=${g.personId}&desligamento=${g.desligamento.toISOString().slice(0, 10)}&motivo=${g.motivo}&aviso=${g.aviso}&passo=2`),
            icone: "refazer" as const,
          },
        ]
      : []),
    // A do reintegrado fica guardada (BUG-1402).
    ...(g.reintegradoEm ? [] : [{
      rotulo: "Excluir",
      acao: excluirRescisaoAction,
      campos: { rescisaoId: g.id },
      icone: "excluir" as const,
      perigo: true,
      confirmar: {
        titulo: "Excluir esta rescisão?",
        texto: "A pessoa volta para a folha mensal do mês do desligamento, e o S-2299 que ainda não foi enviado é apagado junto.",
        rotulo: "Excluir",
      },
    }]),
  ];

  const lista =
    daLista.length === 0 ? (
      termo ? (
        <EmptyState icon={<Search />} title="Ninguém encontrado" description="Confira o nome ou limpe a busca." />
      ) : (
        <EmptyState
          icon={<FileSignature />}
          title={aba === "pagas" ? "Nenhuma rescisão paga" : aba === "todas" ? "Nenhuma rescisão gravada" : "Nenhuma rescisão em andamento"}
          description="As rescisões gravadas nesta empresa aparecem aqui. Use “Nova rescisão”, no alto da tela."
        />
      )
    ) : (
      <TabelaPadrao>
        <table className="w-full">
          <thead>
            <tr>
              <th className={TH}>Colaborador</th>
              <th className={TH}>Desligamento</th>
              <th className={TH}>Motivo</th>
              <th className={TH}>Pagamento</th>
              <th className={TH_NUM}>Líquido</th>
              <th className={TH_NUM}>FGTS + multa</th>
              <th className={TH}>eSocial</th>
              {tela.podeAgir && <CabecalhoDeAcoes />}
            </tr>
          </thead>
          <tbody>
            {naPagina.map((g) => {
              const situacao = g.eventoEsocialId ? situacaoDoEvento.get(g.eventoEsocialId) : undefined;
              const selo = situacao ? (SELO_DO_S2299[situacao] ?? { texto: situacao.toLowerCase(), tom: "neutro" as const }) : { texto: "Não gerado", tom: "atencao" as const };
              const gera = comEsocial && tela.podeAgir && (!situacao || situacao === "PENDENCIA" || situacao === "PRONTO");
              return (
                <tr key={g.id} className={`${TR} relative`}>
                  <td className={TD}>
                    <Link href={`${fecharHref}&rescisao=${g.id}`} scroll={false} aria-label={`Abrir a rescisão de ${g.person.name}`} className="font-medium text-fg hover:underline after:absolute after:inset-0 after:content-['']">
                      {g.person.name}
                    </Link>
                  </td>
                  <td className={TD}>{formatCalendarDate(g.desligamento)}</td>
                  <td className={TD}>
                    {MOTIVO_LABEL[g.motivo as MotivoCanonico] ?? g.motivo} · aviso {NOME_DO_AVISO[g.aviso] ?? g.aviso}
                  </td>
                  <td className={TD}>
                    {g.dataPagamento ? formatCalendarDate(g.dataPagamento) : <span className="text-fg-muted">até {dataBr(prazoDaRescisao(g.desligamento.toISOString().slice(0, 10)))}</span>}
                  </td>
                  <td className={TD_NUM}>{restrito ? <span className="text-fg-muted">Restrito</span> : brl(Number(g.liquido))}</td>
                  <td className={TD_NUM}>
                    {restrito ? (
                      <span className="text-fg-muted">Restrito</span>
                    ) : (
                      <>
                        {brl(Number(g.fgts))}
                        {g.multaFgts !== null ? ` + ${brl(Number(g.multaFgts))}` : ""}
                      </>
                    )}
                  </td>
                  <td className={TD}>
                    <Selo tom={selo.tom} dica="S-2299: o evento do desligamento no eSocial">
                      {selo.texto}
                    </Selo>
                    {g.reintegradoEm && (
                      <Selo tom="marca" dica={`Pelo S-2298 aceito, voltou à folha em ${formatCalendarDate(g.reintegradoDesde!)}`} className="ml-1.5">
                        Reintegrado
                      </Selo>
                    )}
                  </td>
                  {tela.podeAgir && (
                    <td className={`${TD} ${COLUNA_PELO_CONTEUDO}`}>
                      <div className="flex flex-nowrap items-center justify-end gap-1.5">
                        {gera && (
                          <FormularioDoDp2 acao={gerarDesligamentoAction} rotulo={situacao ? "Gerar de novo" : "Gerar o evento"} rotuloEnviando="Gerando…" variante="secondary" tamanho="xs" className="relative z-10">
                            <input type="hidden" name="rescisaoId" value={g.id} />
                          </FormularioDoDp2>
                        )}
                        <MaisAcoesDaLinha rotulo={`Mais ações da rescisão de ${g.person.name}`} itens={itensDaLinha(g)} />
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </TabelaPadrao>
    );

  return (
    <PageContainer>
      {cabecalho}
      <FiltroDaEmpresa foco={tela.foco} />
      {params.pessoa && <AvisoDaPessoaForaDaTela fora={foraDaTela} tela="rescisao" personId={params.pessoa} />}
      {restrito && (
        <Aviso tom="neutro" className="mb-4">
          <strong className="font-medium">Salário restrito.</strong> {TEXTO_DO_SALARIO_RESTRITO[restrito]} A simulação e os valores das rescisões ficam de fora; as datas e o S-2299 aparecem.
        </Aviso>
      )}
      {pessoas.length === 0 && gravadas.length === 0 ? (
        <EmptyState
          icon={<FileSignature />}
          title="Ninguém com contrato no DP"
          description="Crie o contrato dos colaboradores em Colaboradores para calcular a rescisão."
          action={<Button href="/dp/colaboradores">Ir para Colaboradores</Button>}
        />
      ) : (
        <>
          <AbasDeLink abas={abas} ativa={aba} aria-label="Situação das rescisões" />
          <CascoDaTabela contagem={contarItens(daLista.length, "rescisão", "rescisões")} busca={<DebouncedSearchInput placeholder="Buscar colaborador…" className="w-72 max-w-full" />}>
            {lista}
          </CascoDaTabela>
          <Pagination
            page={pagina}
            totalPages={Math.max(1, Math.ceil(daLista.length / POR_PAGINA))}
            buildHref={(n) => `${daAba(aba)}${params.search ? `&search=${encodeURIComponent(params.search)}` : ""}&page=${n}`}
            total={daLista.length}
            rotulo="rescisões"
          />
        </>
      )}
      {janela}
      {grupo}
      {conferencia}
      {termoGravado}
      {acerto}
    </PageContainer>
  );
}

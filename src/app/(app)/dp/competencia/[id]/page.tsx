import Link from "next/link";
import { notFound } from "next/navigation";
import { Calculator, Download, Link2, RotateCcw, CalendarClock, Undo2 } from "lucide-react";
import { PassosDaCompetencia, type PassoDaCompetencia } from "@/components/dp2/PassosDaCompetencia";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { contarItens } from "@/components/shared/CascoDaTabela";
import { Selo, COR_DO_TOM, type TomDoSelo } from "@/components/ui/Selo";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { FiltroDaEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { FormularioDoDp2 } from "@/components/dp2/Formulario";
import { FocoNaEmpresaDaTela } from "@/components/dp2/FocoNaEmpresaDaTela";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { canActOnSector, canManageSector, getAuthContext } from "@/lib/auth/context";
import { nomeExibicao } from "@/lib/companyName";
import { lerEmpresaEmFoco, podeUsarOFoco } from "@/lib/empresas/focoServidor";
import { recusaDoRh } from "@/lib/setores/empresasDoRhServidor";
import { salarioRestrito } from "@/lib/dp2/salarioRestritoServidor";
import { TEXTO_DO_SALARIO_RESTRITO } from "@/lib/dp2/salarioRestrito";
import { formatInstantDateTime } from "@/lib/format";
import { dataBr } from "@/lib/dp2/dataDePagamento";
import { brl, nomeDaCompetencia, NOME_DA_SITUACAO, NOME_DO_TIPO_DE_COMPETENCIA, TOM_DA_SITUACAO } from "@/lib/dp2/tela";
import type { Encargos, ItemDoHolerite, Provisoes } from "@/lib/dp2/mensal";
import { calcularCompetenciaAction, fecharCompetenciaAction } from "../../actions";
import { buscarCompetencia, dadosDaFolha, type DadosDaFolha } from "./_dados";
import { etapaDaUrl, hrefDaFolha, type Etapa, type ParametrosDaFolha } from "./_pecas/enderecos";
import { EtapaLancar } from "./_etapas/Lancar";
import { EtapaConferir } from "./_etapas/Conferir";
import { EtapaFechar } from "./_etapas/Fechar";
import { JanelaDaCompetencia } from "./_pecas/Janelas";
import { PainelDoHolerite } from "./_pecas/PainelDoHolerite";
import { Holerite, type MemoriaDoHolerite } from "./_pecas/Holerite";

const n = (v: unknown) => Number(v ?? 0);
/** O botão de uma ação só, sem o respiro que o formulário do DP põe acima do botão quando há campo escondido. */
const SEM_RESPIRO = "[&>div]:mt-0";

/**
 * Uma competência do DP 2 (11/11/2026): lançar os eventos do mês, calcular,
 * conferir (holerite com memória de cálculo e comparativo com a Domínio) e
 * fechar.
 *
 * Desde 09/12/2026 (MEL-1280, escolhas CD1–CD4, AB1, CA0 e FE2 da página de
 * opções do DP): três etapas, Lançar · Conferir · Fechar — a Abrir virou a
 * meta do cabeçalho ("14 com contrato · 1 sem contrato ›") e o Calcular, a
 * ação principal do cabeçalho. A ação principal muda com a situação (Aberta:
 * Calcular a folha; Calculada: Fechar competência; Fechada: Baixar holerites)
 * e o resto vai no "Mais ações". A faixa tem 4 números (Líquido, Proventos,
 * Custo para a empresa, Pessoas) e os avisos viram a faixa "Pedem atenção". A
 * data do pagamento é uma só, na meta. O desenho de cada etapa mora em
 * `_etapas/`, o que se lê do banco em `_dados.ts` e as janelas em `_pecas/`.
 */
export default async function CompetenciaDoDp2({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<ParametrosDaFolha> }) {
  const { id } = await params;
  const sp = await searchParams;
  // A mesma tela abre as parcelas do 13º: vale o módulo da competência ou o do 13º.
  const modulo = (await podeNoModulo(await getAuthContext(), "dp2_competencia", "ver")) ? "dp2_competencia" : "dp2_decimo";
  const { ctx, setor } = await abrirTelaDoModulo(modulo);
  const comp = await buscarCompetencia(ctx.tenantId, id);
  if (!comp) notFound();
  const empresa = nomeExibicao(comp.company);
  const usaFoco = await podeUsarOFoco(ctx);
  const foco = usaFoco ? await lerEmpresaEmFoco(ctx) : null;
  const titulo = `${NOME_DO_TIPO_DE_COMPETENCIA[comp.tipo] ?? comp.tipo} · ${nomeDaCompetencia(comp.ano, comp.mes)}`;
  // A volta é para a lista de onde a folha veio: as parcelas do 13º voltam para o 13º, se a pessoa tem o módulo.
  const voltaAoDecimo = comp.tipo !== "MENSAL" && (modulo === "dp2_decimo" || (await podeNoModulo(ctx, "dp2_decimo", "ver")));
  const voltar = voltaAoDecimo ? { rotulo: "13º salário", href: "/dp/decimo-terceiro" } : { rotulo: "Competência do mês", href: "/dp/competencia" };

  // A empresa fora das que o setor vê no RH (06/12/2026, MEL-1142): o mesmo 404
  // de uma competência que não existe, como o gate do módulo.
  if (await recusaDoRh(ctx, [comp.companyId])) notFound();

  if (foco && !foco.grupo.includes(comp.companyId)) {
    return (
      <PageContainer>
        <PageHeader title={titulo} subtitle={empresa} voltar={voltar} />
        <Aviso tom="atencao">
          Esta competência é de {empresa}, e você está trabalhando em {foco.nome}. Troque a empresa na faixa acima para abrir esta folha.
        </Aviso>
      </PageContainer>
    );
  }

  // A folha mostra o salário: a competência da empresa do escritório, sem a
  // permissão de ver salário, e a de quem entra só pelo "Também em…", sem o
  // "Ver salário" do setor (ou sem a permissão), ficam restritas. A regra em
  // src/lib/dp2/salarioRestrito.ts.
  const restrito = await salarioRestrito(ctx, modulo, setor, comp.companyId);
  if (restrito) {
    return (
      <PageContainer>
        <PageHeader title={titulo} subtitle={empresa} voltar={voltar} />
        <Aviso tom="neutro">
          <strong className="font-medium">Restrito.</strong> {TEXTO_DO_SALARIO_RESTRITO[restrito]}
        </Aviso>
      </PageContainer>
    );
  }

  const podeAgir = canActOnSector(ctx, setor);
  const podeGerir = canManageSector(ctx, setor);
  const d = await dadosDaFolha(ctx.tenantId, comp);
  const { fechada, mensal, calculada, calculos, totais } = d;

  // As etapas (CD1): Lançar fica liberado enquanto a competência existe (sem
  // lançamento, a folha sai só com o salário); Conferir, depois de calcular;
  // Fechar, com a folha calculada e sem lançamento novo depois do cálculo.
  const etapas: { chave: Etapa; nome: string; feita: boolean; liberada: boolean }[] = [
    { chave: "lancar", nome: mensal ? "Lançar" : "Contratos", feita: comp.situacao !== "ABERTA", liberada: true },
    { chave: "conferir", nome: "Conferir", feita: fechada, liberada: calculada },
    { chave: "fechar", nome: "Fechar", feita: fechada, liberada: comp.situacao !== "ABERTA" },
  ];
  const holeriteAberto = (sp.holerite || sp.pessoa) && calculada ? (sp.holerite || sp.pessoa) : undefined;
  const sugerida: Etapa = fechada ? "fechar" : comp.situacao === "CALCULADA" ? "conferir" : "lancar";
  const pedida = etapaDaUrl(sp.etapa, calculada);
  const etapa: Etapa = (pedida && etapas.find((e) => e.chave === pedida)?.liberada ? pedida : null) ?? (holeriteAberto ? "conferir" : sugerida);
  // Os filtros da lista ficam no endereço da etapa Lançar; o holerite, no da Conferir.
  const daEtapa = { etapa, ...(etapa === "lancar" ? { busca: sp.busca, origem: sp.origem, rubrica: sp.rubrica, agrupar: sp.agrupar } : {}) };
  const aqui = { ...daEtapa, holerite: etapa === "conferir" ? holeriteAberto : undefined };
  const href = (extra: Record<string, string | null | undefined>) => hrefDaFolha(comp.id, { ...aqui, ...extra });
  const fecharHref = hrefDaFolha(comp.id, aqui);
  const passos: PassoDaCompetencia[] = etapas.map((e) => ({
    label: e.nome,
    href: hrefDaFolha(comp.id, { etapa: e.chave }),
    status: e.chave === etapa ? "current" : e.feita ? "done" : "upcoming",
    disabled: !e.liberada,
  }));

  // A ação principal pela situação (CD2) e o resto no "Mais ações".
  const principal =
    comp.situacao === "ABERTA" ? (
      podeAgir && (
        <FormularioDoDp2 acao={calcularCompetenciaAction} rotulo="Calcular a folha" rotuloEnviando="Calculando…" icone={<Calculator size={14} aria-hidden />} className={SEM_RESPIRO}>
          <input type="hidden" name="competenciaId" value={comp.id} />
        </FormularioDoDp2>
      )
    ) : comp.situacao === "CALCULADA" ? (
      podeAgir && (
        <FormularioDoDp2
          acao={fecharCompetenciaAction}
          rotulo="Fechar competência"
          rotuloEnviando="Fechando…"
          className={SEM_RESPIRO}
          confirmar={{
            titulo: "Fechar a competência?",
            rotulo: "Fechar competência",
            texto: podeGerir
              ? "A competência fechada passa a valer para médias de férias, 13º e rescisão, e libera o arquivo do banco. Para mudar depois, é preciso reabrir com um motivo."
              : "A competência fechada passa a valer para médias de férias, 13º e rescisão, e libera o arquivo do banco. Só o gestor do setor consegue reabrir depois.",
          }}
        >
          <input type="hidden" name="competenciaId" value={comp.id} />
        </FormularioDoDp2>
      )
    ) : (
      <Button href={`/api/dp2/competencias/${comp.id}/holerites`} download>
        <Download size={14} aria-hidden /> Baixar holerites
      </Button>
    );
  const maisAcoes = (
    <MenuDeMaisAcoes rotulo="Mais ações da folha" size="md" width={280} sempreMenu classeDoGatilho="h-9! w-9!">
      {podeAgir && comp.situacao === "CALCULADA" && (
        <ItemDoMenu href={href({ janela: "calcular" })} icone={<RotateCcw />}>
          Calcular de novo
        </ItemDoMenu>
      )}
      {podeAgir && calculada && (
        <ItemDoMenu href={href({ janela: "data" })} icone={<CalendarClock />}>
          Acertar a data do pagamento
        </ItemDoMenu>
      )}
      {podeAgir && mensal && !fechada && (
        <ItemDoMenu href={href({ janela: "cliente" })} icone={<Link2 />}>
          Pedir os eventos ao cliente
        </ItemDoMenu>
      )}
      {comp.situacao !== "FECHADA" && calculada && (
        <ItemDoMenu href={`/api/dp2/competencias/${comp.id}/holerites`} download icone={<Download />}>
          Baixar holerites (prévia)
        </ItemDoMenu>
      )}
      {fechada && podeGerir && (
        <ItemDoMenu href={href({ janela: "reabrir" })} icone={<Undo2 />} danger>
          Reabrir
        </ItemDoMenu>
      )}
    </MenuDeMaisAcoes>
  );

  // A meta do cabeçalho (AB1, FE2): a situação, quem tem contrato (o resumo da antiga etapa Abrir) e a data do pagamento.
  const meta = (
    <>
      <Selo tom={TOM_DA_SITUACAO[comp.situacao] ?? "neutro"}>{NOME_DA_SITUACAO[comp.situacao] ?? comp.situacao}</Selo>
      <span>
        {contarItens(d.comContrato.length, "com contrato", "com contrato")}
        {d.semContrato.length > 0 && (
          <>
            {" · "}
            <Link href={href({ janela: "sem-contrato" })} scroll={false} className="font-medium text-warning-fg hover:underline">
              {d.semContrato.length} sem contrato ›
            </Link>
          </>
        )}
      </span>
      {mensal && (
        <span>
          {d.pagamentoDaFolha ? (
            <>
              Pagamento {dataBr(d.pagamentoDaFolha).slice(0, 5)} <span className="text-fg-muted">· {d.pagamentoAcertado ? "acertada" : "da configuração"}</span>
            </>
          ) : (
            <span className="text-fg-muted">Sem data do pagamento</span>
          )}
        </span>
      )}
    </>
  );

  const aberto = holeriteAberto ? calculos.find((c) => c.personId === holeriteAberto) : undefined;
  const indiceAberto = aberto ? calculos.indexOf(aberto) : -1;

  return (
    <PageContainer>
      {usaFoco && !foco && <FocoNaEmpresaDaTela companyId={comp.companyId} />}
      <PageHeader
        voltar={voltar}
        title={titulo}
        subtitle={
          <>
            {empresa}
            {comp.calculadaEm && <> · calculada em {formatInstantDateTime(comp.calculadaEm)}</>}
          </>
        }
        meta={meta}
        action={
          <div className="flex items-center gap-2">
            {principal}
            {maisAcoes}
          </div>
        }
      />
      <FiltroDaEmpresa foco={foco ? { ...foco, pedida: null } : null} />

      <PassosDaCompetencia passos={passos} />

      {totais && (
        <div className="mb-4">
          <FaixaDeTotais
            itens={[
              { rotulo: "Líquido", valor: brl(totais.liquido) },
              { rotulo: "Proventos", valor: brl(totais.proventos) },
              { rotulo: "Custo para a empresa", valor: brl(totais.proventos + totais.encargos), detalhe: "proventos + encargos e FGTS" },
              { rotulo: "Pessoas", valor: String(totais.pessoas) },
            ]}
          />
        </div>
      )}

      <PedemAtencao d={d} href={href} etapa={etapa} />

      {etapa === "lancar" && <EtapaLancar d={d} podeAgir={podeAgir} params={sp} href={href} />}
      {etapa === "conferir" && <EtapaConferir d={d} podeAgir={podeAgir} holeriteAberto={holeriteAberto} href={href} />}
      {etapa === "fechar" && <EtapaFechar d={d} podeAgir={podeAgir} podeGerir={podeGerir} href={href} />}

      {etapa === "conferir" && aberto && sp.janela !== "ajustar" && (
        <PainelDoHolerite
          titulo={`Holerite · ${aberto.person.name}`}
          fecharHref={hrefDaFolha(comp.id, daEtapa)}
          anteriorHref={indiceAberto > 0 ? href({ holerite: calculos[indiceAberto - 1].personId }) : undefined}
          proximaHref={indiceAberto < calculos.length - 1 ? href({ holerite: calculos[indiceAberto + 1].personId }) : undefined}
          ajustarHref={podeAgir && !fechada ? href({ janela: "ajustar" }) : undefined}
          pdfHref={`/api/dp2/competencias/${comp.id}/holerites?pessoa=${aberto.personId}`}
        >
          <Holerite
            cpf={aberto.person.cpf}
            itens={(aberto.itens as unknown as ItemDoHolerite[]) ?? []}
            memoria={aberto.memoria as MemoriaDoHolerite}
            ajustes={d.ajustes
              .filter((a) => a.personId === aberto.personId)
              .map((a) => ({ id: a.id, campo: a.campo, valor: n(a.valor), valorCalculado: a.valorCalculado === null ? null : n(a.valorCalculado), motivo: a.motivo }))}
            podeAjustar={podeAgir && !fechada}
            encargos={aberto.encargos as unknown as Encargos}
            provisoes={aberto.provisoes as unknown as Provisoes}
            alertas={(aberto.alertas as string[]) ?? []}
            totais={{ proventos: n(aberto.proventos), descontos: n(aberto.descontos), liquido: n(aberto.liquido), baseInss: n(aberto.baseInss), baseIrrf: n(aberto.baseIrrf), baseFgts: n(aberto.baseFgts) }}
            diferencas={d.diferencaDe.get(aberto.personId)?.diferencas}
          />
        </PainelDoHolerite>
      )}

      {sp.janela && (
        <JanelaDaCompetencia
          janela={sp.janela}
          d={d}
          podeAgir={podeAgir}
          podeGerir={podeGerir}
          holerite={aberto?.personId}
          fecharHref={fecharHref}
          holeriteHref={hrefDaFolha(comp.id, aqui)}
        />
      )}
    </PageContainer>
  );
}

type Alerta = { chave: string; frase: string; dica: string; href: string; tom: TomDoSelo };

/**
 * A faixa "Pedem atenção" (CD4), como no Estoque do cliente (BUG-1200): o
 * rótulo em caixa alta e um link por alerta, no desenho do Selo, que leva ao
 * lugar de resolver; a frase inteira vai na dica. Eram até 4 avisos
 * empilhados antes do conteúdo, cada um num tom.
 */
function PedemAtencao({ d, href, etapa }: { d: DadosDaFolha; href: (extra: Record<string, string | null | undefined>) => string; etapa: Etapa }) {
  const rescindidos = d.totais?.rescindidos ?? [];
  const alertas: Alerta[] = [];
  if (d.comp.situacao === "ABERTA" && d.calculada) {
    alertas.push({
      chave: "recalcular",
      frase: "Lançamento depois do cálculo",
      dica: "Houve lançamento depois do último cálculo: calcule de novo antes de conferir.",
      href: href({ janela: "calcular" }),
      tom: "atencao",
    });
  }
  if (rescindidos.length > 0) {
    alertas.push({
      chave: "rescisoes",
      frase: rescindidos.length === 1 ? "1 rescisão no mês" : `${rescindidos.length} rescisões no mês`,
      dica: `Com rescisão gravada no mês, fora desta folha: ${rescindidos.join(", ")}. As verbas do mês estão na rescisão e vão no S-2299 (o evento de desligamento do eSocial). O INSS e o IRRF delas entram na Apuração, em Conferir.`,
      href: "/dp/rescisoes",
      tom: "neutro",
    });
  }
  const decimoNasFerias = d.totais?.decimoNasFerias ?? [];
  if (decimoNasFerias.length > 0) {
    alertas.push({
      chave: "decimo-nas-ferias",
      frase: decimoNasFerias.length === 1 ? "1 já recebeu a 1ª parcela" : `${decimoNasFerias.length} já receberam a 1ª parcela`,
      dica: `A 1ª parcela do 13º saiu junto com as férias ou antes do DP, então ficam fora desta folha: ${decimoNasFerias.join(", ")}. A 2ª parcela abate o valor.`,
      href: "/dp/ferias",
      tom: "neutro",
    });
  }
  if (d.ajustes.length > 0 && etapa !== "conferir") {
    alertas.push({
      chave: "ajustes",
      frase: d.ajustes.length === 1 ? "1 ajuste manual" : `${d.ajustes.length} ajustes manuais`,
      dica: "Calcular de novo mantém os ajustes; para voltar ao valor do motor, retire o ajuste no holerite da pessoa.",
      href: hrefDaFolha(d.comp.id, { etapa: "conferir" }),
      tom: "marca",
    });
  }
  if (d.s1210ARetificar.length > 0) {
    alertas.push({
      chave: "s1210",
      frase: d.s1210ARetificar.length === 1 ? "1 S-1210 a retificar" : `${d.s1210ARetificar.length} S-1210 a retificar`,
      dica: "O S-1210 (pagamentos do mês no eSocial) já foi enviado com outra data do pagamento: é preciso retificar.",
      href: href({ janela: "data" }),
      tom: "perigo",
    });
  }
  if (d.mensal && !d.fechada && d.pedidoAtual?.situacao === "RESPONDIDO") {
    alertas.push({
      chave: "cliente",
      frase: d.pedidoAtual.semEventos ? "Cliente disse que não houve eventos" : "Cliente respondeu",
      dica: d.pedidoAtual.observacao ? `Recado do cliente: ${d.pedidoAtual.observacao}` : "O cliente respondeu o pedido de eventos do mês.",
      href: href({ janela: "cliente" }),
      tom: "sucesso",
    });
  }
  if (alertas.length === 0) return null;
  return (
    <section aria-label="Pedem atenção" className="mb-4 flex flex-wrap items-center gap-2">
      <span className="c41-rotulo">Pedem atenção</span>
      <ul className="flex flex-wrap items-center gap-2">
        {alertas.map((a) => (
          <li key={a.chave}>
            <Link
              href={a.href}
              scroll={false}
              data-dica={a.dica}
              aria-label={`${a.frase}: ${a.dica}`}
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-helper font-medium hover:underline ${COR_DO_TOM[a.tom]}`}
            >
              {a.frase} ›
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

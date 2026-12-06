import { CalendarDays, FileWarning, ReceiptText, XCircle } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { Selo } from "@/components/ui/Selo";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { FiltrosDaTela, type CampoDeFiltro } from "@/components/shared/FiltrosDaTela";
import { TabelaFiscal } from "@/components/fiscal/previa/Compartilhados";
import type { TelaDoMotor } from "@/lib/fiscal/motor/tela";
import type { Leitura } from "@/lib/fiscal/motor/leitura";
import type { Params } from "@/lib/fiscal/motor/telas/comum";
import type { NotasDaNfse, RetencoesDaNfse } from "@/lib/fiscal/motor/telas/nfse";
import { hrefComParams } from "@/lib/fiscal/motor/url";
import { cnpjFormatado, contagemDoMotor, data } from "@/lib/fiscal/motor/formato";
import { reaisDeCentavos } from "@/lib/fiscal/sped/formato";
import { competenciaLegivel } from "@/lib/fiscal/rotulos";
import { formatarReais } from "@/lib/format";
import type { ResumoNfse } from "@/lib/sped/telasDoMotor";
import { CAMINHO_DA_NFSE, PLANILHA_DAS_RETENCOES, faixaDaNfse, linhasPorCompetencia, ROTULO_DO_SENTIDO, sentidoDaNota, type PeriodoDasRetencoes } from "@/lib/fiscal/motor/nfse";
import { ErroDaLeitura } from "./LeituraDoMotor";
import { BuscaDasNotas, PeriodoDasRetencoes as CamposDoPeriodo } from "./FiltrosDaNfse";

const num = (n: number) => <span className="tabular-nums">{contagemDoMotor(n)}</span>;
const din = (centavos: number | null) => <span className="tabular-nums">{centavos === null ? "—" : reaisDeCentavos(centavos)}</span>;

/** A faixa do alto, sempre à vista: o que o motor catalogou da raiz, em todas as competências. */
export function FaixaDaNfse({ resumo }: { resumo: Leitura<ResumoNfse> }) {
  if (resumo.erro !== null) return <div className="mb-5"><ErroDaLeitura falha={resumo} /></div>;
  const f = faixaDaNfse(resumo.dados);
  return <FaixaDeTotais itens={[
    { rotulo: "NFS-e catalogadas", valor: contagemDoMotor(f.catalogadas), icone: <ReceiptText /> },
    { rotulo: "Competências", valor: contagemDoMotor(f.competencias), icone: <CalendarDays /> },
    { rotulo: "Sem XML (só PDF)", valor: contagemDoMotor(f.semXml), icone: <FileWarning />, tom: f.semXml ? "text-warning-fg" : undefined },
    { rotulo: "Canceladas", valor: contagemDoMotor(f.canceladas), icone: <XCircle />, detalhe: f.canceladas === null ? "O motor não informou" : "Fora das somas" },
  ]} />;
}

/** Aba Por competência: entrada e saída, as indefinidas e as sem XML, da competência mais recente. */
export function NfsePorCompetencia({ resumo, competencia }: { resumo: Leitura<ResumoNfse>; competencia: string }) {
  if (resumo.erro !== null) return null;
  const linhas = linhasPorCompetencia(resumo.dados.itens);
  return <CascoDaTabela contagem={contarItens(linhas.length, "competência", "competências")}>
    <TabelaFiscal vazio="Nenhuma NFS-e catalogada no motor." descricaoVazio="As NFS-e entram por Enviar documentos ou pela extração."
      colunas={["Competência", "Entrada · notas", "Entrada · valor", "Saída · notas", "Saída · valor", "Indefinidas", "Sem XML"]}
      linhas={linhas.map((l) => ({ id: l.competencia, celulas: [
        l.competencia === competencia ? <strong key="c">{competenciaLegivel(l.competencia)}</strong> : competenciaLegivel(l.competencia),
        num(l.entrada.notas), din(l.entrada.centavos), num(l.saida.notas), din(l.saida.centavos),
        l.indefinidas > 0 ? <Selo key="i" tom="neutro">{contagemDoMotor(l.indefinidas)}</Selo> : "0",
        l.semXml > 0 ? <Selo key="x" tom="atencao">{contagemDoMotor(l.semXml)}</Selo> : "0",
      ] }))} />
  </CascoDaTabela>;
}

/**
 * Aba Retenções: CSRF (PIS, COFINS e CSLL), IRRF, INSS e ISS por competência e
 * sentido, do acervo do Connect. A nota cuja retenção o Connect não leu fica
 * na coluna "Não lidas", nunca como zero.
 */
export function NfseRetencoes({ params, periodo, retencoes }: { params: Params; periodo: PeriodoDasRetencoes; retencoes: Leitura<RetencoesDaNfse> | null }) {
  const planilha = `${PLANILHA_DAS_RETENCOES}?${new URLSearchParams({ ...(typeof params.raiz === "string" ? { raiz: params.raiz } : {}), de: periodo.de, ate: periodo.ate }).toString()}`;
  const r = retencoes?.dados ?? null;
  const naoLidas = r ? r.linhas.reduce((s, l) => s + l.naoLidas, 0) : 0;
  return <div className="space-y-3">
    {r?.truncada && <Aviso tom="atencao">O período tem mais NFS-e do que a tela soma de uma vez. Diminua o período.</Aviso>}
    {naoLidas > 0 && <Aviso tom="neutro">{contagemDoMotor(naoLidas)} nota(s) sem a retenção lida pelo Connect: vieram do índice do SPED, sem o XML. Não entram como zero.</Aviso>}
    <CascoDaTabela contagem={r ? contarItens(r.linhas.length, "linha", "linhas") : undefined}
      filtros={<CamposDoPeriodo de={periodo.de} ate={periodo.ate} />}
      acoes={r && r.linhas.length > 0 ? <Button size="sm" variant="secondary" href={planilha} nativo download>Baixar planilha</Button> : <Button size="sm" variant="secondary" disabled>Baixar planilha</Button>}>
      {retencoes && retencoes.erro !== null ? <div className="p-4"><ErroDaLeitura falha={retencoes} hrefDeNovo={hrefComParams(CAMINHO_DA_NFSE, params)} /></div>
        : <TabelaFiscal vazio="Nenhuma NFS-e no período." descricaoVazio={`De ${competenciaLegivel(periodo.de)} até ${competenciaLegivel(periodo.ate)}.`}
          colunas={["Competência", "Sentido", "Notas", "Com retenção", "Não lidas", "CSRF", "IRRF", "INSS", "ISS", "Total"]}
          linhas={(r?.linhas ?? []).map((l) => ({ id: `${l.competencia}-${l.sentido}`, celulas: [
            competenciaLegivel(l.competencia), ROTULO_DO_SENTIDO[l.sentido], num(l.notas), num(l.comRetencao),
            l.naoLidas > 0 ? <Selo key="n" tom="atencao">{contagemDoMotor(l.naoLidas)}</Selo> : "0",
            din(l.csrf), din(l.irrf), din(l.inss), din(l.iss), din(l.total),
          ] }))} />}
    </CascoDaTabela>
  </div>;
}

const FILTROS_DAS_NOTAS: CampoDeFiltro[] = [
  { chave: "sentido", rotulo: "Sentido", vazioLabel: "Todos", opcoes: [{ value: "entrada", label: "Entrada" }, { value: "saida", label: "Saída" }, { value: "indefinido", label: "Indefinido" }] },
];
const TOM_DO_SENTIDO = { entrada: "marca", saida: "sucesso", indefinido: "neutro" } as const;

/** Aba Notas: as NFS-e da competência no acervo do Connect, com o XML ou "sem XML". */
export function NfseNotas({ tela, params, notas }: { tela: TelaDoMotor; params: Params; notas: Leitura<NotasDaNfse> }) {
  const { contexto } = tela;
  if (!contexto) return null;
  const aqui = (m: Record<string, string | number | null> = {}) => hrefComParams(CAMINHO_DA_NFSE, params, m);
  const abreNoAcervo = tela.modulos.includes("fiscal_documentos");
  const n = notas.dados;
  return <div className="space-y-3">
    <CascoDaTabela contagem={n ? contarItens(n.total, "nota", "notas") : undefined} busca={<BuscaDasNotas />} filtros={<FiltrosDaTela naBarra campos={FILTROS_DAS_NOTAS} />}>
      {notas.erro !== null ? <div className="p-4"><ErroDaLeitura falha={notas} hrefDeNovo={aqui()} /></div>
        : <TabelaFiscal vazio="Nenhuma NFS-e neste filtro." descricaoVazio={`Competência ${competenciaLegivel(contexto.competencia)}.`}
          colunas={["Emissão", "Sentido", "Nº", "Prestador", "Tomador", "Valor", "XML"]}
          linhas={notas.dados.notas.map((d) => {
            const sentido = sentidoDaNota(contexto.raiz, d.prestador.documento, d.tomador.documento);
            return { id: d.id, celulas: [
              data(d.emitidaEm.toISOString()),
              <Selo key="s" tom={TOM_DO_SENTIDO[sentido]}>{ROTULO_DO_SENTIDO[sentido]}</Selo>,
              <span key="n" className="whitespace-nowrap">{d.numero}{d.cancelada && <span className="block"><Selo tom="perigo">Cancelada</Selo></span>}</span>,
              <span key="p" className="block max-w-56 break-words">{d.prestador.nome || "—"}<span className="block text-helper text-fg-muted">{cnpjFormatado(d.prestador.documento)}</span></span>,
              <span key="t" className="block max-w-56 break-words">{d.tomador.nome || "—"}{d.tomador.documento && <span className="block text-helper text-fg-muted">{cnpjFormatado(d.tomador.documento)}</span>}</span>,
              <span key="v" className="tabular-nums">{d.valor === null ? "—" : formatarReais(Number(d.valor))}</span>,
              !d.xml ? <Selo key="x" tom="atencao">sem XML</Selo>
                : abreNoAcervo ? <Button key="x" size="xs" variant="secondary" href={`/documentos-fiscais/${d.id}`}>Abrir</Button> : "Sim",
            ] };
          })} />}
    </CascoDaTabela>
    {n && (n.pagina > 1 || n.temProxima) && <div className="flex flex-wrap gap-3">
      {n.pagina > 1 && <Button size="sm" variant="secondary" href={aqui({ pagina: n.pagina - 1 === 1 ? null : n.pagina - 1 })} scroll={false}>Página anterior</Button>}
      {n.temProxima && <Button size="sm" variant="secondary" href={aqui({ pagina: n.pagina + 1 })} scroll={false}>Próxima página</Button>}
    </div>}
  </div>;
}

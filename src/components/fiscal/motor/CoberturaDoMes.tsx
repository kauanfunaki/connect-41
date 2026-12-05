import { FileText, Truck } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { Selo } from "@/components/ui/Selo";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { Colunas } from "@/components/shared/Graficos";
import { BlocoFiscal, TabelaFiscal } from "@/components/fiscal/previa/Compartilhados";
import type { TelaDoMotor } from "@/lib/fiscal/motor/tela";
import type { CoberturaDaTela } from "@/lib/fiscal/motor/telas/documentos";
import type { Params } from "@/lib/fiscal/motor/telas/comum";
import { hrefComParams, hrefDoMotor } from "@/lib/fiscal/motor/url";
import { contagemDoMotor, data, dataHora } from "@/lib/fiscal/motor/formato";
import { competenciaLegivel } from "@/lib/fiscal/rotulos";
import { mesPorExtenso } from "@/lib/fiscal/sped/formato";
import { CAMINHO_DA_COBERTURA, diasDoGrafico, fracaoDoMotor, seriesComparadas, variacao, variacaoEmTexto, vereditoDaCobertura } from "@/lib/fiscal/motor/cobertura";
import { ErroDaLeitura, EscolhaUmEstabelecimento } from "./LeituraDoMotor";

const COR_DO_MOTIVO: Record<string, "perigo" | "atencao" | "neutro"> = { vermelho: "perigo", amarelo: "atencao", cinza: "neutro" };
/** O que a cor do motivo quer dizer (auditoria de UX, 30/10/2026): nunca o nome da cor. */
const ROTULO_DO_MOTIVO: Record<string, string> = { vermelho: "Grave", amarelo: "Conferir", cinza: "Informativo" };
const ESTADO: Record<string, string> = { apurando: "Apurando", ok: "Apurada", erro: "Erro na apuração" };
const primeiraMaiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const detalheDaVariacao = (v: number | null, anterior: string | null) => (v === null ? (anterior ? "Sem comparação" : "Sem mês anterior apurado") : `${variacaoEmTexto(v)} contra ${anterior ? competenciaLegivel(anterior) : "o mês anterior"}`);

/**
 * A competência escolhida (desenho A da fase 3): o veredito do motor, os
 * números com a variação contra o mês anterior, os motivos, o CT-e por dia e a
 * tabela por série. O "Apurar" fica no alto da tela; aqui, só o que ele trouxe.
 */
export function CoberturaDaCompetencia({ tela, params, d, apurar }: { tela: TelaDoMotor; params: Params; d: CoberturaDaTela; apurar: React.ReactNode }) {
  const { contexto, estabelecimento } = tela;
  if (!contexto) return null;
  if (!estabelecimento) return <EscolhaUmEstabelecimento porQue="A cobertura é apurada por estabelecimento: escolha um no filtro acima. As competências já apuradas de todos estão logo abaixo." />;
  if (!d.cobertura) return null;
  if (d.cobertura.erro !== null) return <ErroDaLeitura falha={d.cobertura} hrefDeNovo={hrefComParams(CAMINHO_DA_COBERTURA, params)} />;
  const { registro: r, anterior: ant, avaliacao } = d.cobertura.dados;
  const titulo = primeiraMaiuscula(mesPorExtenso(contexto.competencia));
  if (!r) return <BlocoFiscal titulo={titulo} descricao={estabelecimento.companyNome}>
    <EmptyState title="Competência ainda não apurada" description={apurar ? "Use “Apurar” no alto: a apuração vai para a fila do motor e leva alguns minutos." : "A apuração é feita por quem age no acervo do SPED."} />
  </BlocoFiscal>;

  const veredito = vereditoDaCobertura(avaliacao?.semaforo);
  const variacaoCte = fracaoDoMotor(avaliacao?.variacao_cte ?? null);
  const variacaoNfe = variacao(r.nfe_total, ant?.nfe_total ?? null);
  const dias = diasDoGrafico(contexto.competencia, r);
  const series = seriesComparadas(r.cte_por_serie, ant?.cte_por_serie ?? null);
  const apurando = r.estado === "apurando" && !r.abandonada;
  return <BlocoFiscal titulo={titulo} descricao={`${estabelecimento.companyNome} · ${apurando ? "apurando agora" : `apurada em ${dataHora(r.apurado_em)}`}`}>
    <div className="space-y-5">
      {r.abandonada && <Aviso tom="atencao">A apuração ficou “apurando” por mais de 15 minutos e foi dada como abandonada. Apure de novo.</Aviso>}
      {r.mensagem && <Aviso tom={r.estado === "erro" ? "perigo" : "neutro"}>{r.mensagem}</Aviso>}
      {r.estado === "ok" && <div role="status"><Aviso tom={veredito.tom}><span className="text-section font-semibold">{veredito.rotulo}</span></Aviso></div>}
      {r.estado !== "ok" && <p className="text-ui text-fg-secondary">{ESTADO[r.estado] ?? r.estado}{apurando ? ": acompanhe o pedido na fila do motor." : "."}</p>}

      <FaixaDeTotais className="" itens={[
        { rotulo: "CT-e de saída", valor: contagemDoMotor(r.cte_total), icone: <Truck />, detalhe: detalheDaVariacao(variacaoCte, ant?.competencia ?? null) },
        { rotulo: "NF-e de entrada", valor: contagemDoMotor(r.nfe_total), icone: <FileText />, detalhe: detalheDaVariacao(variacaoNfe, ant?.competencia ?? null) },
      ]} />

      {(avaliacao?.motivos ?? []).length > 0 && <ul className="space-y-2" aria-label="Motivos do veredito">
        {avaliacao!.motivos.map((m, i) => <li key={i} className="flex items-start gap-2 text-ui text-fg"><Selo tom={COR_DO_MOTIVO[m.cor] ?? "neutro"}>{ROTULO_DO_MOTIVO[m.cor] ?? m.cor}</Selo><span>{m.texto}</span></li>)}
      </ul>}

      <section aria-label="CT-e por dia" className="space-y-2">
        <Colunas titulo="CT-e por dia" vazio="Nenhum CT-e por dia nesta apuração." colunas={dias.map((x) => ({ chave: x.data, rotulo: x.dia, valor: x.cte, dica: x.semNada ? "Sem nenhum documento" : undefined }))} />
        {r.dias_sem_nada.length > 0 && <p className="text-helper text-fg-muted">Sem nenhum documento: {r.dias_sem_nada.map((x) => data(x)).join(", ")}.</p>}
      </section>

      <CascoDaTabela contagem={contarItens(series.length, "série", "séries")}>
        <TabelaFiscal vazio="Sem CT-e por série." descricaoVazio="" colunas={["Série", "Nesta competência", "Anterior", "Variação"]} linhas={series.map((s) => ({ id: s.serie, celulas: [
          s.serie, contagemDoMotor(s.atual), contagemDoMotor(s.anterior), variacaoEmTexto(s.variacao),
        ] }))} />
      </CascoDaTabela>
    </div>
  </BlocoFiscal>;
}

/** Embaixo: as competências já apuradas (de todos, ou do estabelecimento escolhido), cada uma abrindo a sua. */
export function CompetenciasApuradas({ tela, params, d }: { tela: TelaDoMotor; params: Params; d: CoberturaDaTela }) {
  const { contexto, estabelecimento } = tela;
  if (!contexto) return null;
  const porId = new Map(tela.mapa.visiveis.map((e) => [e.id, e]));
  return <section aria-label="Competências já apuradas" className="space-y-3">
    <h2 className="text-section font-semibold text-fg">Competências já apuradas</h2>
    {d.lista.erro !== null ? <ErroDaLeitura falha={d.lista} hrefDeNovo={hrefComParams(CAMINHO_DA_COBERTURA, params)} />
      : <CascoDaTabela contagem={contarItens(d.lista.dados.length, "competência", "competências")}>
        <TabelaFiscal vazio="Nenhuma competência apurada." descricaoVazio={estabelecimento ? `Nenhuma apuração de ${estabelecimento.companyNome}.` : "Escolha um estabelecimento e use “Apurar”."}
          colunas={["Competência", "Estabelecimento", "Veredito", "CT-e", "NF-e", "Séries", "Variação de CT-e", "Apurada em", "Ações"]}
          linhas={d.lista.dados.map((c) => {
            const v = c.abandonada ? { rotulo: "Abandonada", tom: "neutro" as const } : c.estado === "ok" ? vereditoDaCobertura(c.avaliacao?.semaforo) : { rotulo: ESTADO[c.estado] ?? c.estado, tom: c.estado === "erro" ? "perigo" as const : "neutro" as const };
            const esta = c.competencia === contexto.competencia && c.empresa_id === estabelecimento?.id;
            return { id: `${c.empresa_id}-${c.competencia}`, celulas: [
              esta ? <strong key="c">{competenciaLegivel(c.competencia)}</strong> : competenciaLegivel(c.competencia),
              <span key="e" className="block max-w-56 break-words">{porId.get(c.empresa_id)?.companyNome ?? c.cnpj_empresa}</span>,
              <Selo key="v" tom={v.tom}>{v.rotulo}</Selo>,
              contagemDoMotor(c.cte_total), contagemDoMotor(c.nfe_total), contagemDoMotor(Object.keys(c.cte_por_serie).length),
              variacaoEmTexto(fracaoDoMotor(c.avaliacao?.variacao_cte ?? null)), dataHora(c.apurado_em),
              esta ? <Selo key="a" tom="marca">Aberta</Selo> : <Button key="a" size="xs" variant="secondary" href={hrefDoMotor(CAMINHO_DA_COBERTURA, { raiz: contexto.raiz, estabelecimentoId: c.empresa_id, competencia: c.competencia })} scroll={false}>Abrir</Button>,
            ] };
          })} />
      </CascoDaTabela>}
  </section>;
}

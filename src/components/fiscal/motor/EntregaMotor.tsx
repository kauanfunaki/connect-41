import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { Selo } from "@/components/ui/Selo";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { FiltrosDaTela, type CampoDeFiltro } from "@/components/shared/FiltrosDaTela";
import { TabelaFiscal } from "@/components/fiscal/previa/Compartilhados";
import { doMotor, type TelaDoMotor } from "@/lib/fiscal/motor/tela";
import type { PermissaoDeEscrita } from "@/lib/fiscal/motor/escrita";
import { hrefDoMotor, param } from "@/lib/fiscal/motor/url";
import { cnpjFormatado, dataHora } from "@/lib/fiscal/motor/formato";
import { formatarReais } from "@/lib/format";
import {
  conteudoDoArquivo, entregueDaLinha, extracaoDoArquivo, linhasDoQueFoiEntregue, nuncaPreValidados, OBRIGACOES_DA_ENTREGA,
  outraOrigem, preValidacaoDoArquivo, validavel, vigenciaDoArquivo, type Marca,
} from "@/lib/fiscal/motor/enviarEEntrega";
import { ArquivoAberto } from "./ArquivosMotor";
import { MarcarEntrega, ValidarDaLista } from "./AcoesDaEntrega";
import { ErroDaLeitura } from "./LeituraDoMotor";

export const CAMINHO_DA_ENTREGA = "/sped-fiscal/motor/entregas";

const FILTROS: CampoDeFiltro[] = [
  { chave: "obrigacao", rotulo: "Obrigação", opcoes: [{ value: "icms_ipi", label: "EFD ICMS/IPI" }, { value: "contribuicoes", label: "EFD Contribuições" }] },
  { chave: "vigencia", rotulo: "Vigência", vazioLabel: "Todas as versões", opcoes: [{ value: "vigente", label: "Só as vigentes" }] },
];
const OBRIGACAO_CURTA = { icms_ipi: "ICMS/IPI", contribuicoes: "Contribuições" } as const;

const competenciaNaTela = (c: string) => (/^\d{4}-\d{2}$/.test(c) ? `${c.slice(5)}/${c.slice(0, 4)}` : c);
const SeloDa = ({ m }: { m: Marca }) => <Selo tom={m.tom}>{m.texto}</Selo>;

/**
 * Aba SPED gerados de Entrega (desenho B, MIG-1056): os arquivos da
 * competência com vigência, conteúdo, extração e pré-validação, e as ações Ver
 * (o detalhe, com Regerar e Registrar entrega), Baixar e Validar. No alto, o
 * aviso dos que nunca passaram pela pré-validação. "Virar retificadora" (trocar
 * só a linha 0000) ainda não existe na API do motor para o Connect.
 */
export async function SpedGeradosMotor({ tela, params, permiteRegerar, permiteEntregas, validar }: {
  tela: TelaDoMotor;
  params: Record<string, string | string[] | undefined>;
  permiteRegerar: boolean;
  permiteEntregas: boolean;
  /** O botão Validar da linha: `agir` em Entregas e o token de escrita. */
  validar: PermissaoDeEscrita;
}) {
  const { contexto, motor, mapa } = tela;
  if (!contexto) return null;
  const porCnpj = new Map(mapa.visiveis.map((e) => [e.cnpj, e]));
  const cursor = param(params, "cursor") ?? null;
  const obrigacaoPedida = param(params, "obrigacao");
  const obrigacao = obrigacaoPedida === "icms_ipi" || obrigacaoPedida === "contribuicoes" ? obrigacaoPedida : undefined;
  const vigentes = param(params, "vigencia") === "vigente";
  const lista = await doMotor(() => motor.cliente.listarArquivos(contexto.raiz, {
    competencia: contexto.competencia, obrigacao, cnpj: tela.estabelecimento?.cnpj, apenas_considerados: vigentes, limite: 50, cursor,
  }));
  const arquivos = (lista.dados?.itens ?? []).filter((a) => porCnpj.has(a.cnpj));
  const href = (extra: Record<string, string | number | undefined>) => hrefDoMotor(CAMINHO_DA_ENTREGA, contexto, { obrigacao, vigencia: vigentes ? "vigente" : undefined, ...extra });
  const hrefDownload = (id: number) => "/api/fiscal/sped/arquivos/" + id + "/download?" + new URLSearchParams({ raiz: contexto.raiz });
  const { nunca, total } = nuncaPreValidados(arquivos);

  return <div className="space-y-5">
    <ArquivoAberto tela={tela} params={params} hrefFechar={href({ cursor: cursor ?? undefined })} hrefDownload={hrefDownload} permiteRegerar={permiteRegerar} permiteEntregas={permiteEntregas} />
    {nunca > 0 && <Aviso tom="atencao"><strong>{nunca} de {total} SPED {nunca === 1 ? "nunca passou" : "nunca passaram"} pela pré-validação</strong>{lista.dados?.proximo_cursor ? " nesta página" : ""}.</Aviso>}
    {lista.erro !== null ? <ErroDaLeitura falha={lista} hrefDeNovo={href({ cursor: cursor ?? undefined })} /> : <CascoDaTabela contagem={contarItens(arquivos.length, "SPED gerado", "SPED gerados")} filtros={<FiltrosDaTela naBarra campos={FILTROS} />}
      acoes={tela.modulos.includes("fiscal_operacao") && <Button href={hrefDoMotor("/sped-fiscal/motor/operacao", contexto, { aba: "executar" })}>Gerar novo SPED</Button>}>
      <TabelaFiscal vazio="Nenhum SPED gerado neste filtro." descricaoVazio={`Competência ${competenciaNaTela(contexto.competencia)}. Troque o filtro, a competência ou o estabelecimento.`}
        colunas={["Obrigação", "Competência", "Empresa", "Vigência", "Conteúdo", "Extração", "Pré-validação", "Gerado em", "Ações"]} linhas={arquivos.map((a) => {
          const extracao = extracaoDoArquivo(a);
          const pre = preValidacaoDoArquivo(a);
          return { id: String(a.id), celulas: [
            <span key="o" className="flex flex-col items-center gap-1"><Selo tom="neutro">{OBRIGACAO_CURTA[a.obrigacao]}</Selo><span className="text-helper text-fg-muted">#{a.id}</span></span>,
            competenciaNaTela(a.competencia),
            <span key="e" className="block max-w-56 break-words">{porCnpj.get(a.cnpj)?.companyNome ?? cnpjFormatado(a.cnpj)}<span className="block text-helper text-fg-muted">{porCnpj.get(a.cnpj)?.uf ?? ""}</span></span>,
            <span key="v" className="flex flex-wrap justify-center gap-1">{vigenciaDoArquivo(a).map((m) => <SeloDa key={m.texto} m={m} />)}</span>,
            <span key="c" className="whitespace-nowrap">{conteudoDoArquivo(a)}</span>,
            extracao ? <SeloDa key="x" m={extracao} /> : "—",
            pre ? <SeloDa key="p" m={pre} /> : validavel(a) ? <span key="p" className="text-helper text-fg-muted">Nunca pré-validado</span> : "—",
            dataHora(a.gerado_em),
            <span key="a" className="flex flex-wrap items-center justify-center gap-2">
              <Button size="xs" variant="secondary" href={href({ arquivo: a.id, cursor: cursor ?? undefined })} scroll={false}>Ver</Button>
              <Button size="xs" variant="ghost" href={hrefDownload(a.id)} download>Baixar</Button>
              {validavel(a) && <ValidarDaLista raiz={contexto.raiz} id={a.id} validando={a.validacao.estado === "validando"} permissao={validar} />}
            </span>,
          ] };
        })} />
    </CascoDaTabela>}
    <div className="flex flex-wrap gap-3">
      {cursor && <Button variant="secondary" size="sm" href={href({})}>Voltar ao início</Button>}
      {lista.dados?.proximo_cursor && <Button variant="secondary" size="sm" href={href({ cursor: lista.dados.proximo_cursor })}>Próxima página</Button>}
    </div>
  </div>;
}

/**
 * Aba O que foi entregue (desenho B, MIG-1056): por UF e competência, qual
 * arquivo valeu na entrega — o nosso, o da Domínio ou nenhum —, o débito que o
 * motor guardou dele, o motivo e "marcar" o outro lado. A fonte é a decisão
 * `entrega_competencia` do motor, recortada pela competência e pelo
 * estabelecimento do filtro.
 */
export async function OQueFoiEntregueMotor({ tela, params, escrita }: { tela: TelaDoMotor; params: Record<string, string | string[] | undefined>; escrita: PermissaoDeEscrita }) {
  const { contexto, motor, mapa } = tela;
  if (!contexto) return null;
  const cursor = param(params, "c_entrega_competencia") ?? null;
  const lista = await doMotor(() => motor.cliente.listarDecisoes(contexto.raiz, "entrega_competencia", { competencia: contexto.competencia, cnpj: tela.estabelecimento?.cnpj, limite: 100, cursor }));
  const href = (extra: Record<string, string | undefined>) => hrefDoMotor(CAMINHO_DA_ENTREGA, contexto, { aba: "entregas", ...extra });
  if (lista.erro !== null) return <ErroDaLeitura falha={lista} hrefDeNovo={href({ c_entrega_competencia: cursor ?? undefined })} />;
  const linhas = linhasDoQueFoiEntregue(lista.dados.itens, mapa.visiveis);
  return <div className="space-y-3">
    <CascoDaTabela contagem={contarItens(linhas.length, "competência registrada", "competências registradas")}>
      <TabelaFiscal vazio="Nada registrado nesta competência." descricaoVazio={`Competência ${competenciaNaTela(contexto.competencia)}. A entrega aparece aqui quando é registrada no arquivo (SPED gerados › Ver) ou decidida pela regra no motor.`}
        colunas={["UF", "Competência", "Obrigação", "Entregue", "Arquivo", "Débito", "Motivo", ...(escrita.visivel ? ["Ações"] : [])]} linhas={linhas.map((l) => {
          const para = outraOrigem(l.origem);
          return { id: l.id, celulas: [
            <span key="u" title={l.empresa}>{l.uf || "—"}</span>,
            competenciaNaTela(l.competencia),
            OBRIGACOES_DA_ENTREGA[l.obrigacao as keyof typeof OBRIGACOES_DA_ENTREGA] ?? l.obrigacao,
            <span key="e" className="flex flex-wrap justify-center gap-1"><SeloDa m={entregueDaLinha(l.origem)} />{!l.automatico && l.origem !== "nenhum" && <Selo tom="neutro">À mão</Selo>}</span>,
            <span key="a" className="block max-w-48 break-words">{l.arquivo || "—"}</span>,
            <span key="d" className="tabular-nums">{l.debito === null ? "—" : formatarReais(l.debito)}</span>,
            <span key="m" className="block max-w-64 break-words text-helper">{l.motivo || "—"}{!l.automatico && l.decididoPor ? <span className="block text-fg-muted">por {l.decididoPor}</span> : null}</span>,
            ...(!escrita.visivel ? [] : [para ? <MarcarEntrega key="x" raiz={contexto.raiz} obrigacao={l.obrigacao} cnpj={l.cnpj} competencia={l.competencia} para={para} rotuloDaCompetencia={competenciaNaTela(l.competencia)} permissao={escrita} /> : "—"]),
          ] };
        })} />
      {escrita.visivel && escrita.motivo && <p className="px-5 py-2 text-helper text-fg-muted">{escrita.motivo}</p>}
    </CascoDaTabela>
    <div className="flex flex-wrap gap-3">
      {cursor && <Button size="sm" variant="secondary" href={href({})}>Voltar ao início</Button>}
      {lista.dados.proximo_cursor && <Button size="sm" variant="secondary" href={href({ c_entrega_competencia: lista.dados.proximo_cursor })}>Próxima página</Button>}
    </div>
  </div>;
}

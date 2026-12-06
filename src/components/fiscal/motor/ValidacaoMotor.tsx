import { AlertTriangle, ListOrdered, XCircle } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { Selo } from "@/components/ui/Selo";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { BlocoFiscal, TabelaFiscal } from "@/components/fiscal/previa/Compartilhados";
import { doMotor, type TelaDoMotor } from "@/lib/fiscal/motor/tela";
import type { PermissaoDeEscrita } from "@/lib/fiscal/motor/escrita";
import { hrefDoMotor, param } from "@/lib/fiscal/motor/url";
import { cnpjFormatado, dataHora } from "@/lib/fiscal/motor/formato";
import { formatarNumero } from "@/lib/format";
import {
  arquivoDaValidacao, linhasDeRegistro, preValidacaoDoArquivo, rotuloDoValidar, vereditoDaValidacao, vigenciaDoArquivo,
} from "@/lib/fiscal/motor/enviarEEntrega";
import type { ArquivoDoMotor } from "@/lib/sped/motor";
import { AtualizarEnquantoValida, ValidarDaLista } from "./AcoesDaEntrega";
import { ErroDaLeitura } from "./LeituraDoMotor";

const CAMINHO = "/sped-fiscal/motor/entregas";
/** O relatório inteiro fica no "Abrir"; na tela, até aqui. */
const TETO_DO_RELATORIO = 100_000;

const competenciaNaTela = (c: string) => (/^\d{4}-\d{2}$/.test(c) ? `${c.slice(5)}/${c.slice(0, 4)}` : c);
const inteiro = (n: number | null | undefined) => (n === null || n === undefined ? "—" : formatarNumero(n, 0));

/**
 * Aba Validação de Entrega (04/12/2026, MIG-1056, fase 4, desenho B): no alto,
 * o veredito da última pré-validação do arquivo aberto ("Pronto pro PVA nas
 * checagens conhecidas" ou "Não mande pro PVA ainda"), os números (erros,
 * advertências, linhas de registro) e o relatório no formato do PVA; embaixo,
 * os EFD ICMS/IPI da competência com "Validar" ou "Revalidar". O EFD
 * Contribuições não entra: o motor ainda não o pré-valida.
 */
export async function ValidacaoMotor({ tela, params, validar }: {
  tela: TelaDoMotor;
  params: Record<string, string | string[] | undefined>;
  /** `agir` em Entregas e o token de escrita. */
  validar: PermissaoDeEscrita;
}) {
  const { contexto, motor, mapa } = tela;
  if (!contexto) return null;
  const porCnpj = new Map(mapa.visiveis.map((e) => [e.cnpj, e]));
  const href = (extra: Record<string, string | number | undefined>) => hrefDoMotor(CAMINHO, contexto, { aba: "validacao", ...extra });
  const lista = await doMotor(() => motor.cliente.listarArquivos(contexto.raiz, { competencia: contexto.competencia, obrigacao: "icms_ipi", cnpj: tela.estabelecimento?.cnpj, limite: 100 }));
  if (lista.erro !== null) return <ErroDaLeitura falha={lista} hrefDeNovo={href({})} />;
  const arquivos = lista.dados.itens.filter((a) => porCnpj.has(a.cnpj));
  const pedido = Number(param(params, "arquivo"));
  const aberto = arquivoDaValidacao(arquivos, Number.isSafeInteger(pedido) ? pedido : null);
  const validando = arquivos.filter((a) => a.validacao.estado === "validando").map((a) => a.id);
  const empresa = (a: ArquivoDoMotor) => porCnpj.get(a.cnpj)?.companyNome ?? cnpjFormatado(a.cnpj);

  return <div className="space-y-5">
    <AtualizarEnquantoValida raiz={contexto.raiz} ids={validando} />
    {aberto && <PainelDaValidacao tela={tela} arquivo={aberto} empresa={`${empresa(aberto)} · ${porCnpj.get(aberto.cnpj)?.uf ?? ""}`} validar={validar} />}
    <CascoDaTabela contagem={contarItens(arquivos.length, "EFD ICMS/IPI", "EFD ICMS/IPI")}>
      <TabelaFiscal vazio="Nenhum EFD ICMS/IPI nesta competência." descricaoVazio={`Competência ${competenciaNaTela(contexto.competencia)}. A pré-validação é do EFD ICMS/IPI; gere o arquivo em Operação.`}
        colunas={["SPED", "Empresa", "Vigência", "Linhas", "Pré-validação", "Quando", "Ações"]} linhas={arquivos.map((a) => {
          const pre = preValidacaoDoArquivo(a);
          return { id: String(a.id), celulas: [
            <span key="s" className="flex flex-col items-center gap-1">#{a.id}{a.id === aberto?.id && <Selo tom="marca">Aberto</Selo>}</span>,
            <span key="e" className="block max-w-56 break-words">{empresa(a)}<span className="block text-helper text-fg-muted">{porCnpj.get(a.cnpj)?.uf ?? ""}</span></span>,
            <span key="v" className="flex flex-wrap justify-center gap-1">{vigenciaDoArquivo(a).map((m) => <Selo key={m.texto} tom={m.tom}>{m.texto}</Selo>)}</span>,
            <span key="l" className="tabular-nums">{inteiro(a.qtd_linhas)}</span>,
            pre ? <Selo key="p" tom={pre.tom}>{pre.texto}</Selo> : <span key="p" className="text-helper text-fg-muted">Nunca pré-validado</span>,
            dataHora(a.validacao.concluido_em ?? a.validacao.iniciado_em),
            <span key="a" className="flex flex-wrap items-center justify-center gap-2">
              {a.validacao.estado !== "nao_validado" && a.id !== aberto?.id && <Button size="xs" variant="secondary" href={href({ arquivo: a.id })} scroll={false}>Ver resultado</Button>}
              <ValidarDaLista raiz={contexto.raiz} id={a.id} validando={a.validacao.estado === "validando"} permissao={validar} rotulo={rotuloDoValidar(a)} />
            </span>,
          ] };
        })} />
      {validar.visivel && validar.motivo && <p className="px-5 py-2 text-helper text-fg-muted">{validar.motivo}</p>}
    </CascoDaTabela>
  </div>;
}

/** O veredito, os números e o relatório da última rodada do arquivo aberto. */
async function PainelDaValidacao({ tela, arquivo: a, empresa, validar }: { tela: TelaDoMotor; arquivo: ArquivoDoMotor; empresa: string; validar: PermissaoDeEscrita }) {
  const raiz = tela.contexto!.raiz;
  const rodada = a.validacao.estado === "nao_validado" ? null : await doMotor(() => tela.motor.cliente.obterValidacao(raiz, a.id));
  const v = rodada?.dados ?? null;
  const veredito = vereditoDaValidacao(v ?? a.validacao);
  const concluida = veredito !== null && veredito.tom !== "marca" && veredito.texto !== "A validação falhou";
  const relatorio = concluida ? await tela.motor.cliente.relatorioDaValidacao(raiz, a.id, v?.id ?? undefined).catch(() => null) : null;
  const hrefDoRelatorio = (baixar: boolean) => `/api/fiscal/sped/arquivos/${a.id}/validacao/relatorio?${new URLSearchParams({ raiz, ...(v?.id ? { validacao: String(v.id) } : {}), ...(baixar ? { baixar: "1" } : {}) })}`;
  const erros = v?.erros ?? a.validacao.erros ?? 0;
  const advertencias = v?.advertencias ?? a.validacao.advertencias ?? 0;
  const descricao = v?.id ? `Rodada #${v.id}${v.concluido_em ? ` · concluída em ${dataHora(v.concluido_em)}` : ""}` : undefined;

  return <BlocoFiscal titulo={`SPED #${a.id} · ${empresa} · ${competenciaNaTela(a.competencia)}`} descricao={descricao}
    acao={<ValidarDaLista raiz={raiz} id={a.id} validando={a.validacao.estado === "validando"} permissao={validar} rotulo={rotuloDoValidar(a)} />}>
    <div className="space-y-4">
      {rodada?.erro && <ErroDaLeitura falha={rodada} />}
      {veredito === null ? <Aviso tom="neutro">Este SPED ainda não passou pela pré-validação.</Aviso>
        : veredito.tom === "marca" ? <Aviso tom="info">Validação em andamento no motor. A tela atualiza sozinha quando ela terminar.</Aviso>
          : !concluida ? <Aviso tom="perigo"><strong>{veredito.texto}.</strong>{v?.mensagem || a.validacao.mensagem ? ` ${v?.mensagem || a.validacao.mensagem}` : ""}</Aviso>
            : <>
              <Aviso tom={veredito.tom === "sucesso" ? "sucesso" : "perigo"}><strong>{veredito.texto}</strong></Aviso>
              <FaixaDeTotais itens={[
                { rotulo: "Erros", valor: inteiro(erros), icone: <XCircle />, tom: erros > 0 ? "text-danger" : "text-success-fg" },
                { rotulo: "Advertências", valor: inteiro(advertencias), icone: <AlertTriangle />, tom: advertencias > 0 ? "text-warning-fg" : undefined },
                { rotulo: "Linhas de registro", valor: inteiro(linhasDeRegistro(v, a)), icone: <ListOrdered /> },
              ]} />
              <BlocoRecolhivel className="bg-surface shadow-xs" titulo="Relatório no formato do PVA" resumo={v?.achados_total != null ? contarItens(v.achados_total, "achado", "achados") : undefined}
                espacoDaAcao="pr-48" acao={<span className="flex gap-2">
                  <Button size="xs" variant="secondary" href={hrefDoRelatorio(false)} nativo target="_blank" rel="noopener">Abrir</Button>
                  <Button size="xs" variant="ghost" href={hrefDoRelatorio(true)} download>Baixar .txt</Button>
                </span>}>
                {relatorio === null ? <p className="text-ui text-fg-muted">Não foi possível ler o relatório agora. Use o Abrir.</p>
                  : <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words font-mono text-helper text-fg">{relatorio.length > TETO_DO_RELATORIO ? `${relatorio.slice(0, TETO_DO_RELATORIO)}\n…` : relatorio || "Nenhum achado."}</pre>}
              </BlocoRecolhivel>
            </>}
    </div>
  </BlocoFiscal>;
}

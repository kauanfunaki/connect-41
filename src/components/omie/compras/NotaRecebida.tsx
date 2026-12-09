import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import type { NotaNaTela } from "@/lib/integracoes/omie/recebimentos";
import { formatCnpj, formatCpf } from "@/lib/format";
import { moeda } from "@/lib/financeiro/formato";
import { Aviso } from "@/components/ui/Aviso";
import { Selo } from "@/components/ui/Selo";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { SelosDaNota } from "./SelosDaNota";
import { cfopBr, dataBr, qtd, reaisDoOmie, unitario } from "./formato";

/** O título de cada bloco da gaveta, em caixa alta como o rótulo do painel do FilterButton. */
function Rotulo({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-2 text-micro font-semibold uppercase tracking-wide text-fg-muted">{children}</h3>;
}

const documento = (d: string | null) => (!d ? null : d.length === 14 ? formatCnpj(d) : d.length === 11 ? formatCpf(d) : d);
const MODELO: Record<string, string> = { "55": "NF-e", "57": "CT-e", "67": "CT-e OS" };

/**
 * A nota na gaveta das Notas a receber (08/12/2026, módulo 5 do plano do BPO),
 * como a tela do recebimento no Omie: o fornecedor e os números da nota no
 * alto, o aviso de conta em dobro, os itens (produto da nota, quantidade,
 * valor, CFOP, categoria e se já está ligado a produto do Omie), o pedido de
 * compra e as parcelas. Só consulta: conferir e concluir continuam no Omie.
 *
 * `categorias`: o nome de cada categoria pelo código do Omie. `hrefDoPedido` e
 * `hrefDoDocumento`: os links, quando quem vê tem acesso aos Pedidos de compra
 * e aos Documentos fiscais.
 */
export function NotaRecebida({
  nota,
  categorias,
  hrefDoPedido,
  hrefDoDocumento,
}: {
  nota: NotaNaTela & { semItens?: boolean };
  categorias: ReadonlyMap<string, string>;
  hrefDoPedido?: string;
  hrefDoDocumento?: (id: string) => string;
}) {
  const categoria = (c: string | null) => (c ? (categorias.get(c) ?? c) : null);
  const doc = documento(nota.documento);
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <p className="text-helper text-fg-muted">
          {MODELO[nota.modelo ?? ""] ?? "Nota"} {nota.numero}
          {nota.serie ? `/${nota.serie}` : ""} · emissão {dataBr(nota.emissao)}
          {doc ? <> · {doc}</> : null}
        </p>
        <p className="text-title font-semibold tabular-nums text-fg">{reaisDoOmie(nota.valor)}</p>
        <SelosDaNota situacao={nota.situacao} etapa={nota.etapa} aviso={null} />
      </div>

      {nota.aviso && (
        <Aviso tom={nota.aviso.tom} icone={<AlertTriangle aria-hidden />}>
          {nota.aviso.texto}
          {nota.noAcervo && hrefDoDocumento && (
            <>
              {" "}
              <Link href={hrefDoDocumento(nota.noAcervo.documentoId)} className="font-medium underline">
                Abrir a nota no Documentos fiscais
              </Link>
            </>
          )}
        </Aviso>
      )}

      <section>
        <Rotulo>Da nota</Rotulo>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-ui">
          <dt className="text-fg-muted">Natureza</dt>
          <dd className="text-fg">{nota.natureza ?? "—"}</dd>
          <dt className="text-fg-muted">Categoria da compra</dt>
          <dd className="text-fg">{categoria(nota.categoria) ?? "—"}</dd>
          <dt className="text-fg-muted">Produtos</dt>
          <dd className="text-fg tabular-nums">{reaisDoOmie(nota.totalDosProdutos)}</dd>
          {nota.recebidaEm && (
            <>
              <dt className="text-fg-muted">Recebida em</dt>
              <dd className="text-fg tabular-nums">{dataBr(nota.recebidaEm)}</dd>
            </>
          )}
          {nota.chave && (
            <>
              <dt className="text-fg-muted">Chave</dt>
              <dd className="text-helper text-fg-secondary tabular-nums break-all">{nota.chave}</dd>
            </>
          )}
        </dl>
      </section>

      <section>
        <Rotulo>
          Itens{nota.itens.length > 0 ? ` (${qtd(nota.itens.length)})` : ""}
        </Rotulo>
        {nota.itens.length === 0 ? (
          <VazioDeSecao>{nota.semItens ? "O Omie não mandou os itens desta nota na última leitura." : "A nota não tem itens no Omie."}</VazioDeSecao>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {nota.itens.map((i) => (
              <li key={i.id} className="flex items-start justify-between gap-4 py-2.5">
                <div className="min-w-0 space-y-1">
                  <p className="text-ui text-fg truncate" title={i.descricao}>
                    {i.descricao}
                  </p>
                  <p className="text-helper text-fg-muted tabular-nums">
                    {i.codigo || "—"} · CFOP {cfopBr(i.cfop)}
                    {i.cfopDeEntrada ? ` → ${cfopBr(i.cfopDeEntrada)}` : ""}
                    {i.ncm ? ` · NCM ${i.ncm}` : ""}
                  </p>
                  <p className="text-helper text-fg-muted">{categoria(i.categoria ?? nota.categoria) ?? "Sem categoria"}</p>
                  {(i.ignorado || (!i.produtoId && nota.situacao === "a-conferir")) && (
                    <span className="inline-flex gap-1.5">
                      {i.ignorado ? <Selo tom="neutro">Ignorado</Selo> : <Selo tom="atencao">Sem produto do Omie</Selo>}
                    </span>
                  )}
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-ui font-semibold tabular-nums">{reaisDoOmie(i.valor)}</p>
                  <p className="text-helper text-fg-muted tabular-nums">
                    {qtd(i.quantidade)}
                    {i.unidade ? ` ${i.unidade}` : ""} × {unitario(i.precoUnitario)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <Rotulo>Pedido de compra</Rotulo>
        {nota.pedidos.length === 0 ? (
          <VazioDeSecao>Nenhum item da nota está ligado a pedido de compra no Omie.</VazioDeSecao>
        ) : (
          <ul className="space-y-1.5 text-ui">
            {nota.pedidos.map((p) => (
              <li key={p.id ?? p.numero} className="flex flex-wrap items-center gap-2">
                <span className="tabular-nums text-fg">Pedido {p.numero}</span>
                {p.emAberto ? (
                  <>
                    <Selo tom="marca">Em aberto</Selo>
                    {hrefDoPedido && (
                      <Link href={hrefDoPedido} className="text-helper font-medium underline">
                        Ver nos Pedidos de compra
                      </Link>
                    )}
                  </>
                ) : (
                  <span className="text-helper text-fg-muted">fora dos pedidos em aberto (já recebido ou encerrado)</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <Rotulo>Parcelas</Rotulo>
        {nota.parcelas.length === 0 ? (
          <VazioDeSecao>O Omie não mandou as parcelas desta nota.</VazioDeSecao>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {nota.parcelas.map((p, n) => (
              <li key={n} className="flex items-center justify-between gap-4 py-2 text-ui">
                <span className="text-fg-secondary tabular-nums">
                  {n + 1}/{nota.parcelas.length} · vence {dataBr(p.vencimento)}
                </span>
                <span className="font-semibold tabular-nums">{p.centavos === null ? "—" : moeda(p.centavos)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-helper text-fg-muted">Conferir os itens e concluir o recebimento continuam no Omie. Concluído lá, a conta a pagar e a entrada no estoque chegam ao Connect na próxima leitura.</p>
    </div>
  );
}

import Link from "next/link";
import { Warehouse } from "lucide-react";
import { parteDoTotal, resumoPorLocal } from "@/lib/integracoes/omie/estoque";
import { BarraDeProgresso } from "@/components/ui/BarraDeProgresso";
import type { EspelhoDaEmpresa } from "@/lib/integracoes/omie/estoqueServidor";
import { EmptyState } from "@/components/ui/EmptyState";
import { Selo } from "@/components/ui/Selo";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, TopoDoCartao, InfoDoCartao, PeDoCartao, TextoDaCelula, COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";
import { hrefDoEstoque, qtd, reais, type ParametrosDoEstoque } from "./formato";

const LINK_DA_LINHA = "hover:underline after:absolute after:inset-0 after:content-['']";

/** A parte do valor em estoque que está no local, numa barra (o número vai ao lado ou na linha de cima). */
function ParteDoValor({ parte, className }: { parte: number; className?: string }) {
  return <BarraDeProgresso valor={parte} total={100} rotulo="Parte do valor em estoque" textoDoValor={`${parte}% do valor em estoque`} espessura="fina" className={className} />;
}

/**
 * A aba Locais do Estoque do cliente (06/12/2026, MEL-1145), como a tela
 * Locais de estoque das configurações do Omie: cada local com o tipo, o
 * padrão, a situação e o que havia nele na última leitura. A linha abre a
 * Posição só daquele local. Só leitura: local se cadastra no Omie.
 *
 * Desde 08/12/2026 (BUG-1200, escolha E1 = A) cada local mostra a parte do
 * valor em estoque que está nele, numa barra ("83% do valor").
 */
export function AbaDosLocais({ espelho, params }: { espelho: EspelhoDaEmpresa; params: ParametrosDoEstoque }) {
  const resumo = resumoPorLocal(espelho.linhas);
  const valorTotal = [...resumo.values()].reduce((soma, r) => soma + r.valor, 0);
  const parte = (id: string) => parteDoTotal(resumo.get(id)?.valor ?? 0, valorTotal);
  const hrefDoLocal = (id: string) => hrefDoEstoque(params, { aba: null, local: id, pagina: null, q: null, recorte: null, situacao: null, saldo: null, produto: null });

  return (
    <CascoDaTabela contagem={contarItens(espelho.locais.length, "local", "locais")}>
      {espelho.locais.length === 0 ? (
        <EmptyState
          icon={<Warehouse />}
          title="Nenhum local de estoque lido"
          description="O Omie não mandou a lista de locais desta empresa. A posição foi lida sem local, somada num só."
        />
      ) : (
        <>
          <CartoesNoCelular>
            {espelho.locais.map((l) => {
              const r = resumo.get(l.id);
              return (
                <Cartao key={l.id} className="relative">
                  <TopoDoCartao
                    nome={
                      <Link href={hrefDoLocal(l.id)} className={LINK_DA_LINHA} aria-label={`Ver a posição de ${l.descricao}`}>
                        {l.descricao}
                      </Link>
                    }
                    valor={<span className="tabular-nums">{reais(r?.valor ?? 0)}</span>}
                  />
                  <InfoDoCartao>
                    {l.codigo ?? "—"}
                    {l.tipo ? <> · {l.tipo}</> : null} · {qtd(r?.produtosComSaldo ?? 0)} com saldo · {parte(l.id)}% do valor
                  </InfoDoCartao>
                  <ParteDoValor parte={parte(l.id)} className="mt-1.5" />
                  {(l.padrao || l.inativo) && (
                    <PeDoCartao>
                      {l.padrao && <Selo tom="marca">Padrão</Selo>}
                      {l.inativo && <Selo tom="neutro">Inativo</Selo>}
                    </PeDoCartao>
                  )}
                </Cartao>
              );
            })}
          </CartoesNoCelular>
          <TabelaNoDesktop padrao>
            <table className="w-full">
              <thead>
                <tr>
                  <th className={COLUNA_PELO_CONTEUDO}>Código</th>
                  <th>Local</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Tipo</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Produtos com saldo</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Valor em estoque</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Parte do valor</th>
                </tr>
              </thead>
              <tbody>
                {espelho.locais.map((l) => {
                  const r = resumo.get(l.id);
                  return (
                    <tr key={l.id} className="relative">
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{l.codigo ?? "—"}</td>
                      <td>
                        <TextoDaCelula largura="max-w-80">
                          <Link href={hrefDoLocal(l.id)} className={LINK_DA_LINHA} aria-label={`Ver a posição de ${l.descricao}`}>
                            {l.descricao}
                          </Link>
                        </TextoDaCelula>
                      </td>
                      <td className={`${COLUNA_PELO_CONTEUDO} text-fg-secondary`}>{l.tipo ?? "—"}</td>
                      <td className={COLUNA_PELO_CONTEUDO}>
                        <span className="inline-flex gap-1.5">
                          {l.padrao && <Selo tom="marca">Padrão</Selo>}
                          <Selo tom={l.inativo ? "neutro" : "sucesso"}>{l.inativo ? "Inativo" : "Ativo"}</Selo>
                        </span>
                      </td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{qtd(r?.produtosComSaldo ?? 0)}</td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{reais(r?.valor ?? 0)}</td>
                      <td className={COLUNA_PELO_CONTEUDO}>
                        <span className="inline-flex items-center gap-2">
                          <ParteDoValor parte={parte(l.id)} className="w-24" />
                          <span className="w-9 text-right tabular-nums text-fg-secondary">{parte(l.id)}%</span>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TabelaNoDesktop>
        </>
      )}
    </CascoDaTabela>
  );
}

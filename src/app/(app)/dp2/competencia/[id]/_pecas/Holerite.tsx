import { Aviso } from "@/components/ui/Aviso";
import { Selo } from "@/components/ui/Selo";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { COLUNA_PELO_CONTEUDO, CabecalhoDeAcoes, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { formatCpf } from "@/lib/format";
import { diasDoHolerite } from "@/lib/dp2/formato";
import { brl } from "@/lib/dp2/tela";
import { nomeDoCampo, type AjusteAplicado } from "@/lib/dp2/ajustesDoCalculo";
import type { CampoComparado } from "@/lib/dp2/comparativo";
import type { Encargos, ItemDoHolerite, Provisoes } from "@/lib/dp2/mensal";
import { retirarAjusteAction } from "../../../actions";
import { MenuDaLinha } from "./MenuDaLinha";

const NOME_DO_CAMPO: Record<CampoComparado, string> = { proventos: "Proventos", descontos: "Descontos", liquido: "Líquido", inss: "INSS", irrf: "IRRF", fgts: "FGTS" };

export type MemoriaDoHolerite = { inss?: string[]; irrf?: string[]; diasTrabalhados?: number; diasDeSalario?: number; ajustes?: AjusteAplicado[] };

/**
 * O holerite de uma pessoa, dentro do painel ao lado da lista (09/12/2026,
 * MEL-1280, escolha CF1): os alertas, os itens, os totais, e a memória do
 * cálculo num recolhível fechado. Os ajustes manuais ficam à vista (com o
 * "⋯ Retirar"); ajustar de novo é o botão "Ajustar" do rodapé do painel.
 */
export function Holerite({
  cpf,
  itens,
  memoria,
  encargos,
  provisoes,
  alertas,
  totais,
  diferencas,
  ajustes,
  podeAjustar,
}: {
  cpf: string | null;
  itens: ItemDoHolerite[];
  memoria: MemoriaDoHolerite;
  ajustes: { id: string; campo: string; valor: number; valorCalculado: number | null; motivo: string }[];
  podeAjustar: boolean;
  encargos: Encargos;
  provisoes: Provisoes;
  alertas: string[];
  totais: { proventos: number; descontos: number; liquido: number; baseInss: number; baseIrrf: number; baseFgts: number };
  diferencas?: Partial<Record<CampoComparado, number>>;
}) {
  const linhas = itens.filter((i) => i.tipo !== "INFORMATIVA");
  const informativas = itens.filter((i) => i.tipo === "INFORMATIVA");
  // As linhas, o FGTS e as provisões que o ajuste manual mudou (funcionalidade-768).
  const ajustados = new Set((memoria.ajustes ?? []).map((a) => a.campo));
  const comMemoria = linhas.filter((i) => i.memoria);
  return (
    <div className="flex flex-col gap-4">
      <p className="text-helper text-fg-muted">{`${cpf ? `CPF ${formatCpf(cpf)} · ` : ""}${diasDoHolerite(memoria)}`}</p>
      {alertas.length > 0 && (
        <Aviso tom="atencao">
          <ul className="list-disc pl-4">
            {alertas.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </Aviso>
      )}

      <FaixaDeTotais
        itens={[
          { rotulo: "Líquido", valor: brl(totais.liquido) },
          { rotulo: "Proventos", valor: brl(totais.proventos) },
          { rotulo: "Descontos", valor: brl(totais.descontos) },
        ]}
      />

      <TabelaPadrao>
        <table className="w-full min-w-140">
          <thead>
            <tr>
              <th className={COLUNA_PELO_CONTEUDO}>Cód.</th>
              <th>Rubrica</th>
              <th className={COLUNA_PELO_CONTEUDO}>Ref.</th>
              <th className={COLUNA_PELO_CONTEUDO}>Proventos</th>
              <th className={COLUNA_PELO_CONTEUDO}>Descontos</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((i, k) => (
              <tr key={`${i.codigo}-${k}`}>
                <td className="text-fg-muted tabular-nums">{i.codigo}</td>
                <td>
                  {i.nome}
                  {ajustados.has(`ITEM:${i.codigo}`) && (
                    <Selo tom="marca" className="ml-2">
                      Ajustado
                    </Selo>
                  )}
                </td>
                <td className="whitespace-nowrap">{i.referencia}</td>
                <td className="tabular-nums whitespace-nowrap">{i.tipo === "PROVENTO" ? brl(i.valor) : ""}</td>
                <td className="tabular-nums whitespace-nowrap">{i.tipo === "DESCONTO" ? brl(i.valor) : ""}</td>
              </tr>
            ))}
            <tr className="font-semibold">
              <td />
              <td>Totais</td>
              <td />
              <td className="tabular-nums whitespace-nowrap">{brl(totais.proventos)}</td>
              <td className="tabular-nums whitespace-nowrap">{brl(totais.descontos)}</td>
            </tr>
          </tbody>
        </table>
      </TabelaPadrao>

      {diferencas && Object.keys(diferencas).length > 0 && (
        <p className="text-helper">
          <span className="font-semibold text-fg">Diferença para a Domínio (DP − Domínio): </span>
          {(Object.entries(diferencas) as [CampoComparado, number][]).map(([campo, d], i) => (
            <span key={campo} className={Math.abs(d) > 0.01 ? "font-medium text-danger" : "text-fg-muted"}>
              {i > 0 && " · "}
              {NOME_DO_CAMPO[campo]} {d > 0 ? "+" : ""}
              {brl(d)}
            </span>
          ))}
        </p>
      )}

      {ajustes.length > 0 && (
        <section aria-label="Ajustes manuais" className="flex flex-col gap-2">
          <h3 className="c41-rotulo">Ajustes manuais</h3>
          <TabelaPadrao>
            <table className="w-full min-w-140">
              <thead>
                <tr>
                  <th>Valor ajustado</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Do motor</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Ajustado para</th>
                  <th>Motivo</th>
                  <CabecalhoDeAcoes />
                </tr>
              </thead>
              <tbody>
                {ajustes.map((a) => {
                  const aplicado = (memoria.ajustes ?? []).find((x) => x.campo === a.campo);
                  return (
                    <tr key={a.id}>
                      <td>
                        {aplicado?.nome ?? nomeDoCampo(a.campo, itens)}
                        {!aplicado && (
                          <Selo tom="atencao" className="ml-2">
                            Não entrou
                          </Selo>
                        )}
                      </td>
                      <td className="tabular-nums whitespace-nowrap">{a.valorCalculado !== null ? brl(a.valorCalculado) : "—"}</td>
                      <td className="tabular-nums whitespace-nowrap font-medium">{brl(a.valor)}</td>
                      <td className="text-fg-muted">
                        <TextoDaCelula>{a.motivo}</TextoDaCelula>
                      </td>
                      <td>
                        {podeAjustar && (
                          <MenuDaLinha
                            rotulo="Ações do ajuste"
                            itens={[{ rotulo: "Retirar o ajuste", perigo: true, acao: retirarAjusteAction, campos: { ajusteId: a.id } }]}
                          />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TabelaPadrao>
        </section>
      )}

      <BlocoRecolhivel titulo="Memória do cálculo" resumo="bases, INSS, IRRF, custo e provisões" className="bg-surface-2">
        <div className="flex flex-col gap-4 text-helper">
          <div>
            <h3 className="c41-rotulo mb-1">Bases</h3>
            <p>
              INSS {brl(totais.baseInss)} · IRRF {brl(totais.baseIrrf)} · FGTS {brl(totais.baseFgts)}
            </p>
            {informativas.map((i) => (
              <p key={i.codigo}>
                {i.nome}: {brl(i.valor)}
              </p>
            ))}
          </div>
          {comMemoria.length > 0 && (
            <div>
              <h3 className="c41-rotulo mb-1">Como cada linha foi calculada</h3>
              <ul className="space-y-0.5 text-fg-muted">
                {comMemoria.map((i, k) => (
                  <li key={`${i.codigo}-${k}`}>
                    <span className="text-fg">{i.nome}:</span> {i.memoria}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <h3 className="c41-rotulo mb-1">INSS</h3>
              <ul className="space-y-0.5 text-fg-muted">{(memoria.inss ?? []).map((l) => <li key={l}>{l}</li>)}</ul>
            </div>
            <div>
              <h3 className="c41-rotulo mb-1">IRRF</h3>
              <ul className="space-y-0.5 text-fg-muted">{(memoria.irrf ?? []).map((l) => <li key={l}>{l}</li>)}</ul>
            </div>
            <div>
              <h3 className="c41-rotulo mb-1">Custo para a empresa</h3>
              <ul className="space-y-0.5 text-fg-muted">{encargos.memoria.map((l) => <li key={l}>{l}</li>)}</ul>
              <p className="mt-1">Total {brl(encargos.total)}</p>
              {ajustados.has("FGTS") && <p className="mt-1 text-brand">FGTS ajustado manualmente</p>}
            </div>
            <div>
              <h3 className="c41-rotulo mb-1">Provisões do mês</h3>
              <ul className="space-y-0.5 text-fg-muted">{provisoes.memoria.map((l) => <li key={l}>{l}</li>)}</ul>
              <p className="mt-1">Total {brl(provisoes.total)}</p>
            </div>
          </div>
        </div>
      </BlocoRecolhivel>
    </div>
  );
}

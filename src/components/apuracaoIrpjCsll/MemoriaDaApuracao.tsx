import { TriangleAlert } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { SecaoDaTela } from "@/components/ui/SecaoDaTela";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { dataBR } from "@/lib/datas/calendario";
import { reais, type ResultadoDaApuracao, type ResultadoDoTributo } from "@/lib/apuracao-irpj-csll/calculo";

/**
 * O resultado da apuração de IRPJ e CSLL (18/12/2026, FUN-900): os totais, os
 * avisos, a memória de cálculo de cada tributo e os DARFs calculados. Serve à
 * prévia do formulário (no cliente) e à apuração salva (no servidor) — o mesmo
 * desenho nos dois, sem estado.
 */
export function MemoriaDaApuracao({ resultado }: { resultado: ResultadoDaApuracao }) {
  const total = resultado.irpj.devido + resultado.csll.devido;
  return (
    <div className="flex flex-col gap-4">
      <FaixaDeTotais
        itens={[
          { rotulo: "IRPJ a pagar", valor: reais(resultado.irpj.devido), detalhe: `base ${reais(resultado.irpj.base)}` },
          { rotulo: "CSLL a pagar", valor: reais(resultado.csll.devido), detalhe: `base ${reais(resultado.csll.base)}` },
          { rotulo: "Total do trimestre", valor: reais(total) },
        ]}
      />
      {resultado.avisos.length > 0 && (
        <Aviso tom="atencao" icone={<TriangleAlert size={16} aria-hidden />}>
          <ul className="flex flex-col gap-1">
            {resultado.avisos.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </Aviso>
      )}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2 items-start">
        <MemoriaDoTributo t={resultado.irpj} />
        <MemoriaDoTributo t={resultado.csll} />
      </div>
      <SecaoDaTela titulo="DARF a pagar" descricao="Calculado aqui para conferência. O Connect não emite o DARF nem envia nada à Receita: gere cada um no Sicalc com o código, o período e o valor abaixo.">
        {resultado.darfs.length === 0 ? (
          <VazioDeSecao>Nada a pagar neste trimestre.</VazioDeSecao>
        ) : (
          <TabelaPadrao>
            <table className="w-full">
              <thead>
                <tr>
                  <th className={COLUNA_PELO_CONTEUDO}>Tributo</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Código</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Período de apuração</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Quota</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Vencimento</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Valor principal</th>
                  <th>Juros</th>
                </tr>
              </thead>
              <tbody>
                {resultado.darfs.flatMap((d) =>
                  d.quotas.map((q) => (
                    <tr key={`${d.tributo}-${q.numero}`}>
                      <td className={COLUNA_PELO_CONTEUDO}>{d.tributo}</td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>
                        <span title={d.descricao}>{d.codigo}</span>
                      </td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{dataBR(d.periodoDeApuracao)}</td>
                      <td className={COLUNA_PELO_CONTEUDO}>{d.quotas.length === 1 ? "Única" : `${q.numero}ª de ${d.quotas.length}`}</td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{dataBR(q.vencimento)}</td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums font-medium text-fg`}>{reais(q.centavos)}</td>
                      <td>
                        <TextoDaCelula linhas={2}>{q.juros}</TextoDaCelula>
                      </td>
                    </tr>
                  )),
                )}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
      </SecaoDaTela>
    </div>
  );
}

function MemoriaDoTributo({ t }: { t: ResultadoDoTributo }) {
  return (
    <SecaoDaTela titulo={`Memória de cálculo — ${t.tributo}`}>
      <TabelaPadrao>
        <table className="w-full">
          <thead>
            <tr>
              <th>Linha</th>
              <th>Conta</th>
              <th className={COLUNA_PELO_CONTEUDO}>Valor</th>
            </tr>
          </thead>
          <tbody>
            {t.memoria.map((l, i) => (
              <tr key={`${i}-${l.rotulo}`} className={l.total ? "bg-surface-2" : undefined}>
                <td className={l.total ? "font-semibold text-fg" : "text-fg"}>
                  <TextoDaCelula linhas={2}>{l.rotulo}</TextoDaCelula>
                </td>
                <td className="text-fg-muted">
                  {l.detalhe ? <TextoDaCelula linhas={2}>{l.detalhe}</TextoDaCelula> : "—"}
                </td>
                <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums ${l.total ? "font-semibold text-fg" : "text-fg-secondary"}`}>{reais(l.centavos)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TabelaPadrao>
    </SecaoDaTela>
  );
}

import Link from "next/link";
import { ROTULO_DA_SITUACAO, textoDaVigencia, textoDoEmail, textoDoVencimento, type ContratoNaTela } from "@/lib/integracoes/omie/contratos";
import type { TituloDoContrato } from "@/lib/integracoes/omie/contratosServidor";
import { Selo } from "@/components/ui/Selo";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { dataBr, reais, SELO_DA_SITUACAO } from "./formato";

/** Os nomes do Connect para os códigos do Omie do contrato. */
export type NomesDoDetalhe = { categoria: string | null; projeto: string | null; departamentos: string | null; contaCorrente: string | null };

function Linha({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-1 py-2 sm:grid-cols-3 sm:gap-3">
      <dt className="text-ui text-fg-secondary">{rotulo}</dt>
      <dd className="min-w-0 break-words text-ui text-fg sm:col-span-2">{children}</dd>
    </div>
  );
}

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-1">
      <h3 className="c41-rotulo">{titulo}</h3>
      <dl className="divide-y divide-border-soft">{children}</dl>
    </section>
  );
}

const SITUACAO_DO_TITULO: Record<TituloDoContrato["situacao"], { rotulo: string; tom: "neutro" | "sucesso" | "marca" }> = {
  PROVISORIO: { rotulo: "Provisório", tom: "neutro" },
  CONFERIDO: { rotulo: "Em aberto", tom: "marca" },
  PAGO: { rotulo: "Recebido", tom: "sucesso" },
  CANCELADO: { rotulo: "Cancelado", tom: "neutro" },
};

/**
 * O contrato na gaveta (08/12/2026, FUN-1262), como o cadastro do contrato no
 * Omie: no topo a situação, o valor e o próximo faturamento, e as ações; depois
 * os serviços, o faturamento (frequência, dia, vigência, vencimento), a
 * classificação (categoria, projeto, departamento, conta corrente), o que vai
 * por e-mail e os títulos que o contrato já gerou, num bloco recolhível
 * fechado com o resumo na linha.
 */
export function DetalheDoContrato({
  contrato: c,
  titulos,
  nomes,
  acoes,
  hrefDoTitulo,
}: {
  contrato: ContratoNaTela;
  titulos: TituloDoContrato[];
  nomes: NomesDoDetalhe;
  acoes: React.ReactNode;
  /** O endereço da conta em Contas a receber; nulo para quem não usa a tela. */
  hrefDoTitulo: ((id: string) => string) | null;
}) {
  const ultimo = titulos[0];
  const somaDosItens = c.itens.reduce((s, i) => s + i.valorTotalCentavos, 0);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Selo tom={SELO_DA_SITUACAO[c.situacao]}>{ROTULO_DA_SITUACAO[c.situacao]}</Selo>
          {c.numero && <span className="text-helper text-fg-muted">Nº {c.numero}</span>}
          <span className="text-helper text-fg-muted">Omie nº {c.id}</span>
        </div>
        <dl className="grid grid-cols-2 gap-3">
          <div>
            <dt className="c41-rotulo">Valor por faturamento</dt>
            <dd className="text-metric tabular-nums">{reais(c.valorMensalCentavos)}</dd>
          </div>
          <div>
            <dt className="c41-rotulo">Próximo faturamento</dt>
            <dd className={`text-metric tabular-nums ${c.proximo?.atrasado ? "text-warning-fg" : ""}`.trim()}>{c.proximo ? dataBr(c.proximo.dataKey) : "—"}</dd>
            {c.proximo?.atrasado && <dd className="text-helper text-warning-fg">o dia passou e o Omie ainda não faturou</dd>}
            {c.faturadoNoMes && <dd className="text-helper text-fg-muted">faturado em {c.faturadoNoMes.slice(5, 7)}/{c.faturadoNoMes.slice(0, 4)}</dd>}
          </div>
        </dl>
        {acoes}
      </div>

      <section className="flex flex-col gap-1">
        <h3 className="c41-rotulo">Serviços</h3>
        {c.itens.length === 0 ? (
          <VazioDeSecao>O Omie não mandou os serviços deste contrato.</VazioDeSecao>
        ) : (
          <ul className="divide-y divide-border-soft">
            {c.itens.map((i) => (
              <li key={`${i.codigo ?? ""}-${i.seq}`} className="flex items-start justify-between gap-3 py-2">
                <span className="min-w-0 break-words text-ui text-fg">
                  {i.descricao}
                  <span className="block text-helper text-fg-muted tabular-nums">
                    {String(i.quantidade).replace(".", ",")} × {reais(i.valorUnitarioCentavos)}
                  </span>
                </span>
                <span className="whitespace-nowrap text-ui font-semibold tabular-nums">{reais(i.valorTotalCentavos)}</span>
              </li>
            ))}
            {c.itens.length > 1 && (
              <li className="flex justify-between gap-3 py-2 text-ui">
                <span className="text-fg-secondary">Total dos serviços</span>
                <span className="font-semibold tabular-nums">{reais(somaDosItens)}</span>
              </li>
            )}
          </ul>
        )}
      </section>

      <Secao titulo="Faturamento">
        <Linha rotulo="Frequência">{c.frequenciaRotulo}</Linha>
        <Linha rotulo="Dia do faturamento">{c.diaDoFaturamento ? `dia ${c.diaDoFaturamento}` : "—"}</Linha>
        <Linha rotulo="Vigência">{textoDaVigencia(c.vigenciaInicio, c.vigenciaFim) ?? "—"}</Linha>
        <Linha rotulo="Vencimento da conta">
          {textoDoVencimento({ tipo: c.vencimento.tipo, valor: c.vencimento.tipo === "fixo" ? c.vencimento.diaFixo : c.vencimento.dias }) ?? "—"}
        </Linha>
      </Secao>

      <Secao titulo="Classificação">
        <Linha rotulo="Cliente">
          {c.cliente}
          {c.clienteDocumento && <span className="block text-helper text-fg-muted tabular-nums">{c.clienteDocumento}</span>}
        </Linha>
        <Linha rotulo="Categoria">{nomes.categoria ?? "—"}</Linha>
        <Linha rotulo="Projeto">{nomes.projeto ?? "—"}</Linha>
        <Linha rotulo="Departamento">{nomes.departamentos ?? "—"}</Linha>
        <Linha rotulo="Conta corrente">{nomes.contaCorrente ?? "—"}</Linha>
      </Secao>

      <Secao titulo="Vai por e-mail">
        <Linha rotulo="Junto da cobrança">{textoDoEmail(c.email) ?? "nada"}</Linha>
        <Linha rotulo="Para">{c.email.enderecos ?? "o e-mail do cadastro do cliente no Omie"}</Linha>
        {c.observacao && <Linha rotulo="Observação">{c.observacao}</Linha>}
      </Secao>

      <BlocoRecolhivel
        titulo="Títulos gerados"
        resumo={ultimo ? `${titulos.length === 1 ? "1 título" : `${titulos.length} títulos`} · o último vence ${dataBr(ultimo.vencimentoKey)}, ${reais(ultimo.valorCentavos)}` : "nenhum ainda"}
        espacoDaAcao="pr-4"
      >
        {titulos.length === 0 ? (
          <VazioDeSecao>Nenhuma conta a receber deste contrato na leitura das contas. Os títulos aparecem aqui depois que o Omie faturar e as contas forem lidas.</VazioDeSecao>
        ) : (
          <ul className="divide-y divide-border-soft">
            {titulos.map((t) => {
              const s = SITUACAO_DO_TITULO[t.situacao];
              const nome = `Vence ${dataBr(t.vencimentoKey)}${t.documento ? ` · ${t.documento}` : ""}`;
              return (
                <li key={t.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0 text-ui">
                    {hrefDoTitulo ? (
                      <Link href={hrefDoTitulo(t.id)} className="font-medium text-fg hover:underline">
                        {nome}
                      </Link>
                    ) : (
                      <span className="font-medium text-fg">{nome}</span>
                    )}
                    {t.emissaoKey && <span className="block text-helper text-fg-muted">emitido em {dataBr(t.emissaoKey)}</span>}
                  </span>
                  <span className="flex items-center gap-2 whitespace-nowrap">
                    <Selo tom={s.tom}>{s.rotulo}</Selo>
                    <span className="text-ui font-semibold tabular-nums">{reais(t.valorCentavos)}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </BlocoRecolhivel>
    </div>
  );
}

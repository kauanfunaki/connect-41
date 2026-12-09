"use client";

// A gaveta do título em Contas a pagar e a receber (06/12/2026, MEL-1150,
// seção 2, alternativa A do paralelo BPO × Omie): o título abre ao lado da
// lista, com as abas do registro do Omie — Pagamentos (Recebimentos, em a
// receber), Detalhes e Rateio —, para ler sem abrir o diálogo de edição.
//
// O título vem no endereço (`titulo=`), como a gaveta do produto no Estoque:
// abre por link, volta com o "voltar" do navegador e fecha tirando o
// parâmetro. O conteúdo vem do servidor; aqui só se troca de aba. As ações
// (pagar, editar, cancelar) continuam na linha, no "Pagar" e no "⋯"; no título
// que vem do Omie, desde 08/12/2026 (MEL-1150 fase 2), "Pagar no Omie" e
// "Editar no Omie" ficam também no topo da gaveta. Na conta a receber que vem
// do Omie, a aba "Boleto e PIX" (08/12/2026, FUN-1263) gera, manda e prorroga
// o boleto e o PIX pelo Omie.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Banknote, CircleDollarSign, CloudUpload, FileText, PieChart, Receipt } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { useJanelaDaBaixa } from "./JanelaDaBaixa";
import { useEditarNoOmie } from "./ContasNoOmie";
import { SlideOver } from "@/components/ui/SlideOver";
import { Tabs } from "@/components/ui/Tabs";
import { Selo, tomDaVariante } from "@/components/ui/Selo";
import { Button } from "@/components/ui/Button";
import { formatarCompetencia, formatarNumero, formatarReaisDeCentavos, formatCnpj, formatCpf } from "@/lib/format";
import { diaDaChave } from "@/lib/financeiro/paginaDeContas";
import { ROTULO_DA_ORIGEM_DA_BAIXA, type TituloDaGaveta } from "@/lib/financeiro/gavetaDoTitulo";
import { SITUACAO_LABEL, SITUACAO_VARIANTE } from "./ContasTable";
import { BoletoDoTitulo } from "./BoletoDoTitulo";

type Aba = "pagamentos" | "detalhes" | "rateio" | "boleto";

/** O título de cada bloco, em caixa alta como o da gaveta do produto. */
function Rotulo({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-2 text-micro font-semibold uppercase tracking-wide text-fg-muted">{children}</h3>;
}

/** Pares rótulo e valor, em duas colunas; o que não tem valor não aparece. */
function Pares({ itens }: { itens: [string, React.ReactNode | null | undefined][] }) {
  const presentes = itens.filter(([, v]) => v !== null && v !== undefined && v !== "");
  return (
    <dl className="grid grid-cols-1 gap-y-2 text-ui sm:grid-cols-2 sm:gap-x-4">
      {presentes.map(([rotulo, valor]) => (
        <div key={rotulo} className="flex items-baseline justify-between gap-2 border-b border-border-soft pb-1">
          <dt className="text-fg-secondary">{rotulo}</dt>
          <dd className="min-w-0 break-words text-right font-medium">{valor}</dd>
        </div>
      ))}
    </dl>
  );
}

const reais = (c: number) => formatarReaisDeCentavos(c);

export function GavetaDoTitulo({ titulo, fecharHref, hojeISO }: { titulo: TituloDaGaveta; fecharHref: string; hojeISO: string }) {
  const router = useRouter();
  const [aba, setAba] = useState<Aba>("pagamentos");
  const [aviso, setAviso] = useState<string | null>(null);
  const toast = useToast();
  // As ações do título do Omie na própria gaveta: a janela da baixa (que faz a
  // prévia no Omie) e o "Editar no Omie". O servidor revalida a tela.
  const baixa = useJanelaDaBaixa(hojeISO, (avisoDaBaixa) => {
    setAviso(avisoDaBaixa);
    if (!avisoDaBaixa) toast.success(titulo.aPagar ? "Pagamento lançado no Omie." : "Recebimento lançado no Omie.");
  });
  const edicaoNoOmie = useEditarNoOmie((avisoDoOmie) => {
    setAviso(avisoDoOmie);
    if (!avisoDoOmie) toast.success("Gravado no Omie.");
  });
  const pagos = titulo.aPagar ? "Pagamentos" : "Recebimentos";
  const comBoleto = !titulo.aPagar && titulo.presaAoOmie && titulo.situacao !== "CANCELADA";
  const abas = [
    { key: "pagamentos", label: pagos, icon: <Banknote size={15} />, count: titulo.pagamentos.length || undefined, panelId: "titulo-pagamentos" },
    { key: "detalhes", label: "Detalhes", icon: <FileText size={15} />, panelId: "titulo-detalhes" },
    { key: "rateio", label: "Rateio", icon: <PieChart size={15} />, count: titulo.rateio.length > 1 ? titulo.rateio.length : undefined, panelId: "titulo-rateio" },
    // O boleto e o PIX pelo Omie (08/12/2026, FUN-1263): só na conta a receber que vem do Omie.
    ...(comBoleto ? [{ key: "boleto", label: "Boleto e PIX", icon: <Receipt size={15} />, panelId: "titulo-boleto" }] : []),
  ];

  return (
    <SlideOver open title={titulo.contraparte} width="max-w-lg" fundo="leve" onClose={() => router.replace(fecharHref, { scroll: false })}>
      <div className="space-y-5">
        {/* O topo: o que se lê primeiro, sem trocar de aba. */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Selo tom={tomDaVariante(SITUACAO_VARIANTE[titulo.situacao])}>{SITUACAO_LABEL[titulo.situacao]}</Selo>
            {titulo.numeroNoOmie && <Selo tom="neutro">Omie nº {titulo.numeroNoOmie}</Selo>}
          </div>
          <dl className="grid grid-cols-3 gap-3">
            <div>
              <dt className="text-micro text-fg-muted">Valor</dt>
              <dd className="text-section font-semibold tabular-nums">{reais(titulo.valorCentavos)}</dd>
            </div>
            <div>
              <dt className="text-micro text-fg-muted">Vencimento</dt>
              <dd className="text-section font-semibold tabular-nums">{diaDaChave(titulo.vencimento)}</dd>
            </div>
            <div>
              <dt className="text-micro text-fg-muted">Saldo</dt>
              <dd className="text-section font-semibold tabular-nums">{reais(titulo.saldoCentavos)}</dd>
            </div>
          </dl>
          {/* Vem do Omie (08/12/2026, MEL-1150 fase 2): as ações gravam no Omie
              da empresa, com prévia; o "⋯" da linha continua com o resto. */}
          {titulo.presaAoOmie && titulo.situacao !== "CANCELADA" && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {titulo.saldoCentavos > 0 && (
                <Button size="sm" onClick={() => baixa.abrir(titulo.id)}>
                  <CircleDollarSign size={14} /> {titulo.aPagar ? "Pagar no Omie" : "Receber no Omie"}
                </Button>
              )}
              {titulo.situacao !== "PAGA" && (
                <Button size="sm" variant="secondary" onClick={() => edicaoNoOmie.abrir(titulo.id)}>
                  <CloudUpload size={14} /> Editar no Omie
                </Button>
              )}
              <span className="text-helper text-fg-muted">Vem do Omie: o que fizer aqui grava no Omie da empresa.</span>
            </div>
          )}
          {aviso && <p className="text-helper text-warning-fg">{aviso}</p>}
          {baixa.janela}
          {edicaoNoOmie.janela}
        </div>

        <Tabs tabs={abas} active={aba} onChange={(k) => setAba(k as Aba)} aria-label="Seções do título" />

        {aba === "pagamentos" && (
          <section id="titulo-pagamentos" role="tabpanel" aria-label={pagos}>
            {titulo.pagamentos.length === 0 ? (
              <p className="text-ui text-fg-secondary">{titulo.aPagar ? "Nenhum pagamento" : "Nenhum recebimento"} deste título ainda.</p>
            ) : (
              <ul className="divide-y divide-border-soft">
                {titulo.pagamentos.map((p) => {
                  const acrescimos = p.jurosCentavos + p.multaCentavos;
                  return (
                    <li key={p.id} className="py-2.5 text-ui">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="tabular-nums font-medium">{diaDaChave(p.dia)}</span>
                        <span className="tabular-nums font-semibold">{reais(p.totalCentavos)}</span>
                      </div>
                      <p className="text-helper text-fg-muted">
                        {[
                          p.conta,
                          ROTULO_DA_ORIGEM_DA_BAIXA[p.origem],
                          acrescimos ? `juros e multa ${reais(acrescimos)}` : null,
                          p.descontoCentavos ? `desconto ${reais(p.descontoCentavos)}` : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      {p.nota && <p className="text-helper text-fg-secondary break-words">{p.nota}</p>}
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="mt-3">
              <Pares
                itens={[
                  [titulo.aPagar ? "Pago" : "Recebido", reais(titulo.baixadoCentavos)],
                  ["Em aberto", reais(titulo.saldoCentavos)],
                ]}
              />
            </div>
          </section>
        )}

        {aba === "detalhes" && (
          <section id="titulo-detalhes" role="tabpanel" aria-label="Detalhes" className="space-y-5">
            <div>
              <Rotulo>{titulo.aPagar ? "Fornecedor" : "Cliente"}</Rotulo>
              <Pares
                itens={[
                  ["Nome", titulo.contraparte],
                  ["CNPJ ou CPF", titulo.documentoDaContraparte ? (titulo.documentoDaContraparte.length === 11 ? formatCpf(titulo.documentoDaContraparte) : formatCnpj(titulo.documentoDaContraparte)) : null],
                  ["Empresa", titulo.empresa],
                ]}
              />
            </div>
            <div>
              <Rotulo>Título</Rotulo>
              <Pares
                itens={[
                  ["Documento", titulo.numeroDocumento ? `nº ${titulo.numeroDocumento}` : null],
                  ["Emissão", titulo.emissao ? diaDaChave(titulo.emissao) : null],
                  ["Vencimento", diaDaChave(titulo.vencimento)],
                  ["Previsão", titulo.previsao ? diaDaChave(titulo.previsao) : null],
                  ["Competência", formatarCompetencia(titulo.competencia)],
                  ["Conta prevista", titulo.contaPrevista],
                  ["Categoria", titulo.categoria ?? "Sem categoria"],
                  ["Centro de custo", titulo.centro],
                  ["Projeto", titulo.projeto],
                  ["Origem", titulo.numeroNoOmie ? `Omie, nº ${titulo.numeroNoOmie}` : "Connect"],
                ]}
              />
            </div>
            {titulo.descricao && (
              <div>
                <Rotulo>Observação</Rotulo>
                <p className="text-ui break-words">{titulo.descricao}</p>
              </div>
            )}
            {titulo.documentoId && (
              <Button href={`/documentos-fiscais/${titulo.documentoId}`} variant="link">
                Ver a nota
              </Button>
            )}
          </section>
        )}

        {aba === "boleto" && comBoleto && (
          <section id="titulo-boleto" role="tabpanel" aria-label="Boleto e PIX">
            <BoletoDoTitulo entryId={titulo.id} hojeISO={hojeISO} />
          </section>
        )}

        {aba === "rateio" && (
          <section id="titulo-rateio" role="tabpanel" aria-label="Rateio">
            <ul className="divide-y divide-border-soft">
              {titulo.rateio.map((r, i) => (
                <li key={i} className="py-2.5 text-ui">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 break-words font-medium">{r.categoria ?? "Sem categoria"}</span>
                    <span className="shrink-0 tabular-nums font-semibold">{reais(r.valorCentavos)}</span>
                  </div>
                  <p className="flex justify-between gap-3 text-helper text-fg-muted">
                    <span className="min-w-0 break-words">{[r.centro ?? "Sem centro de custo", r.projeto && `projeto ${r.projeto}`].filter(Boolean).join(" · ")}</span>
                    <span className="shrink-0 tabular-nums">{formatarNumero(r.percentual, 1)}%</span>
                  </p>
                </li>
              ))}
            </ul>
            {titulo.presaAoOmie && <p className="mt-3 text-helper text-fg-muted">Até a virada, o rateio por departamento se altera pelo &quot;Editar no Omie&quot;.</p>}
          </section>
        )}
      </div>
    </SlideOver>
  );
}

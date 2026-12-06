import Link from "next/link";
import { CheckCheck, Inbox, MailWarning, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { AbasDeLink, type AbaDeLink } from "@/components/ui/AbasDeLink";
import { Selo } from "@/components/ui/Selo";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { AVISOS_POR_ABA, avisoParaLer, contarAvisosPorSituacao, listarAvisos, type SituacaoDoAviso } from "@/lib/societario/avisos";
import { LeitorDoAviso } from "@/components/societario/AvisosDaJunta";
import { SUGESTAO_DO_AVISO } from "@/lib/societario/sugestaoDoAviso";
import { formatInstantDate } from "@/lib/format";
import { aplicarAviso, descartarAviso } from "../avisos-actions";

export const dynamic = "force-dynamic";

const ABAS: { chave: string; situacao: SituacaoDoAviso; rotulo: string; icone: React.ReactNode; vazio: string }[] = [
  { chave: "pendentes", situacao: "PENDENTE", rotulo: "Pendentes", icone: <Inbox size={16} />, vazio: "Quando a Junta mandar um e-mail, ele aparece aqui e no processo." },
  { chave: "aplicados", situacao: "APLICADO", rotulo: "Aplicados", icone: <CheckCheck size={16} />, vazio: "Os avisos aplicados no protocolo ficam guardados aqui." },
  { chave: "descartados", situacao: "DESCARTADO", rotulo: "Descartados", icone: <Trash2 size={16} />, vazio: "Os avisos descartados ficam guardados aqui." },
];

/**
 * Avisos da Junta (06/12/2026, MEL-1148 — escolha A da página de opções): o
 * item próprio em Societário › Operação, com o número de pendentes no menu.
 * Lista e leitor lado a lado, como uma caixa de e-mail com desfecho: a lista
 * à esquerda, o aviso aberto à direita, com o e-mail e o desfecho. As abas
 * Pendentes, Aplicados e Descartados leem a situação que o aviso já guardava.
 *
 * Abre para quem vê: a Diretoria lê os avisos (02/12/2026, FUN-962), sem
 * aplicar nem descartar. Aplicar grava pelas actions de Processos, então o
 * botão segue a régua de "agir" em `societario_processos`.
 */
export default async function AvisosDaJuntaPage({ searchParams }: { searchParams: Promise<{ aba?: string; aviso?: string }> }) {
  const { ctx } = await abrirTelaDoModulo("societario_avisos");
  const tenantId = ctx.tenantId!;
  const { aba: abaDaUrl, aviso: avisoDaUrl } = await searchParams;
  const aba = ABAS.find((a) => a.chave === abaDaUrl) ?? ABAS[0];

  const [contagem, lista, podeAgir] = await Promise.all([
    contarAvisosPorSituacao(tenantId),
    listarAvisos(tenantId, aba.situacao),
    podeNoModulo(ctx, "societario_processos", "agir"),
  ]);
  // O aviso aberto: o da URL, se for desta aba; senão, o primeiro da lista.
  const escolhidoId = lista.some((a) => a.id === avisoDaUrl) ? avisoDaUrl! : lista[0]?.id;
  const aberto = escolhidoId ? await avisoParaLer(tenantId, escolhidoId) : null;
  const hrefDaAba = (chave: string) => (chave === "pendentes" ? "/processos/avisos" : `/processos/avisos?aba=${chave}`);
  const hrefDoAviso = (id: string) => `${hrefDaAba(aba.chave)}${aba.chave === "pendentes" ? "?" : "&"}aviso=${id}`;

  const abas: AbaDeLink[] = ABAS.map((a) => ({ chave: a.chave, rotulo: a.rotulo, href: hrefDaAba(a.chave), icone: a.icone, contagem: contagem[a.situacao] }));

  return (
    <PageContainer>
      {/* Sem a trilha "Processos / Avisos da Junta": desde 06/12/2026 a tela tem item próprio no menu. */}
      <PageHeader title="Avisos da Junta" />
      <AbasDeLink abas={abas} ativa={aba.chave} aria-label="Situação dos avisos" />

      {lista.length === 0 ? (
        <Card>
          <EmptyState icon={<MailWarning />} title={aba.chave === "pendentes" ? "Nenhum aviso para conferir" : `Nenhum aviso ${aba.rotulo.toLowerCase()}`} description={aba.vazio} />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-5 lg:items-start">
          <Card as="section" aria-labelledby="lista-de-avisos" className="flex flex-col lg:col-span-2">
            <h2 id="lista-de-avisos" className="sr-only">
              Avisos {aba.rotulo.toLowerCase()}
            </h2>
            <ul className="flex flex-col divide-y divide-border-soft">
              {lista.map((a) => {
                const ativo = a.id === escolhidoId;
                const sugestao = SUGESTAO_DO_AVISO[a.sugestao];
                return (
                  <li key={a.id}>
                    <Link
                      href={hrefDoAviso(a.id)}
                      scroll={false}
                      aria-current={ativo ? "true" : undefined}
                      className={`flex flex-col gap-1 px-4 py-3 transition-colors hover:bg-surface-hover ${ativo ? "bg-brand/5" : ""}`}
                    >
                      <span className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 truncate text-ui font-medium text-fg">{a.assunto ?? "Aviso sem assunto"}</span>
                        <Selo tom={sugestao.tom}>{sugestao.curto}</Selo>
                      </span>
                      <span className="truncate text-fs-2 text-fg-muted">
                        {formatInstantDate(a.recebidoEm)} · {a.protocolo ?? "sem protocolo"}
                        {a.processo ? ` · ${a.processo.nome}` : " · nenhum protocolo bateu"}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            {contagem[aba.situacao] > lista.length && (
              <p className="border-t border-border-soft px-4 py-2 text-fs-2 text-fg-muted">
                Os {AVISOS_POR_ABA} mais recentes de {contagem[aba.situacao]}.
              </p>
            )}
          </Card>

          {/* No celular o aviso escolhido sobe para antes da lista: senão ficava embaixo de todos. */}
          <section aria-label="Aviso aberto" className={`lg:col-span-3 ${avisoDaUrl ? "order-first lg:order-none" : ""}`}>
            {aberto ? (
              <LeitorDoAviso
                aviso={aberto}
                acoes={podeAgir ? { aplicar: aplicarAviso, descartar: descartarAviso } : undefined}
                tratado={aberto.situacao === "PENDENTE" ? null : { situacao: aberto.situacao, por: aberto.revisadoPor, em: aberto.revisadoEm }}
                depoisDeTratar={hrefDaAba(aba.chave)}
              />
            ) : (
              <Card>
                <EmptyState icon={<MailWarning />} title="Aviso não encontrado" description="Escolha um aviso na lista." />
              </Card>
            )}
          </section>
        </div>
      )}
    </PageContainer>
  );
}

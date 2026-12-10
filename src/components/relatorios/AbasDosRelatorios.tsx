import Link from "next/link";
import { BookmarkCheck, FileBarChart, Table2 } from "lucide-react";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Selo } from "@/components/ui/Selo";
import { NotaDeFonte } from "@/components/shared/NotaDeFonte";
import type { ModeloDaTabela } from "@/lib/relatorios/modelosDaTabela";
import type { VisaoPronta } from "@/lib/relatorios/tabelaDinamica";
import { ROTULO_DA_SECAO, type SecaoDoBpo } from "@/lib/relatorios/prontosDoBpo";

export type AbaDosRelatorios = "prontos" | "tabela" | "meus";

/**
 * Os Relatórios do BPO (06/12/2026, MEL-1150, seção 9 A do paralelo BPO ×
 * Omie): os relatórios prontos, a Tabela dinâmica e os relatórios salvos, como
 * os Relatórios de cada módulo do Omie e os "Meus relatórios" dele. Era só a
 * Tabela dinâmica, com as visões prontas escondidas num menu da barra.
 */
export function AbasDosRelatorios({ ativa, href, meus }: { ativa: AbaDosRelatorios; href: (a: AbaDosRelatorios) => string; meus: number }) {
  return (
    <AbasDeLink
      aria-label="Relatórios"
      ativa={ativa}
      abas={[
        { chave: "prontos", rotulo: "Prontos", href: href("prontos"), icone: <FileBarChart /> },
        { chave: "tabela", rotulo: "Tabela dinâmica", href: href("tabela"), icone: <Table2 /> },
        { chave: "meus", rotulo: "Meus relatórios", href: href("meus"), icone: <BookmarkCheck />, ...(meus > 0 ? { contagem: meus } : {}) },
      ]}
    />
  );
}

/** Um cartão que abre um relatório: o nome, o que ele mostra e um selo. */
function CartaoDoRelatorio({ href, titulo, descricao, selo }: { href: string; titulo: string; descricao: string; selo?: string }) {
  return (
    <Card className="relative flex flex-col gap-1 p-4 hover:bg-surface-hover">
      <div className="flex items-start justify-between gap-2">
        <Link href={href} className="text-ui font-semibold text-fg hover:underline after:absolute after:inset-0 after:content-['']">
          {titulo}
        </Link>
        {selo && <Selo tom="neutro">{selo}</Selo>}
      </div>
      <p className="text-helper text-fg-secondary">{descricao}</p>
    </Card>
  );
}

/** As seções dos modelos do BPO, na ordem da aba. */
const SECOES_DO_BPO: readonly SecaoDoBpo[] = ["vendas", "compras", "estoque"];

/**
 * A aba Prontos: os relatórios que abrem com um clique. Desde 08/12/2026
 * (MEL-1150, ponto 2) em seções: "Vendas e faturamento", "Compras" e
 * "Estoque" (09/12/2026, MEL-1291), os
 * modelos que o BPO abre toda semana no Omie (cada um na sua tela, com os
 * filtros já postos e a exportação em Excel e PDF), e "Contas e caixa", as
 * visões prontas, que abrem na Tabela dinâmica e se ajustam, salvam e
 * exportam de lá. O cartão sem seção vai em "Vendas e faturamento".
 */
export function RelatoriosProntos({
  doBpo = [],
  visoes,
  hrefDaVisao,
}: {
  doBpo?: readonly { id: string; rotulo: string; descricao: string; href: string; secao?: SecaoDoBpo }[];
  visoes: readonly VisaoPronta[];
  hrefDaVisao: (v: VisaoPronta) => string;
}) {
  const grade = "grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3";
  const dasVisoes = (
    <div className={grade}>
      {visoes.map((v) => (
        <CartaoDoRelatorio key={v.id} href={hrefDaVisao(v)} titulo={v.rotulo} descricao={v.descricao} />
      ))}
    </div>
  );
  if (doBpo.length === 0) {
    return (
      <>
        {dasVisoes}
        <NotaDeFonte>Cada relatório abre na Tabela dinâmica, onde dá para ajustar, salvar e exportar.</NotaDeFonte>
      </>
    );
  }
  return (
    <div className="space-y-5">
      {SECOES_DO_BPO.map((s) => {
        const cartoes = doBpo.filter((r) => (r.secao ?? "vendas") === s);
        if (cartoes.length === 0) return null;
        return (
          <section key={s}>
            <h2 className="mb-2 text-section font-semibold text-fg">{ROTULO_DA_SECAO[s]}</h2>
            <div className={grade}>
              {cartoes.map((r) => (
                <CartaoDoRelatorio key={r.id} href={r.href} titulo={r.rotulo} descricao={r.descricao} />
              ))}
            </div>
          </section>
        );
      })}
      <section>
        <h2 className="mb-2 text-section font-semibold text-fg">Contas e caixa</h2>
        {dasVisoes}
        <NotaDeFonte>Estes abrem na Tabela dinâmica, onde dá para ajustar, salvar e exportar.</NotaDeFonte>
      </section>
    </div>
  );
}

/** A aba Meus relatórios: os modelos salvos na Tabela dinâmica, os seus e os do setor. */
export function MeusRelatorios({ meus, doSetor, hrefDoModelo }: { meus: ModeloDaTabela[]; doSetor: ModeloDaTabela[]; hrefDoModelo: (m: ModeloDaTabela) => string }) {
  if (meus.length === 0 && doSetor.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={<BookmarkCheck />}
          title="Nenhum relatório salvo"
          description="Monte a tabela na aba “Tabela dinâmica” e use “Salvar como modelo”: ele aparece aqui, para abrir com um clique."
        />
      </Card>
    );
  }
  const lista = (modelos: ModeloDaTabela[], selo?: (m: ModeloDaTabela) => string | undefined) => (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {modelos.map((m) => (
        <CartaoDoRelatorio
          key={m.id}
          href={hrefDoModelo(m)}
          titulo={m.nome}
          descricao={m.periodo === "relativo" ? "Período de agora, calculado ao abrir." : "Período fixo, o de quando foi salvo."}
          selo={selo?.(m)}
        />
      ))}
    </div>
  );
  return (
    <div className="space-y-5">
      {meus.length > 0 && (
        <section>
          <h2 className="mb-2 text-section font-semibold text-fg">Seus</h2>
          {lista(meus)}
        </section>
      )}
      {doSetor.length > 0 && (
        <section>
          <h2 className="mb-2 text-section font-semibold text-fg">Do setor</h2>
          {lista(doSetor, (m) => (m.criadoPorNome ? `de ${m.criadoPorNome}` : undefined))}
        </section>
      )}
    </div>
  );
}

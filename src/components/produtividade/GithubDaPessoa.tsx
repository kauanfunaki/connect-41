import Link from "next/link";
import { ExternalLink, GitBranch } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { Card } from "@/components/ui/Card";
import { TYPE_LABELS } from "@/lib/github/types";
import { formatarNumero } from "@/lib/format";
import type { GithubPorPessoa } from "./TabelaPorPessoa";

/**
 * O GitHub de uma pessoa no período (02/12/2026, melhoria-956): no Resumo do
 * Controle interno, com a pessoa escolhida. Era o cartão da aba Pessoas da
 * Produtividade, que saiu — os números vêm da mesma consulta da coluna "GitHub
 * (contexto)" (`contribuicoesPorPessoa`). Contexto, não placar: commits e PRs
 * medem atividade, não entrega. Sem conta vinculada, um aviso com o caminho.
 */
export function GithubDaPessoa({ nome, userId, github }: { nome: string; userId: string; github: GithubPorPessoa }) {
  if (github === null) {
    return (
      <Aviso tom="info" icone={<GitBranch />} className="mb-5">
        O GitHub não está conectado ao Connect, por isso não há contribuições de {nome} para mostrar.
      </Aviso>
    );
  }
  const c = github.get(userId);
  if (!c) {
    return (
      <Aviso tom="info" icone={<GitBranch />} className="mb-5">
        {nome} não vinculou a conta GitHub. Cada pessoa vincula a sua em{" "}
        <Link href="/configuracoes#github" className="font-medium underline">
          Sua conta
        </Link>
        .
      </Aviso>
    );
  }
  return (
    <Card as="section" aria-labelledby="github-da-pessoa" className="mb-5 flex flex-col gap-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id="github-da-pessoa" className="inline-flex items-center gap-2 text-section font-semibold text-fg">
            <GitBranch size={16} aria-hidden className="text-fg-muted" /> GitHub · contexto
          </h2>
          <p className="truncate text-fs-2 text-fg-muted" title={c.login ?? undefined}>
            {c.login ?? "Conta vinculada"} · {formatarNumero(c.diasComAtividade, 0)} {c.diasComAtividade === 1 ? "dia" : "dias"} com atividade no período
          </p>
        </div>
        {c.login && (
          <a
            href={`https://github.com/${encodeURIComponent(c.login)}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center gap-1 rounded-sm text-ui font-medium text-fg-secondary underline-offset-2 hover:text-brand hover:underline sm:min-h-0"
          >
            Ver no GitHub <ExternalLink size={13} aria-hidden />
            <span className="sr-only">(abre em outra aba)</span>
          </a>
        )}
      </div>
      <dl className="grid grid-cols-3 gap-3">
        {(["COMMIT", "PULL_REQUEST", "REVIEW"] as const).map((t) => (
          <div key={t} className="flex flex-col gap-0.5 rounded-md border border-border-soft px-3 py-2">
            <dt className="text-fs-2 text-fg-muted">{TYPE_LABELS[t]}</dt>
            <dd className="font-display text-metric font-bold leading-none text-fg tnum">{formatarNumero(c[t], 0)}</dd>
          </div>
        ))}
      </dl>
      <p className="text-micro text-fg-muted">Commits e PRs medem atividade, não entrega: ficam fora dos pontos.</p>
    </Card>
  );
}

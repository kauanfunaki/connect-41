import { GithubScreen } from "@/components/github/GithubScreen";

// Times e cores (04/11/2026), dentro do GitHub desde 02/12/2026 (melhoria-956):
// era um botão da aba Pessoas, que saiu. Só para quem gerencia o módulo.
export default function TeamsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <GithubScreen view="teams" searchParams={searchParams} />;
}

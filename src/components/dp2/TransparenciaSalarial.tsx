// A Transparência salarial (Lei 14.611/2023, funcionalidade-775), num arquivo
// próprio desde 09/12/2026 (MEL-1280, escolha R2 da página de opções do DP):
// saiu de DP › Colaboradores e vai para DP › Indicadores e relatórios. Recebe
// as pessoas da empresa (`colaboradoresDaEmpresa`) e não mostra nada com o
// salário restrito. Componente do servidor.

import { Secao } from "@/components/dp2/Secao";
import { TabelaPadrao, COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";
import { getPrisma } from "@/lib/prisma";
import { brl } from "@/lib/dp2/tela";
import { regimeDaCategoria } from "@/lib/dp2/categorias";
import { lerDadosEsocial, RACAS } from "@/lib/dp2/esocial/cadastro";
import { relatorioDeTransparencia, salarioMensalDoContrato, LIMITE_DA_LEI } from "@/lib/dp2/transparenciaSalarial";
import type { colaboradoresDaEmpresa } from "@/lib/dp2/servidor";

type PessoaDaEmpresa = Awaited<ReturnType<typeof colaboradoresDaEmpresa>>[number];

const pct = (v: number | null) => (v === null ? "—" : `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(v)}%`);

export async function TransparenciaSalarial({ tenantId, pessoas, escondeSalario }: { tenantId: string; pessoas: readonly PessoaDaEmpresa[]; escondeSalario: boolean }) {
  if (escondeSalario) return null;
  // Os empregados (CLT) ativos com contrato.
  const ativosComContrato = pessoas.filter((p) => p.dp2Vinculo && !p.dismissalDate && p.active && regimeDaCategoria(p.dp2Vinculo.categoria) === "CLT");
  if (ativosComContrato.length === 0) return null;
  const cargoDe = new Map(
    (await getPrisma().person.findMany({ where: { tenantId, id: { in: ativosComContrato.map((p) => p.id) } }, select: { id: true, cargo: { select: { name: true } } } })).map((p) => [p.id, p.cargo?.name ?? null])
  );
  const nomeDaRaca = new Map(RACAS);
  const t = relatorioDeTransparencia(
    ativosComContrato.map((p) => {
      const v = p.dp2Vinculo!;
      const d = lerDadosEsocial(v.dadosEsocial);
      return {
        cargo: cargoDe.get(p.id) ?? null,
        sexo: d.sexo,
        racaCor: d.racaCor,
        salarioMensal: salarioMensalDoContrato({ salarioBase: Number(v.salarioBase), tipoSalario: v.tipoSalario, horasMensais: v.horasMensais, aulasSemanais: v.aulasSemanais, horaAtividade: Number(v.horaAtividade ?? 0) }),
      };
    }),
    (c) => nomeDaRaca.get(c) ?? c
  );
  if (t.empregados === 0) return null;
  return (
    <Secao
      titulo="Transparência salarial (Lei 14.611/2023)"
      detalhe={`${t.empregados} empregado(s) · ${t.obrigada ? "relatório obrigatório" : "prévia"}`}
      apoio={
        t.obrigada
          ? "A empresa publica o relatório semestral do Ministério do Trabalho. Confira aqui antes. Salário do contrato; horista em mês pelas horas mensais; professor pelo mês das aulas."
          : `O relatório semestral é obrigatório a partir de ${LIMITE_DA_LEI} empregados. A conferência vale como prévia.`
      }
    >
      <TabelaPadrao>
        <table className="w-full min-w-3xl">
          <thead>
            <tr>
              <th>Cargo</th>
              <th className={COLUNA_PELO_CONTEUDO}>Mulheres</th>
              <th className={COLUNA_PELO_CONTEUDO}>Média</th>
              <th className={COLUNA_PELO_CONTEUDO}>Homens</th>
              <th className={COLUNA_PELO_CONTEUDO}>Média</th>
              <th className={COLUNA_PELO_CONTEUDO}>Mulheres ÷ homens</th>
            </tr>
          </thead>
          <tbody>
            {t.porCargo.map((l) => (
              <tr key={l.cargo}>
                <td>{l.cargo}</td>
                <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{l.mulheres}</td>
                <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{l.mediaMulheres !== null ? brl(l.mediaMulheres) : "—"}</td>
                <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{l.homens}</td>
                <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{l.mediaHomens !== null ? brl(l.mediaHomens) : "—"}</td>
                <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums ${l.razao !== null && l.razao < 100 ? "font-medium text-warning-fg" : ""}`}>{pct(l.razao)}</td>
              </tr>
            ))}
            <tr className="font-semibold">
              <td>Empresa</td>
              <td />
              <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{t.geral.mediaMulheres !== null ? brl(t.geral.mediaMulheres) : "—"}</td>
              <td />
              <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{t.geral.mediaHomens !== null ? brl(t.geral.mediaHomens) : "—"}</td>
              <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{pct(t.geral.razao)}</td>
            </tr>
          </tbody>
        </table>
      </TabelaPadrao>
      <p className="mt-3 text-helper text-fg-muted">
        Por raça/cor: {t.porRaca.map((r) => `${r.racaCor} ${r.pessoas} (média ${brl(r.media)})`).join(" · ")}
        {t.semSexo > 0 ? `. ${t.semSexo} sem sexo nos dados do eSocial: ficaram fora da comparação.` : "."}
      </p>
    </Secao>
  );
}

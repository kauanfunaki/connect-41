"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { SeletorDeSetores } from "@/components/ui/SeletorDeSetores";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { CampoForm } from "@/components/ui/CampoForm";
import { prazos, setoresQueAdministram } from "@/app/(app)/chamados/actions";
import { PRIORIDADES, ROTULOS_PRIORIDADE, type Prioridade } from "@/lib/chamados/regras";
import { SLA_PADRAO } from "@/lib/chamados/sla";
import { horasNoCampo, horasParaMinutos, lerHoras, MAXIMO_DE_MINUTOS } from "@/lib/chamados/configuracaoDaTela";

// "Categorias e formulários" saiu da configuração em 26/10/2026 e voltou em
// 02/12/2026 (melhoria-964), na aba Categorias (`CategoriasDosChamados`).
// Saíram (05/11/2026) a IA alternativa (Groq), porque a triagem é sempre a da
// Ceci, e a lista de setores que abrem chamado: todos abrem.
type Setor = { code: string; label: string; cor?: string };
export type SetoresDaConfiguracao = { todos: Setor[]; administram: string[]; padrao: string; editavel: boolean };
type Politica = { priority: string; firstResponseMinutes: number; resolutionMinutes: number };
type Horas = Record<Prioridade, { resposta: string; resolucao: string }>;

/**
 * A aba Prazos (02/12/2026, melhoria-964): uma tabela, uma linha por
 * prioridade, em horas úteis, e um Salvar para tudo. Eram quatro cartões
 * iguais, em minutos, cada um com o seu "Salvar política". O banco segue em
 * minutos; sem política gravada, vale o padrão (`SLA_PADRAO`).
 */
export function PrazosDosChamados({ politicas }: { politicas: Politica[] }) {
  const router = useRouter();
  const [horas, setHoras] = useState<Horas>(() => Object.fromEntries(PRIORIDADES.map(p => {
    const v = politicas.find(s => s.priority === p) ?? SLA_PADRAO[p];
    return [p, { resposta: horasNoCampo(v.firstResponseMinutes), resolucao: horasNoCampo(v.resolutionMinutes) }];
  })) as Horas);
  const [busy, setBusy] = useState(false), [erro, setErro] = useState(""), [ok, setOk] = useState(false);
  const mudar = (p: Prioridade, campo: "resposta" | "resolucao", valor: string) => { setOk(false); setHoras(h => ({ ...h, [p]: { ...h[p], [campo]: valor } })); };
  function salvar(e: React.FormEvent) {
    e.preventDefault(); setErro(""); setOk(false);
    const lista = [];
    for (const p of PRIORIDADES) {
      const resposta = lerHoras(horas[p].resposta), resolucao = lerHoras(horas[p].resolucao);
      const minutos = [resposta, resolucao].map(h => h === null ? null : horasParaMinutos(h));
      if (minutos.some(m => m === null || m < 1 || m > MAXIMO_DE_MINUTOS)) { setErro(`Confira as horas de ${ROTULOS_PRIORIDADE[p]}.`); return; }
      lista.push({ priority: p, firstResponseMinutes: minutos[0]!, resolutionMinutes: minutos[1]! });
    }
    setBusy(true);
    void prazos(lista).then(r => { if (!r.ok) setErro(r.error); else { setOk(true); router.refresh(); } }).catch(() => setErro("Falha ao salvar.")).finally(() => setBusy(false));
  }
  return <form onSubmit={salvar} className="space-y-3">
    <fieldset disabled={busy} className="space-y-3">
      <legend className="sr-only">Prazos por prioridade, em horas úteis</legend>
      <div className="c41-tabela w-fit max-w-full overflow-x-auto rounded-lg border border-border bg-surface">
        <table>
          <thead><tr><th className="c41-a-esquerda">Prioridade</th><th>Primeira resposta</th><th>Resolução</th></tr></thead>
          <tbody>{PRIORIDADES.map(p => <tr key={p} className="border-b border-border-soft">
            <td className="c41-a-esquerda pr-6 font-medium text-fg">{ROTULOS_PRIORIDADE[p]}</td>
            <td className="px-4"><Input compact inputMode="decimal" className="mx-auto w-28" suffix="h" aria-label={`Primeira resposta — ${ROTULOS_PRIORIDADE[p]}, em horas úteis`} value={horas[p].resposta} onChange={e => mudar(p, "resposta", e.target.value)} /></td>
            <td className="px-4"><Input compact inputMode="decimal" className="mx-auto w-28" suffix="h" aria-label={`Resolução — ${ROTULOS_PRIORIDADE[p]}, em horas úteis`} value={horas[p].resolucao} onChange={e => mudar(p, "resolucao", e.target.value)} /></td>
          </tr>)}</tbody>
        </table>
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm">Salvar prazos</Button>
        {erro && <p role="alert" className="text-helper text-danger">{erro}</p>}{ok && <p role="status" className="text-helper text-success-fg">Prazos salvos.</p>}
      </div>
    </fieldset>
  </form>;
}

// Quem administra os chamados (12/11/2026, funcionalidade-640): um ou mais
// setores. Cada um atende a própria fila; o padrão recebe o chamado de quem não
// escolhe. Com dois ou mais, a tela Novo chamado pergunta o setor, com a
// sugestão da IA, e a equipe pode redirecionar. Na aba Setores desde
// 02/12/2026, no tamanho do conteúdo: o cartão ocupava a largura da tela, com
// o "Setor padrão" esticado.
export function SetoresQueAdministram({ todos, administram, padrao: padraoInicial, editavel }: SetoresDaConfiguracao) {
  const router = useRouter();
  const [marcados, setMarcados] = useState(administram), [padrao, setPadrao] = useState(padraoInicial);
  const [busy, setBusy] = useState(false), [erro, setErro] = useState(""), [ok, setOk] = useState(false);
  const nome = (code: string) => todos.find(s => s.code === code)?.label ?? code;
  function mudarSetores(novos: string[]) {
    setOk(false);
    setMarcados(novos);
    if (!novos.includes(padrao)) setPadrao(novos[0] ?? "");
  }
  return <Card as="section" id="setores" aria-labelledby="titulo-setores" className="w-full max-w-md p-5 space-y-4">
    {/* As explicações dos setores e do SLA foram para o artigo de ajuda (17/11/2026, melhoria-707). */}
    <h2 id="titulo-setores" className="font-semibold text-fg">Setores que administram os chamados</h2>
    {editavel ? <form className="space-y-4" onSubmit={e => {
      e.preventDefault(); setBusy(true); setErro(""); setOk(false);
      void setoresQueAdministram({ setores: marcados, padrao }).then(r => { if (!r.ok) setErro(r.error); else { setOk(true); router.refresh(); } }).catch(() => setErro("Falha ao salvar.")).finally(() => setBusy(false));
    }}><fieldset disabled={busy} className="space-y-4">
      {/* O seletor de setores padrão (25/11/2026, melhoria-812); era uma grade de caixas sem a cor. */}
      <SeletorDeSetores rotulo="Setores" required opcoes={todos.map(s => ({ value: s.code, label: s.label, cor: s.cor }))} valor={marcados} onChange={mudarSetores} />
      {marcados.length > 1 && <CampoForm label="Setor padrão (recebe quando quem abre não escolhe)" htmlFor="setor-padrao-dos-chamados"><Select id="setor-padrao-dos-chamados" value={padrao} onChange={e => { setPadrao(e.target.value); setOk(false); }}>{marcados.map(code => <option key={code} value={code}>{nome(code)}</option>)}</Select></CampoForm>}
      <Button type="submit" variant="secondary" size="sm" disabled={!marcados.length}>Salvar setores</Button>
    </fieldset>
      {!marcados.length && <p className="text-helper text-fg-muted">Marque ao menos um setor.</p>}
      {erro && <p role="alert" className="text-helper text-danger">{erro}</p>}{ok && <p role="status" className="text-helper text-success-fg">Setores salvos. Quem entrou num setor novo precisa sair e entrar de novo para ver a fila.</p>}
    </form> : <p className="text-ui text-fg">{administram.map(nome).join(", ")} <span className="text-fg-secondary">· padrão: {nome(padraoInicial)}. Só o administrador do escritório altera.</span></p>}
  </Card>;
}

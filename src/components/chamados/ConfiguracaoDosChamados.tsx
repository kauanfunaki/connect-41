"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { SeletorDeSetores } from "@/components/ui/SeletorDeSetores";
import { Select } from "@/components/ui/Select";
import { Input } from "@/components/ui/Input";
import { CampoForm } from "@/components/ui/CampoForm";
import { FormFooter } from "@/components/ui/FormFooter";
import { TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { SecaoDeConfiguracao } from "@/components/configuracoes/SecaoDeConfiguracao";
import { prazos, setoresQueAdministram } from "@/app/(app)/chamados/actions";
import { PRIORIDADES, ROTULOS_PRIORIDADE, type Prioridade } from "@/lib/chamados/regras";
import { Prioridade as SinalDaPrioridade } from "@/components/ui/Prioridade";
import { NIVEL_DOS_CHAMADOS } from "@/lib/prioridade";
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
 *
 * Desde 04/12/2026 (Ajustes Gerais 2, ponto 13, MEL-1070) a tabela mora num
 * cartão com o título "Prazos por prioridade" (antes só o leitor de tela o
 * tinha), ao lado do cartão dos lembretes e na mesma altura. Os cabeçalhos
 * das horas ficam no centro, sobre o campo, e as horas alinham pela direita,
 * com o "h" no mesmo lugar em todas as linhas. Era uma tabela estreita, à
 * esquerda, com os lembretes esticados até a borda embaixo.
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
  // `[&_input]:text-right`: o número encosta no "h", na mesma coluna em todas as linhas.
  const campo = "mx-auto w-28 tabular-nums [&_input]:text-right";
  return <SecaoDeConfiguracao id="prazos" titulo="Prazos por prioridade" descricao="Em horas úteis: de segunda a quinta das 8h às 18h, e na sexta das 8h às 17h, fora os feriados." className="h-full">
    <form onSubmit={salvar} className="flex flex-1 flex-col">
      <fieldset disabled={busy} className="flex flex-1 flex-col gap-3">
        <legend className="sr-only">Prazos por prioridade, em horas úteis</legend>
        <TabelaPadrao>
          <table className="w-full">
            <thead><tr><th className="c41-a-esquerda">Prioridade</th><th>Primeira resposta</th><th>Resolução</th></tr></thead>
            <tbody>{PRIORIDADES.map(p => <tr key={p} className="border-b border-border-soft">
              <td className="c41-a-esquerda"><SinalDaPrioridade nivel={NIVEL_DOS_CHAMADOS[p]} /></td>
              <td><Input compact inputMode="decimal" className={campo} suffix="h" aria-label={`Primeira resposta — ${ROTULOS_PRIORIDADE[p]}, em horas úteis`} value={horas[p].resposta} onChange={e => mudar(p, "resposta", e.target.value)} /></td>
              <td><Input compact inputMode="decimal" className={campo} suffix="h" aria-label={`Resolução — ${ROTULOS_PRIORIDADE[p]}, em horas úteis`} value={horas[p].resolucao} onChange={e => mudar(p, "resolucao", e.target.value)} /></td>
            </tr>)}</tbody>
          </table>
        </TabelaPadrao>
        {/* O rodapé no pé do cartão, na mesma altura do cartão dos lembretes ao lado. */}
        <div className="mt-auto">
          <FormFooter pending={busy} size="sm" submitLabel="Salvar prazos" erro={erro || undefined} nota={ok ? <span role="status" className="text-success-fg">Prazos salvos.</span> : undefined} />
        </div>
      </fieldset>
    </form>
  </SecaoDeConfiguracao>;
}

// Quem administra os chamados (12/11/2026, funcionalidade-640): um ou mais
// setores. Cada um atende a própria fila; o padrão recebe o chamado de quem não
// escolhe. Com dois ou mais, a tela Novo chamado pergunta o setor, com a
// sugestão da IA, e a equipe pode redirecionar. Na aba Setores desde
// 02/12/2026; desde 04/12/2026 (MEL-1070) é o cartão "Quem atende" da aba
// Acesso, no padrão das telas de configuração (`SecaoDeConfiguracao`).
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
  return <SecaoDeConfiguracao id="quem-atende" titulo="Quem atende" descricao="Os setores que recebem os chamados na fila. Com dois ou mais, quem abre escolhe o setor, e a equipe pode redirecionar." className="h-full">
    {editavel ? <form className="flex flex-1 flex-col" onSubmit={e => {
      e.preventDefault(); setBusy(true); setErro(""); setOk(false);
      void setoresQueAdministram({ setores: marcados, padrao }).then(r => { if (!r.ok) setErro(r.error); else { setOk(true); router.refresh(); } }).catch(() => setErro("Falha ao salvar.")).finally(() => setBusy(false));
    }}><fieldset disabled={busy} className="flex flex-1 flex-col gap-4">
      {/* O seletor de setores padrão (25/11/2026, melhoria-812); era uma grade de caixas sem a cor. */}
      <SeletorDeSetores rotulo="Setores" required opcoes={todos.map(s => ({ value: s.code, label: s.label, cor: s.cor }))} valor={marcados} onChange={mudarSetores} />
      {marcados.length > 1 && <CampoForm label="Setor padrão" htmlFor="setor-padrao-dos-chamados" dica="Recebe o chamado quando quem abre não escolhe o setor."><Select id="setor-padrao-dos-chamados" value={padrao} onChange={e => { setPadrao(e.target.value); setOk(false); }}>{marcados.map(code => <option key={code} value={code}>{nome(code)}</option>)}</Select></CampoForm>}
      <div className="mt-auto">
        <FormFooter pending={busy} size="sm" submitLabel="Salvar setores" submitDisabled={!marcados.length} erro={erro || undefined}
          nota={!marcados.length ? "Marque ao menos um setor." : ok ? <span role="status" className="text-success-fg">Setores salvos. Quem entrou num setor novo precisa sair e entrar de novo para ver a fila.</span> : undefined} />
      </div>
    </fieldset></form> : <p className="text-ui text-fg">{administram.map(nome).join(", ")} <span className="text-fg-secondary">· padrão: {nome(padraoInicial)}. Só o administrador do escritório altera.</span></p>}
  </SecaoDeConfiguracao>;
}

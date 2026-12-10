"use client";

import { useId, useMemo, useState, useTransition } from "react";
import {
  Briefcase,
  BriefcaseBusiness,
  CalendarClock,
  FileWarning,
  Inbox,
  Landmark,
  MessageSquareReply,
  MessageSquareText,
  Plus,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  Wallet,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Switch } from "@/components/ui/Switch";
import { Selo } from "@/components/ui/Selo";
import { ItemDoMenu } from "@/components/ui/Popover";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { useConfirm } from "@/components/ui/useConfirm";
import { useToast } from "@/components/ui/Toast";
import { NOME_DA_ASSISTENTE } from "@/lib/ia/ceci";
import { pedirParaAbrirCeci } from "@/lib/ia/chat/abrirCeci";
import { EVENTOS_DOS_GATILHOS, resumoDoGatilho } from "@/lib/kanban/gatilhos";
import {
  MAIOR_DIA_UTIL,
  NOMES_DOS_DIAS,
  ROTULO_DO_AJUSTE,
  dataCurta,
  lerRegraDaData,
  proximasDatas,
  type AjusteDoDia,
  type RegraDaData,
} from "@/lib/kanban/gatilhoPorData";
import type { SugestaoDeGatilho } from "@/lib/kanban/sugestoesDeGatilho";
import type { GatilhoNaTela } from "@/lib/kanban/gatilhosServidor";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

type Resultado = { ok: true } | { error: string };

type Props = {
  gatilhos: GatilhoNaTela[];
  /**
   * Os processos societários caem neste quadro: contam como gatilho dele, na
   * mesma lista dos outros (BUG-1300: a linha vinha de fora e o "Nenhum
   * gatilho" aparecia embaixo dela). null quando o quadro não os recebe.
   */
  gatilhoDosProcessos?: { ligado: boolean } | null;
  colunas: { id: string; name: string }[];
  pessoas: { id: string; name: string }[];
  /** Os modelos de tarefa do setor, para o gatilho por data. */
  modelos: { id: string; nome: string }[];
  /** Os feriados do escritório dos próximos meses, "AAAA-MM-DD", para o "Próximas: …". */
  feriados: string[];
  /** Hoje em Brasília, "AAAA-MM-DD". */
  hoje: string;
  /** O que o quadro abre à mão todo mês ou toda semana (regra, sem IA). */
  sugestoes: SugestaoDeGatilho[];
  /** A pessoa tem o chat da Ceci no canto: o botão "Conversar com a Ceci" aparece. */
  temChatDaCeci: boolean;
  nomeDoQuadro: string;
  coordena: boolean;
  criar: (entrada: unknown) => Promise<Resultado>;
  alternar: (id: string, ativo: boolean) => Promise<Resultado>;
  excluir: (id: string) => Promise<Resultado>;
};

const ICONE: Record<string, typeof Inbox> = {
  Chamados: Inbox,
  Societário: Landmark,
  Solicitações: MessageSquareText,
  DP: Users,
  Recrutamento: BriefcaseBusiness,
  Fiscal: FileWarning,
  Pendências: MessageSquareReply,
  BPO: Wallet,
  Comercial: UserPlus,
};

type Tipo = "EVENTO" | "DATA";
/** O "No dia" do mês num valor só: "D10" (dia 10), "U5" (5º dia útil), "ULT" (último dia útil). */
type DiaDoMes = string;

type Rascunho = {
  tipo: Tipo;
  evento: string;
  stageId: string;
  responsavelId: string;
  frequencia: "MENSAL" | "SEMANAL";
  diaDoMes: DiaDoMes;
  diaDaSemana: number;
  ajuste: AjusteDoDia;
  titulo: string;
  modeloId: string;
};

const RASCUNHO_VAZIO: Rascunho = {
  tipo: "EVENTO",
  evento: EVENTOS_DOS_GATILHOS[0].codigo,
  stageId: "",
  responsavelId: "",
  frequencia: "MENSAL",
  diaDoMes: "D10",
  diaDaSemana: 0,
  ajuste: "ADIA",
  titulo: "",
  modeloId: "",
};

function regraDoRascunho(r: Rascunho): RegraDaData | null {
  const bruta =
    r.frequencia === "SEMANAL"
      ? { frequencia: "SEMANAL", diaDaSemana: r.diaDaSemana, ajuste: r.ajuste }
      : r.diaDoMes === "ULT"
        ? { frequencia: "MENSAL", regra: "ULTIMO_DIA_UTIL" }
        : r.diaDoMes.startsWith("U")
          ? { frequencia: "MENSAL", regra: "DIA_UTIL", dia: Number(r.diaDoMes.slice(1)) }
          : { frequencia: "MENSAL", regra: "DIA_DO_MES", dia: Number(r.diaDoMes.slice(1)), ajuste: r.ajuste };
  const lida = lerRegraDaData(bruta);
  return lida.ok ? lida.dados : null;
}

function rascunhoDaSugestao(s: SugestaoDeGatilho, pessoas: Props["pessoas"]): Rascunho {
  const base: Rascunho = {
    ...RASCUNHO_VAZIO,
    tipo: "DATA",
    titulo: s.titulo,
    responsavelId: s.responsavelId && pessoas.some((p) => p.id === s.responsavelId) ? s.responsavelId : "",
  };
  if (s.regra.frequencia === "SEMANAL") return { ...base, frequencia: "SEMANAL", diaDaSemana: s.regra.diaDaSemana, ajuste: s.regra.ajuste };
  if (s.regra.regra === "DIA_DO_MES") return { ...base, diaDoMes: `D${s.regra.dia}`, ajuste: s.regra.ajuste };
  if (s.regra.regra === "DIA_UTIL") return { ...base, diaDoMes: `U${s.regra.dia}` };
  return { ...base, diaDoMes: "ULT" };
}

/**
 * Os gatilhos de um quadro (02/12/2026, funcionalidade-955; refeito em
 * 06/12/2026, MEL-1137, alternativa A da Abertura automática, com a observação
 * do Kauan).
 *
 * - "A Ceci sugere" vem recolhido: um bloco fechado, com quantas sugestões há
 *   na linha; aberto, cada sugestão tem "Criar gatilho", que preenche o
 *   formulário. Não há campo de conversa aqui: "Conversar com a Ceci" abre o
 *   chat do canto inferior direito.
 * - Os gatilhos na largura toda, cada um com o liga/desliga e o ⋯ (Excluir).
 * - "Novo gatilho" abre o formulário dentro da seção (era um painel de 300px),
 *   com "Quando algo acontece" (o evento de um módulo) ou "Numa data" (todo
 *   mês ou toda semana), e as próximas datas antes de gravar.
 */
export function GatilhosDoQuadro({
  gatilhos,
  gatilhoDosProcessos = null,
  colunas,
  pessoas,
  modelos,
  feriados,
  hoje,
  sugestoes,
  temChatDaCeci,
  nomeDoQuadro,
  coordena,
  criar,
  alternar,
  excluir,
}: Props) {
  const toast = useToast();
  const { dialog, requestConfirm } = useConfirm();
  const [pendente, startTransition] = useTransition();
  const [aberto, setAberto] = useState(false);
  const [r, setR] = useState<Rascunho>(RASCUNHO_VAZIO);
  const id = useId();
  const modulos = [...new Set(EVENTOS_DOS_GATILHOS.map((e) => e.modulo))];
  const conjuntoDeFeriados = useMemo(() => new Set(feriados), [feriados]);
  const regra = r.tipo === "DATA" ? regraDoRascunho(r) : null;
  const proximas = regra ? proximasDatas(regra, hoje, conjuntoDeFeriados) : [];
  const usaAjuste = r.frequencia === "SEMANAL" || r.diaDoMes.startsWith("D");

  const mudar = (parte: Partial<Rascunho>) => setR((atual) => ({ ...atual, ...parte }));

  function rodar(acao: () => Promise<Resultado>, sucesso: string, depois?: () => void) {
    startTransition(async () => {
      try {
        const res = await acao();
        if ("error" in res) toast.error(res.error);
        else {
          toast.success(sucesso);
          depois?.();
        }
      } catch {
        toast.error("Não deu para falar com o servidor. Nada mudou.");
      }
    });
  }

  function adicionar() {
    const comum = { stageId: r.stageId || null, responsavelId: r.responsavelId || null };
    const entrada =
      r.tipo === "EVENTO"
        ? { tipo: "EVENTO", evento: r.evento, ...comum }
        : { tipo: "DATA", regra: regraDoRascunho(r), titulo: r.titulo, modeloId: r.modeloId || null, ...comum };
    rodar(() => criar(entrada), "Gatilho adicionado.", () => {
      setR(RASCUNHO_VAZIO);
      setAberto(false);
    });
  }

  function usarSugestao(s: SugestaoDeGatilho) {
    setR(rascunhoDaSugestao(s, pessoas));
    setAberto(true);
    // O formulário abre embaixo da lista: leva a pessoa até ele.
    requestAnimationFrame(() => document.getElementById(`${id}novo`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  }

  return (
    <div className="flex flex-col gap-2">
      {coordena && (sugestoes.length > 0 || temChatDaCeci) && (
        <BlocoRecolhivel
          className="bg-surface"
          titulo={
            <span className="inline-flex items-center gap-1.5">
              <Sparkles size={14} aria-hidden className="text-brand" /> A {NOME_DA_ASSISTENTE} sugere
            </span>
          }
          resumo={sugestoes.length === 0 ? "Nenhuma sugestão agora" : sugestoes.length === 1 ? "1 sugestão" : `${sugestoes.length} sugestões`}
        >
          <div className="flex flex-col gap-3">
            {sugestoes.length > 0 && (
              <ul className="flex flex-col divide-y divide-border">
                {sugestoes.map((s) => (
                  <li key={`${s.nome}-${s.titulo}`} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 py-2">
                    <p className="min-w-0 flex-1 text-fs-3 text-fg">
                      <span className="font-semibold">{s.nome}:</span> <span className="text-fg-secondary">{s.porque}</span>
                    </p>
                    <Button type="button" variant="secondary" size="xs" onClick={() => usarSugestao(s)}>
                      Criar gatilho
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-fs-2 text-fg-muted">
                {sugestoes.length > 0
                  ? "Pelas tarefas que o quadro abre à mão nos últimos meses."
                  : "Quando o quadro abrir à mão a mesma tarefa todo mês ou toda semana, ela aparece aqui."}
              </p>
              {temChatDaCeci && (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  aria-haspopup="dialog"
                  onClick={() => pedirParaAbrirCeci({ assunto: `a abertura automática do quadro ${nomeDoQuadro}` })}
                >
                  <Sparkles size={12} aria-hidden className="text-brand" /> Conversar com a {NOME_DA_ASSISTENTE}
                </Button>
              )}
            </div>
          </div>
        </BlocoRecolhivel>
      )}

      {gatilhoDosProcessos && (
        <div className="flex items-center gap-3 rounded-md border border-border bg-surface px-3.5 py-3">
          <span aria-hidden className="grid size-8 flex-shrink-0 place-items-center rounded-md bg-brand-subtle text-brand">
            <Briefcase size={16} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-fs-3 font-semibold text-fg">Processos · Processo aberto</p>
            <p className="truncate text-fs-2 text-fg-muted">Coluna da situação do processo · o responsável do processo</p>
          </div>
          <Selo tom={gatilhoDosProcessos.ligado ? "sucesso" : "neutro"}>{gatilhoDosProcessos.ligado ? "Ligado" : "Desligado"}</Selo>
          <a href="#processos-societarios" className="text-fs-2 font-medium text-brand hover:underline">
            Configurar
          </a>
        </div>
      )}
      {gatilhos.length === 0 && !gatilhoDosProcessos && <VazioDeSecao>Nenhum gatilho neste quadro ainda.</VazioDeSecao>}
      {gatilhos.map((g) => {
        const Icone = g.porData ? CalendarClock : (ICONE[g.modulo] ?? Zap);
        const titulo = g.porData ? `${g.porData.quando} · ${g.porData.titulo}` : `${g.modulo} · ${g.rotulo}`;
        const linha = [g.porData?.ajuste, resumoDoGatilho(g.coluna, g.responsavel), g.disparos === 1 ? "1 tarefa aberta" : `${g.disparos} tarefas abertas`]
          .filter(Boolean)
          .join(" · ");
        return (
          <div key={g.id} className="flex items-center gap-3 rounded-md border border-border bg-surface px-3.5 py-3">
            <span aria-hidden className="grid size-8 flex-shrink-0 place-items-center rounded-md bg-brand-subtle text-brand">
              <Icone size={16} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-fs-3 font-semibold text-fg" title={titulo}>
                {titulo}
              </p>
              <p className="truncate text-fs-2 text-fg-muted">{linha}</p>
            </div>
            <Switch
              checked={g.ativo}
              disabled={!coordena || pendente}
              aria-label={`${titulo}: ${g.ativo ? "ligado" : "desligado"}`}
              onCheckedChange={(ligado) => rodar(() => alternar(g.id, ligado), ligado ? "Gatilho ligado: vale a partir de agora." : "Gatilho desligado. As tarefas já abertas ficam.")}
            />
            {coordena && (
              <MenuDeMaisAcoes rotulo={`Mais ações do gatilho ${titulo}`}>
                {({ close }) => (
                  <ItemDoMenu
                    icone={<Trash2 />}
                    danger
                    onClick={() => {
                      close();
                      requestConfirm(
                        {
                          title: `Excluir o gatilho "${titulo}"?`,
                          description: "Ele para de abrir tarefas. As que já abriu ficam no quadro.",
                          destructive: true,
                          confirmLabel: "Excluir",
                        },
                        async () => rodar(() => excluir(g.id), "Gatilho excluído."),
                      );
                    }}
                  >
                    Excluir
                  </ItemDoMenu>
                )}
              </MenuDeMaisAcoes>
            )}
          </div>
        );
      })}

      {coordena && !aberto && (
        <div>
          <Button type="button" variant="secondary" size="sm" onClick={() => setAberto(true)}>
            <Plus size={14} aria-hidden /> Novo gatilho
          </Button>
        </div>
      )}

      {coordena && aberto && (
        <section id={`${id}novo`} aria-label="Novo gatilho" className="flex flex-col gap-4 rounded-md border border-brand/40 bg-surface p-4 shadow-[var(--c41-shadow-sm)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-fs-4 font-semibold text-fg">Novo gatilho</h3>
            <SegmentedControl
              label="Quando o gatilho abre a tarefa"
              active={r.tipo}
              onChange={(tipo) => mudar({ tipo })}
              items={[
                { key: "EVENTO", label: "Quando algo acontece", icon: <Zap size={14} aria-hidden /> },
                { key: "DATA", label: "Numa data", icon: <CalendarClock size={14} aria-hidden /> },
              ]}
            />
          </div>

          {r.tipo === "EVENTO" ? (
            <CampoForm label="Evento" htmlFor={`${id}evento`} helper={EVENTOS_DOS_GATILHOS.find((e) => e.codigo === r.evento)?.exemplo}>
              <Select id={`${id}evento`} value={r.evento} onChange={(e) => mudar({ evento: e.target.value })}>
                {modulos.map((m) => (
                  <optgroup key={m} label={m}>
                    {EVENTOS_DOS_GATILHOS.filter((e) => e.modulo === m).map((e) => (
                      <option key={e.codigo} value={e.codigo}>
                        {e.rotulo}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </Select>
            </CampoForm>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <CampoForm label="Repete" htmlFor={`${id}repete`}>
                  <Select id={`${id}repete`} value={r.frequencia} onChange={(e) => mudar({ frequencia: e.target.value === "SEMANAL" ? "SEMANAL" : "MENSAL" })}>
                    <option value="MENSAL">Todo mês</option>
                    <option value="SEMANAL">Toda semana</option>
                  </Select>
                </CampoForm>
                {r.frequencia === "MENSAL" ? (
                  <CampoForm label="No dia" htmlFor={`${id}dia`}>
                    <Select id={`${id}dia`} value={r.diaDoMes} onChange={(e) => mudar({ diaDoMes: e.target.value })}>
                      <optgroup label="Dia do mês">
                        {Array.from({ length: 31 }, (_, i) => (
                          <option key={i} value={`D${i + 1}`}>
                            Dia {i + 1}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Dia útil">
                        {Array.from({ length: MAIOR_DIA_UTIL }, (_, i) => (
                          <option key={i} value={`U${i + 1}`}>
                            {i + 1}º dia útil
                          </option>
                        ))}
                        <option value="ULT">Último dia útil</option>
                      </optgroup>
                    </Select>
                  </CampoForm>
                ) : (
                  <CampoForm label="No dia" htmlFor={`${id}dia`}>
                    <Select id={`${id}dia`} value={String(r.diaDaSemana)} onChange={(e) => mudar({ diaDaSemana: Number(e.target.value) })}>
                      {NOMES_DOS_DIAS.map((n, i) => (
                        <option key={n} value={i}>
                          {n.charAt(0).toUpperCase() + n.slice(1)}
                        </option>
                      ))}
                    </Select>
                  </CampoForm>
                )}
                <CampoForm label="Fim de semana ou feriado" htmlFor={`${id}ajuste`} travado={usaAjuste ? undefined : "O dia útil já cai em dia útil."}>
                  <Select id={`${id}ajuste`} value={usaAjuste ? r.ajuste : "ADIA"} disabled={!usaAjuste} onChange={(e) => mudar({ ajuste: e.target.value as AjusteDoDia })}>
                    {(Object.keys(ROTULO_DO_AJUSTE) as AjusteDoDia[]).map((a) => (
                      <option key={a} value={a}>
                        {ROTULO_DO_AJUSTE[a]}
                      </option>
                    ))}
                  </Select>
                </CampoForm>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <CampoForm
                  label="Título da tarefa"
                  htmlFor={`${id}titulo`}
                  required
                  helper="“{mês}” vira 12/2026 e “{data}”, 10/12/2026."
                  className="sm:col-span-2"
                >
                  <Input id={`${id}titulo`} value={r.titulo} maxLength={200} placeholder="Conciliação bancária — {mês}" onChange={(e) => mudar({ titulo: e.target.value })} />
                </CampoForm>
                <CampoForm label="Modelo de tarefa" htmlFor={`${id}modelo`} helper={modelos.length === 0 ? "O setor ainda não salvou modelo: salve um na Nova tarefa." : undefined}>
                  <Select id={`${id}modelo`} value={r.modeloId} disabled={modelos.length === 0} onChange={(e) => mudar({ modeloId: e.target.value })}>
                    <option value="">Sem modelo</option>
                    {modelos.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.nome}
                      </option>
                    ))}
                  </Select>
                </CampoForm>
              </div>
            </>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <CampoForm label="Coluna" htmlFor={`${id}coluna`}>
              <Select id={`${id}coluna`} value={r.stageId} onChange={(e) => mudar({ stageId: e.target.value })}>
                <option value="">A primeira ({colunas[0]?.name ?? "—"})</option>
                {colunas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </CampoForm>
            <CampoForm label="Responsável" htmlFor={`${id}responsavel`}>
              <Select id={`${id}responsavel`} value={r.responsavelId} onChange={(e) => mudar({ responsavelId: e.target.value })}>
                <option value="">Sem responsável</option>
                {pessoas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </CampoForm>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-fs-2 text-fg-muted" aria-live="polite">
              {r.tipo === "EVENTO"
                ? "Vale para o que acontecer a partir de agora, uma tarefa por evento."
                : proximas.length > 0
                  ? `Próximas: ${proximas.map(dataCurta).join(", ")}. Uma tarefa por data, com a data como prazo.`
                  : "Escolha quando repete."}
            </p>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setR(RASCUNHO_VAZIO);
                  setAberto(false);
                }}
              >
                Cancelar
              </Button>
              <Button type="button" variant="primary" size="sm" disabled={pendente || (r.tipo === "DATA" && (!regra || !r.titulo.trim()))} onClick={adicionar}>
                Adicionar
              </Button>
            </div>
          </div>
        </section>
      )}
      {dialog}
    </div>
  );
}

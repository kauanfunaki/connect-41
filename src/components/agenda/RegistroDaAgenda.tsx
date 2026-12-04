"use client";

import { createContext, useActionState, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Building2, CalendarDays, Lock, Users } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { FormFooter } from "@/components/ui/FormFooter";
import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { Select } from "@/components/ui/Select";
import { Checkbox } from "@/components/ui/Checkbox";
import { CampoData } from "@/components/ui/CampoData";
import { CampoDataHora } from "@/components/ui/CampoDataHora";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { useConfirm } from "@/components/ui/useConfirm";
import { SearchableSelect } from "@/components/shared/SearchableSelect";
import { opcoesDeEmpresa, type EmpresaParaEscolher } from "@/lib/empresas/opcoesDoSeletor";
import { diaDaListaLabel } from "@/lib/agenda";
import type { Slot } from "@/lib/agendaExpediente";
import {
  ANOTACAO_MAX,
  TITULO_MAX,
  dataHoraLocal,
  diaDoRegistro,
  horarioDoRegistro,
  quemDoRegistro,
  type RegistroDaAgenda,
  type VisibilidadeDoRegistro,
} from "@/lib/agendaRegistros";
import type { RegistroState } from "@/app/(app)/agenda/registros-actions";

// O registro da Agenda (04/12/2026, FUN-1039, alternativa A escolhida pelo
// Kauan): a janela "Novo registro", a de quem só olha o registro de outra
// pessoa, e o caminho para as visões (grade, mês, lista) abrirem a janela ao
// clicar no registro. Regras em src/lib/agendaRegistros.ts.

export type SetorDoRegistro = { code: string; rotulo: string };

/** O que a Agenda passa para criar, mudar e apagar registros. */
export type AcoesDosRegistros = {
  /** Quem age no Connect: a Diretoria (só leitura) não registra. */
  podeRegistrar: boolean;
  /** Os setores para os quais a pessoa marca registro público. */
  setores: SetorDoRegistro[];
  /** O setor marcado ao abrir: o ativo, se a pessoa registra nele. */
  setorPadrao: string | null;
  criar: (prev: RegistroState, form: FormData) => Promise<RegistroState>;
  editar: (prev: RegistroState, form: FormData) => Promise<RegistroState>;
  excluir: (id: string) => Promise<RegistroState>;
};

// ─── Abrir o registro de dentro das visões ──────────────────────────────────

const ContextoDoRegistro = createContext<((r: RegistroDaAgenda) => void) | null>(null);

/** Na Agenda, as visões abrem a janela do registro; fora dela (o Meu dia), o registro é link para o dia. */
export const ProvedorDoRegistro = ContextoDoRegistro.Provider;

export function useAbrirRegistro(): ((r: RegistroDaAgenda) => void) | null {
  return useContext(ContextoDoRegistro);
}

/** O fundo do registro: o público na cor do setor; o privado listrado, em cinza. */
export function estiloDoRegistro(r: Pick<RegistroDaAgenda, "visibilidade">, corDoSetor: string | undefined): React.CSSProperties {
  if (r.visibilidade === "privado") {
    return {
      borderLeftColor: "var(--c41-fg-muted)",
      borderLeftStyle: "dashed",
      background: "repeating-linear-gradient(135deg, var(--c41-surface-hover) 0 6px, var(--c41-surface) 6px 12px)",
    };
  }
  const cor = corDoSetor ?? "var(--c41-sector-gestao)";
  return { borderLeftColor: cor, background: `color-mix(in srgb, ${cor} 14%, transparent)` };
}

/** O ícone do registro: pessoas no público, cadeado no privado. */
export function IconeDoRegistro({ registro, size = 11 }: { registro: Pick<RegistroDaAgenda, "visibilidade">; size?: number }) {
  return registro.visibilidade === "privado" ? <Lock size={size} aria-hidden /> : <Users size={size} aria-hidden />;
}

// ─── Novo registro / editar ─────────────────────────────────────────────────

type CompanyOption = EmpresaParaEscolher & { name: string };

type PropsDaJanela = {
  acoes: AcoesDosRegistros;
  companies: CompanyOption[];
  /** Editar: o registro (de quem está olhando). Sem ele, é um novo. */
  registro?: RegistroDaAgenda;
  /** Novo: o horário sugerido ("AAAA-MM-DDTHH:mm"). */
  slot?: Slot;
  onClose: () => void;
};

/**
 * A janela "Novo registro" (desenho A): Título, Início e Fim lado a lado (ou o
 * dia, no "Dia inteiro"), Empresa, Quem vê — "Público para o setor" ou
 * "Privado", com o setor ao lado só no público — e Anotação. A mesma janela
 * edita o registro de quem criou, com o "Excluir" no rodapé.
 */
export function JanelaDoRegistro({ acoes, companies, registro, slot, onClose }: PropsDaJanela) {
  const editando = !!registro;
  const [state, formAction, isPending] = useActionState(editando ? acoes.editar : acoes.criar, null);
  const wasPending = useRef(false);
  const { dialog: confirmDialog, requestConfirm } = useConfirm();

  const inicioPadrao = registro ? dataHoraLocal(registro.inicio) : (slot?.start ?? "");
  const fimPadrao = registro?.fim ? dataHoraLocal(registro.fim) : (slot?.end ?? "");
  const [diaInteiro, setDiaInteiro] = useState(registro?.diaInteiro ?? false);
  // Guardados aqui para o "Dia inteiro" ir e voltar sem perder o horário.
  const [inicio, setInicio] = useState(inicioPadrao);
  const [fim, setFim] = useState(fimPadrao);
  const semSetor = acoes.setores.length === 0;
  const [visibilidade, setVisibilidade] = useState<VisibilidadeDoRegistro>(registro?.visibilidade ?? (semSetor ? "privado" : "setor"));
  const [setor, setSetor] = useState(registro?.sectorCode ?? acoes.setorPadrao ?? acoes.setores[0]?.code ?? "");
  const rotuloDoSetor = acoes.setores.find((s) => s.code === setor)?.rotulo ?? "setor";

  useEffect(() => {
    if (wasPending.current && !isPending && !state?.error) onClose();
    wasPending.current = isPending;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPending, state]);

  // Fechar (Esc, clique fora, "X") espera o envio terminar.
  const handleClose = useCallback(() => {
    if (!isPending) onClose();
  }, [isPending, onClose]);

  const dia = (inicio || inicioPadrao).slice(0, 10);

  return (
    <Modal open onClose={handleClose} title={editando ? "Editar registro" : "Novo registro"} maxWidth="max-w-xl">
      <form action={formAction} className="space-y-3">
        {registro && <input type="hidden" name="registroId" value={registro.id} />}
        <input type="hidden" name="visibilidade" value={visibilidade} />

        <CampoForm label="Título" htmlFor="registro-titulo" required>
          <Input id="registro-titulo" name="titulo" required maxLength={TITULO_MAX} defaultValue={registro?.titulo} placeholder="Ex: Visita ao cliente" />
        </CampoForm>

        {diaInteiro ? (
          <CampoForm label="Dia" htmlFor="registro-dia" required>
            <CampoData id="registro-dia" name="dia" required defaultValue={dia} />
          </CampoForm>
        ) : (
          // Início e Fim dividem a linha por igual (pedido do Kauan para os formulários desta rodada).
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <CampoForm label="Início" htmlFor="registro-inicio" required>
              <CampoDataHora id="registro-inicio" name="inicio" required defaultValue={inicio} onChange={setInicio} />
            </CampoForm>
            <CampoForm label="Fim" htmlFor="registro-fim" required>
              <CampoDataHora id="registro-fim" name="fim" required defaultValue={fim} onChange={setFim} />
            </CampoForm>
          </div>
        )}
        <Checkbox
          id="registro-dia-inteiro"
          name="diaInteiro"
          label="Dia inteiro"
          checked={diaInteiro}
          onChange={(e) => setDiaInteiro(e.target.checked)}
        />

        <CampoForm label="Empresa" htmlFor="registro-empresa">
          <SearchableSelect
            id="registro-empresa"
            name="companyId"
            options={opcoesDeEmpresa(companies)}
            defaultValue={registro?.empresa?.id ?? ""}
            avatar
            lembrarRecentes="empresas"
            vazioLabel="Nenhuma"
            placeholder="Buscar empresa…"
          />
        </CampoForm>

        <div className="flex flex-col gap-1.5 min-w-0">
          <span id="registro-quem-ve" className="text-label font-medium leading-5 text-fg">
            Quem vê
          </span>
          {/* Os dois botões dividem a largura, e o setor fica ao lado só no público. */}
          <div className={`grid gap-2 ${visibilidade === "setor" ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"}`}>
            <SegmentedControl
              label="Quem vê"
              tone="brand"
              active={visibilidade}
              onChange={setVisibilidade}
              className="w-full [&>button]:h-9 [&>button]:flex-1 [&>button]:justify-center"
              items={[
                {
                  key: "setor",
                  label: "Público para o setor",
                  disabled: semSetor,
                  title: semSetor ? "Você não tem setor para registrar em público." : undefined,
                },
                { key: "privado", label: "Privado" },
              ]}
            />
            {visibilidade === "setor" && (
              <Select aria-label="Setor que vê o registro" name="setor" value={setor} onChange={(e) => setSetor(e.target.value)} required>
                {acoes.setores.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.rotulo}
                  </option>
                ))}
              </Select>
            )}
          </div>
          <p className="text-helper text-fg-muted">
            {visibilidade === "setor" ? `Todo o ${rotuloDoSetor} vê na agenda. Só você muda ou apaga.` : "Só você vê na agenda."}
          </p>
        </div>

        <CampoForm label="Anotação" htmlFor="registro-anotacao">
          <Textarea id="registro-anotacao" name="anotacao" rows={3} maxLength={ANOTACAO_MAX} defaultValue={registro?.anotacao ?? ""} />
        </CampoForm>

        <FormFooter
          pending={isPending}
          submitLabel={editando ? "Salvar" : "Registrar"}
          pendingLabel={editando ? "Salvando…" : "Registrando…"}
          onCancel={onClose}
          erro={state?.error}
          secundaria={
            registro
              ? {
                  rotulo: "Excluir",
                  variant: "danger",
                  onClick: () =>
                    requestConfirm(
                      {
                        title: "Excluir este registro?",
                        description: registro.visibilidade === "setor" ? "Ele sai da agenda de todo o setor." : undefined,
                        destructive: true,
                        confirmLabel: "Excluir",
                      },
                      async () => {
                        const r = await acoes.excluir(registro.id);
                        if (!r) onClose();
                        return r;
                      },
                    ),
                }
              : undefined
          }
        />
      </form>
      {confirmDialog}
    </Modal>
  );
}

// ─── O registro de outra pessoa ─────────────────────────────────────────────

/** O registro público de outra pessoa: só para ler — quem criou é quem muda. */
export function DetalheDoRegistro({ registro, rotuloDoSetor, onClose }: { registro: RegistroDaAgenda; rotuloDoSetor?: string; onClose: () => void }) {
  return (
    <Modal open onClose={onClose} title={registro.titulo} maxWidth="max-w-md">
      <div className="space-y-2.5 text-fs-2 text-fg-secondary">
        <p className="flex items-center gap-2">
          <CalendarDays size={13} className="flex-shrink-0 text-fg-muted" aria-hidden />
          <span>
            {diaDaListaLabel(diaDoRegistro(registro))} · <span className="tnum">{horarioDoRegistro(registro)}</span>
          </span>
        </p>
        <p className="flex items-center gap-2">
          <span className="flex-shrink-0 text-fg-muted">
            <IconeDoRegistro registro={registro} size={13} />
          </span>
          <span>{quemDoRegistro(registro, rotuloDoSetor)}</span>
        </p>
        {registro.empresa && (
          <p className="flex items-center gap-2">
            <Building2 size={13} className="flex-shrink-0 text-fg-muted" aria-hidden />
            <span className="text-fg">{registro.empresa.nome}</span>
          </p>
        )}
        {registro.anotacao && <p className="whitespace-pre-wrap break-words text-body text-fg">{registro.anotacao}</p>}
        <p className="text-helper text-fg-muted">Só quem registrou muda ou apaga.</p>
      </div>
    </Modal>
  );
}

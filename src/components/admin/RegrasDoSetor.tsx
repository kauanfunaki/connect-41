"use client";

import { useState, useTransition } from "react";
import { ArrowRight, Lock, Pencil, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Modal } from "@/components/ui/Modal";
import { CampoForm } from "@/components/ui/CampoForm";
import { Select } from "@/components/ui/Select";
import { FormFooter } from "@/components/ui/FormFooter";
import { Selo } from "@/components/ui/Selo";
import { Switch } from "@/components/ui/Switch";
import { Aviso } from "@/components/ui/Aviso";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { useToast } from "@/components/ui/Toast";
import { ModuleIcon } from "@/components/shared/ModuleIcon";
import { ROTULO_DA_TELA_QUE_TROCA, TELAS_QUE_TROCAM, type TelaQueTroca } from "@/lib/setores/regrasDoSetor";
import type { ActionState } from "@/lib/actionState";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

export type TrocaNaTela = { tela: TelaQueTroca; modulo: string; rotuloDoModulo: string; padrao: boolean };

type Props = {
  /** O nome do setor, para o texto. */
  setor: string;
  trocas: TrocaNaTela[];
  /** As telas do setor que podem abrir no lugar de uma do Geral: as ligadas dele. */
  modulos: { code: string; label: string }[];
  /** O setor tem escolha gravada (há o que voltar ao padrão). */
  personalizado: boolean;
  /** As telas deste setor seguem a empresa em foco (`setoresDoFoco`). */
  focoDisponivel: boolean;
  focoLigado: boolean;
  /** Administrador e Super Admin, fora da assinatura em somente leitura. */
  podeEditar: boolean;
  definirTroca: (tela: TelaQueTroca, modulo: string | null) => Promise<ActionState>;
  voltarAoPadrao: () => Promise<ActionState>;
  alternarFoco: (ligado: boolean) => Promise<ActionState>;
};

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/**
 * Regras do setor (04/12/2026, MEL-1063, escolha A do ponto 23): tudo o que
 * deixa o menu do setor diferente do padrão, num bloco só, no setor. As trocas
 * de tela ("no lugar de") — antes fixas no código — e a chave "Trabalhar numa
 * empresa por vez", que saiu do Editar setor para ficar à vista. As trocas que
 * o Connect já fazia aparecem com o selo "Padrão do Connect" até alguém mudar.
 *
 * Recolhível e fechado ao abrir o setor, como os outros blocos; o resumo diz o
 * que vale na linha.
 */
export function RegrasDoSetor({ setor, trocas, modulos, personalizado, focoDisponivel, focoLigado, podeEditar, definirTroca, voltarAoPadrao, alternarFoco }: Props) {
  const toast = useToast();
  const [isPending, startTransition] = useTransition();
  const [janela, setJanela] = useState<{ tela: TelaQueTroca | null } | null>(null);
  const [foco, setFoco] = useState(focoDisponivel && focoLigado);
  const livres = TELAS_QUE_TROCAM.filter((t) => !trocas.some((x) => x.tela === t));

  const resumo = [trocas.length ? plural(trocas.length, "troca", "trocas") : "Sem trocas", ...(foco ? ["uma empresa por vez"] : [])].join(" · ");

  function tirar(troca: TrocaNaTela) {
    startTransition(async () => {
      const r = await definirTroca(troca.tela, null);
      if (r?.error) return void toast.error(r.error);
      toast.success(`${ROTULO_DA_TELA_QUE_TROCA[troca.tela]} volta a abrir a tela de sempre em ${setor}.`);
    });
  }

  function padrao() {
    startTransition(async () => {
      const r = await voltarAoPadrao();
      if (r?.error) return void toast.error(r.error);
      toast.success(`As trocas de ${setor} voltaram ao padrão do Connect.`);
    });
  }

  function trocarFoco(ligado: boolean) {
    setFoco(ligado);
    startTransition(async () => {
      const r = await alternarFoco(ligado);
      if (r?.error) {
        setFoco(!ligado);
        return void toast.error(r.error);
      }
      toast.success(ligado ? `${setor} trabalha numa empresa por vez.` : `${setor} vê todas as empresas juntas.`);
    });
  }

  return (
    <section aria-label="Regras do setor">
      <BlocoRecolhivel
        titulo={<span className="text-card-title">Regras do setor</span>}
        resumo={resumo}
        className="bg-surface shadow-xs"
        classeDoConteudo="space-y-4 px-4 pb-4"
      >
        {!podeEditar && <Aviso tom="atencao">Só o Administrador ou o Super Admin muda as regras do setor.</Aviso>}

        <div className="space-y-2">
          <p className="c41-rotulo">Telas no lugar de outras</p>
          {trocas.length === 0 ? (
            <VazioDeSecao>Nenhuma troca: o Geral de {setor} abre as telas de sempre.</VazioDeSecao>
          ) : (
            <ul className="border border-border rounded-lg divide-y divide-border overflow-hidden">
              {trocas.map((t) => (
                <li key={t.tela} className="flex flex-wrap items-center gap-x-3 gap-y-2 bg-surface px-4 py-2.5">
                  <span className="text-helper text-fg-muted">No lugar de</span>
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-2 px-2 py-1 text-ui font-medium text-fg">
                    {ROTULO_DA_TELA_QUE_TROCA[t.tela]}
                    <span className="font-normal text-fg-muted">· Geral</span>
                  </span>
                  <ArrowRight size={14} className="text-fg-muted" aria-label="abre" />
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-2 px-2 py-1 text-ui font-medium text-fg">
                    <ModuleIcon code={t.modulo} size={14} />
                    {t.rotuloDoModulo}
                    <span className="font-normal text-fg-muted">· {setor}</span>
                  </span>
                  <span className="flex-1" />
                  {t.padrao && (
                    <Selo tom="neutro" icone={<Lock />} dica="A troca que o Connect já fazia. Mude ou tire, se o setor trabalhar diferente.">
                      Padrão do Connect
                    </Selo>
                  )}
                  {podeEditar && (
                    <span className="flex items-center gap-1">
                      <IconButton size="sm" title={`Mudar a tela no lugar de ${ROTULO_DA_TELA_QUE_TROCA[t.tela]}`} onClick={() => setJanela({ tela: t.tela })} disabled={isPending}>
                        <Pencil size={14} />
                      </IconButton>
                      <IconButton size="sm" title={`Tirar a troca de ${ROTULO_DA_TELA_QUE_TROCA[t.tela]}`} onClick={() => tirar(t)} disabled={isPending}>
                        <X size={14} />
                      </IconButton>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
          {podeEditar && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              {personalizado ? (
                <Button variant="ghost" size="sm" onClick={padrao} disabled={isPending}>
                  Voltar ao padrão do Connect
                </Button>
              ) : (
                <span />
              )}
              <Button variant="secondary" size="sm" onClick={() => setJanela({ tela: null })} disabled={isPending || livres.length === 0 || modulos.length === 0}>
                <Plus size={14} /> Nova troca
              </Button>
            </div>
          )}
        </div>

        <div className="space-y-2">
          <p className="c41-rotulo">Empresa em que trabalha</p>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-border bg-surface px-4 py-2.5">
            <div className="min-w-0">
              <p className="text-fs-3 font-medium text-fg">Trabalhar numa empresa por vez</p>
              {!focoDisponivel && <p className="text-helper text-fg-muted">As telas deste setor não mostram uma empresa por vez.</p>}
            </div>
            <Switch
              checked={foco}
              onCheckedChange={trocarFoco}
              disabled={!podeEditar || !focoDisponivel || isPending}
              rotulo={foco ? "Ligado" : "Desligado"}
              aria-label={`${setor} trabalha numa empresa por vez`}
              className="w-28 shrink-0"
            />
          </div>
        </div>
      </BlocoRecolhivel>

      <Modal
        open={janela !== null}
        onClose={() => setJanela(null)}
        title={janela?.tela ? `Mudar a troca de ${ROTULO_DA_TELA_QUE_TROCA[janela.tela]}` : `Nova troca no menu de ${setor}`}
      >
        {janela && (
          <JanelaDaTroca
            key={janela.tela ?? "nova"}
            tela={janela.tela}
            livres={livres}
            modulos={modulos}
            atual={trocas.find((t) => t.tela === janela.tela)?.modulo ?? null}
            fechar={() => setJanela(null)}
            salvar={async (tela, modulo) => {
              const r = await definirTroca(tela, modulo);
              if (!r?.error) toast.success(`${ROTULO_DA_TELA_QUE_TROCA[tela]} abre ${modulos.find((m) => m.code === modulo)?.label ?? "a tela"} em ${setor}.`);
              return r;
            }}
          />
        )}
      </Modal>
    </section>
  );
}

function JanelaDaTroca({
  tela,
  livres,
  modulos,
  atual,
  fechar,
  salvar,
}: {
  tela: TelaQueTroca | null;
  livres: readonly TelaQueTroca[];
  modulos: { code: string; label: string }[];
  atual: string | null;
  fechar: () => void;
  salvar: (tela: TelaQueTroca, modulo: string) => Promise<ActionState>;
}) {
  const opcoesDeTela = tela ? [tela] : livres;
  const [qual, setQual] = useState<TelaQueTroca>(opcoesDeTela[0]!);
  const [modulo, setModulo] = useState(atual ?? modulos[0]?.code ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const r = await salvar(qual, modulo);
          if (r?.error) return void setErro(r.error);
          fechar();
        });
      }}
    >
      <CampoForm label="Tela do Geral" htmlFor="troca-tela">
        <Select id="troca-tela" value={qual} onChange={(e) => setQual(e.target.value as TelaQueTroca)} disabled={!!tela}>
          {opcoesDeTela.map((t) => (
            <option key={t} value={t}>
              {ROTULO_DA_TELA_QUE_TROCA[t]}
            </option>
          ))}
        </Select>
      </CampoForm>
      <CampoForm label="Abre no lugar dela" htmlFor="troca-modulo" dica="Só as telas ligadas deste setor.">
        <Select id="troca-modulo" value={modulo} onChange={(e) => setModulo(e.target.value)}>
          {modulos.map((m) => (
            <option key={m.code} value={m.code}>
              {m.label}
            </option>
          ))}
        </Select>
      </CampoForm>
      <FormFooter pending={isPending} submitLabel="Salvar troca" onCancel={fechar} erro={erro} submitDisabled={!modulo} />
    </form>
  );
}

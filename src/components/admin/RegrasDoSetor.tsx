"use client";

import { useState, useTransition } from "react";
import { ArrowLeftRight, ArrowRight, Building2, Crosshair, Lock, Pencil, Plus, RotateCcw, Users, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { IconButton } from "@/components/ui/IconButton";
import { Modal } from "@/components/ui/Modal";
import { AjudaDoCampo, CampoForm } from "@/components/ui/CampoForm";
import { Select } from "@/components/ui/Select";
import { FormFooter } from "@/components/ui/FormFooter";
import { Selo } from "@/components/ui/Selo";
import { Switch } from "@/components/ui/Switch";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Aviso } from "@/components/ui/Aviso";
import { useToast } from "@/components/ui/Toast";
import { ModuleIcon } from "@/components/shared/ModuleIcon";
import { CampoDeEmpresa } from "@/components/shared/CampoDeEmpresa";
import { opcoesDeEmpresa, type EmpresaParaEscolher } from "@/lib/empresas/opcoesDoSeletor";
import { ROTULO_DA_TELA_QUE_TROCA, TELAS_QUE_TROCAM, type TelaQueTroca } from "@/lib/setores/regrasDoSetor";
import { EXPLICACAO_DAS_EMPRESAS_DO_RH, ROTULO_DAS_EMPRESAS_DO_RH, type EmpresasDoRh } from "@/lib/setores/empresasDoRh";
import type { ActionState } from "@/lib/actionState";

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
  /** "Empresas que o setor vê no RH" (06/12/2026, MEL-1142). */
  empresasDoRh: EmpresasDoRh;
  /** As empresas marcadas como do escritório (valem para o escritório inteiro). */
  empresasDoEscritorio: { id: string; nome: string }[];
  /** As empresas ativas que ainda não são do escritório, para marcar. */
  empresasParaMarcar: (EmpresaParaEscolher & { nome: string })[];
  definirEmpresasDoRh: (escolha: EmpresasDoRh) => Promise<ActionState>;
  marcarEmpresa: (companyId: string, marcar: boolean) => Promise<ActionState>;
};

/** A ordem do desenho da escolha A do ponto 3: do mais recortado ao todo. */
const ORDEM_DAS_EMPRESAS_DO_RH: readonly EmpresasDoRh[] = ["ESCRITORIO", "CLIENTES", "TODAS"];

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/**
 * Regras do setor (04/12/2026, MEL-1063, escolha A do ponto 23): tudo o que
 * deixa o menu do setor diferente do padrão, num bloco só, no setor. As trocas
 * de tela ("no lugar de") — antes fixas no código — e a chave "Trabalhar numa
 * empresa por vez", que saiu do Editar setor para ficar à vista. As trocas que
 * o Connect já fazia aparecem com o selo "Padrão do Connect" até alguém mudar.
 *
 * Desde 07/12/2026 (escolha A do tema 12, MEL-1210) é a aba Regras do setor:
 * aberta, sem o recolhível, e com menos texto — uma linha curta por regra, com
 * o ícone, o título, o "?" com a explicação que antes ficava à vista e o
 * controle à direita (`LinhaDaRegra`). O resumo vai ao lado do título.
 */
export function RegrasDoSetor({
  setor,
  trocas,
  modulos,
  personalizado,
  focoDisponivel,
  focoLigado,
  podeEditar,
  definirTroca,
  voltarAoPadrao,
  alternarFoco,
  empresasDoRh,
  empresasDoEscritorio,
  empresasParaMarcar,
  definirEmpresasDoRh,
  marcarEmpresa,
}: Props) {
  const toast = useToast();
  const [isPending, startTransition] = useTransition();
  const [janela, setJanela] = useState<{ tela: TelaQueTroca | null } | null>(null);
  const [foco, setFoco] = useState(focoDisponivel && focoLigado);
  const [rh, setRh] = useState<EmpresasDoRh>(empresasDoRh);
  const [marcando, setMarcando] = useState(false);
  const livres = TELAS_QUE_TROCAM.filter((t) => !trocas.some((x) => x.tela === t));

  const resumo = [
    trocas.length ? plural(trocas.length, "troca", "trocas") : "Sem trocas",
    ...(foco ? ["uma empresa por vez"] : []),
    ...(rh !== "TODAS" ? [`RH: ${ROTULO_DAS_EMPRESAS_DO_RH[rh].toLowerCase()}`] : []),
  ].join(" · ");

  function trocarRh(escolha: EmpresasDoRh) {
    const antes = rh;
    setRh(escolha);
    startTransition(async () => {
      const r = await definirEmpresasDoRh(escolha);
      if (r?.error) {
        setRh(antes);
        return void toast.error(r.error);
      }
      toast.success(`${setor} ${EXPLICACAO_DAS_EMPRESAS_DO_RH[escolha]}.`);
    });
  }

  function desmarcar(empresa: { id: string; nome: string }) {
    startTransition(async () => {
      const r = await marcarEmpresa(empresa.id, false);
      if (r?.error) return void toast.error(r.error);
      toast.success(`${empresa.nome} deixou de ser empresa do escritório.`);
    });
  }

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
    <Card as="section" aria-labelledby="regras-do-setor" className="overflow-hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-4 pb-3">
        <h2 id="regras-do-setor" className="text-card-title font-semibold text-fg">
          Regras do setor
        </h2>
        <p className="text-fs-2 text-fg-muted">{resumo}</p>
      </div>
      {!podeEditar && (
        <div className="px-5 pb-3">
          <Aviso tom="atencao">Só o Administrador ou o Super Admin muda as regras do setor.</Aviso>
        </div>
      )}

      <div className="divide-y divide-border border-t border-border">
        <LinhaDaRegra
          icone={<ArrowLeftRight />}
          titulo="Telas no lugar de outras"
          dica={`Uma tela de ${setor} abre no lugar de uma do Geral, para quem é do setor.`}
          controle={
            podeEditar && (
              <>
                {personalizado && (
                  <Button variant="ghost" size="sm" onClick={padrao} disabled={isPending}>
                    <RotateCcw size={13} aria-hidden /> Padrão do Connect
                  </Button>
                )}
                <Button variant="secondary" size="sm" onClick={() => setJanela({ tela: null })} disabled={isPending || livres.length === 0 || modulos.length === 0}>
                  <Plus size={14} /> Nova troca
                </Button>
              </>
            )
          }
        >
          {trocas.length === 0 ? (
            <p className="text-helper text-fg-muted">Nenhuma: o Geral abre as telas de sempre.</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {trocas.map((t) => (
                <li key={t.tela} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-ui text-fg">
                  <span>{ROTULO_DA_TELA_QUE_TROCA[t.tela]}</span>
                  <ArrowRight size={14} className="text-fg-muted" aria-label="abre" />
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <ModuleIcon code={t.modulo} size={14} />
                    {t.rotuloDoModulo}
                  </span>
                  {t.padrao && (
                    <Selo tom="neutro" icone={<Lock />} dica="A troca que o Connect já fazia. Mude ou tire, se o setor trabalhar diferente.">
                      Padrão do Connect
                    </Selo>
                  )}
                  {podeEditar && (
                    <span className="flex items-center">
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
        </LinhaDaRegra>

        <LinhaDaRegra
          icone={<Users />}
          titulo="Empresas no RH"
          dica="Vale nas telas de empresa do DP 2 que o setor abre, como dono ou pelo “Também em”. Quem é de dois setores vê as empresas dos dois."
          controle={
            <SegmentedControl
              label={`Empresas que ${setor} vê no RH`}
              active={rh}
              tone="brand"
              items={ORDEM_DAS_EMPRESAS_DO_RH.map((e) => ({
                key: e,
                label: ROTULO_DAS_EMPRESAS_DO_RH[e],
                title: `${setor} ${EXPLICACAO_DAS_EMPRESAS_DO_RH[e]}.`,
                disabled: !podeEditar || isPending,
              }))}
              onChange={trocarRh}
            />
          }
        />

        <LinhaDaRegra
          icone={<Building2 />}
          titulo="Empresas do escritório"
          dica="A empresa do próprio escritório, e não uma cliente. A marca vale para o escritório inteiro, não só para este setor."
          controle={
            podeEditar && (
              <Button variant="secondary" size="sm" onClick={() => setMarcando(true)} disabled={isPending || empresasParaMarcar.length === 0}>
                <Plus size={14} /> Marcar empresa
              </Button>
            )
          }
        >
          {empresasDoEscritorio.length === 0 ? (
            <p className={`text-helper ${rh === "ESCRITORIO" ? "text-warning-fg" : "text-fg-muted"}`}>
              Nenhuma marcada.{rh === "ESCRITORIO" ? ` Com "Só as do escritório", ${setor} não vê empresa no RH.` : ""}
            </p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {empresasDoEscritorio.map((e) => (
                <li key={e.id} className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-2 py-0.5 pl-2 pr-0.5 text-ui text-fg">
                  {e.nome}
                  {podeEditar && (
                    <IconButton size="sm" title={`Desmarcar ${e.nome} como empresa do escritório`} onClick={() => desmarcar(e)} disabled={isPending}>
                      <X size={14} />
                    </IconButton>
                  )}
                </li>
              ))}
            </ul>
          )}
        </LinhaDaRegra>

        <LinhaDaRegra
          icone={<Crosshair />}
          titulo="Uma empresa por vez"
          dica={focoDisponivel ? `As telas de ${setor} mostram a empresa escolhida no alto, uma de cada vez.` : "As telas deste setor não mostram uma empresa por vez."}
          controle={
            <Switch
              checked={foco}
              onCheckedChange={trocarFoco}
              disabled={!podeEditar || !focoDisponivel || isPending}
              rotulo={foco ? "Ligado" : "Desligado"}
              aria-label={`${setor} trabalha numa empresa por vez`}
              className="w-28 shrink-0"
            />
          }
        />
      </div>

      <Modal open={marcando} onClose={() => setMarcando(false)} title="Marcar empresa do escritório">
        {marcando && (
          <JanelaDaEmpresaDoEscritorio
            empresas={empresasParaMarcar}
            fechar={() => setMarcando(false)}
            salvar={async (id) => {
              const r = await marcarEmpresa(id, true);
              if (!r?.error) toast.success(`${empresasParaMarcar.find((e) => e.id === id)?.nome ?? "A empresa"} é do escritório.`);
              return r;
            }}
          />
        )}
      </Modal>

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
    </Card>
  );
}

/**
 * Uma regra do setor numa linha (tema 12A): o ícone num quadrado de tinta, o
 * título com o "?" da explicação, o controle à direita e, embaixo, alinhado ao
 * título, o que a regra lista (as trocas, as empresas marcadas).
 */
function LinhaDaRegra({
  icone,
  titulo,
  dica,
  controle,
  children,
}: {
  icone: React.ReactNode;
  titulo: string;
  dica: string;
  controle?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div role="group" aria-label={titulo} className="flex gap-3 px-5 py-3">
      <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-md bg-surface-2 text-fg-secondary [&>svg]:size-4">
        {icone}
      </span>
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <span className="flex items-center gap-1.5 text-label font-medium text-fg">
            {titulo}
            <AjudaDoCampo texto={dica} rotulo={titulo} />
          </span>
          {controle && <div className="flex max-w-full flex-wrap items-center gap-2">{controle}</div>}
        </div>
        {children}
      </div>
    </div>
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

function JanelaDaEmpresaDoEscritorio({
  empresas,
  fechar,
  salvar,
}: {
  empresas: EmpresaParaEscolher[];
  fechar: () => void;
  salvar: (companyId: string) => Promise<ActionState>;
}) {
  // Começa sem escolha: com o campo que se digita (escolha 19.4), a primeira da lista já marcada parecia uma sugestão.
  const [id, setId] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const r = await salvar(id);
          if (r?.error) return void setErro(r.error);
          fechar();
        });
      }}
    >
      <CampoForm label="Empresa" htmlFor="empresa-do-escritorio" dica="A empresa do próprio escritório, e não uma cliente. A equipe é o quadro dela.">
        <CampoDeEmpresa id="empresa-do-escritorio" opcoes={opcoesDeEmpresa(empresas)} value={id} onChange={setId} required />
      </CampoForm>
      <FormFooter pending={isPending} submitLabel="Marcar empresa" onCancel={fechar} erro={erro} submitDisabled={!id} />
    </form>
  );
}

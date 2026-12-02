"use client";

import { useState, useTransition } from "react";
import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { FormFooter } from "@/components/ui/FormFooter";
import { JanelaDeCadastro } from "@/components/shared/JanelaDeCadastro";
import { Textarea } from "@/components/ui/Textarea";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { LIMITE_DA_DESCRICAO, type FonteDaGeracao } from "@/lib/fluxos/geracao";
import type { EntradaDaGeracao } from "@/app/(app)/apoio/fluxos/ceci-actions";

type Ceci = { manuais: { id: string; titulo: string }[]; gerar: (entrada: EntradaDaGeracao) => Promise<Resultado> };

type Resultado = { error: string } | { id: string };

/**
 * "+ Nova pasta" no pé da coluna de pastas, numa janela — como no Repositório
 * de manuais (10/11/2026). A pasta é o processo ("Admissão", "Folha do mês").
 * Desde 02/12/2026 (melhoria-951) o botão é "+ Pasta", ao lado do "+ Fluxo".
 */
export function NovaPastaDeFluxos({ action }: { action: (titulo: string) => Promise<Resultado> }) {
  return (
    <JanelaDeCadastro rotulo="Pasta" titulo="Nova pasta" botao={{ variant: "ghost", size: "sm", className: "flex-1 justify-center max-md:h-11" }}>
      {(fechar) => (
        <FormDeTitulo
          id="fluxos-nova-pasta"
          rotulo="Nome da pasta"
          dica="O processo do setor. Os fluxos entram depois, pelo “Fluxo”, no pé da coluna."
          placeholder="Admissão, Folha do mês"
          enviar={action}
          botao="Criar pasta"
          aoCriar={() => fechar()}
          aoCancelar={fechar}
        />
      )}
    </JanelaDeCadastro>
  );
}

/**
 * "Novo fluxo": o nome e a pasta. O fluxo nasce com o Início e o Fim e abre
 * direto na edição, para o setor escrever as etapas.
 */
export function NovoFluxo({
  pastas,
  pastaInicial,
  action,
  aoCriar,
  noCabecalho = false,
  ceci = null,
}: {
  pastas: { id: string; titulo: string }[];
  pastaInicial?: string;
  action: (pastaId: string, titulo: string) => Promise<Resultado>;
  /** "Gerar com a Ceci" (02/12/2026, funcionalidade-983): só com a Ceci · Fluxos ligada. */
  ceci?: Ceci | null;
  aoCriar: (id: string) => void;
  /** O botão do cabeçalho (primário) ou o "+ Fluxo" do pé da coluna, ao lado do "+ Pasta" (melhoria-951). */
  noCabecalho?: boolean;
}) {
  return (
    <JanelaDeCadastro
      rotulo={noCabecalho ? "Novo fluxo" : "Fluxo"}
      titulo="Novo fluxo"
      botao={noCabecalho ? undefined : { variant: "ghost", size: "sm", className: "flex-1 justify-center max-md:h-11" }}
    >
      {(fechar) => <FormDoFluxo pastas={pastas} pastaInicial={pastaInicial ?? pastas[0]?.id ?? ""} action={action} ceci={ceci} aoCriar={(id) => { fechar(); aoCriar(id); }} aoCancelar={fechar} />}
    </JanelaDeCadastro>
  );
}

function FormDeTitulo({ id, rotulo, dica, placeholder, enviar, botao, aoCriar, aoCancelar }: { id: string; rotulo: string; dica: string; placeholder: string; enviar: (t: string) => Promise<Resultado>; botao: string; aoCriar: (id: string) => void; aoCancelar: () => void }) {
  const [titulo, setTitulo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        setErro(null);
        startTransition(async () => {
          const r = await enviar(titulo);
          if ("error" in r) setErro(r.error);
          else aoCriar(r.id);
        });
      }}
    >
      <CampoForm label={rotulo} htmlFor={id} required dica={dica}>
        <Input id={id} value={titulo} maxLength={160} onChange={(e) => setTitulo(e.target.value)} required autoFocus placeholder={placeholder} />
      </CampoForm>
      <FormFooter pending={pendente} pendingLabel="Criando…" submitLabel={botao} onCancel={aoCancelar} erro={erro} />
    </form>
  );
}

/**
 * O formulário do Novo fluxo: "Em branco" (Início e Fim, para escrever as
 * etapas) ou "Gerar com a Ceci" (02/12/2026, funcionalidade-983), a partir de
 * uma descrição ou de um manual do setor. O rascunho da Ceci abre no editor,
 * com o aviso; nada vale até "Salvar versão 1".
 */
function FormDoFluxo({ pastas, pastaInicial, action, ceci, aoCriar, aoCancelar }: { pastas: { id: string; titulo: string }[]; pastaInicial: string; action: (pastaId: string, titulo: string) => Promise<Resultado>; ceci: Ceci | null; aoCriar: (id: string) => void; aoCancelar: () => void }) {
  const [titulo, setTitulo] = useState("");
  const [pasta, setPasta] = useState(pastaInicial);
  const [modo, setModo] = useState<"branco" | "ceci">("branco");
  const [fonte, setFonte] = useState<FonteDaGeracao>("texto");
  const [descricao, setDescricao] = useState("");
  const [manualId, setManualId] = useState(ceci?.manuais[0]?.id ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();
  const comCeci = !!ceci && modo === "ceci";
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        setErro(null);
        startTransition(async () => {
          const r = comCeci
            ? await ceci!.gerar({ pastaId: pasta, titulo, fonte, texto: fonte === "texto" ? descricao : undefined, manualId: fonte === "manual" ? manualId : undefined })
            : await action(pasta, titulo);
          if ("error" in r) setErro(r.error);
          else aoCriar(r.id);
        });
      }}
    >
      {ceci && (
        <SegmentedControl
          label="Como começar o fluxo"
          active={modo}
          onChange={setModo}
          items={[
            { key: "branco", label: "Em branco" },
            { key: "ceci", label: "Gerar com a Ceci" },
          ]}
        />
      )}
      <CampoForm label="Nome do fluxo" htmlFor="fluxos-novo-titulo" required>
        <Input id="fluxos-novo-titulo" value={titulo} maxLength={160} onChange={(e) => setTitulo(e.target.value)} required autoFocus placeholder="Admissão de funcionário" />
      </CampoForm>
      <CampoForm label="Pasta" htmlFor="fluxos-novo-pasta" required>
        <Select id="fluxos-novo-pasta" value={pasta} onChange={(e) => setPasta(e.target.value)} required>
          {pastas.map((p) => (
            <option key={p.id} value={p.id}>
              {p.titulo}
            </option>
          ))}
        </Select>
      </CampoForm>
      {comCeci && (
        <>
          <CampoForm label="A Ceci parte de" htmlFor="fluxos-novo-fonte" required>
            <Select id="fluxos-novo-fonte" value={fonte} onChange={(e) => setFonte(e.target.value as FonteDaGeracao)}>
              <option value="texto">Uma descrição do processo</option>
              <option value="manual" disabled={ceci!.manuais.length === 0}>
                Um manual do setor{ceci!.manuais.length === 0 ? " (o setor não tem manual)" : ""}
              </option>
            </Select>
          </CampoForm>
          {fonte === "texto" ? (
            <CampoForm label="Descreva o processo" htmlFor="fluxos-novo-descricao" required dica="Quem faz o quê, em que ordem, e o que se decide no caminho.">
              <Textarea id="fluxos-novo-descricao" value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={6} maxLength={LIMITE_DA_DESCRICAO} required minLength={30} placeholder="O DP recebe os documentos do funcionário novo, confere se estão completos (se faltar algo, pede ao cliente), lança no sistema e envia ao eSocial…" />
            </CampoForm>
          ) : (
            <CampoForm label="Manual" htmlFor="fluxos-novo-manual" required>
              <Select id="fluxos-novo-manual" value={manualId} onChange={(e) => setManualId(e.target.value)} required>
                {ceci!.manuais.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.titulo}
                  </option>
                ))}
              </Select>
            </CampoForm>
          )}
          <p className="text-fs-2 text-fg-muted">A Ceci escreve as etapas, quem executa e as telas. Você confere no editor e salva a versão 1. Até 10 por pessoa por dia.</p>
        </>
      )}
      <FormFooter
        pending={pendente}
        pendingLabel={comCeci ? "A Ceci está escrevendo… (até 1 minuto)" : "Criando…"}
        submitLabel={comCeci ? "Gerar com a Ceci" : "Criar e escrever as etapas"}
        onCancel={aoCancelar}
        erro={erro}
      />
    </form>
  );
}

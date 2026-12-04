"use client";

import { useActionState, useId, useState } from "react";
import { FlaskConical, Lock, Wrench } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Modal } from "@/components/ui/Modal";
import { CampoForm } from "@/components/ui/CampoForm";
import { Textarea } from "@/components/ui/Textarea";
import { CampoData } from "@/components/ui/CampoData";
import { CampoDataHora } from "@/components/ui/CampoDataHora";
import { RadioGroup } from "@/components/ui/RadioGroup";
import { FormFooter } from "@/components/ui/FormFooter";
import { useConfirm } from "@/components/ui/useConfirm";
import { MOTIVO_MAXIMO, type ModoDaManutencao } from "@/lib/manutencao/regras";
import { VALIDADE_MS } from "@/lib/manutencao/noProxy";

type Recusa = { error: string } | void;

/** O que já está gravado, quando a tela está em manutenção. */
export type ManutencaoGravada = {
  modo: ModoDaManutencao;
  motivo: string | null;
  /** "AAAA-MM-DDTHH:mm" no horário de São Paulo, para o campo de data e hora. */
  previsao: string;
};

type DadosDaManutencao = { modo: ModoDaManutencao; motivo: string; previsao: string };

const SEGUNDOS = Math.round(VALIDADE_MS / 1000);

/**
 * Manutenção de uma tela (13/11/2026), na linha do módulo em Setores e
 * módulos. Fora de manutenção, um botão só (a chave inglesa); em manutenção, os
 * dois gestos que fazem sentido ali: mudar o aviso e liberar. Colocar abre a
 * janela com o aviso para a equipe e a previsão, os dois opcionais — a pressa
 * de tirar uma tela do ar não pode esperar texto.
 *
 * Desde 04/12/2026 (FUN-1038, alternativa A), a janela começa pela escolha do
 * que acontece com a tela: Bloquear (o aviso no lugar dela, como sempre) ou Em
 * teste (abre normal, com a faixa de teste e o "Contar o que achou").
 */
export function ManutencaoDaTela({
  nome,
  gravada,
  disponivel,
  desligada = false,
  colocar,
  liberar,
}: {
  nome: string;
  gravada: ManutencaoGravada | null;
  /** `false`: falta a migration — o botão explica em vez de abrir a janela. */
  disponivel: boolean;
  /** A tela está desligada: o botão fica, apagado — desligada, ela já não abre para ninguém. */
  desligada?: boolean;
  colocar: (dados: DadosDaManutencao) => Promise<Recusa>;
  liberar: () => Promise<Recusa>;
}) {
  const [aberto, setAberto] = useState(false);
  const { dialog, requestConfirm } = useConfirm();
  const emTeste = gravada?.modo === "teste";

  function pedirLiberacao() {
    requestConfirm(
      {
        title: emTeste ? `Tirar "${nome}" do teste?` : `Liberar "${nome}"?`,
        description: emTeste
          ? "A faixa de teste sai da tela, e o retorno deixa de ser pedido."
          : `A tela volta a abrir para todos os setores em até ${SEGUNDOS} segundos.`,
        confirmLabel: emTeste ? "Tirar do teste" : "Liberar a tela",
      },
      liberar,
    );
  }

  // 02/12/2026 (melhoria-944): a chave inglesa é o botão fixo de toda linha —
  // toda tela tem Manutenção, e nem todas têm Mover ou Compartilhar; com texto,
  // a posição dele mudava de uma linha para outra. Em manutenção, a mesma chave
  // (acesa) abre o aviso, e "Liberar" vem antes dela.
  const motivoDoBloqueio = !disponivel ? "falta atualizar o banco (migration)" : desligada ? "ligue a tela antes" : null;

  return (
    <>
      {gravada && (
        <Button variant="secondary" size="xs" onClick={pedirLiberacao} className="whitespace-nowrap">
          {emTeste ? "Tirar do teste" : "Liberar"}
        </Button>
      )}
      <IconButton
        variant="framed"
        size="sm"
        active={!!gravada}
        onClick={() => setAberto(true)}
        disabled={!!motivoDoBloqueio}
        title={motivoDoBloqueio ? `Manutenção: ${motivoDoBloqueio}` : "Manutenção"}
        aria-label={gravada ? `${emTeste ? "Teste" : "Aviso de manutenção"} de ${nome}` : `Manutenção de ${nome}`}
      >
        <Wrench size={14} aria-hidden />
      </IconButton>
      <Modal open={aberto} onClose={() => setAberto(false)} title={`Manutenção de ${nome}`} maxWidth="max-w-lg">
        {/* Remonta a cada abertura: a janela parte sempre do que está salvo. */}
        {aberto && <FormularioDaManutencao gravada={gravada} colocar={colocar} onFechar={() => setAberto(false)} />}
      </Modal>
      {dialog}
    </>
  );
}

function FormularioDaManutencao({
  gravada,
  colocar,
  onFechar,
}: {
  gravada: ManutencaoGravada | null;
  colocar: (dados: DadosDaManutencao) => Promise<Recusa>;
  onFechar: () => void;
}) {
  const id = useId();
  const [modo, setModo] = useState<ModoDaManutencao>(gravada?.modo ?? "bloqueio");
  const [motivo, setMotivo] = useState(gravada?.motivo ?? "");
  const [estado, enviar, enviando] = useActionState<{ error: string } | null, FormData>(async (_anterior, form) => {
    const r = await colocar({ modo, motivo: String(form.get("motivo") ?? ""), previsao: String(form.get("previsao") ?? "") });
    if (r?.error) return { error: r.error };
    onFechar();
    return null;
  }, null);

  const teste = modo === "teste";
  // A data já gravada só volta ao campo do mesmo modo: a previsão de volta de
  // um bloqueio não é o fim de um teste, e vice-versa.
  const previsaoGravada = gravada?.modo === modo ? gravada.previsao : "";
  const mudouDeModo = !!gravada && gravada.modo !== modo;

  return (
    <form action={enviar} className="space-y-4">
      <RadioGroup<ModoDaManutencao>
        legenda="O que acontece com a tela"
        valor={modo}
        onChange={setModo}
        colunas="sm:grid-cols-2"
        opcoes={[
          { valor: "bloqueio", rotulo: "Bloquear", icone: <Lock />, descricao: "Ninguém abre; aparece o aviso de manutenção." },
          { valor: "teste", rotulo: "Em teste", icone: <FlaskConical />, descricao: "Abre normal, com a faixa de teste e o botão de retorno." },
        ]}
      />
      <CampoForm
        label="Aviso para a equipe"
        htmlFor={`${id}-motivo`}
        helper={teste ? "Aparece na faixa, em cima da tela." : "Aparece no aviso: o que está sendo corrigido, em poucas palavras."}
        acao={<span className="tabular-nums">{motivo.length}/{MOTIVO_MAXIMO}</span>}
      >
        <Textarea
          id={`${id}-motivo`}
          name="motivo"
          rows={3}
          maxLength={MOTIVO_MAXIMO}
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          placeholder={teste ? "Ex.: conciliação nova, por regra. Confira os saldos antes de fechar o mês." : "Ex.: o saldo do extrato está somando duas vezes as tarifas."}
        />
      </CampoForm>
      {teste ? (
        <CampoForm label="Em teste até (opcional)" htmlFor={`${id}-ate`} helper="Depois desse dia, a faixa sai sozinha.">
          <CampoData key="ate" id={`${id}-ate`} name="previsao" defaultValue={previsaoGravada.slice(0, 10)} />
        </CampoForm>
      ) : (
        <CampoForm label="Previsão de volta" htmlFor={`${id}-previsao`} helper="Sem previsão, o aviso diz “Sem previsão ainda”.">
          <CampoDataHora key="previsao" id={`${id}-previsao`} name="previsao" defaultValue={previsaoGravada} />
        </CampoForm>
      )}
      <FormFooter
        pending={enviando}
        onCancel={onFechar}
        erro={estado?.error}
        nota={`Vale em até ${SEGUNDOS} segundos.`}
        submitLabel={gravada && !mudouDeModo ? (teste ? "Salvar" : "Salvar aviso") : teste ? "Colocar em teste" : "Colocar em manutenção"}
        pendingLabel={gravada ? "Salvando…" : "Colocando…"}
      />
    </form>
  );
}

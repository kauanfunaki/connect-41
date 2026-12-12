"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoData } from "@/components/ui/CampoData";
import { EscolhaMultipla } from "@/components/shared/EscolhaMultipla";
import { juntarRotulos, type DestinoNaTela, type SetorNaTela } from "@/lib/drive/tela";
import type { ResultadoDaAcao } from "@/app/(app)/arquivos/actions";
import { FormularioDeQuemVe, type PastaDoQuemVe } from "./QuemVeAPasta";

type Fechar = { open: boolean; onClose: () => void };

function Rodape({ onClose, pendente, rotulo, desabilitado }: { onClose: () => void; pendente: boolean; rotulo: string; desabilitado?: boolean }) {
  return (
    <div className="flex justify-end gap-2 pt-2">
      <Button type="button" variant="secondary" size="sm" onClick={onClose} disabled={pendente}>
        Cancelar
      </Button>
      <Button type="submit" size="sm" loading={pendente} disabled={desabilitado}>
        {rotulo}
      </Button>
    </div>
  );
}

/** Quem vê a pasta, na criação e na troca: vazio = todos que veem a empresa. */
const DICA_DOS_SETORES = "Só quem é de um dos setores escolhidos vê a pasta, e tudo que estiver dentro dela. Em branco, todos que veem a empresa.";

/** Criar pasta ou renomear (pasta ou arquivo). Os setores só aparecem ao criar, quando há setor a escolher. */
export function DialogoDeNome({
  open,
  onClose,
  titulo,
  rotulo,
  inicial = "",
  setores,
  erro,
  pendente,
  onSalvar,
}: Fechar & {
  titulo: string;
  rotulo: string;
  inicial?: string;
  setores?: SetorNaTela[];
  erro: string | null;
  pendente: boolean;
  onSalvar: (nome: string, setores: string[]) => void;
}) {
  const [nome, setNome] = useState(inicial);
  const [escolhidos, setEscolhidos] = useState<string[]>([]);
  return (
    <Modal open={open} onClose={onClose} title={titulo}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSalvar(nome, escolhidos);
        }}
      >
        <CampoForm label="Nome" htmlFor="drive-nome" required>
          <Input id="drive-nome" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={160} autoFocus />
        </CampoForm>
        {setores && setores.length > 0 && (
          <CampoForm label="Quem vê" htmlFor="drive-setor" dica={DICA_DOS_SETORES}>
            <EscolhaMultipla
              id="drive-setor"
              opcoes={setores.map((s) => ({ value: s.code, label: s.label }))}
              valores={escolhidos}
              onChange={setEscolhidos}
              placeholder="Todos que veem a empresa"
            />
          </CampoForm>
        )}
        {erro && <p className="text-fs-3 text-danger" role="alert">{erro}</p>}
        <Rodape onClose={onClose} pendente={pendente} rotulo={rotulo} desabilitado={!nome.trim()} />
      </form>
    </Modal>
  );
}

/** O vencimento de um arquivo (contrato, procuração, certidão). Vazio tira o vencimento. */
export function DialogoDeVencimento({
  open,
  onClose,
  arquivoNome,
  atual,
  erro,
  pendente,
  onSalvar,
}: Fechar & { arquivoNome: string; atual: string | null; erro: string | null; pendente: boolean; onSalvar: (data: string | null) => void }) {
  const [data, setData] = useState(atual ?? "");
  return (
    <Modal open={open} onClose={onClose} title="Vencimento">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSalvar(data || null);
        }}
      >
        <p className="text-fs-3 text-fg-secondary truncate">{arquivoNome}</p>
        <CampoForm
          label="Vence em"
          htmlFor="drive-vencimento"
          dica="Quem cuida da empresa é avisado 30 dias antes e no dia. Deixe em branco para tirar o vencimento."
        >
          <CampoData id="drive-vencimento" value={data} onChange={setData} />
        </CampoForm>
        {erro && <p className="text-fs-3 text-danger" role="alert">{erro}</p>}
        <Rodape onClose={onClose} pendente={pendente} rotulo="Salvar" />
      </form>
    </Modal>
  );
}

/**
 * Os setores que veem a pasta (11/12/2026, MIG-1120): um ou mais, ou nenhum
 * para abrir a todos que veem a empresa. Só entram na escolha os setores em
 * que quem troca trabalha; os outros que já estão na lista ficam, e a janela
 * diz quais são.
 */
export function DialogoDeSetor({
  open,
  onClose,
  setores,
  atual,
  erro,
  pendente,
  onSalvar,
}: Fechar & { setores: SetorNaTela[]; atual: SetorNaTela[]; erro: string | null; pendente: boolean; onSalvar: (setores: string[]) => void }) {
  const naEscolha = new Set(setores.map((s) => s.code));
  const ficam = atual.filter((s) => !naEscolha.has(s.code));
  const [escolhidos, setEscolhidos] = useState<string[]>(atual.filter((s) => naEscolha.has(s.code)).map((s) => s.code));
  return (
    <Modal open={open} onClose={onClose} title="Quem vê esta pasta">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSalvar([...ficam.map((s) => s.code), ...escolhidos]);
        }}
      >
        <CampoForm label="Setores" htmlFor="drive-setor-pasta" dica={DICA_DOS_SETORES}>
          <EscolhaMultipla
            id="drive-setor-pasta"
            opcoes={setores.map((s) => ({ value: s.code, label: s.label }))}
            valores={escolhidos}
            onChange={setEscolhidos}
            placeholder={ficam.length > 0 ? "Nenhum outro setor" : "Todos que veem a empresa"}
          />
        </CampoForm>
        {ficam.length > 0 && (
          <p className="text-helper text-fg-secondary">
            {juntarRotulos(ficam.map((s) => s.label))} {ficam.length === 1 ? "continua" : "continuam"} na lista: só quem é do setor tira.
          </p>
        )}
        {erro && <p className="text-fs-3 text-danger" role="alert">{erro}</p>}
        <Rodape onClose={onClose} pendente={pendente} rotulo="Salvar" />
      </form>
    </Modal>
  );
}

/**
 * Mover para outra pasta do mesmo lugar (da mesma empresa, ou das internas).
 * Pasta pode ir para o primeiro nível; arquivo precisa de uma pasta. A lista já
 * vem só com as pastas onde quem move pode mexer, e uma pasta nunca é oferecida
 * como destino dela mesma ou de algo que está dentro dela.
 */
export function DialogoDeMover({
  open,
  onClose,
  oQue,
  destinos,
  pastaMovida,
  atual,
  erro,
  pendente,
  onSalvar,
}: Fechar & {
  oQue: "pasta" | "arquivo";
  destinos: DestinoNaTela[];
  /** Quando é pasta: o id dela, para tirar ela e o que está dentro da lista. */
  pastaMovida?: string;
  atual: string | null;
  erro: string | null;
  pendente: boolean;
  onSalvar: (destino: string | null) => void;
}) {
  const opcoes = destinos.filter((d) => !pastaMovida || !d.caminhoIds.includes(pastaMovida));
  const [destino, setDestino] = useState<string>(atual ?? (oQue === "pasta" ? "" : opcoes[0]?.id ?? ""));
  return (
    <Modal open={open} onClose={onClose} title={oQue === "pasta" ? "Mover pasta" : "Mover arquivo"} maxWidth="max-w-lg">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSalvar(destino || null);
        }}
      >
        <CampoForm label="Para" htmlFor="drive-destino">
          <Select id="drive-destino" value={destino} onChange={(e) => setDestino(e.target.value)}>
            {oQue === "pasta" && <option value="">Primeiro nível</option>}
            {opcoes.map((d) => (
              <option key={d.id} value={d.id}>
                {d.rotulo}
              </option>
            ))}
          </Select>
        </CampoForm>
        {opcoes.length === 0 && oQue === "arquivo" && (
          <p className="text-fs-3 text-fg-muted">Não há outra pasta onde você possa pôr o arquivo.</p>
        )}
        {erro && <p className="text-fs-3 text-danger" role="alert">{erro}</p>}
        <Rodape onClose={onClose} pendente={pendente} rotulo="Mover" desabilitado={oQue === "arquivo" && !destino} />
      </form>
    </Modal>
  );
}

/** "Guardar numa pasta", no Do Connect: escolhe a pasta da empresa onde vai a cópia. */
export function DialogoDeGuardar({
  open,
  onClose,
  arquivoNome,
  destinos,
  erro,
  pendente,
  onSalvar,
}: Fechar & { arquivoNome: string; destinos: DestinoNaTela[]; erro: string | null; pendente: boolean; onSalvar: (pastaId: string) => void }) {
  const [destino, setDestino] = useState(destinos[0]?.id ?? "");
  return (
    <Modal open={open} onClose={onClose} title="Guardar numa pasta" maxWidth="max-w-lg">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (destino) onSalvar(destino);
        }}
      >
        <p className="text-fs-3 text-fg-secondary">
          Uma cópia de <strong className="text-fg">{arquivoNome}</strong> vai para a pasta escolhida. O anexo continua onde está.
        </p>
        <CampoForm label="Pasta" htmlFor="drive-guardar">
          <Select id="drive-guardar" value={destino} onChange={(e) => setDestino(e.target.value)}>
            {destinos.map((d) => (
              <option key={d.id} value={d.id}>
                {d.rotulo}
              </option>
            ))}
          </Select>
        </CampoForm>
        {erro && <p className="text-fs-3 text-danger" role="alert">{erro}</p>}
        <Rodape onClose={onClose} pendente={pendente} rotulo="Guardar" desabilitado={!destino} />
      </form>
    </Modal>
  );
}

/**
 * Compartilhar com o cliente no portal. Herda para baixo: compartilhar
 * "Fiscal" mostra ao cliente "Fiscal" e tudo que está dentro. Avisar é
 * opcional e sai por e-mail (com o nome da pasta) e no celular (só a empresa).
 */
/**
 * Quem vê uma subpasta, pelo "Compartilhar" do "⋯" da linha (04/12/2026,
 * MEL-1065): a mesma escolha do balão do botão da barra, numa janela — o menu
 * não tem onde pendurar o balão. Desde 06/12/2026 (MEL-1139) é o único lugar
 * da troca: dentro da pasta, quem vê é só um selo (`SeloDeQuemVe`).
 */
export function DialogoDeCompartilhar({
  open,
  onClose,
  pasta,
  hrefDaPastaDeCima,
  salvar,
}: Fechar & {
  pasta: PastaDoQuemVe;
  hrefDaPastaDeCima: string | null;
  salvar: (compartilhar: boolean, avisar: boolean) => Promise<ResultadoDaAcao>;
}) {
  return (
    <Modal open={open} onClose={onClose} title={`Quem vê “${pasta.nome}”`} maxWidth="max-w-lg">
      <FormularioDeQuemVe pasta={pasta} hrefDaPastaDeCima={hrefDaPastaDeCima} podeMexer salvar={salvar} onFechar={onClose} onCancelar={onClose} />
    </Modal>
  );
}

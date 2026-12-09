"use client";

import { AcaoComMotivo, BotaoDeAcao } from "./Acoes";
import {
  cancelarClassificacaoAction,
  definirIaParaDocumentosAction,
  desfazerImportacaoAction,
  excluirContaAction,
  excluirRegraAction,
  liberarParaAutomaticoAction,
  mudarAtivaDaAgenciaAction,
  mudarAtivaDaRegraAction,
} from "@/app/(app)/contabil-core/actions";

// Os botões de ação das tabelas do Contábil Core, já ligados às ações do servidor (a página é
// componente de servidor e não pode passar função para o navegador).

export function AlternarRegra({ empresaId, regraId, ativa }: { empresaId: string; regraId: string; ativa: boolean }) {
  return (
    <BotaoDeAcao
      rotulo={ativa ? "Desativar" : "Reativar"}
      variante="ghost"
      sucesso={ativa ? "Regra desativada: o NEO não a aplica mais." : "Regra reativada."}
      acao={() => mudarAtivaDaRegraAction(empresaId, regraId, !ativa)}
    />
  );
}

/** Excluir regra (07/12/2026, como no original): a confirmação diz o que muda e sugere desativar para pausa. */
export function ExcluirRegra({ empresaId, regraId, texto }: { empresaId: string; regraId: string; texto: string }) {
  return (
    <BotaoDeAcao
      rotulo="Excluir"
      variante="ghost"
      sucesso="Regra excluída. Os lançamentos já classificados por ela não mudaram."
      confirmar={{
        titulo: `Excluir a regra "${texto}"?`,
        texto:
          "A regra sai da lista e o NEO deixa de usá-la. Os lançamentos já classificados por ela não mudam. " +
          "Para só pausar a regra, use Desativar.",
        destrutivo: true,
      }}
      acao={() => excluirRegraAction(empresaId, regraId)}
    />
  );
}

export function AlternarAgencia({ empresaId, agenciaId, ativa }: { empresaId: string; agenciaId: string; ativa: boolean }) {
  return (
    <BotaoDeAcao
      rotulo={ativa ? "Inativar" : "Reativar"}
      variante="ghost"
      sucesso={ativa ? "Conta inativada. O histórico continua." : "Conta reativada."}
      confirmar={
        ativa
          ? { titulo: "Inativar conta bancária?", texto: "Ela sai da exportação do Domínio (a menos que você inclua as inativas). O histórico de transações continua." }
          : undefined
      }
      acao={() => mudarAtivaDaAgenciaAction(empresaId, agenciaId, !ativa)}
    />
  );
}

export function ExcluirConta({ empresaId, contaId, codigo }: { empresaId: string; contaId: string; codigo: string }) {
  return (
    <BotaoDeAcao
      rotulo="Excluir"
      variante="ghost"
      sucesso={`Conta ${codigo} excluída.`}
      confirmar={{ titulo: `Excluir a conta ${codigo}?`, texto: "Só sai se nenhuma regra, contraparte, conta bancária, conta filha ou lançamento a usar.", destrutivo: true }}
      acao={() => excluirContaAction(empresaId, contaId)}
    />
  );
}

export function DesfazerImportacao({ empresaId, importacaoId, nome }: { empresaId: string; importacaoId: string; nome: string }) {
  return (
    <AcaoComMotivo
      rotulo="Desfazer"
      titulo={`Desfazer a importação de ${nome}?`}
      texto="As transações deste arquivo saem, e as que já estavam classificadas têm o lançamento cancelado antes. Depois o mesmo arquivo pode ser importado de novo."
      sucesso="Importação desfeita."
      acao={(motivo) => desfazerImportacaoAction(empresaId, importacaoId, motivo)}
    />
  );
}

export function CancelarClassificacao({ empresaId, transacaoId }: { empresaId: string; transacaoId: string }) {
  return (
    <AcaoComMotivo
      rotulo="Desfazer"
      titulo="Desfazer a classificação?"
      texto="O lançamento é cancelado e a transação volta para a fila do NEO, esperando decisão de uma pessoa (o automático não a reclassifica)."
      sucesso="Classificação desfeita. A transação voltou para a fila."
      acao={(motivo) => cancelarClassificacaoAction(empresaId, transacaoId, motivo)}
    />
  );
}

export function LiberarParaAutomatico({ empresaId, transacaoId }: { empresaId: string; transacaoId: string }) {
  return (
    <BotaoDeAcao
      rotulo="Devolver ao automático"
      variante="link"
      sucesso="A transação volta a ser classificada pelo NEO na próxima execução."
      acao={() => liberarParaAutomaticoAction(empresaId, transacaoId)}
    />
  );
}

/** A chave do escritório para documento financeiro (nota em PDF ou imagem) ir à IA. */
export function AlternarIaParaDocumentos({ ligada }: { ligada: boolean }) {
  return (
    <BotaoDeAcao
      rotulo={ligada ? "Desligar" : "Ligar"}
      variante={ligada ? "ghost" : "secondary"}
      sucesso={ligada ? "Leitura por IA desligada. PDF e imagem de nota, e comprovante que os rótulos não leem, passam a ser recusados." : "Leitura por IA ligada."}
      confirmar={
        ligada
          ? undefined
          : {
              titulo: "Enviar documentos financeiros à IA?",
              texto:
                "O PDF ou a imagem da nota fiscal e do comprovante de pagamento do cliente vai ao provedor de IA do escritório (Integrações › Inteligência artificial). Os agentes de leitura de nota e de comprovante também precisam estar ligados lá.",
            }
      }
      acao={() => definirIaParaDocumentosAction(!ligada)}
    />
  );
}

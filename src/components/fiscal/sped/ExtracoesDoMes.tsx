import { Button } from "@/components/ui/Button";
import { Selo } from "@/components/ui/Selo";
import { BlocoFiscal, TabelaFiscal } from "@/components/fiscal/previa/Compartilhados";
import { ErroDaLeitura } from "@/components/fiscal/motor/LeituraDoMotor";
import { doMotor } from "@/lib/fiscal/motor/leitura";
import type { MotorDoEscritorio } from "@/lib/fiscal/motor/servidor";
import { contagemDoMotor, dataHora } from "@/lib/fiscal/motor/formato";
import { origemDaImportacao, situacaoDaImportacao } from "@/lib/fiscal/motor/enviarEEntrega";
import { importacaoNaCompetencia } from "@/lib/fiscal/previa/doMotor";
import { mesInteiro } from "@/lib/fiscal/previa/execucao";
import { mesPorExtenso } from "@/lib/fiscal/sped/progresso";

/** Quantas importações o bloco mostra; o resto fica em "Ver todas" (Enviar documentos › Importações). */
const NO_BLOCO = 5;

/**
 * As extrações do mês no Progresso (06/12/2026, MEL-1132, seção 5 A): os erros
 * de extração pendentes do mês (o número que antes ficava no alto) e as últimas
 * importações do motor que trouxeram documentos da competência. As duas
 * leituras são da raiz do CNPJ, não do estabelecimento: é o que a API devolve.
 * Carrega depois do alto da tela, dentro de um Suspense.
 */
export async function ExtracoesDoMes({ motor, raiz, competencia, hrefErros, hrefImportacoes, hrefDeNovo }: {
  motor: MotorDoEscritorio;
  raiz: string;
  competencia: string;
  /** O Executar › Erros com o recorte; nulo para quem não abre o Executar. */
  hrefErros: string | null;
  /** Enviar documentos › Importações; nulo para quem não abre a tela. */
  hrefImportacoes: string | null;
  hrefDeNovo: string;
}) {
  const [dataIni, dataFim] = mesInteiro(competencia);
  const [erros, importacoes] = await Promise.all([
    doMotor(() => motor.cliente.errosDeExtracao(raiz, { data_ini: dataIni, data_fim: dataFim })),
    doMotor(async () => (await motor.cliente.listarImportacoes(raiz, { limite: 50 })).itens.filter((i) => importacaoNaCompetencia(i, competencia))),
  ]);
  const total = erros.dados?.total ?? null;
  return <BlocoFiscal titulo="Extrações do mês" descricao={`Da raiz do CNPJ, com documentos de ${mesPorExtenso(competencia)}`}
    acao={hrefImportacoes ? <Button variant="link" size="sm" href={hrefImportacoes}>Ver todas</Button> : undefined}>
    <div className="space-y-4">
      {erros.erro !== null ? <ErroDaLeitura falha={erros} hrefDeNovo={hrefDeNovo} />
        : <div className="flex flex-wrap items-center gap-2">
          {total ? <Selo tom="perigo">{contagemDoMotor(total)} {total === 1 ? "erro de extração" : "erros de extração"}</Selo> : <Selo tom="sucesso">Sem erros de extração</Selo>}
          {total ? hrefErros && <Button variant="link" size="sm" href={hrefErros}>Ver erros</Button> : null}
        </div>}
      {importacoes.erro !== null ? <ErroDaLeitura falha={importacoes} hrefDeNovo={hrefDeNovo} />
        : <TabelaFiscal vazio="Nenhuma extração com documentos deste mês." descricaoVazio="As importações do motor que trouxerem documentos da competência aparecem aqui."
          colunas={["Quando", "Origem", "Deste mês", "Situação"]}
          linhas={importacoes.dados.slice(0, NO_BLOCO).map((i) => ({ id: String(i.id), celulas: [
            <span key="q" className="whitespace-nowrap">{dataHora(i.iniciado_em)}</span>,
            <span key="o" className="block max-w-56 break-words">{origemDaImportacao(i)}</span>,
            contagemDoMotor(i.por_competencia[competencia] ?? null),
            <Selo key="s" tom={situacaoDaImportacao(i).tom}>{situacaoDaImportacao(i).texto}</Selo>,
          ] }))} />}
      {importacoes.dados && importacoes.dados.length > NO_BLOCO && <p className="text-helper text-fg-muted">Mostrando as {NO_BLOCO} mais recentes de {importacoes.dados.length}.</p>}
    </div>
  </BlocoFiscal>;
}

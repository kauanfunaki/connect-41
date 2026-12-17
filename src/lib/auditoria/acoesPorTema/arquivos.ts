// Downloads de arquivos sensíveis e exportações (05/12/2026, FUN-1111). Até
// aqui quem baixava um holerite, um currículo ou um XML, ou exportava a DRE,
// não deixava rastro. O código segue o padrão `<área>.download.<o quê>` e
// `<área>.exportacao.<o quê>`: o começo dá a área da tela, o meio dá o tipo de
// evento (Arquivos ou Exportações) para o filtro da tela de log (MEL-1112).
//
// O arquivo que a pessoa subiu (documento, anexo, envio) entra com o nome dele
// na frase (`chaveDoNome: "arquivo"`); o que o Connect monta na hora (holerite,
// relatório, planilha) fica sem nome, e o arquivo, a competência e o ano vão
// como fatos da linha.

import type { DescricaoDaAcao } from "../acoes";
import { o } from "./verbos";

const doArquivo = { chaveDoNome: "arquivo" } as const;
const semNome = { comNome: false } as const;

export const ACOES_DE_ARQUIVOS: Readonly<Record<string, DescricaoDaAcao>> = {
  // ─── DP ────────────────────────────────────────────────────────────────────
  "folha.download.holerites": o("baixou os holerites da competência", semNome),
  "folha.download.rpa": o("baixou o recibo de pagamento a autônomo (RPA)", semNome),
  "folha.download.recibos_adiantamento": o("baixou os recibos do adiantamento salarial", semNome),
  "folha.download.relatorios_folha": o("baixou os relatórios da folha da competência", semNome),
  "folha.download.ficha_financeira": o("baixou a ficha financeira anual do colaborador", semNome),
  "folha.download.informe_rendimentos": o("baixou o informe de rendimentos anual do colaborador", semNome),
  "folha.download.ficha_cadastral": o("baixou a ficha cadastral do colaborador", semNome),
  "folha.download.relacao_empregados": o("baixou a relação de empregados", semNome),
  "folha.download.termo_quitacao": o("baixou o termo de quitação anual do colaborador", semNome),
  "folha.download.xml_esocial": o("baixou o XML do evento do eSocial", semNome),
  "folha.download.lote_esocial": o("baixou o lote de conferência do eSocial", semNome),
  "folha.download.documento_colaborador": o("baixou o documento do colaborador", semNome),
  "folha.download.documento_ferias": o("baixou o aviso ou o recibo de férias do colaborador", semNome),
  "folha.download.documento_rescisao": o("baixou um documento da rescisão do colaborador", semNome),
  "folha.download.assinador": o("baixou o Assinador do Connect", semNome),

  // ─── Recrutamento ──────────────────────────────────────────────────────────
  "vaga.download.curriculo": o("baixou o currículo do candidato", semNome),

  // ─── Arquivos ──────────────────────────────────────────────────────────────
  "drive.download.documento": o("baixou o documento", doArquivo),

  // ─── Fiscal ────────────────────────────────────────────────────────────────
  "fiscal.download.xmls_acervo": o("baixou os XML do acervo de documentos fiscais em ZIP", semNome),
  "fiscal.download.pdf_cte": o("abriu o PDF do CT-e", semNome),
  "fiscal.download.arquivo_sped": o("baixou o arquivo SPED do motor", semNome),
  "fiscal.download.sped_gerado": o("baixou o arquivo SPED gerado", doArquivo),
  "fiscal.exportacao.apuracao_icms": o("exportou a apuração da EFD ICMS/IPI", semNome),
  "fiscal.exportacao.retencoes_nfse": o("exportou as retenções da NFS-e", semNome),

  // ─── BPO ───────────────────────────────────────────────────────────────────
  "financeiro.download.anexo_lancamento": o("baixou o anexo do lançamento", doArquivo),
  "financeiro.download.pdf_nota_emitida": o("baixou o PDF da nota emitida", semNome),
  "financeiro.download.xml_nota_emitida": o("baixou o XML da nota emitida", semNome),
  "dre.exportacao.planilha_bpo": o("exportou a DRE no modelo do BPO", semNome),
  "financeiro.exportacao.fluxo_previsto": o("exportou o fluxo de caixa previsto", semNome),
  "financeiro.exportacao.tabela_dinamica": o("exportou a tabela dinâmica", semNome),
  "financeiro.exportacao.relatorio_pronto": o("exportou um relatório pronto dos Relatórios", semNome),

  // ─── Contábil ──────────────────────────────────────────────────────────────
  "contabil.download.documento_revisao": o("baixou o documento da revisão do fechamento", doArquivo),
  "contabil.exportacao.relatorio_core": o("exportou o relatório do Contábil Core", semNome),

  // ─── Portal ────────────────────────────────────────────────────────────────
  "solicitacao.download.envio": o("baixou o anexo do envio ao cliente", doArquivo),
  "portal.download.envio": o("baixou no portal o anexo do envio", doArquivo),
  "portal.exportacao.fluxo_previsto": o("exportou no portal o fluxo de caixa previsto", semNome),

  // ─── Tech ──────────────────────────────────────────────────────────────────
  "tech_interno.exportacao.lista": o("exportou a lista do Controle interno", semNome),
  "tech_interno.exportacao.resumo_pdf": o("exportou o resumo do Controle interno em PDF", semNome),

  // ─── Gestão ────────────────────────────────────────────────────────────────
  "gestao.exportacao.horas": o("exportou as horas de operação", semNome),
  "gestao.exportacao.indicadores_rh": o("exportou os indicadores de RH", semNome),

  // ─── Financeiro ────────────────────────────────────────────────────────────
  "honorario.exportacao.planilha": o("exportou a planilha de honorários", semNome),

  // ─── Societário ────────────────────────────────────────────────────────────
  "societario.exportacao.relatorio": o("exportou o relatório do Societário", semNome),
};

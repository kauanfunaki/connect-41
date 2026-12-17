// A regra "XML em PDF" (17/12/2026, FUN-1420): lê o XML, confere e escolhe o
// desenho. Substitui o robô do Victor (xml_to_danfe_dacte), com as mesmas
// recusas: um documento completo por arquivo, NF-e modelo 55 ou CT-e modelo 57;
// com protocolo, a chave dele tem de ser a do documento e a situação, autorizada
// (100 ou 150). Cancelamento posterior não dá para saber pelo XML da nota.

import { chaveDeAcessoValida, modeloDaChave } from "@/lib/fiscal/xml";
import { abrirXml, ehNo, em, filhos, txt } from "../arvoreXml";
import { desenharDacte } from "./dacte";
import { desenharDanfe } from "./danfe";

const LEIAUTES = [
  { nome: "DANFE", envelope: "nfeProc", documento: "NFe", inf: "infNFe", modelo: "55", protocolo: "protNFe", chave: "chNFe", numero: "nNF", tipo: "NF-e" },
  { nome: "DACTE", envelope: "cteProc", documento: "CTe", inf: "infCte", modelo: "57", protocolo: "protCTe", chave: "chCTe", numero: "nCT", tipo: "CT-e" },
] as const;

export type PdfDoXml =
  | { ok: true; documento: "DANFE" | "DACTE"; chave: string; numero: string; emitente: string; desenhar: () => Promise<Uint8Array> }
  | { ok: false; motivo: string };

const recusa = (motivo: string): PdfDoXml => ({ ok: false, motivo });

export function pdfDoXml(xml: string): PdfDoXml {
  const raiz = abrirXml(xml);
  if (!raiz) return recusa("Não deu para ler o XML: o arquivo pode estar corrompido.");
  for (const l of LEIAUTES) {
    const envelope = em(raiz, l.envelope);
    const documentos = envelope === undefined ? filhos(raiz, l.documento) : filhos(envelope, l.documento);
    if (documentos.length === 0) continue;
    const infs = filhos(documentos[0], l.inf);
    if (documentos.length !== 1 || infs.length !== 1) return recusa(`O XML precisa ter um documento (${l.tipo}) só, completo.`);
    const inf = infs[0];
    const chave = txt(inf, "@Id").replace(/\D/g, "");
    if (!chaveDeAcessoValida(chave) || modeloDaChave(chave) !== l.modelo || txt(inf, "ide", "mod") !== l.modelo) {
      return recusa("A regra faz o PDF da NF-e (modelo 55) e do CT-e (modelo 57). Este XML é de outro modelo, ou a chave de acesso está errada.");
    }
    const protocolo = em(envelope, l.protocolo, "infProt");
    if (protocolo !== undefined) {
      if (txt(protocolo, l.chave) !== chave) return recusa("O protocolo que veio no XML é de outro documento: a chave não bate.");
      const situacao = txt(protocolo, "cStat");
      if (!["100", "150"].includes(situacao)) return recusa(`O documento (${l.tipo}) não está autorizado: a situação no protocolo é ${situacao || "desconhecida"}.`);
    }
    const dados = { inf, chave, protocolo: ehNo(protocolo) ? protocolo : null, semValor: protocolo === undefined || txt(inf, "ide", "tpAmb") === "2" };
    return {
      ok: true,
      documento: l.nome,
      chave,
      numero: txt(inf, "ide", l.numero),
      emitente: txt(inf, "emit", "xNome"),
      desenhar: () => (l.nome === "DANFE" ? desenharDanfe(dados) : desenharDacte({ ...dados, qrCode: txt(documentos[0], "infCTeSupl", "qrCodCTe") })),
    };
  }
  return recusa("O XML não é de uma NF-e nem de um CT-e completo. Evento, resumo, MDF-e e NFS-e não viram PDF nesta regra.");
}

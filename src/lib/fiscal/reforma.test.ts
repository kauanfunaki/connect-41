import { describe, expect, it } from "vitest";
import { lerXmlFiscal } from "./xml";
import { classificacoesDaNota, completarComAReforma, reformaDaColuna, valorParaOAcervo } from "./reforma";

// Chave com o dígito verificador calculado aqui (módulo 11), com o CNPJ de
// exemplo 11.222.333/0001-81 — não é de cliente.
function chave(modelo: "55" | "57", numero: string): string {
  // cUF + AAMM + CNPJ + modelo + série + número + tpEmis + cNF = 43 dígitos.
  const sem = `35` + `2611` + `11222333000181` + modelo + `001` + numero.padStart(9, "0") + `1` + `00000001`;
  let peso = 2;
  let soma = 0;
  for (let i = 42; i >= 0; i--) {
    soma += Number(sem[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = 11 - (soma % 11);
  return sem + (resto >= 10 ? 0 : resto);
}

function lida(xml: string) {
  const r = lerXmlFiscal(xml);
  if (!r.ok) throw new Error(`esperava sucesso, veio ${r.motivo}: ${r.detalhe}`);
  return r.documento;
}

const itemComIbsCbs = (n: number, p: { cst: string; cClassTrib: string; red?: string }) => `
  <det nItem="${n}">
    <prod><cProd>P${n}</cProd><xProd>PRODUTO ${n}</xProd><NCM>2202100${n}</NCM><CFOP>5102</CFOP></prod>
    <imposto>
      <IBSCBS><CST>${p.cst}</CST><cClassTrib>${p.cClassTrib}</cClassTrib>
        <gIBSCBS><vBC>100.00</vBC>
          <gIBSUF><pIBSUF>0.1000</pIBSUF>${p.red ? `<gRed><pRedAliq>${p.red}</pRedAliq><pAliqEfet>0.0400</pAliqEfet></gRed>` : ""}<vIBSUF>${p.red ? "0.04" : "0.10"}</vIBSUF></gIBSUF>
          <gIBSMun><pIBSMun>0.0000</pIBSMun><vIBSMun>0.00</vIBSMun></gIBSMun>
          <vIBS>${p.red ? "0.04" : "0.10"}</vIBS>
          <gCBS><pCBS>0.9000</pCBS>${p.red ? `<gRed><pRedAliq>${p.red}</pRedAliq><pAliqEfet>0.3600</pAliqEfet></gRed>` : ""}<vCBS>${p.red ? "0.36" : "0.90"}</vCBS></gCBS>
        </gIBSCBS>
      </IBSCBS>
    </imposto>
  </det>`;

function nfe(corpo: string, total = "") {
  return `<?xml version="1.0"?><nfeProc><NFe><infNFe Id="NFe${chave("55", "777")}" versao="4.00">
    <ide><nNF>777</nNF><serie>1</serie><mod>55</mod><dhEmi>2026-11-10T09:00:00-03:00</dhEmi><finNFe>1</finNFe></ide>
    <emit><CNPJ>11222333000181</CNPJ><xNome>EMITENTE DE TESTE</xNome></emit>
    <dest><CNPJ>11444777000161</CNPJ><xNome>DESTINATARIO DE TESTE</xNome></dest>
    ${corpo}
    <total><ICMSTot><vNF>200.00</vNF></ICMSTot>${total}</total>
  </infNFe></NFe></nfeProc>`;
}

const TOTAIS_NFE = `<IBSCBSTot><vBCIBSCBS>200.00</vBCIBSCBS>
  <gIBS><gIBSUF><vDif>0.00</vDif><vDevTrib>0.00</vDevTrib><vIBSUF>0.14</vIBSUF></gIBSUF><gIBSMun><vDif>0.00</vDif><vDevTrib>0.00</vDevTrib><vIBSMun>0.00</vIBSMun></gIBSMun><vIBS>0.14</vIBS><vCredPres>0.00</vCredPres><vCredPresCondSus>0.00</vCredPresCondSus></gIBS>
  <gCBS><vDif>0.00</vDif><vDevTrib>0.00</vDevTrib><vCBS>1.26</vCBS><vCredPres>0.00</vCredPres><vCredPresCondSus>0.00</vCredPresCondSus></gCBS>
</IBSCBSTot><vNFTot>201.40</vNFTot>`;

describe("IBS/CBS da NF-e, item a item", () => {
  it("lê CST, cClassTrib, base, alíquotas, redução e valores de cada item, e os totais", () => {
    const d = lida(nfe(itemComIbsCbs(1, { cst: "000", cClassTrib: "000001" }) + itemComIbsCbs(2, { cst: "200", cClassTrib: "200028", red: "60.0000" }), TOTAIS_NFE));
    const r = d.ibsCbs!;
    expect(r.documento).toBe("NFE");
    expect(r.itens).toHaveLength(2);
    expect(r.itens[0]).toMatchObject({
      numero: 1,
      codigo: "P1",
      descricao: "PRODUTO 1",
      ncm: "22021001",
      cst: "000",
      cClassTrib: "000001",
      base: "100.00",
      ibsUf: { aliquota: "0.1000", reducao: null, aliquotaEfetiva: "0.1000", valor: "0.10" },
      ibsMun: { aliquota: "0.0000", valor: "0.00" },
      ibs: "0.10",
      cbs: { aliquota: "0.9000", aliquotaEfetiva: "0.9000", valor: "0.90" },
      impostoSeletivo: null,
    });
    expect(r.itens[1]).toMatchObject({
      cst: "200",
      cClassTrib: "200028",
      ibsUf: { aliquota: "0.1000", reducao: "60.0000", aliquotaEfetiva: "0.0400", valor: "0.04" },
      cbs: { reducao: "60.0000", aliquotaEfetiva: "0.3600", valor: "0.36" },
    });
    expect(r.totais).toEqual({
      base: "200.00",
      ibsUf: "0.14",
      ibsMun: "0.00",
      ibs: "0.14",
      cbs: "1.26",
      impostoSeletivo: null,
      creditoPresumidoIbs: "0.00",
      creditoPresumidoCbs: "0.00",
      totalComTributos: "201.40",
    });
    // Os totais de sempre continuam vindo do IBSCBSTot.
    expect(d.valorIbs).toBe("0.14");
    expect(d.valorCbs).toBe("1.26");
    expect(classificacoesDaNota(r)).toEqual(["000001", "200028"]);
  });

  it("lê o Imposto Seletivo do item e o total do ISTot", () => {
    const det = `<det nItem="1"><prod><cProd>B1</cProd><xProd>BEBIDA</xProd><NCM>22030000</NCM><CFOP>5102</CFOP></prod>
      <imposto><IS><CSTIS>000</CSTIS><cClassTribIS>000001</cClassTribIS><vBCIS>50.00</vBCIS><pIS>10.0000</pIS><vIS>5.00</vIS></IS></imposto></det>`;
    const r = lida(nfe(det, `<ISTot><vIS>5.00</vIS></ISTot>`)).ibsCbs!;
    expect(r.itens[0].impostoSeletivo).toEqual({ cst: "000", cClassTrib: "000001", base: "50.00", aliquota: "10.0000", valor: "5.00" });
    expect(r.itens[0].cst).toBeNull();
    expect(r.totais.impostoSeletivo).toBe("5.00");
  });

  it("item sem grupo da reforma fica de fora; nota sem nenhum grupo vem null", () => {
    const semGrupo = `<det nItem="1"><prod><cProd>X</cProd><xProd>X</xProd><NCM>01010101</NCM><CFOP>5102</CFOP></prod><imposto><ICMS/></imposto></det>`;
    expect(lida(nfe(semGrupo)).ibsCbs).toBeNull();
    const r = lida(nfe(semGrupo + itemComIbsCbs(2, { cst: "000", cClassTrib: "000001" }))).ibsCbs!;
    expect(r.itens.map((i) => i.numero)).toEqual([2]);
    expect(r.totais.ibs).toBeNull();
  });

  it("código fora do formato não passa (CST com 3 e cClassTrib com 6 números)", () => {
    const r = lida(nfe(itemComIbsCbs(1, { cst: "0X0", cClassTrib: "12345" }))).ibsCbs!;
    expect(r.itens[0].cst).toBeNull();
    expect(r.itens[0].cClassTrib).toBeNull();
  });
});

const nfseNacional = (reforma: boolean) => `<?xml version="1.0"?>
<NFSe xmlns="http://www.sped.fazenda.gov.br/nfse"><infNFSe>
  <nNFSe>3030</nNFSe>
  <dhProc>2026-11-06T08:00:00-03:00</dhProc>
  <emit><CNPJ>11222333000181</CNPJ><xNome>PRESTADORA EXEMPLO LTDA</xNome></emit>
  <valores><vISSQN>25.00</vISSQN></valores>
  ${reforma ? `<IBSCBS><cLocalidadeIncid>4314902</cLocalidadeIncid><xLocalidadeIncid>Porto Alegre</xLocalidadeIncid>
    <valores><vBC>1000.00</vBC>
      <uf><pIBSUF>0.1000</pIBSUF><pRedAliqUF>60.0000</pRedAliqUF><pAliqEfetUF>0.0400</pAliqEfetUF></uf>
      <mun><pIBSMun>0.0000</pIBSMun><pAliqEfetMun>0.0000</pAliqEfetMun></mun>
      <fed><pCBS>0.9000</pCBS><pRedAliqCBS>60.0000</pRedAliqCBS><pAliqEfetCBS>0.3600</pAliqEfetCBS></fed>
    </valores>
    <totCIBS><vTotNF>1004.00</vTotNF>
      <gIBS><vIBSTot>0.40</vIBSTot><gIBSUFTot><vIBSUF>0.40</vIBSUF></gIBSUFTot><gIBSMunTot><vIBSMun>0.00</vIBSMun></gIBSMunTot></gIBS>
      <gCBS><vCBS>3.60</vCBS></gCBS>
    </totCIBS>
  </IBSCBS>` : ""}
  <DPS><infDPS>
    <serie>5</serie><nDPS>91</nDPS><dCompet>2026-11-01</dCompet>
    <toma><CNPJ>11444777000161</CNPJ><xNome>TOMADORA EXEMPLO LTDA</xNome></toma>
    <serv><cServ><cTribNac>080101</cTribNac><xDescServ>ENSINO</xDescServ><cNBS>122011200</cNBS></cServ></serv>
    <valores><vServPrest><vServ>1000.00</vServ></vServPrest></valores>
    ${reforma ? `<IBSCBS><indFinal>0</indFinal><cIndOp>030101</cIndOp><valores><trib><CST>200</CST><cClassTrib>200028</cClassTrib></trib></valores></IBSCBS>` : ""}
  </infDPS></DPS>
</infNFSe></NFSe>`;

describe("IBS/CBS da NFS-e do padrão nacional", () => {
  it("junta o declarado na DPS (CST, cClassTrib, NBS) com o calculado pelo sistema nacional", () => {
    const d = lida(nfseNacional(true));
    const r = d.ibsCbs!;
    expect(r.documento).toBe("NFSE");
    expect(r.nbs).toBe("122011200");
    expect(r.codigoTributacaoNacional).toBe("080101");
    expect(r.localidadeIncidencia).toEqual({ codigo: "4314902", nome: "Porto Alegre" });
    expect(r.itens).toEqual([
      {
        numero: 1,
        codigo: null,
        descricao: null,
        ncm: null,
        cst: "200",
        cClassTrib: "200028",
        base: "1000.00",
        ibsUf: { aliquota: "0.1000", reducao: "60.0000", aliquotaEfetiva: "0.0400", valor: "0.40" },
        ibsMun: { aliquota: "0.0000", reducao: null, aliquotaEfetiva: "0.0000", valor: "0.00" },
        ibs: "0.40",
        cbs: { aliquota: "0.9000", reducao: "60.0000", aliquotaEfetiva: "0.3600", valor: "3.60" },
        impostoSeletivo: null,
      },
    ]);
    expect(r.totais.totalComTributos).toBe("1004.00");
    expect(d.valorIbs).toBe("0.40");
    expect(d.valorCbs).toBe("3.60");
  });

  it("nota nacional sem o grupo da reforma: sem IBS/CBS, e o resto da leitura não muda", () => {
    const d = lida(nfseNacional(false));
    expect(d.ibsCbs).toBeUndefined();
    expect(d.valorIbs).toBeUndefined();
    expect(d.valorTotal).toBe("1000.00");
  });
});

describe("IBS/CBS do CT-e", () => {
  const cte = (imp: string) => `<?xml version="1.0"?><cteProc><CTe><infCte Id="CTe${chave("57", "888")}">
    <ide><nCT>888</nCT><serie>1</serie><CFOP>5353</CFOP><dhEmi>2026-11-10T09:00:00-03:00</dhEmi></ide>
    <emit><CNPJ>11222333000181</CNPJ><xNome>TRANSPORTADORA DE TESTE</xNome></emit>
    <dest><CNPJ>11444777000161</CNPJ><xNome>DESTINATARIO</xNome></dest>
    <vPrest><vTPrest>500.00</vTPrest></vPrest>
    <imp><ICMS/>${imp}</imp>
  </infCte></CTe></cteProc>`;

  it("lê o grupo IBSCBS do imp e o vTotDFe", () => {
    const d = lida(cte(`<IBSCBS><CST>000</CST><cClassTrib>000001</cClassTrib><gIBSCBS><vBC>500.00</vBC>
      <gIBSUF><pIBSUF>0.1000</pIBSUF><vIBSUF>0.50</vIBSUF></gIBSUF><gIBSMun><pIBSMun>0.0000</pIBSMun><vIBSMun>0.00</vIBSMun></gIBSMun>
      <vIBS>0.50</vIBS><gCBS><pCBS>0.9000</pCBS><vCBS>4.50</vCBS></gCBS></gIBSCBS></IBSCBS><vTotDFe>505.00</vTotDFe>`));
    expect(d.ibsCbs).toMatchObject({ documento: "CTE", itens: [{ cst: "000", cClassTrib: "000001", base: "500.00", ibs: "0.50" }], totais: { cbs: "4.50", totalComTributos: "505.00" } });
    expect(d.valorIbs).toBe("0.50");
    expect(d.valorCbs).toBe("4.50");
  });

  it("CT-e sem o grupo: nada", () => {
    expect(lida(cte("")).ibsCbs).toBeUndefined();
  });
});

describe("para o acervo", () => {
  it("valorParaOAcervo só deixa o que cabe no Decimal(12,2)", () => {
    expect(valorParaOAcervo("12.30")).toBe("12.30");
    expect(valorParaOAcervo("0.1000")).toBeNull();
    expect(valorParaOAcervo("99999999999.00")).toBeNull();
    expect(valorParaOAcervo(null)).toBeNull();
  });

  it("completarComAReforma: só preenche o que falta na nota antiga", () => {
    const d = lida(nfe(itemComIbsCbs(1, { cst: "000", cClassTrib: "000001" }), TOTAIS_NFE));
    // Nota antiga sem nada: ganha o detalhe e os totais.
    expect(completarComAReforma({ ibsCbs: null, valorIbs: null, valorCbs: null }, d)).toEqual({ ibsCbs: d.ibsCbs, valorIbs: "0.14", valorCbs: "1.26" });
    // Com os totais já gravados (vieram da leitura de 19/11): não mexe neles.
    expect(completarComAReforma({ ibsCbs: null, valorIbs: "0.14", valorCbs: "1.26" }, d)).toEqual({ ibsCbs: d.ibsCbs });
    // Já tem o detalhe: nada.
    expect(completarComAReforma({ ibsCbs: JSON.parse(JSON.stringify(d.ibsCbs)), valorIbs: null, valorCbs: null }, d)).toBeNull();
    // XML sem a reforma: nada.
    expect(completarComAReforma({ ibsCbs: null, valorIbs: null, valorCbs: null }, { ibsCbs: null })).toBeNull();
  });

  it("reformaDaColuna aceita só o formato versão 1", () => {
    const r = lida(nfe(itemComIbsCbs(1, { cst: "000", cClassTrib: "000001" }), TOTAIS_NFE)).ibsCbs!;
    expect(reformaDaColuna(JSON.parse(JSON.stringify(r)))).toEqual(r);
    expect(reformaDaColuna({ versao: 2, itens: [], totais: {} })).toBeNull();
    expect(reformaDaColuna(null)).toBeNull();
    expect(reformaDaColuna("texto")).toBeNull();
  });
});

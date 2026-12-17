// Dinheiro e números para as regras da pasta, em centavos inteiros
// (17/12/2026, FUN-1420).

const BR = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 123456 → "1.234,56". */
export function centavosEmReais(centavos: number): string {
  return BR.format(centavos / 100);
}

/** "1.234,56", "1234,56" ou "R$ 1.234,56" → 123456. `null` no que não é valor. */
export function lerReais(texto: string | null | undefined): number | null {
  const limpo = (texto ?? "").replace(/R\$/i, "").replace(/\s/g, "");
  const m = /^(-?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(limpo);
  if (!m) return null;
  const centavos = Number(m[2].replace(/\./g, "")) * 100 + Number((m[3] ?? "").padEnd(2, "0"));
  if (!Number.isSafeInteger(centavos)) return null;
  return m[1] ? -centavos : centavos;
}

/** CNPJ ou CPF com pontuação; o que não é nenhum dos dois volta como veio. */
export function documentoFormatado(documento: string | null | undefined): string {
  const d = (documento ?? "").replace(/[.\-/\s]/g, "");
  if (d.length === 14) return d.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, "$1.$2.$3/$4-$5");
  if (d.length === 11) return d.replace(/^(.{3})(.{3})(.{3})(.{2})$/, "$1.$2.$3-$4");
  return documento ?? "";
}

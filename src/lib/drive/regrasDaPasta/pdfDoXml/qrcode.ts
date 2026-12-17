// O QR Code do DACTE (17/12/2026, FUN-1420): o manual do CT-e pede o QR ao lado
// do código de barras. Codificador do padrão ISO/IEC 18004 no que ele usa —
// texto em bytes, correção de erro M, versões 1 a 20 (até 666 bytes; o endereço
// de consulta do CT-e tem uns 150) —, sem dependência nova.
//
// Puro: recebe o texto, devolve a grade de módulos (true = preto).

/** Por versão, no nível M: bytes de correção por bloco e quantidade de blocos. */
const CORRECAO_POR_BLOCO = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26];
const BLOCOS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16];
const NIVEL_M = 0;

// ─── Corpo de Galois GF(256), polinômio 0x11D ────────────────────────────────

export function multiplicar(a: number, b: number): number {
  let r = 0;
  for (let i = 7; i >= 0; i--) {
    r = (r << 1) ^ ((r >>> 7) * 0x11d);
    r ^= ((b >>> i) & 1) * a;
  }
  return r;
}

/** Os bytes de correção (Reed-Solomon) de um bloco. */
function correcao(dados: readonly number[], quantos: number): number[] {
  const divisor = new Array<number>(quantos).fill(0);
  divisor[quantos - 1] = 1;
  let raiz = 1;
  for (let i = 0; i < quantos; i++) {
    for (let j = 0; j < quantos; j++) divisor[j] = multiplicar(divisor[j], raiz) ^ (divisor[j + 1] ?? 0);
    raiz = multiplicar(raiz, 2);
  }
  const resto = new Array<number>(quantos).fill(0);
  for (const d of dados) {
    const fator = d ^ resto.shift()!;
    resto.push(0);
    divisor.forEach((c, i) => (resto[i] ^= multiplicar(c, fator)));
  }
  return resto;
}

// ─── Capacidade ──────────────────────────────────────────────────────────────

/** Os centros dos padrões de alinhamento, em cada eixo. */
function alinhamentos(versao: number): number[] {
  if (versao === 1) return [];
  const quantos = Math.floor(versao / 7) + 2;
  const passo = Math.floor((versao * 8 + quantos * 3 + 5) / (quantos * 4 - 4)) * 2;
  const centros = [6];
  for (let pos = versao * 4 + 10; centros.length < quantos; pos -= passo) centros.splice(1, 0, pos);
  return centros;
}

/** Quantos bytes cabem na versão, contando dados e correção. */
function bytesDaVersao(versao: number): number {
  let modulos = (16 * versao + 128) * versao + 64;
  if (versao >= 2) {
    const n = Math.floor(versao / 7) + 2;
    modulos -= (25 * n - 10) * n - 55;
    if (versao >= 7) modulos -= 36;
  }
  return modulos >>> 3;
}

export type QrCode = { grade: boolean[][]; versao: number; mascara: number; reservado: boolean[][] };

export function gerarQrCode(texto: string): QrCode {
  const bytes = [...new TextEncoder().encode(texto)];
  let versao = 1;
  const bytesDeDados = (v: number) => bytesDaVersao(v) - CORRECAO_POR_BLOCO[v - 1] * BLOCOS[v - 1];
  const bitsDoTamanho = (v: number) => (v < 10 ? 8 : 16);
  while (4 + bitsDoTamanho(versao) + bytes.length * 8 > bytesDeDados(versao) * 8) {
    if (++versao > BLOCOS.length) throw new Error("Texto grande demais para o QR Code.");
  }

  // Modo byte (0100), o tamanho, os bytes, o fim e o enchimento 0xEC/0x11.
  const bits: number[] = [];
  const por = (valor: number, n: number) => {
    for (let i = n - 1; i >= 0; i--) bits.push((valor >>> i) & 1);
  };
  por(4, 4);
  por(bytes.length, bitsDoTamanho(versao));
  bytes.forEach((b) => por(b, 8));
  const cabem = bytesDeDados(versao) * 8;
  por(0, Math.min(4, cabem - bits.length));
  por(0, (8 - (bits.length % 8)) % 8);
  for (let enche = 0xec; bits.length < cabem; enche ^= 0xec ^ 0x11) por(enche, 8);
  const dados = Array.from({ length: bits.length / 8 }, (_, i) => bits.slice(i * 8, i * 8 + 8).reduce((v, b) => (v << 1) | b, 0));

  // Os blocos, com a correção de cada um, intercalados.
  const blocos = BLOCOS[versao - 1];
  const daCorrecao = CORRECAO_POR_BLOCO[versao - 1];
  const total = bytesDaVersao(versao);
  const curtos = blocos - (total % blocos);
  const tamanhoCurto = Math.floor(total / blocos) - daCorrecao;
  const partes: { dados: number[]; correcao: number[] }[] = [];
  for (let i = 0, k = 0; i < blocos; i++) {
    const parte = dados.slice(k, k + tamanhoCurto + (i < curtos ? 0 : 1));
    k += parte.length;
    partes.push({ dados: parte, correcao: correcao(parte, daCorrecao) });
  }
  const sequencia: number[] = [];
  for (let i = 0; i <= tamanhoCurto; i++) for (const p of partes) if (i < p.dados.length) sequencia.push(p.dados[i]);
  for (let i = 0; i < daCorrecao; i++) for (const p of partes) sequencia.push(p.correcao[i]);

  // ─── Desenho ───
  const lado = versao * 4 + 17;
  const grade = Array.from({ length: lado }, () => new Array<boolean>(lado).fill(false));
  const reservado = Array.from({ length: lado }, () => new Array<boolean>(lado).fill(false));
  const marcar = (x: number, y: number, preto: boolean) => {
    grade[y][x] = preto;
    reservado[y][x] = true;
  };
  for (let i = 0; i < lado; i++) {
    marcar(6, i, i % 2 === 0);
    marcar(i, 6, i % 2 === 0);
  }
  for (const [cx, cy] of [[3, 3], [lado - 4, 3], [3, lado - 4]]) {
    for (let dy = -4; dy <= 4; dy++)
      for (let dx = -4; dx <= 4; dx++) {
        const [x, y, d] = [cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy))];
        if (x >= 0 && x < lado && y >= 0 && y < lado) marcar(x, y, d !== 2 && d !== 4);
      }
  }
  const centros = alinhamentos(versao);
  const ultimo = centros.length - 1;
  centros.forEach((cx, i) =>
    centros.forEach((cy, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === ultimo) || (i === ultimo && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) marcar(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    })
  );
  const formato = (mascara: number) => {
    const valor = (NIVEL_M << 3) | mascara;
    let resto = valor;
    for (let i = 0; i < 10; i++) resto = (resto << 1) ^ ((resto >>> 9) * 0x537);
    const b = ((valor << 10) | resto) ^ 0x5412;
    const bit = (i: number) => ((b >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) marcar(8, i, bit(i));
    marcar(8, 7, bit(6));
    marcar(8, 8, bit(7));
    marcar(7, 8, bit(8));
    for (let i = 9; i < 15; i++) marcar(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) marcar(lado - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) marcar(8, lado - 15 + i, bit(i));
    marcar(8, lado - 8, true);
  };
  formato(0);
  if (versao >= 7) {
    let resto = versao;
    for (let i = 0; i < 12; i++) resto = (resto << 1) ^ ((resto >>> 11) * 0x1f25);
    const b = (versao << 12) | resto;
    for (let i = 0; i < 18; i++) {
      const preto = ((b >>> i) & 1) === 1;
      const [a, c] = [lado - 11 + (i % 3), Math.floor(i / 3)];
      marcar(a, c, preto);
      marcar(c, a, preto);
    }
  }

  // Os dados em zigue-zague, de baixo para cima, da direita para a esquerda.
  let i = 0;
  for (let direita = lado - 1; direita >= 1; direita -= 2) {
    if (direita === 6) direita = 5;
    for (let v = 0; v < lado; v++)
      for (let j = 0; j < 2; j++) {
        const x = direita - j;
        const y = ((direita + 1) & 2) === 0 ? lado - 1 - v : v;
        if (reservado[y][x] || i >= sequencia.length * 8) continue;
        grade[y][x] = ((sequencia[i >>> 3] >>> (7 - (i & 7))) & 1) === 1;
        i++;
      }
  }

  // A máscara com a menor penalidade: sem trechos longos de uma cor só.
  const aplicar = (m: number) => {
    for (let y = 0; y < lado; y++) for (let x = 0; x < lado; x++) if (!reservado[y][x] && MASCARAS[m](x, y)) grade[y][x] = !grade[y][x];
  };
  let melhor = { mascara: 0, penalidade: Number.POSITIVE_INFINITY };
  for (let m = 0; m < 8; m++) {
    aplicar(m);
    formato(m);
    const p = penalidade(grade);
    if (p < melhor.penalidade) melhor = { mascara: m, penalidade: p };
    aplicar(m);
  }
  aplicar(melhor.mascara);
  formato(melhor.mascara);
  return { grade, versao, mascara: melhor.mascara, reservado };
}

export const MASCARAS: readonly ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

function penalidade(grade: readonly boolean[][]): number {
  const lado = grade.length;
  let soma = 0;
  const linhas = [...grade.map((l) => l.map((b) => (b ? "1" : "0")).join("")), ...grade.map((_, x) => grade.map((l) => (l[x] ? "1" : "0")).join(""))];
  for (const l of linhas) {
    for (const m of l.matchAll(/0{5,}|1{5,}/g)) soma += m[0].length - 2;
    for (const padrao of ["10111010000", "00001011101"]) for (let k = l.indexOf(padrao); k >= 0; k = l.indexOf(padrao, k + 1)) soma += 40;
  }
  for (let y = 0; y < lado - 1; y++)
    for (let x = 0; x < lado - 1; x++) if (grade[y][x] === grade[y][x + 1] && grade[y][x] === grade[y + 1][x] && grade[y][x] === grade[y + 1][x + 1]) soma += 3;
  const pretos = grade.reduce((s, l) => s + l.filter(Boolean).length, 0);
  return soma + Math.floor(Math.abs(pretos * 20 - lado * lado * 10) / (lado * lado)) * 10;
}

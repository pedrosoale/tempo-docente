// Exportação CSV do SARESP: mesmos dados oficiais da tabela, formatados como na tela, sem a antiga
// coluna interpretativa e sem texto que uma planilha possa executar. O arquivo é gravado, relido em
// bytes e interpretado por um leitor de CSV próprio do teste.
import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CSV_BOM, CSV_DECIMALS, formatCsvNumber, formatNumber, makeComparison, neutralizeCsvText, REFERENCE_HEADERS, toCsv } from "../lib/saresp/analysis.ts";

const PERCENT = "Variação calculada pelo Tempo Docente (%)";
const DIFFERENCE = "Diferença calculada pelo Tempo Docente (pontos)";
const HEADER = `Escola;Codigo;Regiao;Serie/Ano;Componente;Periodo;Rede;Prof 2024;Prof 2025;${DIFFERENCE};${PERCENT};${REFERENCE_HEADERS.join(";")}`;
// Sem referências: as colunas de comparação ficam vazias, com o motivo escrito (ver saresp-periodos.test.mjs).
const NO_REFERENCES = { status: "ready", byPeriod: new Map() };
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const NUMERIC_CELL = /^(-?\d+,\d)?$/;

// Lê o CSV como uma planilha leria: campos entre aspas, ";" como separador e "" como aspas literal.
function parse(csv) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < csv.length; i++) {
    const char = csv[i];
    if (quoted) {
      if (char === '"' && csv[i + 1] === '"') field += csv[i++];
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ";") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      rows.push([...row, field]);
      row = [];
      field = "";
    } else field += char;
  }
  assert.equal(quoted, false, "unterminated quoted field");
  return [...rows, [...row, field]];
}

const toNumber = (cell) => Number(cell.replace(",", "."));

const raw = (year, medprof, extra = {}) => ({
  year,
  medprof,
  codesc: "1",
  nomesc: 'ESCOLA FICTICIA "ÁGUA; VIVA"',
  rede: "Rede Estadual",
  codrmet: "3",
  serieAno: "5º Ano EF",
  periodo: "GERAL",
  componente: "LÍNGUA PORTUGUESA",
  ...extra,
});

test("the export has exactly the official columns and no interpretive one", () => {
  const csv = toCsv(makeComparison([raw(2024, 200), raw(2025, 215)]), NO_REFERENCES);
  assert.equal(csv.split("\n")[0], HEADER);
  assert.doesNotMatch(csv, /Status|Destaque|recupera|Aten[çc][ãa]o|Prioridade|Diagn[óo]stico|ranking|Evolu[çc]|Pequena varia|acima|abaixo/i);
  // Antes das colunas de referência, só o que já havia: nada de média.
  assert.doesNotMatch(csv.split("\n")[0].split(";").slice(0, 11).join(";"), /m[ée]dia|recorte/i);
  assert.doesNotMatch(csv, /public\/data|\.json|[A-Z]:\\/);
});

test("numbers are written like on screen: one decimal, comma, no binary residue and no signed zero", () => {
  assert.equal(CSV_DECIMALS, 1);
  const cases = [
    ["positive integer", 200, "200,0"],
    ["negative integer", -7, "-7,0"],
    ["positive decimal", 14.3, "14,3"],
    ["negative decimal", -9.4, "-9,4"],
    ["zero", 0, "0,0"],
    ["negative zero", -0, "0,0"],
    ["negative value that rounds to zero", -0.00000001, "0,0"],
    ["positive value that rounds to zero", 0.04, "0,0"],
    ["binary residue", 167.1 - 183.2, "-16,1"],
    ["positive binary residue", 215.1 - 197.7, "17,4"],
    ["already at the official precision", 266.1, "266,1"],
    ["no thousands separator", 1234.5, "1234,5"],
    ["missing", null, ""],
    ["undefined", undefined, ""],
    ["not a number", Number.NaN, ""],
  ];
  assert.equal(String(167.1 - 183.2), "-16.099999999999994", "the residue case is the real one");
  for (const [name, value, expected] of cases) assert.equal(formatCsvNumber(value), expected, name);
  // A tela e o arquivo usam a mesma regra (a tela separa milhares).
  for (const [, value, expected] of cases) {
    if (Number.isFinite(value) && Math.abs(value) < 1000) assert.equal(formatNumber(value), expected);
  }
});

test("one line per school × grade × period × subject, keeping accents, quotes and separators", () => {
  const rows = [
    raw(2024, 200),
    raw(2025, 215),
    raw(2025, 190.5, { periodo: "MANHÃ" }),
    raw(2024, 180, { componente: "MATEMÁTICA", serieAno: "9º Ano EF" }),
  ];
  const detailed = makeComparison(rows);
  const [header, ...lines] = parse(toCsv(detailed, NO_REFERENCES));

  assert.equal(lines.length, 3);
  assert.equal(lines.length, detailed.length);
  for (const line of lines) assert.equal(line.length, header.length);
  const cells = lines.map((line) => Object.fromEntries(header.map((name, i) => [name, line[i]])));
  assert.ok(cells.every((cell) => cell.Escola === 'ESCOLA FICTICIA "ÁGUA; VIVA"' && cell.Codigo === "1" && cell.Regiao === "3" && cell.Rede === "Rede Estadual"));
  assert.deepEqual(
    cells.map((cell) => [cell["Serie/Ano"], cell.Componente, cell.Periodo, cell["Prof 2024"], cell["Prof 2025"]]),
    [
      ["5º Ano EF", "LÍNGUA PORTUGUESA", "GERAL", "200,0", "215,0"],
      ["5º Ano EF", "LÍNGUA PORTUGUESA", "MANHÃ", "", "190,5"],
      ["9º Ano EF", "MATEMÁTICA", "GERAL", "180,0", ""],
    ]
  );
  assert.deepEqual([cells[0][DIFFERENCE], cells[0][PERCENT]], ["15,0", "7,5"]);
  // Sem os dois anos não há diferença nem percentual: campos vazios, nunca zero.
  assert.deepEqual(cells.slice(1).map((cell) => [cell[DIFFERENCE], cell[PERCENT]]), [["", ""], ["", ""]]);
  // Formatar a saída não altera os números usados nos cálculos.
  assert.deepEqual([detailed[0].prof2024, detailed[0].prof2025, detailed[0].diff], [200, 215, 15]);
});

test("text that a spreadsheet would run as a formula is neutralised, numbers are not", () => {
  const dangerous = ["=1+1", "+1+1", "-1+2", "@SUM(1)", "\t=1", "\r=1", "\n=1", "＝1+1", "＋1", "－1", "＠SUM(1)"];
  for (const value of dangerous) assert.equal(neutralizeCsvText(value), `'${value}`, JSON.stringify(value));
  for (const value of ["ESCOLA - ANEXO", "E.E. = TESTE", "1", "", "5º Ano EF"]) assert.equal(neutralizeCsvText(value), value);

  const rows = dangerous.flatMap((name, i) => [
    raw(2024, 200, { codesc: String(i + 1), nomesc: name, rede: name, codrmet: name }),
    raw(2025, 180, { codesc: String(i + 1), nomesc: name, rede: name, codrmet: name }),
  ]);
  const [header, ...lines] = parse(toCsv(makeComparison(rows), NO_REFERENCES));
  assert.equal(lines.length, dangerous.length);
  for (const line of lines) {
    assert.equal(line.length, header.length);
    for (const index of [0, 2, 6]) assert.match(line[index], /^'/);
    assert.deepEqual(line.slice(7, 11), ["200,0", "180,0", "-20,0", "-10,0"]);
  }
});

test("as a file: BOM, UTF-8, constant columns and every school's published values, with no residue", () => {
  const index = JSON.parse(read("public/data/saresp/schools-index.json"));
  const published = [];
  const rows = index.flatMap((entry) => {
    const partition = JSON.parse(read(`public/data/saresp/schools/${entry.codesc}.json`));
    for (const row of partition) published.push(`${entry.codesc}|${row.year}|${row.serieAno}|${row.componente}|${row.periodo}|${row.medprof}`);
    return makeComparison(partition.map((row) => ({ ...row, ...entry })));
  });

  const folder = mkdtempSync(join(tmpdir(), "saresp-csv-"));
  try {
    const file = join(folder, "comparativo.csv");
    writeFileSync(file, `${CSV_BOM}${toCsv(rows, NO_REFERENCES)}`, "utf8");
    const bytes = readFileSync(file);
    assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
    const content = new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(3));
    const [header, ...lines] = parse(content);

    assert.equal(header.join(";"), HEADER);
    assert.equal(lines.length, rows.length);
    const exported = [];
    const problems = [];
    let ties = 0;
    const check = (condition, line, what) => condition || problems.push(`${what}: ${line.join(";")}`);
    for (const line of lines) {
      check(line.length === 16, line, "column count");
      check(!line.slice(0, 7).some((cell) => /^[=+\-@\t\r]/.test(cell)), line, "formula-like text");
      const [p2024, p2025, diff, percent] = line.slice(7);
      check(line[11] === "" && line[13] === "" && line[14] === "", line, "reference without data");
      check([p2024, p2025, diff, percent].every((cell) => NUMERIC_CELL.test(cell) && cell !== "-0,0"), line, "number format");
      if (p2024) exported.push(`${line[1]}|2024|${line[3]}|${line[4]}|${line[5]}|${toNumber(p2024)}`);
      if (p2025) exported.push(`${line[1]}|2025|${line[3]}|${line[4]}|${line[5]}|${toNumber(p2025)}`);
      if (p2024 && p2025) {
        // Conta exata em décimos: a diferença escrita é a dos dois valores publicados.
        const tenths = Math.round(toNumber(p2025) * 10) - Math.round(toNumber(p2024) * 10);
        check(Math.round(toNumber(diff) * 10) === tenths, line, "difference");
        // Percentual em décimos, em aritmética inteira: a metade vai para longe do zero.
        const base = Math.round(toNumber(p2024) * 10);
        const exact = Math.sign(tenths) * Math.floor((2 * Math.abs(tenths) * 1000 + base) / (2 * base));
        if ((2 * Math.abs(tenths) * 1000) % (2 * base) === base) ties++;
        check(Math.round(toNumber(percent) * 10) === exact, line, "percentage");
      } else check(diff === "" && percent === "", line, "difference without both years");
    }
    assert.deepEqual(problems.slice(0, 5), []);
    assert.ok(ties > 0, "the data has exact ties, so the rounding rule is exercised");
    assert.equal(exported.length, published.length);
    assert.ok(exported.sort().join("\n") === published.sort().join("\n"), "exported values differ from the published ones");
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("the percentage column says it is a Tempo Docente calculation, and the README documents it", () => {
  const header = toCsv([], NO_REFERENCES).split("\n")[0].split(";");
  assert.equal(header[10], PERCENT);
  for (const part of ["Variação", "calculada pelo Tempo Docente", "(%)"]) assert.ok(header[10].includes(part), part);
  for (const bare of ["Variação", "Variacao %", "Evolução", "Diferença", "Diferenca", "%", "Status"]) assert.ok(!header.includes(bare), bare);

  const readme = read("README.md").replace(/\s+/g, " ");
  const section = readme.slice(readme.indexOf("### Variação percentual no CSV"), readme.indexOf("### Metodologia do benchmark"));
  for (const part of [
    PERCENT,
    "não é publicada pela fonte",
    "O que é oficial",
    "(medprof de 2025 − medprof de 2024) ÷ medprof de 2024 × 100",
    "Ausência",
    "Divisão por zero",
    "uma casa decimal",
    "longe do zero",
    "Zero negativo",
    "não é classificação e não indica causa, mérito ou responsabilidade",
  ]) {
    assert.ok(section.includes(part), `README is missing ${part}`);
  }
});

test("derived columns are named as Tempo Docente calculations and official columns are not", () => {
  const header = toCsv([], NO_REFERENCES).split("\n")[0].split(";");
  assert.deepEqual(header.slice(9, 11), [DIFFERENCE, PERCENT]);
  assert.deepEqual(
    header.filter((name) => name.includes("calculada pelo Tempo Docente")),
    [DIFFERENCE, PERCENT, REFERENCE_HEADERS[0], REFERENCE_HEADERS[3]]
  );
  // A coluna da média diz que não é a oficial.
  assert.match(REFERENCE_HEADERS[0], /calculada pelo Tempo Docente \(não é a média oficial da SEDUC-SP\)$/);
  // Nenhuma coluna com diferença ou variação fica sem dizer quem calculou, e nada se diz oficial.
  for (const name of header) {
    if (/difere|varia|mudan|evolu/i.test(name)) assert.match(name, /calculada pelo Tempo Docente/, name);
    if (name !== REFERENCE_HEADERS[0]) assert.doesNotMatch(name, /oficial|SEDUC|status|situa/i, name);
  }
  const readme = read("README.md");
  assert.ok(readme.includes(`\`${DIFFERENCE.split(" (")[0]}`), "README names the points column");
  assert.doesNotMatch(readme, /`Diferenca`/);
});

test("the button writes a UTF-8 file with BOM, under a neutral name", () => {
  assert.equal(CSV_BOM.codePointAt(0), 0xfeff);
  const report = read("app/saresp/components/SarespReport.tsx");
  assert.match(report, /downloadFile\("comparativo-saresp-filtrado\.csv", `\$\{CSV_BOM\}\$\{toCsv\(comparison, references, filters\.year\)\}`, "text\/csv;charset=utf-8"\)/);
});

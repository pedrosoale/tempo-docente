// Gerador do SARESP: quais períodos entram em period-benchmarks.json. Roda o script de verdade (geração
// completa, --benchmarks-only e --check) em diretórios temporários, com CSVs fictícios — os dados do
// projeto não são tocados.
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = join(ROOT, "scripts/saresp/build-data.mjs");
const REAL = join(ROOT, "public/data/saresp");

// Impressão digital dos JSON do projeto, tirada antes de qualquer execução do gerador.
const realFiles = () =>
  readdirSync(REAL)
    .filter((file) => file.endsWith(".json"))
    .sort()
    .map((file) => [file, createHash("sha256").update(readFileSync(join(REAL, file))).digest("hex"), statSync(join(REAL, file)).mtimeMs]);
const realBefore = realFiles();

const temporary = [];
after(() => temporary.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

// Três escolas fictícias. [código, rede, período, proficiência 2024, proficiência 2025] — 9º ano, Matemática.
const CURRENT = [
  ["1", "Rede Estadual", "GERAL", 250, 260],
  ["1", "Rede Estadual", "MANHÃ", 255, 262],
  ["1", "Rede Estadual", "TARDE", 240, 250],
  ["2", "Rede Municipal", "GERAL", 230, 240],
  ["2", "Rede Municipal", "MANHÃ", 232, 244],
  ["2", "Rede Municipal", "NOITE", 200, 210],
  ["3", "Rede Municipal", "GERAL", 270, 280],
  ["3", "Rede Municipal", "TARDE", 268, 276],
];
const INTEGRAL = [...CURRENT, ["1", "Rede Estadual", "INTEGRAL", 300, 310], ["3", "Rede Municipal", "INTEGRAL", 320, 332]];

const HEADER = "DEPADM;DEPBOL;NOMEDEPBOL;CODRMET;CODESC;NOMESC;SERIE_ANO;COD_PER;PERIODO;CO_COMP;DS_COMP;MEDPROF";
const csv = (rows, column) =>
  [HEADER, ...rows.map((row) => `1;1;${row[1]};1;${row[0]};ESCOLA FICTICIA ${row[0]};9º Ano EF;1;${row[2]};2;MATEMÁTICA;${row[column]}`)].join("\n");

function run(cwd, ...flags) {
  return spawnSync(process.execPath, ["--experimental-strip-types", SCRIPT, ...flags], { cwd, encoding: "utf8" });
}

// Geração completa sobre CSVs fictícios.
function generate(rows) {
  const dir = mkdtempSync(join(tmpdir(), "saresp-gerador-"));
  temporary.push(dir);
  const source = join(dir, "data/saresp/source");
  mkdirSync(source, { recursive: true });
  writeFileSync(join(source, "saresp-2024.csv"), csv(rows, 3));
  writeFileSync(join(source, "saresp-2025.csv"), csv(rows, 4));
  const result = run(dir);
  assert.equal(result.status, 0, result.stderr);
  const out = join(dir, "public/data/saresp");
  return { dir, out, file: join(out, "period-benchmarks.json") };
}

const entries = (file) => JSON.parse(readFileSync(file, "utf8"));
const periodsOf = (file) => [...new Set(entries(file).map((entry) => entry.periodo))];
const state = (file) => [createHash("sha256").update(readFileSync(file)).digest("hex"), statSync(file).mtimeMs];
const find = (file, periodo, rede = "") => entries(file).find((entry) => entry.periodo === periodo && entry.rede === rede);

test("current set: geral, manhã, tarde and noite, each with its own average", () => {
  const { dir, file } = generate(CURRENT);
  assert.deepEqual(periodsOf(file), ["GERAL", "MANHÃ", "NOITE", "TARDE"]);
  assert.deepEqual([find(file, "GERAL").prof2025, find(file, "GERAL").schoolCount2025], [260, 3]);
  assert.deepEqual([find(file, "MANHÃ").prof2025, find(file, "MANHÃ").schoolCount2025], [253, 2]);
  assert.deepEqual([find(file, "TARDE").prof2025, find(file, "TARDE").schoolCount2025], [263, 2]);
  assert.deepEqual([find(file, "NOITE").prof2025, find(file, "NOITE").schoolCount2025], [210, 1]);
  assert.equal(run(dir, "--check").status, 0);
});

test("a período absent from the source creates no row", () => {
  const { file } = generate(CURRENT.filter((row) => row[2] !== "NOITE"));
  assert.deepEqual(periodsOf(file), ["GERAL", "MANHÃ", "TARDE"]);
});

test("a new período is found by itself, with its own average and count", () => {
  const { dir, out, file } = generate(INTEGRAL);
  assert.deepEqual(periodsOf(file), ["GERAL", "INTEGRAL", "MANHÃ", "NOITE", "TARDE"]);
  const integral = find(file, "INTEGRAL");
  assert.deepEqual([integral.prof2024, integral.prof2025, integral.schoolCount2024, integral.schoolCount2025], [310, 321, 2, 2]);
  assert.notEqual(integral.prof2025, find(file, "GERAL").prof2025);
  assert.deepEqual([find(file, "INTEGRAL", "Rede Municipal").prof2025, find(file, "INTEGRAL", "Rede Municipal").schoolCount2025], [332, 1]);
  // Sem arquivo executivo grande só para o período novo.
  assert.equal(existsSync(join(out, "executive-integral.json")), false);

  const before = state(file);
  const check = run(dir, "--check");
  assert.equal(check.status, 0, check.stderr);
  assert.deepEqual(state(file), before);
});

test("--check rejects a missing, altered or swapped período and writes nothing", () => {
  const { dir, file } = generate(INTEGRAL);
  const good = entries(file);
  const swap = { INTEGRAL: "MANHÃ", "MANHÃ": "INTEGRAL" };
  const bad = {
    "sem INTEGRAL": good.filter((entry) => entry.periodo !== "INTEGRAL"),
    "média alterada": good.map((entry) => (entry.periodo === "INTEGRAL" ? { ...entry, prof2025: entry.prof2025 + 0.1 } : entry)),
    "contagem alterada": good.map((entry) => (entry.periodo === "INTEGRAL" ? { ...entry, schoolCount2025: entry.schoolCount2025 + 1 } : entry)),
    "período trocado": good.map((entry) => ({ ...entry, periodo: swap[entry.periodo] ?? entry.periodo })),
  };
  for (const [name, content] of Object.entries(bad)) {
    writeFileSync(file, JSON.stringify(content));
    const before = state(file);
    const result = run(dir, "--check");
    assert.equal(result.status, 1, name);
    assert.match(result.stderr, /diverge dos dados publicados/, name);
    assert.deepEqual(state(file), before, name);
  }
});

test("--benchmarks-only keeps the new período and a second run changes nothing", () => {
  const { dir, file } = generate(INTEGRAL);
  const full = readFileSync(file, "utf8");

  // Refaz um arquivo que perdeu o período: ele volta, idêntico ao da geração completa.
  writeFileSync(file, JSON.stringify(entries(file).filter((entry) => entry.periodo !== "INTEGRAL")));
  const first = run(dir, "--benchmarks-only");
  assert.equal(first.status, 0, first.stderr);
  assert.deepEqual(JSON.parse(first.stdout).periods, ["GERAL", "INTEGRAL", "MANHÃ", "NOITE", "TARDE"]);
  assert.equal(JSON.parse(first.stdout).written, true);
  assert.equal(readFileSync(file, "utf8"), full);

  const before = state(file);
  const second = run(dir, "--benchmarks-only");
  assert.equal(JSON.parse(second.stdout).written, false);
  assert.deepEqual(state(file), before);
  assert.equal(run(dir, "--check").status, 0);
});

test("when the published data cannot be read, nothing is written", () => {
  for (const missing of ["executive-manha.json", "schools/3.json", "schools-index.json"]) {
    const { dir, out, file } = generate(INTEGRAL);
    rmSync(join(out, missing));
    writeFileSync(file, "conteúdo anterior");
    const before = state(file);
    for (const flag of ["--benchmarks-only", "--check"]) {
      assert.notEqual(run(dir, flag).status, 0, `${missing} ${flag}`);
      assert.deepEqual(state(file), before, `${missing} ${flag}`);
    }
    rmSync(file);
    assert.notEqual(run(dir, "--benchmarks-only").status, 0, missing);
    assert.equal(existsSync(file), false, missing);
  }
});

test("running the generator elsewhere leaves the project data untouched", () => {
  assert.deepEqual(realFiles(), realBefore);
});

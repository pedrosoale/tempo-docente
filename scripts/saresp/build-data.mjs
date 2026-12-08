// Regenerates public/data/saresp/ from the raw CSVs at data/saresp/source/. Manual, developer-run
// script (npm run saresp:build-data) — mirrors scripts/bncc/import.mjs's convention of committed
// processed output rather than a predev/prebuild auto-run hook.
//
// The raw CSVs are gitignored (~15MB, only ever needed to regenerate the JSON — see .gitignore).
// If data/saresp/source/*.csv is missing, re-download "Proficiência do SARESP por Escola" (2024 e
// 2025) from https://dados.educacao.sp.gov.br/dataset/profici%C3%AAncia-do-sistema-de-avalia%C3%A7%C3%A3o-de-rendimento-escolar-do-estado-de-s%C3%A3o-paulo-saresp-60
// and save as saresp-<ano>.csv / saresp-<ano>.csv in that folder (same column structure: DEPADM;
// DEPBOL;NOMEDEPBOL;CODRMET;CODESC;NOMESC;SERIE_ANO;COD_PER;PERIODO;CO_COMP;DS_COMP;MEDPROF).
//
// The CSV-parsing half below (splitCsvLine/decodeCsv/cleanText/mojibakeFixes/FIELD_BY_HEADER) stays
// a standalone copy, same as always. The calculation half no longer duplicates
// lib/saresp/analysis.ts, though: it imports makeExecutiveComparison/buildSchoolIndex directly (via
// explicit .ts extensions + `node --experimental-strip-types`, the same mechanism
// tests/saresp-analysis.test.mjs already relies on) so the build-time and client-time numbers can
// never drift apart. See README "Pipeline de dados do SARESP" for the full artifact breakdown.
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { buildPeriodBenchmarks, buildSchoolAliases, buildSchoolIndex, makeExecutiveComparison } from "../../lib/saresp/analysis.ts";

const root = process.cwd();
const sourceDir = path.join(root, "data", "saresp", "source");
const outputDir = path.join(root, "public", "data", "saresp");
const schoolsDir = path.join(outputDir, "schools");
const years = [2024, 2025];

// Precomputed on top of the GERAL-preferred default (executive.json, no período filter — see
// dedupeByPeriodo in lib/saresp/analysis.ts). MANHÃ/TARDE materially change state-wide
// Rankings/Charts/benchmark (measured: present in 79%/57% of codesc×serieAno×componente groups) —
// without these, selecting that período filter with no school chosen would silently stop doing
// anything. NOITE has only 6 rows total; included anyway so the client never special-cases it.
// GERAL itself needs no variant: every group has a GERAL row, so it's numerically identical to the
// default file.
const PERIODOS_TO_PRECOMPUTE = ["MANHÃ", "TARDE", "NOITE"];
const executiveVariantFile = (periodo) => `executive-${periodo.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/\p{Diacritic}/gu, "")}.json`;

// Recorte averages of every período, small enough to load whenever the detailed table shows all
// períodos at once. `--benchmarks-only` rebuilds just this file from the committed JSON (no raw CSV
// needed); `--check` verifies it without writing anything.
const BENCHMARKS_FILE = "period-benchmarks.json";

// The executive file the page reads for a período, if the generator publishes one. This is not the
// list of períodos that exist: that comes only from the data (see publishedExecutiveByPeriod).
const publishedExecutiveFile = (periodo) => {
  if (periodo === "GERAL") return "executive.json";
  return PERIODOS_TO_PRECOMPUTE.includes(periodo) ? executiveVariantFile(periodo) : null;
};

// Only the columns the app actually reads — depadm/depbol/cod_per/co_comp exist in the source
// CSVs but nothing downstream consumes them. codrmet ("Código da Região Metropolitana" per the
// official data dictionary at dados.educacao.sp.gov.br) is kept: it's the only geographic
// disambiguator present in this CSV export for schools that share a name — the export has no
// município/diretoria name columns to fall back on (see README "Identificação de escolas").
const FIELD_BY_HEADER = {
  nomedepbol: "rede",
  codrmet: "codrmet",
  codesc: "codesc",
  nomesc: "nomesc",
  serie_ano: "serieAno",
  periodo: "periodo",
  ds_comp: "componente",
  medprof: "medprof",
};

const mojibakeFixes = new Map([
  ["�", "º"],
  ["MANH�", "MANHÃ"],
  ["L�NGUA PORTUGUESA", "LÍNGUA PORTUGUESA"],
  ["MATEM�TICA", "MATEMÁTICA"],
]);

function parseNumber(value) {
  if (value == null || value === "") return null;
  const raw = String(value).trim();
  const normalized = raw.includes(",") ? raw.replace(/\./g, "").replace(",", ".") : raw;
  const numeric = Number(normalized);
  return Number.isFinite(numeric) ? numeric : null;
}

function cleanText(value) {
  if (value == null) return "";
  const text = String(value).trim();
  if (!text.includes("�")) return text;
  let fixed = text;
  mojibakeFixes.forEach((replacement, target) => {
    fixed = fixed.replaceAll(target, replacement);
  });
  return fixed;
}

function splitCsvLine(line) {
  const result = [];
  let current = "";
  let quoted = false;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    const next = line[index + 1];

    if (char === '"' && quoted && next === '"') {
      current += '"';
      index += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === ";" && !quoted) {
      result.push(current);
      current = "";
    } else {
      current += char;
    }
  }

  result.push(current);
  return result;
}

function decodeCsv(buffer) {
  const utf8 = new TextDecoder("utf-8", { fatal: false }).decode(buffer);
  const replacementCount = (utf8.match(/�/g) || []).length;
  if (replacementCount > 4) {
    return new TextDecoder("windows-1252").decode(buffer);
  }
  return utf8;
}

// `year` is stamped onto every row here (not left implicit-per-file like the old saresp-YYYY.json
// convention) because build-data.mjs now combines both years in memory to compute cross-year
// artifacts (schools-index, executive*) — RawRow.year is what lib/saresp/analysis.ts's functions
// key on.
function parseCsvText(text, year) {
  const lines = text.split(/\r?\n/).filter(Boolean);
  const rawHeaders = splitCsvLine(lines[0]).map((header) => header.trim().toLowerCase());
  const fieldByIndex = rawHeaders
    .map((header, index) => [FIELD_BY_HEADER[header], index])
    .filter(([field]) => field);

  return lines
    .slice(1)
    .map((line) => {
      const cells = splitCsvLine(line);
      const row = { year };
      fieldByIndex.forEach(([field, index]) => {
        row[field] = cleanText(cells[index]);
      });

      row.rede = row.rede || "Nao informado";
      row.medprof = parseNumber(row.medprof);
      return row;
    })
    .filter((row) => row.codesc && row.nomesc && row.medprof != null);
}

async function readYear(year) {
  const csvPath = path.join(sourceDir, `saresp-${year}.csv`);
  const buffer = await readFile(csvPath);
  return parseCsvText(decodeCsv(buffer), year);
}

// Compact (no indentation): every artifact here is fetched by the browser at runtime, not just
// read by developers — pretty-printing would inflate an already loading-time-sensitive payload.
async function writeJson(filePath, data) {
  const json = JSON.stringify(data);
  await writeFile(filePath, json);
  return { bytes: Buffer.byteLength(json) };
}

async function writeSchoolsIndex(allRows) {
  const index = buildSchoolIndex(allRows);
  const { bytes } = await writeJson(path.join(outputDir, "schools-index.json"), index);
  return { file: "schools-index.json", schools: index.length, bytes };
}

async function writeSchoolAliases(allRows) {
  const aliases = buildSchoolAliases(allRows);
  const { bytes } = await writeJson(path.join(outputDir, "schools-aliases.json"), aliases);
  return { file: "schools-aliases.json", schools: Object.keys(aliases).length, bytes };
}

// Strips the derived fields (diff/percent) that makeExecutiveComparison already
// computed via withVariation — the client recomputes them from prof2024/prof2025 alone after
// fetching (see withVariation, exported from lib/saresp/analysis.ts for exactly this), so shipping
// them here would just repeat data that's fully determined by two numbers.
function toExecutiveSeed(executiveRows) {
  return executiveRows.map(({ codesc, codrmet, nomesc, serieAno, componente, rede, prof2024, prof2025 }) => ({
    codesc,
    codrmet,
    nomesc,
    serieAno,
    componente,
    rede,
    prof2024,
    prof2025,
  }));
}

async function writeExecutive(allRows, { periodo, filename }) {
  const rowsForPeriodo = periodo ? allRows.filter((row) => row.periodo === periodo) : allRows;
  const seed = toExecutiveSeed(makeExecutiveComparison(rowsForPeriodo));
  const { bytes } = await writeJson(path.join(outputDir, filename), seed);
  return { file: filename, rows: seed.length, bytes };
}

// Writes only when the content differs, so a repeated run leaves the file (and its mtime) alone.
async function writePeriodBenchmarks(executiveByPeriod) {
  const benchmarks = buildPeriodBenchmarks(executiveByPeriod);
  const json = JSON.stringify(benchmarks);
  const filePath = path.join(outputDir, BENCHMARKS_FILE);
  const current = await readFile(filePath, "utf8").catch(() => null);
  if (current !== json) await writeFile(filePath, json);
  const periods = [...new Set(benchmarks.map((entry) => entry.periodo))];
  return { file: BENCHMARKS_FILE, rows: benchmarks.length, periods, bytes: Buffer.byteLength(json), written: current !== json };
}

async function readPublished(filename) {
  return JSON.parse(await readFile(path.join(outputDir, filename), "utf8"));
}

// Every published school row, in the order of schools-index.json: the complete data, all períodos.
async function readPublishedSchoolRows() {
  const index = await readPublished("schools-index.json");
  const rows = [];
  const BATCH_SIZE = 500;
  for (let start = 0; start < index.length; start += BATCH_SIZE) {
    const batch = await Promise.all(
      index.slice(start, start + BATCH_SIZE).map(async (school) => (await readPublished(`schools/${school.codesc}.json`)).map((row) => ({ ...row, ...school })))
    );
    for (const schoolRows of batch) rows.push(...schoolRows);
  }
  return rows;
}

// The one rule used by the full generation, --benchmarks-only and --check: the períodos are the ones
// found in the published school rows, so a new one is picked up without editing any list. Each uses
// the executive file the page reads, when there is one (same rows, same order, same number as the
// single-período screen); otherwise its executive rows are derived from the school rows.
async function publishedExecutiveByPeriod() {
  const rows = await readPublishedSchoolRows();
  const byPeriod = {};
  for (const periodo of new Set(rows.map((row) => row.periodo))) {
    const filename = publishedExecutiveFile(periodo);
    byPeriod[periodo] = filename
      ? await readPublished(filename)
      : toExecutiveSeed(makeExecutiveComparison(rows.filter((row) => row.periodo === periodo)));
  }
  return byPeriod;
}

async function checkPeriodBenchmarks() {
  const expected = JSON.stringify(buildPeriodBenchmarks(await publishedExecutiveByPeriod()));
  const current = await readFile(path.join(outputDir, BENCHMARKS_FILE), "utf8").catch(() => null);
  if (current === expected) {
    console.log(`${BENCHMARKS_FILE}: confere com os dados publicados`);
    return;
  }
  console.error(`${BENCHMARKS_FILE}: diverge dos dados publicados (rode com --benchmarks-only)`);
  process.exitCode = 1;
}

// Drops codesc/rede/codrmet/nomesc — recoverable from the fetch URL (codesc) and the
// already-loaded schools-index entry (rede/codrmet/nomesc) — roughly halving each partition's size.
function toSchoolDetailRow({ year, serieAno, periodo, componente, medprof }) {
  return { year, serieAno, periodo, componente, medprof };
}

async function writeSchoolPartitions(allRows) {
  const byCode = new Map();
  allRows.forEach((row) => {
    const list = byCode.get(row.codesc) || [];
    list.push(row);
    byCode.set(row.codesc, list);
  });

  // Clears stale partitions from a prior run (e.g. a school that disappeared from a future source
  // CSV — merged, closed) so it doesn't linger as an orphaned file forever.
  await rm(schoolsDir, { recursive: true, force: true });
  await mkdir(schoolsDir, { recursive: true });

  const entries = [...byCode.entries()];
  const BATCH_SIZE = 500;
  let totalBytes = 0;
  for (let start = 0; start < entries.length; start += BATCH_SIZE) {
    const batch = entries.slice(start, start + BATCH_SIZE);
    const results = await Promise.all(
      batch.map(([codesc, rowsForSchool]) => writeJson(path.join(schoolsDir, `${codesc}.json`), rowsForSchool.map(toSchoolDetailRow)))
    );
    totalBytes += results.reduce((sum, result) => sum + result.bytes, 0);
  }

  return { files: entries.length, totalBytes };
}

async function main() {
  if (process.argv.includes("--check")) return checkPeriodBenchmarks();
  if (process.argv.includes("--benchmarks-only")) {
    console.log(JSON.stringify(await writePeriodBenchmarks(await publishedExecutiveByPeriod())));
    return;
  }
  await mkdir(outputDir, { recursive: true });

  const perYearRows = await Promise.all(years.map(readYear));
  const allRows = perYearRows.flat();

  const artifacts = [];
  artifacts.push(await writeSchoolsIndex(allRows));
  artifacts.push(await writeSchoolAliases(allRows));
  artifacts.push(await writeExecutive(allRows, { periodo: null, filename: "executive.json" }));
  for (const periodo of PERIODOS_TO_PRECOMPUTE) {
    artifacts.push(await writeExecutive(allRows, { periodo, filename: executiveVariantFile(periodo) }));
  }

  const partitions = await writeSchoolPartitions(allRows);
  artifacts.push({ file: "schools/<codesc>.json", ...partitions });

  // Last, from what was just written: the same reading --benchmarks-only and --check do.
  artifacts.push(await writePeriodBenchmarks(await publishedExecutiveByPeriod()));

  console.log(JSON.stringify({ totalRawRows: allRows.length, uniqueSchools: partitions.files, artifacts }, null, 2));
}

await main();

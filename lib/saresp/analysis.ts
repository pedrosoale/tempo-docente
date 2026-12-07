// Explicit .ts extensions (enabled via tsconfig `allowImportingTsExtensions`) so this module's
// import graph also resolves under Node's native ESM loader with `--experimental-strip-types` —
// that's what lets tests/saresp-analysis.test.mjs import this file directly, with no bundler step,
// consistent with how the rest of the test suite runs (see README "Pipeline de dados do SARESP").
import { benchmarkLabels, REFERENCE_MESSAGES, reducedBaseNotice, schoolsWithData } from "./labels.ts";
import type {
  Componente,
  DetailedRow,
  DetailReference,
  DetailReferences,
  ExecutiveRow,
  ExecutiveRowSeed,
  GroupAverageRow,
  PeriodBenchmarkRow,
  RawRow,
  SchoolAliasesMap,
  SchoolIdentity,
  SchoolResultText,
  SchoolStateRow,
  SearchableIdentity,
  StateBenchmark,
} from "./types.ts";

export function average(values: Array<number | null | undefined>): number | null {
  const valid = values.filter((value): value is number => Number.isFinite(value as number));
  if (!valid.length) return null;
  return valid.reduce((sum, value) => sum + value, 0) / valid.length;
}

// Arredondamento para a casa pedida, com a metade indo para longe do zero. A folga de 1e-9 absorve o
// resíduo binário: -11,249999999999998 é -11,25 e vira -11,3 (sem ela, viraria -11,2).
export function roundHalfAway(value: number, digits: number): number {
  const factor = 10 ** digits;
  return (Math.sign(value) * Math.floor(Math.abs(value) * factor + 0.5 + 1e-9)) / factor;
}

// Base única da formatação decimal em pt-BR, usada na tela e no CSV. Só muda a apresentação: os
// cálculos continuam com os números originais. Um valor que arredonda para zero sai sem sinal.
function formatDecimal(value: number, digits: number, useGrouping: boolean): string {
  const text = roundHalfAway(value, digits).toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping });
  return /^-0(,0+)?$/.test(text) ? text.slice(1) : text;
}

export function formatNumber(value: number | null | undefined, digits = 1): string {
  if (!Number.isFinite(value as number)) return "-";
  return formatDecimal(value as number, digits, true);
}

// Uma diferença que arredonda para zero aparece como "0,0": "+0,0" ou "-0,0" sugeririam um sentido
// que o número exibido não tem.
export function formatSigned(value: number | null | undefined, digits = 1): string {
  if (!Number.isFinite(value as number)) return "-";
  const magnitude = formatNumber(Math.abs(value as number), digits);
  if (/^0(,0+)?$/.test(magnitude)) return magnitude;
  return `${(value as number) > 0 ? "+" : "-"}${magnitude}`;
}

export function toTitleCase(value: string): string {
  if (!value) return "";
  return value
    .toLocaleLowerCase("pt-BR")
    .split(" ")
    .map((word) => (word ? word[0].toLocaleUpperCase("pt-BR") + word.slice(1) : word))
    .join(" ");
}

// Renders one school's identity as a single unambiguous string: name, network, the SEDUC-SP
// "Região Metropolitana" code (codrmet — an opaque numeric grouping, no public name lookup ships
// with this CSV export, see lib/saresp/types.ts) when available, and — decisively — the official
// school code (codesc). codesc is the only field guaranteed unique per school in the source data;
// rede/codrmet alone do NOT reliably separate same-named schools (confirmed against the real
// dataset: most duplicate names share the same rede, and a few even share the same codrmet).
export function formatSchoolLabel(row: SchoolIdentity): string {
  const region = row.codrmet ? ` · Região ${row.codrmet}` : "";
  return `${row.nomesc} — ${row.rede}${region} — Cód. ${row.codesc}`;
}

// Resolves each codesc's identity fields (nomesc, rede, codrmet) from its most recent (highest
// year) row, scanned across ALL of a school's rows — not the first one encountered while grouping
// by a finer key (serieAno/período/componente). A school can be renamed between 2024 and 2025 in
// the source data (confirmed: codesc 10603 was "CEMEB TERRA BRASILIS" in 2024, "CEMEB PROFESSORA
// ELIZABETH OLIVEIRA RODRIGUES" in 2025); without this, whichever row happened to be inserted
// first (always a 2024 row, since rows are loaded as [...data2024, ...data2025]) would win,
// showing a stale name in the picker and tables regardless of the school's current name.
function latestIdentityByCode(rows: RawRow[]): Map<string, RawRow> {
  const latest = new Map<string, RawRow>();
  rows.forEach((row) => {
    const current = latest.get(row.codesc);
    if (!current || row.year > current.year) latest.set(row.codesc, row);
  });
  return latest;
}

// One index entry per physical school, deduped by codesc (not by nomesc) — this is what lets two
// schools with an identical name appear as two distinct, individually selectable entries. Uses each
// school's CURRENT name (see latestIdentityByCode) — searchability by an OLDER, retired name is
// covered separately by buildSchoolAliases below, kept out of this shape so the common case (a
// school that's never been renamed) doesn't carry a redundant searchKey-sized field for nothing.
export function buildSchoolIndex(rows: RawRow[]): SchoolIdentity[] {
  const identityByCode = latestIdentityByCode(rows);
  return [...identityByCode.values()].map((row) => ({ codesc: row.codesc, nomesc: row.nomesc, rede: row.rede, codrmet: row.codrmet }));
}

// Historical (non-current) names, keyed by codesc — covers the confirmed 52 of 9.760 schools whose
// nomesc differs between 2024 and 2025 (mostly whitespace/CSV-truncation noise, but a handful are
// genuine renames — e.g. codesc 10603, "CEMEB TERRA BRASILIS" -> "CEMEB PROFESSORA ELIZABETH
// OLIVEIRA RODRIGUES"). Deliberately NOT folded into buildSchoolIndex's output: doing that would
// give every one of the 9.760 entries a searchKey-sized field just to cover ~50 of them, nearly
// doubling public/data/saresp/schools-index.json for almost no benefit (measured: +140KB gzip).
// This artifact instead stays a few KB, merged client-side via withSearchKey below — a school
// searchable by its old name today (when the client held the full raw dataset) stays searchable by
// it once the picker only sees the lightweight index + this small alias map.
export function buildSchoolAliases(rows: RawRow[]): SchoolAliasesMap {
  const identityByCode = latestIdentityByCode(rows);
  const namesByCode = new Map<string, Set<string>>();
  rows.forEach((row) => {
    const names = namesByCode.get(row.codesc) ?? new Set<string>();
    names.add(row.nomesc);
    namesByCode.set(row.codesc, names);
  });

  const aliases: SchoolAliasesMap = {};
  namesByCode.forEach((names, codesc) => {
    const currentName = identityByCode.get(codesc)?.nomesc;
    const priorNames = [...names].filter((name) => name !== currentName);
    if (priorNames.length) aliases[codesc] = priorNames;
  });
  return aliases;
}

// Same normalization the school search input has always used (NFD + strip diacritics + lowercase).
// Centralized here (moved from SarespReport.tsx) because both withSearchKey below and
// matchSchoolIndex need the identical normalization, and query matching is exactly the kind of pure
// logic this module exists to hold.
export function normalizeSearch(value: string): string {
  return value
    .toString()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
}

// Augments a SchoolIdentity with a normalized searchKey covering its current name AND any
// historical aliases (see buildSchoolAliases) — run once client-side, right after both
// schools-index.json and schools-aliases.json finish loading (see SarespReport.tsx), not per
// keystroke.
export function withSearchKey(entry: SchoolIdentity, aliasesByCode: SchoolAliasesMap): SearchableIdentity {
  const names = [entry.nomesc, ...(aliasesByCode[entry.codesc] ?? [])];
  return { ...entry, searchKey: normalizeSearch(names.join(" ")) };
}

// Matches schools in the (already-loaded, lightweight) index against a free-text query, sorted
// alphabetically. Returns every match, unbounded — callers decide how many to render (the school
// combobox's suggestion list) or fetch detail for (SarespReport's ambiguous-search fetch cap), so
// there's exactly one filter implementation instead of a display-capped one and a fetch-capped one
// silently drifting apart. Generic over any shape carrying a precomputed, normalized `searchKey`
// (see normalizeSearch above and SarespReport.tsx's SearchableIdentity) so it never re-normalizes
// 9.760 school names on every keystroke.
export function matchSchoolIndex<T extends { nomesc: string; codesc: string; searchKey: string }>(index: T[], normalizedQuery: string): T[] {
  if (!normalizedQuery) return [];
  return index.filter((entry) => entry.searchKey.includes(normalizedQuery)).sort((a, b) => a.nomesc.localeCompare(b.nomesc, "pt-BR"));
}

// Shared cap on how many schools a free-text query resolves to before both SchoolCombobox
// (rendered suggestions) and SarespReport (per-school detail partitions auto-fetched for an
// ambiguous match) stop trying to show/fetch everything. Not a display nicety: an unbounded
// substring query can match thousands of schools (measured against the real index — "prof" alone
// matches 4.417 of 9.760), and fetching each match's detail partition without a cap would turn five
// keystrokes into a few thousand concurrent HTTP requests.
export const SCHOOL_MATCH_LIMIT = 30;

interface Averageable {
  prof2024: number | null;
  prof2025: number | null;
  diff: number | null;
}

export function groupAverage<T extends Averageable>(rows: T[], key: keyof T): GroupAverageRow[] {
  const groups = new Map<string, { name: string; prof2024: number[]; prof2025: number[]; diff: number[] }>();

  rows.forEach((row) => {
    const label = String(row[key] ?? "Nao informado") || "Nao informado";
    const current = groups.get(label) || { name: label, prof2024: [], prof2025: [], diff: [] };
    if (Number.isFinite(row.prof2024)) current.prof2024.push(row.prof2024 as number);
    if (Number.isFinite(row.prof2025)) current.prof2025.push(row.prof2025 as number);
    if (Number.isFinite(row.diff)) current.diff.push(row.diff as number);
    groups.set(label, current);
  });

  return [...groups.values()].map((group) => ({
    name: group.name,
    prof2024: average(group.prof2024),
    prof2025: average(group.prof2025),
    diff: average(group.diff),
    // Quantos valores válidos entraram em cada média (uma linha por escola na camada resumida).
    schoolCount2024: group.prof2024.length,
    schoolCount2025: group.prof2025.length,
  }));
}

// Shared by makeComparison/makeExecutiveComparison — both pair prof2024/prof2025 into the same
// diff/percent shape, just at a different grouping granularity. These are arithmetic differences
// between the two published averages: the site does not label them (no good/bad, no categories).
// Also exported for SarespReport.tsx: public/data/saresp/executive*.json ships the ExecutiveRowSeed
// shape (prof2024/prof2025 only, no derived fields — see lib/saresp/types.ts) to avoid shipping
// repeated derived JSON, so the client calls this directly to rehydrate each fetched row into a full
// ExecutiveRow instead of re-running makeExecutiveComparison over raw data it no longer holds.
export function withVariation<T extends { prof2024: number | null; prof2025: number | null }>(
  item: T
): T & { diff: number | null; percent: number | null } {
  const diff =
    Number.isFinite(item.prof2024 as number) && Number.isFinite(item.prof2025 as number)
      ? (item.prof2025 as number) - (item.prof2024 as number)
      : null;
  const percent = Number.isFinite(diff as number) && item.prof2024 !== 0 ? ((diff as number) / (item.prof2024 as number)) * 100 : null;

  return { ...item, diff, percent };
}

// Reproduces "as if only one year's raw data existed" on an already-hydrated ExecutiveRow. Used by
// SarespReport.tsx's Ano filter (2024/2025/Comparativo), which used to filter raw rows before
// makeExecutiveComparison ever ran; now that the client filters the precomputed executive layer
// instead, restricting to one year means nulling the other side and recomputing diff/percent
// via withVariation (a lone year can never have a diff). Any other value (i.e. "" or
// "Comparativo") returns the row untouched — both years are already correctly hydrated, so there's
// nothing to recompute.
export function restrictToYear(row: ExecutiveRow, year: string): ExecutiveRow {
  if (year === "2024") return withVariation({ ...row, prof2025: null });
  if (year === "2025") return withVariation({ ...row, prof2024: null });
  return row;
}

// Detailed comparison: groups by codesc|serieAno|periodo|componente, so GERAL/MANHÃ/TARDE/NOITE
// stay as separate rows. Feeds ONLY the detailed table, filters and CSV export — every summary
// indicator (cards, charts, comparison) must go through makeExecutiveComparison instead,
// otherwise a school with both a GERAL and a TARDE record for the same result gets counted twice.
export function makeComparison(rows: RawRow[]): DetailedRow[] {
  const identityByCode = latestIdentityByCode(rows);
  const groups = new Map<
    string,
    {
      codesc: string;
      codrmet: string;
      nomesc: string;
      serieAno: string;
      periodo: string;
      componente: Componente;
      rede: string;
      prof2024: number | null;
      prof2025: number | null;
    }
  >();

  rows.forEach((row) => {
    const key = [row.codesc, row.serieAno, row.periodo, row.componente].join("|");
    const identity = identityByCode.get(row.codesc)!;
    const current = groups.get(key) || {
      codesc: row.codesc,
      codrmet: identity.codrmet,
      nomesc: identity.nomesc,
      serieAno: row.serieAno,
      periodo: row.periodo,
      componente: row.componente,
      rede: identity.rede,
      prof2024: null,
      prof2025: null,
    };

    if (row.year === 2024) current.prof2024 = row.medprof;
    if (row.year === 2025) current.prof2025 = row.medprof;
    groups.set(key, current);
  });

  return [...groups.values()]
    .map((item) => withVariation(item))
    .filter((item) => Number.isFinite(item.prof2024 as number) || Number.isFinite(item.prof2025 as number));
}

// Picks one canonical proficiency value for a codesc|serieAno|componente|year group. GERAL is a
// genuine school-wide aggregate (verified: it equals the single período when only one exists, and
// is not a naive mean of MANHÃ+TARDE when several exist), so it's preferred whenever present —
// this is what keeps a school from being counted once per período for the same underlying result.
function dedupeByPeriodo(rawRowsForKey: RawRow[]): number | null {
  const geral = rawRowsForKey.find((row) => row.periodo === "GERAL");
  if (geral) return geral.medprof;
  if (rawRowsForKey.length === 1) return rawRowsForKey[0].medprof;
  return average(rawRowsForKey.map((row) => row.medprof));
}

// Executive comparison: one row per codesc|serieAno|componente (no período dimension), built from
// deduped raw rows. This is the layer every indicator (summary cards, charts, comparison with the
// recorte) must be built on top of — never the raw/detailed rows.
export function makeExecutiveComparison(rawRows: RawRow[]): ExecutiveRow[] {
  const identityByCode = latestIdentityByCode(rawRows);
  const byYearGroup = new Map<string, RawRow[]>();

  rawRows.forEach((row) => {
    const key = [row.codesc, row.serieAno, row.componente, row.year].join("|");
    const list = byYearGroup.get(key) || [];
    list.push(row);
    byYearGroup.set(key, list);
  });

  const paired = new Map<
    string,
    {
      codesc: string;
      codrmet: string;
      nomesc: string;
      serieAno: string;
      componente: Componente;
      rede: string;
      prof2024: number | null;
      prof2025: number | null;
    }
  >();

  byYearGroup.forEach((rowsForKey, key) => {
    const [codesc, serieAno, componente, yearStr] = key.split("|");
    const year = Number(yearStr);
    const medprof = dedupeByPeriodo(rowsForKey);
    const pairKey = [codesc, serieAno, componente].join("|");
    const identity = identityByCode.get(codesc)!;
    const current = paired.get(pairKey) || {
      codesc,
      codrmet: identity.codrmet,
      nomesc: identity.nomesc,
      serieAno,
      componente,
      rede: identity.rede,
      prof2024: null,
      prof2025: null,
    };

    if (year === 2024) current.prof2024 = medprof;
    if (year === 2025) current.prof2025 = medprof;
    paired.set(pairKey, current);
  });

  return [...paired.values()]
    .map((item) => withVariation(item))
    .filter((item) => Number.isFinite(item.prof2024 as number) || Number.isFinite(item.prof2025 as number));
}

// State-wide benchmark, aggregated from the executive (already deduped) layer so it isn't itself
// inflated by GERAL+TARDE double counting. Keyed by serieAno+componente — never blended across
// componentes, and never averaged together with a different série.
export function buildStateBenchmark(executiveRows: ExecutiveRow[]): StateBenchmark {
  const groups = new Map<string, { serieAno: string; componente: Componente; prof2024: number[]; prof2025: number[] }>();

  executiveRows.forEach((row) => {
    const key = [row.serieAno, row.componente].join("|");
    const current = groups.get(key) || { serieAno: row.serieAno, componente: row.componente, prof2024: [], prof2025: [] };
    if (Number.isFinite(row.prof2024)) current.prof2024.push(row.prof2024 as number);
    if (Number.isFinite(row.prof2025)) current.prof2025.push(row.prof2025 as number);
    groups.set(key, current);
  });

  const benchmark: StateBenchmark = new Map();
  groups.forEach((group, key) => {
    benchmark.set(key, {
      serieAno: group.serieAno,
      componente: group.componente,
      prof2024: average(group.prof2024),
      prof2025: average(group.prof2025),
      schoolCount2024: group.prof2024.length,
      schoolCount2025: group.prof2025.length,
    });
  });

  return benchmark;
}

// One row per componente+série for the selected school: school values, recorte average values, the
// difference to that average in each year and how that difference changed.
export function buildSchoolStateComparison(schoolExecutiveRows: ExecutiveRow[], stateBenchmark: StateBenchmark): SchoolStateRow[] {
  return schoolExecutiveRows.map((row) => {
    const state = stateBenchmark.get(`${row.serieAno}|${row.componente}`);
    const hasStateReference = Boolean(state && (Number.isFinite(state.prof2024 as number) || Number.isFinite(state.prof2025 as number)));

    const stateDiff =
      hasStateReference && Number.isFinite(state?.prof2024 as number) && Number.isFinite(state?.prof2025 as number)
        ? (state as StateBenchmarkEntryLike).prof2025! - (state as StateBenchmarkEntryLike).prof2024!
        : null;

    const gap2024 =
      hasStateReference && Number.isFinite(row.prof2024 as number) && Number.isFinite(state?.prof2024 as number)
        ? (row.prof2024 as number) - (state as StateBenchmarkEntryLike).prof2024!
        : null;
    const gap2025 =
      hasStateReference && Number.isFinite(row.prof2025 as number) && Number.isFinite(state?.prof2025 as number)
        ? (row.prof2025 as number) - (state as StateBenchmarkEntryLike).prof2025!
        : null;
    const gapChange = Number.isFinite(gap2024 as number) && Number.isFinite(gap2025 as number) ? (gap2025 as number) - (gap2024 as number) : null;

    return {
      ...row,
      state2024: state?.prof2024 ?? null,
      state2025: state?.prof2025 ?? null,
      stateCount2024: state?.schoolCount2024 ?? 0,
      stateCount2025: state?.schoolCount2025 ?? 0,
      stateDiff,
      gap2024,
      gap2025,
      gapChange,
      hasStateReference,
    };
  });
}

type StateBenchmarkEntryLike = { prof2024: number | null; prof2025: number | null };

// Uma média por período × rede × série × componente, pela mesma conta das telas de um período só
// (buildStateBenchmark sobre as linhas executivas daquele período, já filtradas pela rede). A ordem
// das linhas de entrada é preservada, então o número é idêntico ao calculado no navegador. rede "" é o
// recorte sem filtro de rede. Gera public/data/saresp/period-benchmarks.json.
export function buildPeriodBenchmarks(executiveByPeriod: Record<string, ExecutiveRowSeed[]>): PeriodBenchmarkRow[] {
  const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  return Object.keys(executiveByPeriod)
    .sort(compare)
    .flatMap((periodo) => {
      const rows = executiveByPeriod[periodo].map((row) => withVariation(row));
      const redes = ["", ...[...new Set(rows.map((row) => row.rede))].sort(compare)];
      return redes.flatMap((rede) =>
        [...buildStateBenchmark(rede ? rows.filter((row) => row.rede === rede) : rows).entries()]
          .sort(([a], [b]) => compare(a, b))
          .map(([, entry]) => ({ periodo, rede, ...entry }))
      );
    });
}

// As médias de um recorte de rede, separadas por período.
export function selectPeriodBenchmarks(rows: PeriodBenchmarkRow[], network: string): Map<string, StateBenchmark> {
  const byPeriod = new Map<string, StateBenchmark>();
  rows.forEach(({ periodo, rede, ...entry }) => {
    if (rede !== network) return;
    const benchmark: StateBenchmark = byPeriod.get(periodo) ?? new Map();
    benchmark.set(`${entry.serieAno}|${entry.componente}`, entry);
    byPeriod.set(periodo, benchmark);
  });
  return byPeriod;
}

// Cada linha da tabela detalhada é comparada com a média do próprio período (Manhã com Manhã, Tarde
// com Tarde), na mesma série, componente e rede — nunca com a de outro período. Sem referência, o
// status diz o motivo. Com o filtro Ano em 2024 não há o que comparar: a comparação é de 2025.
export function detailReference(row: DetailedRow, references: DetailReferences, year = ""): DetailReference {
  const empty = { periodo: row.periodo, reference: null, gap: null, schoolCount: 0 };
  if (year === "2024") return { status: "year", ...empty };
  if (references.status !== "ready") return { status: references.status, ...empty };
  const entry = references.byPeriod.get(row.periodo)?.get(`${row.serieAno}|${row.componente}`);
  if (!entry || entry.prof2025 === null) return { status: "none", ...empty };
  const gap = Number.isFinite(row.prof2025 as number) ? (row.prof2025 as number) - entry.prof2025 : null;
  return { status: "ok", periodo: row.periodo, reference: entry.prof2025, gap, schoolCount: entry.schoolCount2025 };
}

// Plain-language reading of one school's rows, one block per componente+série, in a fixed
// alphabetical order (never ordered by value). It only restates numbers already on screen: the two
// published averages, the arithmetic difference between them and the difference to the average of
// the schools in the current recorte. It never classifies, never states a cause and never says that
// a result got better or worse — see tests/saresp-apresentacao.test.mjs.
export function describeSchoolResults(rows: SchoolStateRow[], period = ""): SchoolResultText[] {
  const reference = benchmarkLabels(period).long;
  return [...rows]
    .sort((a, b) => a.componente.localeCompare(b.componente, "pt-BR") || a.serieAno.localeCompare(b.serieAno, "pt-BR", { numeric: true }))
    .map((row) => {
      const has2024 = Number.isFinite(row.prof2024 as number);
      const has2025 = Number.isFinite(row.prof2025 as number);
      const values = [has2024 ? `2024: ${formatNumber(row.prof2024)} pontos` : "", has2025 ? `2025: ${formatNumber(row.prof2025)} pontos` : ""]
        .filter(Boolean)
        .join("; ");

      const betweenEditions =
        has2024 && has2025
          ? `Diferença entre as edições: ${formatSigned(row.diff)} pontos.`
          : `Não há resultado de ${has2024 ? "2025" : "2024"} nesta seleção, por isso não há diferença entre as edições.`;

      const compared = ([2024, 2025] as const)
        .map((year) => ({ year, gap: row[`gap${year}`], count: row[`stateCount${year}`] }))
        .filter((item) => Number.isFinite(item.gap as number));
      const gaps = compared.map((item) => `${formatSigned(item.gap)} pontos em ${item.year} (${schoolsWithData(item.count)})`);
      const notice = compared.map((item) => reducedBaseNotice(period, row.serieAno, item.year, item.count)).find(Boolean);
      const toRecorte = gaps.length
        ? `Diferença para a ${reference}: ${gaps.join(" e ")}.${notice ? ` ${notice}` : ""}`
        : `Não há ${reference} para esta série e componente.`;

      return {
        key: `${row.codesc}-${row.serieAno}-${row.componente}`,
        title: `${toTitleCase(row.componente)} — ${row.serieAno}`,
        text: `${values}. ${betweenEditions} ${toRecorte}`,
      };
    });
}

// Prefix for the downloaded CSV file (NOT part of toCsv's own output — see exportCsv in
// SarespReport.tsx). Without it, Excel on Windows doesn't reliably auto-detect UTF-8 for a
// double-clicked .csv and can fall back to the system codepage, turning "Português"/"Educação"
// into mojibake even though the file's bytes are valid UTF-8. Built via fromCharCode, code point
// 0xFEFF (byte-order mark), so the source file contains only plain ASCII: writing that code point
// as a literal character in source trips ESLint's no-irregular-whitespace rule.
export const CSV_BOM = String.fromCharCode(0xfeff);

// Casas decimais do CSV: as mesmas da tela. A fonte publica a proficiência com no máximo uma casa,
// e a diferença entre dois desses valores também cabe em uma casa (o excesso é resíduo binário). O
// percentual é calculado pelo Tempo Docente, não é publicado pela fonte, e segue a mesma convenção,
// com a metade arredondada para longe do zero (ver roundHalfAway e a seção do SARESP no README). Vírgula
// decimal, sem separador de milhar, como planilhas em português do Brasil esperam num arquivo ";".
export const CSV_DECIMALS = 1;

export function formatCsvNumber(value: number | null | undefined): string {
  return Number.isFinite(value as number) ? formatDecimal(value as number, CSV_DECIMALS, false) : "";
}

// Planilhas leem como fórmula um texto iniciado por =, +, -, @, tabulação ou quebra de linha
// (inclusive as formas de largura total). O apóstrofo à frente faz o conteúdo ser tratado como texto.
// Vale só para campos de texto: um número negativo formatado acima continua sendo número.
export function neutralizeCsvText(value: string): string {
  return /^[=+\-@\t\r\n＝＋－＠]/.test(value) ? `'${value}` : value;
}

// As colunas derivadas, que a fonte não publica, dizem no cabeçalho quem as calculou.
export const PERCENT_HEADER = "Variação calculada pelo Tempo Docente (%)";
// A diferença em pontos usa o mesmo cabeçalho no CSV e na tabela detalhada.
export const DIFFERENCE_HEADER = "Diferença calculada pelo Tempo Docente (pontos)";
export const REFERENCE_HEADERS = [
  "Média do mesmo período no recorte 2025 calculada pelo Tempo Docente (não é a média oficial da SEDUC-SP)",
  "Período da referência",
  "Escolas com dados na referência 2025",
  "Diferença escola − referência 2025 calculada pelo Tempo Docente (pontos)",
  "Observação sobre a referência",
] as const;

// Texto da coluna "Observação sobre a referência".
export function referenceSituation({ status, gap }: DetailReference): string {
  if (status !== "ok") return status === "loading" ? "Referência ainda não carregada" : REFERENCE_MESSAGES[status];
  return gap === null ? "Média calculada, escola sem resultado em 2025" : "Média calculada";
}

// CSV export for the "Exportar CSV" button — operates on the detailed (período-inclusive) rows.
// Codigo (codesc) and Regiao (codrmet) are included so two schools sharing a nomesc — confirmed
// in the real dataset, see lib/saresp/analysis.ts formatSchoolLabel — stay distinguishable in the
// exported file, not just in the app's own UI.
export function toCsv(rows: DetailedRow[], references: DetailReferences, year = ""): string {
  const headers = ["Escola", "Codigo", "Regiao", "Serie/Ano", "Componente", "Periodo", "Rede", "Prof 2024", "Prof 2025", DIFFERENCE_HEADER, PERCENT_HEADER, ...REFERENCE_HEADERS];
  const quote = (value: string) => `"${value.replaceAll('"', '""')}"`;
  const text = (value: string) => quote(neutralizeCsvText(value ?? ""));
  const number = (value: number | null) => quote(formatCsvNumber(value));
  const body = rows.map((row) => {
    const compared = detailReference(row, references, year);
    return [
      text(row.nomesc),
      text(row.codesc),
      text(row.codrmet),
      text(row.serieAno),
      text(row.componente),
      text(row.periodo),
      text(row.rede),
      number(row.prof2024),
      number(row.prof2025),
      number(row.diff),
      number(row.percent),
      number(compared.reference),
      text(compared.periodo),
      quote(compared.status === "ok" ? String(compared.schoolCount) : ""),
      number(compared.gap),
      text(referenceSituation(compared)),
    ].join(";");
  });

  return [headers.join(";"), ...body].join("\n");
}

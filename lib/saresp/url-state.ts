// Filtros do SARESP guardados no endereço (/saresp?...), para sobreviverem a recarregar, voltar e
// avançar. Funções puras, sem React, para serem testadas: ler a consulta, validar cada valor, montar a
// consulta, recuperar a escola exata pelo código e limpar. O endereço canônico continua /saresp.
//
// Regras para endereços escritos à mão ou antigos — um valor recusado é ignorado, nunca trocado por
// outro: parâmetro repetido; codificação inválida ou incompleta; caractere de controle; texto de busca
// longo demais; série, componente, período, rede ou ano fora das opções; código que não é de uma escola
// carregada. Parâmetros que não são do SARESP são mantidos como estão.
import { matchSchoolIndex, normalizeSearch } from "./analysis.ts";
import type { FilterState, SearchableIdentity } from "./types.ts";

export const SARESP_PATH = "/saresp";

export const URL_PARAMS = {
  school: "busca",
  code: "escola",
  series: "serie",
  component: "componente",
  period: "periodo",
  year: "ano",
  network: "rede",
} as const;

type ParamKey = keyof typeof URL_PARAMS;

// O maior nome de escola da base, somado aos nomes antigos, tem 115 caracteres.
export const SEARCH_MAX_LENGTH = 120;

export const YEAR_OPTIONS = ["2024", "2025", "Comparativo"];

export const INITIAL_FILTERS: FilterState = {
  school: "",
  series: "",
  component: "",
  period: "",
  year: "",
  network: "",
};

export interface AllowedValues {
  series: string[];
  components: string[];
  periods: string[];
  years: string[];
  networks: string[];
}

export interface UrlSelection {
  filters: FilterState;
  exactSchool: SearchableIdentity | null;
}

const UNSAFE_CHARACTERS = /[\p{Cc}\p{Cf}\u2028\u2029]/u;
const PARAM_NAMES: readonly string[] = Object.values(URL_PARAMS);

// null quando a codificação é inválida ou incompleta.
function decode(part: string): string | null {
  try {
    return decodeURIComponent(part.replaceAll("+", " "));
  } catch {
    return null;
  }
}

function pairs(search: string): Array<{ raw: string; name: string | null; value: string | null }> {
  return search
    .replace(/^\?/, "")
    .split("&")
    .filter(Boolean)
    .map((raw) => {
      const cut = raw.indexOf("=");
      return { raw, name: decode(cut < 0 ? raw : raw.slice(0, cut)), value: decode(cut < 0 ? "" : raw.slice(cut + 1)) };
    });
}

// Os parâmetros do SARESP presentes na consulta, ainda sem conferir o conteúdo. Repetidos, vazios,
// mal codificados ou com caractere de controle ficam de fora.
export function readQuery(search: string): Partial<Record<ParamKey, string>> {
  const all = pairs(search);
  const query: Partial<Record<ParamKey, string>> = {};
  for (const [key, name] of Object.entries(URL_PARAMS) as Array<[ParamKey, string]>) {
    const found = all.filter((pair) => pair.name === name);
    const value = found.length === 1 ? found[0].value : null;
    if (value && value.trim() && !UNSAFE_CHARACTERS.test(value)) query[key] = value;
  }
  return query;
}

// A consulta sem os parâmetros do SARESP ("" quando não sobra nada).
export function clearSearch(search: string): string {
  const others = pairs(search).filter((pair) => pair.name === null || !PARAM_NAMES.includes(pair.name));
  return others.length ? `?${others.map((pair) => pair.raw).join("&")}` : "";
}

const searchTextFits = (value: string) => value.length <= SEARCH_MAX_LENGTH && !UNSAFE_CHARACTERS.test(value);

export function buildSearch(filters: FilterState, schoolCode: string | null, currentSearch = ""): string {
  const values: Record<ParamKey, string> = {
    school: filters.school.trim() && searchTextFits(filters.school) ? filters.school : "",
    code: schoolCode ?? "",
    series: filters.series,
    component: filters.component,
    period: filters.period,
    year: filters.year,
    network: filters.network,
  };
  const own = new URLSearchParams();
  for (const [key, name] of Object.entries(URL_PARAMS) as Array<[ParamKey, string]>) {
    if (values[key]) own.append(name, values[key]);
  }
  const others = clearSearch(currentSearch).slice(1);
  const joined = [others, own.toString()].filter(Boolean).join("&");
  return joined ? `?${joined}` : "";
}

const oneOf = (value: string | undefined, options: string[]) => (value && options.includes(value) ? value : "");

// Filtros e escola exata que o endereço descreve, conferidos com os dados já carregados.
export function restoreFromSearch(search: string, index: SearchableIdentity[], allowed: AllowedValues): UrlSelection {
  const query = readQuery(search);
  const filters: FilterState = {
    school: query.school && searchTextFits(query.school) ? query.school : "",
    series: oneOf(query.series, allowed.series),
    component: oneOf(query.component, allowed.components),
    period: oneOf(query.period, allowed.periods),
    year: oneOf(query.year, allowed.years),
    network: oneOf(query.network, allowed.networks),
  };

  // O código, e só ele, identifica a escola escolhida: há nomes repetidos na base.
  const exactSchool = (query.code && index.find((entry) => entry.codesc === query.code)) || null;
  if (exactSchool) return { filters: { ...filters, school: exactSchool.nomesc }, exactSchool };

  // O endereço apontava uma escola que não foi reconhecida. Se o texto sozinho levaria a uma única
  // escola, ele também é descartado: a página não escolhe outra no lugar sem a pessoa pedir.
  const askedForSchool = pairs(search).some((pair) => pair.name === URL_PARAMS.code && pair.value !== "");
  if (askedForSchool && matchSchoolIndex(index, normalizeSearch(filters.school)).length === 1) filters.school = "";
  return { filters, exactSchool: null };
}

export interface UrlWindow {
  location: { pathname: string; search: string; hash: string };
  history: { state: unknown; replaceState(data: unknown, unused: string, url?: string): void };
}

// Escreve os filtros no endereço atual, sem criar entrada no histórico (digitar não vira "voltar").
export function writeUrl(target: UrlWindow, filters: FilterState, schoolCode: string | null): void {
  const { pathname, search, hash } = target.location;
  if (pathname.replace(/\/$/, "") !== SARESP_PATH) return;
  const next = buildSearch(filters, schoolCode, search);
  if (next === search) return;
  try {
    target.history.replaceState(target.history.state, "", `${pathname}${next}${hash}`);
  } catch {
    // Alguns navegadores limitam a frequência dessa chamada; a próxima mudança escreve o estado todo.
  }
}

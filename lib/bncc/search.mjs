export function normalizeSearchText(value = "") {
  return String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseSearchQuery(value = "") {
  const normalized = normalizeSearchText(value);
  const yearMatch = normalized.match(/\b([6-9])(?:º|o)?\s*ano\b/);
  const year = yearMatch ? `${yearMatch[1]}º ano` : "";
  const query = normalized
    .replace(/\b([6-9])(?:º|o)?\s*ano\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return { query, year };
}

// Texto pesquisável de um registro (campos concatenados e normalizados). Os registros dos catálogos são objetos imutáveis
// carregados uma vez por instância do Worker (ou do navegador); por isso o texto normalizado de cada um é calculado na
// primeira busca que o alcança e reaproveitado nas seguintes, em vez de normalizar todos os registros a cada requisição.
// A chave é o próprio objeto (WeakMap): nada é gravado no registro e nada impede a coleta de lixo. O resultado é
// exatamente o da concatenação e normalização anteriores (mesmos campos, mesma ordem, mesma normalização).
const textoDeBuscaPorRegistro = new WeakMap();

function textoDeBusca(skill) {
  let texto = textoDeBuscaPorRegistro.get(skill);
  if (texto === undefined) {
    texto = normalizeSearchText([
      skill.codigo,
      skill.texto,
      skill.objeto_conhecimento,
      skill.unidade_tematica,
      skill.campo_atuacao,
      skill.componente,
      skill.area,
      // Educação Infantil: objetivos (campo de experiências + faixa etária,
      // nome e texto por extenso) e direitos (nome oficial — "Brincar",
      // "Conhecer-se" etc., sem código).
      skill.campo_experiencia,
      skill.faixa_etaria,
      skill.faixa_etaria_descricao,
      skill.nome,
    ].filter(Boolean).join(" "));
    textoDeBuscaPorRegistro.set(skill, texto);
  }
  return texto;
}

export function filterSkills(skills, filters = {}) {
  const parsedQuery = parseSearchQuery(filters.query);
  const query = parsedQuery.query;
  const year = filters.year || parsedQuery.year;
  const unit = filters.unit || "";
  const object = filters.object || "";
  const competencia = filters.competencia || "";
  // Educação Infantil only — objetivos não têm ano/componente, o filtro
  // equivalente é por grupo/faixa etária (código "01"/"02"/"03").
  const faixa = filters.faixa || "";

  return skills.filter((skill) => {
    if (year) {
      const applicableYears = skill.anos_aplicaveis ?? (skill.ano ? [skill.ano] : []);
      if (!applicableYears.includes(year)) return false;
    }
    // Ensino Médio only — habilidades não têm ano/unidade_tematica fixos,
    // então o filtro equivalente é por competência específica associada.
    if (competencia && !(skill.competencias_especificas ?? []).includes(Number(competencia))) return false;
    if (faixa && skill.faixa_etaria_codigo !== faixa) return false;
    if (unit && skill.unidade_tematica !== unit && skill.campo_atuacao !== unit) return false;
    if (object && skill.objeto_conhecimento !== object) return false;
    if (!query) return true;

    return textoDeBusca(skill).includes(query);
  });
}

// `a.localeCompare(b, "pt-BR", { numeric: true })` cria um comparador novo a cada comparação; o `Intl.Collator` com as mesmas
// opções é o que a especificação usa por baixo e dá o mesmo resultado. Criado uma vez (sob demanda) e reutilizado. Valores que
// não são texto seguem pelo caminho original, para que o comportamento nesse caso (inclusive o erro) não mude.
let comparadorPtBr;

function compararPtBr(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return a.localeCompare(b, "pt-BR", { numeric: true });
  comparadorPtBr ??= new Intl.Collator("pt-BR", { numeric: true });
  return comparadorPtBr.compare(a, b);
}

export function uniqueSorted(values) {
  return [...new Set(values)].sort(compararPtBr);
}

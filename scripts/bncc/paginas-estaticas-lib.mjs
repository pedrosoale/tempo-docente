// Regras das páginas estáticas /bncc/{codigo}, sem nenhuma dependência do vinext: o que se espera do catálogo,
// o que cada HTML precisa ter, o orçamento de ativos e a publicação "tudo ou nada" em dist/client/bncc.
// O gerador (gerar-paginas-estaticas.mjs) e os testes usam estas mesmas funções.
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";

export const PADRAO = "/bncc/:codigo";
export const BASE_CANONICA = "https://tempodocente.com.br";
// Falha ao atingir este número, com folga antes do limite de 20.000 arquivos do plano gratuito da Cloudflare.
export const TETO_DE_ATIVOS = 19000;
const CAMINHO_VALIDO = /^\/bncc\/([a-z0-9]+)$/;
const ELEMENTOS_VAZIOS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);

export const sha256 = (dados) => createHash("sha256").update(dados).digest("hex");

/** Fichas que devem existir, lidas (só leitura) dos mesmos JSON que lib/bncc/data.ts importa. Mapa codigo → registro. */
export function fichasDoCatalogo(raiz) {
  const fonte = readFileSync(join(raiz, "lib", "bncc", "data.ts"), "utf8");
  const arquivos = [...fonte.matchAll(/from "@\/data\/bncc\/([^"]+\.json)"/g)].map((m) => m[1]);
  if (arquivos.length === 0) throw new Error("Não encontrei os catálogos importados por lib/bncc/data.ts.");
  const fichas = new Map();
  for (const arquivo of arquivos) {
    for (const registro of JSON.parse(readFileSync(join(raiz, "data", "bncc", arquivo), "utf8")).registros) {
      if (!registro.codigo || (registro.tipo !== "habilidade" && registro.tipo !== "objetivo_aprendizagem")) continue;
      const codigo = registro.codigo.toLowerCase();
      if (fichas.has(codigo)) throw new Error(`Código repetido no catálogo: ${registro.codigo}`);
      fichas.set(codigo, registro);
    }
  }
  return fichas;
}

/** Confere os caminhos gerados contra o catálogo: nenhum inválido, repetido, ausente ou extra. Devolve os códigos. */
export function conferirCaminhos(caminhos, fichas) {
  const invalidos = caminhos.filter((c) => typeof c !== "string" || !CAMINHO_VALIDO.test(c));
  if (invalidos.length > 0) throw new Error(`Caminho fora do padrão /bncc/{codigo}: ${invalidos.slice(0, 5).join(", ")}`);
  const codigos = caminhos.map((c) => CAMINHO_VALIDO.exec(c)[1]);
  const vistos = new Set();
  const repetidos = codigos.filter((c) => vistos.size === vistos.add(c).size);
  if (repetidos.length > 0) throw new Error(`Código gerado mais de uma vez: ${repetidos.slice(0, 5).join(", ")}`);
  const ausentes = [...fichas.keys()].filter((c) => !vistos.has(c));
  if (ausentes.length > 0) throw new Error(`Faltam ${ausentes.length} página(s) do catálogo: ${ausentes.slice(0, 5).join(", ")}`);
  const extras = codigos.filter((c) => !fichas.has(c));
  if (extras.length > 0) throw new Error(`Há ${extras.length} página(s) que não estão no catálogo: ${extras.slice(0, 5).join(", ")}`);
  return codigos.sort();
}

const decodificar = (s) => s.replaceAll("&#x27;", "'").replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");

/** Cada elemento do HTML com seus ancestrais (atributos crus). Scripts, estilos e comentários são ignorados. */
function elementos(html) {
  const limpo = html.replace(/<!--[\s\S]*?-->/g, "").replace(/(<(script|style)\b[^>]*>)[\s\S]*?(<\/\2>)/g, "$1$3");
  const pilha = [];
  const achados = [];
  for (const m of limpo.matchAll(/<(\/?)([a-zA-Z][\w:-]*)((?:[^<>"']|"[^"]*"|'[^']*')*)>/g)) {
    const [, fecha, nome, atributos] = m;
    const tag = nome.toLowerCase();
    if (fecha) {
      const i = pilha.map((e) => e.tag).lastIndexOf(tag);
      if (i >= 0) pilha.length = i;
      continue;
    }
    const elemento = { tag, atributos, ancestrais: [...pilha], inicio: m.index + m[0].length };
    achados.push(elemento);
    if (!ELEMENTOS_VAZIOS.has(tag) && !atributos.trimEnd().endsWith("/")) pilha.push(elemento);
  }
  return { achados, limpo };
}

/** Atributo ou estrutura que só um script (ou nada) revelaria. */
export function esconde(elemento) {
  // Os valores entre aspas saem antes, para "hidden" dentro de um class ou title não contar.
  const semValores = elemento.atributos.replace(/=\s*("[^"]*"|'[^']*')/g, "=v");
  return elemento.tag === "template" || /(^|\s)hidden(\s|=|\/|$)/.test(semValores) || /aria-hidden\s*=\s*"true"/.test(elemento.atributos)
    || /style\s*=\s*"[^"]*(display\s*:\s*none|visibility\s*:\s*hidden)/.test(elemento.atributos);
}

const textoDe = (limpo, elemento) => decodificar(limpo.slice(elemento.inicio, limpo.indexOf(`</${elemento.tag}>`, elemento.inicio)).replace(/<[^>]*>/g, ""));

/** Problemas de uma página gerada (lista vazia = aprovada). */
export function problemasDaPagina(html, codigo, registro) {
  const problemas = [];
  if (!/^<!DOCTYPE html>/i.test(html)) problemas.push("sem doctype");
  if (/<template id="B:|<div hidden id="S:|\$RC\(/.test(html)) problemas.push("depende de script para trocar o esqueleto pelo conteúdo");
  if (/localhost|127\.0\.0\.1/.test(html)) problemas.push("endereço local no HTML");
  const { achados, limpo } = elementos(html);
  const artigos = achados.filter((e) => e.tag === "article" && /class="bncc-skill-page"/.test(e.atributos));
  const titulos = achados.filter((e) => e.tag === "h1");
  if (artigos.length !== 1) problemas.push(`esperava 1 artigo da ficha, há ${artigos.length}`);
  if (titulos.length !== 1) problemas.push(`esperava 1 h1, há ${titulos.length}`);
  if (artigos.length === 1) {
    const artigo = artigos[0];
    if (!artigo.ancestrais.some((e) => e.tag === "main" && /id="main-content"/.test(e.atributos))) problemas.push("artigo fora do conteúdo principal");
    if ([artigo, ...artigo.ancestrais].some(esconde)) problemas.push("artigo oculto");
    const dentro = achados.filter((e) => e.ancestrais.includes(artigo));
    if (!dentro.some((e) => e.tag === "nav" && /aria-label="Breadcrumb"/.test(e.atributos))) problemas.push("sem breadcrumb");
    if (!dentro.some((e) => /id="curriculum-title"/.test(e.atributos))) problemas.push("sem informações curriculares");
    if (!dentro.some((e) => /id="fonte"/.test(e.atributos))) problemas.push("sem fonte");
    if (!dentro.some((e) => e.tag === "nav" && /class="bncc-adjacent"/.test(e.atributos))) problemas.push("sem navegação anterior/próxima");
    const atual = dentro.find((e) => e.tag === "span" && /aria-current="page"/.test(e.atributos));
    if (!atual || textoDe(limpo, atual) !== registro.codigo) problemas.push("código ausente no breadcrumb");
    if (!dentro.some((e) => e.tag === "code" && textoDe(limpo, e) === registro.codigo)) problemas.push("código ausente");
  }
  if (titulos.length === 1) {
    if ([titulos[0], ...titulos[0].ancestrais].some(esconde)) problemas.push("h1 oculto");
    if (textoDe(limpo, titulos[0]) !== registro.texto) problemas.push("texto oficial diferente");
  }
  const cabeca = /<head>[\s\S]*?<\/head>/.exec(html)?.[0] ?? "";
  if (!/<title>[^<]+<\/title>/.test(cabeca) || !/<meta name="description" content="[^"]+"/.test(cabeca) || !/<link rel="canonical"/.test(cabeca)) problemas.push("metadados incompletos no <head>");
  const canonicos = [...html.matchAll(/<link rel="canonical" href="([^"]*)"/g)].map((m) => m[1]);
  if (canonicos.length !== 1 || canonicos[0] !== `${BASE_CANONICA}/bncc/${codigo}`) problemas.push("canonical incorreto");
  return problemas;
}

/** Quantos arquivos o Wrangler enviaria. Padrões de .assetsignore que não sejam nomes simples não excluem nada (conta a mais). */
export function contarAtivos(pasta) {
  const ignorar = new Set(
    existsSync(join(pasta, ".assetsignore"))
      ? readFileSync(join(pasta, ".assetsignore"), "utf8").split("\n").map((l) => l.trim()).filter((l) => /^[\w.-]+$/.test(l))
      : [],
  );
  const naRaiz = new Set([".assetsignore", "_redirects", "_headers"]);
  const contar = (dir, raiz) => readdirSync(dir, { withFileTypes: true }).reduce((total, e) => {
    if (ignorar.has(e.name) || (raiz && naRaiz.has(e.name))) return total;
    return total + (e.isDirectory() ? contar(join(dir, e.name), false) : 1);
  }, 0);
  return contar(pasta, true);
}

export function conferirOrcamento(ativosSemAsPaginas, paginas, teto = TETO_DE_ATIVOS) {
  const total = ativosSemAsPaginas + paginas;
  if (total >= teto) throw new Error(`Orçamento de ativos estourado: ${total} arquivos (teto ${teto}).`);
  return total;
}

/** Apaga a saída de uma geração anterior. Recusa apagar uma pasta que tenha qualquer outra coisa. */
export function removerSaida(destino) {
  if (!existsSync(destino)) return;
  const estranhos = readdirSync(destino, { withFileTypes: true }).filter((e) => !e.isFile() || !/^[a-z0-9]+\.html$/.test(e.name));
  if (estranhos.length > 0) throw new Error(`${destino} tem conteúdo que não é do gerador: ${estranhos.slice(0, 3).map((e) => e.name).join(", ")}`);
  rmSync(destino, { recursive: true, force: true });
}

/**
 * Publica as páginas já validadas: monta a pasta completa em `montagem`, confere os hashes e só então a renomeia
 * para `destino`. Se algo falhar, `destino` não existe. `hashes` é o mapa codigo → sha256 do HTML validado.
 */
export function publicar(origem, montagem, destino, hashes, copiar = copyFileSync) {
  removerSaida(destino);
  rmSync(montagem, { recursive: true, force: true });
  mkdirSync(montagem, { recursive: true });
  for (const [codigo, hash] of Object.entries(hashes)) {
    const arquivo = join(montagem, `${codigo}.html`);
    copiar(join(origem, `${codigo}.html`), arquivo);
    if (sha256(readFileSync(arquivo)) !== hash) throw new Error(`Cópia diferente do HTML validado: ${codigo}`);
  }
  const copiados = readdirSync(montagem).length;
  if (copiados !== Object.keys(hashes).length) throw new Error(`Saída parcial: ${copiados} de ${Object.keys(hashes).length} páginas.`);
  renameSync(montagem, destino);
}

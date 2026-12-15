// Depois do `vinext build`, grava as fichas /bncc/{codigo} como arquivos estáticos em dist/client/bncc/{codigo}.html,
// para a camada de ativos da Cloudflare respondê-las sem executar o Worker.
//
// - Cada ficha é pedida ao PRÓPRIO Worker compilado (dist/server/index.js), pela interface padrão `fetch` da
//   Cloudflare: é a mesma página que ele serviria. Nenhum módulo interno do vinext é usado.
// - O pedido usa o User-Agent de um robô que não executa JavaScript; para esses, o App Router entrega os metadados
//   completos no <head> (opção `htmlLimitedBots`). A validação abaixo falha se isso deixar de valer.
// - A lista de códigos vem do catálogo. dist/server não é alterado; um código inexistente cai no Worker, como hoje.
// - Tudo é validado antes, e a pasta final só aparece completa (ou não aparece).
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { BASE_CANONICA, PADRAO, conferirCaminhos, conferirOrcamento, contarAtivos, fichasDoCatalogo, problemasDaPagina, publicar, removerSaida, sha256 } from "./paginas-estaticas-lib.mjs";

const USER_AGENT = "Twitterbot/1.0 (pre-geracao local das fichas BNCC)";

const raiz = resolve(process.cwd());
const dist = join(raiz, "dist");
const servidor = join(dist, "server");
const ativos = join(dist, "client");
const temporario = join(dist, ".bncc-paginas-estaticas");
const destino = join(ativos, "bncc");
const manifesto = join(servidor, "bncc-paginas-estaticas.json");

/** Arquivos de página que atendem /bncc/{codigo} em app/ (grupos de rota entre parênteses não entram no endereço). */
function paginasDaRota(pasta, segmentos = []) {
  return readdirSync(pasta, { withFileTypes: true }).flatMap((e) => {
    if (e.isDirectory()) return paginasDaRota(join(pasta, e.name), /^\(.*\)$/.test(e.name) ? segmentos : [...segmentos, e.name]);
    return /^page\.(tsx|ts|jsx|js)$/.test(e.name) && /^bncc\/\[[^.\]]+\]$/.test(segmentos.join("/")) ? [join(pasta, e.name)] : [];
  });
}

async function gerar() {
  const entrada = join(servidor, "index.js");
  if (!existsSync(entrada) || !existsSync(join(servidor, "BUILD_ID")) || !existsSync(ativos)) {
    throw new Error("Saída do build incompleta (dist/server/index.js, BUILD_ID ou dist/client): rode `vinext build` antes.");
  }

  // Nada de uma geração anterior sobrevive a uma falha desta.
  removerSaida(destino);
  rmSync(manifesto, { force: true });
  rmSync(temporario, { recursive: true, force: true });

  const rotas = paginasDaRota(join(raiz, "app"));
  if (rotas.length !== 1) throw new Error(`Esperava exatamente uma página para ${PADRAO}; encontrei ${rotas.length}.`);

  const fichas = fichasDoCatalogo(raiz);
  const buildId = readFileSync(join(servidor, "BUILD_ID"), "utf8").trim();
  const hashDoWorker = sha256(readFileSync(entrada));
  const { default: worker } = await import(pathToFileURL(entrada).href);
  if (typeof worker?.fetch !== "function") throw new Error("dist/server/index.js não exporta um Worker com fetch().");

  const pendentes = [];
  const contexto = { waitUntil: (promessa) => pendentes.push(promessa), passThroughOnException() {} };
  const ambiente = { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } };
  const pedir = (caminho) => worker.fetch(new Request(`${BASE_CANONICA}${caminho}`, { headers: { "user-agent": USER_AGENT } }), ambiente, contexto);

  const inicio = Date.now();
  try {
    mkdirSync(join(temporario, "bncc"), { recursive: true });
    for (const codigo of [...fichas.keys()].sort()) {
      const resposta = await pedir(`/bncc/${codigo}`);
      const html = await resposta.text();
      if (resposta.status !== 200 || !(resposta.headers.get("content-type") ?? "").startsWith("text/html")) {
        throw new Error(`O Worker respondeu ${resposta.status} para /bncc/${codigo}.`);
      }
      writeFileSync(join(temporario, "bncc", `${codigo}.html`), html);
    }
    const inexistente = await pedir("/bncc/codigo0inexistente");
    await inexistente.text();
    if (inexistente.status !== 404) throw new Error(`Código inexistente deveria dar 404; o Worker respondeu ${inexistente.status}.`);
    await Promise.all(pendentes);

    // Confere o conjunto e valida TODAS antes de publicar qualquer uma.
    const codigos = conferirCaminhos(readdirSync(join(temporario, "bncc")).map((nome) => `/bncc/${nome.replace(/\.html$/, "")}`), fichas);
    const hashes = {};
    const reprovadas = [];
    for (const codigo of codigos) {
      const conteudo = readFileSync(join(temporario, "bncc", `${codigo}.html`));
      const problemas = problemasDaPagina(conteudo.toString("utf8"), codigo, fichas.get(codigo));
      if (problemas.length > 0) reprovadas.push(`  /bncc/${codigo}: ${problemas.join("; ")}`);
      hashes[codigo] = sha256(conteudo);
    }
    if (reprovadas.length > 0) throw new Error(`${reprovadas.length} página(s) reprovada(s):\n${reprovadas.slice(0, 10).join("\n")}`);

    const totalDeAtivos = conferirOrcamento(contarAtivos(ativos), codigos.length);
    if (sha256(readFileSync(entrada)) !== hashDoWorker) throw new Error("dist/server/index.js mudou durante a pré-geração.");

    publicar(join(temporario, "bncc"), join(temporario, "pronto"), destino, hashes);
    // O manifesto fica em dist/server (não é enviado como ativo) e não tem data: o mesmo build dá o mesmo arquivo.
    writeFileSync(manifesto, JSON.stringify({ padrao: PADRAO, buildId, total: codigos.length, paginas: hashes }, null, 1) + "\n");
    console.log(`  Páginas /bncc/{codigo} geradas como arquivos estáticos: ${codigos.length} em ${((Date.now() - inicio) / 1000).toFixed(1)} s; ${totalDeAtivos} ativos no total.`);
  } finally {
    rmSync(temporario, { recursive: true, force: true });
  }
}

// No sucesso o processo termina sozinho (sem process.exit, para não encobrir recurso pendente). Na falha a saída é
// forçada com código 1, e `npm run deploy` para aqui.
try {
  await gerar();
} catch (erro) {
  console.error(`\nERRO ao gerar as páginas estáticas /bncc/{codigo}. Nada foi publicado.\n${erro.message}`);
  process.exit(1);
}

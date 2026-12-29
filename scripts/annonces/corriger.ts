// Page locale pour corriger les cartes des annonces : douteuses d'abord, puis confirmation des autres.
// Usage, depuis la racine du projet : npx tsx scripts/annonces/corriger.ts → http://localhost:3210
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { z } from "zod";
import { ANSWERS, answersSchema, COMMENTS, commentsSchema, editionOf, fileOf, imageOf, isAnalysed, LISTINGS, listingIds, listingUrl, loadPrintings, readAnalysis, readAnswers, readComments, readListing } from "./catalog";

const PORT = 3210;
const ORIGIN = `http://localhost:${PORT}`;
const MAX_BODY = 200_000_000;
const HERE = path.join("scripts", "annonces");

const names = new Map(
  (JSON.parse(readFileSync(path.join("tests", "fixtures", "catalog.json"), "utf8")) as { cards: { id: string; displayName: string }[] }).cards.map(({ id, displayName }) => [id, displayName]),
);
// Une ligne par image : deux tirages qui la partagent ne se distinguent pas.
const printings = [
  ...new Map(
    loadPrintings()
      .filter(({ imagePath }) => imagePath)
      .map((printing) => [
        imageOf(printing),
        { image: imageOf(printing), card: printing.cardId, name: names.get(printing.cardId) ?? "", number: printing.collectorNumber, language: printing.language, set: printing.setCode, edition: editionOf(printing) },
      ]),
  ).values(),
];

const answersBody = z.object({ listing: z.string(), answers: answersSchema, removed: z.array(z.string()) });
const commentBody = z.object({ listing: z.string(), comments: commentsSchema });
const listingBody = z.object({ title: z.string().min(1), description: z.string(), url: listingUrl.optional(), photos: z.array(z.string().regex(/^data:image\/(jpeg|png|webp);base64,/)).min(1).max(30) });
let analysing = false;

function state() {
  return {
    printings,
    analysing,
    listings: listingIds()
      .filter(isAnalysed)
      .map((id) => ({ id, ...readListing(id), ...readAnalysis(id), answers: readAnswers(id), comments: readComments(id) })),
  };
}

function checkListing(listing: string) {
  if (!listingIds().includes(listing)) throw new Error(`Annonce inconnue : ${listing}`);
}

function saveComments({ listing, comments }: z.infer<typeof commentBody>) {
  checkListing(listing);
  // Un commentaire vidé est supprimé.
  const kept = Object.entries({ ...readComments(listing), ...comments }).filter(([, text]) => text.trim());
  writeFileSync(path.join(LISTINGS, listing, COMMENTS), JSON.stringify(Object.fromEntries(kept), null, 1));
}

function saveAnswers({ listing, answers, removed }: z.infer<typeof answersBody>) {
  checkListing(listing);
  const all = { ...readAnswers(listing), ...answers };
  for (const id of removed) delete all[id];
  writeFileSync(path.join(LISTINGS, listing, ANSWERS), JSON.stringify(all, null, 1));
}

function addListing({ title, description, url, photos }: z.infer<typeof listingBody>) {
  const folder = path.join(LISTINGS, `depot-${Date.now()}`);
  mkdirSync(folder, { recursive: true });
  photos.forEach((photo, i) => {
    const [head, data] = photo.split(",");
    writeFileSync(path.join(folder, `photo-${String(i + 1).padStart(2, "0")}.${/image\/(\w+)/.exec(head)![1]}`), Buffer.from(data, "base64"));
  });
  // En dernier : une annonce n'existe qu'une fois ses photos écrites.
  writeFileSync(path.join(folder, "annonce.json"), JSON.stringify({ titre: title, description, url }));
  analysing = true;
  // Autre processus : l'analyse dure des minutes et figerait la page. `execArgv` : le chargeur de tsx.
  spawn(process.execPath, [...process.execArgv, path.join(HERE, "index.ts")], { stdio: "inherit" }).on("exit", () => (analysing = false));
}

async function readBody(request: IncomingMessage): Promise<unknown> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of request as AsyncIterable<Buffer>) {
    size += part.length;
    if (size > MAX_BODY) throw new Error("Envoi trop gros.");
    parts.push(part);
  }
  return JSON.parse(Buffer.concat(parts).toString("utf8"));
}

/** Fichier d'une adresse ; null : inconnu. Les noms sont comparés à ceux connus, jamais suivis tels quels. */
function fileAt(url: URL): string | null {
  if (url.pathname === "/") return path.join(HERE, "correction.html");
  const [, kind, folder, name] = decodeURIComponent(url.pathname).split("/");
  if (kind === "catalogue" && printings.some(({ image }) => image === folder)) return path.join("public", "card-images", folder);
  if (!listingIds().includes(folder) || !isAnalysed(folder)) return null;
  const card = readAnalysis(folder).cards.find(({ id }) => id === name);
  if (kind === "carte" && card) return path.join(LISTINGS, folder, "cartes", `${fileOf(card.id)}.jpg`);
  return null;
}

async function reply(request: IncomingMessage, response: ServerResponse) {
  try {
    // Un autre site ouvert dans le navigateur ne doit ni lire ni écrire ici.
    if (request.headers.host !== `localhost:${PORT}` || (request.method === "POST" && request.headers.origin !== ORIGIN)) {
      response.writeHead(403).end();
      return;
    }
    const url = new URL(request.url ?? "/", ORIGIN);
    if (url.pathname === "/etat") {
      response.setHeader("content-type", "application/json").end(JSON.stringify(state()));
      return;
    }
    if (request.method === "POST") {
      const body = await readBody(request);
      if (url.pathname === "/reponses") saveAnswers(answersBody.parse(body));
      else if (url.pathname === "/commentaires") saveComments(commentBody.parse(body));
      else if (url.pathname === "/annonce") addListing(listingBody.parse(body));
      response.writeHead(204).end();
      return;
    }
    const file = fileAt(url);
    if (!file || !existsSync(file)) {
      response.writeHead(404).end();
      return;
    }
    if (file.endsWith(".html")) response.setHeader("content-type", "text/html; charset=utf-8");
    response.end(readFileSync(file));
  } catch (error) {
    console.error(error);
    response.writeHead(500).end(String(error));
  }
}

createServer((request, response) => void reply(request, response)).listen(PORT, "localhost", () => console.log(`Correction : ${ORIGIN}`));

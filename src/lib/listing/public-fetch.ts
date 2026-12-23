// Lecture d'une adresse donnée par un membre. Le serveur ne doit jamais atteindre par là une machine interne
// (SSRF) : HTTPS seulement, et adresse IP contrôlée au moment de la connexion. Contrôlée avant, un DNS qui change
// de réponse entre les deux suffirait à passer.
import { lookup, type LookupAddress } from "node:dns";
import { get } from "node:https";
import type { IncomingMessage } from "node:http";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { APP_USER_AGENT } from "@/lib/app-user-agent";

const TIMEOUT_MS = 12_000;
const MAX_REDIRECTS = 5;

/** Plages IPv4 privées, locales, réservées ou de diffusion. */
const PRIVATE_IPV4 = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const;
/** Seules adresses IPv6 publiques ; le reste (locales, IPv4 déguisées) est refusé. */
const PUBLIC_IPV6 = [["2000::", 3]] as const;
/** Exceptions dans la plage publique : Teredo et 6to4 (cachent une IPv4), documentation. */
const TUNNELS_IPV6 = [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
] as const;

function blockList(ranges: readonly (readonly [string, number])[], family: "ipv4" | "ipv6") {
  const list = new BlockList();
  for (const [address, prefix] of ranges) list.addSubnet(address, prefix, family);
  return list;
}

const privateIpv4 = blockList(PRIVATE_IPV4, "ipv4");
const publicIpv6 = blockList(PUBLIC_IPV6, "ipv6");
const tunnelsIpv6 = blockList(TUNNELS_IPV6, "ipv6");

export function isPublicAddress(address: string): boolean {
  switch (isIP(address)) {
    case 4:
      return !privateIpv4.check(address, "ipv4");
    case 6:
      return publicIpv6.check(address, "ipv6") && !tunnelsIpv6.check(address, "ipv6");
    default:
      return false;
  }
}

/** HTTPS, sans identifiants ni port, sur un nom de domaine : une IP écrite telle quelle échapperait au contrôle du DNS. */
export function isFetchableUrl(url: URL): boolean {
  return url.protocol === "https:" && !url.username && !url.password && !url.port && isIP(url.hostname.replace(/^\[|\]$/g, "")) === 0;
}

const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, addresses: LookupAddress[]) => {
    if (error) return callback(error, "", 0);
    if (!addresses.every(({ address }) => isPublicAddress(address))) return callback(new Error(`Adresse interne refusée : ${hostname}`), "", 0);
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

function request(url: URL, accept: string, signal: AbortSignal): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    const headers = { accept, "accept-language": "fr,en;q=0.8", "accept-encoding": "identity", "user-agent": APP_USER_AGENT };
    get(url, { headers, lookup: publicLookup, signal }, resolve).on("error", reject);
  });
}

export type PublicResponse =
  | { status: "ok"; url: URL; contentType: string; body: Buffer }
  | { status: "http"; code: number }
  /** Adresse refusée, réseau, délai dépassé ou réponse trop lourde. */
  | { status: "error"; reason: string };

export type PublicFetch = (url: URL, options: { accept: string; maxBytes: number }) => Promise<PublicResponse>;

/** Lit une adresse publique, redirections comprises (chacune contrôlée). */
export const fetchPublic: PublicFetch = async (start, { accept, maxBytes }) => {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let url = start;
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (!isFetchableUrl(url)) return { status: "error", reason: `Adresse refusée : ${url.origin}` };
      const response = await request(url, accept, signal);
      const code = response.statusCode ?? 0;
      if (code >= 300 && code < 400 && response.headers.location) {
        response.destroy();
        url = new URL(response.headers.location, url);
        continue;
      }
      if (code !== 200) {
        response.destroy();
        return { status: "http", code };
      }
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of response as AsyncIterable<Buffer>) {
        size += chunk.length;
        // Sortir de la boucle ferme la connexion.
        if (size > maxBytes) return { status: "error", reason: `Réponse de plus de ${maxBytes} octets` };
        chunks.push(chunk);
      }
      return { status: "ok", url, contentType: response.headers["content-type"] ?? "", body: Buffer.concat(chunks) };
    }
    return { status: "error", reason: "Trop de redirections" };
  } catch (error) {
    return { status: "error", reason: error instanceof Error ? error.message : String(error) };
  }
};

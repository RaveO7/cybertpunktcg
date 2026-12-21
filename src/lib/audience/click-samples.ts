import { prisma } from "../prisma";
import { utcDay, type Device } from "./classify";
import type { ClickTarget } from "./clicks";

export type ClickBatch = {
  path: string;
  device: Device;
  viewport: number;
  clicks: { x: number; y: number; target: ClickTarget; rage: boolean; dead: boolean }[];
};

/** Enregistre le lot de clics d'une page, sans rien qui relie ce lot à un visiteur ou à un autre lot. */
export async function recordClicks({ clicks, ...page }: ClickBatch, now = new Date()) {
  const day = utcDay(now);
  await prisma.clickSample.createMany({ data: clicks.map((click) => ({ ...page, ...click, day, createdAt: now })) });
}

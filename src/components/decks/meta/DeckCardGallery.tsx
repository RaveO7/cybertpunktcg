"use client";

import { useState } from "react";
import { CardImage } from "@/components/CardImage";
import { DeckCardDialog } from "@/components/decks/meta/DeckCardDialog";
import type { DeckCardLine } from "@/lib/meta-decks/read";

/** Section de la page d'un deck : un type de carte (libellés traduits côté serveur, le bloc catalog n'est pas envoyé au navigateur). */
export type DeckCardGroup = { key: string; label: string; typeLabel: string; lines: DeckCardLine[] };

/** Cartes d'un deck en grandes images, par type ; un clic ouvre la fiche de la carte. */
export function DeckCardGallery({ groups }: { groups: DeckCardGroup[] }) {
  const [selected, setSelected] = useState<number | null>(null);
  // Ordre de navigation de la fiche (flèches) : celui de l'affichage.
  const ordered = groups.flatMap((group) => group.lines.map((line) => ({ line, typeLabel: group.typeLabel })));

  return (
    <div className="flex flex-col gap-8">
      {groups.map((group) => (
        <section key={group.key} aria-labelledby={`deck-${group.key}`}>
          <h2 id={`deck-${group.key}`} className="mb-3 flex items-baseline gap-2 border-b border-line pb-2 text-lg text-cyan">
            {group.label}
            <span className="font-mono text-sm text-muted tabular-nums">{group.lines.reduce((sum, line) => sum + line.quantity, 0)}</span>
          </h2>
          <ul className={`grid gap-3 sm:gap-4 ${group.key === "Legend" ? "grid-cols-3 sm:max-w-2xl" : "grid-cols-3 sm:grid-cols-4 lg:grid-cols-6"}`}>
            {group.lines.map((line) => (
              <li key={line.cardId}>
                <button
                  type="button"
                  className="group block w-full text-left focus-visible:outline-2 focus-visible:outline-cyan"
                  onClick={() => setSelected(ordered.findIndex((entry) => entry.line === line))}
                >
                  <span className="relative block transition duration-200 group-hover:-translate-y-1">
                    {line.imagePath ? (
                      <CardImage
                        src={line.imagePath}
                        alt=""
                        loading="lazy"
                        sizes="(min-width: 1024px) 170px, (min-width: 640px) 25vw, 33vw"
                        className="aspect-[63/88] w-full rounded-lg bg-black object-contain shadow-[0_8px_24px_rgba(0,0,0,0.5)] ring-1 ring-line transition group-hover:ring-2 group-hover:ring-cyan"
                      />
                    ) : (
                      <span className="grid aspect-[63/88] w-full place-items-center rounded-lg border border-dashed border-line p-1 text-center text-[11px] text-muted">
                        {line.name}
                      </span>
                    )}
                    {line.quantity > 1 ? (
                      <span className="absolute top-1.5 right-1.5 rounded-md border border-yellow/60 bg-black/85 px-1.5 py-0.5 font-mono text-xs font-bold text-yellow tabular-nums">
                        ×{line.quantity}
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-1.5 block truncate text-[12px] text-foreground/85 group-hover:text-cyan">{line.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {selected !== null ? (
        <DeckCardDialog
          entries={ordered}
          index={selected}
          onNavigate={setSelected}
          onClose={() => setSelected(null)}
        />
      ) : null}
    </div>
  );
}

import type { ExampleCard } from "@/lib/rules/examples";

/** Fiche d'une carte du tutoriel : image, nom, type, coût, Power et note d'exemple. */
export function CardSheet({ card, note }: { card: ExampleCard; note: string }) {
  return (
    <div className="overflow-hidden border border-cyan/50 bg-black shadow-[0_20px_50px_rgba(0,0,0,0.65)]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={card.imagePath} alt={card.name} className="aspect-card w-full object-cover" />
      <div className="space-y-1 border-t border-line bg-panel p-2 text-left">
        <p className="text-xs font-medium leading-snug text-yellow">{card.name}</p>
        <p className="font-mono text-[0.65rem] uppercase tracking-wider text-cyan">
          {card.type}
          {card.cost != null ? ` · ${card.cost}€$` : ""}
          {card.power != null ? ` · P${card.power}` : ""}
        </p>
        <p className="text-[0.7rem] leading-snug text-muted">{note}</p>
      </div>
    </div>
  );
}

"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { useTranslations } from "next-intl";
import { useModal } from "@/components/use-modal";

/** Nombre de touches pour ouvrir le produit. */
const TAPS = 3;
const FLIGHT_MS = 800;
const BURST_MS = 650;
const CARD_RATIO = 63 / 88;

type Phase = "flight" | "idle" | "burst";

/**
 * Mise en scène d'une ouverture : l'image du produit quitte la fiche et vient au centre en faisant
 * un tour sur elle-même, attend en remuant, puis s'ouvre après {@link TAPS} touches (secousses et
 * éclat de plus en plus forts). Animations Web (WAAPI) uniquement : transform, opacité et filtre.
 */
export function SealedOpeningIntro({
  figure,
  imageSrc,
  productName,
  onDone,
  onCancel,
}: {
  /** Cadre de l'image du produit sur la fiche : point de départ du vol, image masquée pendant la scène. */
  figure: RefObject<HTMLElement | null>;
  /** Image déjà affichée sur la fiche (voir {@link introImage}). */
  imageSrc: string;
  productName: string;
  /** Produit ouvert ou scène passée : afficher le formulaire. */
  onDone: () => void;
  /** Échap : tout fermer. */
  onCancel: () => void;
}) {
  const t = useTranslations("sealed");
  const [phase, setPhase] = useState<Phase>("flight");
  const [taps, setTaps] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const flightRef = useRef<HTMLDivElement>(null);
  const idleRef = useRef<HTMLDivElement>(null);
  const shakeRef = useRef<HTMLButtonElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  });

  useModal(rootRef, { onClose: onCancel, initialFocus: shakeRef });

  // Vol de la fiche vers le centre : l'image d'origine est masquée le temps de la scène.
  useEffect(() => {
    const flight = flightRef.current;
    const backdrop = backdropRef.current;
    const anchor = figure.current?.querySelector("img");
    if (!flight || !backdrop || !anchor) return;
    const from = anchor.getBoundingClientRect();
    const to = flight.getBoundingClientRect();
    const dx = from.left + from.width / 2 - (to.left + to.width / 2);
    const dy = from.top + from.height / 2 - (to.top + to.height / 2);
    const scale = from.width / to.width;
    anchor.style.visibility = "hidden";
    backdrop.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400, easing: "ease-out", fill: "both" });
    const move = flight.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(${scale}) rotate(0deg)` },
        { transform: "translate(0, 0) scale(1) rotate(360deg)" },
      ],
      { duration: FLIGHT_MS, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "both" },
    );
    let alive = true;
    // Annulée au démontage (mode strict compris) : rien à faire dans ce cas.
    move.finished.then(
      () => {
        if (alive) setPhase("idle");
      },
      () => undefined,
    );
    return () => {
      alive = false;
      move.cancel();
      anchor.style.visibility = "";
    };
  }, [figure]);

  // Attente : petits rebonds et légers tremblements, en boucle.
  useEffect(() => {
    if (phase !== "idle") return;
    const idle = idleRef.current?.animate(
      [
        { transform: "translateY(0) rotate(0deg)" },
        { transform: "translateY(-10px) rotate(0deg)", offset: 0.2 },
        { transform: "translateY(0) rotate(0deg)", offset: 0.4 },
        { transform: "translateY(-4px) rotate(0deg)", offset: 0.52 },
        { transform: "translateY(0) rotate(0deg)", offset: 0.62 },
        { transform: "translateY(0) rotate(-1.5deg)", offset: 0.72 },
        { transform: "translateY(0) rotate(1.5deg)", offset: 0.8 },
        { transform: "translateY(0) rotate(-1deg)", offset: 0.88 },
        { transform: "translateY(0) rotate(0deg)" },
      ],
      { duration: 1800, iterations: Infinity, easing: "ease-in-out" },
    );
    return () => idle?.cancel();
  }, [phase]);

  // Éclat final, puis le formulaire.
  useEffect(() => {
    if (phase !== "burst") return;
    flashRef.current?.animate(
      [
        { opacity: 0, transform: "scale(0.3)" },
        { opacity: 1, transform: "scale(1)", offset: 0.35 },
        { opacity: 0, transform: "scale(1.6)" },
      ],
      { duration: BURST_MS, easing: "ease-out", fill: "both" },
    );
    flightRef.current?.animate(
      [
        { transform: "scale(1)", opacity: 1, filter: "brightness(1)" },
        { transform: "scale(1.3)", opacity: 0, filter: "brightness(3)" },
      ],
      { duration: BURST_MS * 0.7, easing: "ease-in", fill: "both" },
    );
    const timer = window.setTimeout(() => onDoneRef.current(), BURST_MS);
    return () => window.clearTimeout(timer);
  }, [phase]);

  function tap() {
    if (phase !== "idle") return;
    const next = taps + 1;
    setTaps(next);
    if (next >= TAPS) {
      setPhase("burst");
      return;
    }
    // Secousse de plus en plus forte à chaque touche.
    const shift = 5 * next;
    const turn = 3 * next;
    shakeRef.current?.animate(
      [
        { transform: "translate(0, 0) rotate(0deg) scale(1)" },
        { transform: `translate(${-shift}px, 0) rotate(${-turn}deg) scale(${1 + 0.04 * next})`, offset: 0.15 },
        { transform: `translate(${shift}px, 0) rotate(${turn}deg)`, offset: 0.35 },
        { transform: `translate(${-shift * 0.7}px, 0) rotate(${-turn * 0.7}deg)`, offset: 0.55 },
        { transform: `translate(${shift * 0.4}px, 0) rotate(${turn * 0.4}deg)`, offset: 0.75 },
        { transform: "translate(0, 0) rotate(0deg) scale(1)" },
      ],
      { duration: 380 + 80 * next, easing: "ease-out" },
    );
  }

  const glow = Math.min(taps, TAPS - 1);
  return (
    <div ref={rootRef} className="fixed inset-0 z-[60] overflow-hidden" role="dialog" aria-modal="true" aria-label={t("titleOpen", { name: productName })}>
      <div ref={backdropRef} className="absolute inset-0 bg-black/85 opacity-0" aria-hidden />
      <div
        ref={flashRef}
        className="pointer-events-none absolute inset-0 opacity-0"
        style={{ background: "radial-gradient(circle at center, rgba(255,255,255,0.95) 0%, rgba(252,238,10,0.55) 25%, transparent 60%)" }}
        aria-hidden
      />

      <div className="absolute inset-0 flex flex-col items-center justify-center gap-6 px-6">
        <div
          ref={flightRef}
          className="will-change-transform"
          style={{ width: `min(78vw, calc(min(62dvh, 460px) * ${CARD_RATIO}))`, aspectRatio: `${CARD_RATIO}` }}
        >
          <div ref={idleRef} className="h-full w-full">
            <button
              ref={shakeRef}
              type="button"
              onClick={tap}
              className="block h-full w-full touch-manipulation outline-none focus-visible:ring-2 focus-visible:ring-yellow"
              aria-label={t("introTapLabel", { name: productName, left: TAPS - taps })}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- copie de l'image déjà chargée sur la fiche */}
              <img
                src={imageSrc}
                alt=""
                draggable={false}
                className="h-full w-full object-contain transition-[filter] duration-300"
                style={{
                  filter:
                    glow === 0
                      ? "none"
                      : `drop-shadow(0 0 ${10 + 14 * glow}px rgba(252,238,10,${0.35 + 0.25 * glow})) brightness(${1 + 0.12 * glow})`,
                }}
              />
            </button>
          </div>
        </div>

        <p
          className={`hud-label text-center text-yellow transition-opacity duration-300 ${phase === "idle" ? "opacity-100" : "opacity-0"}`}
          aria-live="polite"
        >
          {t("introHint")}
          <span className="mt-2 flex justify-center gap-1.5" aria-hidden>
            {Array.from({ length: TAPS }, (_, index) => (
              <span key={index} className={`size-2 rounded-full ${index < taps ? "bg-yellow" : "bg-yellow/25"}`} />
            ))}
          </span>
        </p>
      </div>

      <button
        type="button"
        onClick={onDone}
        className="pt-safe absolute top-3 right-3 h-11 border border-line bg-panel/80 px-4 text-sm text-foreground hover:border-cyan focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan"
      >
        {t("introSkip")}
      </button>
    </div>
  );
}

/**
 * Adresse de l'image du produit affichée sur la fiche, si la scène peut partir d'elle : null sans
 * image chargée, ou si l'appareil demande de réduire les animations (formulaire directement).
 */
export function introImage(figure: RefObject<HTMLElement | null>) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
  const image = figure.current?.querySelector("img");
  return image?.complete && image.naturalWidth > 0 ? image.currentSrc || image.src : null;
}

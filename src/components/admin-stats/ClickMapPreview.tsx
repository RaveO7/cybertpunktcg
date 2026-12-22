"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import type { Parsed } from "@/lib/client/api";

type Point = Parsed<"clickMapSchema">["points"][number];

const FRAME_WIDTH = { mobile: 390, desktop: 1280 } as const;
// Hauteur de départ, avant de connaître celle de la page affichée.
const INITIAL_HEIGHT = 1600;
// La page se complète après son chargement (images, données) : sa hauteur est relue un peu plus tard.
const SETTLE_MS = 1500;
const RADIUS = 14;

/** Points dessinés sur le calque : chaleur jaune qui se renforce en se superposant, répétés en rouge, sans effet cerclés. */
function draw(canvas: HTMLCanvasElement, points: Point[], width: number) {
  const context = canvas.getContext("2d");
  if (!context) return;
  context.clearRect(0, 0, canvas.width, canvas.height);
  for (const point of points) {
    const x = (point.x / 1000) * width;
    context.beginPath();
    context.arc(x, point.y, RADIUS, 0, Math.PI * 2);
    context.fillStyle = point.rage ? "rgba(255, 60, 60, 0.45)" : "rgba(255, 200, 0, 0.22)";
    context.fill();
    if (point.dead) {
      context.lineWidth = 2;
      context.strokeStyle = "rgba(0, 220, 255, 0.8)";
      context.stroke();
    }
  }
}

/**
 * Page du site affichée dans un cadre à la largeur du type d'appareil, réduite à la largeur disponible, avec
 * les clics superposés. Le cadre n'est pas cliquable : ce n'est qu'un fond pour la carte.
 */
export function ClickMapPreview({ src, path, device, points }: { src: string; path: string; device: keyof typeof FRAME_WIDTH; points: Point[] }) {
  const t = useTranslations("adminStats.clicks");
  const width = FRAME_WIDTH[device];
  const boxRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [available, setAvailable] = useState<number>(width);
  const [pageHeight, setPageHeight] = useState(INITIAL_HEIGHT);
  const height = Math.max(pageHeight, ...points.map((point) => point.y + RADIUS));
  const scale = Math.min(1, available / width);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const observer = new ResizeObserver(([entry]) => setAvailable(entry.contentRect.width));
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Hauteur du contenu déroulé en entier : l'application fait défiler sa zone principale, pas la page.
    const measure = () => {
      const document = frame.contentDocument;
      if (!document) return;
      const main = document.querySelector("main");
      const contentHeight = main ? main.getBoundingClientRect().top + main.scrollHeight : 0;
      setPageHeight(Math.max(document.documentElement.scrollHeight, contentHeight));
    };
    const onLoad = () => {
      measure();
      timer = setTimeout(measure, SETTLE_MS);
    };
    frame.addEventListener("load", onLoad);
    return () => {
      frame.removeEventListener("load", onLoad);
      clearTimeout(timer);
    };
  }, [src]);

  useEffect(() => {
    if (canvasRef.current) draw(canvasRef.current, points, width);
  }, [points, width, height]);

  return (
    <div ref={boxRef} className="w-full min-w-0">
      <div className="relative overflow-hidden border border-line" style={{ width: width * scale, height: height * scale }}>
        <div className="absolute left-0 top-0 origin-top-left" style={{ width, height, transform: `scale(${scale})` }}>
          <iframe
            ref={frameRef}
            key={src}
            src={src}
            title={t("frameTitle", { path })}
            tabIndex={-1}
            className="pointer-events-none absolute inset-0 border-0 bg-background"
            style={{ width, height }}
          />
          <canvas ref={canvasRef} width={width} height={height} aria-hidden className="pointer-events-none absolute inset-0" />
        </div>
      </div>
    </div>
  );
}

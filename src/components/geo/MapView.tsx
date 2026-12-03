"use client";

// Carte Leaflet + tuiles OpenStreetMap (fournisseur configurable). Chargée uniquement côté
// client (voir LazyMap). Repères en HTML/CSS, sans images : rien à résoudre par le bundler.
// Les repères proches sont regroupés en grappes numérotées (leaflet.markercluster).

import "leaflet/dist/leaflet.css";
import "leaflet.markercluster/dist/MarkerCluster.css";
import L from "leaflet";
import "./leaflet-global";
import "leaflet.markercluster";
import { useEffect, useRef } from "react";

/** Ligne de la bulle d'un repère : lien interne, lien externe (nouvel onglet) ou simple texte. */
export type MapItem = { label: string; href?: string; external?: boolean; detail?: string };
/** `count` : nombre affiché sur le repère (par défaut, le nombre de lignes de la bulle). */
export type MapMarker = { lat: number; lng: number; items: MapItem[]; highlight?: boolean; count?: number };

type CountedMarkerOptions = L.MarkerOptions & { count: number };

const TILE_URL = process.env.NEXT_PUBLIC_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const TILE_ATTRIBUTION =
  process.env.NEXT_PUBLIC_MAP_TILE_ATTRIBUTION ||
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>';

const CYAN = "var(--color-cyan, #00f0ff)";
const YELLOW = "var(--color-yellow, #f3e600)";
const FONT = "600 12px/1 var(--font-geist-mono, monospace)";

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

function markerIcon(count: number, highlight: boolean) {
  const color = highlight ? YELLOW : CYAN;
  return L.divIcon({
    className: "",
    iconSize: [26, 26],
    iconAnchor: [13, 26],
    popupAnchor: [0, -24],
    html: `<span style="display:flex;width:26px;height:26px;align-items:center;justify-content:center;background:#07080d;border:2px solid ${color};color:${color};font:${FONT};clip-path:polygon(0 0,100% 0,100% 75%,50% 100%,0 75%)">${count > 1 ? count : ""}</span>`,
  });
}

/** Grappe : octogone numéroté avec le total des tournois qu'elle regroupe. */
function clusterIcon(cluster: L.MarkerCluster) {
  const total = cluster.getAllChildMarkers().reduce((sum, marker) => sum + ((marker.options as CountedMarkerOptions).count ?? 1), 0);
  const size = total >= 100 ? 44 : total >= 10 ? 38 : 32;
  return L.divIcon({
    className: "",
    iconSize: [size, size],
    html: `<span style="display:flex;width:${size}px;height:${size}px;align-items:center;justify-content:center;background:#07080dcc;border:2px solid ${CYAN};color:${CYAN};font:${FONT};clip-path:polygon(30% 0,70% 0,100% 30%,100% 70%,70% 100%,30% 100%,0 70%,0 30%)">${total}</span>`,
  });
}

function popupHtml(items: MapItem[]) {
  return items
    .map((item) => {
      const label = escapeHtml(item.label);
      const title = item.href
        ? `<a href="${escapeHtml(item.href)}"${item.external ? ' target="_blank" rel="noopener noreferrer"' : ""} style="display:block;margin:2px 0;font-weight:600">${label}</a>`
        : `<span style="display:block;margin:2px 0;font-style:italic">${label}</span>`;
      return title + (item.detail ? `<span style="display:block;font-size:11px;opacity:.75">${escapeHtml(item.detail)}</span>` : "");
    })
    .join("");
}

/** Regroupe les repères qui partagent exactement le même emplacement (même boutique). */
export function groupMarkers(markers: MapMarker[]): MapMarker[] {
  const groups = new Map<string, MapMarker>();
  for (const marker of markers) {
    const key = `${marker.lat.toFixed(5)}:${marker.lng.toFixed(5)}`;
    const group = groups.get(key);
    if (group) {
      group.items.push(...marker.items);
      group.highlight ||= marker.highlight;
      group.count = (group.count ?? 0) + (marker.count ?? marker.items.length);
    } else {
      groups.set(key, { ...marker, items: [...marker.items], count: marker.count ?? marker.items.length });
    }
  }
  return [...groups.values()];
}

export type MapViewProps = {
  markers: MapMarker[];
  /** Centre et zoom quand il n'y a pas de repère (ou un seul). */
  center?: { lat: number; lng: number };
  zoom?: number;
  /** Cercle de recherche (rayon en km). */
  circle?: { lat: number; lng: number; radiusKm: number } | null;
  label: string;
  className?: string;
};

export default function MapView({ markers, center, zoom = 13, circle, label, className = "h-80" }: MapViewProps) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const clusters = useRef<L.MarkerClusterGroup | null>(null);

  useEffect(() => {
    if (!container.current || map.current) return;
    // Molette et pincement du pavé tactile (Ctrl+molette) zooment la carte sous le pointeur : désactivés,
    // ils remontaient au navigateur, qui zoomait la page entière.
    const instance = L.map(container.current, { scrollWheelZoom: true, attributionControl: true });
    L.tileLayer(TILE_URL, { attribution: TILE_ATTRIBUTION, maxZoom: 19 }).addTo(instance);
    layer.current = L.layerGroup().addTo(instance);
    clusters.current = L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 48, chunkedLoading: true, iconCreateFunction: clusterIcon }).addTo(instance);
    map.current = instance;
    return () => {
      instance.remove();
      map.current = null;
      layer.current = null;
      clusters.current = null;
    };
  }, []);

  useEffect(() => {
    const instance = map.current;
    const group = layer.current;
    const clustered = clusters.current;
    if (!instance || !group || !clustered) return;
    group.clearLayers();
    clustered.clearLayers();
    const grouped = groupMarkers(markers);
    const bounds: L.LatLngTuple[] = [];
    clustered.addLayers(
      grouped.map((marker) => {
        const count = marker.count ?? marker.items.length;
        bounds.push([marker.lat, marker.lng]);
        const options: CountedMarkerOptions = { icon: markerIcon(count, Boolean(marker.highlight)), title: marker.items[0]?.label, count };
        return L.marker([marker.lat, marker.lng], options).bindPopup(popupHtml(marker.items));
      }),
    );
    if (circle) {
      L.circle([circle.lat, circle.lng], { radius: circle.radiusKm * 1000, color: "#00f0ff", weight: 1, fillOpacity: 0.05 }).addTo(group);
      // Emprise calculée sans la carte : Circle.getBounds() exige une vue déjà en place.
      instance.fitBounds(L.latLng(circle.lat, circle.lng).toBounds(circle.radiusKm * 2000), { padding: [16, 16] });
    } else if (bounds.length > 1) {
      instance.fitBounds(bounds, { padding: [32, 32], maxZoom: 14 });
    } else if (bounds.length === 1) {
      instance.setView(bounds[0], zoom);
    } else if (center) {
      instance.setView([center.lat, center.lng], zoom);
    } else {
      // France métropolitaine par défaut.
      instance.setView([46.6, 2.4], 5);
    }
  }, [markers, center, zoom, circle]);

  return <div ref={container} role="region" aria-label={label} className={`z-0 w-full border border-line ${className}`} />;
}

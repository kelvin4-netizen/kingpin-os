import { useEffect, useRef, useState } from "react";
import type { GlobeInstance } from "globe.gl";

const relays = [
  { name: "Nairobi", lat: -1.2864, lng: 36.8172 },
  { name: "London", lat: 51.5072, lng: -0.1276 },
  { name: "New York", lat: 40.7128, lng: -74.006 },
  { name: "Tokyo", lat: 35.6762, lng: 139.6503 },
  { name: "Singapore", lat: 1.3521, lng: 103.8198 },
];
const routes = relays.slice(1).map((relay) => ({
  startLat: relays[0].lat, startLng: relays[0].lng,
  endLat: relay.lat, endLng: relay.lng, destination: relay.name,
}));

type OrbitControls = { autoRotate: boolean; autoRotateSpeed: number; enableDamping: boolean };

export default function HoloGlobe() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let globe: GlobeInstance | null = null;
    let disposed = false;
    let inView = false;
    let observerCleanup: (() => void) | null = null;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const motionEnabled = () => !reducedMotion.matches && document.documentElement.dataset.motion !== "off";
    const syncMotion = () => {
      if (!globe) return;
      const enabled = motionEnabled();
      (globe.controls() as OrbitControls).autoRotate = enabled;
      globe.arcDashAnimateTime(enabled ? 2200 : 0);
    };
    const syncRendering = () => {
      if (!globe) return;
      if (inView && !document.hidden) globe.resumeAnimation();
      else globe.pauseAnimation();
    };

    void import("globe.gl").then(({ default: Globe }) => {
      if (disposed) return;
      globe = new Globe(container, {
        rendererConfig: { antialias: false, alpha: true, powerPreference: "low-power" },
      });
      globe.renderer().setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.2));
      globe
        .globeImageUrl("/textures/earth-blue-marble.jpg")
        .backgroundColor("rgba(0,0,0,0)")
        .showAtmosphere(true)
        .atmosphereColor("#ff334b")
        .atmosphereAltitude(0.17)
        .showGraticules(true)
        .pointsData(relays)
        .pointLat("lat")
        .pointLng("lng")
        .pointColor((point: object) => (point as { name: string }).name === "Nairobi" ? "#ffffff" : "#ff8994")
        .pointAltitude(0.018)
        .pointRadius((point: object) => (point as { name: string }).name === "Nairobi" ? 0.32 : 0.22)
        .pointLabel("name")
        .arcsData(routes)
        .arcStartLat("startLat")
        .arcStartLng("startLng")
        .arcEndLat("endLat")
        .arcEndLng("endLng")
        .arcColor(() => ["#ff334b", "#ffb0a8"])
        .arcAltitude(0.24)
        .arcDashLength(0.36)
        .arcDashGap(0.22)
        .arcDashAnimateTime(2200)
        .arcStroke(0.32)
        .pointOfView({ lat: 15, lng: 30, altitude: 2.05 }, 0);
      const controls = globe.controls() as OrbitControls;
      controls.autoRotateSpeed = 0.32;
      controls.enableDamping = true;
      globe.pauseAnimation();
      syncMotion();

      const resize = () => {
        if (!globe) return;
        globe.width(Math.max(1, container.clientWidth));
        globe.height(Math.max(1, container.clientHeight));
      };
      const resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(container);
      resize();
      const intersectionObserver = new IntersectionObserver(([entry]) => {
        inView = entry.isIntersecting;
        syncRendering();
      });
      intersectionObserver.observe(container);
      const motionObserver = new MutationObserver(syncMotion);
      motionObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
      reducedMotion.addEventListener("change", syncMotion);
      document.addEventListener("visibilitychange", syncRendering);

      container.dataset.globeReady = "true";
      observerCleanup = () => {
        resizeObserver.disconnect();
        intersectionObserver.disconnect();
        motionObserver.disconnect();
        reducedMotion.removeEventListener("change", syncMotion);
        document.removeEventListener("visibilitychange", syncRendering);
      };
    }).catch(() => {
      if (!disposed) setFallback(true);
    });

    return () => {
      disposed = true;
      observerCleanup?.();
      if (globe) {
        globe._destructor();
      }
      container.replaceChildren();
    };
  }, []);

  return <div className="kp-holo-sphere relative z-10 h-[78%] w-[78%] overflow-hidden rounded-full" aria-label="Interactive 3D Earth with illustrative routes from Nairobi to other cities" role="img">
    <div ref={containerRef} className="h-full w-full" aria-hidden="true" />
    {fallback && <div className="kp-holo-fallback pointer-events-none absolute inset-0 rounded-full" aria-hidden="true" />}
    <span className="kp-holo-sheen pointer-events-none absolute inset-0 rounded-full" aria-hidden="true" />
  </div>;
}

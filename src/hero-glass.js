/*
 * Liquid glass for the hero (https://github.com/MuhammadaliMS/liquid-glass).
 *
 * The library can only refract its own backdrop, never the page, and the nav is a
 * fixed element outside the hero. So while the hero layer is pinned to the top of
 * the viewport, a <liquid-glass> scene is laid over that layer with the hero film
 * itself as its backdrop (the scroll-scrubbed <video> on desktop, the frame-sequence
 * <canvas> on mobile), and an invisible "ghost" pane sits exactly under each real
 * glass element: the nav pill, the send button and (desktop) the reel card. The
 * real elements drop their CSS frosting and show the ray-traced glass through.
 * Once the hero layer starts to scroll away, everything falls back to the CSS glass.
 */
import "./vendor/liquid-glass.js";

const TARGETS = [
  {
    selector: ".nav-pill",
    mobileVars: { "--glass-frost": "0.03" },
    vars: { "--glass-frost": "0.12", "--glass-depth": "1.1", "--glass-tint": "rgba(255, 255, 255, 0.06)" },
  },
  {
    selector: ".contact-pill",
    mobileVars: { "--glass-frost": "0" },
    vars: { "--glass-frost": "0.05", "--glass-dome": "1.4" },
  },
  {
    selector: "#progressCard",
    desktopOnly: true,
    vars: {
      "--glass-tint": "rgba(8, 8, 8, 0.42)",
      "--glass-frost": "0.35",
      "--glass-depth": "0.7",
      "--glass-pull": "0",
    },
  },
];

/** Lets the library treat a <canvas> we keep repainting as if it were a playing video. */
function asVideoSource(canvas) {
  if (!canvas.__glassSource) {
    Object.defineProperties(canvas, {
      readyState: { get: () => (canvas.width > 1 ? 4 : 0), configurable: true },
      videoWidth: { get: () => canvas.width, configurable: true },
      videoHeight: { get: () => canvas.height, configurable: true },
    });
    canvas.pause = () => {};
    canvas.__glassSource = true;
  }
  return canvas;
}

export function initHeroGlass({ mobileQuery }) {
  const root = document.documentElement;
  const heroVideo = document.getElementById("heroVideo");
  const heroFrames = document.getElementById("heroFrames");
  const sticky = document.querySelector(".hero-sticky");
  const framesWrap = document.querySelector(".hero-frames-wrap");
  if (!sticky || !window.customElements?.get("liquid-glass")) return;

  let scene = null;
  let layer = null;
  let source = null;
  let ghosts = [];
  let frameId = 0;
  let active = false;
  let strip = null; // mobile: the top band of the frame canvas, fed to a nav-height scene
  const STRIP_HEIGHT = 112;

  function teardown() {
    cancelAnimationFrame(frameId);
    frameId = 0;
    scene?.remove();
    scene = null;
    ghosts = [];
    setActive(false);
  }

  function setActive(next) {
    if (next === active) return;
    active = next;
    root.classList.toggle("hero-glass-on", next);
  }

  function build() {
    teardown();
    const mobile = mobileQuery.matches;
    // mobile pins the frame canvas, desktop pins the whole sticky hero
    layer = mobile ? framesWrap : sticky;
    if (mobile && heroFrames) {
      // Only the nav needs glass on mobile, so the scene is just a band across the
      // top: far fewer pixels to ray-trace, so it can render at the phone's full 3x.
      strip = strip || asVideoSource(document.createElement("canvas"));
      source = strip;
    } else {
      source = heroVideo;
    }
    if (!layer || !source) return;
    // the mobile frame layer is display:none until its first frame is in; a scene
    // created at zero size never recovers its framebuffer, so wait for real size
    if (layer.getBoundingClientRect().height < 2) {
      frameId = requestAnimationFrame(() => setTimeout(build, 250));
      return;
    }

    scene = document.createElement("liquid-glass");
    scene.className = "hero-glass";
    scene.setAttribute("dim", mobile ? "0" : "0.2");
    if (mobile) scene.classList.add("hero-glass--strip");
    scene.setAttribute("aria-hidden", "true");

    ghosts = TARGETS.filter((t) => !(mobile && t.desktopOnly))
      .map((t) => {
        const target = document.querySelector(t.selector);
        if (!target) return null;
        const ghost = document.createElement("div");
        ghost.className = "hero-glass-ghost";
        ghost.setAttribute("glass", "");
        const vars = { ...t.vars, ...(mobile ? t.mobileVars : null) };
        for (const [k, v] of Object.entries(vars)) ghost.style.setProperty(k, v);
        scene.append(ghost);
        return { target, ghost, key: "" };
      })
      .filter(Boolean);

    // the scene paints the film itself, so it sits right where the film is
    if (mobile) layer.append(scene);
    else heroVideo.after(scene);
    frameId = requestAnimationFrame(tick);
  }

  function tick() {
    frameId = requestAnimationFrame(tick);
    if (!scene) return;
    // the library resets its source whenever its backdrop is (re)applied
    if (scene.video !== source) scene.video = source;

    const layerRect = layer.getBoundingClientRect();
    if (source === strip && heroFrames.width > 1 && layerRect.height > 0) {
      // copy the band of the frame canvas that sits under the strip scene
      const h = Math.round((heroFrames.height * STRIP_HEIGHT) / layerRect.height);
      if (strip.width !== heroFrames.width || strip.height !== h) {
        strip.width = heroFrames.width;
        strip.height = h;
      }
      strip
        .getContext("2d")
        .drawImage(heroFrames, 0, 0, strip.width, h, 0, 0, strip.width, h);
    }
    const pinned =
      layerRect.top > -1 && layerRect.bottom > window.innerHeight * 0.5;
    const ready = source.readyState >= 2;
    setActive(pinned && ready);
    if (!pinned) return;

    const sceneRect = scene.getBoundingClientRect();
    for (const g of ghosts) {
      const r = g.target.getBoundingClientRect();
      const radius = getComputedStyle(g.target).borderRadius;
      const key = `${r.left - sceneRect.left}|${r.top - sceneRect.top}|${r.width}|${r.height}|${radius}`;
      if (key === g.key) continue; // only touch the DOM when something moved
      g.key = key;
      Object.assign(g.ghost.style, {
        transform: `translate(${r.left - sceneRect.left}px, ${r.top - sceneRect.top}px)`,
        width: `${r.width}px`,
        height: `${r.height}px`,
        borderRadius: radius,
      });
    }
  }

  build();
  mobileQuery.addEventListener?.("change", build);
}

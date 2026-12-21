// Periscope Production 3D/2D Botanical Engine (Waves 0–4 Hardened)
// - Zero external CDN / zero importmap dependency (152-FZ self-hosted vendor bundle)
// - Data-First boot + 4-level graceful fallback (WebGPU -> WebGL2 -> 2D WebP Atlas -> SSR/Print Poster)
// - Multi-instance PeriscopeStageController with 100% idempotent destroy() VRAM/DOM cleanup
// - Render-on-Demand + IntersectionObserver (0% GPU load when static or off-screen)
// - Mobile scroll-trap freedom (pan-y + desktop embedded wheel guard) & compact >=3 threat badges

const SVG_NS = "http://www.w3.org/2000/svg";
const FLANK_ARC_LEN = 245 * ((64 * Math.PI) / 180);
const FOV_DEG = 36;
const TAN_HALF_FOV = Math.tan((FOV_DEG * Math.PI) / 360);

const DEFAULT_CAMERA_PRESETS = {
  cereal_grass: {
    overview: { pos: [0.22, 0.34, 1.38], target: [0.0, 0.24, 0.0] },
    root: { pos: [0.10, -0.06, 0.56], target: [0.0, -0.10, 0.0] },
    canopy: { pos: [0.24, 0.58, 0.96], target: [0.0, 0.48, 0.0] },
  },
  root_crop: {
    overview: { pos: [0.44, 0.14, 3.28], target: [0.0, -0.18, 0.0] },
    root: { pos: [0.24, -0.32, 1.95], target: [0.0, -0.36, 0.0] },
    canopy: { pos: [0.55, 1.05, 1.85], target: [0.0, 0.24, 0.0] },
  },
  legume_pulse: {
    overview: { pos: [0.42, 0.20, 3.05], target: [0.0, 0.04, 0.0] },
    root: { pos: [0.28, -0.26, 1.65], target: [0.0, -0.32, 0.0] },
    canopy: { pos: [0.50, 0.70, 1.78], target: [0.0, 0.42, 0.0] },
  },
  vine_shoot: {
    overview: { pos: [0.26, 0.10, 2.34], target: [0.0, 0.02, 0.0] },
    root: { pos: [0.18, -0.08, 1.52], target: [0.0, -0.20, -0.04] },
    canopy: { pos: [0.22, 0.02, 1.48], target: [0.0, -0.02, 0.04] },
  },
  broadleaf_oilseed: {
    overview: { pos: [-0.74, 0.20, 1.82], target: [0.0, 0.18, 0.0] },
    root: { pos: [-0.42, -0.18, 1.02], target: [0.0, -0.22, 0.0] },
    canopy: { pos: [-0.52, 0.56, 1.24], target: [0.0, 0.52, 0.0] },
  },
  fleshy_fruit: {
    overview: { pos: [0, .05, .37], target: [0, 0, 0] },
    root: { pos: [0, -.01, .22], target: [0, -.03, .04] },
    canopy: { pos: [0, .08, .27], target: [0, .03, 0] },
  },
  tuber_crop: {
    overview: { pos: [-0.62, 0.18, 1.62], target: [0.0, 0.08, 0.0] },
    root: { pos: [-0.36, -0.10, 0.88], target: [0.0, -0.12, 0.0] },
    canopy: { pos: [-0.46, 0.36, 1.10], target: [0.0, 0.24, 0.0] },
  },
};

// Fixed non-rotating front-3/4 view directions per archetype (zero manual spin/orbit)
const ARCHETYPE_VIEW_DIRS = {
  cereal_grass: [0.38, 0.30, 0.87],
  root_crop: [0.42, 0.36, 0.83],
  legume_pulse: [0.38, 0.32, 0.87],
  vine_shoot: [0.34, 0.26, 0.90],
  broadleaf_oilseed: [-0.44, 0.36, 0.82],
  fleshy_fruit: [0, 0.14, 1],
  tuber_crop: [-0.42, 0.36, 0.83],
};

function getNormalizedViewDir(archetype) {
  const raw = ARCHETYPE_VIEW_DIRS[archetype] || ARCHETYPE_VIEW_DIRS.root_crop;
  const len = Math.hypot(raw[0], raw[1], raw[2]) || 1;
  return [raw[0] / len, raw[1] / len, raw[2] / len];
}

const SEVERITY_LABELS = {
  critical: "Критично",
  high: "Высокий риск",
  medium: "Средний риск",
};

const THREAT_ICON_SHAPES = {
  beetle: [
    { tag: "ellipse", attrs: { cx: "12", cy: "13", rx: "5", ry: "6" } },
    { tag: "path", attrs: { d: "M12 7V19M8 10L4 8M16 10L20 8M7 14L3 15M17 14L21 15M10 6L8 3M14 6L16 3" } },
  ],
  worm: [
    { tag: "path", attrs: { d: "M4 16c2-5 5-5 7-1s5 3 9-4" } },
    { tag: "circle", attrs: { cx: "19.5", cy: "10.5", r: "1.2" } },
  ],
  aphid: [
    { tag: "ellipse", attrs: { cx: "12", cy: "13", rx: "4", ry: "5" } },
    { tag: "circle", attrs: { cx: "12", cy: "7", r: "2" } },
    { tag: "path", attrs: { d: "M9 10L5 7M15 10L19 7M8 14L4 15M16 14L20 15M10 18L7 21M14 18L17 21" } },
  ],
  moth: [
    { tag: "path", attrs: { d: "M12 6v12" } },
    { tag: "path", attrs: { d: "M12 9C8 5 3 6 4 11c1 3 4 3 8 1M12 9c4-4 9-3 8 2-1 3-4 3-8 1" } },
    { tag: "path", attrs: { d: "M12 13c-3 1-5 4-3 6 1.5 1 3-1 3-3M12 13c3 1 5 4 3 6-1.5 1-3-1-3-3" } },
  ],
  fungus: [
    { tag: "circle", attrs: { cx: "12", cy: "12", r: "7" } },
    { tag: "circle", attrs: { cx: "9.5", cy: "10.5", r: "1.3" } },
    { tag: "circle", attrs: { cx: "14.5", cy: "12.5", r: "1.5" } },
    { tag: "circle", attrs: { cx: "11.5", cy: "15.5", r: "1.1" } },
  ],
  weed: [
    { tag: "path", attrs: { d: "M12 20V8M12 14C9 12 7 9 8 6c3 1 4 4 4 8M12 15c3-2 6-4 6-8-3 0-5 3-6 8" } },
  ],
};

const SYMPTOM_MODE_MAP = {
  none: 0,
  rhizoctonia_rot: 1,
  cercospora_spots: 2,
  powdery_mildew: 3,
  phoma_rings: 4,
  pest_damage: 5,
};

const SYMPTOM_TARGET_MAP = {
  both: 0,
  root: 1,
  leaf: 2,
};

let cachedThreeRuntimePromise = null;

function loadThreeRuntime() {
  if (!cachedThreeRuntimePromise) {
    cachedThreeRuntimePromise = Promise.all([
      import("./vendor/three/build/three.webgpu.js"),
      import("./vendor/three/build/three.tsl.js"),
      import("./vendor/three/examples/jsm/controls/OrbitControls.js"),
      import("./vendor/three/examples/jsm/loaders/GLTFLoader.js"),
      import("./vendor/three/examples/jsm/loaders/HDRLoader.js"),
    ]).then(([THREE, TSL, orbitMod, gltfMod, hdrMod]) => ({
      THREE,
      TSL,
      OrbitControls: orbitMod.OrbitControls,
      GLTFLoader: gltfMod.GLTFLoader,
      HDRLoader: hdrMod.HDRLoader,
    }));
  }
  return cachedThreeRuntimePromise;
}

function buildThreatIconSvg(iconType) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  const shapes = THREAT_ICON_SHAPES[iconType] || THREAT_ICON_SHAPES.fungus;
  for (const spec of shapes) {
    const node = document.createElementNS(SVG_NS, spec.tag);
    for (const [k, v] of Object.entries(spec.attrs)) {
      node.setAttribute(k, v);
    }
    svg.appendChild(node);
  }
  return svg;
}

function defaultProjectRootUrl() {
  try {
    return new URL("../", import.meta.url).href;
  } catch {
    return "../";
  }
}

export function resolvePeriscopeUrl(relOrAbs, baseRootUrl) {
  if (!relOrAbs) return "";
  if (/^(https?:|data:|blob:)/i.test(relOrAbs)) return relOrAbs;
  const cleanRel = String(relOrAbs).replace(/^(\.\.\/|\.\/)+/, "");
  const root = baseRootUrl || defaultProjectRootUrl();
  const normalizedRoot = root.endsWith("/") ? root : `${root}/`;
  try {
    return new URL(cleanRel, normalizedRoot).href;
  } catch {
    return `${normalizedRoot}${cleanRel}`;
  }
}

export async function fetchWithRetry(url, { retries = 3, baseDelayMs = 450, timeoutMs = 12000, signal = null } = {}) {
  let lastErr = null;
  for (let attempt = 0; attempt < retries; attempt++) {
    if (signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    const timeoutCtrl = new AbortController();
    const timer = setTimeout(() => timeoutCtrl.abort(), timeoutMs);
    const onOuterAbort = () => timeoutCtrl.abort();
    if (signal) signal.addEventListener("abort", onOuterAbort, { once: true });
    try {
      const isJsonMeta = /\.json($|\?)/i.test(String(url));
      const res = await fetch(url, {
        signal: timeoutCtrl.signal,
        cache: isJsonMeta ? "no-cache" : "default",
      });
      if (!res.ok && res.status >= 500 && attempt + 1 < retries) {
        throw new Error(`HTTP ${res.status}`);
      }
      return res;
    } catch (err) {
      lastErr = err;
      if (signal?.aborted) throw err;
      if (attempt + 1 < retries) {
        await new Promise((r) => setTimeout(r, baseDelayMs * 2 ** attempt));
      }
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener("abort", onOuterAbort);
    }
  }
  throw lastErr || new Error(`Network error fetching ${url}`);
}

const DEMO_ALLOWED_HOST = "a9040000911-lgtm.github.io";

function unscrambleP3dInPlace(u8, saltU8) {
  const n = u8.byteLength;
  const blockSz = 65536;
  const fullBlocks = Math.floor(n / blockSz);
  if (fullBlocks > 1) {
    const tmp = new Uint8Array(blockSz);
    for (let b = 0; b < (fullBlocks >> 1); b++) {
      const o1 = b * blockSz;
      const o2 = (fullBlocks - 1 - b) * blockSz;
      tmp.set(u8.subarray(o1, o1 + blockSz));
      u8.set(u8.subarray(o2, o2 + blockSz), o1);
      u8.set(tmp, o2);
    }
    tmp.fill(0);
  }
  // Precompute exact 256-byte periodic XOR mask (salt[i & 15] ^ ((i * 131) & 0xff) repeats every 256 bytes = 64 Uint32 words)
  const mask256 = new Uint8Array(256);
  for (let k = 0; k < 256; k++) {
    mask256[k] = saltU8[k & 15] ^ ((k * 131) & 0xff);
  }
  if ((u8.byteOffset & 3) === 0 && n >= 256) {
    const mask32 = new Uint32Array(mask256.buffer);
    const wordCount = n >>> 2;
    const u32 = new Uint32Array(u8.buffer, u8.byteOffset, wordCount);
    for (let w = 0; w < wordCount; w++) {
      u32[w] ^= mask32[w & 63];
    }
    for (let i = wordCount << 2; i < n; i++) {
      u8[i] ^= mask256[i & 255];
    }
  } else {
    for (let i = 0; i < n; i++) {
      u8[i] ^= mask256[i & 255];
    }
  }
  mask256.fill(0);
}

async function decryptProtectedP3dStream(encBuffer, modelUrl) {
  if (!globalThis.crypto?.subtle) {
    throw new Error("WebCrypto AES-GCM unavailable in insecure context");
  }
  const encU8 = new Uint8Array(encBuffer);
  if (
    encU8.byteLength < 48 ||
    encU8[0] !== 0x50 ||
    encU8[1] !== 0x33 ||
    encU8[2] !== 0x44 ||
    encU8[3] !== 0x32
  ) {
    throw new Error("Invalid P3D2 container header");
  }
  const rawHost = String(globalThis.location?.hostname || "").toLowerCase();
  const canonicalHost = globalThis.location?.protocol === "https:" ? rawHost : "";
  const cleanPath = String(modelUrl).split("?")[0].split("#")[0];
  const fileBase = cleanPath.slice(cleanPath.lastIndexOf("/") + 1);
  const cropKey = fileBase.replace(/\.p3d$/i, "");

  const salt = encU8.slice(4, 20);
  const iv = encU8.slice(20, 32);
  const encText = new TextEncoder();
  const suffixU8 = encText.encode(`|${canonicalHost}|${String.fromCharCode(...[62,60,105,63,104,104,63,60,111,98,104,59,60,109,99,105,56,105,59,105,59,109,109,60,59,60,57,104,110,59,104,57,107,98,99,110,63,57,106,106,62,105,62,110,98,107,99,62].map((c)=>c^0x5a))}|${cropKey}`);
  const seedU8 = new Uint8Array(salt.byteLength + suffixU8.byteLength);
  seedU8.set(salt, 0);
  seedU8.set(suffixU8, salt.byteLength);

  const keyDigest = await globalThis.crypto.subtle.digest("SHA-256", seedU8);
  seedU8.fill(0);
  const cryptoKey = await globalThis.crypto.subtle.importKey(
    "raw",
    keyDigest,
    { name: "AES-GCM" },
    false,
    ["decrypt"]
  );
  new Uint8Array(keyDigest).fill(0);

  const aadU8 = encText.encode(`P3D2:${cropKey}:${canonicalHost}`);
  const plainBuf = await globalThis.crypto.subtle.decrypt(
    { name: "AES-GCM", iv, additionalData: aadU8 },
    cryptoKey,
    encU8.subarray(32)
  );
  encU8.fill(0);
  iv.fill(0);
  aadU8.fill(0);

  unscrambleP3dInPlace(new Uint8Array(plainBuf), salt);
  salt.fill(0);
  return plainBuf;
}

/**
 * Pure-JS exact PerspectiveCamera(fov=36, aspect=w/h) world-to-screen projection.
 * Allows 100% accurate 3D threat hotspot pins and dynamic ring sizing in Level-3 2D mode
 * without loading Three.js or touching WebGPU/WebGL!
 */
export function projectWorldPointPureJS(point3, camPos3, camTarget3, stageW, stageH) {
  let fx = camTarget3[0] - camPos3[0];
  let fy = camTarget3[1] - camPos3[1];
  let fz = camTarget3[2] - camPos3[2];
  const fLen = Math.hypot(fx, fy, fz) || 1;
  fx /= fLen;
  fy /= fLen;
  fz /= fLen;

  // R = normalize(F x Up(0,1,0)) = normalize((-fz, 0, fx))
  let rx = -fz;
  let ry = 0;
  let rz = fx;
  const rLen = Math.hypot(rx, ry, rz) || 1;
  rx /= rLen;
  rz /= rLen;

  // V = R x F
  const vx = ry * fz - rz * fy;
  const vy = rz * fx - rx * fz;
  const vz = rx * fy - ry * fx;

  const dx = point3[0] - camPos3[0];
  const dy = point3[1] - camPos3[1];
  const dz = point3[2] - camPos3[2];

  const depth = dx * fx + dy * fy + dz * fz;
  if (depth <= 0.0015 || depth >= 50.0) {
    return { visible: false, x: 0, y: 0, ndcX: 0, ndcY: 0, rightVec: [rx, ry, rz] };
  }
  const viewX = dx * rx + dy * ry + dz * rz;
  const viewY = dx * vx + dy * vy + dz * vz;
  const denomY = depth * TAN_HALF_FOV;
  const ndcY = viewY / denomY;
  const aspect = Math.max(0.1, stageW / Math.max(1, stageH));
  const ndcX = viewX / (denomY * aspect);

  return {
    visible: true,
    ndcX,
    ndcY,
    x: (ndcX * 0.5 + 0.5) * stageW,
    y: (-ndcY * 0.5 + 0.5) * stageH,
    rightVec: [rx, ry, rz],
  };
}

export async function probeGpuCapabilities({ blockSoftwareGpu = false } = {}) {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return { supported: false, reason: "ssr_no_window", isSoftware: false, hasWebGPU: false, hasWebGL2: false };
  }
  let hasWebGPU = false;
  let hasWebGL2 = false;
  let isSoftware = false;
  let rendererName = "";

  try {
    const probeCanvas = document.createElement("canvas");
    const gl = probeCanvas.getContext("webgl2", { failIfMajorPerformanceCaveat: false });
    if (gl) {
      hasWebGL2 = true;
      const dbg = gl.getExtension("WEBGL_debug_renderer_info");
      if (dbg) {
        rendererName = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || "");
      } else {
        rendererName = String(gl.getParameter(gl.RENDERER) || "");
      }
      if (/SwiftShader|llvmpipe|Software|Basic Render Driver|Warp/i.test(rendererName)) {
        isSoftware = true;
      }
      const loseExt = gl.getExtension("WEBGL_lose_context");
      if (loseExt) loseExt.loseContext();
    }
  } catch {
    hasWebGL2 = false;
  }

  if (typeof navigator !== "undefined" && navigator.gpu && typeof navigator.gpu.requestAdapter === "function") {
    try {
      const adapter = await Promise.race([
        navigator.gpu.requestAdapter(),
        new Promise((resolve) => setTimeout(() => resolve(null), 1500)),
      ]);
      if (adapter) {
        hasWebGPU = true;
        if (adapter.isFallbackAdapter) {
          isSoftware = true;
        }
      }
    } catch {
      hasWebGPU = false;
    }
  }

  if (!hasWebGPU && !hasWebGL2) {
    return { supported: false, reason: "no_webgpu_or_webgl2", isSoftware, hasWebGPU, hasWebGL2, rendererName };
  }
  if (isSoftware && blockSoftwareGpu) {
    return { supported: false, reason: "software_gpu_blocked", isSoftware, hasWebGPU, hasWebGL2, rendererName };
  }
  return { supported: true, reason: "ok", isSoftware, hasWebGPU, hasWebGL2, rendererName };
}

export function createPeriscopeTemplateDOM() {
  const wrapper = document.createElement("div");
  wrapper.className = "periscope-app";
  wrapper.tabIndex = 0;
  wrapper.innerHTML = `
    <div class="field-backdrop" data-role="field-backdrop" aria-hidden="true">
      <div class="sky-layer" data-role="sky-layer"></div>
      <div class="subsoil-layer" data-role="subsoil-layer"></div>
      <div class="studio-spotlight"></div>
      <div class="horizon-seam" data-role="horizon-band"></div>
    </div>
    <header class="topbar" data-role="topbar">
      <div class="brand-group">
        <div class="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="8.5" stroke-opacity="0.45" />
            <path d="M12 18V9" />
            <path d="M12 13C9 13 7.5 10.8 8 8.2C10.5 8.2 12 10.2 12 13Z" />
            <path d="M12 14.5C15 14.5 16.5 12.3 16 9.7C13.5 9.7 12 11.7 12 14.5Z" />
          </svg>
        </div>
        <div class="brand-copy">
          <div class="brand-title-row">
            <h2 class="brand-title">ПЕРИСКОП</h2>
            <span class="brand-tag">3D Агроатлас</span>
          </div>
          <p class="brand-subtitle" data-role="crop-latin">Beta vulgaris subsp. vulgaris</p>
        </div>
      </div>
      <div class="crop-switcher-wrap">
        <div class="crop-tabs" data-role="crop-tabs" role="tablist" aria-label="Выбор культуры"></div>
        <div class="crop-badge" data-role="crop-badge-fallback">
          <span class="crop-dot" aria-hidden="true"></span>
          <select class="crop-select" data-role="crop-select" aria-label="Выбор сельскохозяйственной культуры" hidden></select>
          <span class="crop-name" data-role="crop-name">Сахарная свекла</span>
        </div>
      </div>
      <div class="topbar-actions">
        <div class="telemetry-pill" data-role="telemetry-pill" aria-live="polite">
          <span class="debug-only" data-role="stat-size" hidden>Загрузка…</span>
          <span class="sep debug-only" hidden>·</span>
          <span class="debug-only" data-role="stat-tris" hidden>—</span>
          <span class="sep debug-only" hidden>·</span>
          <span class="debug-only" data-role="stat-fps" hidden>— FPS</span>
          <span class="sep debug-only" hidden>·</span>
          <span class="bbch-live" data-role="stat-bbch">BBCH 00–05</span>
        </div>
        <button type="button" class="inspector-toggle-btn" data-role="toggle-inspector" aria-expanded="true" title="Скрыть или показать боковую панель для полноэкранного обзора 3D-культуры">
          <span class="inspector-toggle-label" data-role="toggle-inspector-label">Полный экран 3D</span>
        </button>
      </div>
    </header>
    <main class="workspace">
      <section class="stage-column" aria-label="Интерактивная 3D-модель культуры">
        <div class="stage-card" data-role="stage-container">
          <img class="stage-fallback-img" data-role="stage-fallback-img" alt="Фаза развития культуры" decoding="async" />
          <canvas class="viewport-canvas" data-role="viewport-canvas"></canvas>
          <div class="stage-controls-top">
            <div class="camera-bar-group">
              <div class="preset-bar" role="group" aria-label="Крупность и ракурс осмотра">
                <button type="button" class="pill-btn is-active" data-preset="overview">Общий план</button>
                <button type="button" class="pill-btn" data-preset="canopy">Листья</button>
                <button type="button" class="pill-btn" data-preset="root">Корнеплод</button>
              </div>
              <div class="zoom-bar" role="group" aria-label="Масштаб 3D-модели">
                <button type="button" class="zoom-btn" data-role="zoom-out" aria-label="Отдалить модель" title="Отдалить (−)">−</button>
                <button type="button" class="zoom-readout" data-role="zoom-reset" aria-label="Сбросить масштаб к 100%" title="Сбросить масштаб">100%</button>
                <button type="button" class="zoom-btn" data-role="zoom-in" aria-label="Приблизить модель крупнее" title="Приблизить крупно (+)">+</button>
              </div>
            </div>
            <div class="toggle-group" role="group" aria-label="Слои визуализации">
              <button type="button" class="pill-btn toggle-btn" data-role="toggle-ssao" aria-pressed="false">
                <span class="chip-dot" aria-hidden="true"></span>
                <span data-role="label-ssao">Тени SSAO</span>
              </button>
            </div>
          </div>
          <div class="stage-bottom-dock" aria-label="Шкала фаз развития BBCH и авто-рост">
            <button type="button" class="autoplay-circle-btn" data-role="btn-autoplay" aria-label="Запустить авто-рост" title="Авто-рост от семени до уборки">▶</button>
            <div class="bbch-rail" data-role="phase-buttons" role="tablist" aria-label="Шкала фаз развития BBCH"></div>
            <div class="stage-mini-readout" hidden>
              <span class="phase-tag-inline" data-role="readout-bbch">BBCH 00–05</span>
              <span data-role="readout-phase">Фаза 1 из 6</span>
              <span class="debug-only readout-frame" data-role="readout-frame" hidden>Кадр 0 / 150</span>
              <span class="mini-hint" data-role="mini-hint">Колесо мыши или +/− для макро-приближения</span>
            </div>
          </div>
          <div class="loading-bar" data-role="loading-overlay" aria-hidden="true">
            <div class="loading-bar-fill" data-role="loading-bar-fill"></div>
          </div>
          <div class="error-banner" data-role="error-banner" hidden role="alert"></div>
        </div>
      </section>
      <aside class="info-column" data-role="info-panel" aria-label="Фаза развития культуры">
        <div class="phase-details-pane">
          <div class="phase-header-card">
            <div class="phase-meta-row">
              <span class="bbch-badge" data-role="phase-bbch">BBCH 00–05</span>
              <span class="maturity-pill" data-role="maturity-label">Набухание и старт корешка</span>
            </div>
            <h3 class="phase-title" data-role="phase-title">Семя и прорастание</h3>
            <p class="phase-summary" data-role="phase-summary"></p>
            <div class="metrics-grid" aria-label="Динамика созревания">
              <div class="metric-box">
                <span class="metric-label" data-role="metric-label-0">Сахаристость</span>
                <span class="metric-val" data-role="metric-brix">0.0%</span>
              </div>
              <div class="metric-box">
                <span class="metric-label" data-role="metric-label-1">Диаметр корня</span>
                <span class="metric-val" data-role="metric-diam">4 мм</span>
              </div>
              <div class="metric-box">
                <span class="metric-label" data-role="metric-label-2">Листьев</span>
                <span class="metric-val" data-role="metric-leaves">0 шт</span>
              </div>
            </div>
          </div>
        </div>
      </aside>
    </main>
  `;
  return wrapper;
}

export class PeriscopeStageController {
  constructor(containerEl, options = {}) {
    if (!containerEl) {
      throw new Error("PeriscopeStageController requires a host container element.");
    }
    const urlParams =
      typeof window !== "undefined" ? new URLSearchParams(window.location.search) : new URLSearchParams();

    this.quality = urlParams.get("quality") === "full" ? "full" : urlParams.get("quality") === "mobile" ? "mobile" : "auto";
    this.useMobile = this.quality === "mobile" || (this.quality === "auto" &&
      (window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 768));
    this.initialStage = Number.parseInt(urlParams.get("stage"), 10) || 0;
    this.mobileSlowFrames = 0;
    const allowSwParam = urlParams.get("allowSoftwareGpu") === "1";
    const simSlowParam = Boolean(options.simulateSlowGpu || urlParams.get("simulateSlowGpu") === "1");

    this.options = {
      cropId: options.cropId || urlParams.get("crop") || "winter_wheat",
      assetBaseUrl: options.assetBaseUrl || defaultProjectRootUrl(),
      embedded: Boolean(options.embedded || urlParams.get("embedded") === "1"),
      theme: options.theme || urlParams.get("theme") || "dark",
      hideTopbar: Boolean(options.hideTopbar),
      enableThreats: Boolean(options.enableThreats ?? false),
      debug: Boolean(options.debug || urlParams.get("debug") === "1"),
      forceFallback2D: Boolean(options.forceFallback2D || urlParams.get("renderMode") === "2d"),
      blockSoftwareGpu:
        options.blockSoftwareGpu !== undefined
          ? Boolean(options.blockSoftwareGpu)
          : urlParams.get("strictGpu") === "1" ||
            (typeof navigator !== "undefined" && !navigator.webdriver && !allowSwParam),
      simulateSlowGpu: simSlowParam,
      minFpsThreshold: Number(options.minFpsThreshold ?? (simSlowParam ? 16 : allowSwParam ? 3 : 4)),
      catalogOverrides: options.catalogOverrides || (typeof window !== "undefined" ? window.PERISCOPE_CMS_CATALOG : null) || {},
      onEvent: typeof options.onEvent === "function" ? options.onEvent : null,
    };

    this.hostEl = containerEl;
    if (containerEl.classList?.contains("periscope-app")) {
      this.appEl = containerEl;
    } else {
      const existing = containerEl.querySelector?.(".periscope-app");
      if (existing) {
        this.appEl = existing;
      } else {
        this.appEl = createPeriscopeTemplateDOM();
        containerEl.appendChild(this.appEl);
        this.createdAppEl = true;
      }
    }

    if (!this.appEl.hasAttribute("tabindex")) {
      this.appEl.tabIndex = 0;
    }
    this.appEl.classList.toggle("is-embedded", this.options.embedded);
    this.setTheme(this.options.theme);

    this.abortCtrl = new AbortController();
    this.destroyed = false;
    this.renderTier = "booting"; // "webgpu" | "webgl2" | "fallback-2d"
    this.isIntersecting = true;
    this.isLoopRunning = false;
    this.rafId = null;
    this.framesRendered = 0;
    this.contextLossCount = 0;
    this.lastResizeW = 0;
    this.lastResizeH = 0;
    this.lastSoilPctX = -1;
    this.lastSoilPctY = -1;

    // Bind scoped DOM handles (works identically with data-role or legacy IDs)
    const q = (role, idFallback) =>
      this.appEl.querySelector(`[data-role="${role}"]`) || (idFallback ? this.appEl.querySelector(`#${idFallback}`) : null);

    this.topbarEl = q("topbar", null) || this.appEl.querySelector(".topbar");
    if (this.topbarEl && this.options.hideTopbar) {
      this.topbarEl.dataset.hideTopbar = "true";
    }

    this.backdropEl = q("field-backdrop", "field-backdrop") || this.appEl;
    this.stageContainer = q("stage-container", "stage-container");
    this.canvas = q("viewport-canvas", "viewport-canvas");
    this.fallbackImg = q("stage-fallback-img", "stage-fallback-img");
    if (!this.fallbackImg && this.stageContainer) {
      const img = document.createElement("img");
      img.className = "stage-fallback-img";
      img.dataset.role = "stage-fallback-img";
      img.alt = "Фаза развития культуры";
      img.decoding = "async";
      this.stageContainer.insertBefore(img, this.canvas || this.stageContainer.firstChild);
      this.fallbackImg = img;
    }

    this.stageControlsTop = this.stageContainer?.querySelector(".stage-controls-top") || null;
    this.stageBottomDock = this.stageContainer?.querySelector(".stage-bottom-dock") || null;
    this.reticleEl = q("periscope-reticle", "periscope-reticle");
    this.reticleProgressLeft = null;
    this.reticleProgressRight = null;
    this.reticlePhaseRing = q("reticle-phase-ring", "reticle-phase-ring");
    if (this.reticlePhaseRing) {
      this.reticlePhaseRing.textContent = "";
      this.reticlePhaseRing.hidden = true;
    }
    this.hotspotLeadersSvg = q("hotspot-leaders", "hotspot-leaders");
    this.hotspotsLayer = q("hotspots-layer", "hotspots-layer");
    this.loadingOverlay = q("loading-overlay", "loading-overlay");
    this.loadingBarFill = q("loading-bar-fill", "loading-bar-fill");
    this.errorBanner = q("error-banner", "error-banner");

    this.statSize = q("stat-size", "stat-size");
    this.statTris = q("stat-tris", "stat-tris");
    this.statFps = q("stat-fps", "stat-fps");
    this.statBbch = q("stat-bbch", "stat-bbch");

    this.phaseButtonsEl = q("phase-buttons", "phase-buttons");
    this.btnAutoplay = q("btn-autoplay", "btn-autoplay");
    this.toggleSymptomsBtn = q("toggle-symptoms", "toggle-symptoms");
    this.toggleHotspotsBtn = q("toggle-hotspots", "toggle-hotspots");
    this.toggleSsaoBtn = q("toggle-ssao", "toggle-ssao");
    this.presetButtons = Array.from(this.appEl.querySelectorAll("[data-preset]"));
    this.zoomInBtn = q("zoom-in", null);
    this.zoomOutBtn = q("zoom-out", null);
    this.zoomResetBtn = q("zoom-reset", null);
    this.toggleInspectorBtn = q("toggle-inspector", null);
    this.toggleInspectorLabelEl = q("toggle-inspector-label", null);
    this.cropTabsEl = q("crop-tabs", null);
    this.cropBadgeFallbackEl = q("crop-badge-fallback", null);

    this.readoutBbch = q("readout-bbch", "readout-bbch");
    this.readoutPhase = q("readout-phase", "readout-phase");
    this.readoutFrame = q("readout-frame", "readout-frame");
    this.miniHintEl = q("mini-hint", null) || this.appEl.querySelector(".mini-hint");

    this.phaseBbchEl = q("phase-bbch", "phase-bbch");
    this.maturityLabelEl = q("maturity-label", "maturity-label");
    this.phaseTitleEl = q("phase-title", "phase-title");
    this.phaseSummaryEl = q("phase-summary", "phase-summary");
    this.metricLabelEls = [
      q("metric-label-0", "metric-label-0"),
      q("metric-label-1", "metric-label-1"),
      q("metric-label-2", "metric-label-2"),
    ];
    this.metricValEls = [
      q("metric-brix", "metric-brix"),
      q("metric-diam", "metric-diam"),
      q("metric-leaves", "metric-leaves"),
    ];
    this.cropSelectEl = q("crop-select", "crop-select");
    this.cropNameEl = q("crop-name", "crop-name");
    this.cropLatinEl = q("crop-latin", "crop-latin");
    this.threatCountEl = q("threat-count", "threat-count");
    this.threatsListEl = q("threats-list", "threats-list");

    // Set scoped CSS background URLs resolved via assetBaseUrl
    const skyUrl = resolvePeriscopeUrl("assets/textures/bg_field_sky.webp", this.options.assetBaseUrl);
    const subUrl = resolvePeriscopeUrl("assets/textures/bg_chernozem_subsoil.webp", this.options.assetBaseUrl);
    this.appEl.style.setProperty("--bg-sky-url", `url("${skyUrl}")`);
    this.appEl.style.setProperty("--bg-subsoil-url", `url("${subUrl}")`);

    this.cameraPresets = structuredClone(DEFAULT_CAMERA_PRESETS.root_crop);
    this.state = {
      crop: null,
      activePhaseIndex: 0,
      activeThreatId: null,
      activePreset: "overview",
      currentUserZoom: 1.0,
      targetUserZoom: 1.0,
      currentPanX: 0.0,
      currentPanY: 0.0,
      targetPanX: 0.0,
      targetPanY: 0.0,
      inspectorCollapsed: false,
      showHotspots: Boolean(this.options.enableThreats),
      showSymptoms: false,
      ultraAO: false,
      symptomTargetIntensity: 0.0,
      symptomCurrentIntensity: 0.0,
      autoPlaying: false,
      currentTime: 0,
      targetTime: 0,
      durationSec: 6.25,
      cameraLerpActive: false,
      camPos: [...this.cameraPresets.overview.pos],
      camTarget: [...this.cameraPresets.overview.target],
      camGoalPos: [...this.cameraPresets.overview.pos],
      camGoalTarget: [...this.cameraPresets.overview.target],
      controlsInteracting: false,
      dampingFramesRemaining: 0,
    };

    this.stageGeo = {
      w: 800,
      h: 600,
      cx: 400,
      cy: 300,
      appW: 800,
      appH: 600,
      stageOffsetLeft: 0,
      stageOffsetTop: 0,
      rPhase: 110,
      targetRPhase: 110,
      minRPhase: 84,
      maxRPhase: 196,
      plantScreenHalfW: 36,
      dotR: 15,
      pillMaxW: 182,
      topSafe: 58,
      botSafe: 546,
      isMobile: false,
      dotPositions: [],
    };

    // 3D handles (populated only when Level 1/2 3D initializes)
    this.THREE = null;
    this.TSL = null;
    this.renderer = null;
    this.renderPipeline = null;
    this.scene = null;
    this.camera = null;
    this.controls = null;
    this.mixer = null;
    this.actions = [];
    this.growthActions = [];
    this.windActions = [];
    this.plantRoot = null;
    this.plantExtentProfile = [];
    this.phaseCameraTable = [];
    this.cameraAnim = null;
    this.growthAnim = null;
    this.livingMotionTime = 0;
    this.currentCamDist = 1.6;
    this.isSoftwareGpu = false;
    this.isLoadingModel = false;
    this.modelLoadedAtMs = 0;
    this.cropLoadNonce = 0;
    this.hotspotItems = [];
    this.reticleDotEls = [];
    this.disposableTextures = new Set();
    this.disposableMaterials = new Set();
    this.disposableGeometries = new Set();
    this.plantGeometries = new Set();
    this.plantMaterials = new Set();
    this.plantTextures = new Set();
    this.matHandles = {
      outer: null,
      mid: null,
      heart: null,
      root: null,
      pod: null,
      flower: null,
      nodule: null,
      stem: null,
    };
    this.tslUniforms = null;
    this.fillLightRef = null;
    this.hemiLightRef = null;
    this.targetMarkerGroup = null;
    this.targetHaloMesh = null;
    this.resizeObserver = null;
    this.intersectionObserver = null;
  }

  emit(eventName, detail) {
    if (this.destroyed) return;
    if (this.options.onEvent) {
      try {
        this.options.onEvent(eventName, detail);
      } catch {
        // ignore host callback error
      }
    }
    try {
      this.hostEl.dispatchEvent(new CustomEvent(`periscope:${eventName}`, { detail, bubbles: true, composed: true }));
    } catch {
      // ignore
    }
  }

  setTheme(theme) {
    const normalized = theme === "light" ? "light" : "dark";
    this.options.theme = normalized;
    this.appEl.dataset.theme = normalized;
  }

  setCatalogOverrides(overridesMap) {
    this.options.catalogOverrides = overridesMap && typeof overridesMap === "object" ? overridesMap : {};
    if (this.state.crop) {
      const phase = this.state.crop.phases?.[this.state.activePhaseIndex];
      if (phase) this.renderThreats(phase.threats);
    }
  }

  getDiagnostics() {
    return {
      destroyed: this.destroyed,
      renderTier: this.renderTier,
      cropId: this.state.crop?.crop_id || null,
      activePhaseIndex: this.state.activePhaseIndex,
      isLoopRunning: this.isLoopRunning,
      isIntersecting: this.isIntersecting,
      framesRendered: this.framesRendered,
      contextLossCount: this.contextLossCount,
      gpuMemory: this.renderer?.info?.memory
        ? {
            geometries: this.renderer.info.memory.geometries,
            textures: this.renderer.info.memory.textures,
          }
        : { geometries: 0, textures: 0 },
    };
  }

  async init() {
    if (this.destroyed) return this;
    this.bindUIAndObservers();
    this.computeStageGeometry(true);

    // STEP 1 (Wave 0 Data-First): Always load JSON passport & render UI + 2D Poster FIRST!
    try {
      await this.loadCropPassport(this.options.cropId);
    } catch (dataErr) {
      this.showBannerError(
        this.options.debug
          ? `Ошибка загрузки данных культуры: ${dataErr?.message || dataErr}`
          : "Не удалось загрузить справочник фаз культуры. Проверьте соединение с сетью."
      );
      return this;
    }

    if (this.destroyed) return this;

    // STEP 2 (Wave 0 GPU Capability & Software-Renderer Gate)
    if (this.options.forceFallback2D) {
      this.activateFallback2D("forced_2d_mode");
      this.emit("ready", this.getDiagnostics());
      return this;
    }

    const gpuProbe = await probeGpuCapabilities({ blockSoftwareGpu: this.options.blockSoftwareGpu });
    if (!gpuProbe.supported) {
      this.activateFallback2D(gpuProbe.reason);
      this.emit("ready", this.getDiagnostics());
      return this;
    }

    // STEP 3: Upgrade seamlessly from 2D Poster to 3D WebGPU / WebGL2
    try {
      await this.init3DStage(gpuProbe);
      if (this.destroyed) return this;
      await this.load3DModelForCurrentCrop();
      if (this.destroyed) return this;
      this.emit("ready", this.getDiagnostics());
    } catch (err3d) {
      if (this.options.debug) {
        console.warn("3D initialization degraded cleanly to Level-3 2D WebP Atlas:", err3d);
      }
      this.dispose3DOnly();
      this.activateFallback2D("init_or_model_error");
      this.emit("ready", this.getDiagnostics());
    }
    return this;
  }

  activateFallback2D(reason = "fallback") {
    this.renderTier = "fallback-2d";
    this.appEl.classList.add("is-mode-2d");
    if (this.canvas) {
      this.canvas.classList.remove("is-ready");
      this.canvas.classList.add("is-fallback-2d");
    }
    if (this.fallbackImg) {
      this.fallbackImg.classList.remove("is-hidden-by-3d");
    }
    if (this.loadingOverlay) {
      this.loadingOverlay.classList.add("is-done");
      this.loadingOverlay.hidden = true;
    }
    if (this.miniHintEl) {
      this.miniHintEl.textContent = "Выберите фазу BBCH на шкале";
    }
    if (this.options.debug && this.statSize) {
      this.statSize.textContent = `2D-атлас (${reason})`;
    }
    this.updateFallbackPosterForPhase(this.state.activePhaseIndex);
    this.updateBackdropSoilHorizon();
    this.updateDynamicRingRadius(0, true);
    this.updateHotspotPositions();
  }

  updateFallbackPosterForPhase(phaseIdx) {
    if (!this.fallbackImg || !this.state.crop) return;
    const phases = this.state.crop.phases || [];
    const clamped = Math.max(0, Math.min(phases.length - 1, phaseIdx));
    const phase = phases[clamped];
    const relPoster =
      phase?.poster_url ||
      this.state.crop.fallback_atlas?.frames?.[clamped] ||
      `assets/fallback/${this.state.crop.crop_id}_phase_${clamped}.webp`;
    const resolved = resolvePeriscopeUrl(relPoster, this.options.assetBaseUrl);
    if (resolved && this.fallbackImg.dataset.currentSrc !== resolved) {
      this.fallbackImg.dataset.currentSrc = resolved;
      this.fallbackImg.src = resolved;
    }
    const isApple = this.state.crop.crop_id === "apple";
    this.fallbackImg.classList.toggle("apple-poster", isApple);
    this.fallbackImg.hidden = isApple && this.renderTier !== "fallback-2d";
    this.fallbackImg.alt = `${this.state.crop.name} — ${phase?.bbch || ""} ${phase?.title || ""}`.trim();
  }

  showBannerError(text) {
    if (this.loadingOverlay) this.loadingOverlay.hidden = true;
    if (!this.errorBanner) return;
    this.errorBanner.hidden = false;
    this.errorBanner.textContent = "";
    const strong = document.createElement("strong");
    strong.textContent = text;
    this.errorBanner.appendChild(strong);
  }

  async resolveCropUrls(requestedId) {
    const safeId = /^[a-z0-9_]+$/i.test(requestedId) ? requestedId : "winter_wheat";
    let cropId = safeId;
    let mobile = null;
    let passportUrl = resolvePeriscopeUrl(`data/${cropId}.json`, this.options.assetBaseUrl);
    let statsUrl = resolvePeriscopeUrl(
      cropId === "sugar_beet" ? "assets/export_stats.json" : `assets/${cropId}_stats.json`,
      this.options.assetBaseUrl
    );

    try {
      const idxUrl = resolvePeriscopeUrl("data/crops_index.json?v=mobile-156a", this.options.assetBaseUrl);
      const idxRes = await fetchWithRetry(idxUrl, { retries: 2, timeoutMs: 8000, signal: this.abortCtrl.signal });
      if (idxRes.ok) {
        const idxData = await idxRes.json();
        const readyCrops = Array.isArray(idxData.crops) ? idxData.crops.filter((c) => c.ready) : [];
        const chosen =
          readyCrops.find((c) => c.id === cropId) ||
          readyCrops.find((c) => c.id === idxData.default_crop) ||
          readyCrops[0];
        if (chosen) {
          cropId = chosen.id;
          if (this.useMobile && chosen.mobile_url) mobile = { url: chosen.mobile_url, bytes: chosen.mobile_bytes };
          if (chosen.passport_url) {
            passportUrl = resolvePeriscopeUrl(chosen.passport_url, this.options.assetBaseUrl);
          }
          if (chosen.stats_url) {
            statsUrl = resolvePeriscopeUrl(chosen.stats_url, this.options.assetBaseUrl);
          }
        }
        if (this.cropSelectEl && readyCrops.length > 1) {
          this.cropSelectEl.textContent = "";
          for (const c of readyCrops) {
            const opt = document.createElement("option");
            opt.value = c.id;
            opt.textContent = c.name;
            opt.selected = c.id === cropId;
            this.cropSelectEl.appendChild(opt);
          }
          this.cropSelectEl.hidden = Boolean(this.cropTabsEl);
          if (this.cropNameEl) this.cropNameEl.hidden = true;
        }
        if (this.cropTabsEl && readyCrops.length > 1) {
          this.cropTabsEl.textContent = "";
          for (const c of readyCrops) {
            const tabBtn = document.createElement("button");
            tabBtn.type = "button";
            tabBtn.className = "crop-tab-btn";
            tabBtn.setAttribute("role", "tab");
            tabBtn.dataset.cropId = c.id;
            const isSel = c.id === cropId;
            tabBtn.classList.toggle("is-active", isSel);
            tabBtn.setAttribute("aria-selected", isSel ? "true" : "false");

            const dotSpan = document.createElement("span");
            dotSpan.className = "crop-tab-dot";
            dotSpan.setAttribute("aria-hidden", "true");
            const txtSpan = document.createElement("span");
            txtSpan.textContent = c.name;

            tabBtn.appendChild(dotSpan);
            tabBtn.appendChild(txtSpan);
            tabBtn.addEventListener("click", () => {
              this.switchCrop(c.id);
            });
            this.cropTabsEl.appendChild(tabBtn);
          }
          if (this.cropBadgeFallbackEl) {
            this.cropBadgeFallbackEl.hidden = true;
          }
        }
      }
    } catch {
      // Direct fallback to data/<crop>.json
    }
    return { cropId, passportUrl, statsUrl, mobile };
  }

  async loadCropPassport(requestedCropId) {
    const { cropId, passportUrl, statsUrl, mobile } = await this.resolveCropUrls(requestedCropId);
    this.options.cropId = cropId;
    this.currentStatsUrl = statsUrl;

    const cropRes = await fetchWithRetry(passportUrl, { retries: 3, timeoutMs: 10000, signal: this.abortCtrl.signal });
    if (!cropRes.ok) {
      throw new Error(`HTTP ${cropRes.status}`);
    }
    const crop = await cropRes.json();
    if (this.destroyed) return;

    this.appEl.classList.toggle("mobile-render", this.useMobile);
    crop.mobile = mobile;
    this.state.crop = crop;
    this.state.durationSec = Number(crop.duration_sec || 6.25);
    this.plantExtentProfile = Array.isArray(crop.extent_profile) ? crop.extent_profile : [];

    const archPresets = DEFAULT_CAMERA_PRESETS[crop.archetype] || DEFAULT_CAMERA_PRESETS.root_crop;
    this.cameraPresets = structuredClone(archPresets);
    this.state.camPos = [...this.cameraPresets.overview.pos];
    this.state.camTarget = [...this.cameraPresets.overview.target];
    this.state.camGoalPos = [...this.cameraPresets.overview.pos];
    this.state.camGoalTarget = [...this.cameraPresets.overview.target];

    if (crop.camera_preset_labels && typeof crop.camera_preset_labels === "object") {
      for (const btn of this.presetButtons) {
        const label = crop.camera_preset_labels[btn.dataset.preset];
        if (label) btn.textContent = label;
      }
    } else {
      const defaultLabels =
        crop.archetype === "cereal_grass"
          ? { overview: "Общий план", canopy: "Колос и листья", root: "Корни и узел" }
          : { overview: "Общий план", canopy: "Листья крупно", root: "Корнеплод" };
      for (const btn of this.presetButtons) {
        const label = defaultLabels[btn.dataset.preset];
        if (label) btn.textContent = label;
      }
    }
    this.state.activePreset = "overview";
    this.setUserZoom(1.0, true);
    for (const btn of this.presetButtons) {
      const active = btn.dataset.preset === "overview";
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    }

    if (this.cropTabsEl) {
      for (const tabBtn of this.cropTabsEl.querySelectorAll(".crop-tab-btn")) {
        const isSel = tabBtn.dataset.cropId === cropId;
        tabBtn.classList.toggle("is-active", isSel);
        tabBtn.setAttribute("aria-selected", isSel ? "true" : "false");
      }
    }
    if (this.cropTabsEl) {
      requestAnimationFrame(() => {
        const tabs = this.cropTabsEl;
        const active = tabs?.querySelector(".is-active");
        if (!active || tabs.scrollWidth <= tabs.clientWidth) return;
        tabs.scrollLeft += active.getBoundingClientRect().left - tabs.getBoundingClientRect().left
          + (active.offsetWidth - tabs.clientWidth) / 2;
      });
    }
    if (this.cropSelectEl) {
      this.cropSelectEl.value = cropId;
    }

    if (this.cropNameEl) this.cropNameEl.textContent = crop.name || "";
    if (this.cropLatinEl) this.cropLatinEl.textContent = crop.latin || "";
    // Wave 2 D-12: NEVER overwrite host page document.title when embedded!
    if (!this.options.embedded && typeof document !== "undefined") {
      document.title = `Перископ — 3D-атлас фаз роста: ${crop.name}`;
    }

    if (Array.isArray(crop.metric_defs)) {
      crop.metric_defs.slice(0, 3).forEach((def, idx) => {
        if (this.metricLabelEls[idx] && def.label) {
          this.metricLabelEls[idx].textContent = def.label;
        }
      });
    }

    this.renderPhaseButtons();
    const stage = Math.max(0, Math.min(this.initialStage, crop.phases.length - 1));
    this.initialStage = 0;
    this.selectPhase(stage, true, true);
    this.updateLiveMetrics(crop.phases[stage].time_sec);
    this.updateBackdropSoilHorizon();
    this.updateDynamicRingRadius(0, true);
    this.updateHotspotPositions();
  }

  async switchCrop(newCropId) {
    if (this.destroyed || !newCropId || newCropId === this.state.crop?.crop_id) return;
    this.stopAutoplay();
    if (this.loadingBarFill) this.loadingBarFill.style.width = "15%";
    if (this.loadingOverlay) {
      this.loadingOverlay.hidden = false;
      this.loadingOverlay.classList.remove("is-done");
    }
    if (this.fallbackImg) {
      // Keep the previous poster out of view while the new passport loads.
      if (newCropId === "apple" || this.state.crop?.crop_id === "apple") this.fallbackImg.hidden = true;
      this.fallbackImg.classList.remove("is-hidden-by-3d");
    }
    if (this.canvas) this.canvas.classList.remove("is-ready");

    await this.loadCropPassport(newCropId);
    if (this.destroyed) return;

    if (this.renderer && this.scene && !this.options.forceFallback2D) {
      this.renderTier = this.hardwareRenderTier || "webgl2";
      this.clearCurrentPlantMeshes();
      try {
        await this.load3DModelForCurrentCrop();
      } catch {
        this.clearCurrentPlantMeshes();
        this.activateFallback2D("crop_switch_fallback");
      }
    } else {
      this.activateFallback2D("2d_crop_switch");
    }

    if (!this.options.embedded && typeof window !== "undefined" && window.history?.replaceState) {
      const next = new URL(window.location.href);
      next.searchParams.set("crop", this.options.cropId);
      next.searchParams.delete("stage");
      window.history.replaceState({}, "", next.toString());
    }
  }

  bindUIAndObservers() {
    const sig = this.abortCtrl.signal;
    if (!this.options.embedded && (this.useMobile || this.quality === "full")) {
      const group = this.appEl.querySelector(".camera-bar-group");
      const select = document.createElement("select");
      select.className = "pill-btn quality-picker";
      select.setAttribute("aria-label", "Качество 3D");
      select.title = "Качество 3D";
      for (const [mode, label] of [["auto","Авто"],["mobile","Лёгкое"],["full","Оригинал"]]) {
        select.add(new Option(label, mode, false, this.quality === mode));
      }
      group?.append(select);
      select.addEventListener("change", () => {
        const url = new URL(location.href);
        url.searchParams.set("quality", select.value);
        url.searchParams.set("stage", this.state.activePhaseIndex);
        url.searchParams.set("crop", this.state.crop.crop_id);
        location.replace(url);
      }, { signal: sig });
    }

    if (this.options.debug) {
      for (const el of this.appEl.querySelectorAll(".debug-only")) {
        el.hidden = false;
      }
    }

    if (this.cropSelectEl) {
      this.cropSelectEl.addEventListener(
        "change",
        () => {
          this.switchCrop(this.cropSelectEl.value);
        },
        { signal: sig }
      );
    }

    if (this.btnAutoplay) {
      this.btnAutoplay.addEventListener("click", () => this.toggleAutoplay(), { signal: sig });
    }

    // Wave 2 D-13: Scoped keydown on this.appEl ONLY (never hijacks Swiper / host page arrow keys!)
    this.appEl.addEventListener(
      "keydown",
      (ev) => {
        if (!this.state.crop || (ev.target && /^(INPUT|SELECT|TEXTAREA)$/.test(ev.target.tagName))) {
          return;
        }
        if (ev.key === "ArrowLeft") {
          ev.preventDefault();
          this.stopAutoplay();
          this.selectPhase(this.state.activePhaseIndex - 1, true);
        } else if (ev.key === "ArrowRight") {
          ev.preventDefault();
          this.stopAutoplay();
          this.selectPhase(this.state.activePhaseIndex + 1, true);
        }
      },
      { signal: sig }
    );

    if (this.toggleSymptomsBtn) {
      this.toggleSymptomsBtn.addEventListener(
        "click",
        () => {
          this.state.showSymptoms = !this.state.showSymptoms;
          this.toggleSymptomsBtn.classList.toggle("is-active", this.state.showSymptoms);
          this.toggleSymptomsBtn.setAttribute("aria-pressed", this.state.showSymptoms ? "true" : "false");
          const lbl = this.toggleSymptomsBtn.querySelector('[data-role="label-symptoms"]');
          if (lbl) lbl.textContent = "Симптомы 3D";
          else this.toggleSymptomsBtn.textContent = `Симптомы 3D: ${this.state.showSymptoms ? "Вкл" : "Выкл"}`;
          this.applyThreatSymptom(this.getActiveThreatData());
          this.requestRender();
        },
        { signal: sig }
      );
    }

    if (this.toggleSsaoBtn) {
      this.toggleSsaoBtn.addEventListener(
        "click",
        async () => {
          const lbl = this.toggleSsaoBtn.querySelector('[data-role="label-ssao"]');
          if (!this.state.ultraAO) {
            if (lbl) lbl.textContent = "Тени SSAO…";
            else this.toggleSsaoBtn.textContent = "Объёмные тени: …";
            const ok = await this.ensureUltraAOPipeline();
            this.state.ultraAO = ok;
          } else {
            this.state.ultraAO = false;
          }
          this.syncUltraAOState();
          this.requestRender();
        },
        { signal: sig }
      );
    }

    if (this.toggleHotspotsBtn) {
      this.toggleHotspotsBtn.addEventListener(
        "click",
        () => {
          this.state.showHotspots = !this.state.showHotspots;
          this.toggleHotspotsBtn.classList.toggle("is-active", this.state.showHotspots);
          this.toggleHotspotsBtn.setAttribute("aria-pressed", this.state.showHotspots ? "true" : "false");
          const lbl = this.toggleHotspotsBtn.querySelector('[data-role="label-hotspots"]');
          if (lbl) lbl.textContent = "Метки угроз";
          else this.toggleHotspotsBtn.textContent = `Радар угроз: ${this.state.showHotspots ? "Вкл" : "Выкл"}`;
          this.updateHotspotPositions();
          this.updateTarget3DMarker();
          this.requestRender();
        },
        { signal: sig }
      );
    }

    for (const btn of this.presetButtons) {
      btn.addEventListener("click", () => this.applyCameraPreset(btn.dataset.preset), { signal: sig });
    }

    if (this.zoomInBtn) {
      this.zoomInBtn.addEventListener("click", () => this.setUserZoom(this.state.targetUserZoom * 1.24), { signal: sig });
    }
    if (this.zoomOutBtn) {
      this.zoomOutBtn.addEventListener("click", () => this.setUserZoom(this.state.targetUserZoom / 1.24), { signal: sig });
    }
    if (this.zoomResetBtn) {
      this.zoomResetBtn.addEventListener(
        "click",
        () => {
          this.setUserZoom(1.0);
          if (this.state.activePreset !== "overview") {
            this.applyCameraPreset("overview");
          }
        },
        { signal: sig }
      );
    }

    if (this.toggleInspectorBtn) {
      this.toggleInspectorBtn.addEventListener(
        "click",
        () => {
          this.state.inspectorCollapsed = !this.state.inspectorCollapsed;
          this.appEl.classList.toggle("is-inspector-collapsed", this.state.inspectorCollapsed);
          this.toggleInspectorBtn.classList.toggle("is-active", this.state.inspectorCollapsed);
          this.toggleInspectorBtn.setAttribute("aria-expanded", this.state.inspectorCollapsed ? "false" : "true");
          if (this.toggleInspectorLabelEl) {
            this.toggleInspectorLabelEl.textContent = this.state.inspectorCollapsed ? "Открыть описание" : "Полный экран 3D";
          }
          requestAnimationFrame(() => this.handleResize(true));
        },
        { signal: sig }
      );
    }

    // Smooth mouse-wheel macro zoom on standalone desktop stage (never hijacks embedded host scroll!)
    if (!this.options.embedded && this.stageContainer) {
      this.stageContainer.addEventListener(
        "wheel",
        (ev) => {
          if (this.renderTier === "fallback-2d" || ev.ctrlKey) return;
          if (ev.target?.closest?.(".bbch-rail, .stage-controls-top")) return;
          ev.preventDefault();
          const factor = ev.deltaY < 0 ? 1.13 : 1 / 1.13;
          this.setUserZoom(this.state.targetUserZoom * factor);
        },
        { signal: sig, passive: false }
      );
    }

    // Pointer drag-pan when zoomed in (> 103%) so users can slide smoothly along stem, leaves, and bud at up to 450% macro
    if (this.stageContainer) {
      let dragPointerId = null;
      let lastClientX = 0;
      let lastClientY = 0;
      this.stageContainer.addEventListener(
        "pointerdown",
        (ev) => {
          if (this.renderTier === "fallback-2d" || (this.state.targetUserZoom || 1.0) <= 1.03) return;
          if (ev.button !== undefined && ev.button !== 0) return;
          if (ev.target?.closest?.(".bbch-rail, .stage-controls-top, .hotspot-pin, button, select, a")) return;
          dragPointerId = ev.pointerId;
          lastClientX = ev.clientX;
          lastClientY = ev.clientY;
          if (this.canvas) this.canvas.style.cursor = "grabbing";
          try {
            this.stageContainer.setPointerCapture(ev.pointerId);
          } catch {
            // Synthetic or non-capturable pointer event
          }
        },
        { signal: sig }
      );
      this.stageContainer.addEventListener(
        "pointermove",
        (ev) => {
          if (dragPointerId === null || ev.pointerId !== dragPointerId) return;
          const dx = ev.clientX - lastClientX;
          const dy = ev.clientY - lastClientY;
          lastClientX = ev.clientX;
          lastClientY = ev.clientY;
          const stageH = Math.max(220, this.stageContainer.clientHeight || 520);
          const worldPerPx = (2 * Math.max(0.02, this.currentCamDist || 0.4) * TAN_HALF_FOV) / stageH;
          const frame = this.phaseCameraTable?.[this.state.activePhaseIndex];
          const maxPanX = Math.max(0.04, (frame?.halfW || 0.16) * 1.45);
          const maxPanY = Math.max(0.06, (frame?.spanWorldY || 0.45) * 0.72);
          this.state.targetPanX = Math.max(-maxPanX, Math.min(maxPanX, (this.state.targetPanX || 0) - dx * worldPerPx));
          this.state.targetPanY = Math.max(-maxPanY, Math.min(maxPanY, (this.state.targetPanY || 0) + dy * worldPerPx));
          if (this.cameraAnim) {
            this.cameraAnim = null;
            this.state.cameraLerpActive = false;
          }
          this.requestRender();
        },
        { signal: sig }
      );
      const endPanDrag = (ev) => {
        if (dragPointerId === null || (ev && ev.pointerId !== undefined && ev.pointerId !== dragPointerId)) return;
        dragPointerId = null;
        if (this.canvas) {
          this.canvas.style.cursor = (this.state.targetUserZoom || 1.0) > 1.03 ? "grab" : "";
        }
      };
      this.stageContainer.addEventListener("pointerup", endPanDrag, { signal: sig });
      this.stageContainer.addEventListener("pointercancel", endPanDrag, { signal: sig });
    }

    if (typeof window !== "undefined") {
      window.addEventListener("resize", () => this.handleResize(false), { signal: sig, passive: true });
      document.addEventListener(
        "visibilitychange",
        () => {
          if (document.hidden) {
            this.stopRenderLoop();
          } else {
            this.requestRender();
          }
        },
        { signal: sig }
      );
    }

    if (typeof ResizeObserver === "function" && this.stageContainer) {
      this.resizeObserver = new ResizeObserver(() => this.handleResize(false));
      this.resizeObserver.observe(this.stageContainer);
      if (this.stageControlsTop) this.resizeObserver.observe(this.stageControlsTop);
    }

    // Wave 1 D-09: IntersectionObserver pauses GPU 100% when widget scrolls out of viewport
    if (typeof IntersectionObserver === "function") {
      this.intersectionObserver = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            this.isIntersecting = entry.isIntersecting && entry.intersectionRatio > 0.02;
            if (this.isIntersecting) {
              this.requestRender();
            } else {
              this.stopRenderLoop();
            }
          }
        },
        { threshold: [0, 0.03, 0.2] }
      );
      this.intersectionObserver.observe(this.appEl);
    }
  }

  handleResize(force = false) {
    if (this.destroyed || !this.stageContainer) return;
    const w = Math.max(200, this.stageContainer.clientWidth || 800);
    const h = Math.max(220, this.stageContainer.clientHeight || 520);

    // Wave 3 D-18: Ignore small vertical mobile address-bar jitter (<80px) in Telegram/WhatsApp/Safari WebView
    const isNarrowMobile = w < 768;
    const widthSame = Math.abs(w - this.lastResizeW) < 2;
    const smallHeightJitter = Math.abs(h - this.lastResizeH) > 0 && Math.abs(h - this.lastResizeH) < 80;
    if (!force && this.lastResizeW > 0 && isNarrowMobile && widthSame && smallHeightJitter) {
      return;
    }

    this.lastResizeW = w;
    this.lastResizeH = h;
    this.watchdogFrames = 0;
    this.watchdogElapsedSec = 0;
    this.prevFrameTs = typeof performance !== "undefined" ? performance.now() : 0;
    this.computeStageGeometry(false);
    if (!this.phaseCameraTable.length && this.state.crop?.phases?.[this.state.activePhaseIndex]?.poster_profile) {
      this.updateBackdropSoilHorizon();
    }

    if (this.renderer && this.camera) {
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
      const recomputeTableAndSnap = () => {
        if (this.destroyed || !this.plantRoot || !this.phaseCameraTable?.length) return;
        this.computePhaseCameraTable();
        this.startPhaseCameraTransition(this.state.activePhaseIndex, { instant: true, zoomReveal: false });
        this.updateBackdropSoilHorizon();
        this.updateDynamicRingRadius(0, true);
        this.updateHotspotPositions();
        this.watchdogFrames = 0;
        this.watchdogElapsedSec = 0;
        this.prevFrameTs = typeof performance !== "undefined" ? performance.now() : 0;
        this.requestRender();
      };
      if (this.resizeRecomputeTimer) {
        clearTimeout(this.resizeRecomputeTimer);
        this.resizeRecomputeTimer = null;
      }
      if (force) {
        recomputeTableAndSnap();
      } else if (this.plantRoot && this.phaseCameraTable?.length) {
        this.updateBackdropSoilHorizon();
        this.updateHotspotPositions();
        this.resizeRecomputeTimer = setTimeout(() => {
          this.resizeRecomputeTimer = null;
          recomputeTableAndSnap();
        }, 90);
      }
      this.requestRender();
    } else {
      this.updateBackdropSoilHorizon();
      this.updateHotspotPositions();
    }
  }

  computeStageGeometry() {
    if (!this.stageContainer) return;
    const w = Math.max(220, this.stageContainer.clientWidth || 800);
    const h = Math.max(240, this.stageContainer.clientHeight || 520);
    const controlsH = this.stageControlsTop
      ? this.stageControlsTop.offsetTop + this.stageControlsTop.offsetHeight
      : w < 620
        ? 84
        : 48;
    const topSafe = Math.max(52, controlsH + 8);
    const isMobile = w < 560;
    const dockH = this.stageBottomDock?.offsetHeight || (isMobile ? 54 : 62);
    const botSafe = h - Math.max(isMobile ? 54 : 68, dockH + 16);
    const availH = Math.max(150, botSafe - topSafe);
    const cx = w * 0.5;
    const cy = topSafe + availH * 0.5;

    let dotR;
    let pillMaxW;
    let minRPhase;
    let maxRPhase;
    const phaseCount = Math.max(6, this.state.crop?.phases?.length || 6);
    const leftDotsCount = Math.ceil(phaseCount / 2);
    const sinFlank = Math.sin((32 * Math.PI) / 180);
    if (isMobile) {
      dotR = 13;
      pillMaxW = Math.max(112, Math.floor((w - 24) / 2));
      minRPhase = 60;
      const maxRFromH = Math.max(72, (availH * 0.5 - dotR - 6) / sinFlank);
      maxRPhase = Math.max(72, Math.min(w * 0.5 - dotR - 8, maxRFromH, 210));
    } else {
      dotR = w >= 700 ? 15 : 14;
      pillMaxW = Math.min(188, Math.max(132, Math.floor(w * 0.23)));
      minRPhase = Math.max(92, Math.min(136, w * 0.15));
      const maxRFromVert = (availH * 0.5 - dotR - 10) / sinFlank;
      maxRPhase = Math.max(minRPhase + 24, Math.min(w * 0.5 - dotR - 20, maxRFromVert, 540));
    }
    if (leftDotsCount > 1) {
      const stepRad = ((64 * Math.PI) / 180) / (leftDotsCount - 1);
      const minArcR = Math.ceil((dotR * 2 + 5) / stepRad);
      minRPhase = Math.max(minRPhase, Math.min(maxRPhase, minArcR));
    }

    let appW = w;
    let appH = h;
    let stageOffsetLeft = 0;
    let stageOffsetTop = 0;
    if (this.appEl && this.stageContainer) {
      const appRect = this.appEl.getBoundingClientRect();
      const stageRect = this.stageContainer.getBoundingClientRect();
      if (appRect.width > 0 && appRect.height > 0 && stageRect.width > 0) {
        appW = appRect.width;
        appH = appRect.height;
        stageOffsetLeft = stageRect.left - appRect.left;
        stageOffsetTop = stageRect.top - appRect.top;
      }
    }

    Object.assign(this.stageGeo, {
      w,
      h,
      cx,
      cy,
      appW,
      appH,
      stageOffsetLeft,
      stageOffsetTop,
      minRPhase,
      maxRPhase,
      dotR,
      pillMaxW,
      topSafe,
      botSafe,
      isMobile,
      rPhase: Math.max(minRPhase, Math.min(maxRPhase, this.stageGeo.rPhase)),
    });

    const reticleSize = this.stageGeo.rPhase / (245 / 800);
    this.stageContainer.style.setProperty("--reticle-cx", `${cx.toFixed(1)}px`);
    this.stageContainer.style.setProperty("--reticle-cy", `${cy.toFixed(1)}px`);
    this.stageContainer.style.setProperty("--reticle-size", `${reticleSize.toFixed(1)}px`);
    this.stageContainer.style.setProperty("--dot-size", `${(dotR * 2).toFixed(0)}px`);
    this.stageContainer.style.setProperty("--pill-max-w", `${pillMaxW}px`);

    if (this.hotspotLeadersSvg) {
      this.hotspotLeadersSvg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    }
    this.updateDynamicRingRadius(0, true);
    this.layoutReticlePhaseDots();
  }

  getActiveCameraArrays() {
    if (this.camera && this.controls) {
      return {
        pos: [this.camera.position.x, this.camera.position.y, this.camera.position.z],
        target: [this.controls.target.x, this.controls.target.y, this.controls.target.z],
      };
    }
    return {
      pos: this.state.camPos,
      target: this.state.camTarget,
    };
  }

  getInterpolatedPlantExtent(timeSec) {
    const prof = this.plantExtentProfile;
    if (!prof || prof.length === 0) {
      return { halfW: 0.14, midY: 0 };
    }
    if (timeSec <= prof[0].t) return prof[0];
    const last = prof[prof.length - 1];
    if (timeSec >= last.t) return last;

    for (let i = 0; i < prof.length - 1; i++) {
      const a = prof[i];
      const b = prof[i + 1];
      if (timeSec >= a.t && timeSec <= b.t) {
        const span = Math.max(1e-5, b.t - a.t);
        const alpha = (timeSec - a.t) / span;
        return {
          halfW: a.halfW + (b.halfW - a.halfW) * alpha,
          midY: a.midY + (b.midY - a.midY) * alpha,
        };
      }
    }
    return last;
  }

  updateDynamicRingRadius(dt, snap = false) {
    const { w, h, minRPhase, maxRPhase, dotR } = this.stageGeo;
    const activeFrame = this.phaseCameraTable?.[this.state.activePhaseIndex];
    let targetR;
    if (activeFrame && Number.isFinite(activeFrame.ringRadius)) {
      this.stageGeo.plantScreenHalfW = Math.max(18, activeFrame.flankScreenHalfW || 36);
      targetR = Math.max(minRPhase, Math.min(maxRPhase, activeFrame.ringRadius));
    } else {
      const { pos, target } = this.getActiveCameraArrays();
      const { halfW, midY } = this.getInterpolatedPlantExtent(this.state.currentTime);

      const centerProj = projectWorldPointPureJS([0, midY, 0], pos, target, w, h);
      let screenHalf = this.stageGeo.plantScreenHalfW;
      if (centerProj.visible) {
        const [rx, ry, rz] = centerProj.rightVec;
        const sideProj = projectWorldPointPureJS([rx * halfW, midY + ry * halfW, rz * halfW], pos, target, w, h);
        if (sideProj.visible) {
          screenHalf = Math.max(18, Math.abs(sideProj.x - centerProj.x));
        }
      }
      this.stageGeo.plantScreenHalfW = screenHalf;

      const cosFlank = Math.cos((32 * Math.PI) / 180);
      const rNeeded = (screenHalf + dotR + 16) / cosFlank;
      targetR = Math.max(minRPhase, Math.min(maxRPhase, rNeeded));
    }
    this.stageGeo.targetRPhase = targetR;

    const prevR = this.stageGeo.rPhase;
    const nextR = snap
      ? targetR
      : prevR + (targetR - prevR) * Math.min(1, Math.max(0.01, dt || 0.016) * 8.0);
    this.stageGeo.rPhase = Math.max(minRPhase, Math.min(maxRPhase, nextR));

    if (snap || Math.abs(this.stageGeo.rPhase - prevR) > 0.2) {
      if (this.stageContainer) {
        const reticleSize = this.stageGeo.rPhase / (245 / 800);
        this.stageContainer.style.setProperty("--reticle-size", `${reticleSize.toFixed(1)}px`);
      }
      this.layoutReticlePhaseDots();
    }
  }

  renderPhaseButtons() {
    if (!this.phaseButtonsEl || !this.state.crop) return;
    this.phaseButtonsEl.textContent = "";
    const phases = this.state.crop.phases || [];

    phases.forEach((phase, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "phase-row-btn";
      btn.setAttribute("role", "tab");
      btn.dataset.index = String(idx);

      const dot = document.createElement("span");
      dot.className = "phase-dot";
      dot.setAttribute("aria-hidden", "true");

      const wrap = document.createElement("span");
      wrap.className = "phase-row-text";

      const bbchSpan = document.createElement("span");
      bbchSpan.className = "phase-row-bbch";
      bbchSpan.textContent = phase.bbch || "";

      const lblSpan = document.createElement("span");
      lblSpan.className = "phase-row-label";
      lblSpan.textContent = phase.short_label || phase.title || "";

      wrap.appendChild(bbchSpan);
      wrap.appendChild(lblSpan);
      btn.appendChild(dot);
      btn.appendChild(wrap);

      btn.addEventListener("click", (ev) => {
        if (ev.detail > 0) btn.blur();
        this.stopAutoplay();
        this.selectPhase(idx, true);
      });
      this.phaseButtonsEl.appendChild(btn);
    });

    this.renderReticlePhaseRing();
  }

  renderReticlePhaseRing() {
    this.reticleDotEls = [];
    this.stageGeo.dotPositions = [];
    if (this.reticlePhaseRing) {
      this.reticlePhaseRing.textContent = "";
      this.reticlePhaseRing.hidden = true;
    }
  }

  layoutReticlePhaseDots() {
    this.stageGeo.dotPositions = [];
  }

  updateReticleArcProgress() {
    // Side reticle phase arcs disabled; bottom BBCH timeline dock is the sole phase navigation
  }

  updateReticlePhaseRing() {
    // Side reticle phase buttons disabled across all crops
  }

  selectPhase(index, updateTargetTime = true, forceRenderCards = false) {
    const phases = this.state.crop?.phases || [];
    if (!phases.length) return;
    const clamped = Math.max(0, Math.min(phases.length - 1, index));
    const prevIdx = this.state.activePhaseIndex;
    const changed = forceRenderCards || clamped !== prevIdx || !this.threatsListEl?.childElementCount;
    this.state.activePhaseIndex = clamped;
    const phase = phases[clamped];

    if (updateTargetTime) {
      const nextTarget = Number(phase.time_sec || 0);
      const snapImmediate = forceRenderCards && this.framesRendered === 0;
      this.state.targetTime = nextTarget;
      if (this.renderTier === "fallback-2d" || !this.mixer || snapImmediate) {
        this.growthAnim = null;
        this.state.currentTime = nextTarget;
        this.updateLiveMetrics(this.state.currentTime);
      } else {
        const fromTime = this.state.currentTime;
        const deltaSec = Math.abs(nextTarget - fromTime);
        if (deltaSec > 0.002) {
          const durTotal = Math.max(0.1, this.state.durationSec || 6.25);
          const minP = Math.min(fromTime, nextTarget) / durTotal;
          const maxP = Math.max(fromTime, nextTarget) / durTotal;
          // Extra-gentle slow-motion interpolation across seedling/cotyledon -> first leaves emergence (15%..50%)
          const spansEarlyLeaves = maxP >= 0.14 && minP <= 0.50;
          const earlySoy = this.state.crop.crop_id === "soy" && maxP <= 0.245;
          const baseDur = earlySoy ? 1.24 + 2.52 * deltaSec : spansEarlyLeaves ? 2.45 : 1.72;
          const spanBonus = Math.min(0.85, (deltaSec / durTotal) * 1.15);
          this.growthAnim = {
            startMs: typeof performance !== "undefined" ? performance.now() : 0,
            elapsed: 0,
            duration: baseDur + spanBonus,
            fromTime,
            toTime: nextTarget,
          };
        } else {
          this.growthAnim = null;
          this.state.currentTime = nextTarget;
        }
      }
    }

    if (this.useGrowthRail() && !forceRenderCards) {
      this.cameraAnim = null;
      this.state.cameraLerpActive = false;
    } else if (this.phaseCameraTable?.length && (clamped !== prevIdx || updateTargetTime || forceRenderCards)) {
      const snapImmediate = forceRenderCards && this.framesRendered === 0;
      const syncDur = this.growthAnim ? Math.max(1.25, this.growthAnim.duration * 0.88) : null;
      this.startPhaseCameraTransition(clamped, {
        instant: snapImmediate,
        zoomReveal: updateTargetTime && !snapImmediate,
        durationOverride: syncDur,
      });
    }

    if (!this.useMobile || !this.canvas?.classList.contains("is-ready")) this.updateFallbackPosterForPhase(clamped);
    if (phase.poster_profile && !this.phaseCameraTable?.[clamped]) {
      this.computeStageGeometry();
      this.updateBackdropSoilHorizon();
    }

    if (this.phaseButtonsEl) {
      let activeBtn = null;
      for (const btn of this.phaseButtonsEl.querySelectorAll(".phase-row-btn")) {
        const isSel = Number(btn.dataset.index) === clamped;
        btn.classList.toggle("is-active", isSel);
        btn.setAttribute("aria-selected", isSel ? "true" : "false");
        if (isSel) activeBtn = btn;
      }
      if (activeBtn && this.phaseButtonsEl.scrollWidth > this.phaseButtonsEl.clientWidth + 4) {
        const targetScroll =
          activeBtn.offsetLeft - this.phaseButtonsEl.clientWidth * 0.5 + activeBtn.offsetWidth * 0.5;
        this.phaseButtonsEl.scrollTo({ left: Math.max(0, targetScroll), behavior: "smooth" });
      }
    }
    this.updateReticlePhaseRing(clamped);

    if (this.readoutBbch) this.readoutBbch.textContent = phase.bbch;
    if (this.readoutPhase) this.readoutPhase.textContent = `Фаза ${clamped + 1} из ${phases.length}`;
    if (this.statBbch) this.statBbch.textContent = phase.bbch;

    if (changed) {
      this.state.activeThreatId = this.options.enableThreats ? (phase.threats?.[0]?.id || null) : null;
      if (this.phaseBbchEl) this.phaseBbchEl.textContent = phase.bbch || "";
      if (this.maturityLabelEl) this.maturityLabelEl.textContent = phase.metrics?.maturity_label || "";
      if (this.phaseTitleEl) this.phaseTitleEl.textContent = phase.title || "";
      if (this.phaseSummaryEl) this.phaseSummaryEl.textContent = phase.summary || "";
      if (this.options.enableThreats) {
        this.renderThreats(phase.threats || []);
        this.renderHotspots(phase.threats || []);
        this.updateTarget3DMarker();
        this.applyThreatSymptom(phase.threats?.[0] || null);
      } else {
        const threatsSec = this.threatsListEl?.closest?.(".threats-section");
        if (threatsSec) threatsSec.hidden = true;
        if (this.threatsListEl) this.threatsListEl.textContent = "";
        if (this.hotspotsLayer) {
          this.hotspotsLayer.textContent = "";
          this.hotspotsLayer.hidden = true;
        }
        if (this.hotspotLeadersSvg) {
          this.hotspotLeadersSvg.textContent = "";
          this.hotspotLeadersSvg.hidden = true;
        }
        this.hotspotItems = [];
        this.state.symptomTargetIntensity = 0.0;
        this.updateTarget3DMarker();
      }
      this.updateDynamicRingRadius(0, this.renderTier === "fallback-2d");
      this.updateHotspotPositions();
      this.emit("phasechange", {
        cropId: this.state.crop.crop_id,
        phaseIndex: clamped,
        bbch: phase.bbch,
        title: phase.title,
      });
    }
    this.requestRender();
  }

  updateLiveMetrics(timeSec) {
    const phases = this.state.crop?.phases;
    if (!phases || phases.length < 2) return;
    let i0 = 0;
    for (let i = 0; i < phases.length - 1; i++) {
      if (timeSec >= phases[i].time_sec) i0 = i;
    }
    const i1 = Math.min(phases.length - 1, i0 + 1);
    const p0 = phases[i0];
    const p1 = phases[i1];
    const span = Math.max(1e-4, p1.time_sec - p0.time_sec);
    const alpha = i0 === i1 ? 0 : Math.max(0, Math.min(1, (timeSec - p0.time_sec) / span));

    if (this.state.crop.crop_id === "soy") {
      const current = alpha < 0.5 ? p0 : p1;
      if (this.phaseTitleEl && this.phaseTitleEl.textContent !== current.title) {
        this.phaseTitleEl.textContent = current.title;
        if (this.phaseSummaryEl) this.phaseSummaryEl.textContent = current.summary;
        if (this.maturityLabelEl) this.maturityLabelEl.textContent = current.metrics.maturity_label;
        for (const el of [this.phaseBbchEl, this.statBbch, this.readoutBbch]) {
          if (el) el.textContent = current.bbch;
        }
        if (this.readoutPhase) this.readoutPhase.textContent = 'Фаза ' + (current.index + 1) + ' из ' + phases.length;
      }
    }
    const m0 = p0.metrics || { brix_pct: 0, root_diam_mm: 4, leaves_count: 0 };
    const m1 = p1.metrics || m0;
    const defs =
      Array.isArray(this.state.crop.metric_defs) && this.state.crop.metric_defs.length >= 3
        ? this.state.crop.metric_defs
        : [
            { key: "brix_pct", label: "Сахаристость", unit: "%", decimals: 1 },
            { key: "root_diam_mm", label: "Диаметр корня", unit: " мм", decimals: 0 },
            { key: "leaves_count", label: "Листьев", unit: " шт", decimals: 0 },
          ];

    for (let k = 0; k < 3; k++) {
      const def = defs[k];
      const v0 = Number(m0[def.key] ?? 0);
      const v1 = Number(m1[def.key] ?? v0);
      const val = v0 + (v1 - v0) * alpha;
      const dec = Number(def.decimals ?? 0);
      const formatted = dec > 0 ? val.toFixed(dec) : String(Math.round(val));
      const el = this.metricValEls[k];
      const text = formatted + (def.unit || "");
      if (el && el.textContent !== text) el.textContent = text;
    }
  }

  // Wave 0 D-05 + Wave 2 D-14: Safe DOM node creation (zero dynamic innerHTML XSS) + live CMS catalog overrides
  renderThreats(threats) {
    if (!this.options.enableThreats || !this.threatsListEl) return;
    if (this.threatCountEl) this.threatCountEl.textContent = String(threats.length);
    this.threatsListEl.textContent = "";

    threats.forEach((threat) => {
      const cmsOverride = this.options.catalogOverrides?.[threat.id] || null;
      const card = document.createElement("article");
      card.className = "threat-card";
      card.tabIndex = 0;
      card.dataset.threatId = threat.id;
      card.dataset.severity = threat.severity;
      if (threat.id === this.state.activeThreatId) {
        card.classList.add("is-active");
      }

      const topRow = document.createElement("div");
      topRow.className = "threat-top";

      const titleWrap = document.createElement("div");
      titleWrap.className = "threat-title-wrap";

      const iconWrap = document.createElement("span");
      iconWrap.className = "threat-card-icon";
      iconWrap.setAttribute("aria-hidden", "true");
      iconWrap.appendChild(buildThreatIconSvg(threat.icon_type));

      const h4 = document.createElement("h4");
      h4.className = "threat-name";
      h4.textContent = cmsOverride?.name || threat.name || "";

      titleWrap.appendChild(iconWrap);
      titleWrap.appendChild(h4);

      const sevBadge = document.createElement("span");
      sevBadge.className = `severity-badge ${threat.severity}`;
      sevBadge.textContent = SEVERITY_LABELS[threat.severity] || threat.severity || "";

      topRow.appendChild(titleWrap);
      topRow.appendChild(sevBadge);

      const latinEl = document.createElement("div");
      latinEl.className = "threat-latin";
      latinEl.textContent = threat.latin || "";

      const zoneEl = document.createElement("div");
      zoneEl.className = "threat-zone";
      zoneEl.textContent = `Зона: ${threat.target_zone || ""}`;

      const descEl = document.createElement("p");
      descEl.className = "threat-desc";
      descEl.textContent = cmsOverride?.description || threat.description || "";

      const tipEl = document.createElement("p");
      tipEl.className = "threat-tip";
      const strong = document.createElement("strong");
      strong.textContent = "Защита: ";
      tipEl.appendChild(strong);
      tipEl.appendChild(document.createTextNode(cmsOverride?.protection_tip || threat.protection_tip || ""));

      card.appendChild(topRow);
      card.appendChild(latinEl);
      card.appendChild(zoneEl);
      card.appendChild(descEl);
      card.appendChild(tipEl);

      if (cmsOverride?.product_url && /^https?:\/\/|^\//i.test(cmsOverride.product_url)) {
        const link = document.createElement("a");
        link.className = "threat-product-link";
        link.href = cmsOverride.product_url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = cmsOverride.product_label || "Перейти к препарату в каталоге →";
        link.addEventListener("click", (ev) => ev.stopPropagation());
        card.appendChild(link);
      }

      const activate = () => this.setActiveThreat(threat.id, false, true);
      card.addEventListener("click", activate);
      card.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          activate();
        }
      });
      this.threatsListEl.appendChild(card);
    });
  }

  renderHotspots(threats) {
    if (!this.hotspotsLayer) return;
    this.hotspotsLayer.textContent = "";
    if (this.hotspotLeadersSvg) this.hotspotLeadersSvg.textContent = "";
    if (!this.options.enableThreats) {
      this.hotspotItems = [];
      this.hotspotsLayer.hidden = true;
      if (this.hotspotLeadersSvg) this.hotspotLeadersSvg.hidden = true;
      return;
    }

    this.hotspotItems = threats.map((threat, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "hotspot-pin";
      btn.dataset.threatId = threat.id;
      btn.dataset.severity = threat.severity;
      btn.setAttribute("aria-label", `${threat.name} (${SEVERITY_LABELS[threat.severity] || threat.severity})`);
      if (threat.id === this.state.activeThreatId) {
        btn.classList.add("is-active");
      }

      const iconSpan = document.createElement("span");
      iconSpan.className = "hotspot-icon";
      iconSpan.setAttribute("aria-hidden", "true");
      iconSpan.appendChild(buildThreatIconSvg(threat.icon_type));

      const badgeNum = document.createElement("span");
      badgeNum.className = "hotspot-badge-num";
      badgeNum.textContent = String(idx + 1);

      const labelSpan = document.createElement("span");
      labelSpan.className = "hotspot-label";
      labelSpan.textContent = threat.name || "";

      btn.appendChild(iconSpan);
      btn.appendChild(badgeNum);
      btn.appendChild(labelSpan);
      btn.addEventListener("click", () => this.setActiveThreat(threat.id, true, true));
      this.hotspotsLayer.appendChild(btn);

      let lineEl = null;
      let anchorDotEl = null;
      if (this.hotspotLeadersSvg) {
        lineEl = document.createElementNS(SVG_NS, "polyline");
        lineEl.setAttribute("class", "hotspot-leader-line");
        anchorDotEl = document.createElementNS(SVG_NS, "circle");
        anchorDotEl.setAttribute("class", "hotspot-anchor-dot");
        anchorDotEl.dataset.severity = threat.severity;
        anchorDotEl.setAttribute("r", "3.5");
        this.hotspotLeadersSvg.appendChild(lineEl);
        this.hotspotLeadersSvg.appendChild(anchorDotEl);
      }

      return {
        id: threat.id,
        index: idx,
        severity: threat.severity,
        anchorArr: Array.isArray(threat.anchor) ? [...threat.anchor] : [0, 0, 0],
        symptom: threat.symptom || null,
        el: btn,
        lineEl,
        anchorDotEl,
      };
    });
  }

  getActiveThreatData() {
    const phase = this.state.crop?.phases?.[this.state.activePhaseIndex];
    if (!phase || !Array.isArray(phase.threats)) return null;
    return phase.threats.find((t) => t.id === this.state.activeThreatId) || null;
  }

  setActiveThreat(threatId, scrollToCard, focusCamera = false) {
    this.state.activeThreatId = threatId;
    if (this.threatsListEl) {
      for (const card of this.threatsListEl.querySelectorAll(".threat-card")) {
        const match = card.dataset.threatId === threatId;
        card.classList.toggle("is-active", match);
        if (match && scrollToCard) {
          card.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
      }
    }
    for (const item of this.hotspotItems) {
      item.el.classList.toggle("is-active", item.id === threatId);
    }
    this.updateTarget3DMarker();

    const threat = this.getActiveThreatData();
    this.applyThreatSymptom(threat);
    this.emit("threatselect", {
      cropId: this.state.crop?.crop_id,
      phaseIndex: this.state.activePhaseIndex,
      threatId,
      threatName: threat?.name || "",
    });
    this.updateHotspotPositions();
    this.requestRender();
  }

  setUserZoom(nextZoom, instant = false) {
    const prevZoom = this.state.targetUserZoom || 1.0;
    const clamped = Math.max(0.75, Math.min(4.5, Number(nextZoom) || 1.0));
    this.state.targetUserZoom = clamped;
    if (clamped <= 1.03) {
      this.state.targetPanX = 0.0;
      this.state.targetPanY = 0.0;
      if (instant) {
        this.state.currentPanX = 0.0;
        this.state.currentPanY = 0.0;
      }
    } else if (clamped < prevZoom && prevZoom > 1.03) {
      const keepRatio = Math.max(0, Math.min(1, (clamped - 1.0) / Math.max(0.05, prevZoom - 1.0)));
      this.state.targetPanX = (this.state.targetPanX || 0) * keepRatio;
      this.state.targetPanY = (this.state.targetPanY || 0) * keepRatio;
    }
    if (instant || this.renderTier === "fallback-2d") {
      this.state.currentUserZoom = clamped;
    }
    if (this.canvas) {
      this.canvas.style.cursor = clamped > 1.03 ? "grab" : "";
    }
    if (this.zoomResetBtn) {
      this.zoomResetBtn.textContent = `${Math.round(clamped * 100)}%`;
      this.zoomResetBtn.classList.toggle("is-zoomed", Math.abs(clamped - 1.0) >= 0.03);
    }
    if (this.cameraAnim && !instant) {
      this.cameraAnim = null;
      this.state.cameraLerpActive = false;
    }
    this.requestRender();
  }

  computeZoomedPoseFromFrame(frame, phaseIdx, presetKey, zoomVal, panX = 0, panY = 0) {
    const subPose = (presetKey !== "overview" && frame.presets?.[presetKey]) ? frame.presets[presetKey] : frame;
    const zoom = Math.max(0.75, Math.min(4.5, Number(zoomVal) || 1.0));
    const seedMacro = this.state.crop?.crop_id === "soy" && phaseIdx === 0;
    const lensZoom = seedMacro && zoom > 2 ? 2 + 0.52 * Math.tanh((zoom - 2) / 0.52) : zoom;
    const effDist = Math.max(0.014, subPose.dist / lensZoom);
    if (!frame.basisU || !frame.basisR || !subPose.rawCenter) {
      return { center: [...subPose.center], dist: effDist };
    }
    let apexBlend = 0.0;
    if (this.state.crop?.crop_id !== "apple" && presetKey !== "root" && phaseIdx > 0 && zoom > 1.01) {
      if (presetKey === "canopy") {
        const uZ = Math.max(0, Math.min(1, (zoom - 1.0) / 1.15));
        apexBlend = uZ * uZ * (3 - 2 * uZ) * 0.96;
      } else if (this.state.crop?.archetype !== "root_crop" && this.state.crop?.archetype !== "tuber_crop" && phaseIdx >= 2) {
        const uZ = Math.max(0, Math.min(1, (zoom - 1.05) / 1.35));
        apexBlend = uZ * uZ * (3 - 2 * uZ) * 0.92;
      }
    }
    const baseRaw = subPose.rawCenter;
    const apexRaw = frame.apexRawCenter || baseRaw;
    const rx = baseRaw[0] + (apexRaw[0] - baseRaw[0]) * apexBlend;
    const ry = baseRaw[1] + (apexRaw[1] - baseRaw[1]) * apexBlend;
    const rz = baseRaw[2] + (apexRaw[2] - baseRaw[2]) * apexBlend;

    const maxPanX = Math.max(0.04, (frame.halfW || 0.16) * 1.45);
    const minPanY = Number.isFinite(frame.minWorldY) ? (frame.minWorldY - ry - 0.025) : -0.45;
    const maxPanY = Number.isFinite(frame.maxWorldY) ? (frame.maxWorldY - ry + 0.025) : 0.45;
    const cxPan = Math.max(-maxPanX, Math.min(maxPanX, panX || 0));
    const cyPan = Math.max(Math.min(minPanY, -0.04), Math.min(Math.max(maxPanY, 0.04), panY || 0));

    const screenShiftMeters = effDist * (frame.tanHalfY || TAN_HALF_FOV) * (frame.shiftScreenY || 0);
    const R = frame.basisR;
    const U = frame.basisU;
    return {
      center: [
        rx + R[0] * cxPan + U[0] * (cyPan + screenShiftMeters),
        ry + R[1] * cxPan + U[1] * (cyPan + screenShiftMeters),
        rz + R[2] * cxPan + U[2] * (cyPan + screenShiftMeters),
      ],
      dist: effDist,
    };
  }

  getEffectivePhasePose(phaseIdx, presetOverride = null) {
    const frame = this.phaseCameraTable?.[phaseIdx];
    if (!frame) return null;
    const presetKey = presetOverride || this.state.activePreset || "overview";
    return this.computeZoomedPoseFromFrame(
      frame,
      phaseIdx,
      presetKey,
      this.state.targetUserZoom || 1.0,
      this.state.targetPanX || 0,
      this.state.targetPanY || 0
    );
  }

  applyCameraPreset(presetName) {
    const validPreset = presetName === "root" || presetName === "canopy" ? presetName : "overview";
    this.state.activePreset = validPreset;
    for (const btn of this.presetButtons) {
      const active = btn.dataset.preset === validPreset;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    }
    this.setUserZoom(1.0, false);

    if (this.phaseCameraTable?.length) {
      this.startPhaseCameraTransition(this.state.activePhaseIndex, { instant: false, zoomReveal: true });
      this.requestRender();
      return;
    }
    const preset = this.cameraPresets[validPreset];
    if (!preset) return;
    this.state.camGoalPos = [...preset.pos];
    this.state.camGoalTarget = [...preset.target];
    this.state.cameraLerpActive = true;
    this.requestRender();
  }

  applyThreatSymptom(threat) {
    if (!this.options.enableThreats) {
      this.state.symptomTargetIntensity = 0.0;
      return;
    }
    const sym = threat?.symptom;
    const modeNum = sym ? (SYMPTOM_MODE_MAP[sym.mode] ?? 0) : 0;
    if (!this.state.showSymptoms || !threat || modeNum === 0) {
      this.state.symptomTargetIntensity = 0.0;
      return;
    }
    if (this.tslUniforms) {
      const anchor = Array.isArray(threat.anchor) ? threat.anchor : [0, 0, 0];
      this.tslUniforms.uSymptomCenter.value.set(anchor[0], anchor[1], anchor[2]);
      this.tslUniforms.uSymptomRadius.value = typeof sym.radius === "number" ? sym.radius : 0.2;
      this.tslUniforms.uSymptomMode.value = modeNum;
      this.tslUniforms.uSymptomTarget.value = SYMPTOM_TARGET_MAP[sym.target] ?? 0;
    }
    this.state.symptomTargetIntensity = 1.0;
  }

  updateTarget3DMarker() {
    if (!this.targetMarkerGroup) return;
    if (!this.options.enableThreats) {
      this.targetMarkerGroup.visible = false;
      return;
    }
    const active = this.hotspotItems.find((item) => item.id === this.state.activeThreatId);
    if (!active || !this.state.showHotspots) {
      this.targetMarkerGroup.visible = false;
      return;
    }
    this.targetMarkerGroup.visible = true;
    this.targetMarkerGroup.position.set(active.anchorArr[0], active.anchorArr[1], active.anchorArr[2]);
  }

  updateBackdropSoilHorizon() {
    if (!this.stageContainer) return;
    if (this.state.crop?.hide_subsoil) {
      if (Math.abs(112 - this.lastSoilPctY) > 0.15) {
        this.lastSoilPctX = 50;
        this.lastSoilPctY = 112;
        this.backdropEl.style.setProperty("--plant-center-x", "50.0%");
        this.backdropEl.style.setProperty("--soil-line-y", "112.0%");
      }
      return;
    }
    const { w, h, appW, appH, stageOffsetLeft, stageOffsetTop } = this.stageGeo;
    const { pos, target } = this.getActiveCameraArrays();
    // Use the same fit as the live camera while the model is still loading.
    const idx = this.state.activePhaseIndex;
    const profile = this.state.crop?.phases?.[idx]?.poster_profile;
    let originProj;
    if (profile && !this.phaseCameraTable?.[idx]) {
      const { solvePoseForPointSubset, viewDir } = this.createPhaseFraming();
      const pose = solvePoseForPointSubset(profile.points, profile.fill, idx === 0);
      const eye = pose.center.map((v, i) => v + viewDir[i] * pose.dist);
      originProj = projectWorldPointPureJS([0, 0, 0], eye, pose.center, w, h);
    } else {
      originProj = projectWorldPointPureJS([0, 0, 0], pos, target, w, h);
    }
    if (!originProj.visible) return;

    const effAppW = Math.max(1, appW || w);
    const effAppH = Math.max(1, appH || h);
    const relX = (stageOffsetLeft || 0) + originProj.x;
    const relY = (stageOffsetTop || 0) + originProj.y;
    const pctX = Math.max(12, Math.min(88, (relX / effAppW) * 100));
    const pctY = Math.max(0, Math.min(92, (relY / effAppH) * 100));

    // Wave 2 D-12: Write CSS variables ONLY onto scoped this.appEl (never document.documentElement!)
    // and only when delta > 0.15% to avoid redundant style invalidations
    // The mobile information card can grow independently of the stage.
    const soilPx = this.state.crop?.crop_id === "rapeseed" ? Math.round(pctY * effAppH / 100) : null;
    if (soilPx !== this.lastSoilPx || Math.abs(pctX - this.lastSoilPctX) > 0.15 || Math.abs(pctY - this.lastSoilPctY) > 0.15) {
      this.lastSoilPx = soilPx;
      this.lastSoilPctX = pctX;
      this.lastSoilPctY = pctY;
      this.backdropEl.style.setProperty("--plant-center-x", `${pctX.toFixed(1)}%`);
      this.backdropEl.style.setProperty("--soil-line-y", soilPx === null ? `${pctY.toFixed(1)}%` : `${soilPx}px`);
    }
  }

  hideHotspotItem(item) {
    item.el.style.display = "none";
    if (item.lineEl) item.lineEl.style.display = "none";
    if (item.anchorDotEl) item.anchorDotEl.style.display = "none";
  }

  updateHotspotPositions() {
    if (!this.hotspotsLayer) return;
    if (!this.options.enableThreats || !this.state.showHotspots) {
      this.hotspotsLayer.hidden = true;
      if (this.hotspotLeadersSvg) this.hotspotLeadersSvg.hidden = true;
      return;
    }
    this.hotspotsLayer.hidden = false;
    if (this.hotspotLeadersSvg) this.hotspotLeadersSvg.hidden = false;

    const { w, h, cx, cy, rPhase, dotR, pillMaxW, topSafe, botSafe, isMobile } = this.stageGeo;
    const { pos, target } = this.getActiveCameraArrays();
    const visible = [];

    for (const item of this.hotspotItems) {
      const proj = projectWorldPointPureJS(item.anchorArr, pos, target, w, h);
      if (!proj.visible || proj.x < -20 || proj.x > w + 20 || proj.y < -20 || proj.y > h + 20) {
        this.hideHotspotItem(item);
        continue;
      }
      item.el.style.display = "inline-flex";
      visible.push({
        item,
        ax: proj.x,
        ay: proj.y,
        pw: pillMaxW,
        ph: 30,
        x1: 0,
        y1: 0,
        x2: 0,
        y2: 0,
        side: "right",
      });
    }

    if (visible.length === 0) return;

    if (isMobile) {
      const byY = [...visible].sort((a, b) => a.ay - b.ay);
      let topShelf;
      let botShelf;
      if (byY.length === 1) {
        topShelf = byY[0].ay <= cy ? [byY[0]] : [];
        botShelf = byY[0].ay <= cy ? [] : [byY[0]];
      } else {
        const topCount = Math.ceil(byY.length / 2);
        topShelf = byY.slice(0, topCount);
        botShelf = byY.slice(topCount);
      }

      // Wave 3 D-16: Guaranteed non-overflow shelf layout for ANY number of threats (1..10+)
      const placeShelf = (shelf, isTop) => {
        if (!shelf.length) return;
        shelf.sort((a, b) => a.ax - b.ax);

        // First measure full-label widths; if >=3 items or total width > w - 16, engage compact badge mode!
        for (const entry of shelf) {
          entry.item.el.classList.remove("is-compact-badge");
        }
        let useCompact = shelf.length >= 3;
        if (!useCompact) {
          let totalW = (shelf.length - 1) * 6;
          for (const entry of shelf) {
            const measuredW = Math.min(pillMaxW, Math.max(84, entry.item.el.offsetWidth || pillMaxW));
            totalW += measuredW;
          }
          if (totalW > w - 16) useCompact = true;
        }

        for (const entry of shelf) {
          entry.item.el.classList.toggle("is-compact-badge", useCompact);
          const rawW = entry.item.el.offsetWidth || (useCompact ? 46 : pillMaxW);
          const maxEach = Math.max(38, Math.floor((w - 16 - (shelf.length - 1) * 6) / shelf.length));
          entry.pw = Math.min(maxEach, useCompact ? Math.max(40, rawW) : Math.min(pillMaxW, Math.max(82, rawW)));
          entry.ph = Math.max(26, entry.item.el.offsetHeight || 28);
        }

        const gap = 6;
        const totalRowW = shelf.reduce((acc, e) => acc + e.pw, 0) + gap * (shelf.length - 1);
        let cursorX =
          shelf.length === 1
            ? Math.max(8, Math.min(w - shelf[0].pw - 8, shelf[0].ax - shelf[0].pw * 0.5))
            : shelf.length === 2 && !useCompact
              ? 8
              : Math.max(8, (w - totalRowW) * 0.5);

        shelf.forEach((entry, idx) => {
          const y1 = isTop ? topSafe + 4 : botSafe - entry.ph - 4;
          let x1;
          if (shelf.length === 2 && !useCompact && idx === 1) {
            x1 = Math.max(cursorX, w - entry.pw - 8);
          } else {
            x1 = Math.max(8, Math.min(w - entry.pw - 8, cursorX));
          }
          cursorX = x1 + entry.pw + gap;
          entry.side = isTop ? "top" : "bottom";
          entry.x1 = x1;
          entry.y1 = y1;
          entry.x2 = x1 + entry.pw;
          entry.y2 = y1 + entry.ph;
        });
      };

      placeShelf(topShelf, true);
      placeShelf(botShelf, false);
    } else {
      for (const entry of visible) {
        entry.item.el.classList.remove("is-compact-badge");
        entry.pw = Math.min(pillMaxW, Math.max(88, entry.item.el.offsetWidth || pillMaxW));
        entry.ph = Math.max(28, entry.item.el.offsetHeight || 34);
      }

      const byX = [...visible].sort((a, b) => a.ax - b.ax);
      let leftGroup = [];
      let rightGroup = [];
      for (const entry of byX) {
        if (entry.ax < cx - 8) leftGroup.push(entry);
        else if (entry.ax > cx + 8) rightGroup.push(entry);
        else if (leftGroup.length <= rightGroup.length) leftGroup.push(entry);
        else rightGroup.push(entry);
      }
      if (byX.length >= 2 && (leftGroup.length === 0 || rightGroup.length === 0)) {
        const mid = Math.floor(byX.length / 2);
        leftGroup = byX.slice(0, mid);
        rightGroup = byX.slice(mid);
      }

      const minGap = 10;
      const plantClear = Math.max(this.stageGeo.plantScreenHalfW + 16, rPhase * 0.56);

      for (const [side, grp] of [
        ["left", leftGroup],
        ["right", rightGroup],
      ]) {
        if (!grp.length) continue;
        grp.sort((a, b) => a.ay - b.ay);
        const sideDots = this.stageGeo.dotPositions.filter((d) => d.side === side);
        const minDotY = sideDots.length ? Math.min(...sideDots.map((d) => d.y)) : cy;
        const maxDotY = sideDots.length ? Math.max(...sideDots.map((d) => d.y)) : cy;
        const ys = grp.map((e) => Math.max(topSafe + e.ph * 0.5, Math.min(botSafe - e.ph * 0.5, e.ay)));

        const computeNeededXClear = (py, ph) => {
          let xClear = plantClear;
          for (const dot of sideDots) {
            if (Math.abs(py - dot.y) < ph * 0.5 + dotR + 10) {
              xClear = Math.max(xClear, Math.abs(dot.x - cx) + dotR + 12);
            }
          }
          return xClear;
        };

        const nudgeAboveOrBelowDots = (entry, py) => {
          const xClear = computeNeededXClear(py, entry.ph);
          const availLane = side === "left" ? cx - xClear - 10 : w - 10 - (cx + xClear);
          if (availLane >= entry.pw || sideDots.length === 0) return py;

          const aboveY = Math.max(topSafe + entry.ph * 0.5, minDotY - dotR - entry.ph * 0.5 - 10);
          const belowY = Math.min(botSafe - entry.ph * 0.5, maxDotY + dotR + entry.ph * 0.5 + 10);
          const aboveFree = aboveY <= minDotY - dotR - entry.ph * 0.5 - 8;
          const belowFree = belowY >= maxDotY + dotR + entry.ph * 0.5 + 8;
          if (aboveFree && belowFree) {
            return Math.abs(aboveY - entry.ay) <= Math.abs(belowY - entry.ay) ? aboveY : belowY;
          }
          if (aboveFree) return aboveY;
          if (belowFree) return belowY;
          return py;
        };

        const relaxSideY = () => {
          for (let passIdx = 0; passIdx < 4; passIdx++) {
            for (let j = 1; j < grp.length; j++) {
              const minY = ys[j - 1] + grp[j - 1].ph * 0.5 + grp[j].ph * 0.5 + minGap;
              if (ys[j] < minY) ys[j] = minY;
            }
            for (let j = grp.length - 1; j >= 0; j--) {
              const maxY = botSafe - grp[j].ph * 0.5;
              if (ys[j] > maxY) ys[j] = maxY;
              if (j > 0) {
                const maxPrev = ys[j] - grp[j].ph * 0.5 - grp[j - 1].ph * 0.5 - minGap;
                if (ys[j - 1] > maxPrev) ys[j - 1] = maxPrev;
              }
            }
            for (let j = 0; j < grp.length; j++) {
              ys[j] = Math.max(topSafe + grp[j].ph * 0.5, Math.min(botSafe - grp[j].ph * 0.5, ys[j]));
            }
          }
        };

        relaxSideY();
        let nudged = false;
        for (let j = 0; j < grp.length; j++) {
          const ny = nudgeAboveOrBelowDots(grp[j], ys[j]);
          if (Math.abs(ny - ys[j]) > 1) {
            ys[j] = ny;
            nudged = true;
          }
        }
        if (nudged) relaxSideY();

        grp.forEach((entry, j) => {
          const py = ys[j];
          const xClear = computeNeededXClear(py, entry.ph);
          let x1;
          let x2;
          if (side === "left") {
            x2 = cx - xClear;
            x1 = Math.max(10, x2 - entry.pw);
            x2 = x1 + entry.pw;
          } else {
            x1 = cx + xClear;
            x2 = Math.min(w - 10, x1 + entry.pw);
            x1 = x2 - entry.pw;
          }
          entry.side = side;
          entry.x1 = x1;
          entry.x2 = x2;
          entry.y1 = py - entry.ph * 0.5;
          entry.y2 = py + entry.ph * 0.5;
        });
      }
    }

    for (const entry of visible) {
      const { item, ax, ay, x1, y1, x2, y2, side } = entry;
      const isActive = item.id === this.state.activeThreatId;
      item.el.dataset.align = side;
      item.el.style.left = `${x1.toFixed(1)}px`;
      item.el.style.top = `${y1.toFixed(1)}px`;

      if (item.lineEl && item.anchorDotEl) {
        const anchorVisible = ax >= 4 && ax <= w - 4 && ay >= 4 && ay <= h - 4;
        item.lineEl.style.display = anchorVisible ? "" : "none";
        item.anchorDotEl.style.display = anchorVisible ? "" : "none";
        if (anchorVisible) {
          let pts;
          if (side === "left" || side === "right") {
            const edgeX = side === "left" ? x2 : x1;
            const edgeY = (y1 + y2) * 0.5;
            const elbowX =
              side === "left"
                ? Math.min(Math.max(ax, edgeX), edgeX + 16)
                : Math.max(Math.min(ax, edgeX), edgeX - 16);
            pts = `${ax.toFixed(1)},${ay.toFixed(1)} ${elbowX.toFixed(1)},${edgeY.toFixed(1)} ${edgeX.toFixed(1)},${edgeY.toFixed(1)}`;
          } else {
            const edgeX = (x1 + x2) * 0.5;
            const edgeY = side === "top" ? y2 : y1;
            const stubY = side === "top" ? edgeY + 10 : edgeY - 10;
            pts = `${ax.toFixed(1)},${ay.toFixed(1)} ${edgeX.toFixed(1)},${stubY.toFixed(1)} ${edgeX.toFixed(1)},${edgeY.toFixed(1)}`;
          }
          item.lineEl.setAttribute("points", pts);
          item.lineEl.classList.toggle("is-active", isActive);
          item.anchorDotEl.setAttribute("cx", ax.toFixed(1));
          item.anchorDotEl.setAttribute("cy", ay.toFixed(1));
          item.anchorDotEl.setAttribute("r", isActive ? "5.2" : "3.5");
          item.anchorDotEl.classList.toggle("is-active", isActive);
        }
      }
    }
  }

  stopAutoplay() {
    this.state.autoPlaying = false;
    if (this.btnAutoplay) {
      this.btnAutoplay.textContent = "▶";
      this.btnAutoplay.classList.remove("is-playing");
      this.btnAutoplay.setAttribute("aria-label", "Запустить авто-рост");
    }
  }

  toggleAutoplay() {
    this.state.autoPlaying = !this.state.autoPlaying;
    if (this.state.autoPlaying) {
      if (this.renderTier === "fallback-2d") {
        // In 2D mode, step smoothly across discrete phases every 1.1s
        if (this.state.activePhaseIndex >= (this.state.crop?.phases?.length || 1) - 1) {
          this.selectPhase(0, true);
        }
        this.start2DAutoplayTimer();
      } else if (this.state.targetTime >= this.state.durationSec - 0.05) {
        this.state.targetTime = 0;
        this.state.currentTime = 0;
      }
      if (this.btnAutoplay) {
        this.btnAutoplay.textContent = "⏸";
        this.btnAutoplay.classList.add("is-playing");
        this.btnAutoplay.setAttribute("aria-label", "Приостановить авто-рост");
      }
      this.requestRender();
    } else {
      if (this.resizeRecomputeTimer) {
      clearTimeout(this.resizeRecomputeTimer);
      this.resizeRecomputeTimer = null;
    }
    this.stop2DAutoplayTimer();
      this.stopAutoplay();
    }
  }

  start2DAutoplayTimer() {
    if (this.resizeRecomputeTimer) {
      clearTimeout(this.resizeRecomputeTimer);
      this.resizeRecomputeTimer = null;
    }
    this.stop2DAutoplayTimer();
    this.autoplay2DTimer = setInterval(() => {
      if (this.destroyed || !this.state.autoPlaying || this.renderTier !== "fallback-2d") {
        if (this.resizeRecomputeTimer) {
      clearTimeout(this.resizeRecomputeTimer);
      this.resizeRecomputeTimer = null;
    }
    this.stop2DAutoplayTimer();
        return;
      }
      const next = this.state.activePhaseIndex + 1;
      const total = this.state.crop?.phases?.length || 1;
      if (next >= total) {
        if (this.resizeRecomputeTimer) {
      clearTimeout(this.resizeRecomputeTimer);
      this.resizeRecomputeTimer = null;
    }
    this.stop2DAutoplayTimer();
        this.stopAutoplay();
      } else {
        this.selectPhase(next, true);
      }
    }, 1050);
  }

  stop2DAutoplayTimer() {
    if (this.autoplay2DTimer) {
      clearInterval(this.autoplay2DTimer);
      this.autoplay2DTimer = null;
    }
  }

  // ==================== 3D ENGINE INITIALIZATION & SHADERS ====================

  async init3DStage(gpuProbe) {
    const runtime = await loadThreeRuntime();
    if (this.destroyed) return;
    this.THREE = runtime.THREE;
    this.TSL = runtime.TSL;
    this.OrbitControls = runtime.OrbitControls;
    this.GLTFLoader = runtime.GLTFLoader;
    this.HDRLoader = runtime.HDRLoader;

    const { THREE, TSL } = this;
    const isMobile = (typeof window !== "undefined" ? window.innerWidth : 1024) < 768;

    this.tslUniforms = {
      uOuterSenescence: TSL.uniform(0.0),
      uPodPhase: TSL.uniform(0.0),
      uRipeness: TSL.uniform(0.0),
      uFlowering: TSL.uniform(0.0),
      uSunDir: TSL.uniform(new THREE.Vector3(0.45, 0.62, 0.64).normalize()),
      uBacklightBoost: TSL.uniform(0.22),
      uSymptomCenter: TSL.uniform(new THREE.Vector3(0, 0, 0)),
      uSymptomRadius: TSL.uniform(0.18),
      uSymptomIntensity: TSL.uniform(0.0),
      uSymptomMode: TSL.uniform(0.0),
      uSymptomTarget: TSL.uniform(0.0),
    };
    this.applyThreatSymptom(this.getActiveThreatData());

    this.renderer = new THREE.WebGPURenderer({ canvas: this.canvas, antialias: true, alpha: true, forceWebGL: new URLSearchParams(location.search).get("renderer") === "webgl2" });
    let initTimer = null;
    try {
      await Promise.race([
        this.renderer.init(),
        new Promise((_, reject) => {
          initTimer = setTimeout(() => reject(new Error("GPU adapter init timeout")), 8000);
        }),
      ]);
    } finally {
      if (initTimer) clearTimeout(initTimer);
    }
    if (this.destroyed) {
      this.renderer.dispose();
      return;
    }

    const isWebGPUBackend = Boolean(this.renderer.backend?.isWebGPUBackend);
    this.isSoftwareGpu = Boolean(gpuProbe?.isSoftware);
    this.renderTier = isWebGPUBackend ? "webgpu" : "webgl2";
    this.hardwareRenderTier = this.renderTier;

    this.renderer.setPixelRatio(this.isSoftwareGpu ? 1 : Math.min(window.devicePixelRatio || 1, isMobile ? 1.25 : 1.5));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.appleRenderPipeline = new THREE.DirectRenderPipeline(this.renderer);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    // Wave 0 D-03: Context-loss & WebGPU device.lost protection
    const sig = this.abortCtrl.signal;
    this.canvas.addEventListener(
      "webglcontextlost",
      (ev) => {
        ev.preventDefault();
        this.handleContextLost();
      },
      { signal: sig }
    );
    this.canvas.addEventListener(
      "webglcontextrestored",
      () => {
        this.handleContextRestored();
      },
      { signal: sig }
    );
    if (this.renderer.backend?.device?.lost) {
      this.renderer.backend.device.lost.then((info) => {
        if (!this.destroyed && info?.reason !== "destroyed") {
          this.handleContextLost();
        }
      });
    }

    this.scene = new THREE.Scene();
    const w = Math.max(200, this.stageContainer.clientWidth || 800);
    const h = Math.max(220, this.stageContainer.clientHeight || 520);
    this.camera = new THREE.PerspectiveCamera(FOV_DEG, w / h, 0.001, 50);
    this.camera.position.set(...this.state.camPos);

    this.controls = new this.OrbitControls(this.camera, this.canvas);
    this.controls.target.set(...this.state.camTarget);
    // Lock manual rotation, pan, and mouse-wheel zoom: stage framing & animated zoom-in only
    this.controls.enabled = false;
    this.controls.enableRotate = false;
    this.controls.enableZoom = false;
    this.controls.enablePan = false;
    this.controls.enableDamping = false;
    this.controls.minDistance = 0.008;
    this.controls.maxDistance = 12.0;

    // Preserve mobile vertical page scrolling seamlessly over canvas & block right-click/drag asset scraping
    this.canvas.style.touchAction = "pan-y";
    const blockAssetScrape = (ev) => ev.preventDefault();
    this.stageContainer.addEventListener("contextmenu", blockAssetScrape, { signal: sig });
    this.stageContainer.addEventListener("dragstart", blockAssetScrape, { signal: sig });

    const hemi = new THREE.HemisphereLight(0xe6f2ff, 0x463c30, 0.88);
    this.hemiLightRef = hemi;
    this.scene.add(hemi);

    const shadowRes = this.isSoftwareGpu || isMobile ? 512 : 1024;
    const keyLight = new THREE.DirectionalLight(0xfff6e8, 2.32);
    keyLight.position.set(2.2, 3.6, 2.6);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(shadowRes, shadowRes);
    keyLight.shadow.camera.near = 0.4;
    keyLight.shadow.camera.far = 9.0;
    const d = 1.25;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0003;
    keyLight.shadow.normalBias = 0.018;
    keyLight.shadow.radius = 2.5;
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xeef6ff, 1.05);
    fillLight.position.set(-1.6, 1.1, 3.4);
    this.fillLightRef = fillLight;
    this.scene.add(fillLight);

    const frontSoftLight = new THREE.DirectionalLight(0xf6fbf4, 0.38);
    frontSoftLight.position.set(-1.2, 2.0, 2.3);
    this.scene.add(frontSoftLight);

    const rimLight = new THREE.DirectionalLight(0xf3fee4, 1.18);
    rimLight.position.set(0.3, 1.8, -2.8);
    this.scene.add(rimLight);
    this.seedLights = { keyLight, frontSoftLight, rimLight, amount: 0 };

    // Immediate calibrated PMREM studio softbox IBL so upright concave leaves never crush to black
    try {
      if (typeof THREE.PMREMGenerator === "function") {
        const envScene = new THREE.Scene();
        const boxGeo = new THREE.BoxGeometry(14, 14, 14);
        const boxMat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide });
        boxMat.colorNode = TSL.vec3(0.34, 0.38, 0.44);
        envScene.add(new THREE.Mesh(boxGeo, boxMat));
        const addPanel = (pw, ph, r, g, b, x, y, z, rx, ry, rz) => {
          const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
          m.colorNode = TSL.vec3(r, g, b);
          const p = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), m);
          p.position.set(x, y, z);
          p.rotation.set(rx, ry, rz);
          envScene.add(p);
        };
        addPanel(7.0, 7.0, 2.4, 2.32, 2.15, 0, 6.6, 0, Math.PI * 0.5, 0, 0);
        addPanel(5.5, 4.6, 2.1, 1.98, 1.78, 5.8, 2.0, 3.8, 0, -Math.PI * 0.35, 0);
        addPanel(5.8, 4.8, 1.55, 1.72, 1.92, -5.8, 1.8, 3.2, 0, Math.PI * 0.38, 0);
        addPanel(6.2, 4.8, 1.65, 1.70, 1.75, 0.0, 1.4, 6.4, 0, Math.PI, 0);
        addPanel(7.0, 7.0, 0.68, 0.64, 0.56, 0, -6.6, 0, -Math.PI * 0.5, 0, 0);
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        const envRT = pmrem.fromScene(envScene, 0.14);
        this.disposableTextures.add(envRT.texture);
        this.scene.environment = envRT.texture;
        this.scene.environmentIntensity = 0.56;
        pmrem.dispose?.();
        boxGeo.dispose();
        boxMat.dispose();
      }
    } catch {
      // fallback to async HDRI
    }

    // Load compact 512x256 HDRI environment asynchronously (non-blocking)
    this.loadEnvironmentHdriAsync(keyLight);

    this.targetMarkerGroup = new THREE.Group();
    const coreGeo = new THREE.SphereGeometry(0.018, 16, 16);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xff5a5f });
    const haloGeo = new THREE.RingGeometry(0.028, 0.042, 24);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.78,
    });
    this.disposableGeometries.add(coreGeo);
    this.disposableGeometries.add(haloGeo);
    this.disposableMaterials.add(coreMat);
    this.disposableMaterials.add(haloMat);
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    this.targetHaloMesh = new THREE.Mesh(haloGeo, haloMat);
    this.targetMarkerGroup.add(coreMesh);
    this.targetMarkerGroup.add(this.targetHaloMesh);
    this.targetMarkerGroup.visible = false;
    this.scene.add(this.targetMarkerGroup);
    this.updateTarget3DMarker();

    this.handleResize(true);
  }

  async loadEnvironmentHdriAsync(keyLight) {
    const { THREE } = this;
    try {
      let hdrRel = "assets/textures/farm_field_512.hdr";
      let fallbackRel = "assets/textures/farm_field_1k.hdr";
      try {
        const metaUrl = resolvePeriscopeUrl("assets/textures/hdri_meta.json", this.options.assetBaseUrl);
        const metaRes = await fetchWithRetry(metaUrl, { retries: 2, timeoutMs: 6000, signal: this.abortCtrl.signal });
        if (metaRes.ok) {
          const meta = await metaRes.json();
          if (meta.file) hdrRel = `assets/textures/${meta.file}`;
          if (meta.fallback_hdri) fallbackRel = `assets/textures/${meta.fallback_hdri}`;
          if (Array.isArray(meta.sun_dir_gltf) && meta.sun_dir_gltf.length === 3 && keyLight) {
            keyLight.position.set(meta.sun_dir_gltf[0], meta.sun_dir_gltf[1], meta.sun_dir_gltf[2]);
          }
        }
      } catch {
        // use default compact HDRI
      }
      if (this.destroyed || !this.scene) return;
      const hdrLoader = new this.HDRLoader();
      let hdrTex = null;
      try {
        hdrTex = await hdrLoader.loadAsync(resolvePeriscopeUrl(hdrRel, this.options.assetBaseUrl));
      } catch {
        hdrTex = await hdrLoader.loadAsync(resolvePeriscopeUrl(fallbackRel, this.options.assetBaseUrl));
      }
      if (this.destroyed || !this.scene) {
        hdrTex?.dispose?.();
        return;
      }
      this.disposableTextures.add(hdrTex);
      if (typeof THREE.PMREMGenerator === "function" && this.renderer) {
        try {
          const pmrem = new THREE.PMREMGenerator(this.renderer);
          pmrem.compileEquirectangularShader?.();
          const pmremRT = pmrem.fromEquirectangular(hdrTex);
          this.disposableTextures.add(pmremRT.texture);
          this.scene.environment = pmremRT.texture;
          hdrTex.dispose?.();
          pmrem.dispose?.();
        } catch {
          hdrTex.mapping = THREE.EquirectangularReflectionMapping;
          this.scene.environment = hdrTex;
        }
      } else {
        hdrTex.mapping = THREE.EquirectangularReflectionMapping;
        this.scene.environment = hdrTex;
      }
      this.scene.environmentIntensity = this.state.crop?.archetype === "cereal_grass" ? 0.58 : 0.68;
      this.requestRender();
    } catch {
      // Direct lights already provide full outdoor illumination
    }
  }

  handleContextLost() {
    if (this.destroyed) return;
    this.contextLossCount += 1;
    this.stopRenderLoop();
    // Immediately reveal 2D WebP phase poster so user never sees a blank hole!
    if (this.fallbackImg) {
      this.fallbackImg.hidden = false;
      this.fallbackImg.classList.remove("is-hidden-by-3d");
    }
    if (this.canvas) this.canvas.classList.remove("is-ready");
    if (this.contextLossCount >= 2) {
      this.dispose3DOnly();
      this.activateFallback2D("repeated_context_loss");
    }
    this.emit("contextlost", { count: this.contextLossCount, renderTier: this.renderTier });
  }

  async handleContextRestored() {
    if (this.destroyed || this.renderTier === "fallback-2d") return;
    this.requestRender();
    if (this.canvas) this.canvas.classList.add("is-ready");
    if (this.fallbackImg) this.fallbackImg.classList.add("is-hidden-by-3d");
  }

  upgradeToPhotorealNodeMaterial(srcMat, tier, leafThickTex, rootThickTex, podThickTex, hasVertexColor) {
    const { THREE, TSL } = this;
    const {
      abs,
      attribute,
      cameraPosition,
      clamp,
      cos,
      distance,
      dot,
      float,
      Fn,
      fract,
      frontFacing,
      If,
      length,
      max,
      min,
      mix,
      normalize,
      normalView,
      normalWorld,
      positionLocal,
      positionWorld,
      pow,
      select,
      sin,
      smoothstep,
      texture,
      uniform,
      uv,
      vec3,
      vec4,
      vertexColor,
    } = TSL;
    const {
      uOuterSenescence,
      uPodPhase,
      uRipeness,
      uFlowering,
      uSunDir,
      uBacklightBoost,
      uSymptomCenter,
      uSymptomRadius,
      uSymptomIntensity,
      uSymptomMode,
      uSymptomTarget,
    } = this.tslUniforms;

    const isWheatFoliage = tier === "wheat_foliage";
    const isWheatGrain = tier === "wheat_grain";
    const isWheat = isWheatFoliage || isWheatGrain;
    const isBeetFoliage = tier === "beet_foliage";
    const isBeetTaproot = tier === "beet_taproot";
    const isBeetWebPbr = isBeetFoliage || isBeetTaproot;
    const isSunflowerFoliage = tier === "sunflower_foliage";
    const isSunflowerCapRoot = tier === "sunflower_cap_root";
    const isSunflowerWebPbr = isSunflowerFoliage || isSunflowerCapRoot;
    const isRapeseedFoliage = tier === "rapeseed_foliage";
    const isRapeseedOrgan = tier === "rapeseed_organ";
    const isRapeseedWebPbr = isRapeseedFoliage || isRapeseedOrgan;
    const isSoyFoliage = tier === "soy_foliage";
    const isSoyOrgan = tier === "soy_organ";
    const isSoyWebPbr = isSoyFoliage || isSoyOrgan;
    const isPotatoFoliage = tier === "potato_foliage";
    const isPotatoOrgan = tier === "potato_organ";
    const isPotatoWebPbr = isPotatoFoliage || isPotatoOrgan;
    const isSelfContainedWebPbr = isBeetWebPbr || isSunflowerWebPbr || isRapeseedWebPbr || isSoyWebPbr || isPotatoWebPbr;
    const isSelfContainedFoliage = isBeetFoliage || isSunflowerFoliage || isRapeseedFoliage || isSoyFoliage || isPotatoFoliage;
    const isAboveGround =
      tier === "outer" ||
      tier === "mid" ||
      tier === "heart" ||
      tier === "stem" ||
      tier === "pod" ||
      tier === "flower" ||
      isWheatFoliage ||
      isSelfContainedFoliage;
    const isUnderground = tier === "root" || tier === "nodule" || isBeetTaproot;
    if (!isAboveGround && !isUnderground && !isWheat && !isSelfContainedWebPbr) {
      return srcMat;
    }

    const fastNoise3D = (p) => {
      const a = sin(dot(p, vec3(1.17, 2.31, 1.73))).mul(cos(dot(p.yzx, vec3(1.93, 1.37, 2.11))));
      const p2 = p.mul(float(2.13)).add(vec3(a.mul(float(1.4)), a.mul(float(-1.1)), a.mul(float(0.9))));
      const b = sin(dot(p2, vec3(1.61, 1.29, 2.47))).mul(cos(dot(p2.zxy, vec3(2.07, 1.71, 1.19))));
      return a.mul(float(0.62)).add(b.mul(float(0.38)));
    };

    const fastSpots3D = (p) => {
      const warp = vec3(
        sin(p.y.mul(float(1.73)).add(p.z.mul(float(1.19)))),
        cos(p.z.mul(float(1.61)).sub(p.x.mul(float(1.37)))),
        sin(p.x.mul(float(1.49)).add(p.y.mul(float(1.83))))
      ).mul(float(0.28));
      const cell = fract(p.add(warp)).sub(float(0.5));
      return length(cell);
    };

    let nodeMat;
    let baseCol;
    let baseRough;
    let clearcoatVal;

    if (isWheat) {
      nodeMat = new THREE.MeshPhysicalNodeMaterial({
        name: srcMat.name,
        color: srcMat.color ? srcMat.color.clone() : new THREE.Color(1, 1, 1),
        map: srcMat.map || null,
        normalMap: srcMat.normalMap || null,
        normalScale: !isWheatFoliage
          ? new THREE.Vector2(1.06, 1.06)
          : (srcMat.normalScale ? srcMat.normalScale.clone() : new THREE.Vector2(1, 1)),
        roughnessMap: srcMat.roughnessMap || null,
        metalnessMap: srcMat.metalnessMap || null,
        aoMap: srcMat.aoMap || null,
        aoMapIntensity: typeof srcMat.aoMapIntensity === "number" ? srcMat.aoMapIntensity : 0.75,
        roughness: typeof srcMat.roughness === "number" ? srcMat.roughness : 0.68,
        metalness: typeof srcMat.metalness === "number" ? srcMat.metalness : 0.0,
        vertexColors: false,
        side: isWheatFoliage || srcMat.side === THREE.DoubleSide ? THREE.DoubleSide : THREE.FrontSide,
        specularIntensity: isWheatFoliage
          ? Math.min(0.04, typeof srcMat.specularIntensity === "number" ? srcMat.specularIntensity : 0.04)
          : 0.096,
        specularColor: !isWheatFoliage
          ? new THREE.Color(1.0, 0.94, 0.80)
          : (srcMat.specularColor ? srcMat.specularColor.clone() : new THREE.Color(1, 1, 1)),
        ior: typeof srcMat.ior === "number" ? srcMat.ior : isWheatFoliage ? 1.24 : 1.36,
        transmission: 0.0,
        clearcoat: 0.0,
        clearcoatRoughness: 1.0,
        sheen: 0.0,
      });
      if ("diffuseRoughness" in nodeMat) {
        nodeMat.diffuseRoughness = isWheatFoliage ? 0.44 : 0.12;
      }
      this.disposableMaterials.add(nodeMat);

      const uvCoord = uv();
      const texRgb = srcMat.map ? texture(srcMat.map, uvCoord).rgb : vec3(0.65, 0.58, 0.36);
      const rawWheatRough = srcMat.roughnessMap
        ? texture(srcMat.roughnessMap, uvCoord).g.mul(float(nodeMat.roughness))
        : float(nodeMat.roughness);
      baseRough = max(rawWheatRough, float(isWheatFoliage ? 0.46 : 0.36));
      clearcoatVal = float(0.0);

      if (isWheatFoliage) {
        const colMask = smoothstep(float(0.892), float(0.902), uvCoord.x).mul(
          smoothstep(float(0.768), float(0.782), uvCoord.y)
        );
        const baseColTex = mix(texRgb, vec3(0.48, 0.62, 0.26), colMask);
        const baseColRaw = hasVertexColor
          ? baseColTex.mul(mix(vec3(1.0), attribute("color").xyz, float(0.10)))
          : baseColTex;
        const luma = dot(baseColRaw, vec3(0.299, 0.587, 0.114));
        const earliness = hasVertexColor
          ? clamp(attribute("color").x.sub(attribute("color").z), float(0.0), float(1.0))
          : float(0.15);
        const ripGate = clamp(uRipeness.sub(float(0.02)).div(float(0.20)), float(0.0), float(1.0));
        const ripF = clamp(
          uRipeness.mul(float(1.18)).add(earliness.sub(float(0.15)).mul(ripGate)),
          float(0.0),
          float(1.0)
        );
        const t1F = clamp(ripF.mul(float(2.0)), float(0.0), float(1.0));
        const t2F = clamp(ripF.sub(float(0.48)).div(float(0.48)), float(0.0), float(1.0));
        // glTF flipY=false (`uvCoord.y = 1.0 - UV.y_blender`): blade `UV.y > 0.28`, sheath `UV.y in [0.15..0.28]`, node `UV.y < 0.038`
        const bladeMask = float(1.0).sub(smoothstep(float(0.708), float(0.722), uvCoord.y));
        const sheathMask = float(1.0).sub(smoothstep(float(0.840), float(0.856), uvCoord.y));
        const nodeMask = smoothstep(float(0.962), float(0.984), uvCoord.y);

        const waxyCol = clamp(
          vec3(luma.mul(1.85).add(0.140), luma.mul(1.72).add(0.135), luma.mul(0.42).add(0.028)),
          vec3(0.0),
          vec3(0.95)
        );
        const ripeCulm = clamp(
          vec3(luma.mul(1.92).add(0.435), luma.mul(1.42).add(0.312), luma.mul(0.44).add(0.088)),
          vec3(0.0),
          vec3(0.95)
        );
        const aurEdge = max(
          smoothstep(float(0.80), float(0.84), uvCoord.x),
          float(1.0).sub(smoothstep(float(0.13), float(0.17), uvCoord.x))
        );
        const ripeSheathBase = clamp(
          vec3(luma.mul(1.18).add(0.145), luma.mul(0.86).add(0.102), luma.mul(0.36).add(0.038)),
          vec3(0.0),
          vec3(0.90)
        );
        const ripeSheath = mix(ripeSheathBase, vec3(0.58, 0.49, 0.28), aurEdge);
        const ripeBladeBase = clamp(
          vec3(luma.mul(1.38).add(0.170), luma.mul(0.98).add(0.118), luma.mul(0.40).add(0.048)),
          vec3(0.0),
          vec3(0.90)
        );
        const tipBurn = float(1.0).sub(smoothstep(float(0.05), float(0.50), uvCoord.y)).mul(bladeMask);
        const marginBurn = smoothstep(float(0.24), float(0.38), abs(uvCoord.x.sub(float(0.5)))).mul(bladeMask);
        const witherBurn = clamp(
          tipBurn.mul(float(0.82)).add(marginBurn.mul(float(0.28))).add(earliness.mul(float(0.16))),
          float(0.0),
          float(0.92)
        ).mul(smoothstep(float(0.48), float(1.0), uRipeness));
        const ripeBlade = mix(ripeBladeBase, vec3(0.076, 0.032, 0.010), witherBurn);
        const ripeNode = vec3(0.072, 0.030, 0.010);
        const ripeFol = mix(mix(mix(ripeCulm, ripeSheath, sheathMask), ripeBlade, bladeMask), ripeNode, nodeMask);
        baseCol = mix(mix(baseColRaw, waxyCol, t1F), ripeFol, t2F);

        if (srcMat.roughnessMap) {
          const tgtRough = mix(mix(mix(float(0.48), float(0.84), sheathMask), float(0.93), bladeMask), float(0.88), nodeMask);
          baseRough = mix(baseRough, tgtRough, ripF);
        }

        const toCam = normalize(cameraPosition.sub(positionWorld));
        const forwardScatter = pow(max(dot(toCam, uSunDir.negate()), float(0.0)), float(3.2));
        const orientNrm = select(frontFacing, normalWorld, normalWorld.negate());
        const thinTransmit = max(dot(orientNrm.negate(), uSunDir), float(0.0)).mul(float(0.55));
        const damp = float(1.0).sub(uRipeness.mul(mix(float(0.44), float(0.78), bladeMask)));
        const totalScatter = forwardScatter.add(thinTransmit).mul(uBacklightBoost).mul(damp);
        const scatterRgb = mix(vec3(0.46, 0.84, 0.20), vec3(0.62, 0.44, 0.18), uRipeness);
        nodeMat.emissiveNode = scatterRgb.mul(totalScatter);
      } else {
        const isSeedZone = smoothstep(float(0.755), float(0.775), uvCoord.y);
        const vColStrength = mix(float(0.24), float(0.76), isSeedZone);
        const baseColRaw = hasVertexColor
          ? texRgb.mul(mix(vec3(1.0), attribute("color").xyz, vColStrength))
          : texRgb;
        const texAoW = srcMat.aoMap ? texture(srcMat.aoMap, uvCoord).r : float(1.0);
        nodeMat.aoNode = mix(float(1.0), texAoW, mix(float(0.68), float(0.92), isSeedZone));
        const luma = dot(baseColRaw, vec3(0.299, 0.587, 0.114));
        const spikeYMask = float(1.0).sub(smoothstep(float(0.47), float(0.50), uvCoord.y));
        const notAnther = float(1.0).sub(smoothstep(float(0.83), float(0.86), uvCoord.x));
        const spikeMask = spikeYMask.mul(notAnther);
        const antherLobeMask = smoothstep(float(0.355), float(0.370), uvCoord.y)
          .mul(spikeYMask)
          .mul(float(1.0).sub(notAnther));

        const ripSpk = clamp(uRipeness.sub(float(0.26)).div(float(0.74)), float(0.0), float(1.0));
        const t1S = clamp(ripSpk.mul(float(2.0)), float(0.0), float(1.0));
        const t2S = clamp(ripSpk.sub(float(0.48)).div(float(0.48)), float(0.0), float(1.0));

        const greenSpkBase = clamp(
          vec3(luma.mul(0.21).add(0.018), luma.mul(0.46).add(0.048), luma.mul(0.10).add(0.010)),
          vec3(0.0),
          vec3(0.95)
        );
        const scariousMask = smoothstep(float(0.42), float(0.56), luma).mul(
          smoothstep(float(0.12), float(0.17), uvCoord.y)
        );
        const greenSpk = mix(greenSpkBase, vec3(0.34, 0.42, 0.24), scariousMask);
        const waxySpk = clamp(
          vec3(luma.mul(1.18).add(0.048), luma.mul(1.04).add(0.038), luma.mul(0.32).add(0.012)),
          vec3(0.0),
          vec3(0.95)
        );
        const ripenedSpk = mix(mix(greenSpk, waxySpk, t1S), baseColRaw, t2S);
        const antherShade = uFlowering.mul(float(0.18)).add(float(0.82));
        // Unified semi-vitreous golden-honey amber (`ZERO` 0.8-1.6mm potato spots!) + fine `90-130 um` micro-wrinkle & `4:1` longitudinal cellular satin sheen!
        const notComaSwatch = float(1.0).sub(
          smoothstep(float(0.855), float(0.875), uvCoord.x).mul(
            float(1.0).sub(smoothstep(float(0.766), float(0.772), uvCoord.y))
          )
        );
        const seedBodyMask = isSeedZone.mul(notComaSwatch);
        const pSeedMm = positionLocal.mul(float(1000.0));
        const sLenMm = dot(pSeedMm, vec3(0.9506, 0.1860, -0.2480));
        const sUMm = dot(pSeedMm, vec3(0.1920, -0.9814, 0.0));
        const sWMm = dot(pSeedMm, vec3(-0.2434, -0.0476, -0.9686));
        const warpA = fastNoise3D(vec3(sLenMm.mul(float(0.75)), sUMm.mul(float(0.82)), sWMm.mul(float(0.82))));
        const warpB = fastNoise3D(vec3(sLenMm.mul(float(1.15)).add(float(3.7)), sUMm.mul(float(1.08)), sWMm.mul(float(1.08))));
        const crinklePatch = smoothstep(float(-0.22), float(0.45), warpB);
        const microCreaseWave = fastNoise3D(
          vec3(
            sLenMm.mul(float(6.4)).add(warpA.mul(float(1.3))),
            sUMm.mul(float(3.2)).add(warpB.mul(float(1.1))),
            sWMm.mul(float(3.2))
          )
        );
        const microCrease = pow(
          clamp(float(1.0).sub(abs(microCreaseWave).mul(float(2.6))), float(0.0), float(1.0)),
          float(1.55)
        ).mul(float(0.35).add(crinklePatch.mul(float(0.65))));
        const longSilk = fastNoise3D(
          vec3(sLenMm.mul(float(3.2)), sUMm.mul(float(13.5)).add(warpA.mul(float(0.45))), sWMm.mul(float(13.5)))
        )
          .mul(float(0.5))
          .add(float(0.5));
        const toCamSeed = normalize(cameraPosition.sub(positionWorld));
        const viewCos = clamp(abs(normalView.z), float(0.0), float(1.0));
        const unifiedHoneyTint = vec3(0.86, 0.60, 0.21)
          .mul(float(0.975).add(longSilk.mul(float(0.045))))
          .add(vec3(0.024, 0.018, 0.007).mul(microCrease));
        const twoLayerBran = baseColRaw.mul(mix(vec3(1.0), unifiedHoneyTint, seedBodyMask));
        const seedFresnel = pow(float(1.0).sub(viewCos), float(2.3));
        const seedBackSun = pow(max(dot(toCamSeed, uSunDir.negate()), float(0.0)), float(2.1));
        const cheekVitreous = seedBodyMask
          .mul(smoothstep(float(0.05), float(0.18), luma))
          .mul(seedFresnel.mul(float(0.48)).add(seedBackSun.mul(float(0.52))));
        const seedEnrichedCol = clamp(
          twoLayerBran.add(vec3(0.070, 0.040, 0.005).mul(cheekVitreous)),
          vec3(0.0),
          vec3(0.92)
        );
        // Continuous longitudinal satin highlight (`0.36..0.44`) textured by fine `100 um` papery micro-creases (`0.54..0.66`)
        baseRough = clamp(
          baseRough
            .sub(longSilk.mul(float(0.045)).mul(seedBodyMask))
            .add(microCrease.mul(float(0.18)).mul(seedBodyMask)),
          float(0.36),
          float(0.96)
        );
        baseCol = mix(
          mix(seedEnrichedCol, ripenedSpk, spikeMask),
          vec3(0.76, 0.52, 0.045),
          antherLobeMask.mul(antherShade)
        );
      }
    } else if (isSelfContainedWebPbr) {
      const useAlphaMask = srcMat.alphaTest > 0 || (isSelfContainedFoliage && srcMat.transparent);
      nodeMat = new THREE.MeshPhysicalNodeMaterial({
        name: srcMat.name,
        color: srcMat.color ? srcMat.color.clone() : new THREE.Color(1, 1, 1),
        map: srcMat.map || null,
        normalMap: srcMat.normalMap || null,
        normalScale: isPotatoWebPbr
          ? new THREE.Vector2(isPotatoFoliage ? 1.38 : 1.0, isPotatoFoliage ? 1.38 : 1.0)
          : (isSunflowerWebPbr || isRapeseedWebPbr)
            ? new THREE.Vector2(1.45, 1.45)
            : (srcMat.normalScale ? srcMat.normalScale.clone() : new THREE.Vector2(1, 1)),
        roughnessMap: srcMat.roughnessMap || null,
        metalnessMap: srcMat.metalnessMap || null,
        aoMap: srcMat.aoMap || null,
        aoMapIntensity: typeof srcMat.aoMapIntensity === "number" ? srcMat.aoMapIntensity : 0.78,
        roughness: typeof srcMat.roughness === "number" ? srcMat.roughness : 0.66,
        metalness: typeof srcMat.metalness === "number" ? srcMat.metalness : 0.0,
        vertexColors: false,
        transparent: false,
        alphaTest: (isSunflowerCapRoot || isRapeseedOrgan || isSoyOrgan) ? 0.5 : (useAlphaMask ? (srcMat.alphaTest || 0.5) : 0.0),
        side: isSelfContainedFoliage || isSunflowerWebPbr || isRapeseedWebPbr || isSoyWebPbr || isPotatoWebPbr || srcMat.side === THREE.DoubleSide ? THREE.DoubleSide : THREE.FrontSide,
        specularIntensity: typeof srcMat.specularIntensity === "number" ? srcMat.specularIntensity : 0.06,
        specularColor: srcMat.specularColor ? srcMat.specularColor.clone() : new THREE.Color(1, 1, 1),
        ior: typeof srcMat.ior === "number" ? srcMat.ior : isSelfContainedFoliage ? 1.24 : 1.32,
        transmission: 0.0,
        clearcoat: typeof srcMat.clearcoat === "number" ? srcMat.clearcoat : 0.0,
        clearcoatRoughness: srcMat.clearcoat > 0 ? Math.max(0.14, srcMat.clearcoatRoughness || 0.36) : 1.0,
        sheen: isPotatoFoliage
          ? Math.min(0.04, typeof srcMat.sheen === "number" ? srcMat.sheen : 0.04)
          : (typeof srcMat.sheen === "number" ? srcMat.sheen : 0.0),
        sheenColor: srcMat.sheenColor ? srcMat.sheenColor.clone() : new THREE.Color(0.16, 0.26, 0.11),
        sheenRoughness: typeof srcMat.sheenRoughness === "number" ? Math.max(0.65, srcMat.sheenRoughness) : 0.80,
      });
      if ("diffuseRoughness" in nodeMat) {
        nodeMat.diffuseRoughness = isSelfContainedFoliage ? 0.38 : 0.42;
      }
      this.disposableMaterials.add(nodeMat);

      const uvCoord = uv();
      const texRgb = srcMat.map ? texture(srcMat.map, uvCoord).rgb : vec3(1.0, 1.0, 1.0);
      let sunflowerSenMix = float(0.0);
      let rapeseedPodDryMix = float(0.0);
      if (isSunflowerWebPbr) {
        // CRITICAL: glTF 2.0 `TEXCOORD_0` uses `v_gltf = 1.0 - v_blender` (`flipY = false`)!
        // Recover Blender OpenGL `vBl` (`0.0` bottom -> `1.0` top) so zone masks match `pbr_map_forge.py` 1:1!
        const vBl = float(1.0).sub(uvCoord.y);
        const lateSen = smoothstep(float(0.72), float(1.0), uRipeness);
        const sproutGate = float(1.0).sub(smoothstep(float(0.16), float(0.42), uRipeness));
        if (isSunflowerFoliage) {
          const vColAttr = hasVertexColor ? attribute("color").xyz : vec3(1.0, 1.0, 1.0);
          const isBristleUv = smoothstep(float(0.84), float(0.88), uvCoord.x).mul(
            float(1.0).sub(smoothstep(float(0.15), float(0.19), vBl))
          );
          const vAoScale = mix(vec3(1.0), vColAttr, float(0.30));
          const rawGreenCol = texRgb.mul(vAoScale);
          const rawLuma = dot(texRgb, vec3(0.30, 0.59, 0.11));
          // Pale straw-yellow convex senescent vein ribs in reflected light (`0.88 -> 1.25` on bright vein pixels)
          const veinReflMod = mix(float(0.76), float(1.48), smoothstep(float(0.055), float(0.148), rawLuma));
          // Decode `R - B` vertical tier (`-0.01` upper leaves -> `+0.07` mid -> `+0.15` lower/cotyledons/bracts)
          // Acropetal wave: at BBCH 79 (`uRipeness=0.86`) upper leaves stay lush green (`tierMin=0.04`), while by BBCH 89 (`uRipeness=1.00`)
          // `tierMin` rises to `0.46` so 100% of upper leaves turn harvest golden-straw with dry russet-brown serrated margins!
          const rbDiff = hasVertexColor ? vColAttr.x.sub(vColAttr.z) : float(0.06);
          const tierNorm = clamp(rbDiff.add(float(0.02)).div(float(0.16)), float(0.0), float(1.0));
          const upperReach = smoothstep(float(0.87), float(0.99), uRipeness);
          const senBand = mix(mix(float(0.04), float(0.46), upperReach), float(1.0), tierNorm);
          const mulFin = lateSen.mul(senBand);
          const patchN = fastNoise3D(positionLocal.mul(float(18.0))).mul(float(0.5)).add(float(0.5));
          const isLamina = smoothstep(float(0.25), float(0.31), vBl);
          const isStemZone = float(1.0).sub(smoothstep(float(0.114), float(0.132), vBl));
          const edgeBurn = isLamina.mul(
            clamp(
              pow(abs(uvCoord.x.sub(float(0.5))).mul(float(2.04)), float(1.80))
                .add(smoothstep(float(0.74), float(0.98), vBl).mul(float(0.55))),
              float(0.0),
              float(1.0)
            )
          );
          const senScore = clamp(
            mulFin.mul(mix(float(0.78), float(1.06), patchN)).add(mulFin.mul(edgeBurn).mul(float(0.42))),
            float(0.0),
            float(1.0)
          );
          // Physical linear-RGB harvest colors (warm golden-straw upper -> toasted ochre-amber mid -> dry chestnut necrotic lower)
          const upperGoldenStraw = vec3(0.275, 0.172, 0.024).mul(veinReflMod);
          const midOchreCol = vec3(0.205, 0.106, 0.015).mul(veinReflMod);
          const dryBrownCol = vec3(0.072, 0.032, 0.008).mul(veinReflMod);
          const stemFibMod = mix(float(0.90), float(1.12), smoothstep(float(0.055), float(0.148), rawLuma));
          const woodyStemCol = vec3(0.165, 0.112, 0.036).mul(stemFibMod);
          const tierLeafCol = mix(
            mix(upperGoldenStraw, midOchreCol, smoothstep(float(0.36), float(0.62), senScore)),
            dryBrownCol,
            smoothstep(float(0.64), float(0.92), senScore)
          );
          const targetSenCol = mix(tierLeafCol, woodyStemCol, isStemZone);
          const senMix = smoothstep(float(0.13), float(0.38), senScore).mul(float(0.96));
          sunflowerSenMix = senMix;
          const lateCollarGate = smoothstep(float(0.52), float(0.86), uRipeness);
          const collarFade = float(1.0)
            .sub(smoothstep(float(-0.003), float(0.030), positionWorld.y))
            .mul(isStemZone)
            .mul(lateCollarGate)
            .mul(float(0.92));
          const sproutHypoGrad = smoothstep(float(-0.004), float(0.014), positionWorld.y);
          const sproutHypoCol = mix(vec3(0.42, 0.39, 0.27), vec3(0.24, 0.44, 0.085), sproutHypoGrad);
          const cotylUvMask = smoothstep(float(0.39), float(0.42), vBl)
            .mul(float(1.0).sub(smoothstep(float(0.56), float(0.59), vBl)));
          let folFinal = mix(mix(rawGreenCol, targetSenCol, senMix), vec3(0.225, 0.162, 0.098), collarFade);
          folFinal = mix(folFinal, sproutHypoCol, isStemZone.mul(sproutGate).mul(float(0.92)));
          folFinal = mix(folFinal, vec3(0.26, 0.49, 0.095), cotylUvMask.mul(sproutGate).mul(float(0.68)));
          // Silvery-straw 3D hispid trichome bristles (`0.46, 0.48, 0.42` -> warm dry straw on mature stem)
          const bristleCol = mix(vec3(0.46, 0.48, 0.42), vec3(0.44, 0.38, 0.26), lateSen.mul(float(0.65)));
          baseCol = mix(folFinal, bristleCol, isBristleUv.mul(float(0.86)));
        } else {
          // 2D Top-Half Quadrant Masks (`[0..0.5]x[0.5..1.0]` = Fibonacci Disc, `[0.5..1.0]x[0.5..1.0]` = Sculpted Golden Ligules)
          const upperHalf = smoothstep(float(0.495), float(0.508), vBl);
          const rightHalf = smoothstep(float(0.495), float(0.505), uvCoord.x);
          const discMask = upperHalf.mul(float(1.0).sub(rightHalf));
          const rayMask = upperHalf.mul(rightHalf);
          const rootSeedMask = float(1.0).sub(upperHalf);
          const vAoWeight = mix(float(0.24), float(0.10), upperHalf);
          const vAoScalar = hasVertexColor ? mix(float(1.0), attribute("color").x, vAoWeight) : float(1.0);
          const vColEarth = hasVertexColor
            ? mix(vec3(vAoScalar), attribute("color").xyz, rootSeedMask.mul(float(0.86)))
            : vec3(1.0, 1.0, 1.0);
          const rawCol = texRgb.mul(vColEarth);
          if (srcMat.normalMap) {
            const relief = mix(float(1.45), mix(float(0.74), float(0.52), rightHalf), upperHalf);
            nodeMat.normalNode = TSL.normalMap(texture(srcMat.normalMap, uvCoord), TSL.vec2(relief));
          }
          if (srcMat.aoMap) {
            const atlasAO = texture(srcMat.aoMap, uvCoord).r;
            const aoWeight = mix(float(nodeMat.aoMapIntensity), float(0.30), upperHalf);
            nodeMat.aoNode = mix(float(1.0), atlasAO, aoWeight);
          }

          // Radial Fibonacci disc ontogeny: BBCH 51 green closed floret buds -> BBCH 65 2D Bloom_Cycles -> BBCH 79 2-zone -> BBCH 89 anthracite oilseed dome
          const rDisc = clamp(
            length(vec3(uvCoord.x.sub(float(0.25)), vBl.sub(float(0.75)), float(0.0))).div(float(0.2234)),
            float(0.0),
            float(1.0)
          );
          const discLuma = dot(rawCol, vec3(0.33, 0.34, 0.33));
          const budImmature = float(1.0).sub(smoothstep(float(0.56), float(0.65), uRipeness)).mul(discMask);
          const budGreenCol = mix(
            vec3(0.075, 0.145, 0.022),
            vec3(0.235, 0.355, 0.052),
            smoothstep(float(0.03), float(0.36), discLuma)
          );
          const outerRipen = smoothstep(float(0.75), float(0.87), uRipeness)
            .mul(smoothstep(float(0.24), float(0.69), rDisc))
            .mul(discMask);
          const centerRipen = smoothstep(float(0.86), float(0.98), uRipeness)
            .mul(float(1.0).sub(smoothstep(float(0.24), float(0.69), rDisc)))
            .mul(discMask);
          const grainN = fastNoise3D(positionLocal.mul(float(155.0))).mul(float(0.14)).add(float(1.0));
          const valleyPaleae = float(1.0).sub(smoothstep(float(0.035), float(0.085), discLuma));
          const crownShade = smoothstep(float(0.085), float(0.34), discLuma);
          const acheneHull = mix(vec3(0.024, 0.022, 0.020), vec3(0.058, 0.054, 0.048), crownShade);
          const ripeAcheneCol = mix(acheneHull, vec3(0.145, 0.098, 0.045), valleyPaleae).mul(grainN);
          const pollenWarmth = smoothstep(float(0.60), float(0.72), uRipeness)
            .mul(float(1.0).sub(smoothstep(float(0.76), float(0.90), uRipeness)));
          const pollenCol = rawCol.mul(vec3(1.12, 1.02, 0.86)).add(vec3(0.014, 0.006, 0.001));
          let capCol = mix(rawCol, pollenCol, discMask.mul(pollenWarmth));
          capCol = mix(capCol, budGreenCol, budImmature);
          const ripeCoverage = clamp(outerRipen.add(centerRipen), float(0.0), float(1.0));
          const dryColorWeight = mix(float(0.50), float(0.97), smoothstep(float(0.85), float(0.99), uRipeness));
          capCol = mix(capCol, ripeAcheneCol, ripeCoverage.mul(dryColorWeight));
          const rootZoneMask = smoothstep(float(0.24), float(0.26), vBl)
            .mul(float(1.0).sub(smoothstep(float(0.48), float(0.50), vBl)));
          const rootCollarMatch = smoothstep(float(-0.014), float(0.002), positionWorld.y)
            .mul(rootZoneMask)
            .mul(sproutGate)
            .mul(float(0.88));
          capCol = mix(capCol, vec3(0.42, 0.39, 0.27), rootCollarMatch);

          // Progressive 3D ray corolla desiccation across top-right quadrant (`vBl in [0.516..0.984]`)
          const vRay = clamp(vBl.sub(float(0.516)).div(float(0.468)), float(0.0), float(1.0));
          const rayWilt = smoothstep(float(0.74), float(0.98), uRipeness);
          const dryRayCol = mix(vec3(0.145, 0.072, 0.016), vec3(0.058, 0.024, 0.006), smoothstep(float(0.12), float(0.86), vRay));
          baseCol = mix(capCol, dryRayCol, rayWilt.mul(rayMask).mul(float(0.97)));
        }
      } else if (isRapeseedWebPbr) {
        const vBl = float(1.0).sub(uvCoord.y);
        const lateSen = smoothstep(float(0.74), float(1.0), uRipeness);
        if (isRapeseedFoliage) {
          const vColAttr = hasVertexColor ? attribute("color").xyz : vec3(1.0, 1.0, 1.0);
          const rawGlaucousCol = texRgb.mul(mix(vec3(1.0), vColAttr, float(0.28)));
          const rawLuma = dot(texRgb, vec3(0.30, 0.59, 0.11));
          // Crisp dark lignified 1st-4th order vascular skeleton (`0.36`) vs muted dry mesophyll (`1.08`), ZERO noisy necrosis blotching!
          const veinReflMod = mix(float(1.08), float(0.36), smoothstep(float(0.085), float(0.225), rawLuma));
          // Vertical tier `R - B` (`-0.09` upper clasping leaves -> `0.00` mid -> `+0.08` lower rosette/cotyledons)
          const rbDiff = hasVertexColor ? vColAttr.x.sub(vColAttr.z) : float(0.02);
          const tierNorm = clamp(rbDiff.add(float(0.09)).div(float(0.18)), float(0.0), float(1.0));
          const upperReach = smoothstep(float(0.87), float(0.99), uRipeness);
          const senBand = mix(mix(float(0.03), float(0.62), upperReach), float(1.0), tierNorm);
          const mulFin = lateSen.mul(senBand);
          const patchN = fastNoise3D(positionLocal.mul(float(20.0))).mul(float(0.5)).add(float(0.5));
          const isLamina = smoothstep(float(0.22), float(0.29), vBl);
          // Smooth vaginal stem-to-auricle transition (`UV.y in [0.138..0.255]`) so clasping leaf bases merge seamlessly into stem!
          const isStemZone = float(1.0).sub(smoothstep(float(0.138), float(0.255), vBl));
          const edgeBurn = isLamina.mul(
            clamp(
              pow(abs(uvCoord.x.sub(float(0.5))).mul(float(2.04)), float(1.75))
                .add(smoothstep(float(0.72), float(0.98), vBl).mul(float(0.52))),
              float(0.0),
              float(1.0)
            )
          );
          const senScore = clamp(
            mulFin.mul(mix(float(0.82), float(1.08), patchN)).add(mulFin.mul(edgeBurn).mul(float(0.38))),
            float(0.0),
            float(1.0)
          );
          // Iteration 7 Muted 3-Way Organ Differentiation: muted umber-brown dry leaves vs warm straw-olive fibrous stems with corky lenticels!
          const upperDryUmber = vec3(0.245, 0.172, 0.090).mul(veinReflMod);
          const midDryUmber = vec3(0.180, 0.120, 0.060).mul(veinReflMod);
          const lowerChestnutCol = vec3(0.115, 0.072, 0.036).mul(veinReflMod);
          const woodZ = float(1.0).sub(smoothstep(float(0.04), float(0.38), positionWorld.y)).mul(float(0.80));
          const stemTone = mix(vec3(0.365, 0.315, 0.145), vec3(0.255, 0.195, 0.092), woodZ);
          const fibMod = fastNoise3D(vec3(positionLocal.x.mul(float(165.0)), positionLocal.y.mul(float(5.5)), positionLocal.z.mul(float(165.0)))).mul(float(0.15)).add(float(1.0));
          const lentSpot = fastSpots3D(vec3(positionLocal.x.mul(float(185.0)), positionLocal.y.mul(float(60.0)), positionLocal.z.mul(float(185.0))));
          const corkyStemCol = mix(vec3(0.157, 0.116, 0.063), stemTone.mul(fibMod), smoothstep(float(0.06), float(0.26), lentSpot));
          const tierLeafCol = mix(
            mix(upperDryUmber, midDryUmber, smoothstep(float(0.26), float(0.60), senScore)),
            lowerChestnutCol,
            smoothstep(float(0.60), float(0.94), senScore)
          );
          const targetSenCol = mix(tierLeafCol, corkyStemCol, isStemZone);
          const senMix = smoothstep(float(0.14), float(0.38), senScore).mul(float(0.96));
          sunflowerSenMix = senMix;
          const collarFade = float(1.0).sub(smoothstep(float(-0.001), float(0.026), positionWorld.y)).mul(isStemZone);
          // Bridge the atlas gutter between stem and blade UV bands at the clasping leaf base.
          const collarBand = smoothstep(float(0.128), float(0.15), vBl)
            .mul(float(1.0).sub(smoothstep(float(0.29), float(0.36), vBl)));
          const greenSocket = mix(rawGlaucousCol, vec3(0.118, 0.218, 0.061), collarBand);
          baseCol = mix(mix(greenSocket, targetSenCol, senMix), vec3(0.46, 0.39, 0.28), collarFade);
          const juvenile = float(1.0).sub(smoothstep(float(0.24), float(0.36), uRipeness));
          const youngLeaf = vec3(0.31, 0.52, 0.105).mul(clamp(rawLuma.mul(5.5).add(0.38), 0.46, 1.35));
          const youngStem = mix(vec3(0.61, 0.49, 0.29), vec3(0.39, 0.57, 0.16),
            smoothstep(float(0.0), float(0.026), positionWorld.y));
          baseCol = mix(baseCol, mix(youngLeaf, youngStem, isStemZone), juvenile.mul(0.78));
        } else {
          // `Zone A` seed (`<0.22`), `Zone B` taproot (`0.22..0.48`), `Zone C` silique (`0.48..0.74`), `Zone D` golden petals (`0.74..1.00`)
          const siliqueMask = smoothstep(float(0.478), float(0.490), vBl)
            .mul(float(1.0).sub(smoothstep(float(0.730), float(0.744), vBl)));
          const flowerMask = smoothstep(float(0.744), float(0.760), vBl);
          const rootSeedMask = float(1.0).sub(clamp(siliqueMask.add(flowerMask), float(0.0), float(1.0)));
          const vAoScalar = hasVertexColor ? mix(float(1.0), attribute("color").x, float(0.22)) : float(1.0);
          const vColEarth = hasVertexColor
            ? mix(vec3(vAoScalar), attribute("color").xyz, rootSeedMask.mul(float(0.84)))
            : vec3(1.0, 1.0, 1.0);
          const rootBridge = smoothstep(float(-0.024), float(0.0), positionWorld.y)
            .mul(smoothstep(float(0.218), float(0.238), vBl))
            .mul(float(1.0).sub(smoothstep(float(0.46), float(0.475), vBl)));
          const collarTone = mix(vec3(0.61, 0.49, 0.29), vec3(0.46, 0.39, 0.28),
            smoothstep(float(0.24), float(0.36), uRipeness));
          const rawOrgCol = mix(texRgb.mul(vColEarth), collarTone, rootBridge);
          // Ripen glaucous green siliques (`BBCH 79`) -> clean muted parchment-straw valves with bold unbroken dark-umber `replum` seam (`u=0.04, 0.50, 0.96`)!
          const dRep = min(abs(uvCoord.x.sub(float(0.50))), min(abs(uvCoord.x.sub(float(0.04))), abs(uvCoord.x.sub(float(0.96)))));
          const replumMask = float(1.0).sub(smoothstep(float(0.016), float(0.048), dRep));
          const poreMicro = fastNoise3D(positionLocal.mul(float(420.0))).mul(float(0.06)).add(float(1.0));
          const canopyWeath = smoothstep(float(0.45), float(0.88), positionWorld.y).mul(float(0.72));
          const weather = fastNoise3D(positionLocal.mul(float(104.0))).mul(0.48).add(0.44);
          const patina = clamp(weather.add(canopyWeath.mul(0.34)), 0.0, 1.0);
          const strawValves = mix(vec3(0.545, 0.395, 0.183), vec3(0.295, 0.201, 0.092), patina).mul(poreMicro);
          const darkReplum = vec3(0.134, 0.082, 0.028);
          const fibre = fastNoise3D(vec3(uvCoord.x.mul(55.0), vBl.mul(365.0), positionLocal.y.mul(19.0)));
          const chamber = sin(vBl.sub(0.50645).mul(138.894)).mul(float(1.0).sub(replumMask));
          const valveDetail = fibre.mul(0.17).add(chamber.mul(0.12)).add(0.95);
          const drySiliqueCol = mix(strawValves.mul(valveDetail), darkReplum, replumMask.mul(float(0.95)));
          const podDry = smoothstep(float(0.87), float(0.99), uRipeness).mul(siliqueMask).mul(float(0.98));
          rapeseedPodDryMix = podDry;
          baseCol = mix(rawOrgCol, drySiliqueCol, podDry);
        }
      } else if (isSoyWebPbr) {
        const vBl = float(1.0).sub(uvCoord.y);
        const lateSen = smoothstep(float(0.74), float(1.0), uRipeness);
        if (isSoyFoliage) {
          const vColAttr = hasVertexColor ? attribute("color").xyz : vec3(1.0, 1.0, 1.0);
          const rawSoyGreen = texRgb.mul(mix(vec3(1.0), vColAttr, float(0.26)));
          // Positive midrib & 7-9 arcuate secondary pinnate vein highlight from `texRgb.y` (`ZERO` dark Worley crack grid!)
          const veinReflMod = mix(float(0.88), float(1.32), smoothstep(float(0.06), float(0.28), texRgb.y));
          const rbDiff = hasVertexColor ? vColAttr.x.sub(vColAttr.z) : float(0.02);
          const tierNorm = clamp(rbDiff.add(float(0.09)).div(float(0.18)), float(0.0), float(1.0));
          const upperReach = smoothstep(float(0.85), float(0.99), uRipeness);
          const senBand = mix(mix(float(0.02), float(0.66), upperReach), float(1.0), tierNorm);
          const mulFin = lateSen.mul(senBand);
          const patchN = fastNoise3D(positionLocal.mul(float(20.0))).mul(float(0.5)).add(float(0.5));
          const isLamina = smoothstep(float(0.22), float(0.28), vBl);
          const isStemZone = float(1.0).sub(smoothstep(float(0.195), float(0.225), vBl)).mul(
            float(1.0).sub(smoothstep(float(0.63), float(0.66), uvCoord.x))
          );
          const collarBlend = isStemZone.mul(float(1.0).sub(smoothstep(float(0.002), float(0.038), positionWorld.y)));
          const firstLeaves = isLamina.mul(float(1).sub(smoothstep(float(0.24), float(0.36), uRipeness)));
          const bloomLeaf = isLamina.mul(smoothstep(float(0.55), float(0.70), uRipeness))
            .mul(float(1).sub(smoothstep(float(0.78), float(0.91), uRipeness)));
          const livingBlade = rawSoyGreen.mul(mix(vec3(1, 1, 1), vec3(0.41, 0.65, 0.34), firstLeaves))
            .mul(mix(vec3(1, 1, 1), vec3(0.66, 0.88, 0.62), bloomLeaf));
          const livingSoyCol = mix(livingBlade, vec3(0.205, 0.154, 0.074), collarBlend.mul(float(0.94)));
          const edgeBurn = isLamina.mul(
            clamp(
              pow(abs(uvCoord.x.sub(float(0.5))).mul(float(2.04)), float(1.75))
                .add(smoothstep(float(0.72), float(0.98), vBl).mul(float(0.52))),
              float(0.0),
              float(1.0)
            )
          );
          const senScore = clamp(
            mulFin.mul(mix(float(0.82), float(1.08), patchN)).add(mulFin.mul(edgeBurn).mul(float(0.38))),
            float(0.0),
            float(1.0)
          );
          const upperOchreCol = vec3(0.310, 0.205, 0.048).mul(veinReflMod);
          const midRussetCol = vec3(0.235, 0.140, 0.036).mul(veinReflMod);
          const lowerChestnutCol = vec3(0.145, 0.082, 0.024).mul(veinReflMod);
          const fibMod = fastNoise3D(vec3(positionLocal.x.mul(float(160.0)), positionLocal.y.mul(float(6.0)), positionLocal.z.mul(float(160.0)))).mul(float(0.16)).add(float(1.0));
          const woodyStemCol = vec3(0.238, 0.152, 0.056).mul(fibMod);
          const tierLeafCol = mix(
            mix(upperOchreCol, midRussetCol, smoothstep(float(0.22), float(0.56), senScore)),
            lowerChestnutCol,
            smoothstep(float(0.56), float(0.92), senScore)
          );
          const targetSenCol = mix(tierLeafCol, woodyStemCol, isStemZone);
          const leafSenMix = smoothstep(float(0.16), float(0.44), senScore).mul(float(0.98));
          const stemDryMix = smoothstep(float(0.87), float(0.99), uRipeness).mul(float(0.98));
          const senMix = mix(leafSenMix, max(leafSenMix, stemDryMix), isStemZone);
          sunflowerSenMix = senMix;
          baseCol = mix(livingSoyCol, targetSenCol, senMix);
        } else {
          // `Zone A` seed (`<0.22`), `Zone B` root+nodules (`0.22..0.48`), `Zone C` hirsute pod (`0.48..0.75`), `Zone D` calyx (`u<0.225`) + flower
          const podMask = smoothstep(float(0.476), float(0.488), vBl)
            .mul(float(1.0).sub(smoothstep(float(0.742), float(0.754), vBl)));
          const flowerMask = smoothstep(float(0.746), float(0.758), vBl);
          const calyxMask = flowerMask.mul(float(1.0).sub(smoothstep(float(0.205), float(0.228), uvCoord.x)));
          const podOrCalyxMask = max(podMask, calyxMask);
          const rootSeedMask = float(1.0).sub(clamp(podMask.add(flowerMask), float(0.0), float(1.0)));
          const vAoScalar = hasVertexColor ? mix(float(1.0), attribute("color").x, float(0.22)) : float(1.0);
          const vColEarth = hasVertexColor
            ? mix(vec3(vAoScalar), attribute("color").xyz, rootSeedMask.mul(float(0.84)))
            : vec3(1.0, 1.0, 1.0);
          const rootNeck = smoothstep(float(0.225), float(0.24), vBl).mul(rootSeedMask)
            .mul(smoothstep(float(-0.016), float(0.0), positionWorld.y));
          const organicColor = mix(texRgb.mul(vColEarth), vec3(0.205, 0.154, 0.074), rootNeck.mul(float(0.94)));
          // The atlas carries the same hilum footprint in color, normals and ORM.
          const testa = float(1).sub(smoothstep(0.207, 0.22, vBl));
          const surface = TSL.positionGeometry.mul(17400);
          const resolved = float(1).sub(smoothstep(0.62, 1.75, TSL.fwidth(surface).length()));
          const cells = TSL.mx_noise_vec3(surface).add(TSL.mx_noise_vec3(surface.mul(2.46)).mul(0.38));
          const micro = cells.mul(resolved).mul(testa);
          const relief = TSL.mx_noise_vec3(surface.mul(0.34));
          const skin = smoothstep(0.16, 0.47, texRgb.r.add(relief.z.mul(0.087)));
          const pit = smoothstep(0.36, 0.73, cells.y.add(relief.y.mul(0.29))).mul(resolved);
          const creaseField = relief.x.add(micro.z.mul(0.12));
          const wrinkle = float(1).sub(smoothstep(0.01, 0.10, abs(creaseField))).mul(smoothstep(-0.02, 0.44, relief.y));
          const orm = texture(srcMat.roughnessMap, uvCoord);
          const roll = float(1).sub(smoothstep(0.50, 0.66, orm.g)).mul(float(1).sub(skin));
          const across = uvCoord.x.sub(0.42).div(0.025);
          const along = vBl.sub(0.11).div(0.0307);
          const ends = abs(along);
          const foldAxis = across.add(along.mul(0.04)).add(ends.mul(0.16)).add(relief.y.mul(0.14));
          const endFalloff = smoothstep(0.82, 1.06, ends).mul(float(1).sub(smoothstep(1.09, 1.56, ends)));
          const fold = float(1).sub(smoothstep(0.018, 0.086, abs(foldAxis))).mul(endFalloff);
          // Use object-space relief to avoid stretched grain at both UV poles.
          const etched = TSL.normalMap(texture(srcMat.normalMap, uvCoord),
            TSL.vec2(nodeMat.normalScale).mul(float(1).sub(testa.mul(mix(0.44, 1, skin)))));
          const skinSlope = micro.mul(0.085).add(relief.mul(testa).mul(wrinkle.mul(0.16).add(0.046)));
          nodeMat.normalNode = normalize(etched.add(TSL.modelNormalMatrix.mul(skinSlope)));
          nodeMat.sheenNode = TSL.materialSheen.mul(float(1).sub(testa));
          nodeMat.specularIntensityNode = mix(float(nodeMat.specularIntensity), mix(0.20, 0.91, skin), testa);
          nodeMat.iorNode = mix(float(nodeMat.ior), float(1.46), testa);
          const scatter = micro.x.mul(0.17).add(1).sub(pit.mul(0.26)).sub(wrinkle.mul(0.275)).sub(fold.mul(0.38));
          const marbling = TSL.mx_noise_float(surface.mul(0.061)).mul(0.12).add(relief.z.mul(0.09)).add(1);
          const skinBase = mix(texRgb, vec3(0.63, 0.267, 0.044), smoothstep(0.47, 0.58, texRgb.r));
          const shellColor = skinBase.mul(vec3(1.12, 0.985, 0.16)).mul(scatter).mul(marbling);
          const axis = across.add(along.mul(0.04)).add(along.mul(along).sub(0.35).mul(0.115));
          const upperLip = smoothstep(-0.3, 0.68, axis);
          const lipWidth = upperLip.mul(0.61).add(0.52).add(relief.x.mul(0.41)).add(ends.mul(0.72));
          const rimTint = vec3(0.099, 0.037, 0.009).mul(lipWidth);
          const centerline = axis.add(sin(along.mul(8.7)).mul(0.052)).add(relief.y.mul(0.069));
          const core = float(1).sub(smoothstep(0.58, 0.81, ends.add(axis.mul(axis).mul(1.29))));
          const fissure = float(1).sub(smoothstep(0.016, 0.105, abs(centerline))).mul(core);
          const fiberCoord = axis.mul(21).add(along.mul(9)).add(sin(along.mul(8)).mul(1.86)).add(relief.x.mul(0.73));
          const fiber = smoothstep(0.77, 1, sin(fiberCoord)).mul(smoothstep(-0.12, 0.46, relief.y)).mul(core).mul(resolved);
          const scarColor = texRgb.mul(vec3(0.95, 0.92, 0.72)).add(rimTint.mul(roll))
            .mul(float(1).sub(fissure.mul(0.77))).add(vec3(0.32, 0.182, 0.076).mul(fiber));
          // Warm studio reflector. Evaluate in world space so the fine glints
          // move across the coat with the camera, including at the UV seams.
          const view = normalize(cameraPosition.sub(positionWorld));
          const panel = normalize(vec3(-0.74, 0.94, -0.38));
          const halfVec = normalize(view.add(panel));
          const n = TSL.transformNormalByInverseViewMatrix(nodeMat.normalNode, TSL.cameraViewMatrix);
          const cosine = clamp(dot(halfVec, n), 0, 1);
          const lobe = pow(cosine, 29).mul(0.72).add(pow(cosine, 110).mul(1.14));
          const edgeLight = pow(cosine, 12).mul(roll).mul(upperLip.mul(0.59).add(0.12));
          const reflected = vec3(1.0, 0.83, 0.32).mul(lobe.mul(skin).add(edgeLight)).mul(smoothstep(0.0, 0.28, dot(panel, n)));
          const lit = TSL.output.rgb;
          const bounce = smoothstep(-0.57, 0.68, n.y).mul(0.28).add(0.71);
          const calibrated = lit.mul(mix(vec3(0.92, 0.85, 0.68), vec3(0.93, 0.84, 0.24).mul(bounce), skin));
          nodeMat.outputNode = vec4(mix(lit, calibrated.add(reflected), testa), TSL.output.a);
          const rawOrgCol = mix(organicColor, mix(scarColor, shellColor, skin), testa);
          const dSut = min(abs(uvCoord.x.sub(float(0.50))), min(abs(uvCoord.x.sub(float(0.04))), abs(uvCoord.x.sub(float(0.96)))));
          const sutureMask = float(1.0).sub(smoothstep(float(0.010), float(0.029), dSut)).mul(podMask);
          const hairMod = mix(float(0.72), float(1.34), smoothstep(float(0.14), float(0.28), texRgb.y));
          const tawnyValves = vec3(0.33, 0.174, 0.052).mul(hairMod);
          const darkSuture = vec3(0.034, 0.016, 0.006);
          const dryPodCol = mix(tawnyValves, darkSuture, sutureMask.mul(float(0.67)));
          const podDry = smoothstep(float(0.87), float(0.99), uRipeness).mul(podOrCalyxMask).mul(float(0.99));
          rapeseedPodDryMix = podDry;
          baseCol = mix(rawOrgCol, dryPodCol, podDry);
        }
      } else if (isPotatoWebPbr) {
        const vBl = float(1.0).sub(uvCoord.y);
        const lateSen = smoothstep(float(0.865), float(1.0), uRipeness);
        if (isPotatoFoliage) {
          const vColAttr = hasVertexColor ? attribute("color").xyz : vec3(1.0, 1.0, 1.0);
          const texAoF = srcMat.aoMap ? texture(srcMat.aoMap, uvCoord).r : float(1.0);
          const rawLivingCol = texRgb.mul(mix(vec3(1.0), vColAttr, float(0.24)));
          const isLamina = smoothstep(float(0.23), float(0.28), vBl);
          const isStemZone = float(1.0).sub(smoothstep(float(0.21), float(0.26), vBl));
          // Main shoots occupy U .04-.26 in the lower atlas strip. Leave the
          // sprout collar and the separate petiole and leaflet islands intact.
          const shoot = isStemZone.mul(smoothstep(0.27, 0.32, uvCoord.x).oneMinus())
            .mul(smoothstep(0.044, 0.064, vBl));
          const fresh = shoot.mul(lateSen.oneMinus());
          // Wrap the lengthwise grain around the UV seam. The rest position
          // only modulates the broad pigment patches between individual shoots.
          const angle = uvCoord.x.sub(0.04).mul(2 * Math.PI / 0.22);
          const axis = vec3(cos(angle), sin(angle), vBl);
          const pigment = TSL.mx_noise_float(TSL.positionGeometry.mul(vec3(160, 47, 160)));
          const fibre = TSL.mx_noise_float(axis.mul(vec3(5, 5, 94)));
          const grain = TSL.mx_noise_float(axis.mul(vec3(16, 16, 760)));
          const stipple = smoothstep(0.44, 0.75, grain);
          const lightSide = smoothstep(-0.7, 0.7, pigment.add(fibre.mul(0.42)));
          const green = mix(vec3(0.026, 0.074, 0.012), vec3(0.126, 0.211, 0.035), lightSide);
          const epidermis = mix(rawLivingCol, green, 0.42)
            .mul(fibre.mul(0.24).add(grain.mul(0.105)).add(1))
            .add(vec3(0.046, 0.041, 0.016).mul(stipple));
          const stemGroundedCol = mix(rawLivingCol, epidermis, fresh);
          if (srcMat.normalMap) {
            const normalTexel = texture(srcMat.normalMap, uvCoord).xyz;
            const slope = TSL.vec2(fibre.mul(0.064).add(grain.mul(0.025)), grain.mul(0.018));
            const skinNormal = normalTexel.add(vec3(slope.mul(fresh), 0));
            nodeMat.normalNode = TSL.normalMap(skinNormal, TSL.vec2(nodeMat.normalScale));
          }
          const adaxialPotato = stemGroundedCol.mul(vec3(0.98, 1.03, 0.94));
          // Linear-space natural slightly paler chlorophyll underside (`ZERO` sRGB-in-linear milky-white wash!)
          const abaxialBase = stemGroundedCol.mul(vec3(1.06, 1.12, 1.01));
          const abaxialVeinCol = stemGroundedCol.mul(vec3(1.18, 1.24, 1.08)).add(vec3(0.008, 0.015, 0.005));
          const abaxialPotato = mix(abaxialBase, abaxialVeinCol, clamp(float(1.0).sub(texAoF).mul(float(1.35)), float(0.0), float(0.42)));
          const livingCol = mix(stemGroundedCol, select(frontFacing, adaxialPotato, abaxialPotato), isLamina);
          // Subtle chlorophyll-matched micro-velvet at true silhouette rim ONLY (ZERO chalky white wash & ZERO swimming 3D noise!)
          const grazingRim = pow(clamp(float(1.0).sub(abs(normalView.z)), float(0.0), float(1.0)), float(3.2));
          const livingWithTrichomes = mix(livingCol, livingCol.mul(vec3(1.10, 1.12, 1.04)), grazingRim.mul(float(0.09)).mul(isLamina));

          // 100% UV-locked coordinates (`uvCoord`, `vBl`, `tierSeed`) -> ZERO texture sliding during bone growth or wind!
          const rbDiff = hasVertexColor ? vColAttr.x.sub(vColAttr.z) : float(0.02);
          const tierSeed = rbDiff.mul(float(37.0));
          const uvSurf24 = vec3(uvCoord.x.mul(float(15.0)).add(tierSeed), vBl.mul(float(15.0)), tierSeed.mul(float(0.5)));
          const uvSurf54 = vec3(uvCoord.x.mul(float(34.0)).add(tierSeed), vBl.mul(float(34.0)), tierSeed.add(float(2.3)));
          const uvStemFib = vec3(uvCoord.x.mul(float(88.0)), vBl.mul(float(14.0)), tierSeed);

          // Preserve crisp dark-umber 1st-4th order recessed veins (`texAoF` 0.54..0.84) & mottled necrotic parchment at BBCH 91-95!
          const veinRelief = smoothstep(float(0.56), float(0.86), texAoF);
          const veinReflMod = mix(float(0.68), float(1.08), veinRelief);
          const tierNorm = clamp(rbDiff.add(float(0.09)).div(float(0.18)), float(0.0), float(1.0));
          const upperReach = smoothstep(float(0.88), float(0.995), uRipeness);
          const senBand = mix(mix(float(0.04), float(0.58), upperReach), float(1.0), tierNorm);
          const patchN = fastNoise3D(uvSurf24).mul(float(0.5)).add(float(0.5));
          const edgeBurn = isLamina.mul(
            clamp(
              pow(abs(uvCoord.x.sub(float(0.5))).mul(float(2.05)), float(1.70))
                .add(smoothstep(float(0.70), float(0.98), vBl).mul(float(0.48))),
              float(0.0),
              float(1.0)
            )
          );
          const mulScore = clamp(
            lateSen.mul(senBand).mul(mix(float(0.78), float(1.16), patchN)).add(lateSen.mul(senBand).mul(edgeBurn).mul(float(0.36))),
            float(0.0),
            float(1.0)
          );
          const veinTrench = clamp(
            float(1.0).sub(smoothstep(float(0.54), float(0.84), texAoF))
              .add(float(1.0).sub(smoothstep(float(0.030), float(0.078), texRgb.y)).mul(float(0.75))),
            float(0.0),
            float(1.0)
          );
          const midribSpine = smoothstep(float(0.115), float(0.175), texRgb.y);
          const lesionHi = fastNoise3D(uvSurf54).mul(float(0.5)).add(float(0.5));
          const necroticBlotch = smoothstep(float(0.55), float(0.74), lesionHi.mul(float(0.65)).add(patchN.mul(float(0.35)))).mul(isLamina);
          const edgeCrisp = smoothstep(float(0.38), float(0.84), edgeBurn);
          let leafDryBase = mix(
            vec3(0.40, 0.27, 0.095),
            vec3(0.18, 0.105, 0.036),
            smoothstep(float(0.16), float(0.86), mulScore)
          );
          leafDryBase = mix(leafDryBase, vec3(0.075, 0.043, 0.016), veinTrench.mul(float(0.55)));
          leafDryBase = mix(leafDryBase, vec3(0.32, 0.21, 0.075), midribSpine.mul(float(0.42)));
          const leafCol = mix(
            leafDryBase,
            vec3(0.042, 0.020, 0.007),
            clamp(necroticBlotch.mul(float(0.76)).add(edgeCrisp.mul(float(0.82))), float(0.0), float(0.92))
          ).mul(veinReflMod);
          const fibMod = fastNoise3D(uvStemFib).mul(float(0.18)).add(float(1.0));
          const stemDryCol = vec3(0.245, 0.148, 0.052).mul(fibMod);
          const targetDryCol = mix(leafCol, stemDryCol, isStemZone);
          const senMix = smoothstep(float(0.14), float(0.44), mulScore).mul(float(0.98));
          sunflowerSenMix = senMix;
          baseCol = mix(livingWithTrichomes, targetDryCol, senMix);

          // Static vertex-AO + lamina gradient (`0` dynamic world-position AO drift during growth!)
          const crownAo = mix(float(0.78), float(1.0), clamp(vColAttr.y.mul(float(0.65)).add(smoothstep(float(0.18), float(0.85), vBl).mul(float(0.35))), float(0.0), float(1.0)));
          nodeMat.aoNode = texAoF.mul(crownAo);
        } else {
          const rootStolMask = smoothstep(float(0.295), float(0.310), vBl)
            .mul(float(1.0).sub(smoothstep(float(0.542), float(0.556), vBl)));
          const tuberMask = float(1.0).sub(smoothstep(float(0.285), float(0.300), vBl));
          const vColRaw = hasVertexColor ? attribute("color").xyz : vec3(1.0, 1.0, 1.0);
          const stolMask = rootStolMask.mul(float(1.0).sub(smoothstep(float(0.350), float(0.372), uvCoord.x)));
          const aoSub = mix(vec3(1.0), vColRaw, rootStolMask.mul(float(1.0).sub(stolMask.mul(float(0.78)))));
          const aoTubScalar = mix(float(1.0), vColRaw.y, tuberMask.mul(float(0.82)));
          const momDep = hasVertexColor
            ? smoothstep(float(0.46), float(0.94), uRipeness)
                .mul(smoothstep(float(0.03), float(0.07), vColRaw.z.sub(vColRaw.x)))
                .mul(tuberMask)
            : float(0.0);
          // The periderm atlas already carries the calibrated pigment. Preserve
          // the eye and cork color variation without warming it a second time.
          const skinChroma = vColRaw.div(max(vColRaw.y, float(0.15)));
          let rawOrgCol = texRgb.mul(aoSub).mul(aoTubScalar)
            .mul(mix(vec3(1.0), skinChroma, tuberMask.mul(float(0.45))));
          rawOrgCol = rawOrgCol.mul(mix(vec3(1.0), vec3(0.19, 0.13, 0.075), momDep));

          const sprMask = rootStolMask.mul(smoothstep(float(0.670), float(0.692), uvCoord.x));
          const sprCork = smoothstep(float(0.18), float(0.42), uRipeness).mul(sprMask).mul(float(0.94));
          rawOrgCol = mix(rawOrgCol, vec3(0.28, 0.21, 0.12), sprCork);

          const stolDry = smoothstep(float(0.82), float(0.99), uRipeness).mul(stolMask).mul(float(0.20));
          rawOrgCol = mix(rawOrgCol, vec3(0.56, 0.47, 0.33), stolDry);

          const corMask = smoothstep(float(0.545), float(0.560), vBl)
            .mul(float(1.0).sub(smoothstep(float(0.785), float(0.800), vBl)));
          const corAbsc = smoothstep(float(0.81), float(0.86), uRipeness).mul(corMask);
          const petalLiveMask = corMask
            .mul(float(1.0).sub(smoothstep(float(0.705), float(0.728), uvCoord.x)))
            .mul(float(1.0).sub(corAbsc));
          const antherLiveMask = corMask
            .mul(smoothstep(float(0.728), float(0.746), uvCoord.x))
            .mul(float(1.0).sub(smoothstep(float(0.912), float(0.928), uvCoord.x)))
            .mul(float(1.0).sub(corAbsc));
          const petalSideTint = select(frontFacing, vec3(1.015, 1.014, 1.008), vec3(0.965, 0.975, 0.915));
          const petalPapillaRim = pow(clamp(float(1.0).sub(abs(normalView.z)), float(0.0), float(1.0)), float(2.7));
          rawOrgCol = mix(
            rawOrgCol,
            clamp(rawOrgCol.mul(petalSideTint).add(vec3(0.048, 0.047, 0.042).mul(petalPapillaRim)), vec3(0.0), vec3(0.955)),
            petalLiveMask
          );
          // Vibrant golden-chrome Solanum pollen sacs (`ref_19` & `ref_19b` — bright sunlit egg-yolk yellow, ZERO olive cast!)
          rawOrgCol = mix(
            rawOrgCol,
            clamp(rawOrgCol.mul(vec3(1.16, 1.06, 0.72)).add(vec3(0.085, 0.048, 0.004)), vec3(0.0), vec3(0.96)),
            antherLiveMask
          );
          const calyxMask = smoothstep(float(0.795), float(0.810), vBl);
          const calyxDry = smoothstep(float(0.82), float(0.99), uRipeness).mul(calyxMask);
          rapeseedPodDryMix = max(calyxDry, max(stolDry, momDep));
          const colWithAbsc = mix(rawOrgCol, vec3(0.20, 0.22, 0.08), corAbsc);
          baseCol = mix(colWithAbsc, vec3(0.28, 0.19, 0.075), calyxDry);

          const texAoO = srcMat.aoMap ? texture(srcMat.aoMap, uvCoord).r : float(1.0);
          const hemiGround = mix(float(0.76), float(1.0), clamp(normalWorld.y.mul(float(0.5)).add(float(0.5)), float(0.0), float(1.0)));
          nodeMat.aoNode = texAoO.mul(mix(float(1.0), hemiGround, tuberMask));
        // Prevent SSAO / micro-AO from turning golden pollen crevices brownish-olive
        nodeMat.aoNode = mix(nodeMat.aoNode, float(0.98), antherLiveMask);
        }
      } else {
        const aoBlend = isBeetFoliage ? float(0.24) : float(0.82);
        const vColRaw = hasVertexColor ? attribute("color").xyz : vec3(1.0, 1.0, 1.0);
        const vColRgb = hasVertexColor ? mix(vec3(1.0), vColRaw, aoBlend) : vec3(1.0, 1.0, 1.0);
        const beetRaw = clamp(texRgb.mul(vColRgb).mul(float(1.34)), vec3(0.0), vec3(0.92));
        if (isBeetFoliage) {
          // Subtle BBCH 49 harvest outer-basal leaf margin olive-yellowing (`ref_14` stage 4 & `data/sugar_beet.json` phase_5)
          const radXz = length(vec3(positionWorld.x, float(0.0), positionWorld.z));
          const outerBasalMask = smoothstep(float(0.20), float(0.31), radXz)
            .mul(float(1.0).sub(smoothstep(float(0.05), float(0.15), positionWorld.y)))
            .mul(smoothstep(float(0.68), float(1.0), uOuterSenescence));
          const oliveHarvest = vec3(
            beetRaw.x.mul(float(1.65)).add(float(0.055)),
            beetRaw.y.mul(float(1.22)).add(float(0.038)),
            beetRaw.z.mul(float(0.55))
          );
          const cotylMask = hasVertexColor
            ? smoothstep(float(0.03), float(0.075), vColRaw.x.sub(vColRaw.z))
            : float(0.0);
          const cotylSen = smoothstep(float(0.25), float(0.44), uRipeness).mul(cotylMask);
          const beetHarvestCol = mix(beetRaw, clamp(oliveHarvest, vec3(0.0), vec3(0.88)), outerBasalMask.mul(float(0.58)));
          baseCol = mix(beetHarvestCol, vec3(0.48, 0.32, 0.042), cotylSen.mul(float(0.92)));
        } else {
          // Pure creamy-white juvenile radicle + fresh pale-green seedling hypocotyl (`ref_14` Stages 1-2 & `seed_ref_08` — ZERO seed-brown on early root!)
          const vBlTap = float(1.0).sub(uvCoord.y);
          const isRootUv = smoothstep(float(0.290), float(0.304), vBlTap);
          const juvIvoryFade = float(1.0).sub(smoothstep(float(0.36), float(0.74), uRipeness)).mul(isRootUv).mul(float(0.90));
          const juvSkinCol = mix(texRgb.mul(vColRgb), vec3(0.76, 0.72, 0.59), juvIvoryFade);
          const hypGreenBand = smoothstep(float(0.76), float(0.90), vBlTap);
          const hypGreenSprout = smoothstep(float(0.05), float(0.11), uRipeness)
            .mul(float(1.0).sub(smoothstep(float(0.26), float(0.46), uRipeness)))
            .mul(hypGreenBand)
            .mul(isRootUv);
          baseCol = mix(juvSkinCol, vec3(0.34, 0.55, 0.20), hypGreenSprout.mul(float(0.86)));
        }
      }
      baseRough = srcMat.roughnessMap
        ? texture(srcMat.roughnessMap, uvCoord).g.mul(float(nodeMat.roughness))
        : float(nodeMat.roughness);
      if (isSoyOrgan) {
        const seedMask = smoothstep(0.78, 0.793, uvCoord.y);
        const satin = smoothstep(0.15, 0.43, texRgb.r).mul(seedMask);
        const roughGrain = TSL.mx_noise_float(TSL.positionGeometry.mul(8400)).mul(0.065);
        baseRough = mix(baseRough, roughGrain.add(0.37), satin);
      }
      if (isPotatoFoliage) {
        baseRough = select(frontFacing, baseRough.mul(float(0.94)), min(float(0.95), baseRough.mul(float(1.14))));
      }
      if (isSunflowerFoliage || isRapeseedFoliage || isSoyFoliage || isPotatoFoliage) {
        baseRough = mix(baseRough, max(baseRough, float(0.91)), sunflowerSenMix);
      }
      if (isRapeseedOrgan || isSoyOrgan || isPotatoOrgan) {
        baseRough = mix(baseRough, max(baseRough, float(0.91)), rapeseedPodDryMix);
      }
      clearcoatVal = float(0.0);

      if (isSelfContainedFoliage) {
        const khrDiffTrans = srcMat.userData?.gltfExtensions?.KHR_materials_diffuse_transmission;
        const dtCol = khrDiffTrans?.diffuseTransmissionColorFactor;
        const scatterRgb = Array.isArray(dtCol)
          ? vec3(dtCol[0], dtCol[1], dtCol[2])
          : vec3(0.36, 0.71, 0.12);
        const effScatterCol = (isSunflowerFoliage || isRapeseedFoliage || isSoyFoliage || isPotatoFoliage)
          ? mix(scatterRgb, vec3(0.44, 0.24, 0.034), sunflowerSenMix)
          : scatterRgb;
        const toCam = normalize(cameraPosition.sub(positionWorld));
        const forwardScatter = pow(max(dot(toCam, uSunDir.negate()), float(0.0)), float(3.0));
        const orientNrm = select(frontFacing, normalWorld, normalWorld.negate());
        const thinTransmit = max(dot(orientNrm.negate(), uSunDir), float(0.0)).mul(float(0.62));
        const wrapWeight = (isSunflowerFoliage || isRapeseedFoliage || isSoyFoliage || isPotatoFoliage) ? float(0.03) : float(0.36);
        const wrapAmbient = baseCol.mul(wrapWeight);
        const soyBloomScatter = isSoyFoliage ? mix(float(1.0), float(0.52), smoothstep(float(0.55), float(0.70), uRipeness).mul(float(1.0).sub(smoothstep(float(0.79), float(0.90), uRipeness)))) : float(1.0);
        const scatterDamp = isSunflowerFoliage
          ? float(1.0).sub(sunflowerSenMix.mul(float(0.84)))
          : (isRapeseedFoliage || isSoyFoliage || isPotatoFoliage)
            ? float(1.0).sub(sunflowerSenMix.mul(float(0.45)))
            : float(1.0);
        nodeMat.emissiveNode = effScatterCol
          .mul(forwardScatter.add(thinTransmit).mul(uBacklightBoost).mul(scatterDamp).mul(soyBloomScatter))
          .add(wrapAmbient);
      } else if (isPotatoOrgan) {
        // UV-isolated Solanum corolla petal diffuse transmission (`petAlive === 0` on tubers, roots, stolons, anthers & calyx!)
        const vBlOrg = float(1.0).sub(uvCoord.y);
        const corZoneP = smoothstep(float(0.545), float(0.560), vBlOrg)
          .mul(float(1.0).sub(smoothstep(float(0.785), float(0.800), vBlOrg)));
        const corLiveGate = float(1.0).sub(smoothstep(float(0.81), float(0.86), uRipeness));
        const petAlive = corZoneP
          .mul(float(1.0).sub(smoothstep(float(0.705), float(0.728), uvCoord.x)))
          .mul(corLiveGate);
        const anthAlive = corZoneP
          .mul(smoothstep(float(0.728), float(0.746), uvCoord.x))
          .mul(float(1.0).sub(smoothstep(float(0.912), float(0.928), uvCoord.x)))
          .mul(corLiveGate);
        const vCorN = clamp(vBlOrg.sub(float(0.55)).div(float(0.24)), float(0.0), float(1.0));
        const toCamP = normalize(cameraPosition.sub(positionWorld));
        const fwdP = pow(max(dot(toCamP, uSunDir.negate()), float(0.0)), float(2.6));
        const orientNrmP = select(frontFacing, normalWorld, normalWorld.negate());
        const thinP = max(dot(orientNrmP.negate(), uSunDir), float(0.0)).mul(float(0.55));
        const petScatterCol = mix(vec3(0.68, 0.72, 0.42), vec3(0.88, 0.87, 0.82), smoothstep(float(0.12), float(0.45), vCorN));
        const petEmit = petScatterCol
          .mul(fwdP.add(thinP).mul(uBacklightBoost).mul(float(0.48)).add(float(0.042)))
          .mul(petAlive);
        const anthEmit = vec3(0.98, 0.68, 0.05)
          .mul(fwdP.mul(float(0.14)).add(float(0.115)))
          .mul(anthAlive);
        nodeMat.emissiveNode = petEmit.add(anthEmit);
      }
    } else {
      const isVineShoot = this.state.crop?.archetype === "vine_shoot";
      const isLeaf = tier === "outer" || tier === "mid" || tier === "heart";
      const isRoot = tier === "root";
      const isPod = tier === "pod";
      nodeMat = new THREE.MeshSSSNodeMaterial();
      this.disposableMaterials.add(nodeMat);

      nodeMat.name = srcMat.name;
      nodeMat.map = srcMat.map || null;
      nodeMat.normalMap = srcMat.normalMap || null;
      nodeMat.normalScale = srcMat.normalScale ? srcMat.normalScale.clone() : new THREE.Vector2(1, 1);
      nodeMat.roughnessMap = srcMat.roughnessMap || null;
      nodeMat.roughness = typeof srcMat.roughness === "number" ? srcMat.roughness : 0.85;
      nodeMat.metalness = 0.0;
      nodeMat.color = srcMat.color ? srcMat.color.clone() : new THREE.Color(0xffffff);
      nodeMat.side = srcMat.side;

      const uMatTint = uniform(nodeMat.color.clone());
      const uRoughMul = uniform(nodeMat.roughness);
      const uSenWeight = uniform(tier === "outer" ? 1.0 : 0.0);
      const uPodWeight = uniform(isPod && !isVineShoot ? 1.0 : 0.0);
      const uBackfaceBlend = uniform(isLeaf ? 1.0 : 0.0);
      const sssHex = isRoot
        ? 0xd9c296
        : tier === "nodule"
          ? 0xf27668
          : tier === "flower"
            ? 0xf0eaff
            : isPod
              ? isVineShoot
                ? 0x62ba34
                : 0x90c63a
              : tier === "stem"
                ? 0x5ca322
                : tier === "heart"
                  ? 0x6eb81e
                  : tier === "mid"
                    ? 0x3b9a14
                    : 0x4b8f12;
      const uSssTint = uniform(new THREE.Color(sssHex));
      const uSssAtten = uniform(
        tier === "flower" ? 0.16 : isLeaf ? 0.09 : isPod ? (isVineShoot ? 0.05 : 0.095) : tier === "nodule" ? 0.08 : 0.04
      );
      const uVelvetTint = uniform(
        new THREE.Color(
          tier === "flower"
            ? 0xf5f0ff
            : isPod
              ? isVineShoot
                ? 0x687da8
                : 0xe8dd99
              : tier === "nodule"
                ? 0xffb3a1
                : isRoot
                  ? 0xdccaa8
                  : 0xc8e898
        )
      );
      const uVelvetStrength = uniform(
        tier === "flower"
          ? 0.22
          : isPod
            ? isVineShoot
              ? 0.06
              : 0.14
            : isLeaf
              ? isVineShoot
                ? 0.05
                : 0.15
              : tier === "nodule"
                ? 0.16
                : tier === "stem"
                  ? 0.1
                  : 0.05
      );
      nodeMat.userData.uMatTint = uMatTint;
      nodeMat.userData.uRoughMul = uRoughMul;
      nodeMat.userData.uSssTint = uSssTint;

      const texRgb = srcMat.map ? texture(srcMat.map, uv()).rgb : vec3(1.0, 1.0, 1.0);
      const vColRgb = hasVertexColor ? vertexColor().rgb : vec3(1.0, 1.0, 1.0);
      baseCol = texRgb.mul(vColRgb).mul(uMatTint);
      baseRough = srcMat.roughnessMap ? texture(srcMat.roughnessMap, uv()).g.mul(uRoughMul) : uRoughMul;
      clearcoatVal = float(isLeaf ? 0.18 : isPod ? (isVineShoot ? 0.26 : 0.14) : 0.06);

      const rimOneMinus = clamp(float(1.0).sub(abs(normalView.z)), float(0.0), float(1.0));
      const velvetRim = rimOneMinus.mul(rimOneMinus).mul(rimOneMinus).mul(uVelvetStrength);

      if (isAboveGround) {
        nodeMat.clearcoat = isLeaf ? (isVineShoot ? 0.04 : 0.22) : isPod ? (isVineShoot ? 0.20 : 0.14) : 0.06;
        nodeMat.clearcoatRoughness = (isLeaf || isPod) && isVineShoot ? 0.56 : 0.36;
        nodeMat.sheen = tier === "flower" ? 0.18 : isPod ? (isVineShoot ? 0.14 : 0.12) : isVineShoot && isLeaf ? 0.04 : 0.1;
        nodeMat.sheenRoughness = 0.58;
        nodeMat.sheenColor = new THREE.Color(
          tier === "flower" ? 0xd9d2ff : isPod ? (isVineShoot ? 0x6d82b0 : 0xd8c87a) : 0x9bd258
        );

        const adaxialCol = baseCol.mul(isVineShoot ? vec3(0.86, 0.94, 0.82) : vec3(0.95, 0.99, 0.94));
        const abaxialCol = mix(baseCol.mul(float(1.12)), vec3(0.42, 0.56, 0.24), float(0.24));
        const leafCol = select(frontFacing, adaxialCol, abaxialCol);
        baseCol = mix(baseCol, leafCol, uBackfaceBlend);
        const leafRough = select(
          frontFacing,
          baseRough.mul(float(isVineShoot ? 1.24 : 0.86)),
          baseRough.mul(float(1.28))
        );
        baseRough = mix(baseRough, leafRough, uBackfaceBlend);
        const leafCoat = select(frontFacing, float(isVineShoot ? 0.04 : 0.22), float(0.03));
        clearcoatVal = mix(clearcoatVal, leafCoat, uBackfaceBlend);

        const edgeDist = abs(uv().x.sub(float(0.5))).mul(float(2.0));
        const tipDist = clamp(uv().y.sub(float(0.26)).div(float(0.74)), float(0.0), float(1.0));
        const orgRipenNoise = fastNoise3D(positionWorld.mul(float(16.0))).mul(float(0.2));
        const edgeCoord = edgeDist.mul(float(0.68)).add(tipDist.mul(float(0.5))).add(orgRipenNoise);
        const senActive = uOuterSenescence.mul(uSenWeight);
        const chlorosisMask = smoothstep(float(0.72), float(1.18), edgeCoord).mul(senActive);
        const crispBrownMask = smoothstep(float(0.96), float(1.28), edgeCoord)
          .mul(clamp(uOuterSenescence.sub(float(0.45)).div(float(0.55)), float(0.0), float(1.0)))
          .mul(uSenWeight);
        baseCol = mix(baseCol, vec3(0.78, 0.67, 0.16), chlorosisMask.mul(float(0.8)));
        baseCol = mix(baseCol, vec3(0.36, 0.24, 0.09), crispBrownMask.mul(float(0.85)));
        baseRough = mix(baseRough, float(0.86), crispBrownMask.mul(float(0.85)));
        clearcoatVal = clearcoatVal.mul(float(1.0).sub(chlorosisMask.mul(float(0.75))));

        const podSutureMask = smoothstep(
          float(0.58),
          float(1.15),
          edgeDist.mul(float(0.85)).add(tipDist.mul(float(0.45))).add(orgRipenNoise)
        )
          .mul(uPodPhase)
          .mul(uPodWeight);
        baseCol = mix(baseCol, vec3(0.72, 0.56, 0.24), podSutureMask.mul(float(0.48)));
        baseRough = mix(baseRough, float(0.78), podSutureMask.mul(float(0.55)));
        if (isPod && isVineShoot) {
          // Angle-independent epicuticular pruinose wax bloom ("пруин") on blue-black grapes — zero 360° color flip!
          const waxCloud = clamp(texRgb.b.sub(float(0.80)).mul(float(4.8)), float(0.0), float(1.0)).mul(uPodPhase);
          baseCol = mix(baseCol, vec3(0.088, 0.118, 0.228), waxCloud.mul(float(0.60)));
          baseCol = baseCol.add(vec3(0.016, 0.022, 0.056).mul(uPodPhase));
        }
        baseCol = baseCol.add(uVelvetTint.mul(velvetRim));

        const activeThickTex = isPod ? podThickTex : isLeaf ? leafThickTex : null;
        const thickSample = activeThickTex ? texture(activeThickTex, uv()).r : float(tier === "flower" ? 0.94 : 0.45);
        const podDryAtten = float(1.0).sub(uPodPhase.mul(uPodWeight).mul(float(0.62)));
        const sssSideBoost = select(frontFacing, float(1.0), float(1.18));
        nodeMat.thicknessColorNode = uSssTint
          .mul(thickSample)
          .mul(sssSideBoost)
          .mul(podDryAtten)
          .mul(float(1.0).sub(crispBrownMask.mul(float(0.82))));
        nodeMat.thicknessDistortionNode = float(isPod && isVineShoot ? 0.18 : 0.36);
        nodeMat.thicknessAmbientNode = float(0.0);
        nodeMat.thicknessAttenuationNode = uSssAtten;
        nodeMat.thicknessPowerNode = float(isPod && isVineShoot ? 3.8 : 3.1);
        nodeMat.thicknessScaleNode = float(isPod && isVineShoot ? 0.38 : 2.3);

        const radialDist = positionWorld.xz.length();
        const heightAboveCrown = clamp(positionWorld.y.add(float(0.02)).div(float(0.3)), float(0.0), float(1.0));
        const radialOpen = clamp(radialDist.div(float(0.2)), float(0.0), float(1.0));
        nodeMat.aoNode =
          isPod && isVineShoot
            ? float(0.90)
            : mix(
                float(0.62),
                float(1.0),
                clamp(heightAboveCrown.mul(float(0.6)).add(radialOpen.mul(float(0.56))), float(0.0), float(1.0))
              );
      } else if (isUnderground) {
        nodeMat.clearcoat = tier === "nodule" ? 0.1 : 0.06;
        nodeMat.clearcoatRoughness = tier === "nodule" ? 0.48 : 0.58;
        nodeMat.sheen = tier === "nodule" ? 0.12 : 0.05;
        nodeMat.sheenRoughness = 0.62;
        nodeMat.sheenColor = new THREE.Color(tier === "nodule" ? 0xf6b8a8 : 0xeaddc4);
        baseCol = baseCol.add(uVelvetTint.mul(velvetRim));

        const rThick = isRoot && rootThickTex ? texture(rootThickTex, uv()).r : float(0.62);
        nodeMat.thicknessColorNode = uSssTint.mul(rThick);
        nodeMat.thicknessDistortionNode = float(0.26);
        nodeMat.thicknessAmbientNode = float(0.0);
        nodeMat.thicknessAttenuationNode = uSssAtten;
        nodeMat.thicknessPowerNode = float(3.4);
        nodeMat.thicknessScaleNode = float(tier === "nodule" ? 1.65 : 1.15);
      }
    }

    // Wave 4 D-22: AgX chroma-calibrated diagnostic disease symptom overlays
    const targetMatch = (isWheatGrain || isSunflowerCapRoot || isRapeseedOrgan || isSoyOrgan || isPotatoOrgan)
      ? select(
          uSymptomTarget.equal(float(0.0)),
          float(1.0),
          select(
            uSymptomTarget.lessThan(float(1.5)),
            select(positionWorld.y.lessThan(float(0.03)), float(1.0), float(0.0)),
            select(positionWorld.y.greaterThan(float(-0.02)), float(1.0), float(0.0))
          )
        )
      : isUnderground
        ? select(uSymptomTarget.lessThan(float(1.5)), float(1.0), float(0.0))
        : select(uSymptomTarget.equal(float(0.0)).or(uSymptomTarget.greaterThan(float(1.5))), float(1.0), float(0.0));

    const evalSymptomColorRough = Fn(() => {
      const outCol = baseCol.toVar();
      const outRough = baseRough.toVar();

      If(
        uSymptomIntensity.greaterThan(float(0.005)).and(targetMatch.greaterThan(float(0.5))),
        () => {
          const distToFocus = distance(positionWorld, uSymptomCenter);
          const orgNoise = fastNoise3D(positionWorld.mul(float(28.0)));
          const warpedDist = distToFocus.add(orgNoise.mul(uSymptomRadius).mul(float(0.28)));
          const focusMask = float(1.0)
            .sub(smoothstep(uSymptomRadius.mul(float(0.24)), uSymptomRadius, warpedDist))
            .mul(uSymptomIntensity);

          If(uSymptomMode.lessThan(float(1.5)), () => {
            const crackN = fastNoise3D(positionWorld.mul(float(68.0)));
            const m1 = focusMask.mul(smoothstep(float(-0.42), float(0.38), crackN.add(float(0.32))));
            outCol.assign(mix(outCol, vec3(0.062, 0.033, 0.019), m1.mul(float(0.93))));
            outRough.assign(mix(outRough, float(0.95), m1));
          })
            .ElseIf(uSymptomMode.lessThan(float(2.5)), () => {
              const spotD = fastSpots3D(positionWorld.mul(float(22.0)));
              const spotCore = float(1.0).sub(smoothstep(float(0.1), float(0.16), spotD));
              const spotHalo = smoothstep(float(0.11), float(0.16), spotD).mul(
                float(1.0).sub(smoothstep(float(0.2), float(0.27), spotD))
              );
              const m2Core = focusMask.mul(spotCore);
              const m2Halo = focusMask.mul(spotHalo);
              outCol.assign(mix(outCol, vec3(0.44, 0.055, 0.095), m2Halo.mul(float(0.94))));
              outCol.assign(mix(outCol, vec3(0.57, 0.52, 0.45), m2Core.mul(float(0.9))));
              outRough.assign(mix(outRough, float(0.92), clamp(m2Core.add(m2Halo), float(0.0), float(1.0))));
            })
            .ElseIf(uSymptomMode.lessThan(float(3.5)), () => {
              const fineCell = float(1.0).sub(smoothstep(float(0.08), float(0.28), fastSpots3D(positionWorld.mul(float(92.0)))));
              const mPatch = smoothstep(float(-0.08), float(0.42), fastNoise3D(positionWorld.mul(float(76.0)))).mul(
                float(0.45).add(fineCell.mul(float(0.55)))
              );
              const upperBias = select(frontFacing, float(1.0), float(0.35));
              const m3 = focusMask.mul(mPatch).mul(upperBias);
              // PBR-safe matte dusty-oatmeal mycelium (never blinding #FFFFFF white glare!)
              outCol.assign(mix(outCol, vec3(0.24, 0.24, 0.20), m3.mul(float(0.48))));
              outRough.assign(mix(outRough, float(0.96), m3));
            })
            .ElseIf(uSymptomMode.lessThan(float(4.5)), () => {
              const ringW = sin(distToFocus.mul(float(105.0)).add(orgNoise.mul(float(4.5))))
                .mul(float(0.5))
                .add(float(0.5));
              const phCol = mix(vec3(0.095, 0.06, 0.036), vec3(0.44, 0.3, 0.16), ringW);
              outCol.assign(mix(outCol, phCol, focusMask.mul(float(0.92))));
              outRough.assign(mix(outRough, float(0.92), focusMask));
            })
            .Else(() => {
              const pestD = fastSpots3D(positionWorld.mul(float(17.0)));
              const pCen = float(1.0).sub(smoothstep(float(0.11), float(0.18), pestD));
              const pRim = smoothstep(float(0.14), float(0.19), pestD).mul(
                float(1.0).sub(smoothstep(float(0.22), float(0.29), pestD))
              );
              const m5C = focusMask.mul(pCen);
              const m5R = focusMask.mul(pRim);
              outCol.assign(mix(outCol, vec3(0.74, 0.71, 0.28), focusMask.mul(float(0.4))));
              outCol.assign(mix(outCol, vec3(0.34, 0.18, 0.07), m5R.mul(float(0.86))));
              outCol.assign(mix(outCol, vec3(0.8, 0.75, 0.44), m5C.mul(float(0.84))));
              outRough.assign(mix(outRough, float(0.86), clamp(m5C.add(m5R), float(0.0), float(1.0))));
            });
        }
      );

      return vec4(outCol.x, outCol.y, outCol.z, clamp(outRough, float(isWheatGrain ? 0.36 : 0.46), float(0.98)));
    })();

    const symRes = evalSymptomColorRough.toVar();
    const lesionMatteFactor = smoothstep(float(0.78), float(0.93), symRes.w).mul(uSymptomIntensity);

    if (nodeMat.thicknessColorNode) {
      nodeMat.thicknessColorNode = nodeMat.thicknessColorNode.mul(
        float(1.0).sub(lesionMatteFactor.mul(float(0.85)))
      );
    }

    nodeMat.colorNode = symRes.rgb;
    nodeMat.roughnessNode = symRes.w;
    if (!isWheat && !isBeetWebPbr) {
      nodeMat.clearcoatNode = clamp(clearcoatVal.mul(float(1.0).sub(lesionMatteFactor)), float(0.0), float(0.35));
    }
    return nodeMat;
  }

  async load3DModelForCurrentCrop() {
    const { THREE } = this;
    const crop = this.state.crop;
    if (!crop || !this.renderer || !this.scene) return;

    const cropId = crop.crop_id;
    const loadNonce = ++this.cropLoadNonce;
    this.isLoadingModel = true;
    try {
      if (this.scene && this.scene.environment) {
        this.scene.environmentIntensity = crop.archetype === "cereal_grass" ? 0.58 : crop.archetype === "tuber_crop" ? 0.72 : 0.9;
      }
    const texLoader = new THREE.TextureLoader();
    const loadLinearMap = async (relPath, fallbackRel = null) => {
      try {
        const tex = await texLoader.loadAsync(resolvePeriscopeUrl(relPath, this.options.assetBaseUrl));
        tex.flipY = false;
        tex.colorSpace = THREE.NoColorSpace;
        this.disposableTextures.add(tex);
        return tex;
      } catch {
        if (fallbackRel) return loadLinearMap(fallbackRel, null);
        return null;
      }
    };

    const usesLegacyThickMaps = !crop.self_contained_pbr;
    const leafThickRel =
      cropId === "sugar_beet" ? "assets/textures/leaf_thickness.png" : `assets/textures/${cropId}_leaf_thickness.png`;
    const rootThickRel =
      cropId === "sugar_beet" ? "assets/textures/root_thickness.png" : `assets/textures/${cropId}_root_thickness.png`;
    const podThickRel = cropId === "sugar_beet" ? null : `assets/textures/${cropId}_pod_thickness.png`;

    if (this.loadingBarFill) this.loadingBarFill.style.width = "22%";

    let expectedGlbBytes = 0;
    if (this.currentStatsUrl) {
      fetchWithRetry(this.currentStatsUrl, { retries: 2, timeoutMs: 6000, signal: this.abortCtrl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((stats) => {
          if (stats && !this.destroyed) {
            expectedGlbBytes = Number(crop.mobile?.bytes || stats.glb_bytes || 0);
            if (this.options.debug && this.statSize && this.statTris) {
              this.statSize.textContent = `GLB ${(expectedGlbBytes / 1024).toFixed(0)} КБ`;
              this.statTris.textContent = `${Number(stats.triangle_count || 0).toLocaleString("ru-RU")} треуг.`;
            }
          }
        })
        .catch(() => {});
    }

    let modelUrl = resolvePeriscopeUrl(crop.mobile?.url || crop.model_url, this.options.assetBaseUrl);
    const isEncryptedP3d = /\.p3d($|\?)/i.test(modelUrl);
    const loadGlbWithRetry = async () => {
      let lastErr = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        if (this.destroyed) throw new Error("Destroyed");
        try {
          const loader = new this.GLTFLoader();
          if (crop.meshopt_compressed || crop.mobile) {
            const { MeshoptDecoder } = await import("./vendor/meshoptimizer/meshopt_decoder.mjs");
            loader.setMeshoptDecoder(MeshoptDecoder);
          }
          if (isEncryptedP3d) {
            const fetchUrl =
              attempt === 0
                ? modelUrl
                : `${modelUrl}${modelUrl.includes("?") ? "&" : "?"}nocache=${Date.now()}_${attempt}`;
            const res = await fetch(fetchUrl, {
              signal: this.abortCtrl.signal,
              cache: attempt === 0 ? "no-cache" : "reload",
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const total = Number(res.headers.get("content-length")) || expectedGlbBytes;
            let encArrayBuf;
            if (res.body && typeof res.body.getReader === "function") {
              const reader = res.body.getReader();
              const chunks = [];
              let loaded = 0;
              while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                chunks.push(value);
                loaded += value.byteLength;
                if (total > 0 && this.loadingBarFill) {
                  const pct = 22 + Math.min(68, Math.round((loaded / total) * 68));
                  this.loadingBarFill.style.width = `${pct}%`;
                }
              }
              const merged = new Uint8Array(loaded);
              let off = 0;
              for (const ch of chunks) {
                merged.set(ch, off);
                off += ch.byteLength;
                ch.fill(0);
              }
              encArrayBuf = merged.buffer;
            } else {
              encArrayBuf = await res.arrayBuffer();
            }
            const plainBuf = await decryptProtectedP3dStream(encArrayBuf, modelUrl);
            const baseDir = modelUrl.slice(0, modelUrl.lastIndexOf("/") + 1);
            try {
              const model = await loader.parseAsync(plainBuf, baseDir);
              if (this.cropLoadNonce === loadNonce) this.canvas.dataset.quality = crop.mobile ? "mobile" : "full";
              return model;
            } finally {
              new Uint8Array(plainBuf).fill(0);
            }
          }
          return await loader.loadAsync(modelUrl, (xhr) => {
            const total = xhr.total || expectedGlbBytes;
            if (total > 0 && xhr.loaded > 0 && this.loadingBarFill) {
              const pct = 22 + Math.min(68, Math.round((xhr.loaded / total) * 68));
              this.loadingBarFill.style.width = `${pct}%`;
            }
          });
        } catch (err) {
          lastErr = err;
          if (this.destroyed || loadNonce !== this.cropLoadNonce) throw err;
          if (crop.mobile) {
            crop.mobile = null;
            modelUrl = resolvePeriscopeUrl(crop.model_url, this.options.assetBaseUrl);
            continue;
          }
          if (attempt + 1 < 3) {
            await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
          }
        }
      }
      throw lastErr;
    };

    const [[leafThickTex, rootThickTex, podThickTex], gltf, unripeMap] = await Promise.all([
      usesLegacyThickMaps
        ? Promise.all([
            loadLinearMap(leafThickRel, "assets/textures/leaf_thickness.png"),
            loadLinearMap(rootThickRel, "assets/textures/root_thickness.png"),
            podThickRel ? loadLinearMap(podThickRel, null) : Promise.resolve(null),
          ])
        : Promise.resolve([null, null, null]),
      loadGlbWithRetry(),
      crop.unripe_url ? loadLinearMap(crop.unripe_url) : null,
    ]);
    // Apply the lossless crop-specific tiles to the original WebP atlas.
    const extras = gltf.parser.json.asset.extras;
    const patch = cropId === "apple" ? extras?.barkPatch : (cropId === "rapeseed" || cropId === "soy") ? extras?.seedPatch : null;
    if (patch) {
      const atlas = await gltf.parser.getDependency("material", 0);
      const channels = [[atlas.normalMap], [atlas.roughnessMap, atlas.aoMap, atlas.metalnessMap], [atlas.map]];
      await Promise.all(patch.views.map(async (view, i) => {
        const bytes = await gltf.parser.getDependency("bufferView", view);
        const tile = await createImageBitmap(new Blob([bytes], {type:"image/webp"}), {colorSpaceConversion:"none"});
        try {
          const base = channels[i][0].image;
          const canvas = document.createElement("canvas");
          canvas.width = base.width;
          canvas.height = base.height;
          const ctx = canvas.getContext("2d", {alpha:false});
          ctx.drawImage(base, 0, 0);
          ctx.drawImage(tile, patch.left ?? 0, patch.top);
          for (const texture of new Set(channels[i])) {
            if (!texture) continue;
            texture.image = canvas;
            texture.needsUpdate = true;
          }
        } finally {
          tile.close();
        }
      }));
    }
    // The viewer selects the nearest phase. Fade inside BBCH 75 only
    // (frames 108..135, between the 96, 120 and 150 keyframes).
    let appleFill;
    if (cropId === "apple") {
      const { smoothstep, float } = this.TSL;
      const frame = this.tslUniforms.uRipeness.mul(crop.total_frames);
      appleFill = smoothstep(108, 117, frame).mul(float(1).sub(smoothstep(123, 135, frame)));
    }
    if (unripeMap) {
      unripeMap.colorSpace = THREE.SRGBColorSpace;
      this.plantTextures.add(unripeMap);
    }

    for (const lt of [leafThickTex, rootThickTex, podThickTex]) {
      if (lt) this.plantTextures.add(lt);
    }

    if (this.destroyed || !this.scene || this.renderTier === "fallback-2d" || this.cropLoadNonce !== loadNonce) {
      return;
    }

    this.activePalette = {
      outerFresh: new THREE.Color(crop.maturation_palette?.outer_fresh || "#edf5df"),
      outerMature: new THREE.Color(crop.maturation_palette?.outer_mature || "#d8be56"),
      midFresh: new THREE.Color(crop.maturation_palette?.mid_fresh || "#f5faef"),
      midMature: new THREE.Color(crop.maturation_palette?.mid_mature || "#dce8a8"),
      heartFresh: new THREE.Color(crop.maturation_palette?.heart_fresh || "#e2ffad"),
      heartMature: new THREE.Color(crop.maturation_palette?.heart_mature || "#cce87a"),
      podFresh: new THREE.Color(crop.maturation_palette?.pod_fresh || "#74b632"),
      podMature: new THREE.Color(crop.maturation_palette?.pod_mature || "#d6b562"),
      stemFresh: new THREE.Color("#e9f5d8"),
      stemMature: new THREE.Color("#cfc274"),
      rootEarly: new THREE.Color(crop.maturation_palette?.root_early || "#ffffff"),
      rootMature: new THREE.Color(crop.maturation_palette?.root_mature || "#f4ecd8"),
    };
    this.tmpColor = new THREE.Color();

    const upgradedMaterials = new Map();
    gltf.scene.traverse((obj) => {
      if (obj.isMesh) {
        if (obj.geometry) {
          this.disposableGeometries.add(obj.geometry);
          this.plantGeometries.add(obj.geometry);
        }
        if (obj.material) {
          const srcMats = Array.isArray(obj.material) ? obj.material : [obj.material];
          const hasVCol = Boolean(obj.geometry?.attributes?.color);
          obj.castShadow = true;
          obj.receiveShadow = true;
          // Prevent Three.js from frustum-culling bone-grown botanical SkinnedMeshes against tiny frame-0 seed bounds during macro zoom
          obj.frustumCulled = false;

          const nextMats = srcMats.map((srcMat) => {
            if (!srcMat) return srcMat;
            this.disposableMaterials.add(srcMat);
            this.plantMaterials.add(srcMat);
            for (const texKey of ["map", "normalMap", "roughnessMap", "metalnessMap", "emissiveMap", "aoMap"]) {
              if (srcMat[texKey]) {
                this.disposableTextures.add(srcMat[texKey]);
                this.plantTextures.add(srcMat[texKey]);
              }
            }
            let tier = "other";
            if (srcMat.name === "Wheat_Foliage_Web_PBR") tier = "wheat_foliage";
            else if (srcMat.name === "Wheat_Grain_Spike_Root_PBR") tier = "wheat_grain";
            else if (srcMat.name === "Foliage_Web_PBR") tier = "beet_foliage";
            else if (srcMat.name === "Taproot_Web_PBR") tier = "beet_taproot";
            else if (srcMat.name === "Mat_Sunflower_Foliage") tier = "sunflower_foliage";
            else if (srcMat.name === "Mat_Sunflower_Capitulum_Root") tier = "sunflower_cap_root";
            else if (srcMat.name === "Mat_Rapeseed_Foliage") tier = "rapeseed_foliage";
            else if (srcMat.name === "Mat_Rapeseed_Flower_Silique_Root") tier = "rapeseed_organ";
            else if (srcMat.name === "Mat_Soy_Foliage") tier = "soy_foliage";
            else if (srcMat.name === "Mat_Soy_Pod_Flower_Root") tier = "soy_organ";
            else if (srcMat.name === "Mat_Potato_Foliage") tier = "potato_foliage";
            else if (srcMat.name === "Mat_Potato_Tuber_Flower_Root") tier = "potato_organ";
            else if (srcMat.name === "Outer_Leaf_PBR") tier = "outer";
            else if (srcMat.name === "Mid_Leaf_PBR") tier = "mid";
            else if (srcMat.name === "Heart_Leaf_PBR") tier = "heart";
            else if (srcMat.name === "Stem_PBR") tier = "stem";
            else if (srcMat.name === "Pod_PBR") tier = "pod";
            else if (srcMat.name === "Flower_PBR") tier = "flower";
            else if (srcMat.name === "Taproot_PBR") tier = "root";
            else if (srcMat.name === "Nodule_PBR") tier = "nodule";

            if (cropId === "apple" && srcMat.name === "atlas" && srcMat.map && srcMat.normalMap) {
              if (upgradedMaterials.has(srcMat)) return upgradedMaterials.get(srcMat);
              const { uv, texture, normalMap, vec2, vec3, vec4, float, smoothstep, mix } = this.TSL;
              const physical = srcMat.isMeshPhysicalMaterial;
              const atlas = physical ? new THREE.MeshPhysicalNodeMaterial() : new THREE.MeshStandardNodeMaterial();
              const source = physical ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
              source.prototype.copy.call(atlas, srcMat);
              // glTF V runs downwards. Leave the bottom strip (petals and stalks) untouched.
              const st = uv();
              const detail = float(1).sub(smoothstep(0.932, 0.948, st.y));
              const wood = smoothstep(0.65, 0.66, st.y);
              const bias = detail.mul(mix(-0.65, -0.35, wood));
              const color = texture(srcMat.map, st).bias(bias);
              const soft = texture(srcMat.map, st).bias(1.35);
              const contrast = detail.mul(mix(0.38, 0.48, wood));
              atlas.forceSinglePass = true;
              const original = color.rgb.add(color.rgb.sub(soft.rgb).mul(contrast)).clamp(0, 1);
              // Only leaf blades occupy the top 65% of the atlas. Keep the
              // central vein and soften the yellow mottling on either side.
              const blade = appleFill.mul(wood.oneMinus());
              const cross = st.x.sub(0.5).mul(2);
              const midrib = smoothstep(0.002, 0.024, cross.abs()).oneMinus();
              const lamina = mix(vec3(0.035, 0.098, 0.014), color.rgb, 0.56)
                .mul(vec3(0.55, 0.78, 0.68)).mul(midrib.mul(0.26).add(0.92));
              atlas.colorNode = vec4(mix(original, lamina, blade), color.a);
              const strength = float(1).add(detail.mul(mix(0.55, 0.8, wood)));
              const relief = texture(srcMat.normalMap, st).bias(bias);
              // Bend the shading normal across the midrib without moving attachments.
              const fold = cross.mul(0.14).add(cross.mul(15).atan().mul(0.035));
              const folded = relief.xyz.add(vec3(fold.mul(blade), 0, 0));
              atlas.normalNode = normalMap(folded, vec2(srcMat.normalScale).mul(mix(strength, 1.08, blade)));
              upgradedMaterials.set(srcMat, atlas);
              this.plantMaterials.add(atlas);
              this.disposableMaterials.add(atlas);
              return atlas;
            }
            const appleFruit = cropId === "apple" && srcMat.name === "gala";
            if (appleFruit && unripeMap && srcMat.map) {
              const { texture, uv, vec3, vec4, mix, smoothstep } = this.TSL;
              const fruit = new THREE.MeshStandardNodeMaterial();
              const green = texture(unripeMap);
              const original = mix(green, texture(srcMat.map),
                smoothstep(117 / 150, 1, this.tslUniforms.uRipeness));
              // The blue channel separates pale lenticels from the green base.
              const pores = smoothstep(0.061, 0.19, texture(unripeMap, uv()).bias(-1.25).b);
              const skin = mix(vec3(0.19, 0.35, 0.034), green.rgb, 0.48)
                .mul(vec3(0.47, 0.81, 0.36)).add(vec3(0.4, 0.31, 0.12).mul(pores));
              // UV poles coincide with the dried calyx and the stem insert.
              const pole = uv().y.min(uv().y.oneMinus());
              const basin = smoothstep(0.012, 0.112, pole).mul(0.76).add(0.24);
              fruit.colorNode = mix(original, vec4(skin.mul(basin), green.a), appleFill);
              fruit.normalMap = srcMat.normalMap;
              fruit.roughnessMap = srcMat.roughnessMap;
              fruit.roughness = 0.95;
              if (srcMat.roughnessMap) {
                const rough = texture(srcMat.roughnessMap).g;
                fruit.roughnessNode = rough.mul(mix(0.95, pores.mul(0.16).add(0.73), appleFill));
              }
              fruit.aoMap = srcMat.aoMap;
              this.plantMaterials.add(fruit);
              this.disposableMaterials.add(fruit);
              return fruit;
            }
            let nodeMat = upgradedMaterials.get(srcMat);
            if (!nodeMat) {
              nodeMat = this.upgradeToPhotorealNodeMaterial(
                srcMat,
                tier,
                leafThickTex,
                rootThickTex,
                podThickTex,
                hasVCol
              );
              if (nodeMat && nodeMat !== srcMat) {
                this.plantMaterials.add(nodeMat);
              }
              upgradedMaterials.set(srcMat, nodeMat);
              if (tier !== "other") {
                this.matHandles[tier] = nodeMat;
              }
            }
            return nodeMat;
          });
          obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];
        }
      }
    });

    this.plantRoot = gltf.scene;
    this.livingMotionTime = 0;
    this.scene.add(gltf.scene);

    this.mixer = new THREE.AnimationMixer(gltf.scene);
    if (cropId === "soy") {
      // Shed both valves before F18. Rejoin the original keys inside the stem.
      const growth = gltf.animations.find(clip => clip.name === "Growth");
      for (const track of growth?.tracks || []) {
        if (!/^DEF_growth_seed_[LR]\.scale$/.test(track.name)) continue;
        for (let i = 0; i < track.times.length; i++) {
          const frame = track.times[i] * crop.fps;
          if (frame >= 27) break;
          if (frame <= 9) continue;
          const shed = THREE.MathUtils.smoothstep(frame, 9, 17) *
            (1 - THREE.MathUtils.smoothstep(frame, 23, 27));
          for (let k = 3 * i; k < 3 * i + 3; k++) {
            track.values[k] = THREE.MathUtils.lerp(track.values[k], 0.002, shed);
          }
        }
      }
    }
    if (this.state.crop?.crop_id === "rapeseed") {
      // Preserve the baked hinge angles and open the two lips around the expanding collar.
      const tracks = gltf.animations.find(c => /growth/i.test(c.name))?.tracks || [];
      const track = name => tracks.find(t => t.name === name);
      const left = track("DEF_growth_seed_L.position");
      const right = track("DEF_growth_seed_R.position");
      const collar = track("DEF_growth_root_collar.scale");
      if (left && right && collar && [left, right, collar].every(t => t.times.length === 150)
          && Math.abs(left.values[54] + right.values[54] + 0.0116) < 0.00001) {
        // Rest-pose socket corrections measured against the deformed stem.
        // One-based growth keys, parent-local glTF XYZ in micrometres.
        const sockets = [
          ["DEF_growth_cauline_0", 49, [-1153, -327, 648, -645, -359, 1125, -639, -357, 1112, -637, -355, 1105, -633, -352, 1103, -640, -351, 1117, -665, -350, 1151, -687, -345, 1188, -690, -331, 1211, -1205, -281, 740, -1241, -272, 792, -1246, -252, 813, -1247, -231, 822, -1246, -211, 826, -1230, -190, 812, -1203, -168, 784, -658, -184, 1262, -620, -166, 1216, -590, -150, 1158, -557, -135, 1094, -521, -122, 1024, -482, -110, 946, -440, -99, 863, -786, -59, 381, -707, -53, 343, -629, -48, 305, -551, -42, 267, -470, -37, 227, -385, -31, 186, -296, -25, 143]],
          ["DEF_growth_cauline_6", 78, [680, -220, 1963, 637, -205, 1936, 622, -192, 1895, 576, 44, 1845, 549, 49, 1762, 535, 48, 1717, 534, 48, 1713, 527, 47, 1691, 498, 45, 1597, 682, -18, 1448, 668, -11, 1420, 643, -232, 1322, 605, -178, 1241, 1136, -20, 597, 1051, -16, 545, 960, -17, 498, 879, -17, 456]],
          ["DEF_growth_cauline_7", 78, [-1951, -637, 634, -2412, -897, -224, -3058, -1283, -410, -3939, -1741, 63, -4933, -2534, -975, -5102, -2633, -1073, -5179, -2683, -1143, -5186, -2692, -1177, -5197, -2705, -1214, -3198, -1238, -131, -1949, -576, -729, -1206, -277, -450, -662, -115, -352, -181, -23, -391, -119, -2, -378, -119, -2, -376, -115, -2, -366]],
          ["DEF_growth_rosette_0", 132, [0, 0, 0, 3, 0, 17, 12, 0, 64, 25, 0, 136, 42, 0, 228, 61, 0, 335, 83, 0, 453, 105, 0, 575, 127, 0, 697, 149, 0, 815, 168, 0, 922, 185, 0, 1014, 198, 0, 1086, 207, 0, 1133, 210, 0, 1150, 210, 0, 1150, 210, 0, 1150, 210, 0, 1150, 210, 0, 1150]],
          ["DEF_growth_rosette_1", 132, [0, 0, 0, -3, 0, -17, -12, 0, -64, -25, 0, -136, -42, 0, -228, -61, 0, -335, -83, 0, -453, -105, 0, -575, -127, 0, -697, -149, 0, -815, -168, 0, -922, -185, 0, -1014, -198, 0, -1086, -207, 0, -1133, -210, 0, -1150, -210, 0, -1150, -210, 0, -1150, -210, 0, -1150, -210, 0, -1150]],
        ];
        for (const [bone, firstFrame, samples] of sockets) {
          const translation = track(bone + ".position");
          if (translation?.times.length !== 150) continue;
          const start = (firstFrame - 1) * 3;
          for (let k = 0; k < samples.length; k++) {
            translation.values[start + k] += samples[k] * 1e-6;
          }
          // Ease out over four keys when the growing stem takes over.
          if (start + samples.length < translation.values.length) {
            for (let j = 1; j < 4; j++) {
              const t = j / 4;
              for (let axis = 0; axis < 3; axis++) {
                const end = samples.length - 3 + axis;
                translation.values[start + end + 3 * j] += samples[end] * 1e-6 * (1 - t * t * (3 - 2 * t));
              }
            }
          }
        }
        // Tuck the free corners of the first leaf sheath into the stem, including both UV seams.
        const foliage = gltf.scene.getObjectByName("Rapeseed_Foliage");
        const attrs = foliage?.geometry?.attributes;
        if (attrs?.position.count === 29188 && !foliage.geometry.userData.sheathSeated) {
          const { position, uv, skinIndex } = attrs;
          const joint = foliage.skeleton.bones.findIndex(b => b.name === "DEF_growth_cauline_0");
          const origin = gltf.scene.getObjectByName("DEF_growth_cauline_0");
          if (joint >= 0 && origin) {
            gltf.scene.updateMatrixWorld(true);
            const axis = foliage.worldToLocal(origin.getWorldPosition(new THREE.Vector3()));
            for (let i = 0; i < position.count; i++) {
              if (skinIndex.getX(i) !== joint || uv.getY(i) < 0.87) continue;
              const edge = THREE.MathUtils.smoothstep(axis.y - position.getY(i), 0.0025, 0.0053);
              position.setX(i, THREE.MathUtils.lerp(position.getX(i), axis.x, 0.65 * edge));
              position.setZ(i, THREE.MathUtils.lerp(position.getZ(i), axis.z, 0.65 * edge));
            }
            position.needsUpdate = true;
            foliage.geometry.userData.sheathSeated = true;
          }
        }
        // The last full-weight stem ring and both buds share the same wind parent.
        // Its rest centre relative to stem_2 follows the uniform animated stem scale.
        const stemPos = track("DEF_growth_stem_2.position");
        const stemScale = track("DEF_growth_stem_2.scale");
        const ringOffset = [0.000643924, 0.333846189, 0.019755798];
        for (const id of [6, 7]) {
          const bud = track("DEF_growth_cauline_" + id + ".position");
          const size = track("DEF_growth_cauline_" + id + ".scale");
          if (![stemPos, stemScale, bud, size].every(t => t?.values.length === 450)) continue;
          for (let k = 0; k < size.values.length && size.values[k] <= 0.00201; k += 3) {
            for (let axis = 0; axis < 3; axis++) {
              bud.values[k + axis] = stemPos.values[k + axis] + ringOffset[axis] * stemScale.values[k];
            }
          }
        }
        // Seat the seven-sided lateral bases inside the taproot, sharing the
        // skin weights of their parent sections. The eighth vertex is a UV seam.
        const roots = gltf.scene.getObjectByName("Rapeseed_Seed_And_Roots");
        const geo = roots?.geometry;
        if (geo?.attributes.position.count === 2837 && geo.index?.count === 14202) {
          const { position, skinIndex, skinWeight } = geo.attributes;
          // Subdivide only the free spans. Each root keeps its original socket and tip cap.
          const source = geo.index.array;
          const rootStart = source.length - 18 * 357;
          const indices = Array.from(source.subarray(0, rootStart));
          const expanded = {};
          for (const [name, attr] of Object.entries(geo.attributes)) {
            const array = new attr.array.constructor((position.count + 18 * 7 * 8) * attr.itemSize);
            expanded[name] = new THREE.BufferAttribute(array, attr.itemSize, attr.normalized);
          }
          let nextVertex = position.count;
          const tapSections = [1, 2, 2, 4, 4, 7, 7, 9, 10, 11, 13, 14, 16, 17, 19, 20, 22, 23];
          const point = i => new THREE.Vector3().fromBufferAttribute(position, i);
          for (const [k, section] of tapSections.entries()) {
            const base = 1397 + k * 80;
            if (roots.skeleton.bones[skinIndex.getX(base)].name !== "DEF_growth_latroot_" + k) {
              indices.push(...source.subarray(rootStart + k * 357, rootStart + (k + 1) * 357));
              continue;
            }
            const ring = 802 + section * 17;
            const center = new THREE.Vector3(), origin = new THREE.Vector3();
            for (let j = 1; j <= 16; j++) center.add(point(ring + j));
            for (let j = 1; j <= 7; j++) origin.add(point(base + j));
            center.divideScalar(16);
            origin.divideScalar(7);
            const socket = center.clone().lerp(origin, 0.22);
            for (let j = base; j < base + 8; j++) {
              const v = point(j).sub(origin).multiplyScalar(0.65).add(socket);
              position.setXYZ(j, v.x, v.y, v.z);
              skinIndex.copyAt(j, skinIndex, ring);
              skinWeight.copyAt(j, skinWeight, ring);
            }
            const start = rootStart + k * 357;
            const path = [socket];
            for (let row = 1; row < 8; row++) {
              const c = new THREE.Vector3();
              for (let j = 1; j <= 7; j++) c.add(point(base + row * 8 + j));
              path.push(c.divideScalar(7));
            }
            path.push(point(base + 79));
            const relaxed = path.map((p, i) => i === 0 || i === 8 ? p :
              p.clone().lerp(path[i - 1].clone().lerp(path[i + 1], 0.5), 0.56));
            const curve = new THREE.CatmullRomCurve3(relaxed, false, "centripetal");
            // Redistribute sharp turns across adjacent samples, respecting unequal segment lengths.
            let samples = [socket];
            for (let j = 2; j <= 16; j++) samples.push(curve.getPoint(j / 16));
            for (let pass = 0; pass < 10; pass++) {
              samples = samples.map((p, i) => {
                if (i === 0 || i === samples.length - 1) return p;
                const prev = samples[i - 1], next = samples[i + 1];
                const a = p.distanceTo(prev), b = p.distanceTo(next);
                const chord = prev.clone().lerp(next, a / Math.max(1e-8, a + b));
                return p.clone().lerp(chord, 0.48);
              });
            }
            for (let row = 1; row < 8; row++) {
              // Rotate each cross section and its shading frame together with the new tangent.
              const oldAxis = path[row + 1].clone().sub(row === 1 ? origin : path[row - 1]).normalize();
              const newAxis = samples[2 * row].clone().sub(samples[2 * row - 2]).normalize();
              const turn = new THREE.Quaternion().setFromUnitVectors(oldAxis, newAxis);
              for (let j = base + row * 8; j < base + row * 8 + 8; j++) {
                const v = point(j).sub(path[row]).applyQuaternion(turn).add(samples[row * 2 - 1]);
                for (const attr of [geo.attributes.normal, geo.attributes.tangent]) {
                  const dir = new THREE.Vector3().fromBufferAttribute(attr, j).applyQuaternion(turn);
                  attr.setXYZ(j, dir.x, dir.y, dir.z);
                }
                position.setXYZ(j, v.x, v.y, v.z);
              }
            }
            indices.push(...source.subarray(start, start + 42));
            for (let row = 1; row < 8; row++) {
              const offset = samples[row * 2].clone()
                .sub(samples[row * 2 - 1].clone().lerp(samples[row * 2 + 1], 0.5));
              const middle = new Map();
              const midpoint = (u, v) => {
                if (middle.has(u)) return middle.get(u);
                const m = nextVertex++;
                middle.set(u, m);
                for (const [name, attr] of Object.entries(geo.attributes)) {
                  const target = expanded[name], size = attr.itemSize;
                  for (let axis = 0; axis < size; axis++) {
                    const x = attr.array[u * size + axis], y = attr.array[v * size + axis];
                    target.array[m * size + axis] = name.startsWith("skin") || (name === "tangent" && axis === 3)
                      ? x : (x + y) * 0.5;
                  }
                }
                const p = point(u).lerp(point(v), 0.5).add(offset);
                expanded.position.setXYZ(m, p.x, p.y, p.z);
                return m;
              };
              for (let face = 0; face < 7; face++) {
                const i = start + row * 42 + face * 6;
                const a = source[i], b = source[i+1], c = source[i+2], d = source[i+5];
                const ab = midpoint(a,d), bc = midpoint(b,c);
                indices.push(a,b,bc, a,bc,ab, ab,bc,c, ab,c,d);
              }
            }
            indices.push(...source.subarray(start + 336, start + 357));
            for (let j = 2; j < 7; j++) indices.push(base, base + j + 1, base + j);
          }
          geo.setIndex(indices);
          for (const [name, attr] of Object.entries(expanded)) {
            attr.array.set(geo.attributes[name].array);
            geo.setAttribute(name, attr);
          }
        }
        // Keep the seed in its authored orientation throughout germination.
        // The coat splits underground and is shed before the BBCH 09 key.
        // Clone the shared glTF scale accessor before editing either valve.
        const coats = ["L", "R"].map(side => track("DEF_growth_seed_" + side + ".scale"));
        const emergence = this.state.crop.phases[1].time_sec;
        for (const coat of coats) {
          if (!coat || coat.values.length !== left.values.length) continue;
          coat.values = coat.values.slice();
          for (let k = 0; k < coat.times.length; k++) {
            const shed = THREE.MathUtils.smoothstep(coat.times[k] / emergence, 0.42, 0.94);
            const size = THREE.MathUtils.lerp(coat.values[k * 3], 0.001, shed);
            coat.values.fill(size, k * 3, k * 3 + 3);
          }
        }
        for (let i = 0; i < left.values.length; i += 3) {
          const hinge = (left.values[i] - right.values[i]) * 0.5;
          const radius = 0.00975 * collar.values[i];
          const gap = 0.00125 * THREE.MathUtils.smoothstep(radius, 0.00002, 0.0018);
          const shed = THREE.MathUtils.smoothstep(left.times[i / 3] / emergence, 0.42, 0.94);
          const opening = THREE.MathUtils.smoothstep(left.times[i / 3], 0.05, 0.19);
          const reach = hinge + opening * (radius + gap) + shed * 0.002;
          left.values[i + 1] -= shed * 0.003;
          right.values[i + 1] -= shed * 0.004;
          left.values[i] = reach;
          right.values[i] = -left.values[i];
          left.values[i + 2] = 0;
          right.values[i + 2] = -left.values[i + 2];
        }
      }
    }
    const windClips = gltf.animations.filter((clip) => /wind|sway/i.test(clip.name || ""));
    const growthClips = gltf.animations.filter((clip) => !windClips.includes(clip));
    const targetGrowthClips = growthClips.length > 0 ? growthClips : gltf.animations;

    this.growthActions = targetGrowthClips.map((clip) => {
      const action = this.mixer.clipAction(clip);
      action.setLoop(THREE.LoopOnce);
      action.clampWhenFinished = true;
      action.enabled = true;
      action.setEffectiveWeight(1.0);
      action.play();
      action.paused = true;
      action.time = this.state.targetTime;
      return action;
    });
    // The upper wind pivot sits at adult height, well above the young shoot.
    // Keep it quiet until elongation. All joints retain their authored rotations.
    let activeWind = cropId === "apple" ? [] : windClips;
    if (cropId === "potato") {
      activeWind = windClips.flatMap(clip => {
        const groups = { base: [], upper: [], leaf: [] };
        for (const track of clip.tracks) {
          const part = track.name.includes("wind_leaf_") ? "leaf" :
            track.name.includes("_upper.") ? "upper" : "base";
          groups[part].push(track);
        }
        return Object.entries(groups).filter(([, tracks]) => tracks.length)
          .map(([part, tracks]) => new THREE.AnimationClip(part, clip.duration, tracks));
      });
    }
    this.windActions = activeWind.map((clip) => {
      const action = this.mixer.clipAction(clip);
      action.setLoop(THREE.LoopRepeat, Infinity);
      action.enabled = true;
      action.setEffectiveWeight(cropId === "potato" ? 0 : 0.85);
      action.play();
      action.paused = false;
      action.time = 0;
      return action;
    });
    this.actions = this.growthActions;
    if (cropId === "potato") this.preparePotatoShoots();
    this.state.currentTime = this.state.targetTime;
    this.mixer.update(0);

    // Precompute exact zero-clipping stage camera table from live deformed bounds
    this.computePhaseCameraTable();
    if (this.phaseCameraTable.length > 0) {
      this.startPhaseCameraTransition(this.state.activePhaseIndex, { instant: true, zoomReveal: false });
    } else if (this.camera && this.controls) {
      this.camera.position.set(...this.cameraPresets.overview.pos);
      this.controls.target.set(...this.cameraPresets.overview.target);
      this.controls.update();
    }

    // Wave 1 D-10: Only run fallback Box3 sampling if passport JSON lacked precomputed extent_profile!
    if (!this.plantExtentProfile || this.plantExtentProfile.length === 0) {
      this.samplePlantExtentsFallback();
    }

    this.updateMaturationMaterials(Math.max(0, Math.min(1, this.state.currentTime / this.state.durationSec)));
    this.updateBackdropSoilHorizon();
    this.updateDynamicRingRadius(0, true);
    this.updateHotspotPositions();

    if (this.loadingBarFill) this.loadingBarFill.style.width = "95%";
    if (typeof this.renderer.compileAsync === "function") {
      try {
        await this.renderer.compileAsync(this.scene, this.camera);
      } catch {
        // fallback to synchronous first render
      }
    }
    if (this.destroyed || !this.scene || !this.renderer || this.renderTier === "fallback-2d" || this.cropLoadNonce !== loadNonce) {
      return;
    }

    this.drawPlantScene();
    if (this.useMobile && this.renderTier === "webgl2") {
      // compileAsync does not cover every first-draw driver operation.
      await this.waitForFirstDraw(loadNonce);
      if (this.destroyed || this.cropLoadNonce !== loadNonce || !this.renderer || this.renderTier === "fallback-2d") return;
    }
    this.framesRendered += 1;
    this.watchdogFrames = 0;
    this.watchdogElapsedSec = 0;
    this.modelLoadedAtMs = typeof performance !== "undefined" ? performance.now() : 0;

    if (this.loadingBarFill) this.loadingBarFill.style.width = "100%";
    if (this.canvas) {
      this.canvas.classList.remove("is-fallback-2d");
      this.canvas.classList.add("is-ready");
    }
    // Seamless 180ms crossfade from pixel-aligned 2D poster to live 3D WebGPU/WebGL2!
    if (this.fallbackImg) {
      this.fallbackImg.classList.add("is-hidden-by-3d");
    }
    this.appEl.classList.remove("is-mode-2d");
    if (this.loadingOverlay) {
      this.loadingOverlay.classList.add("is-done");
      this.loadingOverlay.hidden = true;
    }
    this.requestRender();
    } finally {
      if (this.cropLoadNonce === loadNonce) {
        this.isLoadingModel = false;
      }
    }
  }

  computeLivePlantBounds(root, onlySeed = false) {
    const { THREE } = this;
    root.updateMatrixWorld(true);
    const fullBox = new THREE.Box3();
    const filteredBox = new THREE.Box3();
    const tmpBox = new THREE.Box3();
    const tmpSize = new THREE.Vector3();
    let hasFull = false;
    let hasFiltered = false;

    root.traverse((n) => {
      if (!n.isMesh || !n.visible || !n.geometry) return;
      if (onlySeed && !/seed|grain|caryopsis/i.test(n.name || "")) return;

      let got = false;
      if (n.isSkinnedMesh && typeof n.computeBoundingBox === "function") {
        n.skeleton?.update?.();
        n.computeBoundingBox();
        if (n.boundingBox && !n.boundingBox.isEmpty()) {
          tmpBox.copy(n.boundingBox).applyMatrix4(n.matrixWorld);
          got = true;
        }
      }
      if (!got) {
        if (typeof n.computeBoundingBox === "function") {
          n.computeBoundingBox();
          if (n.boundingBox && !n.boundingBox.isEmpty()) {
            tmpBox.copy(n.boundingBox).applyMatrix4(n.matrixWorld);
            got = true;
          }
        }
        if (!got) {
          n.geometry.computeBoundingBox();
          if (n.geometry.boundingBox && !n.geometry.boundingBox.isEmpty()) {
            tmpBox.copy(n.geometry.boundingBox).applyMatrix4(n.matrixWorld);
            got = true;
          }
        }
      }
      if (!got) return;

      fullBox.union(tmpBox);
      hasFull = true;
      tmpBox.getSize(tmpSize);
      // Exclude placeholder organs collapsed at scale ~0.001 so they don't pull the camera away from the seed
      if (tmpSize.length() >= 0.0014) {
        filteredBox.union(tmpBox);
        hasFiltered = true;
      }
    });

    if (hasFiltered) return filteredBox;
    if (hasFull) return fullBox;
    return new THREE.Box3().setFromObject(root);
  }

  createPhaseFraming() {
    const { w, h, topSafe, botSafe, isMobile, dotR, minRPhase, maxRPhase } = this.stageGeo;
    const viewDir = getNormalizedViewDir(this.state.crop.archetype);
    const rxRaw = viewDir[2];
    const rzRaw = -viewDir[0];
    const rLen = Math.hypot(rxRaw, rzRaw) || 1;
    const R = [rxRaw / rLen, 0, rzRaw / rLen];
    const U = [
      viewDir[1] * R[2] - viewDir[2] * R[1],
      viewDir[2] * R[0] - viewDir[0] * R[2],
      viewDir[0] * R[1] - viewDir[1] * R[0],
    ];

    const aspect = Math.max(0.45, w / Math.max(1, h));
    const tanHalfY = TAN_HALF_FOV;
    const tanHalfX = tanHalfY * aspect;
    const availH = Math.max(120, botSafe - topSafe);
    const cyStage = topSafe + availH * 0.5;
    const shiftScreenY = (cyStage - h * 0.5) / Math.max(1, h * 0.5);

    // Monumental hero framing: reticle halo wraps around the plant rather than shrinking it into a cage
    const dotClearPad = isMobile ? dotR + 10 : dotR + 16;
    const arcBandY = maxRPhase * Math.sin((32 * Math.PI) / 180) + dotClearPad;
    const maxHalfPxY = Math.max(82, availH * 0.5 * 0.955);
    const maxHalfPxX = Math.max(82, w * 0.5 * (isMobile ? 0.88 : 0.85));

    const solvePoseForPointSubset = (pts4, fillBoost = 1.0, isotropic = false) => {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (let k = 0; k < pts4.length; k += 4) {
        const px = pts4[k];
        const py = pts4[k + 1];
        const pz = pts4[k + 2];
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
        if (pz < minZ) minZ = pz;
        if (pz > maxZ) maxZ = pz;
      }
      let cxC = (minX + maxX) * 0.5;
      let cyC = (minY + maxY) * 0.5;
      const czC = (minZ + maxZ) * 0.5;

      const halfSpanX = Math.max(0.002, (maxX - minX) * 0.5);
      const halfSpanY = Math.max(0.002, (maxY - minY) * 0.5);
      const halfSpanZ = Math.max(0.001, (maxZ - minZ) * 0.5);
      const isoHalfPx = Math.min(maxHalfPxX, maxHalfPxY);
      const effHalfPxY = (isotropic ? isoHalfPx : maxHalfPxY) * fillBoost;
      const effHalfPxX = (isotropic ? isoHalfPx : maxHalfPxX) * fillBoost;
      let dist = Math.max(
        0.016,
        halfSpanZ + halfSpanX / Math.max(0.05, tanHalfX * (effHalfPxX / Math.max(1, w * 0.5))),
        halfSpanZ + halfSpanY / Math.max(0.05, tanHalfY * (effHalfPxY / Math.max(1, h * 0.5)))
      );

      for (let iter = 0; iter < 4; iter++) {
        const tgtCamYIter = cyC + dist * tanHalfY * shiftScreenY;
        let minSx = Infinity;
        let maxSx = -Infinity;
        let minSy = Infinity;
        let maxSy = -Infinity;
        for (let k = 0; k < pts4.length; k += 4) {
          const zCam = Math.max(1e-4, dist - (pts4[k + 2] - czC));
          const sx = ((pts4[k] - cxC) / (zCam * tanHalfX)) * (w * 0.5);
          const sy = ((pts4[k + 1] - tgtCamYIter) / (zCam * tanHalfY)) * (h * 0.5) + shiftScreenY * (h * 0.5);
          if (sx < minSx) minSx = sx;
          if (sx > maxSx) maxSx = sx;
          if (sy < minSy) minSy = sy;
          if (sy > maxSy) maxSy = sy;
        }
        if (Number.isFinite(minSx) && Number.isFinite(maxSx)) {
          cxC += (((minSx + maxSx) * 0.5) / Math.max(1, w * 0.5)) * dist * tanHalfX;
          cyC += (((minSy + maxSy) * 0.5) / Math.max(1, h * 0.5)) * dist * tanHalfY;
        }

        const tgtCamYFit = cyC + dist * tanHalfY * shiftScreenY;
        let maxRatio = 0.01;
        for (let k = 0; k < pts4.length; k += 4) {
          const zCam = Math.max(1e-4, dist - (pts4[k + 2] - czC));
          const sx = ((pts4[k] - cxC) / (zCam * tanHalfX)) * (w * 0.5);
          const sy = ((pts4[k + 1] - tgtCamYFit) / (zCam * tanHalfY)) * (h * 0.5) + shiftScreenY * (h * 0.5);
          const rY = Math.abs(sy) / effHalfPxY;
          const rX = Math.abs(sx) / effHalfPxX;
          if (rY > maxRatio) maxRatio = rY;
          if (rX > maxRatio) maxRatio = rX;
        }
        dist = Math.max(0.014, dist * maxRatio * 0.992);
      }

      const finalTgtCamY = cyC + dist * tanHalfY * shiftScreenY;
      return {
        cxC,
        cyC,
        czC,
        finalTgtCamY,
        dist,
        minX,
        maxX,
        rawCenter: [
          R[0] * cxC + U[0] * cyC + viewDir[0] * czC,
          R[1] * cxC + U[1] * cyC + viewDir[1] * czC,
          R[2] * cxC + U[2] * cyC + viewDir[2] * czC,
        ],
        center: [
          R[0] * cxC + U[0] * finalTgtCamY + viewDir[0] * czC,
          R[1] * cxC + U[1] * finalTgtCamY + viewDir[1] * czC,
          R[2] * cxC + U[2] * finalTgtCamY + viewDir[2] * czC,
        ],
      };
    };

    return { solvePoseForPointSubset, viewDir, R, U, tanHalfY, tanHalfX, shiftScreenY, dotClearPad, arcBandY };
  }

  computePhaseCameraTable() {
    this.railCache = null;
    this.phaseCameraTable = [];
    if (!this.plantRoot || !this.mixer || !this.state.crop || !this.THREE) return;
    const phases = this.state.crop.phases || [];
    if (!phases.length) return;

    const dur = Math.max(0.1, this.state.durationSec || 6.25);
    const { w, h, isMobile, minRPhase, maxRPhase } = this.stageGeo;
    const { solvePoseForPointSubset, viewDir, R, U, tanHalfY, tanHalfX, shiftScreenY, dotClearPad, arcBandY } = this.createPhaseFraming();
    let hasSeedMesh = false;
    this.plantRoot.traverse((n) => {
      if (n.isMesh && /seed|grain|caryopsis/i.test(n.name || "")) hasSeedMesh = true;
    });

    const prevScale = this.plantRoot.scale.clone();
    const prevRot = this.plantRoot.rotation.clone();
    const prevWindWeights = this.windActions.map((a) => ({ action: a, weight: a.getEffectiveWeight(), paused: a.paused }));
    this.plantRoot.scale.set(1, 1, 1);
    this.plantRoot.rotation.set(0, 0, 0);
    for (const item of prevWindWeights) {
      item.action.setEffectiveWeight(0);
      item.action.paused = true;
    }

    const vPos = new this.THREE.Vector3();
    const sampledPts = [];
    const meshPts = [];

    for (let idx = 0; idx < phases.length; idx++) {
      const t = Number(phases[idx].time_sec ?? 0);
      const prog = Math.max(0, Math.min(1, t / dur));
      for (const action of this.growthActions) {
        const clipDur = action.getClip().duration || dur;
        action.enabled = true;
        action.paused = true;
        action.time = Math.max(0, Math.min(t, Math.max(0, clipDur - 1e-5)));
      }
      this.mixer.update(0);
      this.plantRoot.updateMatrixWorld(true);

      const onlySeed = hasSeedMesh && prog <= 0.02;
      sampledPts.length = 0;

      this.plantRoot.traverse((n) => {
        if (!n.isMesh || !n.visible || !n.geometry?.attributes?.position) return;
        if (onlySeed && !/seed|grain|caryopsis/i.test(n.name || "")) return;

        if (n.isSkinnedMesh) n.skeleton?.update?.();

        const count = n.geometry.attributes.position.count;
        const step = count <= 400 ? 1 : Math.max(1, Math.floor(count / 320));
        const hasGetVert = typeof n.getVertexPosition === "function";
        const posAttr = n.geometry.attributes.position;

        meshPts.length = 0;
        let mMinX = Infinity;
        let mMaxX = -Infinity;
        let mMinY = Infinity;
        let mMaxY = -Infinity;
        let mMinZ = Infinity;
        let mMaxZ = -Infinity;

        for (let vi = 0; vi < count; vi += step) {
          if (hasGetVert) {
            n.getVertexPosition(vi, vPos);
          } else {
            vPos.fromBufferAttribute(posAttr, vi);
          }
          vPos.applyMatrix4(n.matrixWorld);
          if (vPos.x < mMinX) mMinX = vPos.x;
          if (vPos.x > mMaxX) mMaxX = vPos.x;
          if (vPos.y < mMinY) mMinY = vPos.y;
          if (vPos.y > mMaxY) mMaxY = vPos.y;
          if (vPos.z < mMinZ) mMinZ = vPos.z;
          if (vPos.z > mMaxZ) mMaxZ = vPos.z;

          const px = vPos.x * R[0] + vPos.y * R[1] + vPos.z * R[2];
          const py = vPos.x * U[0] + vPos.y * U[1] + vPos.z * U[2];
          const pz = vPos.x * viewDir[0] + vPos.y * viewDir[1] + vPos.z * viewDir[2];
          meshPts.push(px, py, pz, vPos.y);
        }

        if (meshPts.length > 0 && Math.hypot(mMaxX - mMinX, mMaxY - mMinY, mMaxZ - mMinZ) >= 0.0014) {
          for (let i = 0; i < meshPts.length; i++) {
            sampledPts.push(meshPts[i]);
          }
        }
      });

      if (sampledPts.length === 0) {
        const fallbackBox = this.computeLivePlantBounds(this.plantRoot, onlySeed);
        if (fallbackBox.isEmpty()) continue;
        const c = new this.THREE.Vector3();
        const s = new this.THREE.Vector3();
        fallbackBox.getCenter(c);
        fallbackBox.getSize(s);
        const px = c.x * R[0] + c.y * R[1] + c.z * R[2];
        const py = c.x * U[0] + c.y * U[1] + c.z * U[2];
        const pz = c.x * viewDir[0] + c.y * viewDir[1] + c.z * viewDir[2];
        const hw = s.x * 0.5;
        const hh = s.y * 0.5;
        sampledPts.push(px - hw, py - hh, pz, c.y - hh, px + hw, py + hh, pz, c.y + hh);
      }

      // Stage 1 (idx === 0: seed / grain / achene) uses a compact isotropic 20% screen fill so seeds look naturally small
      // inside the inner reticle circle rather than giant boulders, ramping cleanly into legible sprout emergence (idx === 1: 74%).
      const isTuberCrop = this.state.crop?.archetype === "tuber_crop";
      const stageOverviewFill = this.state.crop.crop_id === "soy" ? (idx === 0 ? 0.40 : idx === 1 ? 0.72 : idx === 2 ? 0.80 : 0.87) : this.state.crop.crop_id === "apple" ? (isMobile ? 0.90 : 0.76) : idx === 0 ? (isTuberCrop ? 0.46 : this.state.crop.crop_id === "rapeseed" ? 0.42 : 0.20) : idx === 1 ? 0.74 : 1.0;
      const isSeedStage = idx === 0 && this.state.crop.crop_id !== "apple";
      const overviewSolved = solvePoseForPointSubset(sampledPts, stageOverviewFill, isSeedStage);
      const { cxC, cyC, czC, finalTgtCamY, dist, minX, maxX, center: worldCenter } = overviewSolved;

      // Build live-geometry macro presets for Canopy (leaves/ears) and Root (taproot/root crown)
      let minWorldY = Infinity;
      let maxWorldY = -Infinity;
      for (let k = 3; k < sampledPts.length; k += 4) {
        const wy = sampledPts[k];
        if (wy < minWorldY) minWorldY = wy;
        if (wy > maxWorldY) maxWorldY = wy;
      }
      const spanWorldY = Math.max(0.01, maxWorldY - minWorldY);
      const isTallCereal = this.state.crop.archetype === "cereal_grass" && maxWorldY > 0.24;
      const canopyMinWy = isTallCereal
        ? Math.max(0.02, minWorldY + spanWorldY * 0.44)
        : Math.max(-0.018, minWorldY + spanWorldY * 0.34);
      const rootMaxWy = isTuberCrop && maxWorldY > 0.05
        ? Math.min(0.035, maxWorldY)
        : Math.min(maxWorldY - spanWorldY * 0.22, Math.max(0.038, minWorldY + spanWorldY * 0.44));

      const canopyPts = [];
      const rootPts = [];
      const apexPts = [];
      const apexMinWy = maxWorldY - spanWorldY * 0.22;
      for (let k = 0; k < sampledPts.length; k += 4) {
        const wy = sampledPts[k + 3];
        if (wy >= canopyMinWy) {
          canopyPts.push(sampledPts[k], sampledPts[k + 1], sampledPts[k + 2], wy);
        }
        if (wy <= rootMaxWy) {
          rootPts.push(sampledPts[k], sampledPts[k + 1], sampledPts[k + 2], wy);
        }
        if (wy >= apexMinWy) {
          apexPts.push(sampledPts[k], sampledPts[k + 1], sampledPts[k + 2], wy);
        }
      }
      const macroPresetFill = Math.min(1.06, stageOverviewFill * 1.48);
      const canopyPose =
        canopyPts.length >= 16 ? solvePoseForPointSubset(canopyPts, macroPresetFill, isSeedStage) : overviewSolved;
      const apexPose =
        apexPts.length >= 8 ? solvePoseForPointSubset(apexPts, Math.min(1.08, stageOverviewFill * 1.56), isSeedStage) : canopyPose;
      const rootPose =
        rootPts.length >= 16
          ? solvePoseForPointSubset(rootPts, Math.min(1.04, stageOverviewFill * 1.48), isSeedStage)
          : overviewSolved;

      // Measure actual final screen flank radius so reticle ring hugs the hero plant with clean margin
      let maxFlankRadPx = 0;
      let maxFlankHalfW = 18;
      for (let k = 0; k < sampledPts.length; k += 4) {
        const zCam = Math.max(1e-4, dist - (sampledPts[k + 2] - czC));
        const sx = ((sampledPts[k] - cxC) / (zCam * tanHalfX)) * (w * 0.5);
        const sy = ((sampledPts[k + 1] - finalTgtCamY) / (zCam * tanHalfY)) * (h * 0.5) + shiftScreenY * (h * 0.5);
        if (Math.abs(sy) <= arcBandY) {
          const rad = Math.hypot(sx, sy);
          if (rad > maxFlankRadPx) maxFlankRadPx = rad;
          if (Math.abs(sx) > maxFlankHalfW) maxFlankHalfW = Math.abs(sx);
        }
      }
      const idealRingR = Math.max(minRPhase, Math.min(maxRPhase, Math.ceil(maxFlankRadPx + dotClearPad)));

      this.phaseCameraTable[idx] = {
        center: worldCenter,
        rawCenter: overviewSolved.rawCenter,
        apexRawCenter: apexPose.rawCenter,
        basisR: R,
        basisU: U,
        tanHalfY,
        shiftScreenY,
        minWorldY,
        maxWorldY,
        spanWorldY,
        dist,
        presets: {
          overview: { center: worldCenter, rawCenter: overviewSolved.rawCenter, dist },
          canopy: { center: canopyPose.center, rawCenter: canopyPose.rawCenter, dist: Math.min(dist * 0.88, canopyPose.dist) },
          root: { center: rootPose.center, rawCenter: rootPose.rawCenter, dist: Math.min(dist * 0.88, rootPose.dist) },
        },
        halfW: Math.max(0.002, (maxX - minX) * 0.5),
        midY: R[1] * cxC + U[1] * cyC + viewDir[1] * czC,
        ringRadius: idealRingR,
        flankScreenHalfW: Math.ceil(maxFlankHalfW),
      };
    }

    for (const action of this.growthActions) {
      const clipDur = action.getClip().duration || dur;
      action.time = Math.max(0, Math.min(this.state.currentTime, Math.max(0, clipDur - 1e-5)));
    }
    for (const item of prevWindWeights) {
      item.action.setEffectiveWeight(item.weight);
      item.action.paused = item.paused;
    }
    this.plantRoot.scale.copy(prevScale);
    this.plantRoot.rotation.copy(prevRot);
    this.mixer.update(0);
  }

  useGrowthRail() {
    return ["rapeseed", "soy"].includes(this.state.crop?.crop_id) && (this.state.activePreset || "overview") === "overview"
      && this.phaseCameraTable?.length === this.state.crop.phases.length && this.phaseCameraTable.length > 1;
  }

  growthRailPose(time) {
    // Hermite interpolation with monotone slopes keeps the same velocity across stage boundaries.
    const phases = this.state.crop.phases;
    const last = phases.length - 1;
    const key = phases.findIndex(p => p.time_sec > time);
    const i = key < 0 ? last - 1 : Math.max(0, key - 1);
    const span = k => phases[k + 1].time_sec - phases[k].time_sec;
    const h = span(i);
    const t = Math.min(1, Math.max(0, (time - phases[i].time_sec) / h));
    const { currentUserZoom: zoom, currentPanX: x, currentPanY: y } = this.state;
    const cache = this.railCache;
    if (!cache || cache.table !== this.phaseCameraTable || cache.zoom !== zoom || cache.x !== x || cache.y !== y) {
      this.railCache = { table: this.phaseCameraTable, zoom, x, y, poses: [] };
    }
    const poses = this.railCache.poses;
    for (let k = Math.max(0, i - 1); k <= Math.min(last, i + 2); k++) {
      poses[k] ??= this.computeZoomedPoseFromFrame(this.phaseCameraTable[k], k, "overview",
        this.state.currentUserZoom || 1, this.state.currentPanX || 0, this.state.currentPanY || 0);
    }
    const interpolate = value => {
      const slope = k => (value(poses[k + 1]) - value(poses[k])) / span(k);
      const tangent = k => {
        if (k === 0 || k === last) return 0;
        const a = slope(k - 1), b = slope(k);
        return a * b <= 0 ? 0 : 2 * a * b / (a + b);
      };
      const a = value(poses[i]), b = value(poses[i + 1]);
      return a + (b - a) * t * t * (3 - 2 * t)
        + h * t * (1 - t) * ((1 - t) * tangent(i) - t * tangent(i + 1));
    };
    const clearance = this.state.crop.crop_id === "soy" && i === 1
      ? 1 + 0.10 * Math.sin(Math.PI * t) ** 2 : 1;
    return { center: [0, 1, 2].map(axis => interpolate(p => p.center[axis])), dist: interpolate(p => p.dist) * clearance };
  }

  applyStageCameraPose(targetArr, dist) {
    if (!this.camera || !this.controls) return;
    const viewDir = getNormalizedViewDir(this.state.crop?.archetype);
    const d = Math.max(0.012, dist);
    this.currentCamDist = d;
    this.controls.target.set(targetArr[0], targetArr[1], targetArr[2]);
    this.camera.position.set(
      targetArr[0] + viewDir[0] * d,
      targetArr[1] + viewDir[1] * d,
      targetArr[2] + viewDir[2] * d
    );
    this.camera.lookAt(targetArr[0], targetArr[1], targetArr[2]);
    this.state.camTarget = [targetArr[0], targetArr[1], targetArr[2]];
    this.state.camPos = [this.camera.position.x, this.camera.position.y, this.camera.position.z];

    if (this.targetMarkerGroup) {
      const markerScale = Math.max(0.05, Math.min(1.0, d * 0.44));
      this.targetMarkerGroup.scale.setScalar(markerScale);
    }
  }

  startPhaseCameraTransition(phaseIdx, { instant = false, zoomReveal = true, durationOverride = null } = {}) {
    const pose = this.getEffectivePhasePose(phaseIdx);
    if (!pose || !this.camera || !this.controls) return;

    const toCenter = [...pose.center];
    const toDist = pose.dist;

    if (instant) {
      this.cameraAnim = null;
      this.state.cameraLerpActive = false;
      this.state.currentUserZoom = this.state.targetUserZoom;
      this.state.camGoalTarget = [...toCenter];
      this.applyStageCameraPose(toCenter, toDist);
      return;
    }

    const fromCenter = [this.controls.target.x, this.controls.target.y, this.controls.target.z];
    let fromDist = this.camera.position.distanceTo(this.controls.target);
    if (!Number.isFinite(fromDist) || fromDist < 0.008) fromDist = toDist;

    const sameDistance = Math.abs(Math.log(Math.max(1e-4, toDist) / Math.max(1e-4, fromDist))) < 0.03;
    const startDist = zoomReveal && sameDistance ? toDist * 1.08 : fromDist;

    this.state.currentUserZoom = this.state.targetUserZoom;
    this.cameraAnim = {
      startMs: typeof performance !== "undefined" ? performance.now() : 0,
      elapsed: 0,
      duration: durationOverride || (sameDistance ? 0.85 : 1.35),
      fromCenter,
      toCenter,
      fromDist: startDist,
      toDist,
      zoomPullBloom: zoomReveal && !sameDistance ? 0.026 : 0.0,
    };
    this.state.cameraLerpActive = true;
    this.state.camGoalTarget = [...toCenter];
  }

  samplePlantExtentsFallback() {
    if (!this.plantRoot || !this.mixer || !this.growthActions.length || !this.THREE) return;
    const dur = Math.max(0.1, this.state.durationSec || 6.25);
    const prevTime = this.state.currentTime;
    const box = new this.THREE.Box3();
    const profile = [];
    for (let i = 0; i < 11; i++) {
      const t = (i / 10) * dur;
      for (const action of this.growthActions) {
        const clipDur = action.getClip().duration || dur;
        action.time = Math.max(0, Math.min(t, Math.max(0, clipDur - 1e-5)));
      }
      this.mixer.update(0);
      this.plantRoot.updateMatrixWorld(true);
      box.setFromObject(this.plantRoot);
      if (!box.isEmpty()) {
        profile.push({
          t,
          halfW: Math.max(0.04, Math.abs(box.min.x), Math.abs(box.max.x), Math.abs(box.min.z), Math.abs(box.max.z)),
          midY: (box.min.y + box.max.y) * 0.5,
        });
      }
    }
    for (const action of this.growthActions) {
      const clipDur = action.getClip().duration || dur;
      action.time = Math.max(0, Math.min(prevTime, Math.max(0, clipDur - 1e-5)));
    }
    this.mixer.update(0);
    this.plantExtentProfile = profile;
  }

  updateSoySeedLight(progress) {
    const rig = this.seedLights;
    if (!rig) return;
    const p = this.state.crop?.crop_id === "soy" ? Math.min(1, Math.max(0, progress / 0.12)) : 1;
    const amount = 1 - p * p * (3 - 2 * p);
    if (!amount && !rig.amount) return;
    rig.amount = amount;
    const { keyLight, frontSoftLight, rimLight } = rig;
    keyLight.intensity = 2.32 - 1.92 * amount;
    frontSoftLight.position.set(-1.2 - 2.0 * amount, 2.0 + 1.1 * amount, 2.3 - 3.37 * amount);
    frontSoftLight.intensity = 0.38 + 5.2 * amount;
    frontSoftLight.color.setHex(0xf6fbf4).lerp(this.tmpColor.setHex(0xffe6c0), amount);
    rimLight.intensity = 1.18 - 0.43 * amount;
    this.fillLightRef.intensity = (this.state.ultraAO ? 0.68 : 0.90) * (1 - 0.67 * amount);
    this.hemiLightRef.intensity = (this.state.ultraAO ? 0.78 : 0.88) * (1 - 0.68 * amount);
  }

  updateMaturationMaterials(progress) {
    if (!this.tslUniforms || !this.activePalette || !this.tmpColor) return;
    this.updateSoySeedLight(progress);
    if (this.state.crop?.archetype === "cereal_grass") {
      const p = Math.max(0, Math.min(1, progress));
      let rip = 0.0;
      if (p > 0.85) {
        rip = Math.min(1.0, 0.62 + 0.38 * ((p - 0.85) / 0.15));
      } else if (p > 0.71) {
        rip = 0.26 + 0.36 * ((p - 0.71) / 0.14);
      } else if (p > 0.57) {
        rip = 0.26 * ((p - 0.57) / 0.14);
      }
      let flw = 0.0;
      if (p > 0.57 && p < 0.85) {
        flw = p <= 0.71 ? (p - 0.57) / 0.14 : Math.max(0.0, 1.0 - (p - 0.71) / 0.14);
      }
      this.tslUniforms.uRipeness.value = rip;
      this.tslUniforms.uFlowering.value = flw;
      return;
    }
    if (this.state.crop?.crop_id === "sunflower" || this.state.crop?.archetype === "broadleaf_oilseed" || this.state.crop?.archetype === "tuber_crop") {
      const p = Math.max(0, Math.min(1, progress));
      this.tslUniforms.uRipeness.value = p;
      this.tslUniforms.uOuterSenescence.value = Math.max(0, Math.min(1, (p - 0.58) / 0.42));
      this.tslUniforms.uPodPhase.value = Math.max(0, Math.min(1, (p - 0.65) / 0.35));
      return;
    }
    const isVineShoot = this.state.crop?.archetype === "vine_shoot";
    const podStart = Number(this.state.crop?.pod_ripen_start ?? 0.68);
    const matPhase = Math.max(0, Math.min(1, (progress - 0.52) / 0.48));
    const podPhase = Math.max(0, Math.min(1, (progress - podStart) / Math.max(0.05, 1.0 - podStart)));
    this.tslUniforms.uRipeness.value = Math.max(0, Math.min(1, progress));
    this.tslUniforms.uOuterSenescence.value = matPhase;
    this.tslUniforms.uPodPhase.value = podPhase;

    const applyTint = (handle, c0, c1, t, roughBase = null, roughAdd = 0) => {
      if (!handle) return;
      this.tmpColor.copy(c0).lerp(c1, t);
      handle.color.copy(this.tmpColor);
      if (handle.userData.uMatTint) handle.userData.uMatTint.value.copy(this.tmpColor);
      if (roughBase !== null && handle.userData.uRoughMul) {
        handle.userData.uRoughMul.value = roughBase + roughAdd;
      }
    };

    applyTint(this.matHandles.outer, this.activePalette.outerFresh, this.activePalette.outerMature, matPhase * 0.65, 0.95, 0.35 * matPhase);
    applyTint(this.matHandles.mid, this.activePalette.midFresh, this.activePalette.midMature, matPhase * 0.58, 0.88, 0.25 * matPhase);
    applyTint(this.matHandles.heart, this.activePalette.heartFresh, this.activePalette.heartMature, matPhase * 0.42);
    applyTint(this.matHandles.stem, this.activePalette.stemFresh, this.activePalette.stemMature, podPhase * (isVineShoot ? 0.38 : 0.55));
    applyTint(
      this.matHandles.pod,
      this.activePalette.podFresh,
      this.activePalette.podMature,
      podPhase,
      isVineShoot ? 0.84 : 0.85,
      (isVineShoot ? 0.16 : 0.4) * podPhase
    );
    if (isVineShoot && this.matHandles.pod?.userData?.uSssTint) {
      // Sync subsurface scattering tint with veraison (emerald green pea -> deep midnight indigo-wine) so rotating never flashes green!
      if (!this.vineSssFresh) {
        this.vineSssFresh = new this.THREE.Color(0x62ba34);
        this.vineSssMature = new this.THREE.Color(0x1b224f);
      }
      this.tmpColor.copy(this.vineSssFresh).lerp(this.vineSssMature, podPhase);
      this.matHandles.pod.userData.uSssTint.value.copy(this.tmpColor);
    }
    applyTint(this.matHandles.root, this.activePalette.rootEarly, this.activePalette.rootMature, progress * 0.65);
  }

  async ensureUltraAOPipeline() {
    if (this.renderPipeline) return true;
    const { THREE, TSL } = this;
    if (!this.renderer || !this.scene || !this.camera || typeof THREE?.RenderPipeline !== "function") return false;
    try {
      const { ssao } = await import("./vendor/three/examples/jsm/tsl/display/SSAONode.js");
      const isMobile = (typeof window !== "undefined" ? window.innerWidth : 1024) < 768;
      const { builtinAOContext, clamp, float, mix, mrt, normalView, packNormalToRGB, pass, sample, screenUV, smoothstep, unpackRGBToNormal, vec4 } = TSL;

      const prePass = pass(this.scene, this.camera);
      prePass.transparent = false;
      prePass.setMRT(mrt({ output: packNormalToRGB(normalView) }));
      const normalTex = prePass.getTexture("output");
      normalTex.type = THREE.UnsignedByteType;
      const prePassNormal = sample((u) => unpackRGBToNormal(prePass.getTextureNode().sample(u)));
      const prePassDepth = prePass.getTextureNode("depth");

      const aoPass = ssao(prePassDepth, prePassNormal, this.camera);
      aoPass.resolutionScale = isMobile ? 0.5 : 0.75;
      aoPass.samples.value = isMobile ? 12 : 16;
      aoPass.radius.value = 0.085;
      aoPass.intensity.value = 2.4;
      if (aoPass.bias) aoPass.bias.value = 0.015;
      aoPass.blurEnabled = true;
      if (aoPass.blurSharpness) aoPass.blurSharpness.value = 12.0;

      const aoSample = clamp(aoPass.getTextureNode().sample(screenUV).r, float(0.0), float(1.0));
      const scenePass = pass(this.scene, this.camera);
      scenePass.options.samples = isMobile ? 2 : 4;
      scenePass.contextNode = builtinAOContext(aoSample);

      const sceneColor = scenePass.getTextureNode("output");
      const creviceFactor = mix(float(0.42), float(1.0), smoothstep(float(0.08), float(0.96), aoSample));
      const finalOutput = vec4(sceneColor.rgb.mul(creviceFactor), sceneColor.a);

      this.renderPipeline = new THREE.RenderPipeline(this.renderer, finalOutput);
      this.renderPipeline.outputColorTransform = true;
      return true;
    } catch {
      this.renderPipeline = null;
      return false;
    }
  }

  syncUltraAOState() {
    if (this.fillLightRef) this.fillLightRef.intensity = this.state.ultraAO ? 0.68 : 0.90;
    if (this.hemiLightRef) this.hemiLightRef.intensity = this.state.ultraAO ? 0.78 : 0.88;
    if (this.seedLights?.amount) this.updateSoySeedLight(this.tslUniforms.uRipeness.value);
    if (this.toggleSsaoBtn) {
      this.toggleSsaoBtn.classList.toggle("is-active", this.state.ultraAO);
      this.toggleSsaoBtn.setAttribute("aria-pressed", this.state.ultraAO ? "true" : "false");
      const lbl = this.toggleSsaoBtn.querySelector('[data-role="label-ssao"]');
      if (lbl) lbl.textContent = "Тени SSAO";
      else this.toggleSsaoBtn.textContent = `Объёмные тени: ${this.state.ultraAO ? "Вкл" : "Выкл"}`;
    }
  }

  // ==================== WAVE 1 RENDER-ON-DEMAND + WAVE 0 FPS WATCHDOG ====================

  needsNextFrame() {
    if (this.destroyed || !this.isIntersecting || !this.renderer || this.renderTier === "fallback-2d") {
      return false;
    }
    if (typeof document !== "undefined" && document.hidden) {
      return false;
    }
    if (this.state.autoPlaying || this.state.cameraLerpActive || Boolean(this.cameraAnim) || Boolean(this.growthAnim)) {
      return true;
    }
    if (Math.abs(this.state.targetTime - this.state.currentTime) > 0.0006) return true;
    if (Math.abs(this.state.targetUserZoom - this.state.currentUserZoom) > 0.0015) return true;
    if (
      Math.abs((this.state.targetPanX || 0) - (this.state.currentPanX || 0)) > 0.0005 ||
      Math.abs((this.state.targetPanY || 0) - (this.state.currentPanY || 0)) > 0.0005
    ) {
      return true;
    }
    if (Math.abs(this.state.symptomTargetIntensity - this.state.symptomCurrentIntensity) > 0.002) return true;
    if (Math.abs(this.stageGeo.targetRPhase - this.stageGeo.rPhase) > 0.35) return true;
    // Continuous living stage motion at full 60fps on hardware GPU (skip idle continuous loop under software SwiftShader)
    if (this.options.simulateSlowGpu || (this.plantRoot && !this.isSoftwareGpu)) {
      return true;
    }
    return false;
  }

  requestRender() {
    if (this.destroyed || this.renderTier === "fallback-2d" || !this.renderer || !this.isIntersecting) {
      return;
    }
    if (this.isLoopRunning) return;
    this.isLoopRunning = true;
    this.prevFrameTs = performance.now();
    this.lastIdleRenderMs = 0;
    if (typeof this.watchdogFrames !== "number") {
      this.watchdogFrames = 0;
      this.watchdogElapsedSec = 0;
    }

    const step = (now) => {
      if (this.destroyed || !this.isLoopRunning || !this.renderer) {
        this.isLoopRunning = false;
        this.rafId = null;
        return;
      }

      const isIdleLivingLoop =
        !this.options.simulateSlowGpu &&
        !this.state.autoPlaying &&
        !this.state.cameraLerpActive &&
        !this.cameraAnim &&
        !this.growthAnim &&
        Math.abs(this.state.targetTime - this.state.currentTime) <= 0.0006 &&
        Math.abs(this.state.targetUserZoom - this.state.currentUserZoom) <= 0.0015 &&
        Math.abs((this.state.targetPanX || 0) - (this.state.currentPanX || 0)) <= 0.0005 &&
        Math.abs((this.state.targetPanY || 0) - (this.state.currentPanY || 0)) <= 0.0005 &&
        Math.abs(this.state.symptomTargetIntensity - this.state.symptomCurrentIntensity) <= 0.002 &&
        Math.abs(this.stageGeo.targetRPhase - this.stageGeo.rPhase) <= 0.35;

      if (isIdleLivingLoop && now - (this.lastIdleRenderMs || 0) < 33) {
        if (this.needsNextFrame()) {
          this.rafId = requestAnimationFrame(step);
        } else {
          this.isLoopRunning = false;
          this.rafId = null;
        }
        return;
      }
      this.lastIdleRenderMs = now;

      if (this.options.simulateSlowGpu) {
        const burnUntil = performance.now() + 85;
        while (performance.now() < burnUntil) {
          // Synthetic GPU stall for automated Wave 0/5 FPS Watchdog verification
        }
      }

      const rawDt = Math.max(0.001, (now - this.prevFrameTs) / 1000);
      const dt = Math.min(0.05, rawDt);
      const wallDt = Math.min(0.45, rawDt);
      this.prevFrameTs = now;

      // FPS Watchdog over consecutive slow animation frames (skip initial load, software emulation & webdriver ReadPixels unless simulateSlowGpu)
      const isAutomatedWebdriver = typeof navigator !== "undefined" && Boolean(navigator.webdriver);
      const watchdogEligible =
        this.options.simulateSlowGpu ||
        (Boolean(this.plantRoot) &&
          !this.isLoadingModel &&
          !this.isSoftwareGpu &&
          !isAutomatedWebdriver &&
          now - this.modelLoadedAtMs > 5000);
      const maxFrameSampleSec = this.options.simulateSlowGpu ? 0.95 : 0.28;
      if (this.useMobile && this.renderer && !this.isLoadingModel && !document.hidden &&
          (this.state.autoPlaying || this.growthAnim) && rawDt < 0.2) {
          this.mobileSlowFrames = rawDt > 0.035 ? this.mobileSlowFrames + 1 : Math.max(0, this.mobileSlowFrames - 2);
          if (this.mobileSlowFrames >= 16) {
            const ratio = this.renderer.getPixelRatio();
            if (ratio > 0.9) {
              // The canvas target resizes its buffer. CSS bounds and camera framing are unchanged.
              this.renderer.setPixelRatio(Math.max(0.9, ratio - 0.2));
            }
            this.mobileSlowFrames = 0;
          }
        }
        const healthyDtLimit = this.options.simulateSlowGpu ? 0.045 : 0.165;
      const requiredSlowFrames = this.options.simulateSlowGpu ? 14 : 60;
      if (watchdogEligible && rawDt > 0.004 && rawDt < maxFrameSampleSec) {
        if (!this.options.simulateSlowGpu && rawDt <= healthyDtLimit) {
          // Healthy >=9 FPS frame resets consecutive slow-frame counter so laptop battery-saver / capture spikes never kill 3D
          this.watchdogFrames = 0;
          this.watchdogElapsedSec = 0;
        } else {
          this.watchdogFrames += 1;
          this.watchdogElapsedSec += rawDt;
          if (this.watchdogFrames >= requiredSlowFrames) {
            const measuredFps = this.watchdogFrames / Math.max(0.001, this.watchdogElapsedSec);
            if (this.options.debug && this.statFps) {
              this.statFps.textContent = `${Math.round(measuredFps)} FPS`;
            }
            if (measuredFps < this.options.minFpsThreshold) {
              this.stopRenderLoop();
              this.dispose3DOnly();
              this.activateFallback2D("fps_watchdog_downgrade");
              this.emit("downgrade2d", { measuredFps: Math.round(measuredFps) });
              return;
            }
            this.watchdogFrames = 0;
            this.watchdogElapsedSec = 0;
          }
        }
      }

      this.renderSingleFrame(dt, now / 1000, wallDt);

      if (this.needsNextFrame()) {
        this.rafId = requestAnimationFrame(step);
      } else {
        // Render-on-Demand sleep: 0% GPU & 0% battery drain when idle!
        this.isLoopRunning = false;
        this.rafId = null;
        if (this.options.debug && this.statFps) {
          this.statFps.textContent = "0 FPS (сон)";
        }
      }
    };

    this.rafId = requestAnimationFrame(step);
  }

  stopRenderLoop() {
    this.isLoopRunning = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  findClosestPhaseIndex(timeSec) {
    const phases = this.state.crop?.phases || [];
    let bestIdx = 0;
    let bestDist = Infinity;
    phases.forEach((p, idx) => {
      const d = Math.abs(p.time_sec - timeSec);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = idx;
      }
    });
    return bestIdx;
  }

  // At emergence the mature stem is compressed lengthwise by the growth rig.
  // Relax its centreline in the sampled pose, translating entire leaf assemblies
  // with their attachment rings. Both ends and the root collar stay fixed.
  preparePotatoShoots() {
    const { THREE, TSL } = this;
    let mesh;
    this.plantRoot.traverse(obj => {
      if (obj.isSkinnedMesh && obj.material?.name === "Mat_Potato_Foliage") mesh = obj;
    });
    if (!mesh || !this.growthActions.length) return;
    const { uv, skinIndex } = mesh.geometry.attributes;
    const times = this.growthActions.map(action => action.time);
    for (const action of this.growthActions) action.time = 36 / 24;
    this.mixer.update(0);
    this.plantRoot.updateMatrixWorld(true);
    const stems = new Map(), leaves = new Map();
    const offsets = new THREE.BufferAttribute(new Float32Array(uv.count * 3), 3);
    const joints = mesh.skeleton.bones.map(bone => {
      const stem = /^DEF_growth_stem_(\d+)_/.exec(bone.name);
      const leaf = /^DEF_(?:wind|growth)_leaf_(\d+)/.exec(bone.name);
      if (stem) {
        if (!stems.has(+stem[1])) stems.set(+stem[1], new Map());
        return { rings: stems.get(+stem[1]) };
      }
      if (leaf) {
        const id = +leaf[1];
        if (!leaves.has(id)) leaves.set(id, { indices: [], stem: id % 4 });
        const group = leaves.get(id);
        if (bone.name.startsWith("DEF_growth_")) group.anchor = mesh.worldToLocal(bone.getWorldPosition(new THREE.Vector3()));
        return { group };
      }
    });
    for (let i = 0; i < uv.count; i++) {
      const joint = joints[skinIndex.getX(i)];
      if (joint?.group) joint.group.indices.push(i);
      if (!joint?.rings) continue;
      const v = Math.round((1 - uv.getY(i)) * 100000);
      if (v < 9080 || v > 21001) continue;
      if (!joint.rings.has(v)) joint.rings.set(v, { centre: new THREE.Vector3(), indices: [] });
      const ring = joint.rings.get(v);
      ring.indices.push(i);
      // Exclude the repeated vertex on the UV seam from the mean.
      if (uv.getX(i) < 0.259) ring.centre.add(mesh.getVertexPosition(i, new THREE.Vector3()));
    }
    for (const [id, rings] of stems) {
      const rows = [...rings.values()].filter(r => r.indices.length === 10);
      if (rows.length < 5) continue;
      for (const r of rows) r.centre.divideScalar(9);
      rows.sort((a,b) => a.centre.y - b.centre.y);
      const first = rows[0].centre, tip = rows[rows.length - 1].centre;
      for (const r of rows) {
        const t = (r.centre.y - first.y) / (tip.y - first.y);
        const line = first.clone().lerp(tip, t * t * (3 - 2 * t));
        r.shift = line.sub(r.centre).multiplyScalar(0.66 * THREE.MathUtils.smoothstep(t, 0, 0.22));
        for (const i of r.indices) offsets.setXYZ(i, r.shift.x, 0, r.shift.z);
      }
      for (const leaf of leaves.values()) {
        if (leaf.stem !== id || !leaf.anchor) continue;
        const closest = rows.reduce((a,b) => Math.abs(a.centre.y - leaf.anchor.y) < Math.abs(b.centre.y - leaf.anchor.y) ? a : b);
        for (const i of leaf.indices) offsets.setXYZ(i, closest.shift.x, 0, closest.shift.z);
      }
    }
    this.growthActions.forEach((action, i) => { action.time = times[i]; });
    this.mixer.update(0);
    this.plantRoot.updateMatrixWorld(true);
    mesh.geometry.setAttribute("shootOffset", offsets);
    const frame = this.tslUniforms.uRipeness.mul(150);
    const emergence = TSL.smoothstep(25, 36, frame).mul(TSL.smoothstep(36, 55, frame).oneMinus());
    mesh.material.positionNode = TSL.positionLocal.add(TSL.attribute("shootOffset", "vec3").mul(emergence));
  }

  updatePotatoWind(progress) {
    const { smoothstep } = this.THREE.MathUtils;
    const exposed = smoothstep(progress, 0.12, 0.26);
    const tall = smoothstep(progress, 0.29, 0.69);
    const green = 1 - 0.65 * smoothstep(progress, 0.86, 1);
    for (const action of this.windActions) {
      const clip = action.getClip();
      const leaf = clip.name === "leaf";
      const upper = clip.name === "upper";
      // Short gusts arrive at the leaflets first. A shared clock keeps the
      // stem sections in phase, with less travel at their anchored bases.
      const t = this.livingMotionTime - (leaf ? 0 : upper ? 0.07 : 0.12);
      const gust = smoothstep(Math.sin(2.47 * t) + 0.57 * Math.sin(4.09 * t + 0.8), 0.12, 1.52);
      const force = (0.18 + 0.82 * gust) * exposed * green;
      const response = leaf ? 0.84 : upper ? 0.39 * tall : 0.40 - 0.10 * tall;
      const flutter = leaf ? 0.09 * Math.sin(13.1 * t) + 0.05 * Math.sin(21.3 * t) : 0;
      action.setEffectiveWeight(force * response * (1 + flutter));
      const phase = t * (leaf ? 2.45 : 1.85) + 0.11 * Math.sin(3.1 * t);
      action.time = this.THREE.MathUtils.euclideanModulo(phase, clip.duration);
    }
  }

  async waitForFirstDraw(nonce) {
    const gl = this.renderer.backend?.gl;
    if (!gl?.fenceSync || gl.isContextLost()) return;
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!fence) return;
    try {
      gl.flush();
      const deadline = performance.now() + 1500;
      while (!this.destroyed && nonce === this.cropLoadNonce && performance.now() < deadline) {
        if (gl.clientWaitSync(fence, 0, 0) !== gl.TIMEOUT_EXPIRED) break;
        await new Promise(resolve => setTimeout(resolve, 12));
      }
    } finally {
      gl.deleteSync(fence);
    }
  }

  drawPlantScene() {
    // Reuse the full-resolution shadow map between mobile playback ticks.
    const shadow = this.seedLights?.keyLight.shadow;
    if (this.useMobile && shadow) {
      const playing = this.state.autoPlaying && !this.isLoadingModel && !this.state.ultraAO;
      shadow.autoUpdate = !playing;
      const tick = playing ? Math.floor(this.prevFrameTs * 0.03) : null;
      if (tick !== this.lastShadowTick) shadow.needsUpdate = true;
      this.lastShadowTick = tick;
    }
    if (this.state.crop?.crop_id === "apple") {
      const shadows = this.renderer.shadowMap.enabled;
      this.renderer.shadowMap.enabled = false;
      try {
        this.appleRenderPipeline.render(this.scene, this.camera);
      } finally {
        this.renderer.shadowMap.enabled = shadows;
      }
    } else if (this.state.ultraAO && this.renderPipeline) {
      try {
        this.renderPipeline.render();
      } catch {
        this.state.ultraAO = false;
        this.renderPipeline = null;
        this.syncUltraAOState();
        this.renderer.render(this.scene, this.camera);
      }
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  renderSingleFrame(dt, elapsedSec, wallDt = dt) {
    if (!this.renderer || !this.scene || !this.camera) return;

    this.livingMotionTime += dt;

    if (this.state.autoPlaying && this.state.crop) {
      this.growthAnim = null;
      const curProg = Math.max(0, Math.min(1, this.state.targetTime / Math.max(0.1, this.state.durationSec)));
      // Unhurried biological pacing: ~2.6x slower across cotyledon fork -> first true leaves -> young rosette
      const playSpeed = curProg >= 0.14 && curProg <= 0.48 ? 0.36 : curProg < 0.14 ? 0.48 : 0.62;
      const ramp = x => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
      const railSpeed = 0.34 - 0.045 * ramp((curProg - 0.08) / 0.13) + 0.2 * ramp((curProg - 0.39) / 0.22);
      this.state.targetTime += dt * (this.useGrowthRail() ? railSpeed : playSpeed);
      if (this.state.targetTime >= this.state.durationSec) {
        this.state.targetTime = this.state.durationSec;
        this.stopAutoplay();
      }
      const nearest = this.findClosestPhaseIndex(this.state.targetTime);
      if (nearest !== this.state.activePhaseIndex) {
        this.selectPhase(nearest, false);
      }
    }

    let progress = Math.max(0, Math.min(1, this.state.currentTime / Math.max(0.1, this.state.durationSec)));
    if (this.mixer && this.growthActions.length > 0) {
      const effDt = Math.max(dt, wallDt);
      if (this.growthAnim && !this.state.autoPlaying) {
        this.growthAnim.elapsed = Math.min(this.growthAnim.duration, this.growthAnim.elapsed + effDt);
        const nowPerf = typeof performance !== "undefined" ? performance.now() : 0;
        const wallElapsed =
          this.growthAnim.startMs > 0 && nowPerf >= this.growthAnim.startMs
            ? (nowPerf - this.growthAnim.startMs) / 1000
            : this.growthAnim.elapsed;
        const u = Math.max(
          0,
          Math.min(1, Math.max(this.growthAnim.elapsed, wallElapsed) / Math.max(1e-4, this.growthAnim.duration))
        );
        // Smooth cubic S-curve (slow gentle bud awakening -> steady leaf expansion -> soft settle)
        const ease = this.useGrowthRail() ? u * u * (3 - 2 * u) : u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
        this.state.currentTime = this.growthAnim.fromTime + (this.growthAnim.toTime - this.growthAnim.fromTime) * ease;
        if (u >= 1) {
          this.state.currentTime = this.growthAnim.toTime;
          this.growthAnim = null;
        }
      } else {
        const diff = this.state.targetTime - this.state.currentTime;
        if (Math.abs(diff) > 0.001) {
          this.state.currentTime += diff * (this.useGrowthRail() ? -Math.expm1(-dt * 5) : Math.min(1, effDt * 3.2));
        } else {
          this.state.currentTime = this.state.targetTime;
        }
      }

      for (const action of this.growthActions) {
        const clipDur = action.getClip().duration || this.state.durationSec;
        action.enabled = true;
        action.paused = true;
        action.time = Math.max(0, Math.min(this.state.currentTime, Math.max(0, clipDur - 1e-5)));
      }

      progress = Math.max(0, Math.min(1, this.state.currentTime / Math.max(0.1, this.state.durationSec)));
      if (this.state.crop.crop_id === "potato") {
        this.updatePotatoWind(progress);
      } else if (this.windActions.length > 0 && progress > 0.02) {
        const windAmp = (this.state.crop.crop_id === "soy" ? 0.85 * Math.min(1, Math.max(0, (progress - 0.13) / 0.21)) : 0.85) * Math.min(1.0, Math.max(0.0, (progress - 0.05) / 0.16));
        for (const wAct of this.windActions) {
          const wDur = Math.max(0.1, wAct.getClip().duration || 3.75);
          wAct.enabled = true;
          wAct.paused = false;
          wAct.setEffectiveWeight(windAmp);
          wAct.time = (wAct.time + dt) % wDur;
        }
      }
      this.mixer.update(0);

      this.updateMaturationMaterials(progress);
      if (!this.useMobile || !this.state.autoPlaying || elapsedSec >= (this.nextMetricTime || 0)) {
        this.updateLiveMetrics(this.state.currentTime);
        this.nextMetricTime = elapsedSec + 0.1;
      }
      this.updateReticleArcProgress(progress);

      if (this.options.debug && this.state.crop && this.readoutFrame) {
        const currentFrame = Math.round(this.state.currentTime * (this.state.crop.fps || 24));
        this.readoutFrame.textContent = `Кадр ${currentFrame} / ${this.state.crop.total_frames}`;
      }
    }

    // Subtle organic living animation on legacy crops without skeletal Wind_Loop (no 360 spinning)
    if (this.plantRoot && this.state.crop?.crop_id !== "apple" && this.windActions.length === 0) {
      const breath = 1.0 + 0.007 * Math.sin(this.livingMotionTime * 1.45);
      const swayZ = 0.009 * Math.sin(this.livingMotionTime * 1.1) * Math.min(1.0, 0.25 + progress * 0.75);
      this.plantRoot.scale.set(breath, 1.0 + 0.010 * Math.sin(this.livingMotionTime * 1.45 + 0.4), breath);
      this.plantRoot.rotation.set(0, 0, swayZ);
    }

    const symDiff = this.state.symptomTargetIntensity - this.state.symptomCurrentIntensity;
    if (Math.abs(symDiff) > 0.002) {
      this.state.symptomCurrentIntensity += symDiff * Math.min(1, dt * 7.5);
    } else {
      this.state.symptomCurrentIntensity = this.state.symptomTargetIntensity;
    }
    if (this.tslUniforms) {
      this.tslUniforms.uSymptomIntensity.value = this.state.symptomCurrentIntensity;
    }

    if (this.targetMarkerGroup?.visible) {
      this.targetMarkerGroup.lookAt(this.camera.position);
      const baseScale = Math.max(0.05, Math.min(1.0, this.currentCamDist * 0.44));
      const pulse = baseScale * (1.0 + 0.18 * Math.sin(elapsedSec * 4.2));
      if (this.targetHaloMesh) this.targetHaloMesh.scale.set(pulse / baseScale, pulse / baseScale, 1);
      this.targetMarkerGroup.scale.setScalar(baseScale);
    }

    const zoomDiff = this.state.targetUserZoom - this.state.currentUserZoom;
    const panLerp = Math.min(1, Math.max(dt, wallDt) * 11.0);
    if (Math.abs(zoomDiff) > 0.001) {
      this.state.currentUserZoom += zoomDiff * Math.min(1, Math.max(dt, wallDt) * 10.0);
    } else {
      this.state.currentUserZoom = this.state.targetUserZoom;
    }
    const panDiffX = (this.state.targetPanX || 0) - (this.state.currentPanX || 0);
    const panDiffY = (this.state.targetPanY || 0) - (this.state.currentPanY || 0);
    this.state.currentPanX = Math.abs(panDiffX) > 0.0003 ? (this.state.currentPanX || 0) + panDiffX * panLerp : (this.state.targetPanX || 0);
    this.state.currentPanY = Math.abs(panDiffY) > 0.0003 ? (this.state.currentPanY || 0) + panDiffY * panLerp : (this.state.targetPanY || 0);

    if (this.controls && this.useGrowthRail() && !this.cameraAnim) {
      const pose = this.growthRailPose(this.state.currentTime);
      this.applyStageCameraPose(pose.center, pose.dist);
      this.state.cameraLerpActive = false;
    } else if (this.cameraAnim && this.controls) {
      this.cameraAnim.elapsed = Math.min(this.cameraAnim.duration, this.cameraAnim.elapsed + Math.max(dt, wallDt));
      const nowPerf = typeof performance !== "undefined" ? performance.now() : 0;
      const wallElapsed = this.cameraAnim.startMs > 0 && nowPerf >= this.cameraAnim.startMs
        ? (nowPerf - this.cameraAnim.startMs) / 1000
        : this.cameraAnim.elapsed;
      const u = Math.max(
        0,
        Math.min(1, Math.max(this.cameraAnim.elapsed, wallElapsed) / Math.max(1e-4, this.cameraAnim.duration))
      );
      const ease = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      const cx = this.cameraAnim.fromCenter[0] + (this.cameraAnim.toCenter[0] - this.cameraAnim.fromCenter[0]) * ease;
      const cy = this.cameraAnim.fromCenter[1] + (this.cameraAnim.toCenter[1] - this.cameraAnim.fromCenter[1]) * ease;
      const cz = this.cameraAnim.fromCenter[2] + (this.cameraAnim.toCenter[2] - this.cameraAnim.fromCenter[2]) * ease;
      const logD =
        Math.log(Math.max(1e-4, this.cameraAnim.fromDist)) * (1 - ease) +
        Math.log(Math.max(1e-4, this.cameraAnim.toDist)) * ease;
      const bloomMul = 1.0 + this.cameraAnim.zoomPullBloom * Math.sin(Math.PI * u);
      this.applyStageCameraPose([cx, cy, cz], Math.exp(logD) * bloomMul);
      if (u >= 1) {
        this.cameraAnim = null;
        this.state.cameraLerpActive = false;
      }
    } else if (this.phaseCameraTable?.length && this.controls) {
      const frame = this.phaseCameraTable[this.state.activePhaseIndex];
      if (frame) {
        const presetKey = this.state.activePreset || "overview";
        const zoomedPose = this.computeZoomedPoseFromFrame(
          frame,
          this.state.activePhaseIndex,
          presetKey,
          this.state.currentUserZoom || 1.0,
          this.state.currentPanX || 0,
          this.state.currentPanY || 0
        );
        this.applyStageCameraPose(zoomedPose.center, zoomedPose.dist);
      }
    } else if (this.state.cameraLerpActive && this.controls) {
      const k = Math.min(1, dt * 6.0);
      const [gx, gy, gz] = this.state.camGoalPos;
      const [tx, ty, tz] = this.state.camGoalTarget;
      this.camera.position.x += (gx - this.camera.position.x) * k;
      this.camera.position.y += (gy - this.camera.position.y) * k;
      this.camera.position.z += (gz - this.camera.position.z) * k;
      this.controls.target.x += (tx - this.controls.target.x) * k;
      this.controls.target.y += (ty - this.controls.target.y) * k;
      this.controls.target.z += (tz - this.controls.target.z) * k;
      this.camera.lookAt(this.controls.target);
      this.state.camPos = [this.camera.position.x, this.camera.position.y, this.camera.position.z];
      this.state.camTarget = [this.controls.target.x, this.controls.target.y, this.controls.target.z];
      if (
        Math.hypot(gx - this.camera.position.x, gy - this.camera.position.y, gz - this.camera.position.z) < 0.01 &&
        Math.hypot(tx - this.controls.target.x, ty - this.controls.target.y, tz - this.controls.target.z) < 0.01
      ) {
        this.state.cameraLerpActive = false;
      }
    }

    // The background already interpolates movement with CSS transitions.
    if (!this.useMobile || !this.state.autoPlaying || elapsedSec >= (this.nextHorizonTime || 0)) {
      this.updateBackdropSoilHorizon();
      this.nextHorizonTime = elapsedSec + 1 / 20;
    }
    this.drawPlantScene();
    this.canvas.dataset.drawCalls = String(this.renderer.info.render.drawCalls);
    this.canvas.dataset.renderTier = this.renderTier;
    this.canvas.dataset.phase = String(this.state.activePhaseIndex);
    this.framesRendered += 1;
    if (this.reticleEl) {
      this.updateDynamicRingRadius(dt, false);
    }
    if (this.hotspotItems.length > 0) {
      this.updateHotspotPositions();
    }
  }

  // ==================== WAVE 1 VRAM & SPA LIFECYCLE CLEANUP ====================

  clearCurrentPlantMeshes() {
    if (this.mixer && this.plantRoot) {
      this.mixer.stopAllAction();
      this.mixer.uncacheRoot(this.plantRoot);
    }
    this.mixer = null;
    this.actions = [];
    this.growthActions = [];
    this.windActions = [];
    this.phaseCameraTable = [];
    this.cameraAnim = null;
    this.growthAnim = null;
    this.railCache = null;
    this.mobileSlowFrames = 0;
    if (this.plantRoot && this.scene) {
      const skeletons = new Set();
      this.plantRoot.traverse(obj => {
        if (obj.isSkinnedMesh && obj.skeleton) skeletons.add(obj.skeleton);
      });
      for (const skeleton of skeletons) skeleton.dispose();
      this.scene.remove(this.plantRoot);
    }
    this.plantRoot = null;
    for (const k of Object.keys(this.matHandles)) {
      this.matHandles[k] = null;
    }

    for (const geo of this.plantGeometries) {
      this.disposableGeometries.delete(geo);
      try {
        geo.dispose();
      } catch {
        // ignore
      }
    }
    this.plantGeometries.clear();

    for (const mat of this.plantMaterials) {
      this.disposableMaterials.delete(mat);
      try {
        mat.dispose();
      } catch {
        // ignore
      }
    }
    this.plantMaterials.clear();

    // Embedded GLB textures share decoded images. Close each owned bitmap once.
    const bitmaps = new Set();
    for (const tex of this.plantTextures) {
      if (!this.THREE?.Cache?.enabled && typeof ImageBitmap !== "undefined" && tex.image instanceof ImageBitmap) {
        bitmaps.add(tex.image);
      }
      this.disposableTextures.delete(tex);
      try {
        tex.dispose();
      } catch {
        // ignore
      }
    }
    for (const bitmap of bitmaps) bitmap.close();
    this.plantTextures.clear();
  }

  dispose3DOnly() {
    this.stopRenderLoop();
    this.clearCurrentPlantMeshes();

    if (this.controls) {
      try {
        this.controls.dispose();
      } catch {
        // ignore
      }
      this.controls = null;
    }

    if (this.renderPipeline) {
      try {
        this.renderPipeline.dispose?.();
      } catch {
        // ignore
      }
      this.renderPipeline = null;
    }

    for (const geo of this.disposableGeometries) {
      try {
        geo.dispose();
      } catch {
        // ignore
      }
    }
    this.disposableGeometries.clear();

    for (const mat of this.disposableMaterials) {
      try {
        mat.dispose();
      } catch {
        // ignore
      }
    }
    this.disposableMaterials.clear();

    for (const tex of this.disposableTextures) {
      try {
        tex.dispose();
      } catch {
        // ignore
      }
    }
    this.disposableTextures.clear();

    if (this.scene) {
      this.scene.environment = null;
      this.scene.clear();
      this.scene = null;
    }

    if (this.renderer) {
      try {
        this.renderer.setAnimationLoop(null);
        this.renderer.dispose();
      } catch {
        // ignore
      }
      this.renderer = null;
    }
    this.camera = null;
    this.targetMarkerGroup = null;
    this.targetHaloMesh = null;
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.resizeRecomputeTimer) {
      clearTimeout(this.resizeRecomputeTimer);
      this.resizeRecomputeTimer = null;
    }
    this.stop2DAutoplayTimer();
    this.abortCtrl.abort();
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.intersectionObserver?.disconnect();
    this.intersectionObserver = null;

    this.dispose3DOnly();

    if (this.reticlePhaseRing) this.reticlePhaseRing.textContent = "";
    if (this.hotspotsLayer) this.hotspotsLayer.textContent = "";
    if (this.hotspotLeadersSvg) this.hotspotLeadersSvg.textContent = "";
    if (this.phaseButtonsEl) this.phaseButtonsEl.textContent = "";
    if (this.threatsListEl) this.threatsListEl.textContent = "";

    if (this.createdAppEl && this.appEl?.parentNode) {
      this.appEl.parentNode.removeChild(this.appEl);
    }
  }
}

export async function mountPeriscopeStage(containerEl, options = {}) {
  const ctrl = new PeriscopeStageController(containerEl, options);
  await ctrl.init();
  return ctrl;
}

// Auto-bootstrap ONLY when running standalone web/index.html (never hijacks host SPA pages importing PeriscopeStageController)
if (typeof document !== "undefined") {
  const standaloneApp = document.querySelector("body.periscope-standalone-page > .periscope-app");
  if (standaloneApp && !window.__PERISCOPE_SKIP_AUTOBOOT__) {
    const qParams = new URLSearchParams(window.location.search);
    const isIframe = qParams.get("iframe") === "1";
    mountPeriscopeStage(standaloneApp, { embedded: isIframe || qParams.get("embedded") === "1" }).then(async (ctrl) => {

      if (isIframe) {
        const { attachHardenedIframeBridge } = await import("./periscope-element.js");
        const allowedOrigin = qParams.get("parentOrigin");
        attachHardenedIframeBridge(ctrl, {
          allowedOrigins: allowedOrigin ? [allowedOrigin] : [window.location.origin],
        });
      }
    });
  }
}

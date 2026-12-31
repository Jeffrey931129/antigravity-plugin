(() => {
  const KEY = "__agyEffortSlider";
  if (window[KEY]) window[KEY].dispose();

  const TRIGGER = '[data-testid="model-selector-trigger"]';
  const ROW = '[data-testid="model-selector-effort-group-row"]';
  const OPTION = '[data-testid="model-selector-effort-option"]';
  const PANEL = '[data-testid="model-selector-panel"]';
  const NAMES = {
    minimal: "Minimal",
    low: "Low",
    medium: "Medium",
    high: "High",
    xhigh: "Extra High",
    max: "Max",
  };
  const HEAT = { minimal: 0, low: 0, medium: 0.4, high: 0.75, xhigh: 1, max: 1 };
  const WHITE = "#ffffff";
  const ICE = "#7fe3ff";
  const THEME = "var(--primary, #a6b4ff)";
  const LILAC = "#cd9bff";
  const ORCHID = "#ee8ff2";
  const ROSE = "#ff8fc4";
  const SPECTRUM = [ICE, THEME, LILAC, ORCHID, ROSE];
  const FRAME = 1000 / 30;
  const RAIL = 86;
  const VISIBLE = 74;
  const blend = (from, to, amount) =>
    `color-mix(in srgb, ${to} ${Math.round(amount * 100)}%, ${from})`;
  const SHARE = { minimal: 0.25, low: 0.25, medium: 0.25, high: 0.61, xhigh: 1, max: 1 };
  const colorAt = (x, span) => {
    const at = Math.min(Math.max((x / span) * SPECTRUM.length - 0.5, 0), SPECTRUM.length - 1);
    const index = Math.min(Math.floor(at), SPECTRUM.length - 2);
    return blend(SPECTRUM[index], SPECTRUM[index + 1], at - index);
  };
  const LINE = SPECTRUM.map(
    (color, i) => `${color} ${((i + 0.5) / SPECTRUM.length) * 100}%`,
  ).join(", ");
  const paintStars = (stars) =>
    stars
      .map(
        ([x, y, size, color]) =>
          `radial-gradient(circle at ${x} ${y}, ${color} ${size}px, transparent ${size + 0.6}px)`,
      )
      .join(", ");
  const INNER_STARS = paintStars([
    ["10px", "18px", 0.5, "#cfe6ff"],
    ["28px", "6px", 0.8, "#ffffff"],
    ["44px", "20px", 0.6, "#cfe6ff"],
    ["61px", "6px", 0.5, "#e6d6ff"],
    ["78px", "20px", 0.8, "#ffffff"],
    ["90px", "5px", 0.6, "#ffd9ef"],
  ]);
  const OUTER_STARS = paintStars([
    ["4px", "11.5px", 0.6, "#ffffff"],
    ["24%", "3px", 0.6, "#cfe6ff"],
    ["18%", "26px", 0.6, "#e6d6ff"],
    ["43%", "26.5px", 0.8, "#ffffff"],
    ["62%", "2px", 0.7, "#e6d6ff"],
    ["69.7%", "26.5px", 0.5, "#ffd9ef"],
    ["90%", "22.5px", 0.7, "#ffffff"],
  ]);
  const METEOR_PATH = "M0 0Q7.5 1 16.9 15.5";
  const PLAIN = { stops: [WHITE, WHITE, WHITE, WHITE, WHITE], glow: WHITE };
  const PEAK = { stops: SPECTRUM, glow: "#c79bff" };
  const PALETTES = {
    minimal: PLAIN,
    low: PLAIN,
    medium: { stops: [ICE, ICE, blend(ICE, THEME, 0.5), THEME, THEME], glow: THEME },
    high: { stops: [ICE, blend(ICE, THEME, 0.5), THEME, blend(THEME, LILAC, 0.5), LILAC], glow: LILAC },
    xhigh: PEAK,
    max: PEAK,
  };
  const SUFFIXES = [
    ["Extra High", "xhigh"],
    ["Extra", "xhigh"],
    ["Minimal", "minimal"],
    ["Medium", "medium"],
    ["High", "high"],
    ["Low", "low"],
    ["Max", "max"],
  ];

  const sliders = new Map();
  const cache = new Map();
  const attempts = new Map();
  let queue = Promise.resolve();
  let scanTimer = 0;
  let clock = 0;
  let gradients = 0;
  let retryTimer = 0;
  let lastKey = -Infinity;
  let disposed = false;

  const style = document.createElement("style");
  style.textContent = `
    @property --agy-at { syntax: "<number>"; inherits: true; initial-value: 0; }
    @property --agy-heat { syntax: "<number>"; inherits: true; initial-value: 0; }
    @property --agy-a { syntax: "<color>"; inherits: true; initial-value: #fff; }
    @property --agy-b { syntax: "<color>"; inherits: true; initial-value: #fff; }
    @property --agy-c { syntax: "<color>"; inherits: true; initial-value: #fff; }
    @property --agy-d { syntax: "<color>"; inherits: true; initial-value: #fff; }
    @property --agy-e { syntax: "<color>"; inherits: true; initial-value: #fff; }
    @property --agy-glow { syntax: "<color>"; inherits: true; initial-value: #fff; }
    .agy-effort {
      --star: calc(0.68 + var(--agy-heat) * 0.44);
      --gap: calc(12px * var(--star));
      display: inline-flex; align-items: center; gap: 8px; margin: 0 16px 0 8px; flex-shrink: 0; color: var(--foreground, #fff);
      transition: --agy-at 220ms cubic-bezier(0.2, 0.8, 0.2, 1), --agy-heat 320ms ease-out,
        --agy-a 320ms ease-out, --agy-b 320ms ease-out, --agy-c 320ms ease-out,
        --agy-d 320ms ease-out, --agy-e 320ms ease-out, --agy-glow 320ms ease-out;
    }
    .agy-effort[hidden] { display: none; }
    @property --agy-angle { syntax: "<angle>"; inherits: true; initial-value: 0deg; }
    .agy-effort-capsule {
      position: relative;
      height: 28px; padding: 0 8px; box-sizing: border-box; border-radius: 14px; background: rgb(0 0 0 / 0.22);
      border: 1px solid color-mix(in srgb, currentColor calc(18% - var(--agy-heat) * 14%), transparent);
      box-shadow: 0 0 calc(var(--agy-heat) * 12px) color-mix(in srgb, var(--agy-glow) calc(var(--agy-heat) * 35%), transparent);
    }
    .agy-effort-capsule::before {
      content: ""; position: absolute; inset: -1px; padding: 1.5px; border-radius: 14px; pointer-events: none; opacity: var(--agy-heat);
      background: conic-gradient(from var(--agy-angle), var(--agy-a), var(--agy-b), var(--agy-c), var(--agy-d), var(--agy-e), var(--agy-a));
      mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
    }
    .agy-effort-capsule::after {
      content: ""; position: absolute; inset: 0; border-radius: 13px; pointer-events: none; opacity: 0; transition: opacity 400ms;
      background: ${INNER_STARS};
    }
    .agy-effort[data-level="high"] .agy-effort-capsule::before {
      background: conic-gradient(from var(--agy-angle), transparent 0 35%, var(--agy-a) 55%, var(--agy-c) 75%, var(--agy-e) 92%, transparent);
      animation: agy-effort-orbit 8s linear infinite;
    }
    .agy-effort[data-peak] .agy-effort-capsule::before { animation: agy-effort-orbit 5s linear infinite; }
    .agy-effort[data-peak] .agy-effort-capsule::after { opacity: 0.8; animation: agy-effort-twinkle 3.2s ease-in-out infinite alternate; }
    .agy-effort *, .agy-effort *::before, .agy-effort *::after { animation-play-state: paused !important; }
    @keyframes agy-effort-orbit { to { --agy-angle: 360deg; } }
    @keyframes agy-effort-twinkle { from { opacity: 0.35; } to { opacity: 0.95; } }
    .agy-effort-rail { z-index: 1; position: relative; width: 108px; height: 26px; }
    .agy-effort-line {
      position: absolute; top: 12px; left: 11px; right: 11px; height: 2px; border-radius: 1px; background: color-mix(in srgb, currentColor 24%, transparent);
      mask-image: linear-gradient(90deg, #000 calc(100% * var(--agy-at) - var(--gap) - 1px), transparent calc(100% * var(--agy-at) - var(--gap)) calc(100% * var(--agy-at) + var(--gap)), #000 calc(100% * var(--agy-at) + var(--gap) + 1px));
    }
    .agy-effort-fill {
      position: absolute; top: 12px; left: 11px; width: max(0px, calc((100% - 22px) * var(--agy-at) - var(--gap))); height: 2px; border-radius: 1px;
      background: linear-gradient(90deg, ${LINE}) 0 0 / var(--span, ${VISIBLE}px) 100% no-repeat;
    }
    .agy-effort-dot {
      position: absolute; top: 10.5px; width: 5px; height: 5px; margin-left: -2.5px; border-radius: 1px; transform: rotate(45deg);
      left: calc(11px + (100% - 22px) * var(--dot)); background: color-mix(in srgb, currentColor 55%, #444a66);
    }
    .agy-effort-dot[data-passed] { background: var(--dot-color); }
    .agy-effort-thumb {
      position: absolute; top: 1px; width: 24px; height: 24px; margin-left: -12px; left: calc(11px + (100% - 22px) * var(--agy-at)); transform: scale(var(--star));
      filter: drop-shadow(0 0 1px var(--background, #12162e)) drop-shadow(0 0 1.5px var(--background, #12162e))
        drop-shadow(0 0 calc(2px + var(--agy-heat) * 3px) color-mix(in srgb, var(--agy-glow) 75%, transparent));
    }
    .agy-effort-star { width: 24px; height: 24px; overflow: hidden; clip-path: path("M12 0C13.4 7.4 16.6 10.6 24 12C16.6 13.4 13.4 16.6 12 24C10.6 16.6 7.4 13.4 0 12C7.4 10.6 10.6 7.4 12 0Z"); }
    .agy-effort-color {
      width: 36px; height: 36px; margin: -6px; border-radius: 50%;
      background: radial-gradient(circle, #fff 4%, transparent 16%),
        conic-gradient(var(--agy-a), var(--agy-b), var(--agy-c), var(--agy-d), var(--agy-e), var(--agy-a));
    }
    .agy-effort[data-peak] .agy-effort-color { animation: agy-effort-spin 6s linear infinite; }
    @keyframes agy-effort-spin { to { transform: rotate(1turn); } }
    .agy-effort input { appearance: none; position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
    .agy-effort input::-webkit-slider-thumb { appearance: none; width: 22px; height: 26px; }
    .agy-effort-capsule:has(:focus-visible) { outline: 2px solid var(--primary, currentColor); outline-offset: 2px; }
    .agy-effort-name {
      position: relative;
      font-size: 13px; line-height: 1.3; font-weight: 500; white-space: nowrap; color: transparent; background-clip: text;
      background-image: linear-gradient(90deg, var(--agy-a), var(--agy-b), var(--agy-c), var(--agy-d), var(--agy-e));
    }
    .agy-effort[data-peak] .agy-effort-name {
      background-image: linear-gradient(90deg, var(--agy-a), var(--agy-b), var(--agy-c), var(--agy-d), var(--agy-e), var(--agy-a));
      background-size: 125% 100%; animation: agy-effort-flow 5s linear infinite;
    }
    .agy-effort-name::before {
      content: ""; position: absolute; inset: -6px -15px -6px -8px; pointer-events: none; opacity: 0; transition: opacity 400ms;
      background: ${OUTER_STARS};
    }
    .agy-effort-name::after {
      content: ""; position: absolute; top: -6px; right: -9px; width: 9px; height: 9px; pointer-events: none; opacity: 0; background: #fff;
      clip-path: polygon(50% 0, 60% 40%, 100% 50%, 60% 60%, 50% 100%, 40% 60%, 0 50%, 40% 40%);
    }
    .agy-effort[data-peak] .agy-effort-name::before { opacity: 0.8; animation: agy-effort-twinkle 2.6s ease-in-out -1.3s infinite alternate; }
    .agy-effort[data-peak] .agy-effort-name::after { opacity: 0.9; animation: agy-effort-blink 3.4s ease-in-out infinite; }
    @keyframes agy-effort-blink { 0%, 100% { opacity: 0.15; transform: scale(0.5); } 50% { opacity: 1; transform: scale(1.1); } }
    .agy-effort-meteor { position: absolute; top: -13px; left: 18.1px; width: 21px; height: 16px; pointer-events: none; filter: drop-shadow(0 0 1.5px rgb(200 220 255 / 0.8)); }
    .agy-effort-trail { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
    .agy-effort-trail path { fill: none; stroke-width: 1.5px; stroke-dasharray: 0 0 0 2; opacity: 0; }
    .agy-effort-head {
      position: absolute; top: 0; left: 0; width: 2.5px; height: 2.5px; border-radius: 50%; background: #fff; opacity: 0;
      offset-path: path("${METEOR_PATH}"); offset-rotate: 0deg;
    }
    .agy-effort[data-peak] .agy-effort-trail path { animation: agy-effort-trail 6s linear infinite; }
    .agy-effort[data-peak] .agy-effort-head { animation: agy-effort-head 6s linear infinite; }
    @keyframes agy-effort-head {
      0% { opacity: 0; offset-distance: 0%; transform: scale(0.5); animation-timing-function: cubic-bezier(0.45, 0.2, 0.8, 0.7); }
      1% { opacity: 1; transform: scale(1); }
      7% { opacity: 1; offset-distance: 100%; transform: scale(1); }
      9.5%, 100% { opacity: 0; offset-distance: 100%; transform: scale(0.2); }
    }
    @keyframes agy-effort-trail {
      0% { opacity: 0; stroke-dasharray: 0 0 0 2; animation-timing-function: cubic-bezier(0.45, 0.2, 0.8, 0.7); }
      1% { opacity: 1; }
      7% { opacity: 1; stroke-dasharray: 0 0 1 2; }
      14% { opacity: 0.6; stroke-dasharray: 0 0.2 0.8 2; }
      25%, 100% { opacity: 0; stroke-dasharray: 0 0.6 0.4 2; }
    }
    @keyframes agy-effort-flow { to { background-position: -500% 0; } }
    html.agy-effort-busy :is([role="menu"], [role="menu"] *) { pointer-events: none !important; }
    html.agy-effort-busy [role="menu"] { opacity: 0 !important; transition: none !important; animation: none !important; }
    @container input-footer (max-width: 520px) { .agy-effort { display: none; } }
    @container input-footer (min-width: 520.01px) {
      [data-agy-effort] [data-testid="model-selector-trigger-label"] > span.opacity-70 { display: none; }
    }
    @media (prefers-reduced-motion: reduce) { .agy-effort, .agy-effort *, .agy-effort *::before, .agy-effort *::after { transition: none !important; animation: none !important; } }
  `;
  document.head.append(style);

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  async function until(find, timeout = 1500) {
    const end = performance.now() + timeout;
    while (performance.now() < end) {
      const value = find();
      if (value) return value;
      await sleep(25);
    }
    return find() || null;
  }

  function parse(trigger) {
    const text = (trigger.dataset.modelLabel || "").replace(/ \u00b7 .*$/, "").trim();
    for (const [suffix, level] of SUFFIXES) {
      if (text.endsWith(` ${suffix}`)) return { base: text.slice(0, -suffix.length).trim(), level };
    }
    return null;
  }

  function press(target, key) {
    target.dispatchEvent(
      new KeyboardEvent("keydown", { key, code: key, bubbles: true, cancelable: true }),
    );
  }

  async function closeMenus() {
    for (let i = 0; i < 4 && document.querySelector(PANEL); i++) {
      press(document.querySelector(OPTION) || document.querySelector(PANEL), "Escape");
      await sleep(120);
    }
  }

  function levelsOf(row) {
    return [...document.querySelectorAll(OPTION)].filter(
      (option) => option.closest('[role="menu"]')?.getAttribute("aria-labelledby") === row.id,
    );
  }

  async function openLevels(row) {
    for (let attempt = 0; attempt < 5 && row.isConnected; attempt++) {
      if (!levelsOf(row).length) {
        row.focus();
        press(row, "ArrowRight");
      }
      if (!(await until(() => levelsOf(row).length, 400))) continue;
      const count = levelsOf(row).length;
      await sleep(40);
      const options = levelsOf(row);
      if (options.length && options.length === count) return options;
    }
    return null;
  }

  async function withOptions(trigger, base, action) {
    if (document.querySelector(PANEL)) return null;
    const focused = document.activeElement;
    document.documentElement.classList.add("agy-effort-busy");
    try {
      trigger.click();
      const row = await until(() =>
        [...document.querySelectorAll(ROW)].find((item) => item.dataset.modelBase === base),
      );
      if (!row) {
        if (document.querySelector(ROW)) cache.set(base, []);
        return null;
      }
      const options = await openLevels(row);
      if (!options) return null;
      cache.set(
        base,
        options.map((option) => option.dataset.effort),
      );
      return await action(options);
    } finally {
      await closeMenus();
      document.documentElement.classList.remove("agy-effort-busy");
      if (focused && focused.isConnected) focused.focus({ preventScroll: true });
    }
  }

  function enqueue(task) {
    const result = queue.then(() => (disposed ? null : task()));
    queue = result.catch((error) => console.warn("[effort-slider]", error));
    return result;
  }

  function setLevel(trigger, level) {
    return enqueue(async () => {
      const current = parse(trigger);
      if (!current || current.level === level) return Boolean(current);
      await withOptions(trigger, current.base, async (options) => {
        const option = options.find((item) => item.dataset.effort === level);
        if (option) option.closest('[role="menuitemradio"]').click();
        await until(() => parse(trigger)?.level === level);
      });
      return parse(trigger)?.level === level;
    });
  }

  function discover(trigger, base) {
    return enqueue(async () => {
      if (cache.has(base) || parse(trigger)?.base !== base) return;
      const idle = performance.now() - lastKey > 1500;
      if (!idle || document.hidden || document.querySelector('[role="menu"]')) return;
      attempts.set(base, (attempts.get(base) || 0) + 1);
      await withOptions(trigger, base, async () => true);
    });
  }

  function element(className, parent) {
    const node = document.createElement("div");
    node.className = className;
    parent.append(node);
    return node;
  }

  function createMeteor() {
    const meteor = document.createElement("div");
    const svg = (name, attributes, parent) => {
      const node = document.createElementNS("http://www.w3.org/2000/svg", name);
      Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, value));
      parent.append(node);
      return node;
    };
    const id = `agy-effort-gradient-${(gradients += 1)}`;
    meteor.className = "agy-effort-meteor";
    const trail = svg("svg", { class: "agy-effort-trail", viewBox: "0 0 21 16" }, meteor);
    const gradient = svg(
      "linearGradient",
      { id, gradientUnits: "userSpaceOnUse", x1: 0, y1: 0, x2: 16.9, y2: 15.5 },
      trail,
    );
    svg("stop", { offset: 0, "stop-color": "#aac8ff", "stop-opacity": 0 }, gradient);
    svg("stop", { offset: 0.45, "stop-color": "#aac8ff", "stop-opacity": 0.6 }, gradient);
    svg("stop", { offset: 1, "stop-color": "#ffffff" }, gradient);
    svg("path", { d: METEOR_PATH, pathLength: 1, stroke: `url(#${id})` }, trail);
    element("agy-effort-head", meteor);
    return meteor;
  }

  function tick() {
    const now = performance.now();
    for (const { root } of sliders.values()) {
      for (const animation of root.getAnimations({ subtree: true })) {
        if (animation instanceof CSSAnimation) animation.currentTime = now;
      }
    }
  }

  function updateClock() {
    const animated = [...sliders.values()].some(
      ({ root }) => !root.hidden && HEAT[root.dataset.level] >= 0.75,
    );
    const active = animated && !document.hidden && !disposed;
    if (active && !clock) clock = setInterval(tick, FRAME);
    if (!active && clock) {
      clearInterval(clock);
      clock = 0;
    }
  }

  function create(trigger) {
    const root = document.createElement("div");
    root.className = "agy-effort";
    root.hidden = true;
    const rail = element("agy-effort-rail", element("agy-effort-capsule", root));
    element("agy-effort-line", rail);
    element("agy-effort-fill", rail);
    const dots = element("agy-effort-dots", rail);
    element("agy-effort-color", element("agy-effort-star", element("agy-effort-thumb", rail)));
    const label = element("agy-effort-name", root);
    const meteor = createMeteor();
    const input = document.createElement("input");
    input.type = "range";
    input.min = "0";
    input.step = "1";
    input.setAttribute("aria-label", "Thinking effort");
    rail.append(input);

    let levels = [];
    let painted = null;
    let editing = false;
    let timer = 0;

    const paint = () => {
      const index = Number(input.value);
      const last = Math.max(levels.length - 1, 1);
      const name = NAMES[levels[index]] || levels[index];
      root.style.setProperty("--agy-at", String(index / last));
      root.style.setProperty("--agy-heat", String(HEAT[levels[index]] ?? index / last));
      const palette = PALETTES[levels[index]] || PLAIN;
      ["a", "b", "c", "d", "e"].forEach((key, i) => {
        root.style.setProperty(`--agy-${key}`, palette.stops[i]);
      });
      root.style.setProperty("--agy-glow", palette.glow);
      root.dataset.level = levels[index];
      root.toggleAttribute("data-peak", HEAT[levels[index]] === 1);
      if (painted !== levels) {
        painted = levels;
        dots.replaceChildren();
        const span = VISIBLE / (SHARE[levels.at(-1)] ?? 1);
        root.style.setProperty("--span", `${span}px`);
        levels.forEach((_level, i) => {
          const color = colorAt((i / last) * RAIL, span);
          const dot = element("agy-effort-dot", dots);
          dot.style.setProperty("--dot", String(i / last));
          dot.style.setProperty("--dot-color", color);
        });
      }
      [...dots.children].forEach((dot, i) => dot.toggleAttribute("data-passed", i <= index));
      if (label.textContent !== name) label.replaceChildren(name, meteor);
      input.setAttribute("aria-valuetext", name);
      updateClock();
    };

    const sync = () => {
      if (editing) return;
      const current = parse(trigger);
      const known = current && cache.get(current.base);
      const locked = trigger.getAttribute("aria-disabled") === "true";
      const usable = Boolean(!locked && known?.length > 1 && known.includes(current.level));
      root.hidden = !usable;
      trigger.toggleAttribute("data-agy-effort", usable);
      if (usable) {
        levels = known;
        input.max = String(levels.length - 1);
        input.value = String(levels.indexOf(current.level));
        paint();
      } else if (!locked && current && !known && (attempts.get(current.base) || 0) < 5) {
        discover(trigger, current.base).then(() => {
          if (cache.has(current.base)) sync();
          else if (!retryTimer && !disposed) retryTimer = setTimeout(retry, 2000);
        });
      }
    };

    const commit = async () => {
      const level = levels[Number(input.value)];
      try {
        await setLevel(trigger, level);
      } finally {
        if (levels[Number(input.value)] === level) {
          editing = false;
          sync();
        }
      }
    };

    input.addEventListener("input", () => {
      editing = true;
      clearTimeout(timer);
      paint();
    });
    input.addEventListener("change", () => {
      clearTimeout(timer);
      timer = setTimeout(commit, 200);
    });

    return { root, sync };
  }

  function retry() {
    retryTimer = 0;
    scan();
  }

  function onKey(event) {
    if (event.isTrusted) lastKey = performance.now();
  }

  function scan() {
    scanTimer = 0;
    for (const [trigger, slider] of sliders) {
      if (trigger.isConnected) continue;
      slider.root.remove();
      sliders.delete(trigger);
    }
    for (const trigger of document.querySelectorAll(TRIGGER)) {
      const footer = trigger.closest(".agy-composer-footer");
      if (!footer) continue;
      if (!sliders.has(trigger)) sliders.set(trigger, create(trigger));
      const slider = sliders.get(trigger);
      const host = footer.firstElementChild;
      if (slider.root.parentElement !== host) host.append(slider.root);
      slider.sync();
    }
    updateClock();
  }

  const observer = new MutationObserver(() => {
    if (!scanTimer) scanTimer = setTimeout(scan, 150);
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["data-model-label", "aria-disabled"],
  });

  document.addEventListener("keydown", onKey, true);
  document.addEventListener("visibilitychange", updateClock);

  window[KEY] = {
    dispose() {
      disposed = true;
      observer.disconnect();
      clearTimeout(scanTimer);
      clearTimeout(retryTimer);
      clearInterval(clock);
      document.removeEventListener("visibilitychange", updateClock);
      document.removeEventListener("keydown", onKey, true);
      sliders.forEach((slider, trigger) => {
        slider.root.remove();
        trigger.removeAttribute("data-agy-effort");
      });
      style.remove();
      document.documentElement.classList.remove("agy-effort-busy");
      delete window[KEY];
    },
  };
  scan();
  return `mounted ${sliders.size}`;
})();

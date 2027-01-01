(() => {
  const KEY = "__agyQuotaFuses";
  if (window[KEY]) window[KEY].dispose();

  const CARD = '[id="antigravity.agentSidePanelInputBox"] > .surface-composer-card';
  const RUNNING = '[data-testid="input-cancel-button"]';
  const SPECTRUM = [
    [127, 227, 255],
    [166, 180, 255],
    [205, 155, 255],
    [238, 143, 242],
    [255, 143, 196],
  ];
  const WINDOWS = { daily: "1d", weekly: "7d" };
  const SECONDS = { s: 1, m: 60, h: 3600, d: 86400 };
  const THIRD_PARTY = /claude|gpt|third-party/i;
  const MINUTE = 60000;
  const STALE = 5 * MINUTE;
  const TIMEOUT = 20000;
  const HOVER_WAIT = 30000;
  const QUOTA_ALERT = 0.2;
  const FRAME = 1000 / 30;
  const WIDTH = 28;
  const HEIGHT = 80;
  const STAR = 0.68;
  const GAP = 8;
  const OFFSET = 16;
  const RAIL_TOP = 13;
  const RAIL_BOTTOM = 22;
  const PAD = { side: 64, top: 120, bottom: 36 };
  const LIMIT = 220;
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const groups = new Map();
  let scanTimer = 0;
  let clock = 0;
  let last = 0;
  let fetched = null;
  let attempt = -Infinity;
  let requested = -Infinity;
  let loading = false;
  let failed = false;
  let disposed = false;

  const rgb = (color, alpha = 1) => `rgb(${color.map(Math.round).join(" ")} / ${alpha})`;
  const mix = (from, to, amount) => from.map((value, i) => value + (to[i] - value) * amount);
  const clamp = (value) => Math.min(Math.max(value, 0), 1);
  const random = (low, high) => low + Math.random() * (high - low);
  const WHITE = [255, 255, 255];

  function spectrum(amount) {
    const at = clamp(amount) * (SPECTRUM.length - 1);
    const index = Math.min(Math.floor(at), SPECTRUM.length - 2);
    return mix(SPECTRUM[index], SPECTRUM[index + 1], at - index);
  }

  const STOPS = SPECTRUM.map((color) => rgb(color)).join(", ");
  const dot = (x, y, size, color) =>
    `radial-gradient(circle at ${x} ${y}, ${color} ${size}px, transparent ${size + 0.6}px)`;
  const STARS = [
    dot("6px", "14%", 0.6, "#cfe6ff"),
    dot("22px", "27%", 0.8, "#ffffff"),
    dot("7px", "43%", 0.5, "#e6d6ff"),
    dot("21px", "58%", 0.6, "#cfe6ff"),
    dot("6px", "71%", 0.8, "#ffffff"),
    dot("22px", "82%", 0.5, "#ffd9ef"),
  ].join(", ");

  const style = document.createElement("style");
  style.textContent = `
    @property --fuse-level { syntax: "<number>"; inherits: true; initial-value: 0; }
    @property --fuse-tip { syntax: "<color>"; inherits: true; initial-value: #7fe3ff; }
    .agy-fuses {
      position: fixed; z-index: 5; display: flex; gap: ${GAP}px; padding: 0; border: 0; background: none; color: var(--foreground, #f6f4ff);
      font-family: inherit; cursor: default; font-variant-numeric: tabular-nums;
    }
    .agy-fuses[hidden], .agy-fuse[hidden] { display: none; }
    .agy-fuse {
      --star: ${STAR}; --angle: 0deg; --gap: calc(12px * var(--star));
      --at: calc(${RAIL_BOTTOM}px + (100% - ${RAIL_TOP + RAIL_BOTTOM}px) * var(--fuse-level));
      position: relative; display: block; width: ${WIDTH}px; height: ${HEIGHT}px; box-sizing: border-box; border-radius: ${WIDTH / 2}px; background: rgb(6 8 24 / 0.5);
      box-shadow: 0 0 10px color-mix(in srgb, var(--fuse-tip) 22%, transparent);
      transition: --fuse-level 600ms cubic-bezier(0.2, 0.8, 0.2, 1), --fuse-tip 600ms ease-out, box-shadow 400ms;
    }
    .agy-fuse::before {
      content: ""; position: absolute; inset: 0; padding: 1.5px; border-radius: inherit; opacity: 0.7; transition: opacity 400ms;
      background: conic-gradient(from var(--angle), ${STOPS}, ${rgb(SPECTRUM[0])});
      mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
    }
    .agy-fuse::after { content: ""; position: absolute; inset: 0; opacity: var(--twinkle, 0.4); background: ${STARS}; }
    .agy-fuse[data-lit] { box-shadow: 0 0 16px color-mix(in srgb, var(--fuse-tip) 45%, transparent); }
    .agy-fuse[data-lit]::before { opacity: 1; }
    .agy-fuse-rail, .agy-fuse-cord { position: absolute; left: 13px; bottom: ${RAIL_BOTTOM}px; width: 2px; border-radius: 1px; }
    .agy-fuse-rail {
      top: ${RAIL_TOP}px; background: repeating-linear-gradient(0deg, rgb(255 255 255 / 0.3) 0 2px, transparent 2px 5px);
      mask-image: linear-gradient(0deg, transparent calc(100% * var(--fuse-level) + var(--gap)), #000 calc(100% * var(--fuse-level) + var(--gap) + 1px));
    }
    .agy-fuse-cord {
      top: ${RAIL_TOP}px; background: linear-gradient(0deg, ${[...SPECTRUM].reverse().map((color) => rgb(color)).join(", ")});
      mask-image: linear-gradient(0deg, #000 calc(100% * var(--fuse-level) - var(--gap)), transparent calc(100% * var(--fuse-level) - var(--gap) + 1px));
    }
    .agy-fuse-star {
      position: absolute; left: 2px; bottom: calc(var(--at) - 12px); width: 24px; height: 24px; transform: scale(var(--star));
      filter: drop-shadow(0 0 1.5px #12162e) drop-shadow(0 0 4px var(--fuse-tip));
    }
    .agy-fuse-star i {
      display: block; width: 24px; height: 24px; clip-path: path("M12 0C13.4 7.4 16.6 10.6 24 12C16.6 13.4 13.4 16.6 12 24C10.6 16.6 7.4 13.4 0 12C7.4 10.6 10.6 7.4 12 0Z");
      background: radial-gradient(circle, #fff 6%, transparent 32%), conic-gradient(from var(--angle), var(--fuse-tip), ${rgb(SPECTRUM[0])}, var(--fuse-tip), ${rgb(SPECTRUM[2])}, var(--fuse-tip));
    }
    .agy-fuse[data-empty] { filter: saturate(0.4); }
    .agy-fuse[data-empty] .agy-fuse-star { display: none; }
    .agy-fuse-label { position: absolute; left: 0; right: 0; bottom: 6px; font-size: 10px; line-height: 1; font-weight: 600; text-align: center; color: var(--fuse-tip); }
    .agy-fuse canvas { position: absolute; left: -${PAD.side}px; top: -${PAD.top}px; pointer-events: none; }
    .agy-quota-card {
      position: fixed; z-index: 9000; width: 270px; max-width: calc(100vw - 16px); max-height: calc(100vh - 16px); overflow-y: auto; box-sizing: border-box; padding: 14px;
      border: 1px solid var(--border, #c4ceff38); border-radius: 14px; color: var(--foreground, #f6f4ff); background: var(--card, #151c3e);
      box-shadow: 0 16px 40px rgb(3 5 18 / 0.55); font-size: 13px; line-height: 1.4; font-variant-numeric: tabular-nums;
    }
    .agy-quota-line { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .agy-quota-title { font-weight: 600; }
    .agy-quota-muted { color: color-mix(in srgb, currentColor 68%, transparent); }
    .agy-quota-status { display: inline-flex; align-items: center; gap: 4px; }
    .agy-quota-update {
      display: grid; place-items: center; width: 24px; height: 24px; margin: -4px -6px -4px 0; padding: 0; border: 0; border-radius: 6px;
      background: none; color: inherit; cursor: pointer;
    }
    .agy-quota-update:hover { background: rgb(255 255 255 / 0.1); }
    .agy-quota-update:focus-visible { outline: 2px solid var(--primary, #a6b4ff); }
    .agy-quota-update[aria-disabled="true"] { cursor: default; }
    .agy-quota-update[aria-disabled="true"] svg { animation: agy-quota-spin 0.8s steps(24) infinite; }
    @keyframes agy-quota-spin { to { transform: rotate(1turn); } }
    .agy-quota-group { margin-top: 12px; }
    .agy-quota-bucket { margin-top: 8px; }
    .agy-quota-bucket small { font-size: 12px; }
    .agy-quota-bar { height: 4px; margin: 5px 0 3px; border-radius: 2px; background: rgb(255 255 255 / 0.12); }
    .agy-quota-bar i { display: block; height: 100%; border-radius: 2px; }
    @media (prefers-reduced-motion: reduce) { .agy-fuse, .agy-fuse * { transition: none !important; } .agy-quota-update svg { animation: none !important; } }
  `;
  document.head.append(style);

  function* fibers(node) {
    const key = Object.keys(node).find((name) => name.startsWith("__reactFiber$"));
    for (let fiber = key && node[key]; fiber; fiber = fiber.return) yield fiber;
  }

  function findServices(node) {
    const found = {};
    for (const fiber of fibers(node)) {
      const value = fiber.memoizedProps?.value;
      if (!value || typeof value !== "object") continue;
      try {
        if (!found.store && typeof value.store?.getState === "function") found.store = value.store;
        const cloud = value.core?.cloudCodeService;
        if (!found.cloud && typeof cloud?.retrieveUserQuotaSummary === "function") found.cloud = cloud;
      } catch {}
      if (found.store && found.cloud) break;
    }
    return found;
  }

  function normalize(groups, updatedAt) {
    const now = Date.now();
    const wanted = (groups || []).filter((group) => !THIRD_PARTY.test(group.displayName || ""));
    const clean = wanted.map((group) => ({
      name: group.displayName || "Quota",
      buckets: (group.buckets || [])
        .filter((item) => !item.disabled && item.remaining?.case === "remainingFraction")
        .map((item) => {
          const seconds = Number(item.resetTime?.seconds);
          const resetTime = seconds > 0 ? seconds * 1000 : 0;
          const window = (item.window || "").trim().toLowerCase();
          return {
            name: item.displayName || item.bucketId || window,
            window: WINDOWS[window] || window,
            remaining: resetTime && resetTime <= now ? 1 : clamp(item.remaining.value),
            resetTime: resetTime > now ? resetTime : 0,
          };
        })
        .sort((a, b) => windowSeconds(a.window) - windowSeconds(b.window)),
    }));
    const usable = clean.filter((group) => group.buckets.length);
    return usable.length ? { groups: usable, updatedAt } : null;
  }

  function readQuota(store) {
    const entry = store?.getState().modelQuotaApi?.queries?.all;
    const stored =
      entry?.data && !entry.data.readFailed
        ? { groups: entry.data.groups, at: entry.fulfilledTimeStamp || 0 }
        : null;
    const latest = fetched && fetched.at > (stored?.at || 0) ? fetched : stored;
    return latest && normalize(latest.groups, latest.at);
  }

  async function requestQuota(cloud, manual = false) {
    if (!cloud || loading) return;
    if (!manual && (document.hidden || Date.now() - attempt < MINUTE)) return;
    attempt = Date.now();
    requested = attempt;
    loading = true;
    let timer = 0;
    try {
      const timeout = new Promise((_resolve, reject) => {
        timer = setTimeout(reject, TIMEOUT, new Error("Quota request timed out"));
      });
      if (manual) schedule();
      const result = await Promise.race([cloud.retrieveUserQuotaSummary(true), timeout]);
      const groups = result?.response?.groups;
      if (!groups?.length) throw new Error("Quota response is empty");
      fetched = { groups, at: Date.now() };
      failed = false;
    } catch {
      attempt = Date.now() + STALE - MINUTE;
      failed = manual || failed;
    } finally {
      clearTimeout(timer);
      loading = false;
      if (!disposed) refresh();
    }
  }

  function windowSeconds(window) {
    const match = /^(\d+)([smhd])$/.exec(window);
    return match ? Number(match[1]) * SECONDS[match[2]] : Infinity;
  }

  const percent = (value) => {
    const amount = clamp(value) * 100;
    return `${amount > 0 && amount < 1 ? 1 : Math.round(amount)}%`;
  };

  function span(ms) {
    const minutes = Math.floor(ms / 60000);
    if (minutes < 1) return "<1m";
    const days = Math.floor(minutes / 1440);
    const hours = Math.floor((minutes % 1440) / 60);
    const rest = minutes % 60;
    if (days) return hours ? `${days}d ${hours}h` : `${days}d`;
    if (hours) return rest ? `${hours}h ${rest}m` : `${hours}h`;
    return `${rest}m`;
  }

  function el(tag, className, ...children) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.append(...children);
    return node;
  }

  function createFuse() {
    const canvas = el("canvas");
    const label = el("span", "agy-fuse-label");
    const root = el(
      "span",
      "agy-fuse",
      el("span", "agy-fuse-rail"),
      el("span", "agy-fuse-cord"),
      el("span", "agy-fuse-star", el("i")),
      label,
      canvas,
    );
    const context = canvas.getContext("2d");
    const phase = Math.random() * 10;
    let sparks = [];
    let height = 0;
    let level = 0;
    let shown = 0;
    let tip = SPECTRUM[0];
    let lit = false;
    let heat = 0;
    let rocket = null;

    const origin = () => ({
      x: PAD.side + WIDTH / 2,
      y: PAD.top + height - RAIL_BOTTOM - (height - RAIL_TOP - RAIL_BOTTOM) * shown,
    });

    const emit = (x, y, speed, life, options = {}) => {
      if (sparks.length >= LIMIT) return;
      const angle = options.angle ?? random(0, Math.PI * 2);
      const color = Math.random() < 0.65 ? tip : spectrum(Math.random());
      sparks.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life,
        age: 0,
        color,
        size: options.size ?? random(0.8, 1.7),
        drag: options.drag ?? 4,
        gravity: options.gravity ?? 90,
        fork: options.fork ?? false,
        trail: options.trail ?? 0.04,
      });
    };

    const flare = (count) => {
      const { x, y } = origin();
      for (let i = 0; i < count; i++) emit(x, y, random(60, 260), random(0.3, 0.7), { fork: true });
    };

    const explode = ({ x, y }) => {
      for (let i = 0; i < 44; i++) {
        const inner = i % 3 === 0;
        emit(x, y, inner ? random(50, 90) : random(150, 185), random(0.7, 1.15), {
          angle: (i / 44) * Math.PI * 2,
          drag: 2.8,
          gravity: 46,
          size: inner ? 1 : 1.5,
          trail: 0.09,
        });
      }
    };

    return {
      root,
      resize(next) {
        if (next === height) return;
        height = next;
        const ratio = Math.min(devicePixelRatio || 1, 2);
        const width = WIDTH + PAD.side * 2;
        const full = height + PAD.top + PAD.bottom;
        canvas.width = width * ratio;
        canvas.height = full * ratio;
        canvas.style.width = `${width}px`;
        canvas.style.height = `${full}px`;
        context.setTransform(ratio, 0, 0, ratio, 0, 0);
      },
      set(bucket) {
        level = clamp(bucket.remaining);
        if (!clock) shown = level;
        tip = spectrum(1 - level);
        root.style.setProperty("--fuse-level", level);
        root.style.setProperty("--fuse-tip", rgb(tip));
        root.toggleAttribute("data-empty", level === 0);
        label.textContent = bucket.window;
      },
      light(next) {
        const burning = next && level > 0;
        if (burning === lit) return;
        lit = burning;
        root.toggleAttribute("data-lit", lit);
        if (still.matches) return;
        if (lit) flare(34);
        else if (level > 0) rocket = { ...origin(), speed: 230, target: PAD.top - 46 };
      },
      busy: () => lit || sparks.length > 0 || rocket !== null || heat > 0.01,
      tick(now, dt) {
        shown += (level - shown) * Math.min(dt * 7, 1);
        heat += ((lit ? 1 : 0) - heat) * Math.min(dt * 5, 1);
        const time = now / 1000 + phase;
        const flicker = Math.sin(time * 23) * 0.5 + Math.sin(time * 37) * 0.3 + random(-0.2, 0.2);
        root.style.setProperty("--star", (STAR + heat * flicker * 0.05).toFixed(3));
        root.style.setProperty("--angle", `${((now / 1000) * 72) % 360}deg`);
        root.style.setProperty("--twinkle", (0.4 + heat * (0.25 + Math.sin(time * 2) * 0.3)).toFixed(3));
        const { x, y } = origin();
        if (lit) {
          const count = Math.round(random(4, 8));
          for (let i = 0; i < count; i++) {
            emit(x, y, 60 + Math.random() ** 2 * 280, random(0.2, 0.55), {
              fork: Math.random() < 0.3,
            });
          }
          if (Math.random() < 0.3) {
            emit(x, y, random(10, 45), random(0.7, 1.1), { drag: 1, gravity: 110, size: 1, trail: 0.02 });
          }
        }
        if (rocket) {
          rocket.y -= rocket.speed * dt;
          for (let i = 0; i < 3; i++) {
            emit(rocket.x, rocket.y, random(20, 70), random(0.2, 0.45), {
              angle: random(Math.PI * 0.3, Math.PI * 0.7),
            });
          }
          if (rocket.y <= rocket.target) {
            explode(rocket);
            rocket = null;
          }
        }
        context.clearRect(0, 0, WIDTH + PAD.side * 2, height + PAD.top + PAD.bottom);
        context.globalCompositeOperation = "lighter";
        context.lineCap = "round";
        if (heat > 0.01) {
          const radius = 26 + flicker * 5;
          const halo = context.createRadialGradient(x, y, 0, x, y, radius);
          halo.addColorStop(0, rgb(mix(tip, WHITE, 0.5), 0.5 * heat));
          halo.addColorStop(0.35, rgb(tip, 0.24 * heat));
          halo.addColorStop(1, rgb(tip, 0));
          context.fillStyle = halo;
          context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
        }
        const alive = [];
        const forks = [];
        for (const spark of sparks) {
          spark.age += dt;
          if (spark.age >= spark.life) {
            if (spark.fork) forks.push(spark);
            continue;
          }
          const slow = Math.exp(-spark.drag * dt);
          spark.vx *= slow;
          spark.vy = spark.vy * slow + spark.gravity * dt;
          spark.x += spark.vx * dt;
          spark.y += spark.vy * dt;
          const progress = spark.age / spark.life;
          const fade = 1 - progress ** 2;
          context.strokeStyle = rgb(mix(WHITE, spark.color, Math.min(progress * 2, 1)), fade);
          context.lineWidth = spark.size * (1 - progress * 0.5);
          context.beginPath();
          context.moveTo(spark.x - spark.vx * spark.trail, spark.y - spark.vy * spark.trail);
          context.lineTo(spark.x + 0.01, spark.y);
          context.stroke();
          alive.push(spark);
        }
        sparks = alive;
        for (const spark of forks) {
          for (let i = 0; i < 3; i++) emit(spark.x, spark.y, random(30, 75), random(0.1, 0.2), { size: 0.7 });
        }
      },
      clear() {
        sparks = [];
        rocket = null;
        context.clearRect(0, 0, WIDTH + PAD.side * 2, height + PAD.top + PAD.bottom);
      },
    };
  }

  function bucketRow(bucket) {
    const color = rgb(spectrum(1 - bucket.remaining));
    const fill = el("i");
    fill.style.cssText = `width:${bucket.remaining * 100}%;background:${color}`;
    const amount = el("span", "", `${percent(bucket.remaining)} left`);
    if (bucket.remaining <= QUOTA_ALERT) amount.style.color = color;
    const row = el(
      "div",
      "agy-quota-bucket",
      el("div", "agy-quota-line", el("span", "", bucket.name), amount),
      el("div", "agy-quota-bar", fill),
    );
    if (bucket.resetTime) {
      row.append(el("small", "agy-quota-muted", `Resets in ${span(bucket.resetTime - Date.now())}`));
    }
    return row;
  }

  function svg(name, attributes, ...children) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", name);
    Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, value));
    node.append(...children);
    return node;
  }

  function updateButton() {
    const icon = svg(
      "svg",
      { viewBox: "0 0 24 24", width: 14, height: 14, fill: "none", stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round" },
      svg("path", { d: "M20 12a8 8 0 1 1-2.34-5.66L20 8.7M20 4v4.7h-4.7" }),
    );
    const button = el("button", "agy-quota-update", icon);
    button.type = "button";
    button.title = "Update now";
    button.setAttribute("aria-label", "Update quota now");
    button.setAttribute("aria-disabled", String(loading));
    return button;
  }

  function quotaContent(quota) {
    if (!quota) return [];
    const age = Date.now() - quota.updatedAt;
    const updated = age < MINUTE ? "Updated just now" : `Updated ${span(age)} ago`;
    const status = loading ? "Updating" : failed ? "Update failed" : updated;
    return [
      el(
        "div",
        "agy-quota-line",
        el("span", "agy-quota-title", "Quota"),
        el("span", "agy-quota-status agy-quota-muted", status, updateButton()),
      ),
      ...quota.groups.map((group) =>
        el(
          "div",
          "agy-quota-group",
          el("div", "agy-quota-muted", group.name),
          ...group.buckets.map(bucketRow),
        ),
      ),
    ];
  }

  function createPopover(anchor, label, content, action, onOpen) {
    let panel = null;
    let markup = "";
    let timer = 0;

    const close = () => {
      clearTimeout(timer);
      panel?.remove();
      panel = null;
    };

    const leave = () => {
      clearTimeout(timer);
      timer = setTimeout(close, 180);
    };

    const refresh = () => {
      if (!panel) return;
      const children = content();
      if (!children.length) return close();
      const next = children.map((child) => child.outerHTML).join("");
      if (next !== markup) {
        const focused = panel.contains(document.activeElement);
        markup = next;
        panel.replaceChildren(...children);
        if (focused) panel.querySelector("button")?.focus({ preventScroll: true });
      }
      const at = anchor.getBoundingClientRect();
      const box = panel.getBoundingClientRect();
      const left = at.left + at.width / 2 - box.width / 2;
      panel.style.left = `${Math.max(Math.min(left, innerWidth - box.width - 8), 8)}px`;
      panel.style.top = `${Math.max(at.top - box.height - 12, 8)}px`;
    };

    const open = () => {
      clearTimeout(timer);
      if (!panel) {
        panel = el("div", "agy-quota-card");
        panel.setAttribute("role", "dialog");
        panel.setAttribute("aria-label", label);
        panel.addEventListener("mouseenter", () => clearTimeout(timer));
        panel.addEventListener("mouseleave", leave);
        panel.addEventListener("click", (event) => {
          if (event.target.closest("button")) action?.();
        });
        markup = "";
        document.body.append(panel);
        onOpen?.();
      }
      refresh();
    };

    const enter = () => {
      clearTimeout(timer);
      if (!panel) timer = setTimeout(open, 120);
    };

    anchor.addEventListener("mouseenter", enter);
    anchor.addEventListener("mouseleave", leave);
    return {
      close,
      refresh,
      contains: (target) => anchor.contains(target) || Boolean(panel?.contains(target)),
      dispose() {
        close();
        anchor.removeEventListener("mouseenter", enter);
        anchor.removeEventListener("mouseleave", leave);
      },
    };
  }

  function createGroup(card) {
    const fuses = [createFuse(), createFuse()];
    const holder = el("div", "agy-fuses", ...fuses.map((fuse) => fuse.root));
    holder.setAttribute("role", "img");
    fuses.forEach((fuse) => fuse.resize(HEIGHT));
    document.body.append(holder);
    const updateQuota = () => requestQuota(services.cloud, true);
    const hoverQuota = () => {
      if (Date.now() - requested >= HOVER_WAIT) updateQuota();
    };
    const popover = createPopover(holder, "Quota", () => quotaContent(quota), updateQuota, hoverQuota);
    let services = findServices(card);
    let quota = null;
    let buckets = [];
    let clips = [];
    let running = false;

    const findClips = () => {
      const edge = card.getBoundingClientRect().right;
      const found = [];
      for (let node = card.parentElement; node && node !== document.body; node = node.parentElement) {
        if (getComputedStyle(node).overflowX === "visible") continue;
        if (node.getBoundingClientRect().right - edge > 3) found.push(node);
      }
      return found;
    };

    const layout = () => {
      const box = card.getBoundingClientRect();
      const wide = WIDTH * buckets.length + GAP * (buckets.length - 1);
      const limit = Math.min(innerWidth, ...clips.map((node) => node.getBoundingClientRect().right));
      const fits = box.height > 0 && box.right + OFFSET + wide + 8 <= limit;
      holder.hidden = !fits || !buckets.length;
      holder.style.top = `${box.bottom - HEIGHT}px`;
      holder.style.left = `${box.right + OFFSET}px`;
      if (holder.hidden) popover.close();
    };

    const paint = () => {
      if (!services.store || !services.cloud) services = findServices(card);
      quota = readQuota(services.store);
      buckets = quota ? quota.groups[0].buckets.slice(0, 2) : [];
      const finished = running && !card.querySelector(RUNNING);
      running = Boolean(card.querySelector(RUNNING));
      if (finished || !quota || Date.now() - quota.updatedAt > STALE) requestQuota(services.cloud);
      clips = findClips();
      fuses.forEach((fuse, i) => {
        fuse.root.hidden = i >= buckets.length;
        if (buckets[i]) fuse.set(buckets[i]);
        fuse.light(running && i < buckets.length);
      });
      holder.setAttribute(
        "aria-label",
        buckets.map((item) => `${item.name} ${percent(item.remaining)} left`).join(", "),
      );
      layout();
      popover.refresh();
    };

    const resize = new ResizeObserver(layout);
    resize.observe(card);
    return {
      fuses,
      paint,
      layout,
      popover,
      visible: () => !holder.hidden,
      dispose() {
        popover.dispose();
        resize.disconnect();
        holder.remove();
      },
    };
  }

  function tick() {
    const now = performance.now();
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    let busy = false;
    for (const group of groups.values()) {
      if (!group.visible()) continue;
      group.layout();
      for (const fuse of group.fuses) {
        if (!fuse.busy()) continue;
        busy = true;
        fuse.tick(now, dt);
      }
    }
    if (!busy) updateClock();
  }

  function updateClock() {
    const active =
      !document.hidden &&
      !still.matches &&
      [...groups.values()].some((group) => group.visible() && group.fuses.some((fuse) => fuse.busy()));
    if (active && !clock) {
      last = performance.now();
      clock = setInterval(tick, FRAME);
    }
    if (!active && clock) {
      clearInterval(clock);
      clock = 0;
      groups.forEach((group) => group.fuses.forEach((fuse) => fuse.clear()));
    }
  }

  function refresh() {
    groups.forEach((group) => group.paint());
    updateClock();
  }

  function schedule() {
    if (!scanTimer && !disposed) scanTimer = setTimeout(scan, 120);
  }

  function scan() {
    scanTimer = 0;
    for (const [card, group] of groups) {
      if (card.isConnected) continue;
      group.dispose();
      groups.delete(card);
    }
    for (const card of document.querySelectorAll(CARD)) {
      if (!groups.has(card)) groups.set(card, createGroup(card));
    }
    refresh();
  }

  const popovers = () => [...groups.values()].map((group) => group.popover);
  const closeAll = () => popovers().forEach((popover) => popover.close());
  const onPointer = (event) => {
    popovers().forEach((popover) => {
      if (!popover.contains(event.target)) popover.close();
    });
  };
  const onKey = (event) => {
    if (event.key === "Escape") closeAll();
  };
  const onResize = () => {
    closeAll();
    groups.forEach((group) => group.layout());
    updateClock();
  };
  const observer = new MutationObserver((records) => {
    const own = (node) => node instanceof Element && node.closest(".agy-fuses, .agy-quota-card, .agy-ring, .agy-context-card");
    if (!scanTimer && !records.every((record) => own(record.target))) schedule();
  });
  observer.observe(document.body, { childList: true, subtree: true });
  document.addEventListener("pointerdown", onPointer, true);
  document.addEventListener("keydown", onKey, true);
  document.addEventListener("visibilitychange", updateClock);
  window.addEventListener("resize", onResize);
  still.addEventListener("change", updateClock);
  const minute = setInterval(refresh, 30000);

  window[KEY] = {
    dispose() {
      disposed = true;
      observer.disconnect();
      clearTimeout(scanTimer);
      clearInterval(minute);
      clearInterval(clock);
      document.removeEventListener("pointerdown", onPointer, true);
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("visibilitychange", updateClock);
      window.removeEventListener("resize", onResize);
      still.removeEventListener("change", updateClock);
      groups.forEach((group) => group.dispose());
      style.remove();
      delete window[KEY];
    },
  };
  scan();
  return `mounted ${groups.size}`;
})();

(() => {
  const KEY = "__agyContextRing";
  if (window[KEY]) window[KEY].dispose();

  const CARD = '[id="antigravity.agentSidePanelInputBox"] > .surface-composer-card';
  const FOOTER = ".agy-composer-footer";
  const OFFICIAL = '[data-testid="context-usage-indicator"]';
  const RUNNING = '[data-testid="input-cancel-button"]';
  const SPECTRUM = [
    [127, 227, 255],
    [166, 180, 255],
    [205, 155, 255],
    [238, 143, 242],
    [255, 143, 196],
  ];
  const CHAT_MESSAGES = 7;
  const START_WAIT = 5000;
  const rings = new Map();
  let scanTimer = 0;
  let disposed = false;

  const rgb = (color, alpha = 1) => `rgb(${color.map(Math.round).join(" ")} / ${alpha})`;
  const mix = (from, to, amount) => from.map((value, i) => value + (to[i] - value) * amount);
  const clamp = (value) => Math.min(Math.max(value, 0), 1);

  function spectrum(amount) {
    const at = clamp(amount) * (SPECTRUM.length - 1);
    const index = Math.min(Math.floor(at), SPECTRUM.length - 2);
    return mix(SPECTRUM[index], SPECTRUM[index + 1], at - index);
  }

  const style = document.createElement("style");
  style.textContent = `
    .agy-ring {
      display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; width: 28px; height: 28px; padding: 0; border: 0; border-radius: 50%;
      background: none; color: var(--muted-foreground, #b8c2e8); cursor: pointer;
    }
    .agy-ring[aria-disabled="true"] { cursor: default; }
    .agy-ring:hover { background: var(--secondary, rgb(255 255 255 / 0.08)); }
    .agy-ring:focus-visible { outline: 2px solid var(--primary, #a6b4ff); }
    .agy-ring svg { display: block; transform: rotate(-90deg); }
    .agy-ring circle { fill: none; stroke: currentColor; stroke-width: 2; }
    .agy-ring circle:first-child { opacity: 0.25; }
    .agy-ring circle:last-child { stroke-linecap: round; transition: stroke-dasharray 320ms ease-out; }
    .agy-ring[data-empty] circle:last-child { display: none; }
    ${OFFICIAL}:has(+ .agy-ring) { display: none !important; }
    .agy-context-card {
      position: fixed; z-index: 9000; width: 270px; max-width: calc(100vw - 16px); max-height: calc(100vh - 16px); overflow-y: auto; box-sizing: border-box; padding: 14px;
      border: 1px solid var(--border, #c4ceff38); border-radius: 14px; color: var(--foreground, #f6f4ff); background: var(--card, #151c3e);
      box-shadow: 0 16px 40px rgb(3 5 18 / 0.55); font-size: 13px; line-height: 1.4; font-variant-numeric: tabular-nums;
    }
    .agy-context-line { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .agy-context-title { font-weight: 600; }
    .agy-context-muted { color: color-mix(in srgb, currentColor 68%, transparent); }
    .agy-context-split { display: flex; gap: 2px; height: 6px; margin: 10px 0; overflow: hidden; border-radius: 3px; background: rgb(255 255 255 / 0.12); }
    .agy-context-name { display: flex; align-items: center; gap: 8px; }
    .agy-context-name i { width: 8px; height: 8px; border-radius: 50%; }
    .agy-context-note { margin: 10px 0 0; font-size: 12px; }
    @media (prefers-reduced-motion: reduce) { .agy-ring circle { transition: none !important; } }
  `;
  document.head.append(style);

  function* fibers(node) {
    const key = Object.keys(node).find((name) => name.startsWith("__reactFiber$"));
    for (let fiber = key && node[key]; fiber; fiber = fiber.return) yield fiber;
  }

  function findStates(node) {
    for (const fiber of fibers(node)) {
      const value = fiber.memoizedProps?.value;
      try {
        if (typeof value?.peek === "function" && typeof value.listen === "function") return value;
      } catch {}
    }
    return null;
  }

  function currentPath(node) {
    const chain = [...fibers(node)];
    let current = chain.at(-1)?.stateNode?.current;
    if (!current) return [];
    const path = [current];
    for (let i = chain.length - 2; i >= 0; i--) {
      let child = current.child;
      while (child && child !== chain[i] && child !== chain[i].alternate) child = child.sibling;
      if (!child) return [];
      path.unshift(child);
      current = child;
    }
    return path;
  }

  function findConversation(card, states) {
    if (!states) return null;
    for (const { memoizedProps: props } of currentPath(card)) {
      const id = props?.conversationId ?? props?.cascadeId;
      const provider = typeof id === "string" && id ? states.peek(id) : null;
      if (provider) return provider;
    }
    return null;
  }

  function findComposer(card) {
    for (const { memoizedProps: props } of currentPath(card)) {
      if (props && "slashCommandItems" in props && "sendQueuedMessage" in props) return props;
    }
    return null;
  }

  function findCompact(composer) {
    const items = composer?.slashCommandItems;
    if (!Array.isArray(items)) return null;
    return items.find((item) => item?.info?.name?.toLowerCase() === "compact")?.info || null;
  }

  function compactStatus(composer, context, phase, running) {
    if (!context) return { ready: false, note: "" };
    if (phase === "sending" || phase === "compacting") return { ready: false, note: "Compacting" };
    if (running) return { ready: false, note: "Compact is available when the agent is idle" };
    if (!findCompact(composer) || typeof composer.sendQueuedMessage !== "function") {
      return { ready: false, note: "Compact is not available here" };
    }
    if (composer.sendDisabledReason || composer.isConvoLoading) {
      return { ready: false, note: "Compact is not available right now" };
    }
    return { ready: true, note: phase === "failed" ? "Compact failed, click to retry" : "Click to compact" };
  }

  function sendCompact(composer) {
    const command = {
      $typeName: "exa.codeium_common_pb.SlashCommandScopeItem",
      info: findCompact(composer),
      argumentValues: {},
    };
    const scope = {
      $typeName: "exa.codeium_common_pb.ContextScopeItem",
      scopeItem: { case: "slashCommand", value: command },
    };
    const item = {
      $typeName: "exa.codeium_common_pb.TextOrScopeItem",
      chunk: { case: "item", value: scope },
    };
    const message = {
      items: [item],
      media: [],
      artifactComments: [],
      fileDiffComments: [],
      fileComments: [],
      tags: [],
    };
    return composer.sendQueuedMessage(message, undefined, "send-now");
  }

  function readContext(provider) {
    const usage = provider?.getState()?.contextWindowUsage;
    const used = Number(usage?.estimatedTokensUsed);
    const max = Number(usage?.maxContextTokens);
    if (!(used > 0 && max > 0)) return null;
    const conversation = (usage.tokenGroups || [])
      .filter((group) => group.type === CHAT_MESSAGES)
      .reduce((total, group) => total + Number(group.numTokens), 0);
    return { used, max, instructions: used - Math.min(conversation, used) };
  }

  const percent = (value) => {
    const amount = clamp(value) * 100;
    return `${amount > 0 && amount < 1 ? 1 : Math.round(amount)}%`;
  };

  function tokens(value) {
    const trim = (number) => number.toFixed(1).replace(/\.0$/, "");
    if (value < 1000) return String(Math.round(value));
    return value < 999950 ? `${trim(value / 1000)}K` : `${trim(value / 1000000)}M`;
  }

  function el(tag, className, ...children) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.append(...children);
    return node;
  }

  function svg(name, attributes, ...children) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", name);
    Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, value));
    node.append(...children);
    return node;
  }

  function createRing() {
    const arc = svg("circle", { cx: 8, cy: 8, r: 6, pathLength: 100 });
    const track = svg("circle", { cx: 8, cy: 8, r: 6 });
    const root = el("button", "agy-ring", svg("svg", { viewBox: "0 0 16 16", width: 14, height: 14 }, track, arc));
    root.type = "button";
    root.addEventListener("mousedown", (event) => event.preventDefault());
    return {
      root,
      paint(context, ready) {
        const used = context ? clamp(context.used / context.max) : 0;
        root.toggleAttribute("data-empty", !context);
        root.style.color = context ? rgb(spectrum(used)) : "";
        arc.setAttribute("stroke-dasharray", `${used * 100} 100`);
        const label = context ? `Context ${percent(used)} used` : "Context usage";
        root.setAttribute("aria-label", ready ? `${label}, compact conversation` : label);
        root.setAttribute("aria-disabled", String(!ready));
      },
    };
  }

  function contextContent(context, status) {
    const heading = el("span", "agy-context-title", "Context");
    if (!context) {
      return [heading, el("p", "agy-context-note agy-context-muted", "No usage reported yet")];
    }
    const used = context.used / context.max;
    const amount = el("span", "", `${percent(used)} used`);
    amount.style.color = rgb(spectrum(used));
    const title = el("div", "agy-context-line", heading, amount);
    const bar = el("div", "agy-context-split");
    const rows = [
      ["Instructions and tools", context.instructions, rgb(SPECTRUM[0])],
      ["Conversation", context.used - context.instructions, rgb(SPECTRUM[2])],
      ["Free", Math.max(context.max - context.used, 0), "rgb(255 255 255 / 0.22)"],
    ].map(([name, count, color], i) => {
      const swatch = el("i");
      swatch.style.background = color;
      if (i < 2) {
        const piece = el("i");
        piece.style.cssText = `width:${(count / context.max) * 100}%;background:${color}`;
        bar.append(piece);
      }
      return el(
        "div",
        "agy-context-line",
        el("span", "agy-context-name", swatch, name),
        el("span", "", tokens(count)),
      );
    });
    const note = `${tokens(context.used)} / ${tokens(context.max)} tokens`;
    return [
      title,
      bar,
      ...rows,
      el("p", "agy-context-note agy-context-muted", note),
      el("p", "agy-context-note", status.note),
    ];
  }

  function createPopover(anchor, label, content) {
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
        markup = next;
        panel.replaceChildren(...children);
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
        panel = el("div", "agy-context-card");
        panel.setAttribute("role", "dialog");
        panel.setAttribute("aria-label", label);
        panel.addEventListener("mouseenter", () => clearTimeout(timer));
        panel.addEventListener("mouseleave", leave);
        markup = "";
        document.body.append(panel);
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

  function attachRing(card) {
    const ring = createRing();
    const popover = createPopover(ring.root, "Context", () => contextContent(context, status));
    let states = null;
    let conversation = null;
    let subscription = null;
    let context = null;
    let phase = "";
    let started = false;
    let sentAt = 0;
    let status = compactStatus(null, null, phase);

    const placeRing = () => {
      const tools = card.querySelector(FOOTER)?.lastElementChild;
      const actions = tools?.lastElementChild;
      if (!actions || actions === ring.root) return ring.root.remove();
      if (ring.root.nextElementSibling !== actions) tools.insertBefore(ring.root, actions);
    };

    const paint = () => {
      if (!states) states = findStates(card);
      const found = findConversation(card, states);
      if (found !== conversation) {
        subscription?.dispose?.();
        conversation = found;
        phase = "";
        subscription = conversation?.onDidChange?.(schedule);
      }
      context = readContext(conversation);
      const composer = findComposer(card);
      const active = Boolean(composer?.isRunning || card.querySelector(RUNNING));
      if (active) started = true;
      else if (phase === "compacting" && (started || Date.now() - sentAt > START_WAIT)) phase = "";
      status = compactStatus(composer, context, phase, active);
      ring.paint(context, status.ready);
      placeRing();
      if (ring.root.isConnected) popover.refresh();
      else popover.close();
    };

    const compact = async () => {
      paint();
      if (!status.ready) return;
      phase = "sending";
      started = false;
      try {
        const sent = sendCompact(findComposer(card));
        paint();
        const result = await sent;
        phase = result?.status === "sent" ? "compacting" : result?.status === "failed" ? "failed" : "";
        sentAt = Date.now();
        setTimeout(schedule, START_WAIT + 100);
      } catch {
        phase = "failed";
      }
      if (!disposed) schedule();
    };
    ring.root.addEventListener("click", compact);

    return {
      paint,
      popover,
      dispose() {
        popover.dispose();
        subscription?.dispose?.();
        ring.root.remove();
      },
    };
  }

  function refresh() {
    rings.forEach((ring) => ring.paint());
  }

  function schedule() {
    if (!scanTimer && !disposed) scanTimer = setTimeout(scan, 120);
  }

  function scan() {
    scanTimer = 0;
    for (const [card, ring] of rings) {
      if (card.isConnected) continue;
      ring.dispose();
      rings.delete(card);
    }
    for (const card of document.querySelectorAll(CARD)) {
      if (!rings.has(card)) rings.set(card, attachRing(card));
    }
    refresh();
  }

  const closeAll = () => rings.forEach((ring) => ring.popover.close());
  const onPointer = (event) => {
    rings.forEach(({ popover }) => {
      if (!popover.contains(event.target)) popover.close();
    });
  };
  const onKey = (event) => {
    if (event.key === "Escape") closeAll();
  };
  const observer = new MutationObserver((records) => {
    const own = (node) => node instanceof Element && node.closest(".agy-fuses, .agy-quota-card, .agy-ring, .agy-context-card");
    if (!scanTimer && !records.every((record) => own(record.target))) schedule();
  });
  observer.observe(document.body, { childList: true, subtree: true });
  document.addEventListener("pointerdown", onPointer, true);
  document.addEventListener("keydown", onKey, true);
  window.addEventListener("resize", closeAll);
  const minute = setInterval(refresh, 30000);

  window[KEY] = {
    dispose() {
      disposed = true;
      observer.disconnect();
      clearTimeout(scanTimer);
      clearInterval(minute);
      document.removeEventListener("pointerdown", onPointer, true);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", closeAll);
      rings.forEach((ring) => ring.dispose());
      style.remove();
      delete window[KEY];
    },
  };
  scan();
  return `mounted ${rings.size}`;
})();

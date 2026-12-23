/* ============ sticky notes — PL-style slide instructions ============ */
(function () {
  if (!(window.VSTD && location.protocol.indexOf("http") === 0)) return;
  if (window.__vme && window.__vme.editable !== true) return;
  const P = () => window.VSTDP;
  let loadVersion = 0;
  let pad,
    ta,
    list,
    refDesc = "",
    point = null,
    saving = false;
  const pins = document.createElement("div");
  pins.className = "annotation-pins";
  document.body.appendChild(pins);
  const PICK =
    ".s-title,.s-lead,.src,.card,.colcard,.chev,.demoslot,.icontile,.pill,.todo,.kpi,.statxl,.headband,.bh,li,ul,table,svg,img,.term,.phone,[data-edit]";
  function curId() {
    const a = document.querySelector("#frame > .slide.active");
    return a && a.dataset.vstd;
  }
  function describe(el) {
    if (el.tagName === "IMG") {
      const src = (el.getAttribute("src") || "").split("/").pop();
      return "the image " + (src || "(inline)");
    }
    if (el.tagName === "SVG" || el.tagName === "svg")
      return "the chart/graphic (svg)";
    const cls =
      el.classList && el.classList[0] ? "." + el.classList[0] + " " : "";
    const t = (el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 70);
    return (
      (cls || el.tagName.toLowerCase() + " ") +
      (t ? '"' + t + (t.length >= 70 ? "…" : "") + '"' : "")
    );
  }
  function clearRef() {
    refDesc = "";
    point = null;
    if (pad) {
      const c = pad.querySelector(".ref");
      c.style.display = "none";
      pad.querySelector(".aim").style.display = "block";
    }
  }
  function coordinates(el, x, y) {
    const slide = P().slideEl().getBoundingClientRect(),
      rect = el.getBoundingClientRect();
    const percent = (value, start, length) =>
      Math.min(100, Math.max(0, (100 * (value - start)) / length));
    return [
      percent(x ?? rect.left + rect.width / 2, slide.left, slide.width),
      percent(y ?? rect.top + rect.height / 2, slide.top, slide.height),
    ];
  }
  function setRef(el, x, y) {
    refDesc = describe(el);
    point = coordinates(el, x, y);
    place(pad, point);
    const c = pad.querySelector(".ref");
    c.querySelector("span").textContent = "Re: " + refDesc;
    c.style.display = "flex";
    pad.querySelector(".aim").style.display = "none";
  }
  function place(node, at) {
    const rect = P().slideEl().getBoundingClientRect();
    const x = rect.left + (rect.width * at[0]) / 100,
      y = rect.top + (rect.height * at[1]) / 100;
    if (node === pad) {
      const left = Math.max(8, Math.min(x, innerWidth - pad.offsetWidth - 12));
      const top = Math.max(
        56,
        Math.min(y, innerHeight - pad.offsetHeight - 12),
      );
      pad.style.setProperty("--vstd-pin-x", x - left + "px");
      pad.style.setProperty("--vstd-pin-y", y - top + "px");
      node.style.left = left + "px";
      node.style.top = top + "px";
    } else {
      node.style.left = x + "px";
      node.style.top = y + "px";
    }
  }
  function targetAt(el) {
    const slide = P().slideEl();
    if (!el || !slide.contains(el) || el === slide) return null;
    return el.closest(PICK) || el;
  }
  function pickListener(e) {
    if (
      !pad ||
      pad.style.display !== "block" ||
      !document.body.classList.contains("editmode")
    )
      return;
    const target = targetAt(e.target);
    if (!target) return;
    e.preventDefault();
    e.stopPropagation();
    setRef(target, e.clientX, e.clientY);
  }
  function makeDraggable(handle, line) {
    const node = line ? handle : pad;
    let pointer = null,
      start,
      moved;
    if (line)
      handle.onclick = (e) => {
        if (!moved || !e.detail) P().toast(handle.title, 7000);
      };
    handle.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || saving) return;
      moved = false;
      start = [e.clientX, e.clientY];
      pointer = e.pointerId;
      handle.setPointerCapture(pointer);
      e.preventDefault();
    });
    handle.addEventListener("pointermove", (e) => {
      if (e.pointerId !== pointer) return;
      if (!moved && Math.hypot(e.clientX - start[0], e.clientY - start[1]) < 3)
        return;
      moved = true;
      node.style.setProperty("--vstd-pin-x", "0px");
      node.style.setProperty("--vstd-pin-y", "0px");
      node.style.left = e.clientX + "px";
      node.style.top = e.clientY + "px";
    });
    const restore = line ? positionPins : resetPosition;
    handle.addEventListener("pointerup", (e) => {
      if (e.pointerId !== pointer) return;
      pointer = null;
      if (!moved) return;
      const target = targetAt(
        document
          .elementsFromPoint(e.clientX, e.clientY)
          .find((el) => P().slideEl().contains(el)),
      );
      if (!target) return restore();
      if (line) {
        void saveNote(
          describe(target),
          coordinates(target, e.clientX, e.clientY),
          line,
        );
      } else setRef(target, e.clientX, e.clientY);
    });
    handle.addEventListener("pointercancel", () => {
      pointer = null;
      restore();
    });
  }
  function resetPosition() {
    if (point) place(pad, point);
    else place(pad, [50, 65]);
  }
  function ui() {
    if (pad) return;
    pad = document.createElement("div");
    pad.id = "stickyPad";
    pad.innerHTML =
      '<h4 class="annotation-handle" title="Drag to point at an object">Note to agent</h4>' +
      '<div class="ref"><span></span><b title="clear">&times;</b></div>' +
      '<div class="aim">Drag this note onto a slide item or click the item to target it.</div>' +
      '<div class="open-notes"></div>' +
      '<textarea placeholder="What should change on this slide?&#10;e.g. Make the title punchier; swap the left chart for a 2x2; add the JPMorgan number"></textarea>' +
      '<div class="row"><span class="hint">&#8984;&#9166; to queue &middot; Esc to close</span><button>Queue edit</button></div>';
    document.body.appendChild(pad);
    makeDraggable(pad.querySelector(".annotation-handle"));
    ta = pad.querySelector("textarea");
    list = pad.querySelector(".open-notes");
    pad.addEventListener("keydown", (e) => e.stopPropagation());
    pad.querySelector("button").addEventListener("click", submit);
    pad.querySelector(".ref b").addEventListener("click", clearRef);
    document.addEventListener("click", pickListener, true);
    ta.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      }
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        submit();
      }
    });
    setInterval(refreshBadge, 5000);
    document.addEventListener("vstd:slide", () => {
      close();
      ta.value = "";
      refreshBadge();
      void loadOpen();
    });
    document.addEventListener("vstd:edit-mode", () => {
      close();
      void loadOpen();
    });
    window.addEventListener("resize", () => {
      resetPosition();
      positionPins();
    });
    window.addEventListener("vstd:annotation-layout", () => {
      resetPosition();
      positionPins();
    });
    void loadOpen();
    refreshBadge();
  }
  function refreshBadge() {
    const hb = document.getElementById("hudSticky");
    if (!hb) return;
    const st = (window.__vpendingState && window.__vpendingState()) || {};
    const p = (st.pending || {})[curId()] || [];
    hb.classList.toggle("pending", p.length > 0);
  }
  async function loadOpen() {
    const version = ++loadVersion;
    list.replaceChildren();
    pins.replaceChildren();
    const id = curId();
    if (!id || !document.body.classList.contains("editmode")) return;
    try {
      const r = await fetch("/api/deck/" + window.VSTD.deck + "/slide/" + id);
      if (!r.ok) throw Error("Slide unavailable");
      const j = await r.json();
      const m = (j.companion || "").match(
        /## Edit requests\n([\s\S]*?)(?=\n## |$)/,
      );
      if (
        version !== loadVersion ||
        !m ||
        id !== curId() ||
        !document.body.classList.contains("editmode")
      )
        return;
      m[1]
        .split("\n")
        .filter((l) => l.startsWith("- ") && !l.startsWith("- resolved:"))
        .forEach((line) => {
          const marker = line.match(
            / <!-- vstd-annotation:([\d.]+),([\d.]+) -->$/,
          );
          const text = line.slice(2, marker?.index ?? line.length);
          const row = document.createElement("div");
          row.textContent = text;
          list.appendChild(row);
          if (!marker) return;
          const pin = document.createElement("button");
          pin.type = "button";
          pin.className = "annotation-pin";
          pin.textContent = "•";
          pin.title = text;
          pin.setAttribute("aria-label", text);
          pin.dataset.point = marker.slice(1).join(",");
          makeDraggable(pin, line);
          pins.appendChild(pin);
        });
      resetPosition();
      positionPins();
    } catch (_) {}
  }
  function positionPins() {
    pins
      .querySelectorAll("[data-point]")
      .forEach((pin) => place(pin, pin.dataset.point.split(",").map(Number)));
  }
  function toggle() {
    pad.style.display === "block" ? close() : open();
  }
  function open() {
    if (!curId()) {
      P().toast("This slide has no id — save it first");
      return;
    }
    pad.style.display = "block";
    const target = P().selectedObject();
    if (target) setRef(target);
    else resetPosition();
    void loadOpen();
    ta.focus();
  }
  function close() {
    pad.style.display = "none";
    ta.blur();
    clearRef();
    document.dispatchEvent(new Event("vstd:interactionend"));
  }
  async function submit() {
    const text = ta.value.trim();
    if (!text || saving) return;
    if (!point) {
      P().toast("Drag the note onto an item first");
      return;
    }
    await saveNote(refDesc, point, null, text);
  }
  async function saveNote(desc, at, previous, text) {
    if (saving) return;
    saving = true;
    pad.querySelector("button").disabled = true;
    const id = curId(),
      deck = window.VSTD.deck;
    try {
      const r = await fetch("/api/deck/" + deck + "/slide/" + id);
      if (!r.ok) throw Error("Slide unavailable");
      const j = await r.json();
      const m = (j.companion || "").match(
        /## Edit requests\n([\s\S]*?)(?=\n## |$)/,
      );
      const prev = m?.[1].trimEnd() || "";
      const marker =
        " <!-- vstd-annotation:" +
        at.map((value) => value.toFixed(2)).join(",") +
        " -->";
      const target = desc.replace(/\): /g, ") – ").replace(/[\r\n]/g, " ");
      let body;
      if (previous) {
        // Only retarget the exact unresolved bullet the user dragged. Never
        // reinsert a request that has since been changed or resolved.
        const lines = prev.split("\n");
        const index = lines.indexOf(previous);
        const parts = previous.match(
          /^(- \d{4}-\d\d-\d\d \(sticky note — re: ).*?(\): .*) <!-- vstd-annotation:[\d.,]+ -->$/,
        );
        if (index < 0 || !parts) throw Error("Note changed. Reopen to review.");
        lines[index] = parts[1] + target + parts[2] + marker;
        body = lines.join("\n");
      } else {
        body =
          (prev ? prev + "\n" : "") +
          "- " +
          new Date().toISOString().slice(0, 10) +
          " (sticky note — re: " +
          target +
          "): " +
          text.replace(/[\r\n]+/g, " ") +
          marker;
      }
      window.__selfSave = Date.now();
      const base = j.companion || "";
      const section = "## Edit requests\n" + body + "\n";
      const markdown = m
        ? base.replace(m[0], () => section)
        : base.trimEnd() + "\n\n" + section;
      const pr = await window.__vwrite(
        "/api/deck/" + deck + "/slide/" + id + "/companion",
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ base, markdown }),
        },
      );
      window.__selfSave = Date.now();
      if (!pr.ok) throw new Error("save " + pr.status);
      if (!previous && curId() === id) {
        ta.value = "";
        close();
      }
      P().toast(
        previous ? "Note moved" : "Note queued — agent will pick it up",
      );
      if (window.__vreportHostedSync) window.__vreportHostedSync();
      loadOpen();
      refreshBadge();
      if (window.__vprogApply) setTimeout(window.__vprogApply, 300);
    } catch (err) {
      P().toast("Note failed: " + err.message);
      if (previous) void loadOpen();
    } finally {
      saving = false;
      pad.querySelector("button").disabled = false;
    }
  }
  window.__stickyToggle = () => {
    if (
      window.VSTDPresenterControl() &&
      document.body.classList.contains("editmode")
    ) {
      ui();
      toggle();
    }
  };
  setTimeout(ui, 600);
})();

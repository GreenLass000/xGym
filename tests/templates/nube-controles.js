(function () {
  "use strict";

  const defaults = { shape: "original", size: 100, speed: 1, amplitude: 100 };
  const storageKey = "forma-cloud-settings";
  const featuredIds = [
    "original",
    "nube-nube-apilada",
    "nube-masa-media-luna",
    "nube-masa-doble-lobulo",
    "nube-onda-valle-profundo",
    "nube-velo-bruma",
  ];

  window.mountCloudControls = function ({ host, target, standalone }) {
    const shapes = Array.isArray(window.NUBES) ? window.NUBES : [];
    let settings = { ...defaults };
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (saved && shapes.some((shape) => shape.id === saved.shape))
        settings.shape = saved.shape;
      for (const [key, min, max] of [
        ["size", 40, 150],
        ["speed", 0.1, 3],
        ["amplitude", 0, 140],
      ]) {
        if (
          saved &&
          typeof saved[key] === "number" &&
          Number.isFinite(saved[key]) &&
          saved[key] >= min &&
          saved[key] <= max
        )
          settings[key] = saved[key];
      }
    } catch (_) {}

    const root = document.createElement("section");
    root.className =
      "cloud-editor" + (standalone ? " cloud-editor--standalone" : "");
    root.setAttribute("aria-label", "Controles de la nube");
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "cloud-toggle";
    toggle.textContent = "Ajustar nube";
    toggle.setAttribute("aria-expanded", String(!standalone));
    const panel = document.createElement("div");
    panel.className = "cloud-panel";
    if (standalone) panel.hidden = true;
    const adjustments = document.createElement("div");
    adjustments.className = "cloud-adjustments";
    const header = document.createElement("div");
    header.className = "cloud-panel-header";
    header.innerHTML = "<h3>Personalizar</h3>";
    if (standalone) {
      const close = document.createElement("button");
      close.type = "button";
      close.className = "cloud-close";
      close.setAttribute("aria-label", "Cerrar ajustes");
      close.innerHTML =
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
      close.addEventListener("click", closePanel);
      header.append(close);
    }
    const title = document.createElement("div");
    title.className = "cloud-label";
    const titleText = document.createElement("span");
    titleText.textContent = "Silueta";
    const selectedName = document.createElement("span");
    selectedName.className = "cloud-selected-name";
    title.append(titleText, selectedName);
    const grid = document.createElement("div");
    grid.className = "cloud-shapes";
    const browse = document.createElement("button");
    browse.type = "button";
    browse.className = "cloud-browse";
    browse.innerHTML =
      'Ver todas las siluetas <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
    const catalog = document.createElement("div");
    catalog.className = "cloud-catalog";
    catalog.hidden = true;
    const back = document.createElement("button");
    back.type = "button";
    back.className = "cloud-back";
    back.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg> Volver a ajustes';
    const all = document.createElement("div");
    all.className = "cloud-all";
    catalog.append(back, all);
    const buttons = [];

    function send() {
      try {
        localStorage.setItem(storageKey, JSON.stringify(settings));
      } catch (_) {}
      const destination = target ? target.contentWindow : window;
      if (destination)
        destination.postMessage({ type: "cloud-settings", ...settings }, "*");
    }
    function syncButtons() {
      selectedName.textContent =
        shapes.find((shape) => shape.id === settings.shape)?.name || "Circular";
      buttons.forEach(({ button, shape }) => {
        const selected = shape.id === settings.shape;
        button.classList.toggle("is-selected", selected);
        button.setAttribute("aria-pressed", String(selected));
      });
    }
    function shapeButton(shape, showName) {
      const button = document.createElement("button");
      button.type = "button";
      button.className =
        "cloud-shape" + (showName ? " cloud-shape--named" : "");
      button.title = shape.name;
      button.setAttribute("aria-label", shape.name);
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 256 120");
      svg.setAttribute("aria-hidden", "true");
      const path = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "path",
      );
      path.setAttribute("d", shape.d);
      path.setAttribute("fill-rule", "evenodd");
      svg.append(path);
      button.append(svg);
      if (showName) {
        const name = document.createElement("span");
        name.textContent = shape.name;
        button.append(name);
      }
      button.addEventListener("click", () => {
        settings.shape = shape.id;
        syncButtons();
        send();
      });
      buttons.push({ button, shape });
      return button;
    }
    featuredIds.forEach((id) => {
      const shape = shapes.find((item) => item.id === id);
      if (shape) grid.append(shapeButton(shape, false));
    });
    const groups = new Map();
    shapes.forEach((shape) => {
      const group = shape.group || "Siluetas";
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push(shape);
    });
    groups.forEach((items, name) => {
      const section = document.createElement("section");
      const heading = document.createElement("h4");
      heading.textContent = name;
      const groupGrid = document.createElement("div");
      groupGrid.className = "cloud-shapes";
      items.forEach((shape) => groupGrid.append(shapeButton(shape, true)));
      section.append(heading, groupGrid);
      all.append(section);
    });
    syncButtons();

    const sliders = document.createElement("div");
    sliders.className = "cloud-sliders";
    const inputs = {};
    [
      ["size", "Tamaño", 40, 150, 1],
      ["speed", "Velocidad", 0.1, 3, 0.1],
      ["amplitude", "Amplitud", 0, 140, 1],
    ].forEach(([key, label, min, max, step]) => {
      const row = document.createElement("label");
      row.className = "cloud-slider";
      const top = document.createElement("span");
      top.className = "cloud-slider-top";
      const caption = document.createElement("span");
      caption.textContent = label;
      const value = document.createElement("span");
      top.append(caption, value);
      const input = document.createElement("input");
      input.type = "range";
      input.min = min;
      input.max = max;
      input.step = step;
      input.value = settings[key];
      input.setAttribute("aria-label", label);
      function update() {
        const number =
          key === "speed"
            ? settings[key].toFixed(1).replace(".", ",")
            : String(settings[key]);
        value.textContent = number + (key === "speed" ? "×" : "%");
        input.setAttribute(
          "aria-valuetext",
          number + (key === "speed" ? " veces" : " por ciento"),
        );
        input.style.setProperty(
          "--fill",
          ((settings[key] - min) / (max - min)) * 100 + "%",
        );
      }
      input.addEventListener("input", () => {
        settings[key] = Number(input.value);
        update();
        send();
      });
      inputs[key] = { input, update };
      update();
      row.append(top, input);
      sliders.append(row);
    });
    const reset = document.createElement("button");
    reset.type = "button";
    reset.className = "cloud-reset";
    reset.textContent = "Restablecer";
    reset.addEventListener("click", () => {
      settings = { ...defaults };
      Object.keys(inputs).forEach((key) => {
        inputs[key].input.value = settings[key];
        inputs[key].update();
      });
      syncButtons();
      send();
    });
    function closeCatalog() {
      catalog.hidden = true;
      adjustments.hidden = false;
      browse.focus();
    }
    function closePanel() {
      panel.hidden = true;
      document.body.classList.remove("cloud-settings-open");
      toggle.setAttribute("aria-expanded", "false");
      toggle.focus();
    }
    browse.addEventListener("click", () => {
      adjustments.hidden = true;
      catalog.hidden = false;
      back.focus();
    });
    back.addEventListener("click", closeCatalog);
    toggle.addEventListener("click", () => {
      if (!panel.hidden) {
        closePanel();
        return;
      }
      panel.hidden = false;
      if (standalone) document.body.classList.add("cloud-settings-open");
      toggle.setAttribute("aria-expanded", "true");
    });
    document.addEventListener("keydown", (event) => {
      if (
        event.key !== "Escape" ||
        !panel.getClientRects().length ||
        getComputedStyle(panel).visibility === "hidden"
      )
        return;
      if (!catalog.hidden && !panel.hidden) {
        event.preventDefault();
        event.stopImmediatePropagation();
        closeCatalog();
      } else if (standalone && !panel.hidden) {
        event.preventDefault();
        event.stopImmediatePropagation();
        closePanel();
      }
    });
    adjustments.append(header, sliders, title, grid, browse, reset);
    panel.append(adjustments, catalog);
    if (standalone) {
      document.body.classList.add("cloud-standalone");
      const toolbar = document.createElement("div");
      toolbar.className = "cloud-toolbar";
      const playback = document.createElement("button");
      playback.type = "button";
      playback.className = "cloud-playback";
      function syncPlayback() {
        const playing =
          document.documentElement.classList.contains("motion-playing");
        playback.setAttribute(
          "aria-label",
          playing ? "Pausar nube" : "Reproducir nube",
        );
        playback.title = playing ? "Pausar" : "Reproducir";
        playback.innerHTML = playing
          ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>'
          : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 11 7-11 7z"/></svg>';
      }
      playback.addEventListener("click", () => {
        const playing =
          document.documentElement.classList.contains("motion-playing");
        window.postMessage({ type: "motion", playing: !playing }, "*");
      });
      new MutationObserver(syncPlayback).observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["class"],
      });
      syncPlayback();
      toolbar.append(playback, toggle);
      root.append(toolbar, panel);
    } else {
      root.append(toggle, panel);
    }
    host.append(root);
    if (target) target.addEventListener("load", send);
    send();
    return root;
  };
})();

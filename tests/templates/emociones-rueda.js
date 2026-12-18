(() => {
  const edges = ["core", "families", "branches", "nuances"];

  // The discs have different centres. Each row describes a quadratic divider
  // (start, handle, end), extended past both rims so the clip owns the seam.
  const tracks = [
    {
      step: .54, paint: "bloom",
      x: [427, 585, 883], y: [126, 349, 466],
      sizes: [41, 52, 40], widths: [196, 252, 206],
      aspect: [1.055, 1.06, 1.04],
      dividers: [
        [710, -75, 485, -75, 215, -75],
        [704, 53, 426, 125, 172, 221],
        [739, 130, 379, 178, 272, 551],
        [810, 100, 584, 347, 326, 640],
        [788, 159, 765, 485, 540, 761],
        [913, 154, 883, 466, 854, 781],
        [1350, 130, 1350, 459, 1350, 790],
      ],
    },
    {
      step: .43, paint: "iris",
      x: [271, 492, 794], y: [372, 556, 678],
      sizes: [32, 50, 37], widths: [204, 247, 235],
      aspect: [1.012, 1.065, 1.024],
      dividers: [
        [535, -64, 230, -64, -86, -64],
        [510, 198, 271, 371, -11, 531],
        [575, 279, 289, 479, 134, 715],
        [723, 286, 492, 556, 246, 837],
        [738, 427, 624, 666, 495, 926],
        [829, 372, 794, 677, 752, 966],
        [1350, 260, 1350, 646, 1350, 960],
      ],
    },
    {
      step: .36,
      x: [202, 452, 799], y: [610, 789, 884],
      sizes: [31, 39, 41], widths: [178, 263, 249],
      aspect: [1, 1.01, 1.025],
      dividers: [
        [413, -75, 200, -75, -150, -75],
        [435, 417, 202, 610, -91, 806],
        [474, 505, 290, 764, 120, 972],
        [630, 481, 452, 789, 274, 1097],
        [692, 615, 623, 878, 553, 1213],
        [785, 568, 798, 882, 811, 1170],
        [1350, 420, 1350, 854, 1350, 1196],
      ],
    },
  ];

  const clamp = (x, min = 0, max = 1) => Math.max(min, Math.min(max, x));
  const across = ([left, middle, right], t) =>
    middle + t * (right - left + t * (right + left - 2 * middle)) / 2;

  function divider(rows, t) {
    const n = clamp(2 * t + 3, 0, 6);
    const i = Math.min(5, Math.floor(n));
    return rows[i].map((start, k) => start + (n - i) * (rows[i + 1][k] - start));
  }

  function create(parent, tag, attributes = {}) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
    parent.append(el);
    return el;
  }

  window.createEmotionWheel = (svg) => {
    // SVG sliders can match :focus-visible even on a tap. Switch the cue
    // immediately when a user continues with the keyboard on the same ring.
    const app = svg.closest("#app");
    document.addEventListener("pointerdown", () => app.classList.add("using-pointer"), true);
    document.addEventListener("keydown", () => app.classList.remove("using-pointer"), true);

    const defs = svg.querySelector("defs");
    const rings = svg.querySelector("#rings");
    const measure = document.createElement("canvas").getContext("2d");
    measure.font = "100px " + getComputedStyle(svg).fontFamily;
    const layouts = new Map();

    function layout(label, level) {
      const key = level + "/" + label;
      if (layouts.has(key)) return layouts.get(key);
      const lines = [""];
      for (const word of label.split(" ")) {
        const last = lines.length - 1;
        const line = (lines[last] + " " + word).trim();
        if (level === 2 && lines[last] && measure.measureText(line).width > 645)
          lines.push(word);
        else lines[last] = line;
      }
      const width = Math.max(...lines.map((s) => measure.measureText(s).width)) / 100;
      const result = { lines, width };
      layouts.set(key, result);
      return result;
    }

    // Keep five slots per ring. The two outside the resting view recycle
    // as the visible three move, without replacing the focusable group.
    function build(track, level) {
      const id = "band-" + level;
      const clip = create(defs, "clipPath", { id });
      const edge = (i) => document.getElementById(edges[i]).getAttribute("d");
      create(clip, "path", { d: edge(level + 1) + edge(level), "clip-rule": "evenodd" });
      const group = create(rings, "g", { "data-ring": level });
      const band = create(group, "g", { "aria-hidden": "true", "clip-path": "url(#" + id + ")" });
      const slots = [-2, -1, 0, 1, 2].map((offset) => {
        const item = create(band, "g");
        const hit = create(item, "path", { fill: track.paint ? "url(#" + track.paint + ")" : "transparent" });
        const glow = track.paint && [4, 8, 12, 17, 22, 28, 35, 44].map((width) => {
          const line = create(item, "path", { class: "division" });
          line.style.strokeWidth = width;
          return line;
        });
        const seam = track.paint && create(item, "path", { class: "division" });
        const text = create(item, "text");
        return { offset, item, hit, glow, seam, text };
      });
      create(group, "use", { class: "guide", href: "#" + edges[level + 1] });
      return { slots, group };
    }

    const layers = tracks.map(build);

    function caption(slot, label, level, t, selected) {
      const { text } = slot;
      const track = tracks[level];
      const { lines, width } = layout(label, level);
      if (slot.label !== label) {
        text.replaceChildren();
        lines.forEach((s, i) => {
          const y = .35 + (i - (lines.length - 1) / 2) * 1.18;
          create(text, "tspan", { x: 0, y: y + "em" }).textContent = s;
        });
        slot.label = label;
      }
      const x = across(track.x, t), y = across(track.y, t);
      const pos = clamp(t, -1, 1);
      // Long words need extra clearance at the tightest part of the bend.
      const bend = pos < 0 ? -4 * pos * (1 + pos) : 0;
      const limit = across(track.widths, pos) - bend * (level === 0 ? 31 : 12)
        - Math.max(0, -t - 1) * 140;
      const aspect = across(track.aspect, pos);
      const size = Math.min(across(track.sizes, pos), limit / (width * aspect));
      const clearance = Math.min(941 - x - width * size * aspect / 2 - 4, y - 22 - size * .72);
      const fade = Math.min(clamp(clearance / 19), clamp((1.42 + t) / .34),
        level === 0 ? clamp((.97 - t) / .29) : clamp((1.35 - t) / .25));
      text.setAttribute("opacity", fade);
      text.setAttribute("transform", `translate(${x} ${y}) scale(${aspect} .975)`);
      text.setAttribute("font-size", size);
      text.setAttribute("stroke-width", size * (selected ? .042 : .02));
    }

    function render({ levels }) {
      levels.forEach(({ labels, position, selected }, level) => {
        const layer = layers[level];
        if (layer.labels === labels && layer.position === position && layer.selected === selected) return;
        Object.assign(layer, { labels, position, selected });
        layer.group.style.display = labels.length ? "" : "none";
        if (!labels.length) return;
        const track = tracks[level];
        const pivot = Math.round(position);
        const direction = level === 0 ? -1 : 1;
        for (const slot of layer.slots) {
          const t = slot.offset + direction * (pivot - position);
          if (Math.abs(t) >= 2) {
            slot.item.style.display = "none";
            continue;
          }
          slot.item.style.display = "";
          const index = ((pivot + direction * slot.offset) % labels.length + labels.length) % labels.length;
          slot.item.dataset.index = index;
          const [a, b, c, d, e, f] = divider(track.dividers, t - .5);
          const [g, h, i, j, k, l] = divider(track.dividers, t + .5);
          const left = `M${a} ${b} Q${c} ${d} ${e} ${f}`;
          slot.hit.setAttribute("d", `${left} L${k} ${l} Q${i} ${j} ${g} ${h} Z`);
          if (track.paint) {
            slot.hit.setAttribute("fill-opacity", clamp(1 - Math.abs(t)));
            const light = clamp(1.5 - Math.abs(t - .5));
            slot.glow.forEach((line, i) => {
              line.setAttribute("d", left);
              line.style.opacity = (.115 - i * .013) * light * (level === 0 ? 1 : .65);
            });
            slot.seam.setAttribute("d", left);
            slot.seam.style.opacity = light * (level === 0 ? 1 : .83);
          }
          caption(slot, labels[index], level, t, selected === index);
        }
      });
    }

    function gesture(level, clientX, clientY) {
      const p = new DOMPoint(clientX, clientY).matrixTransform(svg.getScreenCTM().inverse());
      const angle = Math.atan2(Math.max(0, p.y), 941 - p.x);
      return angle / tracks[level].step * (level === 0 ? 1 : -1);
    }

    return { render, gesture };
  };
})();

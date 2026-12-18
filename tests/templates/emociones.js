const moodOptions = [
  [
    "calma",
    "En calma",
    "#a9cbb9",
    "Calma",
    [
      ["Tranquilidad", "En serenidad", "Sin prisa", "En silencio"],
      ["Alivio", "Con menos tensión", "Con espacio", "A salvo"],
      ["Conexión", "En compañía", "Con confianza", "En equilibrio"],
    ],
  ],
  [
    "alegria",
    "Con alegría",
    "#edc47b",
    "Alegría",
    [
      ["Entusiasmo", "Con ganas", "Con ilusión", "Con energía"],
      ["Satisfacción", "Con orgullo", "Con gratitud", "A gusto"],
      ["Afecto", "Con cariño", "Con ternura", "Con complicidad"],
    ],
  ],
  [
    "sorpresa",
    "Con sorpresa",
    "#e9c5a1",
    "Sorpresa",
    [
      ["Asombro", "Con admiración", "Con curiosidad", "Con fascinación"],
      [
        "Desconcierto",
        "Sin saber qué pensar",
        "Con incertidumbre",
        "Sin palabras",
      ],
      [
        "Sobresalto",
        "Con impresión",
        "Fuera de lugar",
        "Con el pulso acelerado",
      ],
    ],
  ],
  [
    "inquietud",
    "Con inquietud",
    "#e8a9b8",
    "Inquietud",
    [
      ["Preocupación", "Con dudas", "Dándole vueltas", "En alerta"],
      ["Miedo", "Con inseguridad", "Con temor", "Con cautela"],
      ["Agobio", "Con demasiadas cosas", "Sin espacio", "Con urgencia"],
    ],
  ],
  [
    "ira",
    "Con enfado",
    "#dfa79d",
    "Enfado",
    [
      ["Frustración", "Con impotencia", "Con impaciencia", "Con bloqueo"],
      ["Irritación", "Con fastidio", "Con rabia", "Con tensión"],
      [
        "Herida",
        "Con resentimiento",
        "Con celos",
        "Con sensación de injusticia",
      ],
    ],
  ],
  [
    "rechazo",
    "Con rechazo",
    "#bdc8a9",
    "Rechazo",
    [
      ["Desagrado", "Con disgusto", "Con aversión", "A disgusto"],
      ["Distancia", "Con desconfianza", "Con recelo", "Con ganas de apartarme"],
      ["Decepción", "Con desencanto", "Con desilusión", "Con rechazo"],
    ],
  ],
  [
    "desanimo",
    "Con desánimo",
    "#c4adde",
    "Tristeza",
    [
      ["Pena", "Con nostalgia", "Con pérdida", "Con melancolía"],
      ["Soledad", "Sin compañía", "Con distancia", "Sin sentirme comprendida"],
      ["Desánimo", "Sin motivación", "Sin ilusión", "Con apatía"],
    ],
  ],
  [
    "cansancio",
    "Con cansancio",
    "#b9c9e6",
    "Cansancio",
    [
      ["Agotamiento", "Sin fuerzas", "Con pesadez", "Con sueño"],
      ["Saturación", "Sin concentración", "Sin margen", "Con la cabeza llena"],
      [
        "Baja energía",
        "Con lentitud",
        "Con ganas de parar",
        "Con ganas de descansar",
      ],
    ],
  ],
  [
    "mezcla",
    "Una mezcla",
    "#d7b6d0",
    "Mezcla",
    [
      [
        "Ambivalencia",
        "Entre dos emociones",
        "Con sentimientos encontrados",
        "Con cambios de ánimo",
      ],
      ["Duda", "Sin saber nombrarlo", "Algo indefinido", "En transición"],
      ["Neutralidad", "Sin una emoción clara", "En pausa", "Simplemente aquí"],
    ],
  ],
];

(() => {
  const app = document.querySelector("#app");
  const wheel = window.createEmotionWheel(document.querySelector("#wheel"));
  const result = document.querySelector("[data-result]");
  const intensity = document.querySelector("#intensity");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const families = moodOptions.map((family) => family[3]);
  const branches = (family) => moodOptions[family][4].map((row) => row[0]);
  const nuances = (family, branch) => moodOptions[family][4][branch].slice(1);
  const initialLevels = () => [
    { labels: families, selected: 0, position: 0 },
    { labels: branches(0), selected: 1, position: 1 },
    { labels: nuances(0, 1), selected: null, position: 1 },
  ];

  let levels = initialLevels();
  const motions = [null, null, null];
  let frame = 0;
  let drag = null;

  wheel.render({ levels });
  const groups = levels.map((_, i) =>
    document.querySelector(`#wheel [data-ring="${i}"]`),
  );

  // Positions stay continuous across either end of the list. Only labels wrap.
  function indexAt(level, position) {
    const count = levels[level].labels.length;
    return ((Math.round(position) % count) + count) % count;
  }

  function nearest(level, index) {
    const { labels, position } = levels[level];
    return (
      index + Math.round((position - index) / labels.length) * labels.length
    );
  }

  function updateSelection() {
    const names = levels.map(({ labels, selected }) => labels[selected]);
    const titles = [
      "Familia de emociones",
      `Emoción de ${names[0]}`,
      names[1] ? `Matiz de ${names[1]}` : "Matiz",
    ];
    groups.forEach((group, i) => {
      const { labels, selected } = levels[i];
      const active = labels.length > 0;
      const index = selected ?? (active ? indexAt(i, destination(i)) : 0);
      group.setAttribute("role", "slider");
      group.setAttribute("aria-label", titles[i]);
      group.setAttribute("tabindex", active ? "0" : "-1");
      group.setAttribute("aria-disabled", String(!active));
      group.setAttribute("aria-valuemin", "1");
      group.setAttribute("aria-valuemax", String(labels.length || 3));
      group.setAttribute("aria-valuenow", String(index + 1));
      let text = labels[index];
      if (!active) text = "Elige primero una emoción";
      else if (selected === null)
        text += ", sin elegir. Pulsa Intro para elegir.";
      group.setAttribute("aria-valuetext", text);
    });
    const selection = names.filter(Boolean).join(" · ");
    if (result.textContent !== selection) result.textContent = selection;
    app.classList.toggle("complete", levels[2].selected !== null);
  }

  function animate(now) {
    frame = 0;
    motions.forEach((motion, i) => {
      if (!motion) return;
      const { from, to, start } = motion;
      const progress = Math.max(0, (now - start) / 240);
      if (progress >= 1 || reduced.matches) {
        levels[i].position = to;
        motions[i] = null;
      } else {
        levels[i].position = to + (from - to) * (1 - progress) ** 3;
      }
    });
    wheel.render({ levels });
    if (motions.some(Boolean)) frame = requestAnimationFrame(animate);
  }

  function settle(level, to) {
    const from = levels[level].position;
    motions[level] = null;
    if (reduced.matches || Math.abs(to - from) < 0.001) {
      levels[level].position = to;
    } else {
      motions[level] = { from, to, start: performance.now() };
      if (!frame) frame = requestAnimationFrame(animate);
    }
    wheel.render({ levels });
  }

  function choose(level, to) {
    const ring = levels[level];
    if (!ring.labels.length) return;
    const index = indexAt(level, to);
    if (ring.selected !== index) {
      ring.selected = index;
      // Changing the choices of a dependent ring never changes its own angle.
      if (level === 0) {
        levels[1].labels = branches(index);
        levels[1].selected = null;
        levels[2].labels = [];
        levels[2].selected = null;
      } else if (level === 1) {
        levels[2].labels = nuances(levels[0].selected, index);
        levels[2].selected = null;
      }
    }
    settle(level, to);
    updateSelection();
  }

  function destination(level) {
    return motions[level]?.to ?? Math.round(levels[level].position);
  }

  function onKey(event, level) {
    if (drag || !levels[level].labels.length) return;
    let to = destination(level);
    switch (event.key) {
      case "ArrowRight":
      case "ArrowDown":
        to++;
        break;
      case "ArrowLeft":
      case "ArrowUp":
        to--;
        break;
      case "Home":
        to = nearest(level, 0);
        break;
      case "End":
        to = nearest(level, levels[level].labels.length - 1);
        break;
      case " ":
      case "Enter":
        break;
      default:
        return;
    }
    event.preventDefault();
    choose(level, to);
  }

  function startDrag(event, level) {
    const item = event.target.closest("[data-index]");
    if (
      drag ||
      !item ||
      !levels[level].labels.length ||
      !event.isPrimary ||
      event.button !== 0
    )
      return;
    const { pointerId, clientX, clientY } = event;
    event.preventDefault();
    groups[level].focus({ preventScroll: true });
    groups[level].setPointerCapture(pointerId);
    drag = {
      pointerId,
      level,
      index: Number(item.dataset.index),
      clientX,
      clientY,
      origin: wheel.gesture(level, clientX, clientY),
      position: levels[level].position,
      destination: destination(level),
      moved: false,
    };
    motions[level] = null;
  }

  function moveDrag(event) {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const { clientX, clientY } = event;
    const { level, position, origin } = drag;
    if (
      !drag.moved &&
      Math.hypot(clientX - drag.clientX, clientY - drag.clientY) < 6
    )
      return;
    drag.moved = true;
    levels[level].position =
      position + wheel.gesture(level, clientX, clientY) - origin;
    if (!frame) frame = requestAnimationFrame(animate);
  }

  function endDrag(event, cancelled) {
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!cancelled) moveDrag(event);
    const { level, index, moved, destination } = drag;
    drag = null;
    if (cancelled) settle(level, destination);
    else
      choose(
        level,
        moved ? Math.round(levels[level].position) : nearest(level, index),
      );
  }

  groups.forEach((group, level) => {
    group.addEventListener("keydown", (event) => onKey(event, level));
    group.addEventListener("pointerdown", (event) => startDrag(event, level));
    group.addEventListener("pointermove", moveDrag);
    group.addEventListener("pointerup", (event) => endDrag(event, false));
    group.addEventListener("pointercancel", (event) => endDrag(event, true));
    group.addEventListener("lostpointercapture", (event) =>
      endDrag(event, true),
    );
    group.addEventListener("click", (event) => {
      // Pointer taps were handled on release. Also support assistive activation.
      if (event.detail !== 0 || drag || !levels[level].labels.length) return;
      const item = event.target.closest("[data-index]");
      if (item) choose(level, nearest(level, Number(item.dataset.index)));
      else if (event.target === group) choose(level, destination(level));
    });

    let delta = 0;
    let lastWheel = 0;
    group.addEventListener(
      "wheel",
      (event) => {
        if (
          drag ||
          document.activeElement !== group ||
          !levels[level].labels.length ||
          event.ctrlKey ||
          event.metaKey ||
          !event.deltaY
        )
          return;
        event.preventDefault();
        if (event.timeStamp - lastWheel > 140 || delta * event.deltaY < 0)
          delta = 0;
        lastWheel = event.timeStamp;
        delta += event.deltaY * (event.deltaMode ? 30 : 1);
        if (Math.abs(delta) >= 30) {
          choose(level, destination(level) + Math.sign(delta));
          delta = 0;
        }
      },
      { passive: false },
    );
  });

  function updateIntensity() {
    const fill = (intensity.valueAsNumber - 1) / 6;
    intensity.style.setProperty("--fill", `${fill * 100}%`);
    intensity.setAttribute("aria-valuetext", `${intensity.value} de 7`);
  }

  intensity.addEventListener("input", updateIntensity);
  document.querySelector("#clear")?.addEventListener("click", () => {
    cancelAnimationFrame(frame);
    frame = 0;
    motions.fill(null);
    drag = null;
    levels = initialLevels();
    intensity.value = "4";
    updateIntensity();
    wheel.render({ levels });
    updateSelection();
    groups[0].focus({ preventScroll: true });
  });

  updateSelection();
  updateIntensity();
  if (window.parent !== window) {
    let previous = 0;
    const report = () => {
      const height = Math.ceil(document.body.getBoundingClientRect().height);
      if (height > 0 && height !== previous) {
        previous = height;
        window.parent.postMessage({ type: "emotion-height", height }, "*");
      }
    };
    new ResizeObserver(report).observe(document.body);
    report();
  }
})();

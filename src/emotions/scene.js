// Keep SVG fragment references local to each mounted instance, including
// the clips shared by the glass, interactive bands and foreground rims.
let instance = 0;

export function emotionScene() {
  const prefix = `emotion-${++instance}`;
  return `<div class="emotion-scene">
    <svg class="emotion-waves" viewBox="0 0 941 246" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="${prefix}-lilac" x2=".95" y2=".6">
          <stop stop-color="#f4dff1" />
          <stop offset=".46" stop-color="#e7ceef" stop-opacity=".5" />
          <stop offset="1" stop-color="#ddc3ea" stop-opacity=".15" />
        </linearGradient>
        <linearGradient id="${prefix}-peach" x2="1" y2=".45">
          <stop stop-color="#f8d3e4" stop-opacity=".15" />
          <stop offset=".64" stop-color="#ffdad5" stop-opacity=".52" />
          <stop offset="1" stop-color="#ebc6f7" stop-opacity=".4" />
        </linearGradient>
      </defs>
      <path d="M302 262 C590 104 732 24 941 96 V260 Z" fill="url(#${prefix}-peach)" />
      <path d="M0 14 C146 64 262 169 417 254 H0 Z" fill="url(#${prefix}-lilac)" />
    </svg>

    <p id="${prefix}-instructions" class="emotion-hidden">
      Gira cada anillo o toca una palabra. Con el teclado, usa las flechas
      para cambiar de opción e Intro para elegirla.
    </p>
    <div class="wheel-corner">
      <svg class="surface" viewBox="-104 0 1564 1116" aria-hidden="true">
        <defs>
          <!-- Four offset curves define both the illuminated rims and the touch regions. -->
          <path id="${prefix}-core" d="M520 -90 Q510 -40 509 0 C505 94 550 186 618 250 C705 330 825 366 941 365 Q1340 352 1390 -90 Z" />
          <path id="${prefix}-families" d="M306 -90 Q293 -39 290 0 C277 147 336 294 436 400 C561 539 754 616 941 590 Q1430 531 1480 -90 Z" />
          <path id="${prefix}-branches" d="M191 -90 Q164 -45 146 0 C79 163 88 364 210 500 C387 705 672 815 941 782 Q1540 705 1580 -90 Z" />
          <path id="${prefix}-nuances" d="M127 -90 Q11 88 10 275 C5 449 74 622 190 750 C373 956 674 1046 941 984 Q1580 842 1680 -90 Z" />

          <filter id="${prefix}-halo" filterUnits="userSpaceOnUse" x="-80" y="-28" width="1470" height="1148">
            <feGaussianBlur stdDeviation="11" />
          </filter>
          <filter id="${prefix}-soft" filterUnits="userSpaceOnUse" x="-80" y="-28" width="1470" height="1148">
            <feGaussianBlur stdDeviation="3" />
          </filter>
          <filter id="${prefix}-shadow" filterUnits="userSpaceOnUse" x="-80" y="-28" width="1470" height="1148">
            <feGaussianBlur stdDeviation="28" />
          </filter>

          <linearGradient id="${prefix}-outer-glass" gradientUnits="userSpaceOnUse" x1="47" x2="931" y1="580" y2="886">
            <stop stop-color="#ecd1f4" />
            <stop offset=".28" stop-color="#d7bbe9" />
            <stop offset=".47" stop-color="#d9beea" />
            <stop offset=".64" stop-color="#d8d1e9" />
            <stop offset=".84" stop-color="#d1e1dc" />
            <stop offset="1" stop-color="#bfdcd2" />
          </linearGradient>
          <linearGradient id="${prefix}-outer-sheen" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="18" y2="1009">
            <stop stop-color="#fcf0eb" />
            <stop offset=".28" stop-color="#fcf0eb" stop-opacity=".42" />
            <stop offset=".65" stop-color="#eacaf4" stop-opacity="0" />
            <stop offset=".86" stop-color="#f3e5fb" stop-opacity=".06" />
            <stop offset=".97" stop-color="#ffeae6" stop-opacity=".32" />
            <stop offset="1" stop-color="#fff5ea" stop-opacity=".88" />
          </linearGradient>
          <linearGradient id="${prefix}-edge" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="230" y2="1010">
            <stop stop-color="#fffaf9" stop-opacity="0" />
            <stop offset=".12" stop-color="#fffefd" />
            <stop offset=".74" stop-color="#fff3ff" />
            <stop offset="1" stop-color="#fffef0" />
          </linearGradient>
          <linearGradient id="${prefix}-haze" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="375">
            <stop stop-color="#fff" stop-opacity="0" />
            <stop offset=".45" stop-color="#fff" stop-opacity=".4" />
            <stop offset="1" stop-color="#fff" />
          </linearGradient>
          <mask id="${prefix}-arrival" maskUnits="userSpaceOnUse" x="-94" y="0" width="1564" height="1140">
            <rect x="-94" width="1564" height="1140" fill="url(#${prefix}-haze)" />
          </mask>
          <linearGradient id="${prefix}-cast" gradientUnits="userSpaceOnUse" x1="0" x2="922">
            <stop stop-color="#cf99c6" />
            <stop offset=".55" stop-color="#b677be" />
            <stop offset="1" stop-color="#a8ad9e" />
          </linearGradient>

          <linearGradient id="${prefix}-middle-glass" gradientUnits="userSpaceOnUse" x1="121" x2="944" y1="230" y2="650">
            <stop stop-color="#e1cbef" />
            <stop offset=".38" stop-color="#e0c6ef" />
            <stop offset=".64" stop-color="#d7c6ed" />
            <stop offset=".85" stop-color="#d3e1df" />
            <stop offset="1" stop-color="#cae8dc" />
          </linearGradient>
          <radialGradient id="${prefix}-blush" gradientUnits="userSpaceOnUse" cx="374" cy="143" r="302">
            <stop stop-color="#e8b8c2" />
            <stop offset="1" stop-color="#eac3d7" stop-opacity="0" />
          </radialGradient>
          <linearGradient id="${prefix}-middle-sheen" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="776">
            <stop stop-color="#fff3ed" stop-opacity=".4" />
            <stop offset=".31" stop-color="#fff3ff" stop-opacity="0" />
            <stop offset=".72" stop-color="#ffcfff" stop-opacity="0" />
            <stop offset="1" stop-color="#edfff8" stop-opacity=".16" />
          </linearGradient>
          <linearGradient id="${prefix}-inner-glass" gradientUnits="userSpaceOnUse" x1="322" x2="925" y1="118" y2="427">
            <stop stop-color="#f9d8d8" />
            <stop offset=".39" stop-color="#fed5ce" />
            <stop offset=".73" stop-color="#eee1e3" />
            <stop offset="1" stop-color="#d1eadf" />
          </linearGradient>
          <radialGradient id="${prefix}-bloom" gradientUnits="userSpaceOnUse" cx="611" cy="303" r="356">
            <stop stop-color="#d2afef" />
            <stop offset=".5" stop-color="#ddbaf2" />
            <stop offset=".78" stop-color="#ecc8f8" />
            <stop offset="1" stop-color="#ffdcfa" />
          </radialGradient>
          <linearGradient id="${prefix}-iris" gradientUnits="userSpaceOnUse" x1="434" x2="560" y1="409" y2="732">
            <stop stop-color="#d9b5ed" />
            <stop offset=".57" stop-color="#dcbcef" />
            <stop offset="1" stop-color="#e9c9f8" />
          </linearGradient>

          <linearGradient id="${prefix}-core-glass" gradientUnits="userSpaceOnUse" x1="530" x2="931" y1="20" y2="155">
            <stop stop-color="#ffd1c6" />
            <stop offset=".23" stop-color="#fed1c8" />
            <stop offset=".67" stop-color="#f2ccde" />
            <stop offset="1" stop-color="#e2c8f0" />
          </linearGradient>
          <radialGradient id="${prefix}-dusk" gradientUnits="userSpaceOnUse" cx="864" cy="0" r="190"
            gradientTransform="scale(1 .77)">
            <stop stop-color="#efcde5" />
            <stop offset=".4" stop-color="#eccce8" stop-opacity=".8" />
            <stop offset="1" stop-color="#e7c8f0" stop-opacity="0" />
          </radialGradient>
          <linearGradient id="${prefix}-reflection" gradientUnits="userSpaceOnUse" x1="632" x2="801" y1="3" y2="254">
            <stop stop-color="#ffe7cc" stop-opacity="0" />
            <stop offset=".29" stop-color="#ffe9d6" stop-opacity=".71" />
            <stop offset=".49" stop-color="#fff6f1" stop-opacity=".94" />
            <stop offset=".494" stop-color="#ffebe4" stop-opacity=".94" />
            <stop offset="1" stop-color="#ffe7de" stop-opacity="0" />
          </linearGradient>
        </defs>
        <g class="glass" aria-hidden="true">
          <g mask="url(#${prefix}-arrival)">
            <use href="#${prefix}-nuances" fill="url(#${prefix}-cast)" opacity=".27" filter="url(#${prefix}-shadow)" y="27" />
            <use href="#${prefix}-nuances" fill="none" stroke="url(#${prefix}-cast)" stroke-width="5" opacity=".49" filter="url(#${prefix}-soft)" y="3" />
            <use href="#${prefix}-nuances" fill="url(#${prefix}-outer-glass)" />
            <use href="#${prefix}-nuances" fill="url(#${prefix}-outer-sheen)" />
            <use href="#${prefix}-nuances" stroke="url(#${prefix}-edge)" stroke-width="59" opacity=".23"
              fill="none" filter="url(#${prefix}-shadow)" />
          </g>
          <use href="#${prefix}-branches" fill="url(#${prefix}-middle-glass)" />
          <use href="#${prefix}-branches" fill="url(#${prefix}-blush)" />
          <use href="#${prefix}-branches" fill="url(#${prefix}-middle-sheen)" />
          <use href="#${prefix}-families" fill="url(#${prefix}-inner-glass)" />
          <use href="#${prefix}-core" fill="url(#${prefix}-core-glass)" />
          <use href="#${prefix}-core" fill="url(#${prefix}-reflection)" />
          <use href="#${prefix}-core" fill="url(#${prefix}-dusk)" />
        </g>
      </svg>
      <svg data-wheel data-prefix="${prefix}" viewBox="0 0 941 1116" role="group"
        aria-label="Rueda de emociones" aria-describedby="${prefix}-instructions">
        <defs>
          <clipPath id="${prefix}-window"><rect width="1320" height="1116" /></clipPath>
        </defs>
        <g data-rings clip-path="url(#${prefix}-window)"></g>
      </svg>
      <svg class="surface" viewBox="-104 0 1564 1116" aria-hidden="true">
        <g class="rims">
          <g filter="url(#${prefix}-halo)" stroke-width="25" opacity=".64">
            <use href="#${prefix}-nuances" stroke="url(#${prefix}-edge)" />
            <use href="#${prefix}-branches" opacity=".8" />
            <use href="#${prefix}-families" />
            <use href="#${prefix}-core" />
          </g>
          <g filter="url(#${prefix}-soft)" stroke-width="5" opacity=".56">
            <use href="#${prefix}-nuances" stroke="url(#${prefix}-edge)" />
            <use href="#${prefix}-branches" opacity=".8" />
            <use href="#${prefix}-families" />
            <use href="#${prefix}-core" />
          </g>
          <use href="#${prefix}-nuances" stroke="url(#${prefix}-edge)" />
          <use href="#${prefix}-branches" />
          <use href="#${prefix}-families" />
          <use href="#${prefix}-core" />
          <path class="ticks" d="M45 269 H65 M105 712 L122 700 M382 951 L392 932 M778 1023 V1045" />
        </g>
      </svg>
    </div>
    <h1>¿Cómo estás hoy?</h1>
    <label class="emotion-intensity" for="${prefix}-intensity">Intensidad</label>
    <input id="${prefix}-intensity" name="intensity" type="range" min="1" max="5" step="1" value="3" />
    <div class="emotion-result" hidden>
      <p data-result></p>
      <button type="button" data-reset-wheel>Restablecer</button>
    </div>
  </div>`;
}

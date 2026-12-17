"use client";

import { useId } from "react";

export interface AegisLogoProps {
  variant?: "horizontal" | "stacked" | "icon";
  className?: string;
  animated?: boolean;
  themeMode?: "auto" | "dark" | "light";
  ariaLabel?: string;
}

export function AegisLogo({
  variant = "horizontal",
  className = "",
  animated = true,
  themeMode = "auto",
  ariaLabel = "AEGIS",
}: AegisLogoProps) {
  const rawId = useId();
  const uid = `ag_${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;

  const ids = {
    metalBright: `${uid}_mb`,
    metalShade: `${uid}_ms`,
    flameBright: `${uid}_fb`,
    flameMain: `${uid}_fm`,
    flameDeep: `${uid}_fd`,
    textGrad: `${uid}_tg`,
    textSheen: `${uid}_ts`,
    wordmarkClip: `${uid}_wc`,
  };

  const viewBox =
    variant === "icon"
      ? "0 0 230 220"
      : variant === "stacked"
        ? "0 0 420 330"
        : "0 0 650 220";

  const emblemTransform = variant === "stacked" ? "translate(95, 4)" : undefined;
  const wordmarkTransform = variant === "stacked" ? "translate(-230, 168)" : undefined;

  const themeClass =
    themeMode === "light"
      ? "aegis-logo--light"
      : themeMode === "dark"
        ? "aegis-logo--dark"
        : "";

  const emblemNode = (
    <g className="aegis-emblem" transform={emblemTransform}>
      {/* Api Belakang Tinggi (Stepped Shoulder Spire) */}
      <g className="flame flame-tall-l">
        <polygon points="104,15 97,32 81,48 80,88 88,53 98,35" fill={`url(#${ids.flameMain})`} />
        <polygon points="104,15 104,44 95,63 80,88 88,53 98,35" fill={`url(#${ids.flameDeep})`} opacity="0.72" />
      </g>
      <g className="flame flame-tall-r">
        <polygon points="126,15 133,32 149,48 150,88 142,53 132,35" fill={`url(#${ids.flameMain})`} />
        <polygon points="126,15 126,44 135,63 150,88 142,53 132,35" fill={`url(#${ids.flameDeep})`} opacity="0.72" />
      </g>

      {/* Api Tengah Lebar Berlekuk S */}
      <g className="flame flame-mid-l">
        <polygon
          points="66,46 61,60 51,78 44,94 52,116 61,105 58,86 67,68 73,58"
          fill={`url(#${ids.flameBright})`}
        />
        <polygon
          points="66,46 73,58 67,78 78,99 66,118 52,116 58,86 67,68"
          fill={`url(#${ids.flameDeep})`}
          opacity="0.78"
        />
      </g>
      <g className="flame flame-mid-r">
        <polygon
          points="164,46 169,60 179,78 186,94 178,116 169,105 172,86 163,68 157,58"
          fill={`url(#${ids.flameBright})`}
        />
        <polygon
          points="164,46 157,58 163,78 152,99 164,118 178,116 172,86 163,68"
          fill={`url(#${ids.flameDeep})`}
          opacity="0.78"
        />
      </g>

      {/* Serpihan Api Atas Luar */}
      <g className="flame flame-shard-l">
        <polygon points="44,52 46,66 41,72 35,73" fill={`url(#${ids.flameBright})`} />
        <polygon points="41,72 46,66 37,86 35,73" fill={`url(#${ids.flameDeep})`} opacity="0.85" />
      </g>
      <g className="flame flame-shard-r">
        <polygon points="186,52 184,66 189,72 195,73" fill={`url(#${ids.flameBright})`} />
        <polygon points="189,72 184,66 193,86 195,73" fill={`url(#${ids.flameDeep})`} opacity="0.85" />
      </g>

      {/* Sayap Api Luar Bawah */}
      <g className="flame flame-wing-l">
        <polygon points="22,96 35,118 36,140 46,149 42,156 30,143 31,122" fill={`url(#${ids.flameMain})`} />
        <polygon points="22,96 31,122 30,143 42,156 27,144 27,114" fill={`url(#${ids.flameDeep})`} opacity="0.85" />
      </g>
      <g className="flame flame-wing-r">
        <polygon points="208,96 195,118 194,140 184,149 188,156 200,143 199,122" fill={`url(#${ids.flameMain})`} />
        <polygon points="208,96 199,122 200,143 188,156 203,144 203,114" fill={`url(#${ids.flameDeep})`} opacity="0.85" />
      </g>

      {/* Huruf A Perak 3D Faceted */}
      <g className="aegis-letter-a">
        <polygon points="115,48 46,181 59,181 115,69" fill={`url(#${ids.metalBright})`} />
        <polygon points="115,69 59,181 72,181 115,89" fill={`url(#${ids.metalShade})`} />
        <polygon points="115,48 184,181 171,181 115,69" fill={`url(#${ids.metalBright})`} />
        <polygon points="115,69 171,181 158,181 115,89" fill={`url(#${ids.metalShade})`} />
        {/* Palang Chevron V Tengah */}
        <polygon points="100,121 115,131 115,143 91,128" fill={`url(#${ids.metalBright})`} />
        <polygon points="130,121 115,131 115,143 139,128" fill={`url(#${ids.metalShade})`} />
        <polygon points="91,128 115,143 115,158 87,140" fill={`url(#${ids.metalShade})`} />
        <polygon points="139,128 115,143 115,158 143,140" fill={`url(#${ids.metalBright})`} />
      </g>

      {/* Pita Api Depan Menyilang Kaki A */}
      <g className="flame flame-wrap-l">
        <polygon points="44,102 56,122 58,133 105,162 109,206 101,166 51,135" fill={`url(#${ids.flameBright})`} />
        <polygon points="44,102 45,138 97,171 109,206 101,166 51,135" fill={`url(#${ids.flameDeep})`} />
      </g>
      <g className="flame flame-wrap-r">
        <polygon points="186,102 174,122 172,133 125,162 121,206 129,166 179,135" fill={`url(#${ids.flameBright})`} />
        <polygon points="186,102 185,138 133,171 121,206 129,166 179,135" fill={`url(#${ids.flameDeep})`} />
      </g>

      {/* Serpihan Api Bawah */}
      <polygon className="flame flame-bot-l" points="75,180 86,177 95,196 81,187" fill={`url(#${ids.flameMain})`} />
      <polygon className="flame flame-bot-r" points="155,180 144,177 135,196 149,187" fill={`url(#${ids.flameMain})`} />

      {/* Efek Bara Api (Embers) */}
      {animated ? (
        <g className="aegis-embers">
          <circle className="ember e1" cx="76" cy="54" r="2.2" />
          <circle className="ember e2" cx="152" cy="50" r="2.4" />
          <circle className="ember e3" cx="102" cy="34" r="1.8" />
          <circle className="ember e4" cx="128" cy="30" r="2" />
          <circle className="ember e5" cx="46" cy="84" r="1.9" />
          <circle className="ember e6" cx="184" cy="88" r="2.1" />
          <circle className="ember e7" cx="62" cy="108" r="1.6" />
          <circle className="ember e8" cx="168" cy="104" r="1.8" />
          <polygon className="ember e9" points="90,46 92.5,41 95,46 92.5,50" />
          <polygon className="ember e10" points="138,44 140.5,39 143,44 140.5,48" />
          <circle className="ember e11" cx="115" cy="40" r="1.5" />
          <circle className="ember e12" cx="34" cy="116" r="1.7" />
          <circle className="ember e13" cx="196" cy="118" r="1.6" />
        </g>
      ) : null}
    </g>
  );

  return (
    <svg
      className={`aegis-logo ${animated ? "" : "aegis-logo--static"} ${themeClass} ${className}`.trim()}
      viewBox={viewBox}
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={ariaLabel}
    >
      <defs>
        {/* Gradasi 3D Facet Huruf A Perak (adaptif Dark/Light via CSS vars) */}
        <linearGradient id={ids.metalBright} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="var(--aegis-metal-bright-1, #FFFFFF)" />
          <stop offset="100%" stopColor="var(--aegis-metal-bright-2, #E6ECF5)" />
        </linearGradient>
        <linearGradient id={ids.metalShade} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="var(--aegis-metal-shade-1, #DCE3EE)" />
          <stop offset="100%" stopColor="var(--aegis-metal-shade-2, #B4C0D2)" />
        </linearGradient>

        {/* Gradasi Api Terang (Bibir Api Kuning-Oranye) */}
        <linearGradient id={ids.flameBright} x1="0%" y1="100%" x2="0%" y2="0%">
          <stop offset="0%" stopColor="#F55B00" />
          <stop offset="52%" stopColor="#FF9E1B" />
          <stop offset="100%" stopColor="#FFE566">
            {animated ? (
              <animate
                attributeName="stop-color"
                values="#FFE566;#FFF099;#FFD038;#FFE566"
                dur="1.7s"
                repeatCount="indefinite"
              />
            ) : null}
          </stop>
        </linearGradient>

        {/* Gradasi Api Utama */}
        <linearGradient id={ids.flameMain} x1="0%" y1="100%" x2="0%" y2="0%">
          <stop offset="0%" stopColor="#D94800">
            {animated ? (
              <animate
                attributeName="stop-color"
                values="#D94800;#F25C05;#C73800;#D94800"
                dur="1.9s"
                repeatCount="indefinite"
              />
            ) : null}
          </stop>
          <stop offset="52%" stopColor="#FF8800">
            {animated ? (
              <animate
                attributeName="stop-color"
                values="#FF8800;#FFA600;#FF7300;#FF8800"
                dur="1.9s"
                repeatCount="indefinite"
              />
            ) : null}
          </stop>
          <stop offset="100%" stopColor="#FFD038">
            {animated ? (
              <animate
                attributeName="stop-color"
                values="#FFD038;#FFE875;#FFB71B;#FFD038"
                dur="1.9s"
                repeatCount="indefinite"
              />
            ) : null}
          </stop>
        </linearGradient>

        {/* Gradasi Api Sisi Dalam */}
        <linearGradient id={ids.flameDeep} x1="0%" y1="100%" x2="0%" y2="0%">
          <stop offset="0%" stopColor="#A82A00" />
          <stop offset="60%" stopColor="#E65100" />
          <stop offset="100%" stopColor="#FF9100" />
        </linearGradient>

        {variant !== "icon" ? (
          <>
            <linearGradient id={ids.textGrad} x1="0%" y1="50%" x2="100%" y2="50%">
              <stop offset="0%" stopColor="var(--aegis-word-1, #FFF2A6)" />
              <stop offset="35%" stopColor="var(--aegis-word-2, #FFD154)" />
              <stop offset="70%" stopColor="var(--aegis-word-3, #FF9814)" />
              <stop offset="100%" stopColor="var(--aegis-word-4, #E06D00)" />
            </linearGradient>

            {animated ? (
              <linearGradient id={ids.textSheen} x1="-50%" y1="50%" x2="0%" y2="50%">
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
                <stop offset="50%" stopColor="#FFF4BA" stopOpacity="0.58" />
                <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
                <animate attributeName="x1" values="-50%;120%" dur="2.8s" repeatCount="indefinite" />
                <animate attributeName="x2" values="0%;170%" dur="2.8s" repeatCount="indefinite" />
              </linearGradient>
            ) : null}

            <clipPath id={ids.wordmarkClip}>
              {/* A: kaki lebar & palang chevron V menghadap bawah mengikuti proporsi logo asli */}
              <path
                fillRule="evenodd"
                d="M244,152 L283.5,68 L301.5,68 L341,152 L319.5,152 L312,134 L292.5,143.5 L273,134 L265.5,152 Z M292.5,92 L279.5,120.5 L292.5,127.5 L305.5,120.5 Z"
              />
              {/* E */}
              <path d="M349,68 L423,68 L415,86 L369,86 L369,101 L410,101 L403,118 L369,118 L369,134 L415,134 L423,152 L349,152 Z" />
              {/* G */}
              <path d="M472,68 L508,68 L499,86 L472,86 C454,86 445,95 445,110 C445,125 454,134 472,134 L489,134 L489,118 L467,118 L474,101 L509,101 L509,152 L470,152 C440,152 425,136 425,110 C425,84 440,68 472,68 Z" />
              {/* I */}
              <path d="M525,68 L545,68 L545,152 L525,152 Z" />
              {/* S */}
              <path d="M586,68 L633,68 L624,86 L588,86 C580,86 577,89 577,93.5 C577,98 580,101 588,101 L608,101 C625,101 635,110 635,126 C635,142 624,152 606,152 L558,152 L567,134 L605,134 C613,134 616,131 616,126.5 C616,122 613,119 605,119 L585,119 C568,119 558,110 558,94 C558,78 569,68 586,68 Z" />
            </clipPath>
          </>
        ) : null}
      </defs>

      {emblemNode}

      {variant !== "icon" ? (
        <g className="aegis-wordmark" transform={wordmarkTransform} clipPath={`url(#${ids.wordmarkClip})`}>
          <rect x="240" y="64" width="405" height="92" fill={`url(#${ids.textGrad})`} />
          {animated ? <rect x="240" y="64" width="405" height="92" fill={`url(#${ids.textSheen})`} /> : null}
        </g>
      ) : null}
    </svg>
  );
}

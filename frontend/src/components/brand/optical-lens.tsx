
type OpticalLensProps = {
  className?: string;
  size?: "sm" | "md" | "lg";
  showAnnotations?: boolean;
};

const dimensions = {
  sm: "w-40",
  md: "w-64",
  lg: "w-full max-w-[560px]",
};

export function OpticalLens({
  className = "",
  size = "lg",
  showAnnotations = true,
}: OpticalLensProps) {
  return (
    <div
      className={`relative aspect-square ${dimensions[size]} ${className}`}
      role="img"
      aria-label="A precision optical lens revealing an architectural structure"
    >
      {/* Ambient illumination */}
      <div className="absolute inset-[12%] rounded-full bg-[#657C66]/15 blur-[55px]" />
      <div className="absolute inset-[24%] rounded-full bg-[#C5AA7A]/10 blur-[45px]" />

      <svg
        viewBox="0 0 600 600"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="relative h-full w-full overflow-visible"
      >
        <defs>
          <radialGradient id="vl-glass">
            <stop offset="0%" stopColor="#FCFBF7" stopOpacity="0.96" />
            <stop offset="38%" stopColor="#D9DCD4" stopOpacity="0.55" />
            <stop offset="72%" stopColor="#657C66" stopOpacity="0.15" />
            <stop offset="100%" stopColor="#1C3027" stopOpacity="0.035" />
          </radialGradient>

          <radialGradient id="vl-center">
            <stop offset="0%" stopColor="#FCFBF7" stopOpacity="0.95" />
            <stop offset="60%" stopColor="#657C66" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#1C3027" stopOpacity="0.08" />
          </radialGradient>

          <linearGradient id="vl-edge" x1="100" y1="90" x2="490" y2="510">
            <stop offset="0%" stopColor="#FCFBF7" stopOpacity="0.95" />
            <stop offset="32%" stopColor="#C5AA7A" stopOpacity="0.65" />
            <stop offset="68%" stopColor="#657C66" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#1C3027" stopOpacity="0.5" />
          </linearGradient>

          <linearGradient id="vl-reflection" x1="110" y1="100" x2="390" y2="390">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.8" />
            <stop offset="55%" stopColor="#FCFBF7" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#FCFBF7" stopOpacity="0" />
          </linearGradient>

          <linearGradient id="vl-architecture" x1="200" y1="180" x2="420" y2="470">
            <stop offset="0%" stopColor="#657C66" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#1C3027" stopOpacity="0.62" />
          </linearGradient>

          <clipPath id="vl-lens-clip">
            <circle cx="300" cy="300" r="207" />
          </clipPath>

          <filter id="vl-soft-shadow" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="12" />
          </filter>
        </defs>

        {/* Soft shadow beneath the optical body */}
        <ellipse
          cx="310"
          cy="315"
          rx="225"
          ry="225"
          fill="#1C3027"
          opacity="0.08"
          filter="url(#vl-soft-shadow)"
        />

        {/* Outer precision rings */}
        <circle
          cx="300"
          cy="300"
          r="278"
          stroke="#657C66"
          strokeOpacity="0.22"
          strokeWidth="1"
          strokeDasharray="2 9"
        />

        <circle
          cx="300"
          cy="300"
          r="263"
          stroke="#C5AA7A"
          strokeOpacity="0.45"
          strokeWidth="1"
        />

        <circle
          cx="300"
          cy="300"
          r="249"
          stroke="#1C3027"
          strokeOpacity="0.19"
          strokeWidth="1"
        />

        {/* Main glass housing */}
        <circle
          cx="300"
          cy="300"
          r="232"
          fill="url(#vl-glass)"
          stroke="url(#vl-edge)"
          strokeWidth="2"
        />

        <circle
          cx="300"
          cy="300"
          r="222"
          stroke="#FCFBF7"
          strokeOpacity="0.75"
          strokeWidth="2"
        />

        <circle
          cx="300"
          cy="300"
          r="214"
          stroke="#657C66"
          strokeOpacity="0.32"
          strokeWidth="1"
        />

        {/* Architecture revealed inside the lens */}
        <g clipPath="url(#vl-lens-clip)">
          <circle cx="300" cy="300" r="207" fill="url(#vl-glass)" />

          {/* Background architectural grid */}
          <path
            d="M100 180H500 M100 225H500 M100 270H500 M100 315H500 M100 360H500 M100 405H500"
            stroke="#657C66"
            strokeOpacity="0.13"
            strokeWidth="1"
          />

          <path
            d="M165 100V500 M210 100V500 M255 100V500 M300 100V500 M345 100V500 M390 100V500 M435 100V500"
            stroke="#657C66"
            strokeOpacity="0.12"
            strokeWidth="1"
          />

          {/* Architectural silhouette */}
          <path
            d="M145 410V330L190 300V410H145Z"
            fill="#657C66"
            fillOpacity="0.12"
            stroke="#657C66"
            strokeOpacity="0.5"
          />

          <path
            d="M190 410V250L248 211V410H190Z"
            fill="url(#vl-architecture)"
            stroke="#657C66"
            strokeOpacity="0.7"
          />

          <path
            d="M248 410V190L310 145V410H248Z"
            fill="#657C66"
            fillOpacity="0.15"
            stroke="#C5AA7A"
            strokeOpacity="0.8"
          />

          <path
            d="M310 410V238L363 205V410H310Z"
            fill="url(#vl-architecture)"
            stroke="#657C66"
            strokeOpacity="0.65"
          />

          <path
            d="M363 410V285L410 254V410H363Z"
            fill="#1C3027"
            fillOpacity="0.2"
            stroke="#657C66"
            strokeOpacity="0.55"
          />

          <path
            d="M410 410V325L451 298V410H410Z"
            fill="#657C66"
            fillOpacity="0.12"
            stroke="#657C66"
            strokeOpacity="0.45"
          />

          {/* Architectural windows */}
          <g stroke="#FCFBF7" strokeOpacity="0.4" strokeWidth="1">
            <path d="M205 278V395 M224 264V395 M239 252V395" />
            <path d="M264 228V395 M283 214V395 M300 200V395" />
            <path d="M325 257V395 M344 245V395" />
            <path d="M378 295V395 M395 282V395" />
          </g>

          {/* Ground plane */}
          <path
            d="M90 410H510L555 475H45L90 410Z"
            fill="#1C3027"
            fillOpacity="0.09"
          />

          <path
            d="M105 420L300 385L495 420"
            stroke="#C5AA7A"
            strokeOpacity="0.5"
            strokeWidth="1.2"
          />

          <path
            d="M160 448H440 M190 463H410"
            stroke="#657C66"
            strokeOpacity="0.28"
          />

          {/* Glass refraction */}
          <path
            d="M100 140C205 80 315 75 425 145"
            stroke="url(#vl-reflection)"
            strokeWidth="22"
            strokeLinecap="round"
          />

          <path
            d="M120 170C205 118 300 108 390 152"
            stroke="#FFFFFF"
            strokeOpacity="0.28"
            strokeWidth="2"
          />

          <path
            d="M370 450C425 405 452 345 456 290"
            stroke="#C5AA7A"
            strokeOpacity="0.5"
            strokeWidth="2"
          />

          {/* Subtle focal illumination */}
          <circle
            cx="300"
            cy="300"
            r="145"
            fill="url(#vl-center)"
            opacity="0.55"
          />
        </g>

        {/* Inner optical elements */}
        <circle
          cx="300"
          cy="300"
          r="207"
          stroke="#FCFBF7"
          strokeOpacity="0.85"
          strokeWidth="1.5"
        />

        <circle
          cx="300"
          cy="300"
          r="191"
          stroke="#C5AA7A"
          strokeOpacity="0.48"
          strokeWidth="1"
        />

        <circle
          cx="300"
          cy="300"
          r="177"
          stroke="#657C66"
          strokeOpacity="0.42"
          strokeWidth="1"
        />

        <circle
          cx="300"
          cy="300"
          r="151"
          stroke="#FCFBF7"
          strokeOpacity="0.5"
          strokeWidth="1"
        />

        {/* Central focal aperture */}
        <circle
          cx="300"
          cy="300"
          r="74"
          fill="url(#vl-center)"
          stroke="#C5AA7A"
          strokeOpacity="0.75"
          strokeWidth="1.4"
        />

        <circle
          cx="300"
          cy="300"
          r="53"
          stroke="#FCFBF7"
          strokeOpacity="0.75"
          strokeWidth="1.2"
        />

        <circle
          cx="300"
          cy="300"
          r="34"
          stroke="#657C66"
          strokeOpacity="0.7"
          strokeWidth="1"
        />

        <circle cx="300" cy="300" r="7" fill="#C5AA7A" />
        <circle cx="300" cy="300" r="3" fill="#FCFBF7" />

        {/* Fine optical alignment */}
        <path
          d="M300 45V90 M300 510V555 M45 300H90 M510 300H555"
          stroke="#C5AA7A"
          strokeOpacity="0.8"
          strokeWidth="1.5"
        />

        <path
          d="M300 108V145 M300 455V492 M108 300H145 M455 300H492"
          stroke="#657C66"
          strokeOpacity="0.45"
          strokeWidth="1"
        />

        {/* Small registration points */}
        {showAnnotations && (
          <g fill="#C5AA7A">
            <circle cx="300" cy="67" r="3" />
            <circle cx="533" cy="300" r="3" />
            <circle cx="300" cy="533" r="3" />
            <circle cx="67" cy="300" r="3" />
          </g>
        )}

        {/* Final glass edge highlights */}
        <path
          d="M160 125C202 89 250 68 300 67"
          stroke="#FFFFFF"
          strokeOpacity="0.75"
          strokeWidth="2.5"
          strokeLinecap="round"
        />

        <path
          d="M445 390C462 362 470 330 471 300"
          stroke="#C5AA7A"
          strokeOpacity="0.55"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

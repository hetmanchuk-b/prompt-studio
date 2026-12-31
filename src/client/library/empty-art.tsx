// A small stack of blank library cards. Colors follow the active theme.
export function EmptyArt() {
  return (
    <svg
      aria-hidden="true"
      width="194"
      height="136"
      viewBox="0 0 194 136"
      fill="none"
      className="empty-art"
    >
      <defs>
        <linearGradient id="paper" x2=".3" y2="1">
          <stop stopColor="var(--paper-top)" />
          <stop offset="1" stopColor="var(--paper-bottom)" />
        </linearGradient>
        <linearGradient id="ink" x2=".85" y2="1">
          <stop stopColor="#c1b0ff" />
          <stop offset="1" stopColor="#7355db" />
        </linearGradient>
      </defs>
      <ellipse
        cx="97"
        cy="70"
        rx="89"
        ry="43"
        stroke="currentColor"
        strokeDasharray="2 5"
        opacity=".36"
        transform="rotate(-16 97 70)"
      />
      {[-21, 21].map((angle) => (
        <g key={angle} transform={`rotate(${angle} 97 114)`}>
          <rect
            x="64"
            y="31"
            width="66"
            height="82"
            rx="10"
            fill="var(--paper-bottom)"
            stroke="currentColor"
            strokeOpacity=".6"
          />
          <rect
            x="71"
            y="39"
            width="52"
            height="38"
            rx="5"
            fill="currentColor"
            opacity=".16"
          />
        </g>
      ))}
      <rect
        x="60"
        y="17"
        width="74"
        height="95"
        rx="11"
        fill="url(#paper)"
        stroke="currentColor"
      />
      <rect
        x="68"
        y="25"
        width="58"
        height="51"
        rx="6"
        fill="currentColor"
        opacity=".18"
      />
      <circle cx="107" cy="40" r="6" fill="url(#ink)" />
      <path
        d="M68 64L82 48Q85 45 88 48L100 60L109 53Q111 51 114 54L126 66V70Q126 76 120 76H74Q68 76 68 70Z"
        fill="url(#ink)"
      />
      <path
        d="M71 87H112M71 96H94"
        stroke="currentColor"
        opacity=".6"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path
        d="M147 11Q148 22 158 23Q148 24 147 35Q146 24 136 23Q146 22 147 11M39 82Q40 90 47 91Q40 92 39 100Q38 92 31 91Q38 90 39 82"
        fill="currentColor"
      />
      <circle cx="39" cy="34" r="2.5" fill="currentColor" />
      <circle cx="162" cy="85" r="2" fill="currentColor" />
    </svg>
  );
}

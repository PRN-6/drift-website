interface PrnLogoProps {
  className?: string;
}

/** Architectural motorsport monogram mark for PRN. */
export function PrnLogo({ className = "h-[22px] w-auto" }: PrnLogoProps) {
  return (
    <svg
      viewBox="0 0 112 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="PRN"
      className={className}
    >
      {/* Crimson forward apex slash */}
      <polygon points="8,4 15,4 9,28 2,28" fill="#dc2626" />
      <polygon points="17,4 20.5,4 14.5,28 11,28" fill="#0f172a" fillOpacity="0.22" />

      {/* P */}
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M27 4H45L49 8V14L45 18H32.5V28H27V4ZM32.5 8.8V13.6H43.2L44.2 12.6V9.8L43.2 8.8H32.5Z"
        fill="#0f172a"
      />

      {/* R */}
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M55 4H73L77 8V13.8L73.5 17.2L77.5 28H71.5L67.8 18H60.5V28H55V4ZM60.5 8.8V13.6H71.2L72.2 12.6V9.8L71.2 8.8H60.5Z"
        fill="#0f172a"
      />

      {/* N */}
      <path d="M83 4H89.5L101.5 19.2V4H107V28H100.5L88.5 12.2V28H83V4Z" fill="#0f172a" />
    </svg>
  );
}

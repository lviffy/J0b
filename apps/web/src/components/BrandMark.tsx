export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect width="64" height="64" rx="14" fill="#0007CD" />
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="12"
        stroke="#4F5BFF"
        strokeOpacity="0.45"
        strokeWidth="2"
      />
      <text
        x="32"
        y="32"
        dy="0.35em"
        textAnchor="middle"
        fontFamily="ui-sans-serif, system-ui, -apple-system, sans-serif"
        fontSize="32"
        fontWeight="700"
        fill="#FFFFFF"
      >
        T
      </text>
    </svg>
  );
}

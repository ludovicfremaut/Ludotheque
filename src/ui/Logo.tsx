/** La marque : trois boîtes empilées, celle du milieu sort de la pile. */
export function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <rect width="48" height="48" rx="8" fill="#F6C21C" />
      <rect x="9" y="9" width="27" height="8" rx="1.5" fill="#1F6B45" />
      <rect x="15" y="18.5" width="28" height="11" rx="1.5" fill="#C12D1A" />
      <rect x="7" y="31" width="30" height="8" rx="1.5" fill="#1D5A9E" />
    </svg>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="brand">
      <svg viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <path
          d="M13 7H8a1 1 0 0 0-1 1v5m20-6h5a1 1 0 0 1 1 1v5M7 27v5a1 1 0 0 0 1 1h5m20-6v5a1 1 0 0 1-1 1h-5"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d="m20 11 2.6 6.4L29 20l-6.4 2.6L20 29l-2.6-6.4L11 20l6.4-2.6L20 11Z"
          fill="currentColor"
        />
      </svg>
      {!compact && (
        <span>
          góc đẹp<small>AI</small>
        </span>
      )}
    </span>
  );
}

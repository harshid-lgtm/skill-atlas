import { Link } from 'react-router-dom';

export function AtlasMark({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <rect width="28" height="28" rx="7" fill="var(--accent)" />
      <path
        d="M5.5 9.2 10.7 7v12.1L5.5 21V9.2Zm5.2-2.2 6.5 2.1v12.1l-6.5-2.2V7Zm6.5 2.1 5.3-2.2v12L17.2 19V9.1Z"
        fill="var(--accent-ink)"
        stroke="var(--accent-ink)"
        strokeWidth="0.8"
        strokeLinejoin="round"
      />
      <path d="M10.7 7v11.9m6.5-9.8V21" stroke="var(--accent)" strokeWidth="1.2" />
      <circle cx="19.8" cy="8" r="1.45" fill="var(--sheet)" />
    </svg>
  );
}

export function Logo() {
  return (
    <Link to="/" className="brand" aria-label="Skill Atlas home">
      <AtlasMark />
      <span className="brand-name">Skill Atlas</span>
    </Link>
  );
}

import React from 'react';

interface BrandLogoProps {
  size?: number;
  inverted?: boolean;
  mono?: boolean;
  className?: string;
}

/**
 * Fontainer — Ink-Trap Aperture mark (LogoSystem-grade geometric identity).
 * Four concave corner quadrants carve an optical registration star around a vermilion core.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 32,
  inverted = false,
  mono = false,
  className = '',
}) => {
  const primary = inverted ? '#FAF8F4' : '#141416';
  const accent = mono ? primary : '#E6391A';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path d="M8 8H30V14C30 22.837 22.837 30 14 30H8V8Z" fill={primary} />
      <path d="M56 8V30H50C41.163 30 34 22.837 34 14V8H56Z" fill={primary} />
      <path d="M8 56V34H14C22.837 34 30 41.163 30 50V56H8Z" fill={primary} />
      <path d="M56 56H34V50C34 41.163 41.163 34 50 34H56V56Z" fill={primary} />
      <circle cx="32" cy="32" r="5.8" fill={accent} />
    </svg>
  );
};

interface BrandWordmarkProps {
  size?: number;
  inverted?: boolean;
  className?: string;
}

export const BrandWordmark: React.FC<BrandWordmarkProps> = ({
  size = 28,
  inverted = false,
  className = '',
}) => {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <BrandLogo size={size} inverted={inverted} />
      <span
        className={`text-base tracking-[-0.02em] leading-none font-bold ${
          inverted ? 'text-[#FAF8F4]' : 'text-[var(--ink)]'
        }`}
        style={{ fontFamily: 'var(--font-sans)' }}
      >
        Fontainer
      </span>
    </span>
  );
};

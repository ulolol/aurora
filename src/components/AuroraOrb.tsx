import React from 'react';

export interface AuroraOrbProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  state?: 'idle' | 'thinking' | 'researching';
  className?: string;
}

const SIZE_MAP: Record<NonNullable<AuroraOrbProps['size']>, number> = {
  xs: 22,
  sm: 28,
  md: 36,
  lg: 54,
};

/**
 * Custom luminous Aurora Orb emblem inspired by the Orbix Studio glowing blue pearl sphere.
 */
export const AuroraOrb: React.FC<AuroraOrbProps> = ({
  size = 'sm',
  state = 'idle',
  className = '',
}) => {
  const px = SIZE_MAP[size];
  const isAnimating = state !== 'idle';

  return (
    <span
      className={`aurora-orb aurora-orb--${state} ${className}`}
      aria-hidden="true"
      style={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: px,
        height: px,
        borderRadius: '50%',
        flexShrink: 0,
        background:
          state === 'researching'
            ? 'radial-gradient(circle at 32% 28%, #FFFFFF 0%, #FFD4EC 22%, #63B3FF 54%, #7B3FE4 84%, #101A4B 100%)'
            : 'radial-gradient(circle at 32% 26%, #FFFFFF 0%, #A8DEFF 24%, #2F80ED 58%, #102B7A 86%, #071238 100%)',
        boxShadow:
          state === 'researching'
            ? '0 0 18px rgba(244, 91, 147, 0.55), 0 0 30px rgba(56, 189, 248, 0.45), inset -3px -4px 8px rgba(7, 14, 42, 0.65)'
            : isAnimating
              ? '0 0 16px rgba(94, 194, 255, 0.6), 0 0 28px rgba(47, 128, 237, 0.4), inset -3px -4px 8px rgba(7, 14, 42, 0.65)'
              : '0 0 12px rgba(76, 166, 255, 0.42), inset -3px -4px 7px rgba(7, 14, 42, 0.65)',
        animation:
          state === 'researching'
            ? 'auroraOrbPulse 1.6s ease-in-out infinite'
            : state === 'thinking'
              ? 'auroraOrbPulse 2.2s ease-in-out infinite'
              : undefined,
      }}
    >
      <svg
        width={px}
        height={px}
        viewBox="0 0 40 40"
        fill="none"
        style={{ display: 'block', borderRadius: '50%' }}
      >
        <ellipse
          cx="14"
          cy="11.5"
          rx="6.2"
          ry="3.4"
          transform="rotate(-24 14 11.5)"
          fill="rgba(255,255,255,0.68)"
        />
        <path
          d="M8 24C12.5 18 19 27 25 20.5C28.5 16.8 31.5 17 34 19"
          stroke="rgba(255,255,255,0.34)"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
      <style>{`
        @keyframes auroraOrbPulse {
          0%, 100% { transform: scale(1); filter: brightness(1); }
          50% { transform: scale(1.07); filter: brightness(1.16); }
        }
      `}</style>
    </span>
  );
};

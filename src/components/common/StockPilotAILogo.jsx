import React from 'react';
import { cn } from '../lib/utils';

const LOGO_SRC = '/stockpilot-ai-logo-transparent.png';

/**
 * Pilot AI Glowing "S" Logo Component.
 * Supports various preset sizes, optional high-contrast badge variant, and custom styling.
 */
export function StockPilotAILogo({
  size = 'md',
  variant = 'default',
  className = '',
  style = {},
  alt = 'Pilot AI Logo',
}) {
  const sizeMap = {
    xs: 'w-4 h-4',
    sm: 'w-5 h-5',
    md: 'w-7 h-7',
    lg: 'w-8 h-8',
    xl: 'w-12 h-12',
    '2xl': 'w-16 h-16',
  };

  const sizeClass = sizeMap[size] || size;

  if (variant === 'badge') {
    return (
      <span
        className={cn(
          'inline-flex items-center justify-center rounded-full bg-white/95 p-0.5 shadow-xs ring-1 ring-white/40 shrink-0',
          sizeClass,
          className
        )}
        style={style}
      >
        <img
          src={LOGO_SRC}
          alt={alt}
          className="w-full h-full object-contain select-none"
          draggable={false}
          loading="eager"
        />
      </span>
    );
  }

  return (
    <img
      src={LOGO_SRC}
      alt={alt}
      className={`object-contain shrink-0 select-none ${sizeClass} ${className}`}
      style={{
        ...style,
      }}
      loading="eager"
    />
  );
}


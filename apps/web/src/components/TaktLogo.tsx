import { DEFAULT_APP_NAME } from '@takt/shared';

interface TaktLogoProps {
  size?: number;
  showWordmark?: boolean;
  appName?: string;
  faviconUrl?: string | null;
  className?: string;
}

export function DefaultTaktMark({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className="shrink-0"
      aria-hidden="true"
    >
      <rect width="64" height="64" rx="14" fill="#141414" />
      <rect
        x="2.5"
        y="2.5"
        width="59"
        height="59"
        rx="11.5"
        stroke="#FFFFFF"
        strokeOpacity="0.16"
        strokeWidth="2.5"
      />
      <rect x="17" y="24" width="4.5" height="22" rx="2.25" fill="#F4F4F4" fillOpacity="0.45" />
      <rect x="29.75" y="16" width="4.5" height="32" rx="2.25" fill="#F4F4F4" />
      <rect x="42.5" y="22" width="4.5" height="24" rx="2.25" fill="#F4F4F4" fillOpacity="0.45" />
      <circle cx="32" cy="24" r="5.5" fill="#0099FF" />
    </svg>
  );
}

export function TaktLogo({
  size = 20,
  showWordmark = true,
  appName = DEFAULT_APP_NAME,
  faviconUrl = null,
  className = '',
}: TaktLogoProps) {
  const displayName = appName.trim() || DEFAULT_APP_NAME;

  return (
    <div className={`inline-flex items-center gap-2 select-none min-w-0 ${className}`}>
      {faviconUrl ? (
        <img
          src={faviconUrl}
          alt={displayName}
          width={size}
          height={size}
          style={{ width: size, height: size }}
          className="shrink-0 rounded-[5px] object-cover"
        />
      ) : (
        <DefaultTaktMark size={size} />
      )}
      {showWordmark && (
        <span className="truncate font-display text-[16px] font-semibold tracking-[-0.03em] text-[#F4F4F4]">
          {displayName}
        </span>
      )}
    </div>
  );
}

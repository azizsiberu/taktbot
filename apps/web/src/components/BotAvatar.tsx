interface BotAvatarProps {
  id?: string;
  name?: string;
  color?: string;
  size?: number;
  isChief?: boolean;
  isGroup?: boolean;
  className?: string;
}

const MATERIAL_SHAPES = ['squircle', 'clover', 'cookie', 'octagon', 'arch'] as const;

function hashIndex(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) | 0;
  }
  return Math.abs(h) % MATERIAL_SHAPES.length;
}

function getInitial(name?: string, id?: string): string {
  const cleaned = (name || id || 'B').replace(/^@+/, '').replace(/^bot_/, '').trim();
  return (cleaned[0] || 'B').toUpperCase();
}

/**
 * Opsi 1 — Google Material 3 Expressive Shapes + Minimal Crisp Icons & Monograms.
 * Distinct Antigravity / Google Design identity (zero Grok blob-eyes).
 */
export function BotAvatar({
  id = 'bot',
  name,
  color = '#5B8DEF',
  size = 36,
  isChief = false,
  isGroup = false,
  className = '',
}: BotAvatarProps) {
  // Chief of Staff: Material 3 Scalloped Flower + subtle 4-color Google ring + 4-point star
  if (isChief) {
    return (
      <div
        className={`relative inline-flex shrink-0 items-center justify-center ${className}`}
        style={{ width: size, height: size }}
      >
        <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
          {/* Material 3 8-lobed scalloped badge */}
          <path
            d="M24 3.5C27.2 3.5 29.4 6.2 32.3 7.4C35.2 8.6 38.6 8.2 40.8 10.4C43 12.6 42.6 16 43.8 18.9C45 21.8 47.7 24 47.7 27.2C47.7 30.4 45 32.6 43.8 35.5C42.6 38.4 43 41.8 40.8 44C38.6 46.2 35.2 45.8 32.3 47C29.4 48.2 27.2 50.9 24 50.9"
            transform="scale(0.88) translate(3.2, -1.5)"
            fill="none"
          />
          <rect x="4" y="4" width="40" height="40" rx="14" fill="#181818" />
          {/* Subtle 4-color Google quad arc */}
          <path
            d="M24 5.5 A18.5 18.5 0 0 1 42.5 24"
            stroke="#4285F4"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M42.5 24 A18.5 18.5 0 0 1 24 42.5"
            stroke="#34A853"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M24 42.5 A18.5 18.5 0 0 1 5.5 24"
            stroke="#FBBC04"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M5.5 24 A18.5 18.5 0 0 1 24 5.5"
            stroke="#EA4335"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          {/* Crisp 4-point Antigravity/Gemini geometric star */}
          <path
            d="M24 12.5C24.7 19.1 28.9 23.3 35.5 24C28.9 24.7 24.7 28.9 24 35.5C23.3 28.9 19.1 24.7 12.5 24C19.1 23.3 23.3 19.1 24 12.5Z"
            fill="#F4F4F4"
          />
        </svg>
      </div>
    );
  }

  // Group room: Dual overlapping Material 3 geometric tiles
  if (isGroup) {
    return (
      <div
        className={`inline-flex shrink-0 items-center justify-center ${className}`}
        style={{ width: size, height: size }}
      >
        <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
          <rect x="4" y="6" width="26" height="26" rx="9" fill={color} fillOpacity="0.32" />
          <rect
            x="4"
            y="6"
            width="26"
            height="26"
            rx="9"
            stroke={color}
            strokeWidth="1.8"
            strokeOpacity="0.7"
          />
          <rect x="17" y="15" width="27" height="27" rx="10" fill={color} />
          <rect
            x="17"
            y="15"
            width="27"
            height="27"
            rx="10"
            stroke="#121212"
            strokeWidth="2.4"
          />
          {/* Clean 3-dot orchestration mark */}
          <circle cx="25.5" cy="28.5" r="2.2" fill="#0A0A0A" />
          <circle cx="30.5" cy="28.5" r="2.2" fill="#0A0A0A" />
          <circle cx="35.5" cy="28.5" r="2.2" fill="#0A0A0A" />
        </svg>
      </div>
    );
  }

  // Built-in specialist bots get tailored Material 3 shapes + crisp minimal icons
  const shape =
    id === 'bot_coder'
      ? 'squircle'
      : id === 'bot_research'
        ? 'clover'
        : id === 'bot_ops'
          ? 'octagon'
          : id === 'bot_writer'
            ? 'arch'
            : MATERIAL_SHAPES[hashIndex(id)];

  const isBuiltin =
    id === 'bot_coder' || id === 'bot_research' || id === 'bot_ops' || id === 'bot_writer';
  const initial = getInitial(name, id);

  return (
    <div
      className={`inline-flex shrink-0 items-center justify-center ${className}`}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
        {/* Material 3 Expressive Shape Base */}
        {shape === 'squircle' && <rect x="5" y="5" width="38" height="38" rx="13" fill={color} />}
        {shape === 'clover' && (
          <g fill={color}>
            <circle cx="17.5" cy="17.5" r="11.5" />
            <circle cx="30.5" cy="17.5" r="11.5" />
            <circle cx="17.5" cy="30.5" r="11.5" />
            <circle cx="30.5" cy="30.5" r="11.5" />
            <rect x="14" y="14" width="20" height="20" />
          </g>
        )}
        {shape === 'cookie' && (
          <g fill={color}>
            <rect x="7" y="7" width="34" height="34" rx="11" />
            <rect x="7" y="7" width="34" height="34" rx="11" transform="rotate(45 24 24)" />
          </g>
        )}
        {shape === 'octagon' && (
          <path
            d="M17 5H31L43 17V31L31 43H17L5 31V17L17 5Z"
            fill={color}
            stroke={color}
            strokeWidth="3"
            strokeLinejoin="round"
          />
        )}
        {shape === 'arch' && (
          <path
            d="M8 23C8 13.06 15.16 5 24 5C32.84 5 40 13.06 40 23V35C40 39.42 36.42 43 32 43H16C11.58 43 8 39.42 8 35V23Z"
            fill={color}
          />
        )}

        {/* Crisp Icon Glyphs for Built-in Specialists */}
        {id === 'bot_coder' && (
          <g stroke="#0A0A0A" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M18.5 18.5L13 24L18.5 29.5" />
            <path d="M29.5 18.5L35 24L29.5 29.5" />
            <path d="M26 16.5L22 31.5" />
          </g>
        )}

        {id === 'bot_research' && (
          <g stroke="#0A0A0A" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="22.5" cy="22.5" r="7" />
            <path d="M28 28L33.5 33.5" />
          </g>
        )}

        {id === 'bot_ops' && (
          <g stroke="#0A0A0A" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M15.5 18.5L21 24L15.5 29.5" />
            <path d="M24.5 29.5H32.5" />
          </g>
        )}

        {id === 'bot_writer' && (
          <g stroke="#0A0A0A" strokeWidth="2.7" strokeLinecap="round">
            <path d="M16.5 19.5H31.5" />
            <path d="M16.5 25.5H28.5" />
            <path d="M16.5 31.5H24.5" />
          </g>
        )}

        {/* Crisp Monogram Initial for Custom Bots (e.g. K for Kinan, D for Designer) */}
        {!isBuiltin && (
          <text
            x="24"
            y="25.5"
            textAnchor="middle"
            dominantBaseline="central"
            fill="#0A0A0A"
            fontFamily="Bricolage Grotesque, system-ui, sans-serif"
            fontSize="20"
            fontWeight="700"
          >
            {initial}
          </text>
        )}
      </svg>
    </div>
  );
}

import { BALL_MUTATIONS, CUES } from '../data/catalog';
import { BallMutationId, CueId, RelicId, SabotageId } from '../types';

export type UiIconName =
  | 'play'
  | 'sound_on'
  | 'sound_off'
  | 'book'
  | 'pause'
  | 'palette'
  | 'trophy'
  | 'dice'
  | 'heal'
  | 'coin'
  | 'heart'
  | 'skull'
  | 'check'
  | 'warn'
  | 'move4'
  | 'reset'
  | 'aim_mode'
  | 'cam_mode'
  | 'cam_45'
  | 'cam_cue'
  | 'cam_top'
  | 'walk'
  | 'orbit_l'
  | 'orbit_r'
  | 'zoom_in'
  | 'zoom_out'
  | 'eye'
  | 'fullscreen'
  | 'bag_balls'
  | 'arrow_right'
  | 'chevron_left'
  | 'chevron_right'
  | 'star'
  | 'bolt_speed'
  | 'camera_more'
  | 'close';

export function uiIcon(name: UiIconName, size = 16): string {
  const s = `width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" style="vertical-align:middle;flex-shrink:0"`;
  switch (name) {
    case 'play':
      return `<svg ${s}><polygon points="6,4 20,12 6,20" fill="currentColor"/></svg>`;
    case 'sound_on':
      return `<svg ${s}><polygon points="3,9 8,9 13,4 13,20 8,15 3,15" fill="currentColor"/><path d="M16.5 8.5C18 10 18 14 16.5 15.5M19.5 5.5C22.5 9 22.5 15 19.5 18.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`;
    case 'sound_off':
      return `<svg ${s}><polygon points="3,9 8,9 13,4 13,20 8,15 3,15" fill="currentColor"/><path d="M16 9L22 15M22 9L16 15" stroke="#ef4444" stroke-width="2.4" stroke-linecap="round"/></svg>`;
    case 'book':
      return `<svg ${s}><path d="M4 5.5C4 4.4 5 3.5 6.2 3.5H11.5V20H6.2C5 20 4 20.6 4 21.2V5.5Z" stroke="currentColor" stroke-width="2"/><path d="M20 5.5C20 4.4 19 3.5 17.8 3.5H12.5V20H17.8C19 20 20 20.6 20 21.2V5.5Z" stroke="currentColor" stroke-width="2"/></svg>`;
    case 'pause':
      return `<svg ${s}><rect x="4" y="5" width="16" height="2.6" rx="1" fill="currentColor"/><rect x="4" y="10.7" width="16" height="2.6" rx="1" fill="currentColor"/><rect x="4" y="16.4" width="16" height="2.6" rx="1" fill="currentColor"/></svg>`;
    case 'palette':
      return `<svg ${s}><path d="M12 3C7 3 3 7 3 12C3 17 7 21 11.5 21C13 21 14 19.8 14 18.5C14 17.8 13.7 17.2 13.5 16.6C13.3 16 13.8 15 14.8 15H16.5C19.5 15 21 13 21 10.5C21 6.4 17 3 12 3Z" stroke="currentColor" stroke-width="2"/><circle cx="8" cy="10" r="1.6" fill="#ef4444"/><circle cx="12" cy="7.5" r="1.6" fill="#eab308"/><circle cx="16" cy="10" r="1.6" fill="#22c55e"/><circle cx="8.5" cy="14.5" r="1.6" fill="#38bdf8"/></svg>`;
    case 'trophy':
      return `<svg ${s}><path d="M7 4H17V10C17 12.8 14.8 15 12 15C9.2 15 7 12.8 7 10V4Z" stroke="currentColor" stroke-width="2"/><path d="M7 6H4V8C4 10 5.5 11.5 7 11.5M17 6H20V8C20 10 18.5 11.5 17 11.5M12 15V19M8 20H16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
    case 'dice':
      return `<svg ${s}><rect x="3.5" y="3.5" width="17" height="17" rx="3" stroke="currentColor" stroke-width="2"/><circle cx="8.5" cy="8.5" r="1.6" fill="currentColor"/><circle cx="15.5" cy="8.5" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="8.5" cy="15.5" r="1.6" fill="currentColor"/><circle cx="15.5" cy="15.5" r="1.6" fill="currentColor"/></svg>`;
    case 'heal':
      return `<svg ${s}><rect x="9.5" y="4" width="5" height="16" rx="1" fill="#4ade80"/><rect x="4" y="9.5" width="16" height="5" rx="1" fill="#4ade80"/></svg>`;
    case 'coin':
      return `<svg ${s}><circle cx="12" cy="12" r="9" fill="#eab308" stroke="#713f12" stroke-width="1.8"/><path d="M12 6.5V17.5M14.5 9.2C14.5 8.1 13.4 7.5 12 7.5C10.5 7.5 9.5 8.2 9.5 9.3C9.5 10.5 10.7 11 12 11.4C13.5 11.9 14.7 12.4 14.7 13.9C14.7 15.2 13.5 16 12 16C10.4 16 9.3 15.2 9.3 14" stroke="#1c1917" stroke-width="1.9" stroke-linecap="round"/></svg>`;
    case 'heart':
      return `<svg ${s}><path d="M12 20.5L4.8 13.4C2.9 11.5 2.9 8.4 4.8 6.5C6.6 4.7 9.5 4.7 11.3 6.5L12 7.2L12.7 6.5C14.5 4.7 17.4 4.7 19.2 6.5C21.1 8.4 21.1 11.5 19.2 13.4L12 20.5Z" fill="currentColor"/></svg>`;
    case 'skull':
      return `<svg ${s}><path d="M12 3C7.6 3 4.5 6.1 4.5 10.2C4.5 12.7 5.7 14.8 7.5 16V19.5H16.5V16C18.3 14.8 19.5 12.7 19.5 10.2C19.5 6.1 16.4 3 12 3Z" stroke="currentColor" stroke-width="2"/><circle cx="9.2" cy="10.8" r="1.8" fill="currentColor"/><circle cx="14.8" cy="10.8" r="1.8" fill="currentColor"/><path d="M10 19.5V17M14 19.5V17" stroke="currentColor" stroke-width="1.8"/></svg>`;
    case 'check':
      return `<svg ${s}><path d="M4.5 12.5L9.5 17.5L19.5 6.5" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    case 'warn':
      return `<svg ${s}><polygon points="12,3 22,20 2,20" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round"/><path d="M12 9.5V14.2" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/><circle cx="12" cy="17.3" r="1.2" fill="currentColor"/></svg>`;
    case 'move4':
      return `<svg ${s}><path d="M12 2L9 5.5H15L12 2ZM12 22L9 18.5H15L12 22ZM2 12L5.5 9V15L2 12ZM22 12L18.5 9V15L22 12Z" fill="currentColor"/><path d="M12 5V19M5 12H19" stroke="currentColor" stroke-width="2.2"/></svg>`;
    case 'reset':
      return `<svg ${s}><path d="M4.5 12C4.5 7.9 7.9 4.5 12 4.5C15.1 4.5 17.7 6.3 18.9 9M19.5 4.5V9.2H14.8M19.5 12C19.5 16.1 16.1 19.5 12 19.5C8.9 19.5 6.3 17.7 5.1 15" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    case 'aim_mode':
      return `<svg ${s}><circle cx="12" cy="12" r="7.5" stroke="currentColor" stroke-width="2"/><path d="M12 2V6.5M12 17.5V22M2 12H6.5M17.5 12H22" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="12" r="2" fill="currentColor"/></svg>`;
    case 'cam_mode':
      return `<svg ${s}><path d="M3 8.5L12 4L21 8.5V15.5L12 20L3 15.5V8.5Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M3 8.5L12 13L21 8.5M12 13V20" stroke="currentColor" stroke-width="1.8"/></svg>`;
    case 'cam_45':
      return `<svg ${s}><polygon points="12,4 21,9.5 12,15 3,9.5" stroke="currentColor" stroke-width="2" fill="none"/><path d="M3 13.5L12 19L21 13.5" stroke="currentColor" stroke-width="2"/></svg>`;
    case 'cam_cue':
      return `<svg ${s}><circle cx="15" cy="9" r="4.5" stroke="currentColor" stroke-width="2"/><path d="M3 21L12 12" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/></svg>`;
    case 'cam_top':
      return `<svg ${s}><rect x="3" y="5" width="18" height="14" rx="1.5" stroke="currentColor" stroke-width="2"/><circle cx="8" cy="12" r="1.8" fill="currentColor"/><circle cx="15" cy="10" r="1.5" fill="currentColor"/><circle cx="15" cy="14" r="1.5" fill="currentColor"/></svg>`;
    case 'walk':
      return `<svg ${s}><circle cx="12.5" cy="4.5" r="2.2" fill="currentColor"/><path d="M9.5 9.5L12.5 8L15.5 10.5L17.5 13M12.2 8.5L10.8 14L7.5 20M11.8 14L15 16.5L16.2 20.5M9.5 9.5L7 12.5" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    case 'orbit_l':
      return `<svg ${s}><path d="M8 7L4 11L8 15" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M4.5 11H14.5C17.8 11 20 12.8 20 15.2C20 17.5 17.8 19 14.5 19H11" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`;
    case 'orbit_r':
      return `<svg ${s}><path d="M16 7L20 11L16 15" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M19.5 11H9.5C6.2 11 4 12.8 4 15.2C4 17.5 6.2 19 9.5 19H13" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`;
    case 'zoom_in':
      return `<svg ${s}><circle cx="10.5" cy="10.5" r="6.5" stroke="currentColor" stroke-width="2.1"/><path d="M15.5 15.5L20.5 20.5M10.5 7.5V13.5M7.5 10.5H13.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`;
    case 'zoom_out':
      return `<svg ${s}><circle cx="10.5" cy="10.5" r="6.5" stroke="currentColor" stroke-width="2.1"/><path d="M15.5 15.5L20.5 20.5M7.5 10.5H13.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`;
    case 'eye':
      return `<svg ${s}><path d="M2.5 12C4.5 7.5 8 5.2 12 5.2C16 5.2 19.5 7.5 21.5 12C19.5 16.5 16 18.8 12 18.8C8 18.8 4.5 16.5 2.5 12Z" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="3.2" fill="currentColor"/></svg>`;
    case 'fullscreen':
      return `<svg ${s}><path d="M4 9V4H9M15 4H20V9M20 15V20H15M9 20H4V15" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    case 'bag_balls':
      return `<svg ${s}><circle cx="12" cy="7.5" r="4" fill="#22c55e" stroke="#052e16" stroke-width="1.4"/><circle cx="7.8" cy="15.2" r="4" fill="#eab308" stroke="#422006" stroke-width="1.4"/><circle cx="16.2" cy="15.2" r="4" fill="#f8fafc" stroke="#1e293b" stroke-width="1.4"/></svg>`;
    case 'arrow_right':
      return `<svg ${s}><path d="M5 12H19M13 6L19 12L13 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    case 'chevron_left':
      return `<svg ${s}><path d="M15 5L8 12L15 19" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    case 'chevron_right':
      return `<svg ${s}><path d="M9 5L16 12L9 19" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    case 'star':
      return `<svg ${s}><polygon points="12,2.5 14.9,8.5 21.5,9.4 16.7,14 17.9,20.6 12,17.4 6.1,20.6 7.3,14 2.5,9.4 9.1,8.5" fill="currentColor"/></svg>`;
    case 'bolt_speed':
      return `<svg ${s}><polygon points="4,5 13,12 4,19" fill="currentColor"/><polygon points="12,5 21,12 12,19" fill="currentColor"/></svg>`;
    case 'camera_more':
      return `<svg ${s}><rect x="3" y="6" width="13" height="12" rx="2" stroke="currentColor" stroke-width="2"/><circle cx="9.5" cy="12" r="2.6" fill="currentColor"/><path d="M19.5 8.5V15.5M16 12H23" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/></svg>`;
    case 'close':
      return `<svg ${s}><path d="M6 6L18 18M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`;
  }
}

export function avatarSvg(id: string, size = 32): string {
  const s = `width="${size}" height="${size}" viewBox="0 0 36 36" fill="none" style="display:block;flex-shrink:0"`;
  if (id === 'player') {
    return `<svg ${s}>
      <rect x="1" y="1" width="34" height="34" rx="5" fill="#102618" stroke="#22c55e" stroke-width="2"/>
      <path d="M7 33C8 26 12 24 18 24C24 24 28 26 29 33" fill="#15803d"/>
      <circle cx="18" cy="15.5" r="7" fill="#d6a77a"/>
      <path d="M10.5 13.5C11 9 14.5 7 18.5 7C22.5 7 25.5 9.5 25.5 13.5H10.5Z" fill="#292524"/>
      <rect x="10" y="12.2" width="17" height="2.4" rx="1" fill="#eab308"/>
      <circle cx="15.5" cy="16" r="1.3" fill="#111"/><circle cx="20.8" cy="16" r="1.3" fill="#111"/>
      <path d="M21 20L27 21.5" stroke="#f5f5f4" stroke-width="1.8" stroke-linecap="round"/>
      <circle cx="27.4" cy="21.6" r="1.1" fill="#ff4500"/>
    </svg>`;
  }
  if (id === 'ze_ficha') {
    return `<svg ${s}>
      <rect x="1" y="1" width="34" height="34" rx="5" fill="#261212" stroke="#ef4444" stroke-width="2"/>
      <path d="M7 33C8 26 12 24 18 24C24 24 28 26 29 33" fill="#3f3f46"/>
      <circle cx="18" cy="16" r="6.8" fill="#c2956e"/>
      <path d="M10 13C11 8.5 15 7.5 19 8C23 8.5 25 11 25.5 13.5L10 13Z" fill="#7f1d1d"/>
      <path d="M9 12.8H23" stroke="#b91c1c" stroke-width="2.4" stroke-linecap="round"/>
      <circle cx="15.4" cy="16.2" r="1.5" fill="#fde047"/><circle cx="20.6" cy="16.2" r="1.5" fill="#fde047"/>
    </svg>`;
  }
  if (id === 'magrao_giz') {
    return `<svg ${s}>
      <rect x="1" y="1" width="34" height="34" rx="5" fill="#17162b" stroke="#ef4444" stroke-width="2"/>
      <path d="M7 33C8 26 12 24 18 24C24 24 28 26 29 33" fill="#1e293b"/>
      <circle cx="18" cy="16.5" r="6.6" fill="#b08968"/>
      <polygon points="11,12.5 14,6.5 22,6.5 25,12.5" fill="#1e1b4b"/>
      <rect x="7.5" y="11.8" width="21" height="2.4" rx="1" fill="#312e81"/>
      <circle cx="15.4" cy="16.5" r="1.5" fill="#60a5fa"/><circle cx="20.6" cy="16.5" r="1.5" fill="#60a5fa"/>
    </svg>`;
  }
  if (id === 'caolho') {
    return `<svg ${s}>
      <rect x="1" y="1" width="34" height="34" rx="5" fill="#29140e" stroke="#ef4444" stroke-width="2"/>
      <path d="M7 33C8 26 12 24 18 24C24 24 28 26 29 33" fill="#292524"/>
      <circle cx="18" cy="16" r="7" fill="#9c7254"/>
      <path d="M11.5 12.5L24.5 17.5" stroke="#111" stroke-width="2"/>
      <circle cx="15.2" cy="15.8" r="2.7" fill="#111"/>
      <circle cx="21" cy="16" r="1.7" fill="#f97316"/>
      <path d="M15 20.5H21" stroke="#451a03" stroke-width="1.8"/>
    </svg>`;
  }
  return `<svg ${s}>
    <rect x="1" y="1" width="34" height="34" rx="5" fill="#1f090d" stroke="#ef4444" stroke-width="2"/>
    <path d="M6 33C7.5 25.5 12 23.5 18 23.5C24 23.5 28.5 25.5 30 33" fill="#180d10"/>
    <circle cx="18" cy="17" r="6.8" fill="#27272a"/>
    <polygon points="10.5,12 12,5.5 15.5,9.5 18,4.5 20.5,9.5 24,5.5 25.5,12" fill="#eab308" stroke="#713f12" stroke-width="1"/>
    <circle cx="15.3" cy="16.8" r="1.8" fill="#ef4444"/><circle cx="20.7" cy="16.8" r="1.8" fill="#ef4444"/>
  </svg>`;
}

export function ballMutationSvg(
  id: BallMutationId,
  size = 28,
  owner: 'player' | 'enemy' | 'eight' = 'player'
): string {
  const s = `width="${size}" height="${size}" viewBox="0 0 32 32" fill="none" style="display:inline-block;vertical-align:middle;flex-shrink:0"`;
  if (owner === 'eight') {
    return `<svg ${s}>
      <circle cx="16" cy="16" r="14" fill="#141418" stroke="#ffffff" stroke-width="2"/>
      <circle cx="11.5" cy="10.5" r="3.2" fill="rgba(255,255,255,0.22)"/>
      <circle cx="16" cy="16.5" r="6.2" fill="#f5e9d3"/>
      <text x="16" y="20" text-anchor="middle" font-size="10.5" font-weight="bold" font-family="monospace" fill="#dc2626">8</text>
    </svg>`;
  }

  const def = BALL_MUTATIONS[id];
  const baseFill =
    id === 'classic' ? (owner === 'player' ? '#c2412d' : '#312e81') : def.colorTint;
  const ringStroke = owner === 'player' ? '#22c55e' : '#ef4444';
  const tag = def.shortTag || (owner === 'player' ? '1' : '9');

  const extraOverlay =
    id === 'explosive'
      ? `<path d="M22 6L26 3" stroke="#facc15" stroke-width="2.2" stroke-linecap="round"/><circle cx="26.5" cy="2.8" r="2" fill="#ef4444"/>`
      : id === 'ghost'
      ? `<circle cx="16" cy="16" r="12.5" stroke="#a7f3d0" stroke-width="1.2" stroke-dasharray="3 2"/>`
      : id === 'gold'
      ? `<circle cx="16" cy="16" r="12" stroke="#fef08a" stroke-width="1.4"/>`
      : '';

  const stripeBand =
    owner === 'enemy'
      ? `<path d="M3.5 11.5H28.5V20.5H3.5Z" fill="${baseFill}"/>`
      : '';

  return `<svg ${s}>
    <circle cx="16" cy="16" r="13.8" fill="${owner === 'enemy' ? '#cbd5e1' : baseFill}" stroke="${ringStroke}" stroke-width="2.1"/>
    ${stripeBand}
    <ellipse cx="11.5" cy="9.5" rx="4.2" ry="2.2" transform="rotate(-25 11.5 9.5)" fill="rgba(255,255,255,0.28)"/>
    <circle cx="16" cy="16.5" r="6.3" fill="${owner === 'player' ? '#fef3c7' : '#0f172a'}"/>
    <text x="16" y="20" text-anchor="middle" font-size="9.5" font-weight="bold" font-family="monospace" fill="${owner === 'player' ? '#1c1917' : '#f8fafc'}">${tag}</text>
    ${extraOverlay}
  </svg>`;
}

export function cueSvg(id: CueId, size = 34): string {
  const def = CUES[id];
  const s = `width="${size}" height="${size}" viewBox="0 0 36 36" fill="none" style="display:inline-block;vertical-align:middle;flex-shrink:0"`;
  const extra =
    id === 'sniper'
      ? `<circle cx="24" cy="12" r="5.5" stroke="#22c55e" stroke-width="1.4"/><path d="M24 5V19M17 12H31" stroke="#22c55e" stroke-width="1.1"/>`
      : id === 'masse'
      ? `<path d="M8 29C14 19 20 15 29 7" stroke="#c084fc" stroke-width="1.5" stroke-dasharray="2 2"/>`
      : id === 'sawed'
      ? `<circle cx="28" cy="8" r="4.5" stroke="#f59e0b" stroke-width="1.5" stroke-dasharray="2 2"/>`
      : '';
  return `<svg ${s}>
    <line x1="5" y1="31" x2="27" y2="9" stroke="${def.color}" stroke-width="4.6" stroke-linecap="round"/>
    <line x1="5" y1="31" x2="13" y2="23" stroke="#18181b" stroke-width="5.2" stroke-linecap="round"/>
    <line x1="26.5" y1="9.5" x2="30.5" y2="5.5" stroke="${def.tipColor}" stroke-width="3.6" stroke-linecap="round"/>
    ${extra}
  </svg>`;
}

export function trickSvg(id: SabotageId, size = 34): string {
  const s = `width="${size}" height="${size}" viewBox="0 0 38 38" fill="none" style="display:inline-block;vertical-align:middle;flex-shrink:0"`;
  if (id === 'cigarette') {
    return `<svg ${s}>
      <path d="M26 6C25 10 29 11 28 15" stroke="#d6d3d1" stroke-width="2" stroke-linecap="round"/>
      <path d="M30 8C29 11 32 12 31 15" stroke="#9ca3af" stroke-width="1.6" stroke-linecap="round"/>
      <g transform="rotate(-32 19 22)">
        <rect x="5" y="19" width="8" height="6" fill="#d97706" stroke="#111" stroke-width="1.4"/>
        <rect x="13" y="19" width="17" height="6" fill="#f5f5f4" stroke="#111" stroke-width="1.4"/>
        <rect x="30" y="19" width="3.8" height="6" fill="#ff4500"/>
      </g>
    </svg>`;
  }
  if (id === 'cachaca') {
    return `<svg ${s}>
      <polygon points="11,9 27,9 24,32 14,32" fill="rgba(224,242,254,0.28)" stroke="#e0f2fe" stroke-width="1.8"/>
      <polygon points="12.5,16 25.5,16 23.4,30.8 14.6,30.8" fill="#f59e0b"/>
      <circle cx="27" cy="9" r="4.2" fill="#84cc16" stroke="#14532d" stroke-width="1.3"/>
    </svg>`;
  }
  if (id === 'bad_chalk') {
    return `<svg ${s}>
      <rect x="9" y="11" width="20" height="18" rx="2" fill="#2563eb" stroke="#93c5fd" stroke-width="1.6"/>
      <ellipse cx="19" cy="12" rx="7" ry="2.8" fill="#1e1b4b"/>
      <path d="M12 16V24M24 15V26M18 16V22" stroke="#c084fc" stroke-width="3" stroke-linecap="round"/>
    </svg>`;
  }
  if (id === 'padlock') {
    return `<svg ${s}>
      <path d="M13 17V12C13 8.5 15.6 6 19 6C22.4 6 25 8.5 25 12V17" stroke="#cbd5e1" stroke-width="3.2"/>
      <rect x="9" y="16" width="20" height="16" rx="2" fill="#64748b" stroke="#e2e8f0" stroke-width="1.5"/>
      <circle cx="19" cy="23" r="2.3" fill="#0f172a"/>
      <rect x="18" y="24" width="2" height="4.5" fill="#0f172a"/>
    </svg>`;
  }
  if (id === 'smoke') {
    return `<svg ${s}>
      <circle cx="19" cy="8" r="4" fill="#9ca3af"/>
      <circle cx="24" cy="6" r="3" fill="#d1d5db"/>
      <rect x="12" y="13" width="14" height="19" rx="2" fill="#374151" stroke="#d1d5db" stroke-width="1.5"/>
      <rect x="12" y="19" width="14" height="5" fill="#d1d5db"/>
    </svg>`;
  }
  if (id === 'saw') {
    return `<svg ${s}>
      <polygon points="19,3 23,8 29,6 29,12 35,15 31,20 35,25 29,27 28,33 22,30 19,35 15,30 9,33 9,27 3,24 7,19 3,14 9,12 10,6 16,8" fill="#94a3b8" stroke="#ef4444" stroke-width="1.4"/>
      <circle cx="19" cy="19" r="5" fill="#dc2626"/>
    </svg>`;
  }
  if (id === 'super_potencia') {
    return `<svg ${s}>
      <polygon points="21,3 9,20 18,20 15,35 29,16 20,16" fill="#ff4500" stroke="#fde047" stroke-width="1.8" stroke-linejoin="round"/>
      <circle cx="19" cy="19" r="14" stroke="rgba(253,224,71,0.45)" stroke-width="1.3" stroke-dasharray="3 2"/>
    </svg>`;
  }
  if (id === 'clone_branca') {
    return `<svg ${s}>
      <circle cx="11" cy="23" r="6.5" fill="#e0f2fe" stroke="#22d3ee" stroke-width="1.8"/>
      <circle cx="27" cy="23" r="6.5" fill="#e0f2fe" stroke="#22d3ee" stroke-width="1.8"/>
      <circle cx="19" cy="13" r="7.5" fill="#ffffff" stroke="#0284c7" stroke-width="2"/>
      <circle cx="17" cy="11" r="2" fill="#38bdf8"/>
    </svg>`;
  }
  if (id === 'mao_boba') {
    return `<svg ${s}>
      <circle cx="19" cy="24" r="7.5" fill="#ffffff" stroke="#22d3ee" stroke-width="2"/>
      <path d="M19 4L15.5 8.5H22.5L19 4ZM6 24L10.5 20.5V27.5L6 24ZM32 24L27.5 20.5V27.5L32 24Z" fill="#22d3ee"/>
      <path d="M19 8V15" stroke="#22d3ee" stroke-width="2.2" stroke-linecap="round"/>
    </svg>`;
  }
  if (id === 'passe_fantasma') {
    return `<svg ${s}>
      <circle cx="19" cy="19" r="8" stroke="#ef4444" stroke-width="1.8" stroke-dasharray="3 2" fill="rgba(239,68,68,0.18)"/>
      <path d="M4 27L33 11" stroke="#6ee7b7" stroke-width="3.2" stroke-linecap="round"/>
      <circle cx="29" cy="13" r="5" fill="#ecfdf5" stroke="#10b981" stroke-width="1.8"/>
    </svg>`;
  }
  if (id === 'bola_extra_rival') {
    return `<svg ${s}>
      <circle cx="18" cy="20" r="10.5" fill="#dc2626" stroke="#fecaca" stroke-width="1.8"/>
      <circle cx="15" cy="16.5" r="3" fill="rgba(255,255,255,0.45)"/>
      <circle cx="28" cy="10" r="6.5" fill="#111" stroke="#fde047" stroke-width="1.6"/>
      <path d="M28 7V13M25 10H31" stroke="#fde047" stroke-width="2" stroke-linecap="round"/>
    </svg>`;
  }
  if (id === 'copo_sujo') {
    return `<svg ${s}>
      <g transform="rotate(38 17 15)">
        <polygon points="10,6 22,6 20,24 12,24" fill="rgba(254,243,199,0.28)" stroke="#fde68a" stroke-width="1.7"/>
        <polygon points="11.4,12 20.6,12 19.4,22.8 12.6,22.8" fill="#d97706"/>
      </g>
      <ellipse cx="23" cy="30" rx="10" ry="4.5" fill="#d97706" stroke="#c084fc" stroke-width="1.4"/>
      <circle cx="25" cy="23" r="2.2" fill="#22d3ee"/>
      <circle cx="20" cy="25" r="2" fill="#f59e0b"/>
      <circle cx="29" cy="26" r="1.8" fill="#c084fc"/>
    </svg>`;
  }
  if (id === 'pano_bar') {
    return `<svg ${s}>
      <path d="M6 21L18 10L32 18L20 30Z" fill="#f8fafc" stroke="#94a3b8" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M9.5 23L21.5 12M15.5 26.8L27.5 15.8" stroke="#3b82f6" stroke-width="2" stroke-linecap="round"/>
      <path d="M10 8V13M7.5 10.5H12.5M29 6V10M27 8H31" stroke="#fde047" stroke-width="1.8" stroke-linecap="round"/>
    </svg>`;
  }
  return `<svg ${s}>
    <path d="M11 10V21C11 25.5 14.5 29 19 29C23.5 29 27 25.5 27 21V10" stroke="#dc2626" stroke-width="5.2" stroke-linecap="square"/>
    <rect x="8.4" y="7" width="5.2" height="5" fill="#38bdf8"/>
    <rect x="24.4" y="7" width="5.2" height="5" fill="#38bdf8"/>
  </svg>`;
}

export function relicSvg(id: RelicId, size = 28): string {
  const s = `width="${size}" height="${size}" viewBox="0 0 32 32" fill="none" style="display:inline-block;vertical-align:middle;flex-shrink:0"`;
  switch (id) {
    case 'rabbit_foot':
      return `<svg ${s}><path d="M19 6C22 6 24 9 22 13L15 25C13 28 9 27 8 24C7 21 9 18 11 16L17 7C17.5 6.3 18.2 6 19 6Z" fill="#a3e635" stroke="#365314" stroke-width="1.6"/><circle cx="21" cy="7" r="2.2" fill="#eab308"/></svg>`;
    case 'glass_eye':
      return `<svg ${s}><circle cx="16" cy="16" r="11" fill="#e0f2fe" stroke="#0284c7" stroke-width="1.8"/><circle cx="16" cy="16" r="5.5" fill="#0284c7"/><circle cx="16" cy="16" r="2.4" fill="#0f172a"/><circle cx="14" cy="13.8" r="1.5" fill="#fff"/></svg>`;
    case 'rusty_nails':
      return `<svg ${s}><path d="M8 7L22 25M6 9L10 5" stroke="#ef4444" stroke-width="2.6" stroke-linecap="round"/><path d="M23 7L9 25M21 5L25 9" stroke="#b91c1c" stroke-width="2.6" stroke-linecap="round"/></svg>`;
    case 'gold_tooth':
      return `<svg ${s}><path d="M9 9C9 5.5 13 5 16 6.5C19 5 23 5.5 23 9C23 14 21 17 20.5 25C19 26 17.5 23 16 19C14.5 23 13 26 11.5 25C11 17 9 14 9 9Z" fill="#facc15" stroke="#854d0e" stroke-width="1.6"/></svg>`;
    case 'truck_spring':
      return `<svg ${s}><path d="M9 6H23M8 11L24 14M8 16L24 19M8 21L24 24M9 26H23" stroke="#fb923c" stroke-width="2.6" stroke-linecap="round"/></svg>`;
    case 'dry_powder':
      return `<svg ${s}><rect x="8" y="10" width="16" height="17" rx="3" fill="#881337" stroke="#fb7185" stroke-width="1.6"/><path d="M16 10V5C18 4 20 5 21 3" stroke="#facc15" stroke-width="2" stroke-linecap="round"/><text x="16" y="22" text-anchor="middle" font-size="8.5" font-weight="bold" fill="#fecdd3">TNT</text></svg>`;
    case 'caramelo_collar':
      return `<svg ${s}><ellipse cx="16" cy="14" rx="10" ry="6" stroke="#d97706" stroke-width="3.4"/><circle cx="16" cy="23" r="3.6" fill="#facc15" stroke="#78350f" stroke-width="1.3"/></svg>`;
    case 'chalk_line':
      return `<svg ${s}><rect x="4" y="6" width="24" height="20" rx="2" stroke="#60a5fa" stroke-width="1.8"/><path d="M7 22L16 9L25 20" stroke="#fde047" stroke-width="2.2" stroke-dasharray="3 2" stroke-linecap="round"/></svg>`;
  }
}

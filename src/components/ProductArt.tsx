import { memo } from "react";
import type { ArtKind } from "@/lib/db/schema";
import { cn } from "@/lib/utils";

/**
 * Built-in product illustrations. They are drawn as inline SVG so images never break,
 * load instantly and stay visually consistent across the catalogue.
 * Image strings look like "art:<kind>:<mainHex>:<accentHex>:<view>".
 */

function clamp(n: number) {
  return Math.max(0, Math.min(255, Math.round(n)));
}
export function shade(hex: string, amt: number) {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((x) => x + x).join("") : h, 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const f = (c: number) => (amt >= 0 ? c + (255 - c) * amt : c * (1 + amt));
  return `#${[f(r), f(g), f(b)].map((x) => clamp(x).toString(16).padStart(2, "0")).join("")}`;
}
function luminance(hex: string) {
  const n = parseInt(hex.replace("#", ""), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

type Draw = (c: string, a: string) => JSX.Element;

const D = (c: string) => shade(c, -0.25);
const L = (c: string) => shade(c, 0.35);

const ART: Record<ArtKind, Draw> = {
  phone: (c, a) => (
    <g>
      <rect x="62" y="28" width="76" height="144" rx="14" fill={D(c)} />
      <rect x="66" y="32" width="68" height="136" rx="11" fill="#0B1220" />
      <rect x="70" y="40" width="60" height="120" rx="6" fill={a} opacity=".9" />
      <path d="M70 120 Q100 90 130 110 L130 154 Q130 160 124 160 L76 160 Q70 160 70 154Z" fill={L(a)} opacity=".7" />
      <rect x="90" y="35" width="20" height="3" rx="1.5" fill="#1f2937" />
      <rect x="138" y="60" width="3" height="20" rx="1.5" fill={D(c)} />
    </g>
  ),
  laptop: (c, a) => (
    <g>
      <rect x="40" y="48" width="120" height="80" rx="6" fill={D(c)} />
      <rect x="45" y="53" width="110" height="70" rx="3" fill={a} />
      <path d="M45 105 Q90 75 155 95 L155 123 L45 123Z" fill={L(a)} opacity=".6" />
      <path d="M24 132 L176 132 L168 146 Q166 150 160 150 L40 150 Q34 150 32 146Z" fill={c} />
      <rect x="86" y="134" width="28" height="4" rx="2" fill={D(c)} />
    </g>
  ),
  headphones: (c, a) => (
    <g>
      <path d="M52 112 V96 a48 48 0 0 1 96 0 V112" fill="none" stroke={c} strokeWidth="12" strokeLinecap="round" />
      <path d="M58 100 a42 42 0 0 1 84 0" fill="none" stroke={L(c)} strokeWidth="3" opacity=".4" />
      <rect x="36" y="104" width="34" height="54" rx="15" fill={c} />
      <rect x="130" y="104" width="34" height="54" rx="15" fill={c} />
      <rect x="62" y="110" width="12" height="42" rx="6" fill={a} />
      <rect x="126" y="110" width="12" height="42" rx="6" fill={a} />
    </g>
  ),
  earbuds: (c, a) => (
    <g>
      <rect x="56" y="96" width="88" height="62" rx="28" fill={c} stroke={D(c)} strokeWidth="2" />
      <line x1="58" y1="118" x2="142" y2="118" stroke={D(c)} strokeWidth="2" />
      <circle cx="100" cy="136" r="3" fill={a} />
      <g transform="translate(70 44) rotate(-15)"><ellipse cx="14" cy="16" rx="14" ry="16" fill={c} stroke={D(c)} strokeWidth="2" /><rect x="9" y="26" width="10" height="30" rx="5" fill={c} stroke={D(c)} strokeWidth="2" /></g>
      <g transform="translate(112 40) rotate(15)"><ellipse cx="14" cy="16" rx="14" ry="16" fill={c} stroke={D(c)} strokeWidth="2" /><rect x="9" y="26" width="10" height="30" rx="5" fill={c} stroke={D(c)} strokeWidth="2" /></g>
    </g>
  ),
  smartwatch: (c, a) => (
    <g>
      <rect x="78" y="24" width="44" height="50" rx="10" fill={c} />
      <rect x="78" y="126" width="44" height="50" rx="10" fill={c} />
      <rect x="62" y="62" width="76" height="76" rx="22" fill="#111827" />
      <rect x="68" y="68" width="64" height="64" rx="17" fill="#0B1220" />
      <circle cx="100" cy="100" r="22" fill="none" stroke={a} strokeWidth="5" strokeDasharray="100 40" strokeLinecap="round" />
      <text x="100" y="105" textAnchor="middle" fontSize="13" fontWeight="700" fill="#fff" fontFamily="sans-serif">10:09</text>
      <rect x="138" y="90" width="5" height="18" rx="2.5" fill="#374151" />
    </g>
  ),
  tablet: (c, a) => (
    <g>
      <rect x="40" y="34" width="120" height="140" rx="12" fill={D(c)} />
      <rect x="47" y="41" width="106" height="126" rx="6" fill={a} />
      <circle cx="80" cy="80" r="18" fill={L(a)} opacity=".7" />
      <path d="M47 140 L85 105 L110 125 L130 108 L153 130 L153 167 L47 167Z" fill={D(a)} opacity=".6" />
      <rect x="164" y="50" width="6" height="110" rx="3" fill="#E5E7EB" transform="rotate(8 167 105)" />
    </g>
  ),
  speaker: (c, a) => (
    <g>
      <rect x="44" y="64" width="112" height="84" rx="38" fill={c} />
      <rect x="44" y="64" width="112" height="84" rx="38" fill="url(#mesh)" opacity=".25" />
      <circle cx="100" cy="106" r="22" fill={D(c)} />
      <circle cx="100" cy="106" r="12" fill={shade(c, -0.4)} />
      <rect x="54" y="56" width="92" height="12" rx="6" fill={a} />
      <circle cx="80" cy="62" r="2.5" fill="#fff" /><circle cx="100" cy="62" r="2.5" fill="#fff" /><circle cx="120" cy="62" r="2.5" fill="#fff" />
    </g>
  ),
  camera: (c, a) => (
    <g>
      <rect x="36" y="66" width="128" height="80" rx="12" fill={c} />
      <rect x="50" y="54" width="40" height="18" rx="5" fill={c} />
      <rect x="36" y="80" width="128" height="10" fill={D(c)} />
      <circle cx="104" cy="108" r="32" fill={D(c)} />
      <circle cx="104" cy="108" r="24" fill="#0B1220" />
      <circle cx="104" cy="108" r="14" fill={a} opacity=".7" />
      <circle cx="98" cy="102" r="5" fill="#fff" opacity=".6" />
      <circle cx="146" cy="76" r="5" fill="#ef4444" />
    </g>
  ),
  keyboard: (c, a) => (
    <g>
      <rect x="22" y="70" width="156" height="66" rx="10" fill={D(c)} />
      <rect x="26" y="74" width="148" height="58" rx="8" fill={c} />
      {Array.from({ length: 4 }).map((_, r) => Array.from({ length: 11 }).map((__, k) => (
        <rect key={`${r}-${k}`} x={31 + k * 13} y={79 + r * 12} width="10" height="9" rx="2" fill={r === 0 && k === 0 ? a : "#fff"} stroke={shade(c, -0.15)} strokeWidth=".8" />
      )))}
      <rect x="57" y="119" width="80" height="9" rx="2" fill="#fff" stroke={shade(c, -0.15)} strokeWidth=".8" />
    </g>
  ),
  tshirt: (c, a) => (
    <g>
      <path d="M72 38 L50 46 L24 74 L44 94 L58 82 L58 166 L142 166 L142 82 L156 94 L176 74 L150 46 L128 38 Q100 58 72 38Z" fill={c} stroke={D(c)} strokeWidth="2" strokeLinejoin="round" />
      <path d="M72 38 Q100 58 128 38" fill="none" stroke={D(c)} strokeWidth="5" />
      <rect x="86" y="92" width="28" height="6" rx="3" fill={a} opacity=".9" />
    </g>
  ),
  hoodie: (c, a) => (
    <g>
      <path d="M70 46 L44 58 L22 120 L42 128 L58 92 L58 168 L142 168 L142 92 L158 128 L178 120 L156 58 L130 46Z" fill={c} stroke={D(c)} strokeWidth="2" strokeLinejoin="round" />
      <path d="M70 46 Q72 18 100 18 Q128 18 130 46 Q116 66 100 66 Q84 66 70 46Z" fill={D(c)} />
      <path d="M80 46 Q100 60 120 46" fill="none" stroke={shade(c, -0.45)} strokeWidth="4" />
      <line x1="94" y1="62" x2="92" y2="88" stroke={a} strokeWidth="2.5" /><line x1="106" y1="62" x2="108" y2="88" stroke={a} strokeWidth="2.5" />
      <path d="M74 128 H126 L120 150 H80Z" fill={D(c)} opacity=".6" />
    </g>
  ),
  jacket: (c, a) => (
    <g>
      <path d="M68 40 L42 56 L26 150 L50 154 L60 96 L60 172 L140 172 L140 96 L150 154 L174 150 L158 56 L132 40Z" fill={c} stroke={D(c)} strokeWidth="2" strokeLinejoin="round" />
      <path d="M68 40 Q70 16 100 16 Q130 16 132 40 L118 50 Q100 40 82 50Z" fill={D(c)} />
      <line x1="100" y1="50" x2="100" y2="172" stroke={a} strokeWidth="3" />
      {[70, 95, 120, 145].map((y) => <line key={y} x1="60" y1={y} x2="140" y2={y} stroke={D(c)} strokeWidth="1.5" opacity=".6" />)}
      <rect x="66" y="120" width="22" height="4" rx="2" fill={a} /><rect x="112" y="120" width="22" height="4" rx="2" fill={a} />
    </g>
  ),
  dress: (c, a) => (
    <g>
      <path d="M80 30 L80 58 L74 80 L46 172 L154 172 L126 80 L120 58 L120 30 L110 30 L108 52 L92 52 L90 30Z" fill={c} stroke={D(c)} strokeWidth="2" strokeLinejoin="round" />
      <path d="M74 80 Q100 88 126 80" fill="none" stroke={a} strokeWidth="5" />
      <path d="M70 120 Q76 150 64 172 M100 96 V172 M130 120 Q124 150 136 172" stroke={D(c)} strokeWidth="1.5" fill="none" opacity=".5" />
    </g>
  ),
  jeans: (c, a) => (
    <g>
      <path d="M58 28 H142 L150 172 H110 L100 78 L90 172 H50Z" fill={c} stroke={D(c)} strokeWidth="2" strokeLinejoin="round" />
      <rect x="58" y="28" width="84" height="14" fill={D(c)} />
      <path d="M100 42 V78" stroke={D(c)} strokeWidth="2" />
      <path d="M64 46 Q74 62 92 52 M136 46 Q126 62 108 52" stroke={a} strokeWidth="1.5" fill="none" strokeDasharray="3 2" />
      <circle cx="100" cy="35" r="3" fill="#D4A373" />
    </g>
  ),
  sweater: (c, a) => (
    <g>
      <path d="M72 36 L44 50 L24 140 L46 146 L60 90 L60 166 L140 166 L140 90 L154 146 L176 140 L156 50 L128 36 Q100 52 72 36Z" fill={c} stroke={D(c)} strokeWidth="2" strokeLinejoin="round" />
      <path d="M72 36 Q100 52 128 36" fill="none" stroke={D(c)} strokeWidth="6" />
      <rect x="60" y="156" width="80" height="10" fill={D(c)} />
      {[80, 92, 104].map((y, i) => <path key={y} d={`M60 ${y} ${Array.from({ length: 10 }).map((_, k) => `L${64 + k * 8} ${y + (k % 2 ? 4 : -4)}`).join(" ")} L140 ${y}`} fill="none" stroke={i === 1 ? a : L(c)} strokeWidth="2" />)}
    </g>
  ),
  sneaker: (c, a) => (
    <g>
      <path d="M30 128 Q32 98 52 92 L82 82 Q92 98 110 96 L134 104 Q166 112 172 132 L172 140 L30 140Z" fill={c} stroke={D(c)} strokeWidth="2" strokeLinejoin="round" />
      <path d="M26 138 H176 Q178 152 166 152 H36 Q24 152 26 138Z" fill="#fff" stroke="#D1D5DB" strokeWidth="2" />
      <path d="M60 112 Q96 126 140 112" fill="none" stroke={a} strokeWidth="6" strokeLinecap="round" />
      {[0, 1, 2, 3].map((k) => <line key={k} x1={74 + k * 9} y1={92 + k * 2} x2={82 + k * 9} y2={102 + k * 2} stroke={D(c)} strokeWidth="2" />)}
    </g>
  ),
  runner: (c, a) => (
    <g>
      <path d="M28 130 Q30 104 48 98 L78 84 Q90 100 108 98 L140 106 Q168 112 174 134 L174 138 L28 138Z" fill={c} stroke={D(c)} strokeWidth="2" strokeLinejoin="round" />
      <path d="M24 136 H178 Q180 156 160 156 H40 Q22 156 24 136Z" fill={a} />
      <path d="M24 146 H178" stroke={D(a)} strokeWidth="2" />
      <path d="M54 120 L96 104 L132 122" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  ),
  boot: (c, a) => (
    <g>
      <path d="M62 30 H120 V118 Q160 120 170 140 V152 H54 Q50 100 62 30Z" fill={c} stroke={D(c)} strokeWidth="2" strokeLinejoin="round" />
      <path d="M96 40 Q108 70 120 68 V100 Q102 94 96 70Z" fill={D(c)} opacity=".8" />
      <path d="M50 150 H172 V164 H50Z" fill="#1F2937" />
      <rect x="64" y="22" width="16" height="14" rx="4" fill={a} />
    </g>
  ),
  sandal: (c, a) => (
    <g>
      <path d="M36 130 Q30 112 52 108 L152 106 Q176 108 172 128 Q170 140 150 140 L56 142 Q40 142 36 130Z" fill={a} opacity=".85" />
      <path d="M36 138 Q34 152 56 152 H150 Q172 150 172 136" fill={D(a)} />
      <path d="M58 110 Q70 70 96 74 Q108 76 106 108" fill="none" stroke={c} strokeWidth="10" />
      <path d="M110 108 Q120 80 146 84 Q152 96 148 106" fill="none" stroke={c} strokeWidth="10" />
      <path d="M78 108 Q100 86 124 108" fill="none" stroke={c} strokeWidth="8" />
    </g>
  ),
  lamp: (c, a) => (
    <g>
      <ellipse cx="74" cy="164" rx="34" ry="8" fill={D(c)} />
      <path d="M74 160 L74 110 L126 60" fill="none" stroke={c} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="74" cy="110" r="7" fill={D(c)} />
      <path d="M112 44 L150 58 L140 84 L104 66Z" fill={c} stroke={D(c)} strokeWidth="2" />
      <path d="M122 80 L100 150 L170 150 L150 76Z" fill={a} opacity=".25" />
      <circle cx="140" cy="76" r="5" fill={a} />
    </g>
  ),
  mug: (c, a) => (
    <g>
      <path d="M56 64 H134 V146 Q134 164 116 164 H74 Q56 164 56 146Z" fill={c} stroke={D(c)} strokeWidth="2" />
      <path d="M134 82 Q164 82 162 108 Q160 132 134 130" fill="none" stroke={c} strokeWidth="11" />
      <ellipse cx="95" cy="64" rx="39" ry="8" fill={D(c)} />
      <ellipse cx="95" cy="66" rx="33" ry="5" fill="#6B4226" />
      <path d="M80 50 Q74 40 82 30 M98 48 Q92 36 100 26" stroke={a} strokeWidth="3" fill="none" strokeLinecap="round" opacity=".7" />
      <rect x="56" y="110" width="78" height="10" fill={a} opacity=".5" />
    </g>
  ),
  pillow: (c, a) => (
    <g>
      <path d="M36 52 Q100 40 164 52 Q156 100 164 148 Q100 160 36 148 Q44 100 36 52Z" fill={c} stroke={D(c)} strokeWidth="2" />
      <path d="M50 66 Q100 58 150 66 Q144 100 150 134 Q100 142 50 134 Q56 100 50 66Z" fill="none" stroke={a} strokeWidth="2" strokeDasharray="4 4" />
      <circle cx="100" cy="100" r="5" fill={D(c)} />
    </g>
  ),
  plant: (c, a) => (
    <g>
      <path d="M68 116 H132 L124 170 H76Z" fill={c} stroke={D(c)} strokeWidth="2" />
      <rect x="62" y="110" width="76" height="12" rx="3" fill={D(c)} />
      <path d="M100 112 Q98 80 100 60" stroke="#166534" strokeWidth="4" fill="none" />
      <path d="M100 70 Q60 40 52 74 Q70 100 100 80Z" fill={a} />
      <path d="M100 64 Q140 26 152 64 Q130 92 100 74Z" fill={shade(a, -0.15)} />
      <path d="M100 96 Q70 90 60 112 Q86 116 100 100Z" fill={shade(a, 0.15)} />
      <path d="M100 92 Q136 84 146 108 Q118 114 100 96Z" fill={a} />
    </g>
  ),
  chair: (c, a) => (
    <g>
      <path d="M60 50 Q100 38 140 50 L136 112 H64Z" fill={a} stroke={shade(a, -0.15)} strokeWidth="2" />
      <rect x="52" y="108" width="96" height="22" rx="8" fill={a} stroke={shade(a, -0.15)} strokeWidth="2" />
      <path d="M60 128 L50 172 M140 128 L150 172 M74 130 L70 168 M126 130 L130 168" stroke={c} strokeWidth="6" strokeLinecap="round" />
      <path d="M46 92 H62 M138 92 H154" stroke={c} strokeWidth="6" strokeLinecap="round" />
    </g>
  ),
  candle: (c, a) => (
    <g>
      <rect x="62" y="74" width="76" height="92" rx="10" fill={c} opacity=".9" stroke={shade(c, -0.2)} strokeWidth="2" />
      <rect x="62" y="104" width="76" height="34" fill="#fff" opacity=".85" />
      <text x="100" y="125" textAnchor="middle" fontSize="10" fontWeight="700" fill={a} fontFamily="sans-serif" letterSpacing="1">SOY</text>
      <ellipse cx="100" cy="76" rx="36" ry="6" fill={shade(c, 0.4)} />
      <line x1="100" y1="76" x2="100" y2="62" stroke="#374151" strokeWidth="2" />
      <path d="M100 36 Q112 52 100 62 Q88 52 100 36Z" fill="#F59E0B" />
      <path d="M100 46 Q105 54 100 60 Q95 54 100 46Z" fill="#FDE68A" />
    </g>
  ),
  towel: (c, a) => (
    <g>
      <rect x="40" y="58" width="120" height="30" rx="8" fill={a} stroke="#D1D5DB" strokeWidth="2" />
      <rect x="44" y="86" width="112" height="32" rx="8" fill={c} stroke={D(c)} strokeWidth="2" />
      <rect x="40" y="116" width="120" height="36" rx="8" fill={shade(c, 0.25)} stroke={D(c)} strokeWidth="2" />
      <line x1="40" y1="140" x2="160" y2="140" stroke={D(c)} strokeWidth="3" />
    </g>
  ),
  kettle: (c, a) => (
    <g>
      <path d="M58 72 Q60 56 100 56 Q140 56 142 72 L150 154 H50Z" fill={c} stroke={shade(c, -0.15)} strokeWidth="2" />
      <path d="M142 80 Q172 84 168 116 Q166 140 148 142" fill="none" stroke={a} strokeWidth="9" />
      <path d="M58 80 L36 66 L44 62 L62 74" fill={c} stroke={shade(c, -0.15)} strokeWidth="2" />
      <rect x="44" y="152" width="112" height="14" rx="4" fill={a} />
      <rect x="86" y="48" width="28" height="10" rx="4" fill={a} />
      <rect x="64" y="90" width="6" height="40" rx="3" fill="#93C5FD" opacity=".7" />
    </g>
  ),
  lipstick: (c, a) => (
    <g>
      <rect x="78" y="106" width="44" height="64" rx="5" fill={a} />
      <rect x="78" y="128" width="44" height="6" fill="#D4A373" />
      <rect x="82" y="78" width="36" height="30" rx="2" fill="#D4A373" />
      <path d="M86 78 V46 Q86 34 100 30 Q114 36 114 50 V78Z" fill={c} />
      <path d="M90 76 V50 Q90 42 98 38" stroke={L(c)} strokeWidth="3" fill="none" opacity=".6" />
    </g>
  ),
  serum: (c, a) => (
    <g>
      <rect x="66" y="82" width="68" height="88" rx="12" fill={c} opacity=".85" stroke={shade(c, -0.2)} strokeWidth="2" />
      <rect x="74" y="108" width="52" height="40" rx="3" fill="#fff" opacity=".9" />
      <rect x="82" y="118" width="36" height="4" rx="2" fill={a} /><rect x="86" y="128" width="28" height="3" rx="1.5" fill="#9CA3AF" />
      <rect x="86" y="62" width="28" height="22" rx="3" fill={a} />
      <path d="M90 62 V40 Q90 28 100 28 Q110 28 110 40 V62Z" fill={shade(a, -0.2)} />
    </g>
  ),
  cream: (c, a) => (
    <g>
      <rect x="48" y="96" width="104" height="62" rx="14" fill={c} stroke={shade(c, -0.15)} strokeWidth="2" />
      <rect x="44" y="76" width="112" height="28" rx="10" fill={a} />
      <rect x="64" y="116" width="72" height="22" rx="3" fill="#fff" opacity=".8" />
      <circle cx="100" cy="127" r="5" fill={a} opacity=".8" />
    </g>
  ),
  perfume: (c, a) => (
    <g>
      <rect x="56" y="78" width="88" height="92" rx="16" fill={c} opacity=".85" stroke={shade(c, -0.25)} strokeWidth="2" />
      <rect x="66" y="88" width="68" height="72" rx="10" fill={L(c)} opacity=".35" />
      <rect x="86" y="60" width="28" height="20" fill="#D4A373" />
      <rect x="78" y="34" width="44" height="28" rx="6" fill={a} />
      <rect x="76" y="118" width="48" height="16" rx="2" fill="#fff" opacity=".9" />
      <text x="100" y="130" textAnchor="middle" fontSize="8" fontWeight="700" fill={a} fontFamily="serif" letterSpacing="1">AMBER</text>
    </g>
  ),
  palette: (c, a) => (
    <g>
      <rect x="30" y="56" width="140" height="96" rx="10" fill="#1F2937" />
      {Array.from({ length: 12 }).map((_, i) => (
        <rect key={i} x={40 + (i % 4) * 32} y={66 + Math.floor(i / 4) * 28} width="26" height="22" rx="5" fill={shade(i % 2 ? c : a, (i % 4) * 0.16 - 0.2)} />
      ))}
    </g>
  ),
  dumbbell: (c, a) => (
    <g>
      <rect x="60" y="94" width="80" height="12" rx="6" fill="#9CA3AF" />
      {[34, 48, 140, 154].map((x, i) => <rect key={x} x={x - (i < 2 ? 0 : 6)} y={i % 2 ? 66 : 58} width="14" height={i % 2 ? 68 : 84} rx="5" fill={i % 2 ? a : c} />)}
      <rect x="22" y="88" width="14" height="24" rx="4" fill={c} />
      <rect x="164" y="88" width="14" height="24" rx="4" fill={c} />
      <rect x="86" y="94" width="28" height="12" rx="4" fill="#4B5563" />
    </g>
  ),
  ball: (c, a) => (
    <g>
      <circle cx="100" cy="100" r="62" fill={c} stroke="#D1D5DB" strokeWidth="2" />
      <path d="M100 74 L124 92 L115 120 L85 120 L76 92Z" fill={a} />
      <path d="M100 38 L100 74 M124 92 L156 80 M115 120 L134 150 M85 120 L66 150 M76 92 L44 80" stroke="#9CA3AF" strokeWidth="2" />
      <path d="M86 40 L100 50 L114 40 M150 70 L156 86 M140 146 L124 152 M60 146 L76 152 M44 86 L50 70" fill={a} stroke={a} strokeWidth="6" strokeLinejoin="round" />
      <ellipse cx="78" cy="68" rx="14" ry="8" fill="#fff" opacity=".4" transform="rotate(-30 78 68)" />
    </g>
  ),
  yogamat: (c, a) => (
    <g>
      <rect x="30" y="118" width="140" height="30" rx="4" fill={c} />
      <circle cx="146" cy="100" r="34" fill={c} />
      <circle cx="146" cy="100" r="24" fill={D(c)} />
      <circle cx="146" cy="100" r="14" fill={c} />
      <circle cx="146" cy="100" r="5" fill={D(c)} />
      <line x1="40" y1="133" x2="120" y2="133" stroke={a} strokeWidth="2" strokeDasharray="6 4" />
    </g>
  ),
  bottle: (c, a) => (
    <g>
      <rect x="70" y="58" width="60" height="114" rx="20" fill={c} />
      <rect x="70" y="58" width="60" height="114" rx="20" fill="url(#shine)" />
      <rect x="80" y="38" width="40" height="22" rx="5" fill={a} />
      <path d="M90 38 Q100 18 110 38" fill="none" stroke={a} strokeWidth="5" />
      <rect x="70" y="100" width="60" height="22" fill={a} opacity=".35" />
    </g>
  ),
  racket: (c, a) => (
    <g transform="rotate(-30 100 100)">
      <ellipse cx="100" cy="72" rx="40" ry="52" fill="none" stroke={c} strokeWidth="9" />
      {[-24, -12, 0, 12, 24].map((x) => <line key={x} x1={100 + x} y1={24} x2={100 + x} y2={120} stroke="#E5E7EB" strokeWidth="1.5" />)}
      {[40, 56, 72, 88, 104].map((y) => <line key={y} x1={62} y1={y} x2={138} y2={y} stroke="#E5E7EB" strokeWidth="1.5" />)}
      <path d="M90 122 L96 140 H104 L110 122" fill={c} />
      <rect x="94" y="138" width="12" height="46" rx="4" fill={a} />
    </g>
  ),
  backpack: (c, a) => (
    <g>
      <path d="M78 40 Q78 24 100 24 Q122 24 122 40" fill="none" stroke={D(c)} strokeWidth="7" />
      <rect x="52" y="40" width="96" height="132" rx="26" fill={c} />
      <path d="M52 76 Q100 60 148 76" fill="none" stroke={D(c)} strokeWidth="3" />
      <rect x="66" y="110" width="68" height="46" rx="10" fill={D(c)} />
      <line x1="72" y1="118" x2="128" y2="118" stroke={a} strokeWidth="3" />
      <rect x="94" y="80" width="12" height="18" rx="3" fill={a} />
    </g>
  ),
  handbag: (c, a) => (
    <g>
      <path d="M72 74 Q72 34 100 34 Q128 34 128 74" fill="none" stroke={D(c)} strokeWidth="8" />
      <path d="M44 74 H156 L148 166 H52Z" fill={c} stroke={D(c)} strokeWidth="2" strokeLinejoin="round" />
      <path d="M44 74 H156 L152 100 Q100 112 48 100Z" fill={D(c)} />
      <rect x="92" y="98" width="16" height="12" rx="3" fill={a} />
    </g>
  ),
  sunglasses: (c, a) => (
    <g>
      <path d="M30 84 H92 Q94 122 70 128 Q38 130 32 104Z" fill={a} opacity=".85" stroke={c} strokeWidth="7" strokeLinejoin="round" />
      <path d="M170 84 H108 Q106 122 130 128 Q162 130 168 104Z" fill={a} opacity=".85" stroke={c} strokeWidth="7" strokeLinejoin="round" />
      <path d="M92 90 Q100 82 108 90" fill="none" stroke={c} strokeWidth="6" />
      <path d="M44 96 L60 92" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".6" />
      <path d="M30 86 L18 80 M170 86 L182 80" stroke={c} strokeWidth="6" strokeLinecap="round" />
    </g>
  ),
  wallet: (c, a) => (
    <g>
      <rect x="40" y="62" width="120" height="84" rx="10" fill={c} />
      <rect x="40" y="62" width="120" height="84" rx="10" fill="none" stroke={a} strokeWidth="2" strokeDasharray="4 3" transform="translate(0 0) scale(1)" opacity=".6" />
      <path d="M110 86 H160 V122 H110 Q100 122 100 112 V96 Q100 86 110 86Z" fill={D(c)} />
      <circle cx="118" cy="104" r="5" fill={a} />
      <rect x="52" y="50" width="70" height="20" rx="3" fill="#E5E7EB" transform="rotate(-6 87 60)" />
    </g>
  ),
  cap: (c, a) => (
    <g>
      <path d="M44 120 Q44 56 104 54 Q156 56 158 116Z" fill={c} stroke={D(c)} strokeWidth="2" />
      <path d="M104 54 Q96 84 100 118 M104 54 Q128 80 132 118" fill="none" stroke={D(c)} strokeWidth="1.5" />
      <path d="M40 118 H160 Q190 120 184 134 Q160 146 120 136 H40Z" fill={D(c)} />
      <circle cx="104" cy="54" r="5" fill={a} />
      <rect x="62" y="88" width="30" height="16" rx="3" fill={a} />
    </g>
  ),
  watch: (c, a) => (
    <g>
      <rect x="82" y="20" width="36" height="56" rx="6" fill="#78350F" />
      <rect x="82" y="124" width="36" height="56" rx="6" fill="#78350F" />
      <circle cx="100" cy="100" r="40" fill={c} stroke={shade(c, -0.25)} strokeWidth="4" />
      <circle cx="100" cy="100" r="32" fill={a} />
      {Array.from({ length: 12 }).map((_, i) => <line key={i} x1="100" y1="72" x2="100" y2="77" stroke="#fff" strokeWidth="2" transform={`rotate(${i * 30} 100 100)`} />)}
      <line x1="100" y1="100" x2="100" y2="80" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      <line x1="100" y1="100" x2="116" y2="108" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" />
      <rect x="138" y="96" width="8" height="8" rx="2" fill={shade(c, -0.2)} />
    </g>
  ),
  teddy: (c, a) => (
    <g>
      <circle cx="66" cy="50" r="16" fill={c} /><circle cx="134" cy="50" r="16" fill={c} />
      <circle cx="66" cy="50" r="8" fill={a} /><circle cx="134" cy="50" r="8" fill={a} />
      <ellipse cx="100" cy="134" rx="44" ry="40" fill={c} />
      <ellipse cx="100" cy="140" rx="24" ry="22" fill={a} />
      <circle cx="100" cy="76" r="38" fill={c} />
      <ellipse cx="100" cy="88" rx="16" ry="12" fill={a} />
      <circle cx="86" cy="70" r="4" fill="#1F2937" /><circle cx="114" cy="70" r="4" fill="#1F2937" />
      <ellipse cx="100" cy="84" rx="5" ry="4" fill="#1F2937" />
      <circle cx="58" cy="160" r="14" fill={c} /><circle cx="142" cy="160" r="14" fill={c} />
    </g>
  ),
  blocks: (c, a) => (
    <g>
      <rect x="40" y="120" width="40" height="40" rx="4" fill={c} />
      <rect x="84" y="120" width="40" height="40" rx="4" fill="#F4A300" />
      <rect x="128" y="120" width="40" height="40" rx="4" fill={a} />
      <rect x="62" y="78" width="40" height="40" rx="4" fill="#1B998B" />
      <path d="M106 118 L126 78 L146 118Z" fill="#7B5EA7" />
      <circle cx="82" cy="58" r="18" fill="#E8452C" opacity=".9" />
    </g>
  ),
  car: (c, a) => (
    <g>
      <path d="M30 120 L44 92 Q50 80 64 80 H128 Q142 80 150 94 L166 120 Q174 122 174 134 V140 H26 V132 Q26 122 30 120Z" fill={c} />
      <path d="M56 96 Q60 88 70 88 H96 V112 H50Z M104 88 H124 Q134 88 140 98 L146 112 H104Z" fill="#BFDBFE" />
      <circle cx="60" cy="142" r="18" fill={a} /><circle cx="60" cy="142" r="8" fill="#9CA3AF" />
      <circle cx="142" cy="142" r="18" fill={a} /><circle cx="142" cy="142" r="8" fill="#9CA3AF" />
      <rect x="162" y="118" width="10" height="6" rx="2" fill="#FDE047" />
    </g>
  ),
  puzzle: (c, a) => (
    <g>
      <path d="M40 50 H90 Q86 36 100 36 Q114 36 110 50 H160 V96 Q174 92 174 106 Q174 120 160 116 V160 H40Z" fill={c} />
      <path d="M40 104 H96 Q92 118 104 118 Q116 118 112 104 H160" fill="none" stroke={D(c)} strokeWidth="2" />
      <path d="M100 50 V160" stroke={D(c)} strokeWidth="2" />
      <circle cx="68" cy="78" r="12" fill={a} /><path d="M120 70 Q136 60 146 80 Q130 92 120 70Z" fill={a} />
      <path d="M52 140 Q66 124 86 138" stroke={a} strokeWidth="4" fill="none" />
    </g>
  ),
  rocket: (c, a) => (
    <g transform="rotate(30 100 100)">
      <path d="M100 22 Q128 50 128 106 V140 H72 V106 Q72 50 100 22Z" fill={c} stroke="#D1D5DB" strokeWidth="2" />
      <path d="M100 22 Q114 36 120 54 H80 Q86 36 100 22Z" fill={a} />
      <circle cx="100" cy="86" r="12" fill="#93C5FD" stroke="#D1D5DB" strokeWidth="3" />
      <path d="M72 116 L50 150 L72 140Z M128 116 L150 150 L128 140Z" fill={a} />
      <path d="M84 142 Q100 190 116 142Z" fill="#F59E0B" />
      <path d="M92 142 Q100 168 108 142Z" fill="#FDE68A" />
    </g>
  ),
};

const VIEWS = [
  { scale: 1, rot: 0, bgShift: 0.86 },
  { scale: 1.18, rot: -6, bgShift: 0.8 },
  { scale: 0.86, rot: 5, bgShift: 0.9 },
];

export function parseArt(src: string) {
  const [, kind, c1, c2, view] = src.split(":");
  return { kind: kind as ArtKind, main: c1 || "#9CA3AF", accent: c2 || "#E5E7EB", view: Number(view) || 0 };
}

export const ProductArt = memo(function ProductArt({ src, className, label, bare }: { src: string; className?: string; label?: string; bare?: boolean }) {
  const { kind, main, accent, view } = parseArt(src);
  const draw = ART[kind] ?? ART.blocks;
  const v = VIEWS[view % VIEWS.length];
  const tint = luminance(main) > 0.85 ? accent : main;
  const bg = shade(tint, v.bgShift + 0.04);
  const bg2 = shade(tint, v.bgShift - 0.06);
  const gid = `g${kind}${view}${main.slice(1)}`;
  return (
    <svg viewBox="0 0 200 200" className={cn("block h-full w-full", className)} role="img" aria-label={label ?? kind} preserveAspectRatio={bare ? "xMidYMid meet" : "xMidYMid slice"}>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={bg} />
          <stop offset="1" stopColor={bg2} />
        </linearGradient>
        <linearGradient id="shine" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset=".3" stopColor="#fff" stopOpacity=".35" />
          <stop offset=".5" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <pattern id="mesh" width="6" height="6" patternUnits="userSpaceOnUse">
          <circle cx="3" cy="3" r="1.2" fill="#000" />
        </pattern>
      </defs>
      {!bare && <rect width="200" height="200" fill={`url(#${gid})`} />}
      <ellipse cx="100" cy="176" rx="64" ry="7" fill="#000" opacity=".08" />
      <g transform={`translate(100 100) rotate(${v.rot}) scale(${v.scale * 0.92}) translate(-100 -100)`}>{draw(main, accent)}</g>
    </svg>
  );
});

export const ART_KINDS = Object.keys(ART) as ArtKind[];

/** Renders either a built-in illustration or an uploaded image (data URL). */
export function ProductImage({ src, alt, className }: { src: string; alt: string; className?: string }) {
  if (src?.startsWith("art:")) return <ProductArt src={src} label={alt} className={className} />;
  if (!src) return <ProductArt src="art:blocks:#9CA3AF:#E5E7EB:0" label={alt} className={className} />;
  return <img src={src} alt={alt} className={cn("block h-full w-full object-cover", className)} loading="lazy" />;
}

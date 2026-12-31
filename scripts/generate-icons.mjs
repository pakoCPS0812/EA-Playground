import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_VECTORCRAFT_PATH =
  'C:/Users/User/.gemini/antigravity/brain/529ac2e4-59b4-421a-a080-16319f39046a/.user_uploaded/media_1798736467801_7a449c33.vectorcraft';

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');

function rgbToHex(color) {
  const r = Math.max(0, Math.min(255, Math.round(color.r * 255)));
  const g = Math.max(0, Math.min(255, Math.round(color.g * 255)));
  const b = Math.max(0, Math.min(255, Math.round(color.b * 255)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function fmt(n) {
  return Number(n.toFixed(2)).toString();
}

function subpathToD(subpath) {
  const anchors = subpath.anchors;
  if (!anchors || anchors.length === 0) return '';
  const parts = [`M${fmt(anchors[0].p[0])} ${fmt(anchors[0].p[1])}`];
  const segCount = subpath.closed ? anchors.length : anchors.length - 1;
  for (let i = 0; i < segCount; i++) {
    const a = anchors[i];
    const b = anchors[(i + 1) % anchors.length];
    if (a.out || b.in) {
      const c1 = a.out ?? a.p;
      const c2 = b.in ?? b.p;
      parts.push(
        `C${fmt(c1[0])} ${fmt(c1[1])} ${fmt(c2[0])} ${fmt(c2[1])} ${fmt(b.p[0])} ${fmt(b.p[1])}`,
      );
    } else {
      parts.push(`L${fmt(b.p[0])} ${fmt(b.p[1])}`);
    }
  }
  if (subpath.closed) parts.push('Z');
  return parts.join('');
}

function appearanceToAttrs(appearance) {
  const items = appearance?.items ?? [];
  let fill = 'none';
  let stroke = '';
  for (const item of items) {
    if (item.kind === 'fill' && item.paint?.color) {
      fill = rgbToHex(item.paint.color);
    } else if (item.kind === 'stroke' && item.paint?.color) {
      const sc = rgbToHex(item.paint.color);
      const sw = fmt(item.width ?? 1);
      const join = (item.join ?? 'Round').toLowerCase();
      const miter = item.miter_limit != null ? ` stroke-miterlimit="${fmt(item.miter_limit)}"` : '';
      stroke = ` stroke="${sc}" stroke-width="${sw}" stroke-linejoin="${join}"${miter}`;
    }
  }
  return `fill="${fill}"${stroke}`;
}

function nodeToSvg(node) {
  const k = node.kind;
  if (!k) return '';
  if (k.type === 'path' && k.path?.subpaths) {
    const d = k.path.subpaths.map(subpathToD).join(' ');
    const attrs = appearanceToAttrs(node.appearance);
    return `<path d="${d}" ${attrs}/>`;
  }
  if (k.children && Array.isArray(k.children)) {
    return `<g>${k.children.map(nodeToSvg).join('')}</g>`;
  }
  return '';
}

function extractLogoGroupSvg(sourcePath) {
  const raw = JSON.parse(fs.readFileSync(sourcePath, 'utf8'));
  const rootGroup = raw.document.layers[0].kind.children[0];
  return nodeToSvg(rootGroup);
}

function buildChipStripesSvg() {
  const angles = [0, 60, 120, 180, 240, 300];
  return angles
    .map(
      (deg) =>
        `<rect x="-11" y="-76" width="22" height="19" rx="3" fill="#FAF6EB" transform="rotate(${deg})"/>`,
    )
    .join('\n        ');
}

function buildIconSvg({ logoGroupSvg, rounded }) {
  const outerClip = rounded
    ? `<clipPath id="cardClip"><rect x="0" y="0" width="512" height="512" rx="96" ry="96"/></clipPath>`
    : '';
  const bodyOpen = rounded ? `<g clip-path="url(#cardClip)">` : `<g>`;
  const outerBorder = rounded
    ? `<rect x="2" y="2" width="508" height="508" rx="94" ry="94" fill="none" stroke="#DDD2BC" stroke-width="4"/>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="cardBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="58%" stop-color="#FFFFFF"/>
      <stop offset="100%" stop-color="#F8F3E8"/>
    </linearGradient>
    <linearGradient id="goldFrame" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#E7C972"/>
      <stop offset="50%" stop-color="#C99A2E"/>
      <stop offset="100%" stop-color="#DFBC5D"/>
    </linearGradient>
    <linearGradient id="mahjongGreen" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#138758"/>
      <stop offset="100%" stop-color="#074B30"/>
    </linearGradient>
    <linearGradient id="mahjongFace" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#FFFDF8"/>
      <stop offset="100%" stop-color="#F5EDE0"/>
    </linearGradient>
    <radialGradient id="chipBody" cx="42%" cy="34%" r="68%">
      <stop offset="0%" stop-color="#16835D"/>
      <stop offset="68%" stop-color="#0B4F37"/>
      <stop offset="100%" stop-color="#063323"/>
    </radialGradient>
    <radialGradient id="chipCenter" cx="44%" cy="36%" r="66%">
      <stop offset="0%" stop-color="#0D593E"/>
      <stop offset="100%" stop-color="#052C1E"/>
    </radialGradient>
    <clipPath id="chipClip">
      <circle cx="0" cy="0" r="73"/>
    </clipPath>
    ${outerClip}
  </defs>

  ${bodyOpen}
    <!-- Base Layer: Luxury Playing-Card Face -->
    <rect x="0" y="0" width="512" height="512" fill="url(#cardBg)"/>
    <rect x="24" y="24" width="464" height="464" rx="68" ry="68" fill="none" stroke="url(#goldFrame)" stroke-width="5"/>
    <rect x="36" y="36" width="440" height="440" rx="58" ry="58" fill="none" stroke="#D4AF37" stroke-opacity="0.3" stroke-width="1.5"/>

    <!-- Corner Pips: Pure SVG Paths -->
    <!-- Top-left Spade -->
    <g transform="translate(76, 80)">
      <path d="M0 -22 C-4 -14 -19 -2 -19 9 C-19 16 -13 20 -7 20 C-3.5 20 -1.5 18.5 -0.8 16.5 L-1.6 21.5 L-6.5 23.5 L6.5 23.5 L1.6 21.5 L0.8 16.5 C1.5 18.5 3.5 20 7 20 C13 20 19 16 19 9 C19 -2 4 -14 0 -22 Z" fill="#141414"/>
    </g>
    <!-- Top-right Heart -->
    <g transform="translate(436, 80)">
      <path d="M0 21 C-2 19 -19 8.5 -19 -5 C-19 -13.5 -12.5 -19 -5.5 -19 C-2 -19 -0.5 -16.8 0 -14.2 C0.5 -16.8 2 -19 5.5 -19 C12.5 -19 19 -13.5 19 -5 C19 8.5 2 19 0 21 Z" fill="#C81E2B"/>
    </g>

    <!-- Bottom/Hero Layer: Unchanged Sunflower + Crescent Logo -->
    <g transform="translate(256, 224) scale(0.28) translate(-1024, -1024)">
      ${logoGroupSvg}
    </g>

    <!-- Top Layer (Bottom of Icon): 3D Hong Kong Mahjong Tile (紅中) -->
    <g transform="translate(194, 384) rotate(-10)">
      <!-- Soft pure-vector shadow -->
      <rect x="-66" y="-66" width="124" height="154" rx="22" ry="22" fill="#0A1F16" opacity="0.16"/>
      <!-- White separation halo over lower petals -->
      <rect x="-68" y="-73" width="129" height="157" rx="23" ry="23" fill="#FFFFFF"/>
      <!-- Emerald green mahjong backing -->
      <rect x="-65" y="-61" width="112" height="142" rx="16" ry="16" fill="url(#mahjongGreen)"/>
      <!-- Cream middle bezel -->
      <rect x="-60" y="-66" width="112" height="142" rx="16" ry="16" fill="#E3D7C1"/>
      <!-- Ivory tile face -->
      <rect x="-56" y="-71" width="112" height="142" rx="16" ry="16" fill="url(#mahjongFace)" stroke="#D4C7AD" stroke-width="2"/>
      <!-- Subtle inner bevel line -->
      <rect x="-49" y="-64" width="98" height="128" rx="11" ry="11" fill="none" stroke="#FFFFFF" stroke-opacity="0.7" stroke-width="1.5"/>
      <!-- Pure Vector Crimson Red 中 -->
      <g fill="#C81E2B">
        <!-- Vertical center spine -->
        <rect x="-6.5" y="-44" width="13" height="88" rx="5.5"/>
        <!-- Outer box with rounded inner cutouts (evenodd) -->
        <path fill-rule="evenodd" d="
          M-28 -24
          Q0 -28 28 -24
          Q36 -23 36 -14
          L35 12
          Q35 20 26 20
          L-26 20
          Q-35 20 -35 12
          L-36 -14
          Q-36 -23 -28 -24 Z
          M-22 -12
          L-21 8
          L-6.5 8
          L-6.5 -13 Z
          M6.5 -13
          L6.5 8
          L21 8
          L22 -12 Z
        "/>
      </g>
    </g>

    <!-- Top Layer (Bottom of Icon): 3D Casino Poker Chip -->
    <g transform="translate(324, 394)">
      <!-- Soft pure-vector shadow -->
      <circle cx="2" cy="8" r="74" fill="#071B13" opacity="0.22"/>
      <!-- Crisp white separation halo -->
      <circle cx="0" cy="0" r="77" fill="#FFFFFF"/>
      <!-- 3D dark emerald lower rim -->
      <circle cx="0" cy="5" r="72" fill="#052A1D"/>
      <!-- Main chip body + clipped ivory stripes -->
      <circle cx="0" cy="0" r="72" fill="url(#chipBody)"/>
      <g clip-path="url(#chipClip)">
        ${buildChipStripesSvg()}
      </g>
      <!-- Subtle crisp dark emerald outer rim -->
      <circle cx="0" cy="0" r="72" fill="none" stroke="#063323" stroke-width="1.5"/>
      <!-- Gold ring cleanly inside the outer ivory edge stripes -->
      <circle cx="0" cy="0" r="57" fill="none" stroke="#E5C15E" stroke-width="2.2"/>
      <!-- Inner dashed gold ring -->
      <circle cx="0" cy="0" r="49" fill="none" stroke="#E5C15E" stroke-width="3.6" stroke-dasharray="9 6.5"/>
      <!-- Recessed dark emerald center -->
      <circle cx="0" cy="0" r="41" fill="url(#chipCenter)" stroke="#D9B14C" stroke-width="1.6"/>
      <!-- Gold center Diamond (♦) pip -->
      <path d="M0 -21 C4 -9.5 9.5 -4 19 0 C9.5 4 4 9.5 0 21 C-4 9.5 -9.5 4 -19 0 C-9.5 -4 -4 -9.5 0 -21 Z" fill="#F4D37B"/>
    </g>
  </g>
  ${outerBorder}
</svg>
`;
}

function main() {
  const sourcePath = process.argv[2] ?? DEFAULT_VECTORCRAFT_PATH;
  const logoGroupSvg = extractLogoGroupSvg(sourcePath);
  fs.mkdirSync(PUBLIC_DIR, { recursive: true });

  const appIconSvg = buildIconSvg({ logoGroupSvg, rounded: false });
  const faviconSvg = buildIconSvg({ logoGroupSvg, rounded: true });

  fs.writeFileSync(path.join(PUBLIC_DIR, 'app-icon.svg'), appIconSvg, 'utf8');
  fs.writeFileSync(path.join(PUBLIC_DIR, 'favicon.svg'), faviconSvg, 'utf8');
  console.log('Generated public/app-icon.svg and public/favicon.svg');
}

main();

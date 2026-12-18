// Illustrated placeholders for the Italy section, used wherever a photo hasn't
// been chosen yet (hero, home tiles). Flat vintage-poster style in the site palette.
// Each is a complete <svg>; the build also renders HERO to the default share image.

const C = {
  cream: '#F6EEDF', paper: '#FBF6EE', sand: '#EAD9BC', ochre: '#D9A441', sun: '#F2C46B',
  terra: '#C4552D', terraDeep: '#9E3F1F', olive: '#6B7A3A', oliveDeep: '#4C5A26',
  sea: '#1F5D82', seaDeep: '#1F3A5F', sky: '#CFE3E8', ink: '#2A2420',
};

// Coast road above the sea, cliffs and a pastel village: echoes the hero in Dru's mockup
export const HERO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Illustration of a coast road winding above the sea past a hillside village">
  <defs>
    <linearGradient id="hsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F4D9A8"/><stop offset="1" stop-color="${C.cream}"/></linearGradient>
    <linearGradient id="hsea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.sea}"/><stop offset="1" stop-color="${C.seaDeep}"/></linearGradient>
  </defs>
  <rect width="1600" height="900" fill="url(#hsky)"/>
  <circle cx="420" cy="250" r="120" fill="${C.sun}"/>
  <path d="M0 470 L1600 470 L1600 900 L0 900 Z" fill="url(#hsea)"/>
  <g fill="#FFFFFF" opacity=".35"><rect x="120" y="540" width="140" height="4" rx="2"/><rect x="330" y="610" width="90" height="4" rx="2"/><rect x="190" y="700" width="200" height="4" rx="2"/><rect x="520" y="560" width="110" height="4" rx="2"/></g>
  <path d="M560 470 C620 380 700 330 760 360 L800 470 Z" fill="${C.oliveDeep}" opacity=".55"/>
  <path d="M900 900 L900 300 C1000 210 1120 150 1250 170 C1400 190 1520 120 1600 90 L1600 900 Z" fill="${C.olive}"/>
  <g>
    <rect x="1080" y="250" width="70" height="80" fill="#F1B9A0"/><rect x="1150" y="225" width="60" height="105" fill="${C.ochre}"/>
    <rect x="1210" y="240" width="80" height="90" fill="#F4E3C8"/><rect x="1290" y="205" width="55" height="125" fill="#E58E6A"/>
    <rect x="1345" y="230" width="75" height="100" fill="#F7D488"/><rect x="1420" y="190" width="60" height="140" fill="#F4E3C8"/>
    <rect x="1480" y="215" width="80" height="115" fill="${C.terra}"/>
    <rect x="1120" y="330" width="90" height="70" fill="${C.ochre}"/><rect x="1210" y="330" width="65" height="85" fill="#F1B9A0"/>
    <rect x="1275" y="330" width="90" height="70" fill="#F4E3C8"/><rect x="1365" y="330" width="70" height="90" fill="#E58E6A"/>
    <rect x="1435" y="330" width="90" height="70" fill="#F7D488"/>
    <g fill="${C.seaDeep}" opacity=".55">
      <rect x="1095" y="270" width="12" height="16"/><rect x="1120" y="270" width="12" height="16"/><rect x="1165" y="250" width="12" height="16"/><rect x="1230" y="265" width="12" height="16"/><rect x="1258" y="265" width="12" height="16"/><rect x="1305" y="235" width="12" height="16"/><rect x="1365" y="255" width="12" height="16"/><rect x="1395" y="255" width="12" height="16"/><rect x="1440" y="220" width="12" height="16"/><rect x="1500" y="240" width="12" height="16"/><rect x="1530" y="240" width="12" height="16"/>
      <rect x="1140" y="350" width="12" height="16"/><rect x="1300" y="350" width="12" height="16"/><rect x="1385" y="355" width="12" height="16"/><rect x="1460" y="350" width="12" height="16"/>
    </g>
  </g>
  <path d="M900 900 C980 760 1080 640 1230 560 C1350 500 1470 470 1600 455 L1600 545 C1480 560 1380 590 1290 640 C1160 710 1070 800 1030 900 Z" fill="#8C8577"/>
  <path d="M965 900 C1040 770 1130 670 1260 600 C1380 535 1480 512 1600 500" fill="none" stroke="${C.paper}" stroke-width="6" stroke-dasharray="34 26"/>
  <path d="M880 900 C960 760 1060 630 1215 548 C1340 485 1470 455 1600 440" fill="none" stroke="${C.ink}" stroke-width="5" opacity=".5"/>
  <g fill="${C.oliveDeep}"><ellipse cx="80" cy="860" rx="210" ry="120"/><ellipse cx="300" cy="900" rx="170" ry="90"/></g>
  <g fill="${C.oliveDeep}"><path d="M1000 560 C985 500 995 430 1010 400 C1025 430 1035 500 1020 560 Z"/><path d="M1045 520 C1033 470 1040 410 1052 385 C1064 410 1070 470 1060 520 Z"/></g>
  <g transform="translate(1110 610)">
    <circle cx="0" cy="70" r="46" fill="${C.ink}"/><circle cx="0" cy="70" r="20" fill="#8C8577"/>
    <circle cx="200" cy="70" r="46" fill="${C.ink}"/><circle cx="200" cy="70" r="20" fill="#8C8577"/>
    <path d="M20 40 L70 0 L150 -5 L185 30 L200 70 L150 60 L90 70 L40 72 Z" fill="${C.terra}"/>
    <path d="M150 -5 L175 -45 L205 -50 L190 -10 Z" fill="${C.terraDeep}"/>
    <rect x="60" y="-22" width="70" height="20" rx="8" fill="${C.ink}"/>
    <rect x="120" y="5" width="55" height="40" rx="8" fill="${C.ink}" opacity=".85"/>
  </g>
</svg>`;

// Winding road through a forest, seen from above
export const ROUTE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Illustration of a road winding through a forest">
  <rect width="400" height="300" fill="${C.olive}"/>
  <g fill="${C.oliveDeep}">${[...Array(60)].map((_, i) => `<circle cx="${(i * 67) % 410}" cy="${(i * 41) % 310}" r="${14 + (i % 5) * 4}"/>`).join('')}</g>
  <path d="M-10 220 C60 220 70 120 130 120 C190 120 170 220 230 220 C290 220 280 90 340 90 C380 90 395 140 410 150" fill="none" stroke="#8C8577" stroke-width="22" stroke-linecap="round"/>
  <path d="M-10 220 C60 220 70 120 130 120 C190 120 170 220 230 220 C290 220 280 90 340 90 C380 90 395 140 410 150" fill="none" stroke="${C.paper}" stroke-width="2.5" stroke-dasharray="10 9"/>
  <circle cx="230" cy="220" r="7" fill="${C.terra}"/>
</svg>`;

// Long table in a village street under string lights
export const HOST = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Illustration of a long dinner table set in a village street under string lights">
  <rect width="400" height="300" fill="#E9C9A0"/>
  <path d="M0 0 H110 V300 H0 Z" fill="#C98E62"/><path d="M290 0 H400 V300 H290 Z" fill="#C98E62"/>
  <path d="M150 60 Q200 10 250 60 V170 H150 Z" fill="#F6EEDF"/>
  <path d="M0 40 Q100 80 200 50 Q300 20 400 60" fill="none" stroke="${C.ink}" stroke-width="1.5"/>
  <g fill="${C.sun}">${[20, 60, 100, 140, 180, 220, 260, 300, 340, 380].map((x, i) => `<circle cx="${x}" cy="${[47, 58, 63, 60, 53, 44, 36, 36, 43, 54][i]}" r="5"/>`).join('')}</g>
  <path d="M40 300 L120 200 H280 L360 300 Z" fill="${C.paper}"/>
  <path d="M40 300 L120 200 H280 L360 300" fill="none" stroke="${C.terra}" stroke-width="3"/>
  <g fill="${C.terra}"><circle cx="150" cy="225" r="9"/><circle cx="200" cy="245" r="11"/><circle cx="250" cy="225" r="9"/><circle cx="170" cy="275" r="12"/><circle cx="235" cy="275" r="12"/></g>
  <g fill="${C.oliveDeep}"><rect x="186" y="205" width="6" height="20" rx="2"/><rect x="208" y="205" width="6" height="20" rx="2"/></g>
  <g fill="${C.seaDeep}"><circle cx="95" cy="230" r="16"/><rect x="80" y="245" width="30" height="55" rx="10"/><circle cx="305" cy="230" r="16"/><rect x="290" y="245" width="30" height="55" rx="10"/></g>
</svg>`;

// Open notebook with a dashed route, a pen and an espresso
export const JOURNAL = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Illustration of an open travel journal with a sketched route and a cup of espresso">
  <rect width="400" height="300" fill="#9C6B43"/>
  <g stroke="#8A5D39" stroke-width="2"><path d="M0 60 H400"/><path d="M0 140 H400"/><path d="M0 220 H400"/></g>
  <path d="M60 50 H200 V260 H60 Z" fill="${C.paper}" transform="rotate(-4 130 155)"/>
  <path d="M200 50 H340 V260 H200 Z" fill="${C.cream}" transform="rotate(-4 270 155)"/>
  <g transform="rotate(-4 200 155)">
    <path d="M230 90 C250 110 240 130 260 150 C280 170 270 195 300 215" fill="none" stroke="${C.terra}" stroke-width="3" stroke-dasharray="7 6"/>
    <circle cx="230" cy="90" r="5" fill="${C.terra}"/><circle cx="300" cy="215" r="5" fill="${C.terra}"/>
    <g fill="#B9AE9A"><rect x="80" y="80" width="95" height="5" rx="2"/><rect x="80" y="100" width="80" height="5" rx="2"/><rect x="80" y="120" width="90" height="5" rx="2"/><rect x="80" y="140" width="70" height="5" rx="2"/><rect x="80" y="170" width="95" height="5" rx="2"/><rect x="80" y="190" width="60" height="5" rx="2"/></g>
  </g>
  <rect x="120" y="240" width="140" height="8" rx="4" fill="${C.seaDeep}" transform="rotate(20 190 244)"/>
  <circle cx="345" cy="65" r="30" fill="${C.paper}"/><circle cx="345" cy="65" r="19" fill="#4A2C1A"/>
</svg>`;

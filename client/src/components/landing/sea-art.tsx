// Drawings for the public pages: a cable from Sri Lanka to Singapore under the sea,
// and the boat that floats on the usage meter. Decorative only (aria-hidden).

function BoatShape() {
  return (
    <>
      <path d="M498 426 Q600 464 712 420 Q700 462 606 464 Q514 462 498 426Z" fill="#06303c" />
      <path d="M504 432 Q600 464 706 428 L703 438 Q600 472 510 441Z" fill="#ff5a3c" />
      <path d="M604 440 V286" stroke="#06303c" strokeWidth="6" />
      <path d="M610 290 Q706 344 692 424 L610 424Z" fill="#fff" />
      <path d="M610 290 Q650 350 650 424 L610 424Z" fill="#d5eeee" />
      <path d="M598 300 L540 424 H598Z" fill="#ffe3a3" />
      <path
        d="M560 448 L540 474 M650 448 L668 474 M520 476 H690"
        stroke="#06303c"
        strokeWidth="6"
        strokeLinecap="round"
      />
    </>
  );
}

// The boat on its own, sized by its container's width.
export function Boat({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="490 276 234 212" className={className}>
      <g className="sea-bob">
        <BoatShape />
      </g>
    </svg>
  );
}

// A strip of small waves; sits on top of a block of water of the same colour.
export function WaveEdge({ className = "", color = "var(--color-sea)" }: { className?: string; color?: string }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 640 14" preserveAspectRatio="none" className={className}>
      <path
        d="M0 14 V7 Q20 0 40 7 T80 7 T120 7 T160 7 T200 7 T240 7 T280 7 T320 7 T360 7 T400 7 T440 7 T480 7 T520 7 T560 7 T600 7 T640 7 V14Z"
        fill={color}
      />
    </svg>
  );
}

// The home page scene. Fills its box from the bottom up (xMidYMax slice).
export function SeaScene({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 1280 720"
      preserveAspectRatio="xMidYMax slice"
      className={className}
    >
      <defs>
        <linearGradient id="sea-gradient" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#23a3b0" />
          <stop offset="1" stopColor="#0a5566" />
        </linearGradient>
      </defs>
      <circle cx="990" cy="344" r="64" fill="#ff5a3c" />
      <path d="M0 418 Q60 372 150 384 Q210 340 290 372 Q350 386 392 450 L0 450Z" fill="#7cc7c4" />
      <path d="M1280 400 Q1190 380 1110 412 Q1050 430 1010 450 L1280 450Z" fill="#7cc7c4" />
      <g fill="#0b4554">
        <rect x="1098" y="316" width="26" height="130" />
        <rect x="1140" y="316" width="26" height="130" />
        <rect x="1182" y="316" width="26" height="130" />
        <path d="M1082 300 H1226 Q1216 320 1204 320 H1096 Q1086 314 1082 300Z" />
        <rect x="1222" y="350" width="30" height="96" />
        <rect x="1256" y="326" width="24" height="120" />
        <rect x="1058" y="368" width="28" height="78" />
      </g>
      <g fill="#bfe9ea">
        <rect x="1104" y="332" width="5" height="100" />
        <rect x="1146" y="332" width="5" height="100" />
        <rect x="1188" y="332" width="5" height="100" />
      </g>
      <g transform="translate(0 132) scale(1 .7)">
        <rect y="440" width="1280" height="420" fill="url(#sea-gradient)" />
        <path d="M0 404 Q110 392 204 424 Q262 452 300 560 Q330 660 420 740 L0 860Z" fill="#f3cf92" />
        <path d="M0 470 Q120 470 190 560 Q240 660 330 760 L0 860Z" fill="#dcae67" />
        <path d="M1280 420 Q1170 424 1090 452 Q1040 540 1000 640 Q960 720 880 770 L1280 860Z" fill="#f3cf92" />
        <path d="M1280 520 Q1180 530 1120 620 Q1070 710 990 780 L1280 860Z" fill="#dcae67" />
        <path d="M0 800 Q220 730 420 760 T840 768 T1280 790 V860 H0Z" fill="#06303c" />
        <path
          d="M150 428 Q232 452 262 560 Q300 742 480 752 T820 750 Q980 744 1030 600 Q1060 480 1120 448"
          fill="none"
          stroke="#06303c"
          strokeWidth="20"
        />
        <path
          d="M150 428 Q232 452 262 560 Q300 742 480 752 T820 750 Q980 744 1030 600 Q1060 480 1120 448"
          fill="none"
          stroke="#ff5a3c"
          strokeWidth="12"
        />
        <path
          className="sea-pulse"
          d="M150 428 Q232 452 262 560 Q300 742 480 752 T820 750 Q980 744 1030 600 Q1060 480 1120 448"
          fill="none"
          stroke="#fff"
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray="28 132"
        />
      </g>
      <path
        d="M0 440 H1280 V456 Q1240 446 1200 456 T1120 456 T1040 456 T960 456 T880 456 T800 456 T720 456 T640 456 T560 456 T480 456 T400 456 T320 456 T240 456 T160 456 T80 456 T0 456Z"
        fill="#e8fbfa"
      />
      <path d="M96 262 L132 262 L144 412 L84 412Z" fill="#fff" />
      <path d="M114 262 L132 262 L144 412 L114 412Z" fill="#d5eeee" />
      <path d="M93 302 H135 L138 340 H90Z" fill="#ff5a3c" />
      <path d="M87 376 H141 L144 412 H84Z" fill="#ff5a3c" />
      <rect x="96" y="236" width="36" height="28" fill="#06303c" />
      <rect x="102" y="240" width="24" height="20" fill="#ffe3a3" />
      <path d="M90 238 L114 214 L138 238Z" fill="#ff5a3c" />
      <path d="M214 432 Q226 360 206 300" stroke="#8a5a34" strokeWidth="9" fill="none" strokeLinecap="round" />
      <g fill="#157a5a">
        <path d="M206 300 Q160 270 132 304 Q170 290 206 300Z" />
        <path d="M206 300 Q180 248 138 252 Q184 268 206 300Z" />
        <path d="M206 300 Q214 244 258 246 Q220 262 206 300Z" />
        <path d="M206 300 Q254 272 284 310 Q244 290 206 300Z" />
        <path d="M206 300 Q244 310 252 350 Q228 318 206 300Z" />
      </g>
      <g>
        <rect x="132" y="408" width="40" height="30" fill="#06303c" />
        <rect x="140" y="416" width="10" height="10" fill="#ffe3a3" />
        <rect x="1102" y="430" width="40" height="30" fill="#06303c" />
        <rect x="1124" y="438" width="10" height="10" fill="#ffe3a3" />
      </g>
      <g transform="translate(180 120) scale(.75)">
        <g className="sea-swim">
          <ellipse cx="720" cy="604" rx="62" ry="36" fill="#157a5a" />
          <path d="M664 604 Q690 566 720 568 Q752 566 776 604Z" fill="#1d9a72" />
          <path d="M778 600 Q806 582 818 600 Q818 618 780 616Z" fill="#8fd6a8" />
          <circle cx="806" cy="598" r="3.5" fill="#06303c" />
          <path d="M750 628 Q770 676 730 684 Q724 650 722 636Z" fill="#8fd6a8" />
          <path d="M686 628 Q664 652 646 646 Q656 622 672 616Z" fill="#8fd6a8" />
        </g>
      </g>
      <g transform="translate(60 -45)">
        <g fill="#ffe3a3">
          <path d="M420 590 Q446 572 470 590 L486 578 V602 L470 590 Q446 608 420 590Z" />
          <path d="M380 630 Q402 614 424 630 L438 620 V641 L424 630 Q402 646 380 630Z" />
          <path d="M462 640 Q482 626 502 640 L514 631 V650 L502 640 Q482 654 462 640Z" />
        </g>
      </g>
      <g transform="translate(398 220) scale(.5)">
        <g className="sea-bob">
          <BoatShape />
        </g>
      </g>
    </svg>
  );
}

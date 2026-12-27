"use client";

import * as React from "react";

function ProduceCrate({ x, y, w = 34, h = 20 }: { x: number; y: number; w?: number; h?: number }) {
  return (
    <g>
      {/* Peeking produce rounds */}
      <circle cx={x + w * 0.28} cy={y} r="4.5" className="asl-bp-char-soft" />
      <circle cx={x + w * 0.52} cy={y - 2} r="5" className="asl-bp-char-soft" />
      <circle cx={x + w * 0.74} cy={y} r="4.2" className="asl-bp-char-soft" />
      {/* Crate box */}
      <rect x={x} y={y + 2} width={w} height={h} rx="3" className="asl-bp-char" />
      <line x1={x + 2} y1={y + h * 0.52} x2={x + w - 2} y2={y + h * 0.52} className="asl-bp-char-line" />
    </g>
  );
}

function Sprout({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <g className="asl-bp-anim-sway">
        <line x1="0" y1="0" x2="0" y2="-16" className="asl-bp-char-line" />
        <path d="M 0 -8 C -9 -10, -11 -18, -2 -18 C 0 -18, 0 -12, 0 -8 Z" className="asl-bp-char" />
        <path d="M 0 -11 C 9 -13, 12 -21, 3 -21 C 0 -21, 0 -15, 0 -11 Z" className="asl-bp-char" />
      </g>
    </g>
  );
}

/**
 * Simplistic farmer holding a fresh harvest crate, wearing a wide straw hat.
 * Origin (x, y) is the center bottom of the torso/ground line.
 */
function FarmerWithCrate({ x, y, active = false }: { x: number; y: number; active?: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`} className={`asl-bp-node-group ${active ? "is-active" : ""}`} data-bp-id="farmer-f01">
      <g className="asl-bp-react">
        <g className="asl-bp-anim-float" style={{ ["--bp-delay" as string]: "0s" }}>
          {/* Soft backdrop ring */}
          <circle cx="0" cy="-64" r="56" className="asl-bp-arc" />
          {/* Ground line */}
          <line x1="-44" y1="0" x2="44" y2="0" className="asl-bp-horizon" />

          {/* Legs */}
          <line x1="-10" y1="-28" x2="-10" y2="0" className="asl-bp-char-line" />
          <line x1="10" y1="-28" x2="10" y2="0" className="asl-bp-char-line" />

          {/* Kurta / torso */}
          <path
            d="M -22 -28 L -20 -68 C -20 -78, -12 -82, 0 -82 C 12 -82, 20 -78, 20 -68 L 22 -28 Z"
            className="asl-bp-char"
          />
          {/* Subtle collar V */}
          <path d="M -6 -81 L 0 -70 L 6 -81" className="asl-bp-char-line" />

          {/* Arms curving around crate */}
          <path d="M -20 -68 C -31 -62, -31 -46, -18 -42" className="asl-bp-char-line" />
          <path d="M 20 -68 C 31 -62, 31 -46, 18 -42" className="asl-bp-char-line" />

          {/* Harvest crate held in front */}
          <ProduceCrate x={-19} y={-50} w={38} h={19} />

          {/* Head */}
          <circle cx="0" cy="-98" r="13.5" className="asl-bp-char" />

          {/* Wide straw sun hat */}
          <path d="M -14 -105 C -13 -124, 13 -124, 14 -105 Z" className="asl-bp-char" />
          <ellipse cx="0" cy="-105" rx="28" ry="5.5" className="asl-bp-char" />
          <path d="M -13 -109 Q 0 -106 13 -109" className="asl-bp-char-line" />

          {/* Label */}
          <text x="0" y="20" textAnchor="middle" className="asl-bp-code">
            FARMER · F01
          </text>
        </g>
      </g>
    </g>
  );
}

/**
 * Second simplistic farmer wearing a rounded turban/safa, holding a woven basket beside a sapling.
 */
function FarmerWithBasket({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`} className="asl-bp-node-group" data-bp-id="farmer-f02">
      <g className="asl-bp-react">
        <g className="asl-bp-anim-float" style={{ ["--bp-delay" as string]: "0.8s" }}>
          <circle cx="0" cy="-64" r="54" className="asl-bp-arc" />
          <line x1="-46" y1="0" x2="46" y2="0" className="asl-bp-horizon" />

          {/* Small leafy crop plant beside farmer */}
          <Sprout x={32} y={0} scale={1.1} />

          {/* Legs */}
          <line x1="-14" y1="-26" x2="-14" y2="0" className="asl-bp-char-line" />
          <line x1="4" y1="-26" x2="4" y2="0" className="asl-bp-char-line" />

          {/* Torso */}
          <path
            d="M -25 -26 L -23 -66 C -23 -76, -15 -80, -5 -80 C 5 -80, 13 -76, 13 -66 L 15 -26 Z"
            className="asl-bp-char"
          />
          {/* Waist sash */}
          <line x1="-24" y1="-44" x2="14" y2="-44" className="asl-bp-char-line" />

          {/* Right arm resting / waving near crop */}
          <path d="M 13 -66 C 24 -60, 26 -44, 24 -32" className="asl-bp-char-line" />
          {/* Left arm carrying basket */}
          <path d="M -23 -64 C -36 -58, -36 -42, -26 -38" className="asl-bp-char-line" />

          {/* Woven basket */}
          <path d="M -44 -38 L -20 -38 L -24 -22 L -40 -22 Z" className="asl-bp-char" />
          <path d="M -40 -38 C -40 -48, -24 -48, -24 -38" className="asl-bp-char-line" />
          <circle cx="-35" cy="-41" r="3.5" className="asl-bp-char-soft" />
          <circle cx="-29" cy="-41" r="3.5" className="asl-bp-char-soft" />

          {/* Head */}
          <circle cx="-5" cy="-96" r="13" className="asl-bp-char" />

          {/* Simple wrapped turban / safa */}
          <path
            d="M -18 -99 C -20 -116, 10 -118, 9 -99 C 4 -103, -12 -103, -18 -99 Z"
            className="asl-bp-char"
          />
          <path d="M -16 -104 Q -4 -109 8 -103" className="asl-bp-char-line" />

          <text x="0" y="20" textAnchor="middle" className="asl-bp-code">
            FARMER · F02
          </text>
        </g>
      </g>
    </g>
  );
}

/**
 * Collection / Quality Check staff holding a clipboard.
 */
function QualityInspector({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`} className="asl-bp-node-group is-active" data-bp-id="qc-weigh">
      <g className="asl-bp-react">
        <g className="asl-bp-anim-float" style={{ ["--bp-delay" as string]: "1.4s" }}>
          <line x1="-40" y1="0" x2="40" y2="0" className="asl-bp-horizon" />

          {/* Legs */}
          <line x1="-9" y1="-26" x2="-9" y2="0" className="asl-bp-char-line" />
          <line x1="9" y1="-26" x2="9" y2="0" className="asl-bp-char-line" />

          {/* Torso with utility vest */}
          <path
            d="M -20 -26 L -18 -64 C -18 -74, -10 -78, 0 -78 C 10 -78, 18 -74, 18 -64 L 20 -26 Z"
            className="asl-bp-char"
          />
          <line x1="-6" y1="-77" x2="-6" y2="-26" className="asl-bp-char-line" />
          <line x1="6" y1="-77" x2="6" y2="-26" className="asl-bp-char-line" />

          {/* Arms holding clipboard */}
          <path d="M -18 -62 C -27 -54, -22 -42, -10 -42" className="asl-bp-char-line" />
          <path d="M 18 -62 C 29 -56, 28 -44, 16 -42" className="asl-bp-char-line" />

          {/* Clipboard */}
          <rect x="8" y="-56" width="22" height="28" rx="3" className="asl-bp-char" />
          <rect x="14" y="-59" width="10" height="5" rx="1.5" className="asl-bp-char" />
          <line x1="12" y1="-47" x2="25" y2="-47" className="asl-bp-char-line" />
          <line x1="12" y1="-41" x2="25" y2="-41" className="asl-bp-char-line" />
          <line x1="12" y1="-35" x2="20" y2="-35" className="asl-bp-char-line" />

          {/* Head & neat visor cap */}
          <circle cx="0" cy="-93" r="12.5" className="asl-bp-char" />
          <path d="M -13 -97 C -12 -111, 12 -111, 13 -97 Z" className="asl-bp-char" />
          <line x1="-13" y1="-97" x2="20" y2="-97" className="asl-bp-char-line" />

          <text x="0" y="19" textAnchor="middle" className="asl-bp-code-sm">
            QC &amp; WEIGH
          </text>
        </g>
      </g>
    </g>
  );
}

/**
 * Warehouse operations worker pushing a hand trolley with produce crates.
 */
function DispatchWorker({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`} className="asl-bp-node-group" data-bp-id="dispatch-d01">
      <g className="asl-bp-react">
        <g className="asl-bp-anim-float" style={{ ["--bp-delay" as string]: "2.1s" }}>
          <line x1="-42" y1="0" x2="86" y2="0" className="asl-bp-horizon" />

          {/* Legs */}
          <line x1="-14" y1="-26" x2="-18" y2="0" className="asl-bp-char-line" />
          <line x1="0" y1="-26" x2="4" y2="0" className="asl-bp-char-line" />

          {/* Torso */}
          <path
            d="M -22 -26 L -18 -64 C -18 -72, -10 -76, -2 -76 C 7 -76, 15 -72, 16 -62 L 12 -26 Z"
            className="asl-bp-char"
          />
          {/* Arm reaching to trolley */}
          <path d="M 10 -60 L 34 -50" className="asl-bp-char-line" />

          {/* Head & cap */}
          <circle cx="-3" cy="-91" r="12" className="asl-bp-char" />
          <path d="M -15 -95 C -14 -108, 9 -108, 10 -95 Z" className="asl-bp-char" />
          <line x1="-4" y1="-95" x2="15" y2="-95" className="asl-bp-char-line" />

          {/* Hand trolley */}
          <path d="M 30 -56 L 38 -56 L 38 -12 L 78 -12" className="asl-bp-char-line" />
          <circle cx="42" cy="-6" r="6" className="asl-bp-char" />
          <circle cx="72" cy="-6" r="6" className="asl-bp-char" />
          <circle cx="42" cy="-6" r="2" className="asl-bp-char-fill" />
          <circle cx="72" cy="-6" r="2" className="asl-bp-char-fill" />

          {/* Two stacked crates on trolley */}
          <rect x="42" y="-32" width="32" height="19" rx="2.5" className="asl-bp-char" />
          <ProduceCrate x={44} y={-53} w={28} h={18} />

          <text x="24" y="19" textAnchor="middle" className="asl-bp-code-sm">
            DISPATCH · D01
          </text>
        </g>
      </g>
    </g>
  );
}

/**
 * Restaurant Chef character with classic toque hat under a subtle awning cue.
 */
function ChefCharacter({ x, y, active = false }: { x: number; y: number; active?: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`} className={`asl-bp-node-group ${active ? "is-active" : ""}`} data-bp-id="chef-b01">
      <g className="asl-bp-react">
        <g className="asl-bp-anim-float" style={{ ["--bp-delay" as string]: "0.5s" }}>
          <circle cx="0" cy="-64" r="55" className="asl-bp-arc" />
          <line x1="-44" y1="0" x2="44" y2="0" className="asl-bp-horizon" />

          {/* Legs */}
          <line x1="-9" y1="-26" x2="-9" y2="0" className="asl-bp-char-line" />
          <line x1="9" y1="-26" x2="9" y2="0" className="asl-bp-char-line" />

          {/* Double-breasted chef jacket & apron */}
          <path
            d="M -22 -26 L -20 -66 C -20 -76, -12 -80, 0 -80 C 12 -80, 20 -76, 20 -66 L 22 -26 Z"
            className="asl-bp-char"
          />
          <line x1="0" y1="-80" x2="0" y2="-26" className="asl-bp-char-line" />
          <circle cx="-6" cy="-66" r="1.5" className="asl-bp-char-fill" />
          <circle cx="6" cy="-66" r="1.5" className="asl-bp-char-fill" />
          <circle cx="-6" cy="-56" r="1.5" className="asl-bp-char-fill" />
          <circle cx="6" cy="-56" r="1.5" className="asl-bp-char-fill" />

          {/* Arms holding a small fresh produce box */}
          <path d="M -20 -66 C -30 -58, -28 -44, -18 -40" className="asl-bp-char-line" />
          <path d="M 20 -66 C 30 -58, 28 -44, 18 -40" className="asl-bp-char-line" />
          <ProduceCrate x={-16} y={-48} w={32} h={16} />

          {/* Head */}
          <circle cx="0" cy="-95" r="13" className="asl-bp-char" />

          {/* Chef toque hat */}
          <rect x="-12" y="-114" width="24" height="10" rx="2" className="asl-bp-char" />
          <path
            d="M -12 -114 C -20 -116, -20 -129, -8 -128 C -5 -137, 5 -137, 8 -128 C 20 -129, 20 -116, 12 -114 Z"
            className="asl-bp-char"
          />

          <text x="0" y="20" textAnchor="middle" className="asl-bp-code">
            RESTAURANT · B01
          </text>
        </g>
      </g>
    </g>
  );
}

/**
 * Commercial Hotel / Kitchen Buyer holding a phone/tablet for digital ordering.
 */
function BuyerWithTablet({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`} className="asl-bp-node-group" data-bp-id="hotel-b02">
      <g className="asl-bp-react">
        <g className="asl-bp-anim-float" style={{ ["--bp-delay" as string]: "1.9s" }}>
          <circle cx="0" cy="-64" r="53" className="asl-bp-arc" />
          <line x1="-42" y1="0" x2="42" y2="0" className="asl-bp-horizon" />

          {/* Subtle chat/order bubble icon */}
          <g transform="translate(26 -110)">
            <rect x="0" y="0" width="26" height="18" rx="6" className="asl-bp-char" />
            <path d="M 6 18 L 2 24 L 12 18" className="asl-bp-char-line" />
            <circle cx="8" cy="9" r="1.4" className="asl-bp-char-fill asl-bp-anim-dot" style={{ ["--bp-delay" as string]: "0s" }} />
            <circle cx="13" cy="9" r="1.4" className="asl-bp-char-fill asl-bp-anim-dot" style={{ ["--bp-delay" as string]: "0.25s" }} />
            <circle cx="18" cy="9" r="1.4" className="asl-bp-char-fill asl-bp-anim-dot" style={{ ["--bp-delay" as string]: "0.5s" }} />
          </g>

          {/* Legs */}
          <line x1="-9" y1="-26" x2="-9" y2="0" className="asl-bp-char-line" />
          <line x1="9" y1="-26" x2="9" y2="0" className="asl-bp-char-line" />

          {/* Collared blazer torso */}
          <path
            d="M -21 -26 L -19 -66 C -19 -76, -11 -80, 0 -80 C 11 -80, 19 -76, 19 -66 L 21 -26 Z"
            className="asl-bp-char"
          />
          <path d="M -8 -80 L 0 -64 L 8 -80" className="asl-bp-char-line" />

          {/* Arm holding tablet */}
          <path d="M 19 -64 C 30 -58, 30 -44, 18 -40" className="asl-bp-char-line" />
          <rect x="10" y="-56" width="16" height="22" rx="2.5" className="asl-bp-char" />
          <line x1="15" y1="-39" x2="21" y2="-39" className="asl-bp-char-line" />

          {/* Other arm */}
          <path d="M -19 -64 C -28 -56, -26 -42, -20 -34" className="asl-bp-char-line" />

          {/* Head & sleek hair arc */}
          <circle cx="0" cy="-95" r="13" className="asl-bp-char" />
          <path d="M -13 -96 C -13 -112, 13 -112, 13 -96 C 6 -102, -6 -102, -13 -96 Z" className="asl-bp-char" />

          <text x="0" y="20" textAnchor="middle" className="asl-bp-code">
            HOTEL · B02
          </text>
        </g>
      </g>
    </g>
  );
}

/**
 * Vegetable / Fruit Vendor Stall with striped canopy and vendor behind counter.
 */
function VendorStall({ x, y, active = false }: { x: number; y: number; active?: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`} className={`asl-bp-node-group ${active ? "is-active" : ""}`} data-bp-id="vendor-b03">
      <g className="asl-bp-react">
        <line x1="-68" y1="0" x2="68" y2="0" className="asl-bp-horizon" />

        {/* Vendor character behind counter */}
        <path
          d="M -18 -38 L -16 -64 C -16 -72, -9 -76, 0 -76 C 9 -76, 16 -72, 16 -64 L 18 -38 Z"
          className="asl-bp-char"
        />
        <circle cx="0" cy="-87" r="11" className="asl-bp-char" />
        <path d="M -11 -91 C -10 -102, 10 -102, 11 -91 Z" className="asl-bp-char" />

        {/* Stall poles */}
        <line x1="-54" y1="-112" x2="-54" y2="-38" className="asl-bp-char-line" />
        <line x1="54" y1="-112" x2="54" y2="-38" className="asl-bp-char-line" />

        {/* Striped market awning */}
        <path d="M -64 -112 L 64 -112 L 58 -130 L -58 -130 Z" className="asl-bp-char" />
        <line x1="-30" y1="-130" x2="-34" y2="-112" className="asl-bp-char-line" />
        <line x1="0" y1="-130" x2="0" y2="-112" className="asl-bp-char-line" />
        <line x1="30" y1="-130" x2="34" y2="-112" className="asl-bp-char-line" />
        <path
          d="M -64 -112 Q -52 -103 -40 -112 Q -28 -103 -16 -112 Q -4 -103 8 -112 Q 20 -103 32 -112 Q 44 -103 56 -112 L 64 -112"
          className="asl-bp-char-line"
        />

        {/* Display counter with 3 produce crates */}
        <rect x="-58" y="-38" width="116" height="38" rx="4" className="asl-bp-char" />
        <line x1="-58" y1="-26" x2="58" y2="-26" className="asl-bp-char-line" />
        <ProduceCrate x={-48} y={-50} w={26} h={12} />
        <ProduceCrate x={-13} y={-50} w={26} h={12} />
        <ProduceCrate x={22} y={-50} w={26} h={12} />

        <text x="0" y="19" textAnchor="middle" className="asl-bp-code">
          VENDOR · B03
        </text>
      </g>
    </g>
  );
}

/**
 * Café / Caterer receiving a fresh delivery box with minimal cup icon.
 */
function CafeCustomer({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`} className="asl-bp-node-group" data-bp-id="cafe-b04">
      <g className="asl-bp-react">
        <g className="asl-bp-anim-float" style={{ ["--bp-delay" as string]: "2.6s" }}>
          <line x1="-46" y1="0" x2="46" y2="0" className="asl-bp-horizon" />

          {/* Minimal café cup emblem */}
          <g transform="translate(-32 -98)">
            <path d="M 0 0 L 18 0 L 16 14 Q 9 18 2 14 Z" className="asl-bp-char" />
            <path d="M 18 3 C 23 3, 23 11, 17 11" className="asl-bp-char-line" />
            <path d="M 5 -4 Q 3 -8 6 -11" className="asl-bp-char-line asl-bp-anim-steam" style={{ ["--bp-delay" as string]: "0s" }} />
            <path d="M 12 -4 Q 10 -8 13 -11" className="asl-bp-char-line asl-bp-anim-steam" style={{ ["--bp-delay" as string]: "1.1s" }} />
          </g>

          {/* Legs */}
          <line x1="2" y1="-26" x2="2" y2="0" className="asl-bp-char-line" />
          <line x1="18" y1="-26" x2="18" y2="0" className="asl-bp-char-line" />

          {/* Torso with apron */}
          <path
            d="M -9 -26 L -7 -64 C -7 -73, 1 -77, 10 -77 C 19 -77, 27 -73, 27 -64 L 29 -26 Z"
            className="asl-bp-char"
          />
          <rect x="0" y="-56" width="20" height="30" rx="2" className="asl-bp-char-soft" />
          {/* Arm extending toward delivery crate */}
          <path d="M -7 -60 C -18 -54, -22 -42, -16 -34" className="asl-bp-char-line" />

          {/* Head */}
          <circle cx="10" cy="-91" r="12" className="asl-bp-char" />
          <path d="M -2 -92 C -2 -106, 22 -106, 22 -92 C 16 -98, 4 -98, -2 -92 Z" className="asl-bp-char" />

          {/* Delivered crate stack at feet */}
          <ProduceCrate x={-42} y={-22} w={30} h={20} />

          <text x="0" y="19" textAnchor="middle" className="asl-bp-code">
            CAFE · B04
          </text>
        </g>
      </g>
    </g>
  );
}

/**
 * Side-profile minimalist pickup / delivery van carrying fresh produce crates.
 */
function DeliveryVan({
  x,
  y,
  scale = 1,
  label,
  active = false,
  bpId,
  drive = false,
}: {
  x: number;
  y: number;
  scale?: number;
  label?: string;
  active?: boolean;
  bpId?: string;
  drive?: boolean;
}) {
  return (
    <g
      transform={`translate(${x} ${y}) scale(${scale})`}
      className={`asl-bp-node-group ${active ? "is-active" : ""}`}
      data-bp-id={bpId}
    >
      <g className="asl-bp-react">
        <g className={drive ? "asl-bp-anim-drive" : "asl-bp-anim-idle"}>
          {/* Flatbed & cargo crates */}
          <rect x="-66" y="-42" width="70" height="28" rx="4" className="asl-bp-char" />
          <line x1="-66" y1="-28" x2="4" y2="-28" className="asl-bp-char-line" />
          <ProduceCrate x={-59} y={-58} w={26} h={14} />
          <ProduceCrate x={-29} y={-58} w={26} h={14} />

          {/* Chassis */}
          <rect x="-70" y="-16" width="136" height="8" rx="2" className="asl-bp-char" />

          {/* Cab */}
          <path
            d="M 10 -48 L 40 -48 Q 48 -48 53 -39 L 64 -24 L 64 -16 L 10 -16 Z"
            className="asl-bp-char"
          />
          {/* Windshield window */}
          <path d="M 18 -42 L 38 -42 L 49 -26 L 18 -26 Z" className="asl-bp-char-soft" />
          {/* Tiny driver silhouette */}
          <circle cx="28" cy="-35" r="4" className="asl-bp-char-fill" />
          <path d="M 22 -26 C 22 -31, 34 -31, 34 -26" className="asl-bp-char-fill" />

          {/* Wheels */}
          <circle cx="-42" cy="-7" r="10.5" className="asl-bp-char" />
          <circle cx="-42" cy="-7" r="3.5" className="asl-bp-char-fill" />
          <circle cx="42" cy="-7" r="10.5" className="asl-bp-char" />
          <circle cx="42" cy="-7" r="3.5" className="asl-bp-char-fill" />
        </g>

        {label ? (
          <text x="0" y="18" textAnchor="middle" className="asl-bp-code-sm">
            {label}
          </text>
        ) : null}
      </g>
    </g>
  );
}

/**
 * Small architectural farm shed / barn vignette.
 */
function FarmShed({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`} className="asl-bp-node-group" data-bp-id="farm-shed">
      <g className="asl-bp-react">
        <line x1="-10" y1="0" x2="104" y2="0" className="asl-bp-horizon" />
        <rect x="6" y="-44" width="80" height="44" rx="2" className="asl-bp-char" />
        <path d="M -4 -44 L 46 -72 L 96 -44 Z" className="asl-bp-char" />
        <rect x="28" y="-28" width="36" height="28" rx="2" className="asl-bp-char-soft" />
        <line x1="28" y1="-28" x2="64" y2="0" className="asl-bp-char-line" />
        <line x1="64" y1="-28" x2="28" y2="0" className="asl-bp-char-line" />
        <text x="46" y="18" textAnchor="middle" className="asl-bp-code-sm">
          FARM SHED
        </text>
      </g>
    </g>
  );
}

/**
 * Mandi dial platform weighing scale.
 */
function WeighingScale({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`} className="asl-bp-node-group" data-bp-id="weigh-scale">
      <g className="asl-bp-react">
        <line x1="-22" y1="0" x2="28" y2="0" className="asl-bp-horizon" />
        <rect x="-18" y="-12" width="42" height="12" rx="2" className="asl-bp-char" />
        <line x1="-10" y1="-12" x2="-10" y2="-52" className="asl-bp-char-line" />
        <circle cx="-10" cy="-62" r="12" className="asl-bp-char" />
        <line x1="-10" y1="-62" x2="-4" y2="-68" className="asl-bp-char-line" />
        <ProduceCrate x={-2} y={-34} w={26} h={20} />
        <text x="3" y="18" textAnchor="middle" className="asl-bp-code-sm">
          WEIGH
        </text>
      </g>
    </g>
  );
}

function FarmLinkBlueprintSvg({ idPrefix }: { idPrefix: string }) {
  return (
    <svg
      className="asl-bp-svg"
      viewBox="0 0 1440 900"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <pattern
          id={`${idPrefix}-grid-minor`}
          width="32"
          height="32"
          patternUnits="userSpaceOnUse"
        >
          <path d="M 32 0 L 0 0 0 32" fill="none" className="asl-bp-grid-minor" />
        </pattern>
        <pattern
          id={`${idPrefix}-grid-major`}
          width="128"
          height="128"
          patternUnits="userSpaceOnUse"
        >
          <rect width="128" height="128" fill={`url(#${idPrefix}-grid-minor)`} />
          <path d="M 128 0 L 0 0 0 128" fill="none" className="asl-bp-grid-major" />
          <path d="M -4 0 L 4 0 M 0 -4 L 0 4" fill="none" className="asl-bp-tick" />
        </pattern>
      </defs>

      {/* Architectural drafting grid */}
      <rect width="1440" height="900" fill={`url(#${idPrefix}-grid-major)`} />

      {/* Outer hub frame */}
      <rect x="44" y="88" width="1352" height="724" rx="10" className="asl-bp-wall-outer" />
      <rect x="52" y="96" width="1336" height="708" rx="6" className="asl-bp-wall-inner" />

      {/* Zone dividers (keeping center clean behind login card) */}
      <line x1="436" y1="96" x2="436" y2="804" className="asl-bp-aisle" />
      <line x1="1004" y1="96" x2="1004" y2="804" className="asl-bp-aisle" />
      <line x1="52" y1="498" x2="436" y2="498" className="asl-bp-aisle" />
      <line x1="1004" y1="386" x2="1388" y2="386" className="asl-bp-aisle" />

      {/* Top center dimension header (always visible above login card) */}
      <g className="asl-bp-dim">
        <line x1="484" y1="126" x2="956" y2="126" />
        <line x1="484" y1="120" x2="484" y2="132" />
        <line x1="956" y1="120" x2="956" y2="132" />
      </g>
      <text x="720" y="152" textAnchor="middle" className="asl-bp-zone">
        FARM TO BUSINESS · DIRECT SUPPLY CHAIN
      </text>

      {/* Subtle top supply-chain arc bridging Farm -> Buyer */}
      <path d="M 388 186 C 460 186, 488 182, 540 182" className="asl-bp-route" />
      <circle cx="540" cy="182" r="3" className="asl-bp-node" />
      <path d="M 900 182 C 952 182, 980 186, 1052 186" className="asl-bp-route" />
      <circle cx="900" cy="182" r="3" className="asl-bp-node" />

      {/* Gentle bottom supply-chain transit lane (below login card) */}
      <path d="M 416 742 L 626 742" className="asl-bp-route" />
      <path d="M 814 742 L 1024 742" className="asl-bp-route" />
      <circle cx="436" cy="742" r="3.5" className="asl-bp-node" />
      <circle cx="1004" cy="742" r="3.5" className="asl-bp-node" />
      <line x1="486" y1="756" x2="954" y2="756" className="asl-bp-horizon" />

      {/* Animated center-bottom delivery van */}
      <DeliveryVan
        x={720}
        y={760}
        scale={0.95}
        label="DISPATCH ROUTE · FARM → BUYER"
        bpId="dispatch-route-van"
        active
        drive
      />

      {/* ==================== LEFT WING TOP: FARMERS · 01 ==================== */}
      <text x="78" y="128" className="asl-bp-zone">FARMERS · 01</text>

      {/* Soft sun emblem top-left */}
      <g transform="translate(382 140)" className="asl-bp-node-group" data-bp-id="sun-emblem">
        <g className="asl-bp-react">
          <g className="asl-bp-anim-spin">
            <circle cx="0" cy="0" r="14" className="asl-bp-char" />
            <line x1="0" y1="-22" x2="0" y2="-18" className="asl-bp-char-line" />
            <line x1="0" y1="18" x2="0" y2="22" className="asl-bp-char-line" />
            <line x1="-22" y1="0" x2="-18" y2="0" className="asl-bp-char-line" />
            <line x1="18" y1="0" x2="22" y2="0" className="asl-bp-char-line" />
            <line x1="-15" y1="-15" x2="-12" y2="-12" className="asl-bp-char-line" />
            <line x1="12" y1="-12" x2="15" y2="-15" className="asl-bp-char-line" />
          </g>
        </g>
      </g>

      {/* Hero Farmers */}
      <FarmerWithCrate x={152} y={294} active />
      <FarmerWithBasket x={324} y={294} />

      {/* Furrowed crop rows below farmers */}
      <path d="M 80 342 Q 152 332 224 342 T 396 342" className="asl-bp-horizon" />
      <path d="M 80 352 Q 152 342 224 352 T 396 352" className="asl-bp-horizon" />

      {/* Farm Shed + Weighing Scale + Produce Crates */}
      <FarmShed x={90} y={452} />
      <WeighingScale x={264} y={452} />
      <g transform="translate(324 410)" className="asl-bp-node-group" data-bp-id="harvest-crates">
        <g className="asl-bp-react">
          <ProduceCrate x={0} y={22} w={34} h={18} />
          <ProduceCrate x={30} y={22} w={34} h={18} />
          <ProduceCrate x={15} y={2} w={34} h={18} />
          <text x="32" y="60" textAnchor="middle" className="asl-bp-code-sm">
            HARVEST
          </text>
        </g>
      </g>

      {/* ==================== LEFT WING BOTTOM: COLLECTION · 02 ==================== */}
      <text x="78" y="530" className="asl-bp-zone">COLLECTION · 02</text>

      <QualityInspector x={144} y={662} />
      <DeliveryVan x={312} y={662} scale={0.96} label="PICKUP · P01" bpId="pickup-p01" />

      {/* Collection crate staging pads */}
      <g transform="translate(88 718)" className="asl-bp-node-group" data-bp-id="crates-c01">
        <g className="asl-bp-react">
          <rect x="0" y="0" width="92" height="36" rx="6" className="asl-bp-shape" />
          <text x="46" y="22" textAnchor="middle" className="asl-bp-code-sm">
            CRATES · C01
          </text>
        </g>
      </g>
      <g transform="translate(198 718)" className="asl-bp-node-group" data-bp-id="intake-c02">
        <g className="asl-bp-react">
          <rect x="0" y="0" width="92" height="36" rx="6" className="asl-bp-shape" />
          <text x="46" y="22" textAnchor="middle" className="asl-bp-code-sm">
            INTAKE · C02
          </text>
        </g>
      </g>
      <g transform="translate(308 718)" className="asl-bp-node-group" data-bp-id="gate-02">
        <g className="asl-bp-react">
          <rect x="0" y="0" width="84" height="36" rx="6" className="asl-bp-shape" />
          <text x="42" y="22" textAnchor="middle" className="asl-bp-code-sm">
            GATE · 02
          </text>
        </g>
      </g>

      {/* ==================== RIGHT WING TOP: HUB OPS · 03 ==================== */}
      <text x="1032" y="128" className="asl-bp-zone">QUALITY &amp; PACK · 03</text>

      {/* Compact operational station tiles with tiny icons */}
      {[
        { x: 1034, label: "GRADE", icon: "check", id: "tile-grade" },
        { x: 1146, label: "COLD", icon: "snow", id: "tile-cold" },
        { x: 1258, label: "PACK", icon: "box", id: "tile-pack" },
      ].map((st) => (
        <g key={st.label} transform={`translate(${st.x} 148)`} className="asl-bp-node-group" data-bp-id={st.id}>
          <g className="asl-bp-react">
            <rect x="0" y="0" width="98" height="62" rx="8" className="asl-bp-shape" />
            {st.icon === "check" ? (
              <path d="M 41 24 L 47 30 L 59 18" className="asl-bp-char-line" />
            ) : st.icon === "snow" ? (
              <g transform="translate(49 24)">
                <g className="asl-bp-anim-spin-slow">
                  <line x1="-8" y1="0" x2="8" y2="0" className="asl-bp-char-line" />
                  <line x1="0" y1="-8" x2="0" y2="8" className="asl-bp-char-line" />
                  <line x1="-6" y1="-6" x2="6" y2="6" className="asl-bp-char-line" />
                  <line x1="6" y1="-6" x2="-6" y2="6" className="asl-bp-char-line" />
                </g>
              </g>
            ) : (
              <g transform="translate(38 14)">
                <rect x="0" y="4" width="22" height="16" rx="2" className="asl-bp-char" />
                <line x1="0" y1="10" x2="22" y2="10" className="asl-bp-char-line" />
              </g>
            )}
            <text x="49" y="49" textAnchor="middle" className="asl-bp-code-sm">
              {st.label}
            </text>
          </g>
        </g>
      ))}

      {/* Warehouse Dispatch Worker pushing trolley + stacked crates */}
      <DispatchWorker x={1102} y={342} />
      <g transform="translate(1262 302)" className="asl-bp-node-group" data-bp-id="ready-stock">
        <g className="asl-bp-react">
          <ProduceCrate x={0} y={18} w={36} h={20} />
          <ProduceCrate x={42} y={18} w={36} h={20} />
          <ProduceCrate x={20} y={-4} w={36} h={20} />
          <text x="38" y="59" textAnchor="middle" className="asl-bp-code-sm">
            READY STOCK
          </text>
        </g>
      </g>

      {/* ==================== RIGHT WING BOTTOM: CUSTOMERS · 04 ==================== */}
      <text x="1032" y="414" className="asl-bp-zone">CUSTOMERS · 04</text>

      {/* Top row buyers */}
      <ChefCharacter x={1112} y={564} active />
      <BuyerWithTablet x={1292} y={564} />

      {/* Bottom row buyers */}
      <VendorStall x={1126} y={758} active />
      <CafeCustomer x={1306} y={758} />
    </svg>
  );
}

export function SupplyChainBlueprintBg() {
  const containerRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const baseNodes = Array.from(
      el.querySelectorAll<SVGGElement>(".asl-bp-layer--base [data-bp-id]")
    );
    const glowNodeMap = new Map<string, SVGGElement>();
    el.querySelectorAll<SVGGElement>(".asl-bp-layer--glow [data-bp-id]").forEach((node) => {
      const id = node.getAttribute("data-bp-id");
      if (id) glowNodeMap.set(id, node);
    });

    let rafId: number | null = null;
    let lastX = 0;
    let lastY = 0;

    const resetNodes = () => {
      baseNodes.forEach((node) => {
        const id = node.getAttribute("data-bp-id");
        const glowNode = id ? glowNodeMap.get(id) : undefined;
        [node, glowNode].forEach((n) => {
          if (!n) return;
          n.classList.remove("is-near");
          n.style.removeProperty("--mx");
          n.style.removeProperty("--my");
          n.style.removeProperty("--ms");
        });
      });
    };

    const applyPointer = () => {
      rafId = null;
      const vw = window.innerWidth || 1;
      const vh = window.innerHeight || 1;

      el.style.setProperty("--bp-mx", `${lastX}px`);
      el.style.setProperty("--bp-my", `${lastY}px`);
      el.setAttribute("data-hover", "true");

      if (prefersReducedMotion) return;

      // Subtle whole-blueprint depth parallax (±10px)
      const px = ((lastX / vw) - 0.5) * -18;
      const py = ((lastY / vh) - 0.5) * -12;
      el.style.setProperty("--bp-px", `${px.toFixed(2)}px`);
      el.style.setProperty("--bp-py", `${py.toFixed(2)}px`);

      // Proximity magnetic reaction on individual blueprint nodes
      const radius = 220;
      const maxPull = 11;

      baseNodes.forEach((node) => {
        const id = node.getAttribute("data-bp-id");
        const glowNode = id ? glowNodeMap.get(id) : undefined;
        const rect = node.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dx = lastX - cx;
        const dy = lastY - cy;
        const dist = Math.hypot(dx, dy);

        if (dist < radius && dist > 0.001) {
          const strength = Math.pow(1 - dist / radius, 1.6);
          const pullX = (dx / dist) * maxPull * strength;
          const pullY = (dy / dist) * maxPull * strength - 3 * strength;
          const scale = 1 + 0.055 * strength;

          [node, glowNode].forEach((n) => {
            if (!n) return;
            n.classList.add("is-near");
            n.style.setProperty("--mx", `${pullX.toFixed(2)}px`);
            n.style.setProperty("--my", `${pullY.toFixed(2)}px`);
            n.style.setProperty("--ms", scale.toFixed(4));
          });
        } else {
          [node, glowNode].forEach((n) => {
            if (!n) return;
            n.classList.remove("is-near");
            n.style.setProperty("--mx", "0px");
            n.style.setProperty("--my", "0px");
            n.style.setProperty("--ms", "1");
          });
        }
      });
    };

    const handleMove = (e: PointerEvent) => {
      lastX = e.clientX;
      lastY = e.clientY;
      if (rafId === null) {
        rafId = window.requestAnimationFrame(applyPointer);
      }
    };

    const handleLeave = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      el.setAttribute("data-hover", "false");
      el.style.setProperty("--bp-px", "0px");
      el.style.setProperty("--bp-py", "0px");
      resetNodes();
    };

    window.addEventListener("pointermove", handleMove, { passive: true });
    window.addEventListener("pointerleave", handleLeave);
    window.addEventListener("blur", handleLeave);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerleave", handleLeave);
      window.removeEventListener("blur", handleLeave);
    };
  }, []);

  return (
    <div ref={containerRef} className="asl-bp-bg" data-hover="false" aria-hidden="true">
      <div className="asl-bp-ambient asl-bp-ambient--a" />
      <div className="asl-bp-ambient asl-bp-ambient--b" />
      <div className="asl-bp-layer asl-bp-layer--base">
        <FarmLinkBlueprintSvg idPrefix="fl-base" />
      </div>
      <div className="asl-bp-layer asl-bp-layer--glow">
        <FarmLinkBlueprintSvg idPrefix="fl-glow" />
      </div>
    </div>
  );
}

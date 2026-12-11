// Ramadan Hamper reel: corporate kit (charcoal, Zidane red, Sora + Inter, Fraunces italic accents), the real red
// Zidane sack as the hero, real studio product cut-outs. Synced to a Urdu documentary-style voice-over (ElevenLabs)
// over an instrumental oud bed. Moon → sack reveal → contents drop into the sack → wall of sacks → on-time → end card.
import React from "react";
import { AbsoluteFill, Audio, Composition, Img, interpolate, random, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import "../Fonts";
import { CExit, CorpBg, CorpOutro, H, Kicker, LineIcon, Reveal, Rule, corp, useIn } from "../corporate/kit";

const clamp = corp.clamp;
const FPS = 30;
const VO_AT = 12; // voice-over starts 0.4s in
const SERIF = "Fraunces";

// scene starts (frames), from the voice-over's word timings (+0.4s lead)
const T = { hook: 0, bag: 126, items: 291, bulk: 477, ontime: 591, outro: 660, end: 870 };

// ── shared Ramadan details ──
export const Stars: React.FC<{ n?: number; area?: number; opacity?: number }> = ({ n = 46, area = 1920, opacity = 1 }) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ opacity }}>
      {Array.from({ length: n }).map((_, i) => {
        const x = random(`sx${i}`) * 1080, y = random(`sy${i}`) * area, s = 2 + random(`ss${i}`) * 4;
        const tw = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(frame / (10 + random(`st${i}`) * 18) + i));
        return <div key={i} style={{ position: "absolute", left: x, top: y, width: s, height: s, borderRadius: "50%", background: corp.text, opacity: tw * 0.7, boxShadow: `0 0 ${s * 3}px ${corp.text}` }} />;
      })}
    </AbsoluteFill>
  );
};

// Crescent: an outline that draws itself, then fills white with a soft red halo
export const Crescent: React.FC<{ size: number; delay?: number; style?: React.CSSProperties }> = ({ size, delay = 0, style }) => {
  const draw = useIn(delay, 40);
  const fill = useIn(delay + 30, 30);
  const path = "M62 8a44 44 0 1 0 30 76A36 36 0 1 1 62 8z";
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" style={{ overflow: "visible", filter: `drop-shadow(0 0 ${30 * fill}px ${corp.red}aa)`, ...style }}>
      <path d={path} fill={corp.text} fillOpacity={fill} stroke={corp.text} strokeWidth={1.6} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - draw} />
    </svg>
  );
};

// Hanging lantern in fine line work
export const Lantern: React.FC<{ x: number; drop: number; delay: number; scale?: number }> = ({ x, drop, delay, scale = 1 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame: frame - delay, fps, config: { damping: 12, stiffness: 60 } });
  const sway = Math.sin((frame - delay) / 22) * 3 * p;
  const glow = 0.55 + 0.25 * Math.sin(frame / 9 + x);
  const st = { stroke: corp.text, strokeWidth: 1.6, fill: "none" };
  return (
    <div style={{ position: "absolute", left: x - 60 * scale, top: -drop + drop * p, transform: `rotate(${sway}deg)`, transformOrigin: "50% 0", width: 120 * scale }}>
      <div style={{ width: 2, height: drop, background: corp.lineStrong, margin: "0 auto" }} />
      <svg width={120 * scale} height={190 * scale} viewBox="0 0 120 190">
        <circle cx="60" cy="112" r="26" fill={corp.red} opacity={glow * 0.55} style={{ filter: "blur(10px)" }} />
        <path d="M52 4h16M60 4v10M40 30h40l-8-16H48z" {...st} />
        <path d="M40 30c-14 22-14 98 0 120h40c14-22 14-98 0-120z" {...st} />
        <path d="M60 30v120M44 60h32M44 120h32" stroke={corp.lineStrong} strokeWidth={1.2} fill="none" />
        <path d="M40 150l8 16h24l8-16M60 166v18" {...st} />
        <circle cx="60" cy="92" r="9" fill={corp.text} opacity={glow} />
      </svg>
    </div>
  );
};

// The real Zidane sack, with a light sweep masked to its shape
const Sack: React.FC<{ w: number; sweepAt?: number; style?: React.CSSProperties }> = ({ w, sweepAt, style }) => {
  const frame = useCurrentFrame();
  const h = w * (758 / 553);
  const sw = sweepAt === undefined ? -1 : interpolate(frame, [sweepAt, sweepAt + 26], [-0.6, 1.6], { easing: corp.inOut, ...clamp });
  const mask = { WebkitMaskImage: `url(${staticFile("cut/bag.png")})`, WebkitMaskSize: "100% 100%", maskImage: `url(${staticFile("cut/bag.png")})`, maskSize: "100% 100%" } as React.CSSProperties;
  return (
    <div style={{ position: "absolute", width: w, height: h, ...style }}>
      <Img src={staticFile("cut/bag.png")} style={{ width: "100%", height: "100%", filter: "drop-shadow(0 40px 50px rgba(0,0,0,0.6))" }} />
      {sweepAt !== undefined && (
        <div style={{ position: "absolute", inset: 0, ...mask, background: `linear-gradient(105deg, transparent ${(sw - 0.18) * 100}%, rgba(255,255,255,0.55) ${sw * 100}%, transparent ${(sw + 0.18) * 100}%)`, mixBlendMode: "screen" }} />
      )}
    </div>
  );
};

// ── 1. Hook: lanterns drop, crescent draws, "Ramadan Kareem" ──
const Hook: React.FC = () => (
  <CExit length={T.bag - T.hook}>
    <CorpBg />
    <Stars />
    <Lantern x={210} drop={260} delay={6} scale={0.9} />
    <Lantern x={870} drop={380} delay={14} />
    <Lantern x={560} drop={150} delay={22} scale={0.7} />
    <AbsoluteFill style={{ alignItems: "center", top: 560 }}><Crescent size={300} delay={10} /></AbsoluteFill>
    <AbsoluteFill style={{ padding: `0 ${corp.pad}px`, top: 1060 }}>
      <Kicker delay={24}>Zidane · Ramadan 2027</Kicker>
      <div style={{ marginTop: 40 }}>
        <Reveal delay={8}><div style={{ fontFamily: SERIF, fontStyle: "italic", fontWeight: 400, fontSize: 132, lineHeight: 1.05, color: corp.text, letterSpacing: "-0.02em" }}>Ramadan</div></Reveal>
        <Reveal delay={16}><div style={{ fontFamily: SERIF, fontStyle: "italic", fontWeight: 600, fontSize: 132, lineHeight: 1.05, color: corp.red, letterSpacing: "-0.02em" }}>Kareem.</div></Reveal>
      </div>
      <div style={{ marginTop: 44 }}><Reveal delay={40}><div style={{ fontFamily: corp.body, fontWeight: 500, fontSize: 44, color: corp.dim }}>Rehmaton aur barkaton ka mahina.</div></Reveal></div>
    </AbsoluteFill>
  </CExit>
);

// ── 2. The sack rises ──
const BagReveal: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame: frame - 4, fps, config: { damping: 16, stiffness: 70, mass: 1.1 } });
  const float = Math.sin(frame / 20) * 8;
  const halo = useIn(10, 40);
  return (
    <CExit length={T.items - T.bag}>
      <CorpBg />
      <Stars opacity={0.5} />
      <div style={{ position: "absolute", left: 540 - 520, top: 300, width: 1040, height: 1040, borderRadius: "50%", background: `radial-gradient(circle, ${corp.red}55, transparent 62%)`, opacity: halo, filter: "blur(30px)" }} />
      <Crescent size={130} delay={0} style={{ position: "absolute", right: 120, top: 170 }} />
      <Sack w={560} sweepAt={44} style={{ left: 540 - 280, top: 250 + (1 - p) * 1200 + float, transform: `rotate(${(1 - p) * -14}deg) scale(${0.9 + p * 0.1})` }} />
      <AbsoluteFill style={{ padding: `0 ${corp.pad}px`, top: 1330 }}>
        <Kicker delay={20}>Introducing</Kicker>
        <div style={{ marginTop: 30 }}>
          <Reveal delay={92}><H size={110}>Zidane</H></Reveal>
          <Reveal delay={100}><H size={110} color={corp.red}>Ramadan Hamper.</H></Reveal>
        </div>
        <div style={{ marginTop: 34 }}><Reveal delay={30}><div style={{ fontFamily: corp.body, fontWeight: 500, fontSize: 42, color: corp.dim }}>For your team. For your people.</div></Reveal></div>
      </AbsoluteFill>
    </CExit>
  );
};

// ── 3. Contents named one by one, then they drop into the sack ──
const items = [
  { img: "cut/atta.png", name: "Atta", at: 3, w: 230 },
  { img: "cut/moong.png", name: "Daal", at: 17, w: 230 },
  { img: "cut/oil.png", name: "Ghee / Oil", at: 35, w: 230 },
  { img: "cut/tea.png", name: "Chai", at: 53, w: 230 },
  { img: "cut/rooh-afza.png", name: "Rooh Afza", at: 71, w: 110 },
  { img: "cut/vermicelli.png", name: "Sewaiyan", at: 98, w: 150 },
];
const slots: [number, number][] = [[200, 470], [540, 400], [880, 470], [200, 800], [540, 760], [880, 800]];
const DROP = 122;
const Contents: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const sackX = 540, sackTop = 1060, mouthY = sackTop + 40;
  const squash = items.reduce((s, _, i) => {
    const land = DROP + i * 5 + 16;
    return s + interpolate(frame, [land, land + 4, land + 12], [0, 1, 0], clamp);
  }, 0);
  const after = useIn(DROP + 40, 24);
  return (
    <CExit length={T.bulk - T.items}>
      <CorpBg />
      <Stars opacity={0.35} />
      <AbsoluteFill style={{ padding: `0 ${corp.pad}px`, top: 150 }}>
        <Kicker delay={0}>What's inside</Kicker>
      </AbsoluteFill>
      {items.map((it, i) => {
        const pin = spring({ frame: frame - it.at, fps, config: { damping: 14, stiffness: 140, mass: 0.8 } });
        const drop = interpolate(frame, [DROP + i * 5, DROP + i * 5 + 16], [0, 1], { easing: corp.in, ...clamp });
        const [sx, sy] = slots[i];
        const x = sx + (sackX - sx) * drop, y = sy + (mouthY - sy) * drop;
        const s = pin * (1 - drop * 0.75);
        const label = interpolate(frame, [it.at + 6, it.at + 16], [0, 1], { easing: corp.out, ...clamp }) * (1 - drop);
        return (
          <React.Fragment key={i}>
            <Img src={staticFile(it.img)} style={{ position: "absolute", left: x - it.w / 2, top: y - 150, width: it.w, transform: `scale(${s}) rotate(${(1 - pin) * -20 + drop * 25}deg)`, filter: "drop-shadow(0 24px 30px rgba(0,0,0,0.55))", opacity: drop > 0.97 ? 0 : 1 }} />
            <div style={{ position: "absolute", left: sx - 160, width: 320, top: sy + 140, textAlign: "center", opacity: label, transform: `translateY(${(1 - label) * 16}px)` }}>
              <div style={{ fontFamily: corp.body, fontWeight: 600, fontSize: 24, letterSpacing: "0.22em", color: corp.red }}>{String(i + 1).padStart(2, "0")}</div>
              <div style={{ fontFamily: corp.display, fontWeight: 700, fontSize: 46, color: corp.text, letterSpacing: "-0.02em" }}>{it.name}</div>
            </div>
          </React.Fragment>
        );
      })}
      <Sack w={430} style={{ left: sackX - 215, top: sackTop + 30 * Math.min(squash, 1) * 0.3, transform: `scale(${1 + Math.min(squash, 1) * 0.05}, ${1 - Math.min(squash, 1) * 0.05})`, transformOrigin: "50% 100%" }} />
      <div style={{ position: "absolute", left: corp.pad, right: corp.pad, top: 290, opacity: after, transform: `translateY(${(1 - after) * 30}px)` }}>
        <H size={96}>Poore mahine ka rashan.</H>
        <H size={96} color={corp.red}>Ek bag mein.</H>
      </div>
    </CExit>
  );
};

// ── 4. One sack becomes a wall of sacks; counter to 10,000 ──
const COLS = 6, ROWS = 9;
const Bulk: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const zoom = interpolate(frame, [0, 60], [3.2, 1], { easing: corp.inOut, ...clamp });
  const count = interpolate(frame, [52, 92], [100, 10000], { easing: corp.out, ...clamp });
  const w = 150, gx = 180, gy = 205;
  return (
    <CExit length={T.ontime - T.bulk}>
      <CorpBg />
      <AbsoluteFill style={{ transform: `scale(${zoom})`, transformOrigin: "540px 700px" }}>
        {Array.from({ length: COLS * ROWS }).map((_, i) => {
          const c = i % COLS, r = Math.floor(i / COLS);
          const dist = Math.hypot(c - 2.5, r - 3.4);
          const p = i === 20 ? 1 : spring({ frame: frame - 8 - dist * 5, fps, config: { damping: 15, stiffness: 120 } });
          return <Sack key={i} w={w} style={{ left: 540 - (COLS * gx) / 2 + c * gx + (gx - w) / 2 + (r % 2) * 18, top: -40 + r * gy, transform: `scale(${p})`, opacity: p }} />;
        })}
      </AbsoluteFill>
      <AbsoluteFill style={{ background: `linear-gradient(180deg, transparent 38%, ${corp.bg}ee 62%, ${corp.bg} 100%)` }} />
      <AbsoluteFill style={{ padding: `0 ${corp.pad}px`, top: 1240 }}>
        <Reveal delay={4}><H size={88}>Aapki list.</H></Reveal>
        <Reveal delay={22}><H size={88} color={corp.dim}>Aapki branding.</H></Reveal>
        <div style={{ marginTop: 46 }}><Rule delay={44} color={corp.red} width={220} /></div>
        <div style={{ marginTop: 30, display: "flex", alignItems: "baseline", gap: 24, opacity: useIn(48, 14) }}>
          <H size={150} color={corp.red}>{Math.round(count / 100) * 100 >= 10000 ? "10,000" : Math.round(count).toLocaleString("en-US")}</H>
          <div style={{ fontFamily: corp.body, fontWeight: 600, fontSize: 40, letterSpacing: "0.18em", color: corp.dim, textTransform: "uppercase" }}>bags</div>
        </div>
      </AbsoluteFill>
    </CExit>
  );
};

// ── 5. On time ──
const OnTime: React.FC = () => (
  <CExit length={T.outro - T.ontime}>
    <CorpBg />
    <Stars opacity={0.3} />
    <AbsoluteFill style={{ padding: `0 ${corp.pad}px`, justifyContent: "center" }}>
      {[{ icon: "check" as const, a: "Waqt par", b: "packing.", d: 0 }, { icon: "truck" as const, a: "Waqt par", b: "delivery.", d: 34 }].map((r) => (
        <div key={r.b} style={{ marginBottom: 70 }}>
          <Rule delay={r.d} />
          <div style={{ display: "flex", alignItems: "center", gap: 46, paddingTop: 46 }}>
            <LineIcon name={r.icon} size={150} delay={r.d + 2} color={corp.red} />
            <div>
              <Reveal delay={r.d + 4}><H size={92} color={corp.dim}>{r.a}</H></Reveal>
              <Reveal delay={r.d + 9}><H size={92}>{r.b}</H></Reveal>
            </div>
          </div>
        </div>
      ))}
    </AbsoluteFill>
  </CExit>
);

// ── 6. End card ──
const Outro: React.FC = () => {
  const frame = useCurrentFrame();
  const bag = useIn(30, 30);
  return (
    <AbsoluteFill>
      <CorpBg />
      <Stars opacity={0.4} />
      <Crescent size={120} delay={6} style={{ position: "absolute", right: 110, top: 150 }} />
      <CorpOutro line1="Ramadan hampers for teams & trusts." line2="Early booking open." rows={[
        { k: "WhatsApp", v: "0339 2639315" },
        { k: "Email", v: "sales@zidane.com.pk" },
        { k: "Web", v: "zidane.com.pk" },
      ]} />
      <Sack w={200} style={{ right: 96, top: 270 + Math.sin(frame / 20) * 6, opacity: bag, transform: `translateY(${(1 - bag) * 40}px) rotate(6deg)` }} />
    </AbsoluteFill>
  );
};

export const RamadanHamper: React.FC = () => {
  const { durationInFrames } = useVideoConfig();
  const duck = (f: number) => interpolate(f, [0, 12, VO_AT + 4, T.end - 140, T.end - 110, durationInFrames - 30, durationInFrames], [0, 0.55, 0.2, 0.2, 0.42, 0.42, 0], clamp);
  return (
    <AbsoluteFill style={{ background: corp.bg }}>
      <Sequence durationInFrames={T.bag}><Hook /></Sequence>
      <Sequence from={T.bag} durationInFrames={T.items - T.bag}><BagReveal /></Sequence>
      <Sequence from={T.items} durationInFrames={T.bulk - T.items}><Contents /></Sequence>
      <Sequence from={T.bulk} durationInFrames={T.ontime - T.bulk}><Bulk /></Sequence>
      <Sequence from={T.ontime} durationInFrames={T.outro - T.ontime}><OnTime /></Sequence>
      <Sequence from={T.outro}><Outro /></Sequence>
      <Audio src={staticFile("sfx/ramadan-oud.mp3")} endAt={durationInFrames} volume={duck} />
      <Sequence from={VO_AT}><Audio src={staticFile("vo/ramadan-hamper-vo.mp3")} volume={1} /></Sequence>
      {[T.bag, T.items, T.bulk, T.ontime, T.outro].map((f) => <Sequence key={f} from={f - 4} durationInFrames={24}><Audio src={staticFile("sfx/whoosh.wav")} volume={0.18} /></Sequence>)}
      {items.map((it, i) => <Sequence key={i} from={T.items + it.at + 2} durationInFrames={14}><Audio src={staticFile("sfx/pop.wav")} volume={0.22} /></Sequence>)}
      <Sequence from={T.items + DROP + 16} durationInFrames={40}><Audio src={staticFile("sfx/grains.wav")} volume={0.25} /></Sequence>
    </AbsoluteFill>
  );
};

export const RamadanCompositions: React.FC = () => (
  <Composition id="RamadanHamper" component={RamadanHamper} durationInFrames={T.end} fps={FPS} width={1080} height={1920} />
);

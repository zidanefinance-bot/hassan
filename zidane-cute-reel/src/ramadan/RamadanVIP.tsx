// VIP Ramadan Hamper reel (30s): soft, emotional, the real VIP hamper photo (zidane.com.pk cut-out) as the hero.
// Corporate kit look (charcoal, Zidane red, Sora / Inter, Fraunces italic) with Ramadan details: girih star lattice,
// drifting light dust, lanterns, crescent. The camera visits each item as the voice-over names it.
import React from "react";
import { AbsoluteFill, Audio, Composition, Img, interpolate, random, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import "../Fonts";
import { CExit, CorpBg, CorpOutro, H, Kicker, LineIcon, Reveal, Rule, corp, useIn } from "../corporate/kit";
import { Crescent, Lantern, Stars } from "./RamadanHamper";

const clamp = corp.clamp;
const FPS = 30;
const VO_AT = 12;
const SERIF = "Fraunces";
const PHOTO = "photo/vip-hamper.png"; // 1280 × 853, transparent background
const PW = 1280, PH = 853;
const T = { hook: 0, reveal: 126, items: 291, bulk: 477, ontime: 591, outro: 660, end: 900 };

// Eight-point star lattice, very faint, slowly breathing
const Lattice: React.FC<{ opacity?: number }> = ({ opacity = 1 }) => {
  const frame = useCurrentFrame();
  const star = "M60 6 L74 46 L114 60 L74 74 L60 114 L46 74 L6 60 L46 46 Z M60 22 L87 33 L98 60 L87 87 L60 98 L33 87 L22 60 L33 33 Z";
  return (
    <AbsoluteFill style={{ opacity, transform: `scale(${1.05 + Math.sin(frame / 90) * 0.02}) rotate(${frame * 0.01}deg)` }}>
      <svg width="100%" height="100%">
        <defs>
          <pattern id="girih" width="120" height="120" patternUnits="userSpaceOnUse">
            <path d={star} fill="none" stroke="rgba(244,241,236,0.07)" strokeWidth="1.2" />
            <circle cx="0" cy="0" r="3" fill="rgba(215,38,46,0.25)" /><circle cx="120" cy="0" r="3" fill="rgba(215,38,46,0.25)" />
            <circle cx="0" cy="120" r="3" fill="rgba(215,38,46,0.25)" /><circle cx="120" cy="120" r="3" fill="rgba(215,38,46,0.25)" />
          </pattern>
          <radialGradient id="fade" cx="50%" cy="45%" r="60%"><stop offset="0%" stopColor="white" stopOpacity="1" /><stop offset="100%" stopColor="white" stopOpacity="0" /></radialGradient>
          <mask id="m"><rect width="100%" height="100%" fill="url(#fade)" /></mask>
        </defs>
        <rect width="100%" height="100%" fill="url(#girih)" mask="url(#m)" />
      </svg>
    </AbsoluteFill>
  );
};

// Soft light dust drifting upwards
const Dust: React.FC<{ n?: number }> = ({ n = 40 }) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill>
      {Array.from({ length: n }).map((_, i) => {
        const s = 3 + random(`ds${i}`) * 7, speed = 0.4 + random(`dv${i}`) * 0.9;
        const y = (random(`dy${i}`) * 2100 - frame * speed) % 2100;
        const x = random(`dx${i}`) * 1080 + Math.sin(frame / 40 + i) * 20;
        return <div key={i} style={{ position: "absolute", left: x, top: y < 0 ? y + 2100 : y, width: s, height: s, borderRadius: "50%", background: i % 5 ? "#FFF6EA" : corp.red, opacity: 0.25 + random(`do${i}`) * 0.35, filter: `blur(${s / 3}px)` }} />;
      })}
    </AbsoluteFill>
  );
};

const Soft: React.FC<{ children: React.ReactNode; size?: number; color?: string; weight?: number }> = ({ children, size = 120, color = corp.text, weight = 400 }) => (
  <div style={{ fontFamily: SERIF, fontStyle: "italic", fontWeight: weight, fontSize: size, lineHeight: 1.06, letterSpacing: "-0.02em", color }}>{children}</div>
);

// The hamper photo, framed by a camera centre (cx, cy in photo pixels) and zoom
const Hamper: React.FC<{ cx: number; cy: number; z: number; vw: number; vh: number; top: number; sweepAt?: number; opacity?: number }> = ({ cx, cy, z, vw, vh, top, sweepAt, opacity = 1 }) => {
  const frame = useCurrentFrame();
  const base = vw / PW, k = base * z;
  const sw = sweepAt === undefined ? -1 : interpolate(frame, [sweepAt, sweepAt + 34], [-0.5, 1.5], { easing: corp.inOut, ...clamp });
  const mask = { WebkitMaskImage: `url(${staticFile(PHOTO)})`, WebkitMaskSize: "100% 100%", maskImage: `url(${staticFile(PHOTO)})`, maskSize: "100% 100%" } as React.CSSProperties;
  return (
    <div style={{ position: "absolute", left: (1080 - vw) / 2, top, width: vw, height: vh, overflow: "hidden", opacity,
      WebkitMaskImage: "linear-gradient(180deg, transparent 0%, black 9%, black 91%, transparent 100%), linear-gradient(90deg, transparent 0%, black 7%, black 93%, transparent 100%)", WebkitMaskComposite: "source-in", maskImage: "linear-gradient(180deg, transparent 0%, black 9%, black 91%, transparent 100%), linear-gradient(90deg, transparent 0%, black 7%, black 93%, transparent 100%)", maskComposite: "intersect" }}>
      <div style={{ position: "absolute", width: PW, height: PH, left: vw / 2 - cx * k, top: vh / 2 - cy * k, transform: `scale(${k})`, transformOrigin: "0 0" }}>
        <Img src={staticFile(PHOTO)} style={{ width: PW, height: PH, filter: "drop-shadow(0 50px 60px rgba(0,0,0,0.7)) saturate(1.05)" }} />
        {sweepAt !== undefined && <div style={{ position: "absolute", inset: 0, ...mask, background: `linear-gradient(110deg, transparent ${(sw - 0.15) * 100}%, rgba(255,250,240,0.5) ${sw * 100}%, transparent ${(sw + 0.15) * 100}%)`, mixBlendMode: "screen" }} />}
      </div>
    </div>
  );
};

const Glow: React.FC<{ top: number; o: number }> = ({ top, o }) => (
  <div style={{ position: "absolute", left: -60, top, width: 1200, height: 1000, borderRadius: "50%", background: `radial-gradient(ellipse, ${corp.red}44, rgba(255,240,220,0.06) 45%, transparent 68%)`, opacity: o, filter: "blur(40px)" }} />
);

// ── 1. Night of Ramadan ──
const Hook: React.FC = () => (
  <CExit length={T.reveal - T.hook}>
    <CorpBg /><Lattice opacity={0.8} /><Stars n={40} /><Dust n={24} />
    <Lantern x={200} drop={300} delay={4} scale={0.9} />
    <Lantern x={880} drop={420} delay={12} />
    <AbsoluteFill style={{ alignItems: "center", top: 620 }}><Crescent size={280} delay={8} /></AbsoluteFill>
    <AbsoluteFill style={{ padding: `0 ${corp.pad}px`, top: 1080 }}>
      <Kicker delay={20}>Ramadan 2027</Kicker>
      <div style={{ marginTop: 40 }}>
        <Reveal delay={6}><Soft size={134}>Ramadan</Soft></Reveal>
        <Reveal delay={14}><Soft size={134} color={corp.red} weight={600}>Kareem.</Soft></Reveal>
      </div>
      <div style={{ marginTop: 40 }}><Reveal delay={38}><div style={{ fontFamily: corp.body, fontWeight: 500, fontSize: 44, color: corp.dim }}>Rehmaton aur barkaton ka mahina.</div></Reveal></div>
    </AbsoluteFill>
  </CExit>
);

// ── 2. The hamper rises out of the dark ──
const RevealScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame: frame - 6, fps, config: { damping: 22, stiffness: 50, mass: 1.2 } });
  const light = useIn(0, 50);
  return (
    <CExit length={T.items - T.reveal}>
      <CorpBg /><Lattice opacity={0.6} /><Stars n={24} opacity={0.5} /><Glow top={260} o={light} /><Dust n={30} />
      <Crescent size={120} delay={0} style={{ position: "absolute", right: 110, top: 150 }} />
      <Hamper cx={640} cy={430} z={1 + (1 - p) * 0.15 + frame * 0.0006} vw={1040} vh={760} top={340 + (1 - p) * 220} sweepAt={70} opacity={p} />
      <AbsoluteFill style={{ padding: `0 ${corp.pad}px`, top: 1230 }}>
        <Reveal delay={20}><div style={{ fontFamily: corp.body, fontWeight: 500, fontSize: 46, color: corp.dim }}>Apni team aur apne logon ke liye…</div></Reveal>
        <div style={{ marginTop: 40 }}>
          <Reveal delay={98}><H size={108}>Zidane</H></Reveal>
          <Reveal delay={106}><Soft size={118} color={corp.red} weight={600}>Ramadan Hamper.</Soft></Reveal>
        </div>
      </AbsoluteFill>
    </CExit>
  );
};

// ── 3. The camera visits each item as it is named ──
type Key = { f: number; cx: number; cy: number; z: number };
const keys: Key[] = [
  { f: 0, cx: 640, cy: 430, z: 1 },
  { f: 14, cx: 1150, cy: 660, z: 2.3 },   // atta
  { f: 28, cx: 230, cy: 670, z: 2.2 },    // daal
  { f: 46, cx: 720, cy: 235, z: 2.5 },    // ghee / oil
  { f: 64, cx: 760, cy: 210, z: 2.0 },    // chai… (drifting over)
  { f: 82, cx: 810, cy: 175, z: 2.6 },    // rooh afza
  { f: 108, cx: 345, cy: 205, z: 2.4 },   // sewaiyan
  { f: 140, cx: 640, cy: 430, z: 1 },     // ek bag mein
];
const cam = (frame: number) => {
  let a = keys[0], b = keys[0];
  for (let i = 0; i < keys.length - 1; i++) if (frame >= keys[i].f) { a = keys[i]; b = keys[i + 1]; }
  const t = b === a ? 1 : interpolate(frame, [a.f, b.f], [0, 1], { easing: corp.inOut, ...clamp });
  return { cx: a.cx + (b.cx - a.cx) * t, cy: a.cy + (b.cy - a.cy) * t, z: a.z + (b.z - a.z) * t };
};
const names = [
  { t: "Atta", at: 3 }, { t: "Daal", at: 17 }, { t: "Ghee", at: 35 }, { t: "Chai", at: 53 }, { t: "Rooh Afza", at: 71 }, { t: "Sewaiyan", at: 98 },
];
const Items: React.FC = () => {
  const frame = useCurrentFrame();
  const c = cam(frame);
  const after = useIn(126, 22);
  return (
    <CExit length={T.bulk - T.items}>
      <CorpBg /><Lattice opacity={0.5} /><Dust n={26} />
      <Hamper cx={c.cx} cy={c.cy} z={c.z} vw={1080} vh={900} top={300} />
      <AbsoluteFill style={{ padding: `0 ${corp.pad}px`, top: 140 }}><Kicker delay={0}>Har bag mein</Kicker></AbsoluteFill>
      {names.map((n, i) => {
        const next = names[i + 1]?.at ?? 124;
        const o = interpolate(frame, [n.at, n.at + 8, next, next + 6], [0, 1, 1, 0], clamp);
        return (
          <div key={n.t} style={{ position: "absolute", left: corp.pad, top: 1290, opacity: o, transform: `translateY(${(1 - Math.min(1, (frame - n.at) / 8)) * 30}px)` }}>
            <div style={{ fontFamily: corp.body, fontWeight: 600, fontSize: 28, letterSpacing: "0.22em", color: corp.red }}>{String(i + 1).padStart(2, "0")} / 06</div>
            <H size={124}>{n.t}</H>
          </div>
        );
      })}
      <div style={{ position: "absolute", left: corp.pad, right: corp.pad, top: 1270, opacity: after, transform: `translateY(${(1 - after) * 30}px)` }}>
        <H size={92}>Poore mahine ka rashan.</H>
        <Soft size={104} color={corp.red} weight={600}>Ek bag mein.</Soft>
      </div>
    </CExit>
  );
};

// ── 4. Your list, your branding: 100 or 10,000 ──
const Bulk: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const count = interpolate(frame, [62, 96], [100, 10000], { easing: corp.out, ...clamp });
  const rows = [{ y: 250, w: 300, n: 4, o: 0.35 }, { y: 470, w: 380, n: 3, o: 0.6 }, { y: 720, w: 560, n: 2, o: 1 }];
  return (
    <CExit length={T.ontime - T.bulk}>
      <CorpBg /><Lattice opacity={0.5} /><Dust n={20} />
      {rows.map((r, ri) => Array.from({ length: r.n }).map((_, k) => {
        const p = spring({ frame: frame - 4 - ri * 8 - k * 3, fps, config: { damping: 18, stiffness: 90 } });
        const gap = 1080 / r.n;
        return <div key={`${ri}${k}`} style={{ position: "absolute", left: gap * k + gap / 2 - r.w / 2, top: r.y + (1 - p) * 80, width: r.w, opacity: p * r.o }}>
          <Img src={staticFile(PHOTO)} style={{ width: "100%", filter: `drop-shadow(0 20px 30px rgba(0,0,0,0.6)) ${ri < 2 ? "brightness(0.75)" : ""}` }} />
        </div>;
      }))}
      <AbsoluteFill style={{ background: `linear-gradient(180deg, transparent 52%, ${corp.bg}f0 68%, ${corp.bg} 100%)` }} />
      <AbsoluteFill style={{ padding: `0 ${corp.pad}px`, top: 1290 }}>
        <Reveal delay={2}><H size={86}>Aapki list.</H></Reveal>
        <Reveal delay={22}><H size={86} color={corp.dim}>Aapki branding.</H></Reveal>
        <div style={{ marginTop: 40, display: "flex", alignItems: "baseline", gap: 24, opacity: useIn(56, 14) }}>
          <H size={140} color={corp.red}>{count >= 9990 ? "10,000" : (Math.round(count / 10) * 10).toLocaleString("en-US")}</H>
          <div style={{ fontFamily: corp.body, fontWeight: 600, fontSize: 38, letterSpacing: "0.18em", color: corp.dim, textTransform: "uppercase" }}>bags</div>
        </div>
      </AbsoluteFill>
    </CExit>
  );
};

// ── 5. On time ──
const OnTime: React.FC = () => (
  <CExit length={T.outro - T.ontime}>
    <CorpBg /><Lattice opacity={0.45} /><Dust n={18} />
    <AbsoluteFill style={{ padding: `0 ${corp.pad}px`, justifyContent: "center" }}>
      {[{ icon: "check" as const, b: "packing.", d: 0 }, { icon: "truck" as const, b: "delivery.", d: 32 }].map((r) => (
        <div key={r.b} style={{ marginBottom: 70 }}>
          <Rule delay={r.d} />
          <div style={{ display: "flex", alignItems: "center", gap: 46, paddingTop: 46 }}>
            <LineIcon name={r.icon} size={150} delay={r.d + 2} color={corp.red} />
            <div>
              <Reveal delay={r.d + 4}><H size={90} color={corp.dim}>Waqt par</H></Reveal>
              <Reveal delay={r.d + 9}><H size={90}>{r.b}</H></Reveal>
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
  const end = useIn(170, 30);
  return (
    <AbsoluteFill>
      <CorpBg /><Lattice opacity={0.5} /><Stars n={26} opacity={0.45} /><Dust n={20} />
      <Crescent size={110} delay={4} style={{ position: "absolute", right: 110, top: 160 }} />
      <CorpOutro line1="Ramadan hampers for teams & trusts." line2="Early booking open." rows={[
        { k: "WhatsApp", v: "0339 2639315" },
        { k: "Email", v: "sales@zidane.com.pk" },
        { k: "Web", v: "zidane.com.pk" },
      ]} />
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 170, textAlign: "center", opacity: end, transform: `translateY(${(1 - end) * 20}px)` }}>
        <Soft size={72} color={corp.text}>Ramadan Mubarak</Soft>
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 6, background: corp.red, transform: `scaleX(${interpolate(frame, [0, 60], [0, 1], { easing: corp.out, ...clamp })})` }} />
    </AbsoluteFill>
  );
};

export const MUSIC_FILE = "sfx/ramadan-oud.mp3"; // swap for a naat/humming bed when ElevenLabs credits are back
export const RamadanVIP: React.FC = () => {
  const { durationInFrames } = useVideoConfig();
  const bed = (f: number) => interpolate(f, [0, 10, VO_AT + 6, 650, 690, durationInFrames - 40, durationInFrames], [0, 0.6, 0.26, 0.26, 0.5, 0.5, 0], clamp);
  return (
    <AbsoluteFill style={{ background: corp.bg }}>
      <Sequence durationInFrames={T.reveal}><Hook /></Sequence>
      <Sequence from={T.reveal} durationInFrames={T.items - T.reveal}><RevealScene /></Sequence>
      <Sequence from={T.items} durationInFrames={T.bulk - T.items}><Items /></Sequence>
      <Sequence from={T.bulk} durationInFrames={T.ontime - T.bulk}><Bulk /></Sequence>
      <Sequence from={T.ontime} durationInFrames={T.outro - T.ontime}><OnTime /></Sequence>
      <Sequence from={T.outro}><Outro /></Sequence>
      <Audio src={staticFile(MUSIC_FILE)} endAt={durationInFrames} volume={bed} />
      <Sequence from={VO_AT}><Audio src={staticFile("vo/ramadan-hamper-vo.mp3")} volume={1} /></Sequence>
      {[T.reveal, T.items, T.bulk, T.ontime, T.outro].map((f) => <Sequence key={f} from={f - 6} durationInFrames={26}><Audio src={staticFile("sfx/whoosh.wav")} volume={0.1} /></Sequence>)}
    </AbsoluteFill>
  );
};

export const RamadanVIPCompositions: React.FC = () => (
  <Composition id="RamadanVIP" component={RamadanVIP} durationInFrames={T.end} fps={FPS} width={1080} height={1920} />
);

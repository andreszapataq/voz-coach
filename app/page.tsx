"use client";

import { useState, useRef, useEffect, useCallback } from "react";

type Mode = "projection" | "tone" | "confidence" | "freeflow";
type Tab = "practice" | "daily" | "progress";

type Session = {
  ts: number;
  mode: Mode;
  duration: number;
  avgVol: number;
  avgPitch: number;
  stability: number;
  depth: number;
};

const PROMPTS: Record<Mode, string[]> = {
  projection: [
    "Hoy decidí hablar con peso. No para imponerme, sino para que cada palabra llegue donde tiene que llegar.",
    "Mi voz es una herramienta, y como toda herramienta, mejora con uso consciente y paciencia.",
    "Cuando proyecto desde el diafragma, el sonido viaja sin esfuerzo y la garganta queda libre.",
  ],
  tone: [
    "El silencio antes de la frase importante vale más que cualquier énfasis. Espera. Respira. Habla.",
    "Una voz cálida no es suave: es intencional. Sabe cuándo bajar y cuándo levantar la energía.",
    "Hablar bonito no es decorar las palabras, es elegir las que pesan y dejar que respiren.",
  ],
  confidence: [
    "Lo que voy a decirte cambia cómo vas a ver esto. Escucha bien, porque solo lo voy a decir una vez.",
    "Antes de empezar, necesito que entiendas algo: esto no es lo que parece. Hay tres cosas que nadie te ha contado.",
    "He visto este patrón muchas veces. Y siempre termina igual, salvo cuando alguien hace lo que voy a explicarte ahora.",
  ],
  freeflow: [
    "Habla libremente sobre cualquier tema durante 30-60 segundos. Cuéntame tu día, una idea, lo que sea.",
    "Describe en voz alta el último proyecto que te emocionó. Por qué te importa, qué lo hace especial.",
    "Imagina que le explicas a alguien algo que dominas. Habla con la calma de quien sabe.",
  ],
};

const EXERCISES = [
  { id: "breath", title: "Respiración 4-4-8", desc: "Inhala 4s, retén 4s, exhala 8s con sonido ssss. 5 ciclos.", mins: 2 },
  { id: "hum", title: "Humming descendente", desc: "Mmmm desde tu nota más alta cómoda hasta la más baja. 6 veces.", mins: 2 },
  { id: "lipt", title: "Vibración de labios", desc: "Brrrr sostenido subiendo y bajando de tono. 30s x 2.", mins: 1 },
  { id: "res", title: "Resonancia en pecho", desc: "Pon la mano en el pecho. Di 'voy a hablar con peso' buscando vibración. 5 veces.", mins: 2 },
  { id: "art", title: "Articulación", desc: "Trabalenguas: 'Tres tristes tigres tragaban trigo en un trigal'. Lento, claro, 3 veces.", mins: 1 },
  { id: "proj", title: "Proyección con texto", desc: "Lee un párrafo imaginando que hablas a alguien al fondo de un salón. Sin gritar.", mins: 2 },
];

const MODE_LABELS: Record<Mode, string> = {
  projection: "Proyección y peso",
  tone: "Tono agradable",
  confidence: "Confianza y expectativa",
  freeflow: "Habla libre",
};

function autoCorrelate(buf: Float32Array, sampleRate: number): number {
  const SIZE = buf.length;
  let rms = 0;
  for (let i = 0; i < SIZE; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / SIZE);
  if (rms < 0.01) return -1;
  let r1 = 0;
  let r2 = SIZE - 1;
  const thres = 0.2;
  for (let i = 0; i < SIZE / 2; i++) if (Math.abs(buf[i]) < thres) { r1 = i; break; }
  for (let i = 1; i < SIZE / 2; i++) if (Math.abs(buf[SIZE - i]) < thres) { r2 = SIZE - i; break; }
  const trimmed = buf.slice(r1, r2);
  const c = new Array(trimmed.length).fill(0);
  for (let i = 0; i < trimmed.length; i++)
    for (let j = 0; j < trimmed.length - i; j++)
      c[i] = c[i] + trimmed[j] * trimmed[j + i];
  let d = 0;
  while (c[d] > c[d + 1]) d++;
  let maxval = -1;
  let maxpos = -1;
  for (let i = d; i < trimmed.length; i++) {
    if (c[i] > maxval) { maxval = c[i]; maxpos = i; }
  }
  if (maxpos < 1) return -1;
  return sampleRate / maxpos;
}

export default function Home() {
  const [tab, setTab] = useState<Tab>("practice");
  const [mode, setMode] = useState<Mode>("projection");
  const [prompt, setPrompt] = useState(PROMPTS.projection[0]);
  const [recording, setRecording] = useState(false);
  const [status, setStatus] = useState("Listo para empezar");
  const [liveVol, setLiveVol] = useState(0);
  const [vol, setVol] = useState<number | null>(null);
  const [pitch, setPitch] = useState<number | null>(null);
  const [stability, setStability] = useState<number | null>(null);
  const [depth, setDepth] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    try { return localStorage.getItem("vc-last-feedback") || ""; } catch { return ""; }
  });
  const [feedbackLoading, setFeedbackLoading] = useState(false);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [doneToday, setDoneToday] = useState<string[]>([]);
  const [coachMsg, setCoachMsg] = useState("");
  const [coachLoading, setCoachLoading] = useState(false);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const metricsRef = useRef({ volSamples: [] as number[], pitchSamples: [] as number[], depthSamples: [] as number[], startTime: 0 });

  useEffect(() => {
    const arr = PROMPTS[mode];
    setPrompt(arr[Math.floor(Math.random() * arr.length)]);
  }, [mode]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem("vc-sessions");
      if (raw) setSessions(JSON.parse(raw));
      const today = new Date().toDateString();
      const rawDay = localStorage.getItem("vc-daily-" + today);
      if (rawDay) setDoneToday(JSON.parse(rawDay));
    } catch (e) {}
  }, []);

  const saveSession = useCallback((s: Session) => {
    setSessions((prev) => {
      const next = [s, ...prev].slice(0, 100);
      try { localStorage.setItem("vc-sessions", JSON.stringify(next)); } catch (e) {}
      return next;
    });
  }, []);

  const toggleExercise = useCallback((id: string) => {
    setDoneToday((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      const today = new Date().toDateString();
      try { localStorage.setItem("vc-daily-" + today, JSON.stringify(next)); } catch (e) {}
      return next;
    });
  }, []);

  const stopRecording = useCallback(async () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
    if (audioCtxRef.current) {
      try { await audioCtxRef.current.close(); } catch (e) {}
    }
    setRecording(false);

    const m = metricsRef.current;
    const duration = Math.round((Date.now() - m.startTime) / 1000);
    if (duration < 2 || m.volSamples.length < 10) {
      setStatus("Sesión muy corta. Habla al menos 5 segundos.");
      return;
    }

    const avgVol = Math.round(m.volSamples.reduce((a, b) => a + b, 0) / m.volSamples.length);
    const avgPitch = m.pitchSamples.length ? Math.round(m.pitchSamples.reduce((a, b) => a + b, 0) / m.pitchSamples.length) : 0;
    const meanP = avgPitch;
    const variance = m.pitchSamples.length ? m.pitchSamples.reduce((a, b) => a + (b - meanP) * (b - meanP), 0) / m.pitchSamples.length : 0;
    const cv = meanP ? Math.sqrt(variance) / meanP : 0;
    const stab = Math.max(0, Math.min(100, Math.round((1 - cv * 4) * 100)));
    const dpth = m.depthSamples.length ? Math.round((m.depthSamples.reduce((a, b) => a + b, 0) / m.depthSamples.length) * 100) : 0;

    setVol(avgVol);
    setPitch(avgPitch);
    setStability(stab);
    setDepth(dpth);

    const session: Session = {
      ts: Date.now(),
      mode,
      duration,
      avgVol,
      avgPitch,
      stability: stab,
      depth: dpth,
    };
    saveSession(session);
    setStatus(`Sesión guardada — ${duration}s`);
    requestFeedback(session);
  }, [mode, saveSession]);

  const startRecording = useCallback(async () => {
    setFeedback("");
    try { localStorage.removeItem("vc-last-feedback"); } catch {}
    setStatus("Solicitando micrófono…");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
    } catch (err: any) {
      setStatus("No se pudo acceder al micrófono: " + (err?.message || err?.name || "error"));
      return;
    }

    const Ctx: typeof AudioContext = (window.AudioContext || (window as any).webkitAudioContext);
    const audioCtx = new Ctx();
    if (audioCtx.state === "suspended") {
      try { await audioCtx.resume(); } catch (e) {}
    }
    const source = audioCtx.createMediaStreamSource(stream);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 2048;
    source.connect(analyser);

    streamRef.current = stream;
    audioCtxRef.current = audioCtx;
    analyserRef.current = analyser;
    metricsRef.current = { volSamples: [], pitchSamples: [], depthSamples: [], startTime: Date.now() };
    setRecording(true);
    setStatus("Grabando — habla con naturalidad");

    const buf = new Float32Array(analyser.fftSize);
    const fftBuf = new Uint8Array(analyser.frequencyBinCount);

    const loop = () => {
      if (!analyserRef.current) return;
      analyserRef.current.getFloatTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
      const rms = Math.sqrt(sum / buf.length);
      const db = 20 * Math.log10(Math.max(rms, 0.0001));
      const volPct = Math.max(0, Math.min(100, Math.round((db + 60) * 1.7)));
      setLiveVol(volPct);

      const p = autoCorrelate(buf, audioCtx.sampleRate);
      if (rms > 0.015 && p > 60 && p < 500) {
        metricsRef.current.pitchSamples.push(p);
        analyserRef.current.getByteFrequencyData(fftBuf);
        const nyquist = audioCtx.sampleRate / 2;
        let lowEnergy = 0;
        let totalEnergy = 0;
        for (let i = 0; i < fftBuf.length; i++) {
          const freq = (i * nyquist) / fftBuf.length;
          totalEnergy += fftBuf[i];
          if (freq < 500) lowEnergy += fftBuf[i];
        }
        const dpth = totalEnergy > 0 ? lowEnergy / totalEnergy : 0;
        metricsRef.current.depthSamples.push(dpth);
        setPitch(Math.round(p));
      }
      if (rms > 0.01) metricsRef.current.volSamples.push(volPct);

      rafRef.current = requestAnimationFrame(loop);
    };
    loop();
  }, []);

  const requestFeedback = useCallback(async (session: Session) => {
    setFeedbackLoading(true);
    setFeedback("");
    try {
      const res = await fetch("/api/coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "session", session }),
      });
      const data = await res.json();
      const text = data.error ? "Error: " + data.error : (data.text || "Sin respuesta");
      setFeedback(text);
      try { localStorage.setItem("vc-last-feedback", text); } catch {}
    } catch (e: any) {
      setFeedback("Error de conexión: " + (e?.message || "desconocido"));
    } finally {
      setFeedbackLoading(false);
    }
  }, []);

  const requestCoaching = useCallback(async () => {
    setCoachLoading(true);
    setCoachMsg("");
    try {
      const recent = sessions.slice(0, 10);
      const res = await fetch("/api/coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "daily", sessions: recent }),
      });
      const data = await res.json();
      setCoachMsg(data.text || data.error || "Sin respuesta");
    } catch (e: any) {
      setCoachMsg("Error: " + (e?.message || "desconocido"));
    } finally {
      setCoachLoading(false);
    }
  }, [sessions]);

  const requestProgressAnalysis = useCallback(async () => {
    setCoachLoading(true);
    setCoachMsg("");
    try {
      const res = await fetch("/api/coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "progress", sessions: sessions.slice(0, 20) }),
      });
      const data = await res.json();
      setCoachMsg(data.text || data.error || "Sin respuesta");
    } catch (e: any) {
      setCoachMsg("Error: " + (e?.message || "desconocido"));
    } finally {
      setCoachLoading(false);
    }
  }, [sessions]);

  const newPrompt = () => {
    const arr = PROMPTS[mode];
    setPrompt(arr[Math.floor(Math.random() * arr.length)]);
  };

  const days = new Set(sessions.map((s) => new Date(s.ts).toDateString()));
  let streak = 0;
  const d = new Date();
  while (days.has(d.toDateString())) {
    streak++;
    d.setDate(d.getDate() - 1);
  }

  const liveBarColor = liveVol < 25 ? "bg-warn" : liveVol < 65 ? "bg-good" : "bg-ink";
  const liveLabel = liveVol < 25 ? "muy bajo" : liveVol < 65 ? "buena proyección" : "fuerte";

  return (
    <main className="min-h-screen max-w-md mx-auto px-4 py-6 pb-20">
      <header className="mb-6">
        <h1 className="text-2xl font-medium tracking-tight">Voz Coach</h1>
        <p className="text-sm text-muted mt-1">Entrenador de voz personal</p>
      </header>

      <nav className="flex border-b border-line mb-5">
        {(["practice", "daily", "progress"] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`flex-1 py-2 text-sm transition ${
              tab === t ? "text-ink border-b-2 border-ink font-medium" : "text-muted"
            }`}
          >
            {t === "practice" ? "Práctica" : t === "daily" ? "Plan diario" : "Progreso"}
          </button>
        ))}
      </nav>

      {tab === "practice" && (
        <section>
          <div className="bg-white border border-line rounded-xl p-4 mb-3">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm text-muted">Modo</span>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as Mode)}
                className="text-sm bg-paper border border-line rounded-md px-2 py-1"
              >
                {(Object.keys(MODE_LABELS) as Mode[]).map((m) => (
                  <option key={m} value={m}>{MODE_LABELS[m]}</option>
                ))}
              </select>
            </div>
            <p className="text-base leading-relaxed bg-paper rounded-lg p-3 min-h-[60px]">{prompt}</p>
            <button onClick={newPrompt} className="text-xs text-muted mt-2 underline">
              Otro texto
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 mb-3">
            <Stat label="Volumen" value={vol} sub="proyección" />
            <Stat label="Tono" value={pitch} sub="Hz" />
            <Stat label="Estabilidad" value={stability} suffix="%" sub="consistencia" />
            <Stat label="Profundidad" value={depth} suffix="%" sub="peso vocal" />
          </div>

          <div className="mb-3">
            <div className="flex justify-between text-xs text-muted mb-1">
              <span>Nivel en vivo</span>
              <span>{recording ? liveLabel : "silencio"}</span>
            </div>
            <div className="h-2 bg-line rounded overflow-hidden">
              <div
                className={`h-full transition-all ${liveBarColor}`}
                style={{ width: `${recording ? liveVol : 0}%` }}
              />
            </div>
          </div>

          <button
            onClick={recording ? stopRecording : startRecording}
            className={`w-full py-4 rounded-xl text-base font-medium transition border ${
              recording
                ? "bg-red-50 border-red-400 text-red-900"
                : "bg-ink text-paper border-ink active:scale-[0.99]"
            }`}
          >
            {recording ? "■ Detener" : "● Empezar grabación"}
          </button>
          <p className="text-xs text-muted text-center mt-2">{status}</p>

          {feedbackLoading && (
            <div className="mt-4 p-3 bg-paper rounded-lg text-sm text-muted">
              Analizando tu sesión…
            </div>
          )}
          {feedback && !feedbackLoading && (
            <div className="mt-4 p-3 bg-blue-50 rounded-lg text-sm leading-relaxed text-blue-900 whitespace-pre-wrap">
              {feedback}
            </div>
          )}
        </section>
      )}

      {tab === "daily" && (
        <section>
          <p className="text-sm text-muted mb-3">Rutina de 10 minutos. Toca para marcar.</p>
          <div className="space-y-2 mb-4">
            {EXERCISES.map((ex) => {
              const done = doneToday.includes(ex.id);
              return (
                <button
                  key={ex.id}
                  onClick={() => toggleExercise(ex.id)}
                  className={`w-full text-left p-3 bg-paper rounded-lg border transition ${
                    done ? "border-good opacity-60" : "border-line"
                  }`}
                >
                  <div className="flex justify-between items-start gap-2">
                    <div className="flex-1">
                      <p className="text-sm font-medium">{ex.title}</p>
                      <p className="text-xs text-muted leading-relaxed mt-0.5">{ex.desc}</p>
                    </div>
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full ${
                        done ? "bg-green-100 text-green-900" : "bg-line text-muted"
                      }`}
                    >
                      {done ? "✓" : `${ex.mins}m`}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
          <button
            onClick={requestCoaching}
            disabled={coachLoading}
            className="w-full py-3 bg-paper border border-line rounded-lg text-sm disabled:opacity-50"
          >
            {coachLoading ? "Pidiendo coaching…" : "Pedir coaching personalizado"}
          </button>
          {coachMsg && (
            <div className="mt-3 p-3 bg-blue-50 rounded-lg text-sm leading-relaxed text-blue-900 whitespace-pre-wrap">
              {coachMsg}
            </div>
          )}
        </section>
      )}

      {tab === "progress" && (
        <section>
          <div className="grid grid-cols-2 gap-2 mb-4">
            <Stat label="Sesiones" value={sessions.length} />
            <Stat label="Racha" value={streak} sub="días seguidos" />
          </div>
          <div className="bg-white border border-line rounded-xl p-4 mb-3">
            <p className="text-sm font-medium mb-2">Últimas sesiones</p>
            {sessions.length === 0 ? (
              <p className="text-xs text-muted">Sin sesiones aún. Graba la primera en Práctica.</p>
            ) : (
              <div className="space-y-2">
                {sessions.slice(0, 8).map((s, i) => {
                  const date = new Date(s.ts).toLocaleDateString("es", { month: "short", day: "numeric" });
                  const time = new Date(s.ts).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });
                  return (
                    <div key={i} className="flex justify-between text-xs py-1.5 border-b border-line last:border-0">
                      <span>{date} {time} · {MODE_LABELS[s.mode].split(" ")[0].toLowerCase()}</span>
                      <span className="text-muted">vol {s.avgVol} · {s.avgPitch}Hz · est {s.stability}%</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          <button
            onClick={requestProgressAnalysis}
            disabled={coachLoading || sessions.length < 2}
            className="w-full py-3 bg-paper border border-line rounded-lg text-sm disabled:opacity-50"
          >
            {coachLoading ? "Analizando…" : "Analizar mi progreso con IA"}
          </button>
          {coachMsg && (
            <div className="mt-3 p-3 bg-blue-50 rounded-lg text-sm leading-relaxed text-blue-900 whitespace-pre-wrap">
              {coachMsg}
            </div>
          )}
        </section>
      )}
    </main>
  );
}

function Stat({
  label,
  value,
  sub,
  suffix,
}: {
  label: string;
  value: number | null;
  sub?: string;
  suffix?: string;
}) {
  return (
    <div className="bg-paper rounded-lg p-3 border border-line">
      <p className="text-[11px] text-muted">{label}</p>
      <p className="text-lg font-medium leading-tight mt-0.5">
        {value === null ? "—" : value}
        {value !== null && suffix ? suffix : ""}
      </p>
      {sub && <p className="text-[11px] text-muted mt-0.5">{sub}</p>}
    </div>
  );
}

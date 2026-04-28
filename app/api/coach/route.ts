import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";

export const runtime = "nodejs";
export const maxDuration = 30;

const MODE_LABELS: Record<string, string> = {
  projection: "proyección y peso",
  tone: "tono agradable",
  confidence: "confianza/expectativa",
  freeflow: "habla libre",
};

type Session = {
  ts: number;
  mode: string;
  duration: number;
  avgVol: number;
  avgPitch: number;
  stability: number;
  depth: number;
};

function buildSessionPrompt(s: Session): string {
  const modeLabel = MODE_LABELS[s.mode] || s.mode;
  return `Eres un coach de voz experto en español. Acabo de hacer una sesión de ${s.duration}s enfocada en ${modeLabel}.

Métricas medidas:
- Volumen promedio: ${s.avgVol}/100 (40-65 es buena proyección sin gritar)
- Tono fundamental: ${s.avgPitch} Hz (varones graves típicos 85-155 Hz, agudos 145-180 Hz)
- Estabilidad: ${s.stability}% (>70% es estable)
- Profundidad/peso vocal: ${s.depth}% energía baja (>55% indica buen peso de pecho)

Da feedback en español, máximo 4 frases breves: 1) qué hice bien, 2) la métrica más débil y qué significa, 3) un ejercicio concreto de 2 minutos para mejorarla, 4) qué probar en la próxima sesión. Tono directo y práctico. No saludes ni te despidas.`;
}

function buildDailyPrompt(sessions: Session[]): string {
  if (sessions.length === 0) {
    return `Eres un coach de voz experto en español. Aún no tengo sesiones grabadas. Dame: 1) un ejercicio concreto de 3 minutos para empezar a entrenar proyección y peso vocal, 2) un tip mental breve para hablar con más autoridad sin sonar agresivo. Máximo 6 frases. No saludes.`;
  }
  const summary = sessions
    .map((s) => `${new Date(s.ts).toLocaleDateString("es")}: ${MODE_LABELS[s.mode]} - vol ${s.avgVol}, pitch ${s.avgPitch}Hz, estab ${s.stability}%, peso ${s.depth}%`)
    .join("\n");
  return `Eres un coach de voz experto en español. Estas son mis últimas sesiones:

${summary}

Dame coaching para hoy: 1) un ejercicio nuevo y específico de 3 minutos, distinto a respiración 4-4-8, humming, vibración de labios, resonancia de pecho, articulación o lectura proyectada, 2) un tip mental breve para hablar con más peso. Máximo 6 frases. Tono directo. No saludes ni te despidas.`;
}

function buildProgressPrompt(sessions: Session[]): string {
  const summary = sessions
    .map((s) => `${new Date(s.ts).toLocaleDateString("es")}: ${MODE_LABELS[s.mode]} - vol ${s.avgVol}, pitch ${s.avgPitch}Hz, estab ${s.stability}%, peso ${s.depth}%`)
    .join("\n");
  return `Eres un coach de voz experto en español. Analiza el progreso vocal con estas métricas:

${summary}

Dime en máximo 6 frases: 1) qué patrón ves a lo largo del tiempo, 2) qué métrica mejoró más, 3) cuál se quedó estancada y por qué, 4) en qué enfocarme las próximas 2 semanas. Sé concreto y directo. No saludes ni te despidas.`;
}

export async function POST(req: NextRequest) {
  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json(
      { error: "Falta OPENAI_API_KEY en variables de entorno" },
      { status: 500 }
    );
  }

  let body: any;
  try {
    body = await req.json();
  } catch (e) {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const { kind, session, sessions } = body;

  let prompt: string;
  if (kind === "session" && session) {
    prompt = buildSessionPrompt(session);
  } else if (kind === "daily") {
    prompt = buildDailyPrompt(sessions || []);
  } else if (kind === "progress" && sessions && sessions.length > 0) {
    prompt = buildProgressPrompt(sessions);
  } else {
    return NextResponse.json({ error: "Tipo de petición inválido" }, { status: 400 });
  }

  try {
    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const response = await client.chat.completions.create({
      model: "gpt-4.1-mini",
      max_tokens: 600,
      messages: [{ role: "user", content: prompt }],
    });

    const text = response.choices[0]?.message?.content ?? "";

    return NextResponse.json({ text });
  } catch (e: any) {
    return NextResponse.json(
      { error: e?.message || "Error llamando a OpenAI API" },
      { status: 500 }
    );
  }
}

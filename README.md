# Voz Coach

App de entrenamiento de voz con análisis en tiempo real (volumen, pitch, estabilidad, peso vocal) y coach IA con Claude Sonnet 4.6.

## Funcionalidades

- Grabación con análisis en vivo desde el navegador
- 4 modos de práctica: proyección, tono, confianza/expectativa, habla libre
- Plan diario de 6 ejercicios con persistencia
- Historial de sesiones y racha de días
- Coach personalizado y análisis de progreso vía Claude API
- PWA instalable en iPhone/Android

## Stack

- Next.js 14 (App Router)
- TypeScript + Tailwind
- Anthropic SDK
- Web Audio API

## Setup local

```bash
npm install
cp .env.example .env.local
# editar .env.local y poner tu ANTHROPIC_API_KEY real
npm run dev
```

Abrir `http://localhost:3000`. Para probar el micrófono en local, usa Chrome o Safari.

## Despliegue en Vercel (5 minutos)

### Opción A: Vercel CLI (la más rápida)

```bash
npm install -g vercel
cd voz-coach
vercel
```

Sigue el wizard. Cuando termine, agrega tu API key:

```bash
vercel env add ANTHROPIC_API_KEY
# pega tu key cuando lo pida, marca "Production", "Preview", "Development"
vercel --prod
```

### Opción B: GitHub + Vercel dashboard

1. Sube el código a un repo de GitHub.
2. Entra a https://vercel.com/new y conecta el repo.
3. En "Environment Variables" agrega `ANTHROPIC_API_KEY` con tu key.
4. Deploy.

## Conseguir tu API key

1. Entra a https://console.anthropic.com
2. Settings → API Keys → Create Key
3. Copia el `sk-ant-...` y úsalo como `ANTHROPIC_API_KEY`

Si aún no tienes créditos, agrega un método de pago. Cada feedback de sesión cuesta menos de un centavo (~600 tokens output con Sonnet 4.6 = $0.009). Estima ~$1-2 USD/mes con uso diario activo.

## Instalar como app en iPhone

1. Abre la URL de Vercel en Safari (debe ser Safari, no Chrome).
2. Toca el botón compartir (cuadrado con flecha arriba).
3. "Añadir a pantalla de inicio".
4. La app queda con su icono y se abre en pantalla completa.

En Android, Chrome muestra automáticamente el banner para instalar.

## Métricas — qué significan

- **Volumen 40-65**: buena proyección sin gritar
- **Pitch (Hz)**: tu fundamental — para autoridad busca tu rango bajo cómodo
- **Estabilidad >70%**: tu tono no tiembla
- **Profundidad >55%**: hay peso de pecho (energía baja en frecuencias <500 Hz)

## Notas técnicas

- El análisis usa autocorrelación para el pitch y FFT para la distribución espectral.
- Las sesiones se guardan en `localStorage` (no hay backend, todo es del cliente).
- El API route en `/api/coach` es la única llamada server-side: recibe métricas y devuelve feedback.
- iOS Safari requiere que el `AudioContext` se cree dentro de un user gesture — el código ya lo hace al tocar el botón de grabar.

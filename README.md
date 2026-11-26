# MathZ Studio

MathZ Studio es un canvas visual para construir modelos matemáticos conectando variables, ecuaciones y visualizaciones 2D/3D. Ahora incluye persistencia en IndexedDB, interfaz adaptativa y accesible, lectura en voz alta, multilingual e un asistente de IA que conoce la página y tu diagrama.

## Características

- Canvas visual basado en nodos y conexiones (`Variable → Ecuación → Gráfica`).
- Variables independientes con nombre, valor numérico y slider; validación de duplicados.
- Ecuaciones editables compatibles con Math.js y teclado matemático por categorías.
- Gráficas 2D reactivas con Recharts (incluye capa de accesibilidad).
- Superficies 3D animadas con Three.js y controles de variables.
- **Persistencia local en IndexedDB (Dexie)**: varios diagramas, conversaciones y preferencias.
- Migración automática desde el antiguo `localStorage` y auto-guardado con debounce.
- Guardado/carga manual, reinicio e importación/exportación de JSON.
- Exportación del canvas como PNG y SVG.
- **Interfaz adaptativa**: se reorganiza según el tamaño de pantalla y el dispositivo (sidebar como drawer, teclado y chat como panel inferior en móvil, controles táctiles de 44 px y `ResizeObserver` para el visor 3D). No cambia la funcionalidad: cambia la forma de presentarla.
- **Accesibilidad**: landmarks, skip-link, `aria-live`, foco atrapado en el chat, `prefers-reduced-motion`, contraste AA y navegación por teclado.
- **Idiomas**: español, inglés, japonés, francés, alemán y portugués; `lang` del documento y formatos numéricos locales.
- **Voz**: botón «Leer toda la página» con ElevenLabs (clave solo en servidor), lectura de respuestas del chat y dictado con Web Speech API.
- **Chat de IA**: Groq responde preguntas sobre MathZ Studio y el diagrama abierto, con streaming y historial guardado.
- Temas oscuro y claro con la misma estructura visual.

## Requisitos

- Node.js 20 o superior (probado con Node 24).
- npm 10 o superior.
- Navegador moderno con WebGL para el modo 3D.
- Claves API opcionales: Groq para el chat y ElevenLabs para la voz.

## Instalación

1. Clona o descarga el repositorio.
2. Instala dependencias:

   ```bash
   npm install
   ```

3. Copia la configuración de ejemplo y rellena las claves que quieras usar:

   ```bash
   cp .env.example .env
   ```

   | Variable | Uso |
   | --- | --- |
   | `PORT` | Puerto del servidor (por defecto `8787`). |
   | `GROQ_API_KEY` | Habilita el chat de IA. |
   | `GROQ_MODEL` | Modelo de Groq (por defecto `llama-3.3-70b-versatile`). |
   | `ELEVENLABS_API_KEY` | Habilita la lectura en voz alta. |
   | `ELEVENLABS_VOICE_ID` | Voz principal. Se usa el modelo multilingüe `eleven_multilingual_v2`. |
   | `ELEVENLABS_VOICE_ID_JA`, `_ES`, `_EN`, ... | Voz opcional por idioma. |

   > Las claves **nunca** se envían al navegador: no usan el prefijo `VITE_` y solo las lee `server/index.mjs`.

## Comandos

| Comando | Descripción |
| --- | --- |
| `npm run dev` | Inicia el servidor de API y Vite a la vez (proxy `/api` → `:8787`). |
| `npm run dev:web` | Solo Vite. |
| `npm run dev:api` | Solo el servidor de API. |
| `npm run build` | Compila TypeScript y genera `dist/`. |
| `npm start` | Sirve `dist/` y la API en el mismo puerto (producción). |
| `npm run preview` | Vista previa de Vite. |
| `npm run lint` | ESLint. |

Flujo de producción:

```bash
npm run build
npm start
```

Abre `http://localhost:8787`.

## Flujo de trabajo

1. Añade una Variable desde el panel lateral y ajusta su valor.
2. Añade una Ecuación y escribe una expresión; conecta la Variable a la Ecuación.
3. Añade una Gráfica y conecta la Ecuación a ella.
4. Alterna entre el diagrama 2D y la superficie 3D desde Ajustes.
5. Usa el botón flotante para abrir el chat y preguntar, por ejemplo, *¿por qué mi gráfica está plana?*
6. Activa el dictado en el chat o la lectura en voz alta de la respuesta.

## Persistencia

La base de datos local usa IndexedDB con tres tablas:

- `diagrams`: `id`, `name`, `nodes`, `edges`, `createdAt`, `updatedAt`.
- `messages`: historial del chat por diagrama.
- `preferences`: tema e idioma.

Al arrancar por primera vez, el antiguo `mathcanvas-diagram-v1` de `localStorage` se importa una sola vez. Los cambios se guardan automáticamente 600 ms después de la última edición; el indicador del sidebar muestra `Guardando… / Guardado / Sin guardar`. El botón Guardar fuerza el mismo proceso, y Cargar recupera el último diagrama legacy si aún existe.

## Voz e idiomas

El selector de idioma está en **Ajustes**. Cambia `document.documentElement.lang`, las etiquetas de la interfaz y el formato de números (`Intl.NumberFormat`). El dictado usa `SpeechRecognition` del navegador (Chrome/Edge recomendados); si no está disponible, se muestra un aviso y se puede seguir escribiendo.

La lectura en voz alta llama a `POST /api/tts`, que solicita audio a ElevenLabs con el modelo multilingüe. Sin clave, el botón muestra un error claro y el resto de la app sigue funcionando.

El botón flotante **Leer toda la página** recorre el DOM con un `TreeWalker`, ignora lo oculto y lee el texto visible en orden (títulos, etiquetas, botones, estados y valores de controles). El texto se divide en fragmentos de 2400 caracteres para no superar el límite del proveedor y se reproducen en secuencia; el mismo botón detiene la lectura en cualquier momento. `useSpeechPlayer` centraliza la cola, el abortado y la limpieza de URLs de audio para el lector global y el chat.

## Chat de IA

El chat envía al servidor el historial, el idioma y un resumen del diagrama actual (variables, ecuaciones, conexiones y gráficas). El servidor añade un prompt de sistema con la documentación de la app y envía la respuesta de Groq en streaming mediante SSE. El historial se guarda en IndexedDB por diagrama.

Endpoints:

| Endpoint | Método | Descripción |
| --- | --- | --- |
| `/api/health` | GET | Indica si `GROQ_API_KEY` y `ELEVENLABS_API_KEY` están configuradas (solo booleanos). |
| `/api/chat` | POST | Stream SSE de la respuesta de Groq. |
| `/api/tts` | POST | Devuelve `audio/mpeg` desde ElevenLabs. |

## Accesibilidad

- `skip-link` al lienzo y landmarks semánticos.
- Botones de icono con `aria-label`, estados con `aria-pressed`/`aria-expanded`.
- Valor de la ecuación, guardado y respuesta del chat anunciados con `aria-live`.
- Diálogo del chat con `role="dialog"`, `aria-modal`, cierre con `Escape` y focus trap.
- Nodos de ReactFlow con `ariaLabel` y gráficas con `accessibilityLayer`.
- Respeta `prefers-reduced-motion` (detiene la rotación 3D y las animaciones).
- Objetivos táctiles mínimos de 44 px y safe-area en móvil.

## Estructura principal

- `src/App.tsx`: orquestación del canvas, nodos, conexiones y preferencias.
- `src/types.ts`: tipos compartidos de nodos, diagramas, mensajes y preferencias.
- `src/data/db.ts`: esquema Dexie y migración desde `localStorage`.
- `src/i18n/`: recursos de los seis idiomas y configuración de i18next.
- `src/components/ChatPanel.tsx`: interfaz del asistente e historial.
- `src/components/VoiceControls.tsx`: lectura ElevenLabs en el chat y dictado del navegador.
- `src/components/PageReader.tsx` y `src/a11y/collectPageText.ts`: lectura de toda la página visible.
- `src/hooks/useSpeechPlayer.ts`: reproducción por fragmentos, detención y limpieza de audio.
- `src/ai/`: contexto de la página, cliente SSE y cliente TTS.
- `server/index.mjs`: API de Groq/ElevenLabs y servidor estático de producción.
- `src/App.css`: estilos, temas, layout responsive y accesibilidad visual.

## Notas

- El modo 3D requiere WebGL. En dispositivos limitados se reduce la resolución de la superficie automáticamente.
- Las exportaciones PNG/SVG representan el canvas visible.
- Si no configures claves API, la app funciona igual: solo se desactivan el chat y la voz, con mensajes explicativos.

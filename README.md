# MathZ Studio

MathZ Studio es un canvas visual para construir modelos matemáticos conectando variables, ecuaciones y visualizaciones. Está pensado para experimentar de forma rápida con funciones, parámetros y superficies 2D/3D sin perder el contexto del diagrama.

## Características

- Canvas visual basado en nodos y conexiones.
- Variables independientes con nombre personalizado, valor numérico y slider.
- Validación para evitar variables duplicadas.
- Flujo controlado: Variable -> Ecuación -> Gráfica.
- Ecuaciones editables con funciones algebraicas, trigonométricas y logarítmicas.
- Teclado matemático por categorías: números, funciones, variables y símbolos.
- Gráficas 2D con actualización reactiva.
- Superficies 3D animadas con Three.js.
- Controles de variables para superficies 3D.
- Persistencia local mediante `localStorage`.
- Guardado, carga, reinicio e importación de diagramas JSON.
- Exportación del canvas como PNG y SVG.
- Minimapa, selección visual de nodos y eliminación con `Delete` o `Backspace`.
- Temas oscuro y claro con la misma estructura visual.

## Requisitos

- Node.js 20 o superior.
- npm 10 o superior.
- Un navegador moderno con soporte para WebGL si se usará el modo 3D.

## Instalación

1. Clona o descarga el repositorio.
2. Abre una terminal en la carpeta del proyecto.
3. Instala las dependencias con `npm install`.
4. Inicia el entorno de desarrollo con `npm run dev`.
5. Abre la dirección local que muestre Vite.

## Comandos disponibles

- `npm run dev`: inicia el servidor de desarrollo con recarga rápida.
- `npm run build`: genera la versión optimizada para producción.
- `npm run preview`: sirve localmente la compilación de producción.
- `npm run lint`: revisa el código con ESLint.

## Flujo de trabajo

1. Añade una Variable desde el panel lateral.
2. Define su nombre y ajusta su valor con el slider.
3. Añade una Ecuación y escribe la expresión deseada.
4. Conecta la Variable con la Ecuación.
5. Añade una Gráfica y conecta la Ecuación con ella.
6. Usa el selector global de visor para alternar entre el diagrama 2D y la superficie 3D.
7. Ajusta los sliders de las variables para observar los cambios en tiempo real.

## Expresiones y teclado

El editor admite símbolos personalizados y funciones matemáticas compatibles con Math.js. El teclado inferior se organiza en cuatro grupos: `123` para números y operadores básicos, `f(x)` para funciones, `ABC` para variables conectadas y `#&¬` para símbolos matemáticos.

La expresión se comparte entre la ecuación, la gráfica 2D y la superficie 3D. Si se borra la expresión en el nodo de ecuación, las visualizaciones reciben inmediatamente el estado vacío y dejan de mostrar un resultado calculado.

## Persistencia y archivos

El diagrama se conserva automáticamente en el navegador. Guardar y cargar trabajan sobre esa copia local; exportar configuración genera un archivo JSON que puede importarse después en otra sesión.

Las exportaciones PNG y SVG representan el canvas visible. Para obtener una captura completa, mantén el canvas visible y espera a que los nodos hayan terminado de renderizarse.

## Modo 3D

El visor 3D utiliza Three.js para representar una superficie matemática sobre los ejes x e y. La superficie se colorea según la altura, tiene una cuadrícula de referencia y se actualiza cuando cambian las variables conectadas.

El modo 3D requiere aceleración WebGL habilitada. En dispositivos con recursos limitados se recomienda reducir el número de visualizaciones abiertas y cerrar el teclado matemático cuando no se esté editando.

## Estructura principal

- `src/App.tsx`: lógica del canvas, nodos, conexiones, expresiones, persistencia y visor 3D.
- `src/App.css`: estilos de la interfaz, temas, nodos, teclado y minimapa.
- `src/index.css`: estilos base del documento y del contenedor raíz.
- `public/`: recursos públicos de la aplicación.

## Estado del proyecto

MathZ Studio es una prueba de concepto en evolución. La arquitectura actual está preparada para ampliar los nodos con simulaciones temporales, superficies más complejas y nuevos tipos de visualización.

# Dirección visual: Horario de turnos

La interfaz adopta la composición aprobada **Horario de turnos**. Es una identidad institucional sobria, de lectura operativa y sin una tarjeta contenedora gigante.

## Paleta y tipografía

- Fondo: `#FAF9F6` (bone).
- Texto y acciones principales: `#0F172A` (deep slate).
- Acento: `#176B5B` (restrained green).
- Estados suaves: verde claro `#E0EEE8`, superficies neutras y bordes de pizarra tenue.
- Interfaz: DM Sans, autoalojada en el frontend.
- Datos, horarios y números: JetBrains Mono, autoalojada en el frontend.
- Las fuentes se distribuyen bajo SIL Open Font License 1.1; el aviso está en `frontend/src/assets/fonts/OFL.txt`.

## Composición

- Contenedor amplio, centrado, con ancho máximo aproximado de 1248 px y altura mínima de 85vh.
- Escudo institucional junto a la identidad ET28 en el inicio de sesión y el header autenticado; este último incluye acceso a perfil para estudiantes y cierre de sesión.
- Administración: navegación estable **Operación / Estudiantes / Notebooks**.
- Operación: agenda por turnos, fecha navegable y cuadrícula de intervalos de 15 minutos basada únicamente en reservas reales.
- Turnos escolares: mañana `07:45–12:45`, tarde `13:00–18:00`, noche `18:00–23:00`.
- Estudiante: reserva, reservas propias y disciplina. El perfil se abre desde el header en una modal/drawer accesible.
- Autenticación: superficie centrada y compacta, sin convertir el login en una tarjeta decorativa del workspace.

## Interacción y estados

- Reemplazar controles de selección nativos por dropdown accesible con click, flechas, Enter/Espacio y Escape.
- Mantener inputs de texto/fecha y dropdowns con altura de 44 px, radio, padding, borde y foco coherentes.
- Para reservas, elegir fecha en un calendario y hora en intervalos de 15 minutos compatibles con los turnos y el límite de anticipación.
- Presentar las áreas funcionales de estudiante y administración en superficies blancas con borde sutil, radio uniforme y padding amplio.
- Mostrar estados operativos con badges de alto contraste e indicadores de color; alinear fechas y números con tipografía monoespaciada tabular.
- Resumir faltas, suspensión y compensación en indicadores compactos; evitar párrafos sueltos para estados sin novedades.
- Mantener foco visible, controles deshabilitados, carga, vacío y error.
- Usar transiciones de 150 ms y evitar movimientos dispersos.
- Las operaciones muestran toasts humanos con iconografía por tipo, duración visible y salida animada. Los errores conservan el mensaje útil del servidor y explican la recuperación posible.
- Las cancelaciones explican su consecuencia antes de confirmar; las operaciones administrativas conservan sus formularios y estados existentes.
- Las fechas se presentan en `America/Argentina/Buenos_Aires`; no se cambia la representación UTC almacenada por el backend.

## Responsividad

- En escritorio se conserva la escala estable y la agenda lateral.
- En teléfono se apilan los controles, se permite desplazamiento horizontal controlado de la agenda y el perfil se presenta como drawer inferior.
- Las tablas conservan scroll horizontal y no reducen el texto hasta hacerlo ilegible.

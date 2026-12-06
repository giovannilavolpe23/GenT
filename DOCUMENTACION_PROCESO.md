# Documentación del proceso de construcción

Este documento resume cómo se construyó la plataforma de gestión de notebooks del ET28, desde la idea inicial hasta su estado actual. Completa la información de `idea.md` (alcance funcional), `plan.md` (secuencia y verificación) y `DESIGN.md` (dirección visual).

## 1. Pasos del proceso

### 1.1 Análisis funcional

El trabajo comenzó con `analista`, que transformó el pedido del propietario —reemplazar la planilla Excel del encargado por una plataforma web— en `idea.md`. El documento fija dos actores (estudiante y administrador), el inventario inicial de 50 notebooks numeradas del 1 al 50, los turnos escolares (mañana 07:45–12:45, tarde 13:00–18:00, noche 18:00–23:00), la cuadrícula de 15 minutos, duraciones de 15 minutos a cuatro horas, anticipación máxima de 168 horas y las reglas disciplinarias (fases de faltas en ciclos de tres, suspensiones, plus de compensación).

Un bloque importante de `idea.md` es la distinción entre **reserva** (ticket confirmado que reserva una notebook para un intervalo) y **préstamo físico** (custodia real del equipo, registrada por el administrador con entrega y devolución). Esta separación es la columna vertebral del dominio.

Las reglas muy complejas —continuidad entre turnos consecutivos, vencimientos por falta de entrega, tolerancias de devolución y compensaciones— se resolvieron en iteraciones de preguntas y confirmaciones antes de tocar código, conforme a la regla de `AGENTS.md` de no asumir ante ambigüedad.

### 1.2 Definición del stack y reglas de trabajo

Antes de cualquier implementación, `AGENTS.md` fijó el stack aprobado (TypeScript, React/Vite, Express, PostgreSQL con `pg` y `node-pg-migrate`, sin ORM, JWT con `jose`, Argon2id) y las reglas de agentes. `AGENTS.md` es la fuente que prevalece: ninguna tecnología podía adoptarse sin aprobación explícita.

### 1.3 Diseño técnico y modelo de datos

`arquitecto` produjo en `plan.md` la secuencia de etapas, el modelo de datos (`User`, `StudentProfile`, `Notebook`, `Reservation`, `Loan`, `Fault`, `SuspensionAdjustment`, `AdministrativeAudit`) y el diseño de estados:

- `Reservation`: `CONFIRMED`, `IN_USE`, `COMPLETED`, `CANCELLED`, `EXPIRED`.
- `Loan`: `ACTIVE`, `CLOSED`.

El diseño de concurrencia se resolvió con bloqueos de fila `SELECT ... FOR UPDATE` en orden ascendente dentro de transacciones cortas, y el uso del reloj de PostgreSQL (`clock_timestamp()`) para los límites de entrega/vencimiento, garantizando una sola transición incluso ante carreras entre el job automático y una entrega manual.

### 1.4 Implementación

El trabajo se ejecutó por etapas numeradas en `plan.md`:

1. Reglas disciplinarias y temporales (completado).
2. Esqueleto de carpetas (autorizado y creado sin dependencias).
3. Aprobación del diseño técnico.
4. Persistencia y backend base: registro/autenticación JWT, autorización por rol, bootstrap del primer administrador vía CLI interno, migraciones SQL.
5. Interfaz mínima de autenticación (React/Vite): registro, login, sesión en `sessionStorage`, CORS exacto al origen local.
6. Backend de inventario y reservas: catálogo de cursos, carga inicial de notebooks 1–50, validación de turnos/cuadrícula/duración/anticipación, asignación concurrente de menor número disponible, cancelaciones, préstamos, vencimientos automáticos con polling cada 30 s y búsqueda administrativa de estudiantes.
7. Continuidad entre tickets: enlaces de tickets consecutivos al mismo `Loan` físico, con corrección de un caso de devolución durante el polling detectado en revisión.
8. Sanciones y compensaciones: ciclos de faltas, suspensiones recalculables con ajustes auditables y pluses.
9. Frontend de gestión completo: flujos de estudiante y administrador contra la API REST, con `loanStatus` para no ofrecer devoluciones de préstamos ya cerrados.
10. Pruebas y revisión E2E: operaciones de escritura reales en navegador contra PostgreSQL con esquemas aislados y datos descartables.
11. Rediseño visual: dirección **Horario de turnos** documentada en `DESIGN.md` y aplicada a todos los flujos.

### 1.5 Estado actual

El proyecto está funcional en ambos extremos:

- **Backend**: API REST implementada con controllers/services/repositories, transacciones, job de vencimientos, pruebas unitarias/HTTP e integración PostgreSQL verificadas (etapa 10 documenta 35 pruebas unitarias/HTTP y 14 de integración).
- **Frontend**: React + Vite + TypeScript con las pantallas de autenticación, perfil, reservas, disciplina y administración, con la identidad visual aprobada.

## 2. Decisiones clave

### Técnicas

- **Sin ORM**: persistencia con `pg` y migraciones SQL (`node-pg-migrate`), manteniendo el SQL explícito y control total de transacciones.
- **Separación reserva/préstamo**: `Reservation` es el ticket lógico; `Loan` es la custodia física con una sola entrega/devolución, lo que permite la continuidad entre turnos sin fabricar eventos físicos.
- **Concurrencia por bloqueo de filas**: `SELECT ... FOR UPDATE` en orden ascendente sobre el estudiante y las notebooks candidatas, dentro de transacciones cortas; evita dobles asignaciones sin necesidad de extensiones de PostgreSQL.
- **Reloj autoritativo en base**: los límites de entrega y vencimiento se evalúan con la hora de PostgreSQL, no con la del servidor de aplicación ni del cliente.
- **JWT en `sessionStorage`** con expiración de una hora, emitido por `jose` (HS256) con clave por entorno; contraseñas con Argon2id; sin registro público de administradores (provisión por CLI de un solo uso).
- **Timestamps UTC** almacenados y presentación en `America/Argentina/Buenos_Aires`.

### De negocio (las más relevantes)

- **Asignación determinista**: siempre la notebook disponible de menor número, excluyendo las fuera de servicio.
- **Vencimientos por duración**: reserva de 15 minutos vence al final de su intervalo; de 30 minutos o más, a los 20 minutos del inicio; en el instante exacto sin entrega se cancela y cuenta falta.
- **Faltas en ciclos de tres**: primera y segunda → 168 h de suspensión; tercera → 504 h y reinicio de ciclo; períodos solapados no se suman, rige la fecha final más lejana.
- **Plus no acumulable**: compensación fija de diez minutos de tenencia física que el administrador activa al entregar y que se consume solo si la devolución supera el fin reservado.
- **Reasignación por avería**: al marcar una notebook fuera de servicio se reasignan sus reservas futuras transaccionalmente; sin reemplazo, se cancelan sin falta ni penalización.
- **Ajustes administrativos auditables**: el administrador puede modificar suspensiones directamente, pero el siguiente cambio de faltas recalcula y reemplaza el ajuste; todo queda en historial append-only.

### De diseño

- Dirección visual **Horario de turnos**: fondo bone `#FAF9F6`, texto/actions `#0F172A`, acento verde `#176B5B`, DM Sans + JetBrains Mono autoalojadas, controles de 44 px, dropdowns accesibles por teclado, toasts animados y fechas en zona argentina.
- Prioridad funcional sobre estética, según `AGENTS.md`: la interfaz valida solo para usabilidad; las reglas autoritativas viven en el backend.

## 3. Organización del trabajo entre agentes

`AGENTS.md` define seis roles con límites explícitos; los perfiles operativos están en `.github/agents/*.md`. El flujo real siguió una cadena de responsabilidad:

| Agente | Rol en el proyecto | Qué resolvió |
| --- | --- | --- |
| `analista` | Especificación funcional | Produjo y refinó `idea.md`: actores, reglas de negocio, historias comprobables y resolución de ambigüedades con el usuario. No tocó código ni arquitectura. |
| `arquitecto` | Diseño técnico | Definió stack, estructura de carpetas backend/frontend, modelo de datos, estados, contratos de alto nivel, diseño de concurrencia y riesgos en `plan.md`. No implementó. |
| `backend` | Implementación servidor | Construyó toda la API REST: autenticación JWT, autorización, perfil/catálogo, inventario, reservas, préstamos, continuidad, sanciones, pluses, job de vencimientos, reasignación por avería y contratos operativos documentados en `backend/README.md`. |
| `frontend` | Implementación cliente | Construyó la SPA en React/Vite/TypeScript: registro, login, perfil, reservas, disciplina y administración, más el rediseño visual de la etapa 11 según `DESIGN.md`. No trasladó lógica de negocio al cliente. |
| `tester` | Verificación | Diseñó y ejecutó pruebas unitarias, HTTP e integración PostgreSQL, flujos E2E en navegador con datos descartables y reprodujo/descartó fallas distinguiendo riesgos de defectos confirmados. |
| `revisor` | Auditoría independiente | Contrastó código y comportamiento contra especificación y criterios de aceptación en cada etapa; detectó (junto con tester) el caso de devolución durante polling y aprobó los cierres de etapa. |

### Cómo interactuaron

- **Secuencial con puertas de aprobación**: `analista` → `arquitecto` → implementación por etapas; cada etapa solo comenzaba con requisitos y contratos aprobados.
- **Contrato en dos niveles**: el arquitecto definió el contrato de alto nivel (recursos REST); el backend especificó y documentó el contrato operativo de cada endpoint en `backend/README.md`; el frontend consumió ese contrato sin modificarlo.
- **Revisión cruzada**: tester y revisor actuaban después de cada implementación; sus hallazgos (p. ej., el caso de continuidad con devolución durante polling) volvían al backend para corrección y nueva prueba, sin que tester ni revisor tocaran código de producto.
- **Trazabilidad documental**: cada etapa dejó registro en `plan.md` (qué pasó, qué se verificó, qué quedó pendiente), manteniendo la fuente de verdad actualizada.

## 4. Verificación realizada

Según `plan.md`, al cierre de la etapa 10 se verificaron: pruebas unitarias/HTTP de backend, integración PostgreSQL con esquemas aleatorios aislados, typecheck y build de frontend, y operaciones de escritura reales en navegador (registro, perfil, reservas, cancelaciones, disciplina, ajustes, entregas/devoluciones, notebooks fuera de servicio, reasignaciones y autorización por rol), sin defectos reproducidos.

### Refinamiento post-aceptación: levantamiento explícito de suspensión

En las pruebas finales de aceptación se detectó una brecha de UX/negocio: el administrador podía ajustar la fecha de suspensión, pero no existía una acción explícita para **levantar** una suspensión vigente (el backend ya admitía `suspendedUntil: null`, pero la interfaz no lo ofrecía de forma clara y `suspension_adjustments` podía conservar fechas vencidas sin reflejar el estado). Se resolvió sin cambiar el contrato: el botón **"Quitar suspensión"** del editor disciplinario invoca `PUT /api/admin/students/:studentId/suspension` con `suspendedUntil: null`, lo que persiste `suspended_until = NULL` con `source = 'ADMIN'`, rehabilita las reservas de inmediato y registra la acción en `administrative_audit` (actor, timestamp y motivo opcional). Se agregó un test de integración que verifica el rechazo previo por suspensión, el levantamiento, la auditoría con motivo y la nueva reserva exitosa.

## 5. Pendientes conocidos

- El alta o baja de notebooks posteriores al inventario inicial de 50 queda fuera del alcance aprobado.
- En el rediseño visual (etapa 11) no se repitieron operaciones autenticadas de escritura; la validación fue de typecheck, build y revisión visual.

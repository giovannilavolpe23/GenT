# Plan de trabajo — reservas y préstamo de notebooks

## Base consultada y alcance

Este plan se basa en `AGENTS.md`, `idea.md` y las instrucciones de `.github/agents/arquitecto.md`. Ordena el trabajo pendiente; no reemplaza el análisis funcional ni define contratos operativos de endpoints.

## Estado actual
- Análisis funcional: reglas principales y convenciones temporales confirmadas por el usuario.
- Persistencia: PostgreSQL aprobada.
- Esqueleto de carpetas: autorizado y creado. Backend implementado; frontend React/Vite/TypeScript de autenticación y gestión implementado.
- Backend base: completado. Pasan 20 pruebas, typecheck y build; migración, registro/login contra PostgreSQL y bootstrap administrativo verificados. Las cuentas solicitadas existen en la base.
- Backend de inventario y reservas: implementación completada; pruebas unitarias/HTTP y PostgreSQL pasaron. La revisión no encontró defectos funcionales confirmados, con observaciones de cobertura registradas abajo. Incluye perfil y catálogo, inventario 1–50, reservas, préstamo mínimo, averías, vencimientos y búsqueda administrativa de estudiantes por apellido/curso.
- Continuidad entre tickets: implementada y revisada independientemente. Se corrigió el caso de devolución durante el polling con un ticket continuo ya iniciado pero aún `CONFIRMED`; pruebas unitarias, typecheck e integración PostgreSQL pasaron.
- Sanciones y compensaciones: implementación y revisión independiente completadas junto con la etapa 7. Ciclos, ajustes auditables, pluses y compensaciones verificados; las pruebas finales pasaron.
- Interfaz mínima de autenticación: implementada y probada desde navegador contra PostgreSQL. JWT en `sessionStorage`, API directa y CORS local desde `http://localhost:5173`.
- Frontend de gestión (etapa 9): implementados los flujos de estudiante y administrador contra la API. `GET /api/admin/reservations` expone `loanStatus` para distinguir préstamos activos/cerrados; el frontend solo ofrece devolución para préstamos activos, incluso si su ticket está `COMPLETED`. Typecheck/build, navegación de lectura, pruebas focalizadas y operaciones de escritura E2E con datos descartables pasaron en las etapas 9 y 10.
- Rediseño visual (etapa 11): dirección aprobada **Horario de turnos**; se aplicó a acceso/registro, estudiante y administración. Incluye perfil en modal accesible, dropdowns operables por teclado, calendario y horas de reserva guiadas, controles de 44 px, superficies de sección, badges de estado, datos tabulares y toasts animados. Typecheck/build y revisión visual de pestañas administrativas pasaron; no se verificaron operaciones autenticadas de escritura en esta etapa.
- Reglas disciplinarias, vencimientos automáticos y plus: confirmados.
- Diseño técnico y política de contraseña: aprobados.

## Secuencia de trabajo

1. **Cerrar reglas disciplinarias y temporales** — completado.
2. **Crear el esqueleto de carpetas** — completado sin dependencias ni código.
3. **Aprobar el diseño técnico** — completado.
4. **Implementar persistencia y backend base** — completado: registro/autenticación, autorización, JWT, bootstrap y contrato REST implementados y verificados contra PostgreSQL.
5. **Implementar interfaz mínima de autenticación** — completado: registro e inicio de sesión conectados al contrato REST existente; sesión en `sessionStorage`, cierre de sesión local y CORS limitado al origen local aprobado.
6. **Implementar backend de inventario y reservas** — implementación completada; 32 pruebas unitarias/HTTP, typecheck y 4 pruebas PostgreSQL pasaron. Revisión independiente sin defectos funcionales confirmados; quedaron observaciones de cobertura y de ausencia de diff Git histórico registradas en la verificación.
7. **Completar continuidad entre tickets** — implementación, pruebas y revisión independiente completadas. Se corrigió y cubrió el caso de devolución durante el polling cuando el ticket continuo ya comenzó pero sigue `CONFIRMED`.
8. **Implementar sanciones y compensaciones** — implementación, pruebas y revisión independiente completadas. Cuenta faltas activas en ciclos de tres, recalcula suspensiones al cambiar faltas, permite ajustes administrativos auditables y conserva/activa/consume pluses según las reglas aprobadas.
9. **Completar frontend e integración** — implementación realizada en React/Vite contra los contratos REST, separada por rol y sin trasladar reglas autoritativas al cliente; incluye el estado de préstamo en reservas administrativas para no ofrecer devoluciones de préstamos cerrados. Typecheck, build y lectura en navegador verificados.
10. **Probar y revisar** — completada: se ejecutaron flujos de escritura de estudiante y administrador desde navegador contra un backend y esquema PostgreSQL aislados, usando datos descartables. No se reprodujeron defectos; los límites temporales restantes están cubiertos por pruebas unitarias e integración de backend.
11. **Rediseñar la interfaz visual** — completada: composición **Horario de turnos** aplicada a los flujos existentes sin modificar reglas ni contratos REST. La revisión de consistencia unificó inputs/dropdowns de 44 px, superficies de secciones, badges, datos tabulares, estados vacíos y toasts con salida animada; la reserva estudiantil ofrece calendario y horas válidas por turno/anticipación. Se validaron typecheck, build, dimensiones de controles y navegación visual administrativa; no se hicieron escrituras contra el backend en esta etapa.

Las etapas de implementación no comienzan hasta aprobar sus requisitos y contratos dependientes.

## Refinamiento posterior a la etapa 11

Detectado en las pruebas finales de aceptación: el administrador podía ajustar la fecha de suspensión pero no tenía una acción explícita para levantar una suspensión vigente. El backend ya admitía `suspendedUntil: null` en `PUT /api/admin/students/:studentId/suspension`; se completó la funcionalidad agregando el botón "Quitar suspensión" en el editor disciplinario del frontend (con confirmación y motivo opcional), un test de integración que verifica el levantamiento inmediato, la rehabilitación de reservas y la auditoría, y la actualización de `GUIA_DE_USO.md`, `backend/README.md`, `PRODUCT.md` y `DOCUMENTACION_PROCESO.md`.

## Plan detallado: backend de inventario y reservas

1. **Perfil y catálogo:** persistir nombre, apellido y curso del estudiante; validar curso contra la lista aprobada. El perfil completo es requisito para reservar. No agregar restricciones de formato o longitud para nombres/apellidos sin aprobación.
2. **Inventario inicial:** migración SQL que carga exactamente las notebooks 1–50 como disponibles. No incluir alta ni baja de equipos adicionales. Mantener el estado `OUT_OF_SERVICE` y excluirlo de asignaciones.
3. **Reservas:** crear y consultar reservas propias; validar turnos, cuadrícula, duración, anticipación de 168 horas exactas, inicio inmediato hasta 5 minutos inclusive, máximo de dos activas y ausencia de solapamiento propio. Los intervalos son semiabiertos `[inicio, fin)`, permitiendo contiguos sin solapamiento. El administrador puede buscar estudiantes por apellido o curso con coincidencia parcial, sin distinguir mayúsculas, incluyendo quienes aún no tienen reservas.
4. **Asignación concurrente:** dentro de transacción, bloquear la fila del estudiante y los equipos candidatos con `SELECT ... FOR UPDATE` en orden ascendente; volver a validar disponibilidad y asignar siempre la notebook libre de menor número. Todas las operaciones que afecten reservas/préstamos deben respetar un orden de bloqueos común.
5. **Cancelación:** exactamente 10 minutos antes no genera falta; a menos de 10 minutos o desde el inicio hasta antes de entrega, cancela y registra el hecho de falta. Una cancelación después de la entrega no libera el equipo. La devolución anticipada completa la reserva y libera la notebook en ese momento.
6. **Préstamo mínimo y averías:** implementar entrega y devolución administrativa; el préstamo puede enlazarse a múltiples tickets para preservar el modelo ya aprobado, aunque la continuidad se implemente en la etapa 7. Al devolver, el ADMIN puede marcar avería; en la misma transacción se cierra el préstamo, se cambia el equipo a `OUT_OF_SERVICE` y se reasignan las reservas futuras o se cancelan sin falta si no hay reemplazo. Incluir rehabilitación administrativa del equipo.
7. **Vencimiento automático:** polling del backend cada 30 segundos; pasada inicial al arrancar para recuperar vencimientos atrasados. El límite lógico se verifica con la hora de PostgreSQL dentro de la transacción: fin de intervalo para reservas de 15 minutos y comienzo +20 minutos para reservas de 30 minutos o más. En el límite exacto sin entrega, la reserva vence y el hecho de falta se registra atómicamente. No calcular ciclos de sanción ni suspensiones en esta etapa.
8. **Verificación:** pruebas unitarias de validación y estados, pruebas HTTP/autorización y pruebas de integración concurrentes contra PostgreSQL para asignación, entrega, devolución, expiración, reasignación por avería y búsqueda administrativa de estudiantes.

**Dependencias y límites:** reutilizar el backend de autenticación y las tecnologías existentes. `Fault` y `AdministrativeAudit` siguen siendo los registros aprobados; no crear una tabla paralela de eventos disciplinarios. La etapa de sanciones calculará ciclos, suspensiones y pluses a partir de los hechos. El job puede procesar hasta 30 segundos después del límite mientras el backend está activo; si el backend se detiene, se recupera al reiniciar. La regla lógica del límite sigue siendo exacta.

## Decisiones adoptadas y reglas confirmadas

- **Tecnologías aprobadas:** TypeScript; frontend React/Vite; backend Node.js LTS con Express, controllers, services y repositories; API REST; PostgreSQL con `pg` y migraciones `node-pg-migrate`, sin ORM; JWT de una hora con `jose` y HS256; hash de contraseñas Argon2id; fechas almacenadas en UTC. El primer administrador se crea mediante un comando CLI interno de un solo uso.
- **Registro:** solo crea estudiantes por la vía pública; exige contraseña de al menos 12 caracteres, sin reglas obligatorias de composición. El administrador inicial se provisiona mediante el comando CLI aprobado.
- **Dominio:** tickets de reserva distintos por turno; la reserva no equivale a la entrega física. Un préstamo físico puede abarcar tickets consecutivos bajo las condiciones descritas abajo.
- **Asignación:** elegir la notebook disponible de número menor; excluir equipos fuera de servicio.
- **Faltas y suspensiones:** las faltas no retiradas se cuentan en ciclos de tres: la primera y segunda falta de cada ciclo implican 168 horas; la tercera, 504 horas y reinicia el ciclo. Las faltas de reservas futuras ya confirmadas cuentan aunque el estudiante no pueda crear nuevas reservas. Cada nueva falta inicia el período de su posición en el ciclo; si se solapa con una suspensión activa, la restricción permanece hasta la fecha final más lejana, sin sumar períodos secuencialmente. Un ajuste administrativo directo puede modificar la suspensión vigente; el siguiente alta, corrección o retiro de una falta recalcula y reemplaza el ajuste anterior. Conservar auditoría y admitir motivo opcional.
- **Tiempo de las suspensiones:** los períodos duran exactamente 168 o 504 horas desde la fecha y hora de la falta.
- **No entrega:** para reserva de 15 minutos, si al terminar su intervalo no consta entrega, cancelar, liberar la notebook y registrar una falta. Para reservas de 30 minutos o más, cancelar por falta de entrega a los 20 minutos del inicio. Si en el instante exacto del límite no consta la entrega, vence la reserva.
- **Plus y tolerancia:** si el administrador activa el plus, se autorizan diez minutos adicionales de tenencia física; luego se aplica la tolerancia inclusiva de cinco minutos. Una demora superior a quince minutos desde el fin reservado suma una falta.

## Modelo recomendado

- `User`: identidad, email, credencial y rol estudiante/administrador; perfil de estudiante separado o asociado con nombre, apellido y curso.
- `Notebook`: número único y estado disponible/fuera de servicio.
- `Reservation`: ticket independiente con estudiante, notebook asignada, inicio/fin UTC y estado. Mantiene sus propias cancelaciones y resultado, incluso cuando comparte un préstamo físico con otro ticket.
- `Loan`: préstamo físico con notebook, hora de entrega, hora de devolución y `plusActivated`, registrados por el servidor. Una reserva puede apuntar a un préstamo; varias reservas consecutivas del mismo estudiante pueden apuntar al mismo `Loan`. Así, enlazar el siguiente ticket no fabrica una devolución y una nueva entrega.
- `StudentProfile.plusPending`: saldo booleano no acumulable para mantener la compensación hasta su uso, sin agregar una tabla paralela de eventos.
- `Fault`: hecho sancionable asociado al estudiante y, cuando corresponda, a la reserva/préstamo. Las faltas vigentes alimentan el cálculo automático.
- `SuspensionAdjustment` y `AdministrativeAudit`: cambio administrativo directo de suspensión y bitácora append-only con actor, fecha UTC, operación, valores anteriores/nuevos y motivo opcional. Corregir una falta actualiza su vigencia/datos y genera auditoría; no borra el rastro.

El estado automático de suspensión se calcula a partir de las faltas vigentes. Un ajuste administrativo directo modifica la suspensión vigente sin eliminar faltas. La siguiente alta, corrección o retiro de una falta recalcula la suspensión y reemplaza el ajuste directo anterior; el historial conserva ambos cambios.

### Diseño técnico aprobado: estados y transiciones

**Reserva — estados aprobados.** Estados mínimos:

- `CONFIRMED`: ticket confirmado con notebook asignada y sin entrega.
- `IN_USE`: el ticket está asociado a un préstamo físico activo por una entrega registrada o por continuidad autorizada.
- `COMPLETED`: terminó el intervalo del ticket. El préstamo físico compartido puede seguir activo para un ticket consecutivo.
- `CANCELLED`: cancelación manual o por avería/sin reemplazo.
- `EXPIRED`: vencimiento automático por falta de entrega al límite exacto.

Transiciones aprobadas:

- `CONFIRMED -> IN_USE`: entrega administrativa válida antes del límite de no retiro. Si es un ticket continuo vinculado a un préstamo físico activo, pasa a `IN_USE` al inicio de su intervalo sin una nueva entrega física ni un nuevo `Loan`.
- `CONFIRMED -> CANCELLED`: cancelación manual o deshabilitación sin reemplazo.
- `CONFIRMED -> EXPIRED`: job automático al límite exacto, solo si no existe entrega confirmada ni continuidad con un `Loan` activo.
- `IN_USE -> COMPLETED`: termina el intervalo del ticket. El `Loan` físico puede seguir `ACTIVE` si está enlazado a otro ticket consecutivo; solo la devolución física cierra el `Loan`.
- `CANCELLED/EXPIRED/COMPLETED` son terminales. Conservan `reason` para distinguir vencimiento, cancelación manual o avería.

Cada cambio debe verificar el estado esperado y conservar el actor, instante UTC y motivo cuando corresponda. `CONFIRMED -> CANCELLED/EXPIRED` libera la notebook en la misma transacción.

**Préstamo físico — estados aprobados.** Estados mínimos:

- `ACTIVE`: existe entrega registrada y aún no hay devolución confirmada.
- `CLOSED`: existe devolución confirmada.

Campos mínimos relevantes: notebook, `deliveredAt`, `returnedAt`, `plusActivated`, e identificación de las reservas que lo enlazan. Al enlazar un segundo ticket continuo, el ticket pasa a apuntar al `Loan` existente y no modifica `deliveredAt`; al cerrar el último ticket después de la devolución, el loan pasa a `CLOSED`.

**Job automático — diseño aprobado.** El job consulta reservas `CONFIRMED` cuyo límite ya fue alcanzado. El límite se calcula sin ambigüedad: fin reservado para 15 minutos; inicio reservado más 20 minutos para 30 minutos o más. Ejecuta la operación a la hora calculada o después de un retraso del job; al adquirir la reserva compara el límite y el estado bajo transacción, y solo vence si la hora de base de datos es `>= deadline` y no existe entrega ni continuidad con un préstamo activo. Los tickets continuos enlazados a un `Loan` activo no son no retiros y no pasan por este vencimiento.

### Continuidad entre turnos

Regla autorizada: enlazar tickets al mismo préstamo físico únicamente para el mismo estudiante y notebook, en turnos consecutivos del mismo día, cuando la primera reserva termina exactamente al cierre del turno y la siguiente empieza exactamente al comienzo del turno siguiente. El préstamo conserva una sola entrega y devolución física; el siguiente ticket es independiente y sigue sujeto a las reglas de reserva y sanción. No crear continuidad de noche a mañana.

La continuidad conserva el equipo ya entregado y no constituye una nueva asignación. Para toda asignación nueva se sigue eligiendo la notebook disponible de menor número. Si no se cumplen las condiciones, la siguiente reserva se asigna normalmente. Un equipo bajo préstamo no se ofrece a otro estudiante.

## Límites, carpetas y contrato de alto nivel

Estructura autorizada; el backend y las interfaces frontend de autenticación, perfil, reservas, disciplina, notebooks y administración están implementados. La etapa 10 quedó completada mediante operaciones de escritura del frontend en navegador con datos descartables y un backend conectado a un esquema aislado:

```text
frontend/
  src/
    app/
    features/
      auth/
      profile/
      reservations/
      penalties/
      notebooks/
      administration/
    components/
    hooks/
    services/
    types/
    utils/
backend/
  src/
    controllers/
    services/
    repositories/
    domain/
      entities/
      policies/
      errors/
    auth/
    persistence/
    jobs/
    config/
```

El frontend presenta y envía solicitudes; no decide disponibilidad, sanciones ni transiciones. Los services del backend aplican las reglas; los repositories concentran persistencia/transacciones. Controllers exponen y validan la forma HTTP, sin duplicar la lógica de negocio.

Recursos REST de alto nivel: sesión/usuarios y perfil propio; reservas propias o vistas administrativas; notebooks; préstamos y acciones de entrega/devolución administrativas; faltas y estado de suspensión propios; consultas y ajustes disciplinarios administrativos. Los recursos de faltas/suspensiones de otros estudiantes nunca se exponen al estudiante. El backend especificará métodos, rutas, payloads, errores y permisos operativos al implementarlos.

## Consistencia, tiempo y seguridad

- **PostgreSQL y transacciones — diseño aprobado:** cada asignación, entrega, devolución, vencimiento, cancelación por avería y ajuste disciplinario se ejecuta dentro de una transacción corta. La operación bloquea primero las filas involucradas y luego cambia estados y datos dependientes.
- **Asignación sin dobles reservas — propuesta:** bloquear en la transacción las filas de notebooks candidatas disponibles con `SELECT ... FOR UPDATE`, siempre en orden ascendente por número. Después de obtener los bloqueos, volver a comprobar que el intervalo solicitado no se solape con reservas confirmadas o en curso de cada notebook y reservar la primera libre de menor número. Bloquear también la fila del estudiante para controlar su máximo de dos tickets y su prohibición de solapamientos. Consecuencia: las solicitudes concurrentes esperan o fallan de forma controlada; no se asigna dos veces. Riesgo: reservar durante el bloqueo una lista de 50 filas hace esperar operaciones pequeñas. La alternativa simple es esta serialización; una restricción de exclusión PostgreSQL sobre intervalos sería defensa adicional, pero puede requerir una extensión y se propone solo si se aprueba como mejora.
- **Entrega y vencimiento — propuesta:** entregar bloquea la fila de `Reservation` y, si existe, la fila del `Loan`. Después de adquirir el bloqueo, compara la hora de base de datos con el límite: la entrega solo se acepta si `clock_timestamp() < deadline`; al límite exacto o después, se rechaza y el vencimiento puede proceder. El job usa el mismo bloqueo y vence si `clock_timestamp() >= deadline`, sin entrega confirmada ni continuidad con un préstamo activo. La primera operación válida confirma el estado; la segunda observa `IN_USE` o `EXPIRED` y no crea una segunda transición ni una segunda falta. Registrar entrega y actualizar el préstamo son una transacción única; si falla, el estado previo permanece.
- **Devolución y plus — propuesta:** devolver bloquea la reserva, el loan y el notebook. El plus activado es un dato booleano del loan, no modifica `startAt/endAt`. Sin plus, el límite de falta es `reservedEnd + 5 minutos` e inclusive hasta ese instante no hay falta. Con plus activado, el límite es `reservedEnd + 15 minutos` e inclusive hasta ese instante no hay falta; una demora mayor produce una falta. La presencia de plus no vuelve tardía una entrega ni mueve el fin reservado. El cálculo usa el instante de devolución confirmado por el servidor.
- **Suspensiones y ajuste — propuesta:** crear, corregir o retirar una falta y recalcular la suspensión se ejecuta en una única transacción. El ajuste directo puede actualizar un único estado vigente, pero el siguiente cambio de falta reemplaza el ajuste y conserva ambos en auditoría. No se crea un job separado por cada suspensión: una consulta deriva vigencia desde las faltas y ajustes vigentes según la regla aprobada.
- **Reasignación al deshabilitar — propuesta:** permitir marcar fuera de servicio al recibir de vuelta la notebook y bloquear la operación si aún existe un `Loan` activo. La operación bloquea el notebook objetivo, sus reservas futuras no terminales y las notebooks candidatas disponibles en orden ascendente. Para cada reserva futura, vuelve a comprobar solapamiento y asigna la primera reemplazo libre. Si no hay reemplazo, cambia la reserva a `CANCELLED` con motivo de avería y sin crear `Fault`; cada cambio se confirma en la misma transacción y se informa al estudiante. Las reservas ya entregadas no se reasignan. La continuidad se conserva solo si la reserva siguiente todavía cumple las condiciones aprobadas; si el reemplazo es otra notebook, se rompe la continuidad y no se fabrica una nueva entrega física. Riesgo: deshabilitar durante una operación concurrente de asignación puede diferir la percepción de disponibilidad; ambos flujos usan los mismos bloqueos para que el resultado sea determinista.
- **Procesos automáticos — propuesta:** el job no modifica reservas sin volver a validar fecha y estado dentro de la transacción. Las operaciones idempotentes usan reserva + estado terminal esperado para evitar faltas duplicadas. Después de retrasos del scheduler, vence apenas supera el límite si no hay entrega confirmada; no se adelanta ni se pospone por la hora de ejecución del job.
- **Fechas:** guardar instantes como `timestamptz` en UTC y generar las horas de entrega/devolución desde el servidor/base. Construir los límites de turnos en `America/Argentina/Buenos_Aires` y convertirlos a UTC. Mostrar en la zona horaria del usuario.
- **Autenticación:** JWT de una hora según lo aprobado; autorizar cada operación por rol y propiedad del recurso en el backend. El registro público nunca puede asignar rol de administrador. El primer administrador se crea con un comando CLI interno de un solo uso, sin credenciales ni secretos versionados.

## Decisiones técnicas aprobadas

1. `Reservation`: `CONFIRMED`, `IN_USE`, `COMPLETED`, `CANCELLED` y `EXPIRED`; `Loan`: `ACTIVE` y `CLOSED`. Un ticket continuo vinculado a un préstamo activo pasa a `IN_USE` al inicio sin nueva entrega física.
2. PostgreSQL usa bloqueos `SELECT ... FOR UPDATE` por fila y en orden ascendente; la entrega solo se acepta si el reloj de base de datos es estrictamente anterior al límite.
3. La notebook se marca fuera de servicio al recibirla de vuelta; sus reservas futuras se reasignan transaccionalmente o se cancelan sin falta si no hay reemplazo.

## Criterios de aceptación por fase

- **Dominio y esquema:** tickets independientes; préstamo físico compartible solo bajo las condiciones de continuidad; PostgreSQL; historial de faltas y ajustes; restricciones que impidan asignaciones solapadas.
- **Backend:** reglas validadas en servidor; asignación atómica de la notebook disponible con menor número; no retiro con umbral por duración; operaciones de entrega/devolución sin cambios parciales; cancelaciones idempotentes.
- **Estados:** probar todas las transiciones aprobadas de reserva y préstamo; toda operación fuera de transición debe conservar el estado previo y no crear faltas.
- **Concurrencia:** entregar exactamente al límite y en paralelo con el job debe producir una sola transición y una sola falta como máximo; dos asignaciones simultáneas no pueden reservar el mismo equipo y intervalo.
- **Deshabilitación:** una notebook deshabilitada queda excluida de futuras asignaciones; sus reservas futuras se reasignan por número menor o se cancelan sin falta si no hay reemplazo; no se modifica el ticket ya entregado ni se reanuda la custodia física sobre otro equipo.
- **Frontend:** el estudiante solo ve sus reservas y penalizaciones; administración protegida por rol; fechas en zona local; errores y resultados reflejados desde la API.
- **Verificación:** cubrir turnos, intervalos y límites temporales; continuidad permitida y prohibida; conflictos simultáneos; reasignación por equipo fuera de servicio; reservas ya confirmadas durante una suspensión; ciclos de faltas, períodos solapados y ajustes auditables; plus y tolerancia superior a cinco pero igual o menor a quince; y errores sin sanciones duplicadas.

## Riesgos arquitectónicos

- La carrera entre entrega y vencimiento usa bloqueos y el reloj de PostgreSQL dentro de la transacción. La política prueba los límites exactos; la integración prueba la competencia sobre una reserva vencida, aunque no ejecuta ambas operaciones en el instante exacto del límite.
- Los ajustes manuales se reemplazan en el siguiente alta, corrección o retiro de una falta; los períodos automáticos se solapan y el bloqueo termina en la fecha final más lejana.
- El préstamo enlazado a varios tickets necesita controles para no asignar a terceros un equipo que sigue físicamente bajo custodia.
- Las faltas y ajustes deben conservarse como fuentes auditables para recalcular y explicar cada suspensión.
- Un job retrasado debe computar vencimientos contra el límite registrado, no contra su propia hora de ejecución.
- El bloqueo simple por filas puede aumentar la espera bajo alta concurrencia, aunque evita resultados parciales y dobles asignaciones.
- Una deshabilitación puede fragmentar la continuidad física si reemplaza el equipo de un ticket futuro; debe mantenerse un préstamo independiente por entrega física real.

## Verificación de las etapas 4, 5, 6 y 7

- **Pasó:** backend `npm test` (20 pruebas), `npm run typecheck` y build; frontend typecheck y build.
- **Corregido y probado:** login ya realiza verificación Argon2id también para emails inexistentes; ambas credenciales inválidas devuelven el mismo error genérico.
- **Pasó:** migración inicial y flujo REST real contra PostgreSQL: registro (201), duplicado (409), credenciales inválidas (401), login (200) y `/api/auth/me` autenticado (200). Se confirmó persistencia y se eliminó únicamente la cuenta temporal de prueba.
- **Pasó:** el usuario ejecutó el bootstrap administrativo; se confirmó en PostgreSQL la existencia de `admin@example.com`. También se confirmó la existencia de `estudiante@example.com`. No se consultaron ni registraron contraseñas.
- **Pasó:** frontend `npm run typecheck` y `npm run build`; backend `npm test` (20 pruebas) y `npm run typecheck`.
- **Pasó:** desde navegador, registro, login, restauración de sesión tras recarga mediante `/api/auth/me`, logout, credenciales incorrectas y duplicado. Se confirmó CORS entre `http://localhost:5173` y `http://localhost:3000`; la cuenta temporal se eliminó sin afectar las cuentas existentes.
- **Incidente de entorno:** inicialmente había otro proceso escuchando en el puerto 3000 que no servía los headers CORS. Se detuvo y se reinició el backend actualizado; la prueba completa pasó. Backend y Vite quedaron detenidos al finalizar.
- **Decisiones aprobadas:** JWT en `sessionStorage`; conexión directa desde Vite con CORS exacto para `http://localhost:5173`; botón de cierre que limpia solo la sesión del navegador, sin revocación en servidor.
- **Etapa 6 — pasó:** `backend/npm test` (32 pruebas), `npm run typecheck` y `npm run test:integration` (4 pruebas PostgreSQL) pasaron. Las pruebas verifican perfil/catálogo, validaciones de reservas, permisos, asignaciones concurrentes, vencimientos, rollback, devolución/avería/reasignación y búsqueda de estudiantes.
- **Búsqueda administrativa — pasó:** el contrato y comportamiento se documentan en `backend/README.md`; solo ADMIN puede buscar por apellido y curso, con coincidencia parcial case-insensitive e inclusión de estudiantes sin reservas. Las pruebas HTTP cubren filtros, autorización y consultas inválidas; la integración PostgreSQL verifica la consulta y los resultados.
- **Revisión independiente de etapa 6:** no encontró defectos funcionales confirmados; en ese momento todavía no existía el repositorio Git local, y algunos bordes quedaron sin aserción específica. Luego se inicializó el repositorio.
- **Etapa 7 — pruebas pasaron:** `backend/npm test` (33 pruebas), `npm run typecheck` y `npm run test:integration` (10 pruebas PostgreSQL). La integración cubre ambos órdenes, préstamo compartido, vencimiento con préstamo activo, fin de ticket sin cierre físico, devolución temprana, demora desde el último ticket válido, conflicto sin mutación y vencimiento de ticket enlazado con job retrasado.
- **Etapa 8 — pasó:** `backend/npm test` (35 pruebas), `npm run typecheck` y `npm run test:integration` (12 pruebas PostgreSQL). Se verificaron ciclos y solapamientos, ajuste directo/recalculo por faltas, bloqueo de nuevas reservas suspendidas, plus activado/no usado, umbral de 15 minutos, consumo y compensación a una reserva afectada ya iniciada, incluso si su inicio precede al fin reservado pero ocurre después de la entrega.
- **Revisión independiente de etapas 7 y 8 — completada:** se detectó y corrigió un caso de devolución durante el polling: un ticket continuo ya iniciado pero aún `CONFIRMED` podía quedar desvinculado y calcular mal la demora. El tester pidió fortalecer la reproducción para preservar los 15 minutos entre turnos y que el falso positivo superara cinco minutos; la prueba de integración ahora cubre ese intervalo y verifica estados y ausencia de faltas.
- **Etapa 10 — completada (2026-12-01):** pasaron 35 pruebas unitarias/HTTP de backend, 14 pruebas de integración PostgreSQL con esquemas aleatorios eliminados al finalizar, `frontend` typecheck y build. En navegador y con esquema temporal se verificaron registro, perfil, reservas, cancelación tardía y anticipada, disciplina, ajustes auditables, pluses, entrega/devolución, notebooks fuera de servicio, reasignación y cancelación sin reemplazo, rehabilitación, búsqueda administrativa y autorización por rol. La revisión independiente aprobó el cierre. La demora con consumo real del plus se verificó en pruebas de backend, no mediante espera en navegador. No se reprodujeron defectos; la ejecución E2E no dejó un script persistente.

## Fuentes y estado de archivos

- Consultados: `AGENTS.md`, `idea.md`, `plan.md` y `.github/agents/arquitecto.md`.
- Actualizados: `AGENTS.md`, `idea.md` y `plan.md`; implementados backend de autenticación y frontend mínimo en React/Vite; CORS local documentado en `backend/README.md`; frontend documentado en `frontend/README.md`.
- Etapa 6: backend y contrato operativo documentados en `backend/README.md`; pruebas unitarias/HTTP e integración PostgreSQL verificadas. No se modificaron `idea.md` ni el frontend en esta etapa.
- Etapa 7: reglas aclaradas en `idea.md`, secuencia actualizada aquí y contrato de continuidad en `backend/README.md`; revisión independiente completada y caso de devolución durante polling corregido y cubierto.
- Etapa 8: implementación y contratos documentados en `backend/README.md`; se aclaró en `idea.md` que el plus se consume solo si la devolución supera el fin reservado. No se modificó el frontend.
- Etapa 9: flujos de estudiante y administrador documentados en `frontend/README.md`; se añadió `loanStatus` al contrato de reservas administrativas y se ocultó la acción de devolución cuando está cerrado. Typecheck/build, lecturas en navegador y pruebas focalizadas verificadas; no se probaron escrituras contra registros reales.
- Etapa 11: se agregó `DESIGN.md` con la dirección aprobada, paleta, tipografía, composición, interacción y responsividad. Las fuentes DM Sans y JetBrains Mono se sirven localmente con su licencia; no se cambió backend, API ni lógica de negocio.

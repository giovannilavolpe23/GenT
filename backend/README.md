# Backend — etapas 4 y 6

Registro/autenticación y backend de perfil, catálogo, inventario, reservas y préstamo mínimo. Continuidad entre tickets y cálculo de sanciones/pluses quedan fuera de esta etapa.

## Configuración

Requiere Node.js 20.6.0 o posterior (LTS recomendado) y PostgreSQL. Los comandos `start`, `migrate:up`, `migrate:down` y `bootstrap:admin` cargan las variables de `backend/.env` usando la opción nativa `--env-file=.env` de Node. Ejecutá los comandos desde el directorio `backend`; la ruta del archivo es relativa al directorio actual. También podés definir esas variables en el entorno del proceso.

- `DATABASE_URL`: cadena de conexión PostgreSQL.
- `JWT_SECRET`: secreto aleatorio de al menos 32 bytes; no versionarlo.
- `PORT`: opcional, por defecto `3000`.
- El bootstrap requiere `DATABASE_URL` y una terminal interactiva. El email se ingresa visible y la contraseña se ingresa oculta; no se aceptan credenciales por argumentos ni variables de entorno.
- Para desarrollo local, CORS permite únicamente `http://localhost:5173` hacia la API (por defecto `http://localhost:3000`), con métodos `GET`, `POST`, `PUT` y `OPTIONS`, y headers `Content-Type` y `Authorization`. `PUT` se habilita para actualizar el perfil. No se habilitan credenciales ni orígenes wildcard.

Instalar y verificar:

```sh
npm install
npm run typecheck
npm test
```

Ejecutar migraciones con `npm run migrate:up`, compilar con `npm run build`, iniciar con `npm start` o revertir la última migración con `npm run migrate:down`. La migración de etapa 6 es aditiva: crea perfiles, inventario inicial, reservas, préstamos y hechos `Fault`; carga las notebooks 1–50 disponibles. La migración está escrita como SQL nativo y se ejecuta con `node-pg-migrate`. No se necesita una dependencia adicional para cargar la configuración.

`npm run test:integration` ejecuta pruebas contra PostgreSQL local usando un esquema temporal aleatorio, aislado y eliminado al terminar. Requiere `backend/.env`; antes de crear el esquema, la prueba verifica que el host sea loopback. Nunca utiliza ni imprime las credenciales de conexión.

El comando `npm run bootstrap:admin` solicita el email y la contraseña de forma interactiva, y crea el administrador inicial solo si aún no existe ninguno. El email solo se ve durante su ingreso; el comando no registra ni imprime credenciales. Rechaza la ejecución sin terminal interactiva o con argumentos. El modo de entrada oculto del terminal se restaura incluso si la operación falla. La operación usa una transacción PostgreSQL y un bloqueo advisory para impedir dos bootstrap concurrentes; una repetición posterior se rechaza.

## Contrato REST operativo

Los cuerpos y respuestas usan JSON. No se admiten campos adicionales en registro o login. Los errores tienen forma `{ "error": { "code": "...", "message": "..." } }`; JSON malformado devuelve `400 INVALID_JSON`, rutas inexistentes `404 NOT_FOUND` y errores inesperados `500 INTERNAL_SERVER_ERROR`. Los tokens se envían como `Authorization: Bearer <JWT>`.

### `POST /api/auth/register`

- **Permiso:** público; crea siempre un estudiante.
- **Parámetros:** ninguno.
- **Body:** `{ "email": string, "password": string }`.
- **Validación:** email no vacío con formato básico válido (máximo 254 caracteres); se recorta y normaliza a minúsculas antes de guardarlo. La contraseña debe tener al menos 12 puntos de código Unicode; no se exige composición. Un `role` u otro campo extra se rechaza.
- **201:** `{ "user": { "id": string, "email": string, "role": "STUDENT" } }`. No inicia sesión automáticamente.
- **400:** `INVALID_REQUEST`, `INVALID_EMAIL`, `INVALID_PASSWORD`, `PASSWORD_TOO_SHORT`.
- **409:** `EMAIL_ALREADY_REGISTERED`.
- **413:** `REQUEST_TOO_LARGE` si el cuerpo supera 16 KiB.

### `POST /api/auth/login`

- **Permiso:** público.
- **Parámetros:** ninguno.
- **Body:** `{ "email": string, "password": string }`.
- **Validación:** el email se normaliza igual que en registro. La contraseña se compara contra el hash Argon2id; las credenciales inválidas no revelan si existe el email.
- **200:** `{ "accessToken": string, "tokenType": "Bearer", "expiresIn": 3600, "user": { "id": string, "email": string, "role": "STUDENT" | "ADMIN" } }`.
- **400:** `INVALID_REQUEST`, `INVALID_EMAIL`, `INVALID_PASSWORD`.
- **401:** `INVALID_CREDENTIALS`.
- **413:** `REQUEST_TOO_LARGE`.

### `GET /api/auth/me`

- **Permiso:** cualquier usuario autenticado.
- **Parámetros/body:** ninguno; requiere el encabezado Bearer.
- **200:** `{ "user": { "id": string, "role": "STUDENT" | "ADMIN" } }`.
- **401:** `AUTHENTICATION_REQUIRED` si falta el token; `INVALID_TOKEN` si no es válido o expiró.

El JWT HS256 dura una hora y lleva `sub`, `role`, `iss` y `aud`. La autorización por rol se aplica en middleware (`requireRoles`) y la propiedad se comprueba en consultas y acciones de reservas. No se exponen endpoints de bootstrap o alta administrativa.

## Contrato REST operativo — perfil, reservas e inventario

Salvo `GET /api/courses`, los endpoints requieren `Authorization: Bearer <JWT>`. Los cuerpos son JSON y no admiten propiedades adicionales. Instantes de entrada/salida usan ISO 8601 con zona horaria explícita; se almacenan en `timestamptz` UTC. Estados de reserva: `CONFIRMED`, `IN_USE`, `COMPLETED`, `CANCELLED` y `EXPIRED`.

Errores comunes: `401 AUTHENTICATION_REQUIRED` si falta el token, `401 INVALID_TOKEN` si no es válido o expiró, `403 FORBIDDEN` para rol incorrecto, `400 INVALID_JSON`, `413 REQUEST_TOO_LARGE`, `404 NOT_FOUND` para rutas no existentes y `500 INTERNAL_SERVER_ERROR` ante fallos no previstos.

### `GET /api/courses`

- **Permiso:** público.
- **Parámetros/body:** ninguno.
- **200:** `{ "courses": [...] }`, catálogo fijo aprobado de 44 cursos; no contiene `6°6`.

### `GET /api/profile/me`

- **Permiso:** estudiante autenticado; solo su propio perfil.
- **Parámetros/body:** ninguno.
- **200:** `{ "profile": null }` si aún no completó el perfil; si existe, `{ "profile": { "userId", "firstName", "lastName", "course" } }`.

### `PUT /api/profile/me`

- **Permiso:** estudiante autenticado; solo actualiza su propio perfil.
- **Body:** `{ "firstName": string, "lastName": string, "course": string }`.
- **Validación:** nombre/apellido obligatorios sin formato ni límite de longitud; el curso debe coincidir exactamente con `GET /api/courses`.
- **200:** `{ "profile": { "userId", "firstName", "lastName", "course" } }`.
- **400:** `INVALID_REQUEST`, `INVALID_PROFILE`, `INVALID_COURSE`.

### `POST /api/reservations`

- **Permiso:** estudiante autenticado con perfil completo.
- **Body:** `{ "startAt": string, "durationMinutes": integer }`.
- **Validación:** cuadrícula local de 15 minutos; duración múltiplo de 15 entre 15 y 240 minutos; inicio inmediato desde ahora hasta cinco minutos inclusive, o una fecha posterior dentro de las 168 horas desde la solicitud; intervalo dentro de uno de los turnos y en el mismo día. Intervalos semiabiertos; contiguos permitidos. Máximo dos reservas `CONFIRMED`/`IN_USE` y sin solapamiento propio.
- **201:** `{ "reservation": { "id", "studentId", "notebookNumber", "startAt", "endAt", "status", "reason", "loanId", "createdAt" } }`.
- **400:** `INVALID_REQUEST`, `INVALID_RESERVATION`, `INVALID_DURATION`, `INVALID_SLOT`, `INVALID_START_TIME`, `OUTSIDE_ALLOWED_HOURS`.
- **409:** `PROFILE_REQUIRED`, `ACTIVE_RESERVATION_LIMIT`, `STUDENT_RESERVATION_OVERLAP`, `NO_NOTEBOOK_AVAILABLE`.

### `GET /api/reservations/me`

- **Permiso:** estudiante autenticado; devuelve solo sus reservas.
- **Parámetros/body:** ninguno.
- **200:** `{ "reservations": [reservation, ...] }`, ordenadas por inicio descendente. Las cancelaciones por avería exponen su `reason`.

### `POST /api/reservations/:reservationId/cancel`

- **Permiso:** estudiante dueño de la reserva.
- **Parámetros:** `reservationId` UUID.
- **Body:** vacío.
- **200:** `{ "reservation": reservation }` en cancelación manual válida.
- **400:** `INVALID_ID`.
- **404:** `RESERVATION_NOT_FOUND` si no existe o no pertenece al estudiante.
- **409:** `RESERVATION_NOT_CANCELLABLE` si ya no está `CONFIRMED`; `RESERVATION_EXPIRED` si el límite de no-show ya venció. En el último caso la operación confirma atómicamente `EXPIRED` y el hecho `Fault` antes de devolver el error.
- **Regla temporal:** exactamente diez minutos antes del inicio o antes cancela sin falta; con menos anticipación o después del inicio antes de la entrega, registra una falta. Después de la entrega solo la devolución cierra el préstamo.

### `GET /api/admin/reservations`

- **Permiso:** administrador.
- **Parámetros/body:** ninguno.
- **200:** `{ "reservations": [reservation con studentEmail, firstName, lastName y course, ...] }`.
- **403:** `FORBIDDEN`.

### `GET /api/admin/students`

- **Permiso:** administrador autenticado.
- **Query:** `lastName` y/o `course`; se debe enviar al menos uno. Los valores deben ser texto no vacío; se recortan en los extremos. No se admiten parámetros repetidos ni otros parámetros. No hay límite de longitud ni de resultados.
- **Coincidencia:** parcial y sin distinguir mayúsculas/minúsculas. Si se envían ambos filtros, deben coincidir ambos. Solo se busca por apellido y curso; nombre y email no son filtros.
- **Resultados:** `{ "students": [{ "userId", "email", "firstName", "lastName", "course" }, ...] }`, ordenados por apellido, nombre e ID. Incluye todos los estudiantes registrados que coincidan, aunque no tengan reservas.
- **400:** `INVALID_REQUEST` si faltan filtros, están vacíos, se repiten o se envían campos desconocidos.
- **401:** `AUTHENTICATION_REQUIRED`, `INVALID_TOKEN`.
- **403:** `FORBIDDEN`.

### `GET /api/admin/notebooks`

- **Permiso:** administrador.
- **Parámetros/body:** ninguno.
- **200:** `{ "notebooks": [{ "number": 1, "status": "AVAILABLE" | "OUT_OF_SERVICE" }, ...] }`.
- **403:** `FORBIDDEN`.

### `POST /api/admin/reservations/:reservationId/delivery`

- **Permiso:** administrador.
- **Parámetros:** `reservationId` UUID.
- **Body:** vacío.
- **201:** `{ "loan": { "id", "reservationId", "studentId", "notebookNumber", "status": "ACTIVE", "deliveredAt", "returnedAt": null } }`.
- **400:** `INVALID_ID`.
- **404:** `RESERVATION_NOT_FOUND`.
- **409:** `RESERVATION_NOT_DELIVERABLE`, `NOTEBOOK_UNAVAILABLE`, `RESERVATION_EXPIRED`. Si vence al competir con la entrega, se registra el hecho de no-show en la misma transacción.
- **Vencimiento automático:** sin entrega, una reserva de 15 minutos vence al final de su intervalo; una de 30 minutos o más, al inicio +20 minutos. Se procesa cada 30 segundos y también al iniciar el backend.

### `POST /api/admin/loans/:loanId/return`

- **Permiso:** administrador.
- **Parámetros:** `loanId` UUID.
- **Body opcional:** `{ "markNotebookOutOfService": boolean }`; omitido equivale a `false`.
- **200:** `{ "loan": { "status": "CLOSED", ... }, "faultCreated": boolean, "notebookStatus": "AVAILABLE" | "OUT_OF_SERVICE", "affectedReservations": [...] }`.
- **400:** `INVALID_ID`, `INVALID_REQUEST`.
- **404:** `LOAN_NOT_FOUND`.
- **409:** `LOAN_ALREADY_CLOSED`, `NOTEBOOK_ALREADY_OUT_OF_SERVICE`.
- **Comportamiento:** devolución anticipada completa la reserva. Una demora de hasta cinco minutos inclusive no crea `Fault`; una mayor crea `LATE_RETURN`. Si se marca fuera de servicio, sus reservas futuras se reasignan por número menor o quedan `CANCELLED` con razón `NOTEBOOK_OUT_OF_SERVICE_NO_REPLACEMENT`, sin crear falta.

### `POST /api/admin/notebooks/:number/restore-service`

- **Permiso:** administrador.
- **Parámetros:** número entero de notebook entre 1 y 50.
- **Body:** vacío.
- **200:** `{ "notebook": { "number": integer, "status": "AVAILABLE" } }`.
- **400:** `INVALID_NOTEBOOK_NUMBER`.
- **404:** `NOTEBOOK_NOT_FOUND`.
- **409:** `NOTEBOOK_ALREADY_AVAILABLE`.

## Persistencia y consistencia

La migración inicial crea `users` con email único, hash de contraseña, rol limitado a `STUDENT`/`ADMIN` y `created_at timestamptz` generado por PostgreSQL. Las migraciones aditivas de etapa 6 crean `student_profiles`, `notebooks` (números 1–50), `reservations`, `loans` y `faults`; el préstamo conserva `ACTIVE`/`CLOSED` además de sus marcas de tiempo. `Fault` guarda únicamente hechos `NO_SHOW`, `LATE_CANCELLATION` y `LATE_RETURN`; no calcula ciclos, suspensiones ni pluses. Las operaciones de registro se apoyan en la restricción única de email, que arbitra también carreras concurrentes; un duplicado se devuelve como `409`. No se hace preconsulta de duplicados.

Los timestamps se guardan en `timestamptz`; las conexiones fijan la zona de sesión PostgreSQL a UTC. La validación de turnos convierte los instantes a `America/Argentina/Buenos_Aires`. Perfil, curso, intervalos y duración se validan en backend; la propiedad se acota en las consultas de reservas propias y en la cancelación.

Las operaciones que modifican reservas/préstamos bloquean las filas de inventario 1–50 en orden ascendente y luego bloquean estudiantes, reservas y préstamos en orden estable. Esto serializa asignación, cancelación, entrega, devolución, vencimiento y reasignación sin extensiones PostgreSQL. La reserva vuelve a comprobar perfil, máximo, solapamiento y disponibilidad dentro de la transacción; asigna el número libre menor. Tampoco ofrece un equipo con préstamo físico activo. Los estados conservan instante y actor cuando corresponde; los hechos `Fault` y las transiciones se confirman juntos: un error revierte el estado previo y no deja falta parcial. El bootstrap es transaccional y serializado mediante advisory lock.

El vencimiento usa `clock_timestamp()` de PostgreSQL dentro de la transacción: fin de intervalo para reservas de 15 minutos, o inicio +20 minutos para las demás duraciones. La API hace una pasada de recuperación antes de escuchar y ejecuta polling cada 30 segundos. Las transiciones terminales y la unicidad de `faults.reservation_id` evitan duplicar faltas. No se ejecutan sanciones, suspensiones ni lógica de continuidad entre tickets (etapas 7 y 8).

## Pruebas

`npm test` compila y ejecuta pruebas HTTP y de políticas con `node:test`, usando repositorio en memoria para autorización/contratos. `npm run test:integration` añade pruebas PostgreSQL reales en un esquema temporal local: inventario y 50 asignaciones concurrentes, vencimiento idempotente, rollback transaccional ante fallo de escritura de `Fault`, carrera entre entrega y expiración, devolución y reasignación por avería. La prueba no migra ni elimina tablas o datos del esquema de desarrollo.

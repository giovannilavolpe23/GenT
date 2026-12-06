# Guía de uso — Reserva y préstamo de notebooks (ET28)

Bienvenido/a. Esta guía explica, paso a paso y sin tecnicismos, cómo funciona la aplicación que usa el colegio para administrar las notebooks: quién puede entrar, qué puede hacer cada persona y cuáles son las reglas que conviene conocer antes de usarla.

Si sos estudiante, leé las secciones **Contexto**, **Reglas clave** y **Guía paso a paso: Rol Estudiante**. Si sos personal del colegio (el encargado o quien opere la entrega de equipos), además te corresponde la sección **Guía paso a paso: Rol Administrador / Encargado**.

---

## Contexto y el problema que resuelve

El ET28 presta notebooks a los estudiantes para usar en clase. Hasta ahora, el encargado anotaba a mano (en una planilla de Excel) qué equipo se llevaba cada alumno, a qué hora y cuándo tenía que devolverlo.

Ese sistema manual traía problemas: se podían anotar dos alumnos con la misma notebook en el mismo horario, se perdía el control de qué equipos estaban afuera, las devoluciones se demoraban y nadie sabía con certeza quién había faltado a una entrega.

Esta aplicación ordena todo ese proceso:

- El **estudiante** elige día y horario desde la web, y el sistema le asigna automáticamente una notebook libre, avisándole el número.
- El **encargado** (en la app figura como rol *Administrador*) ve las reservas del día, entrega físicamente la notebook al alumno y registra la devolución cuando el alumno la trae de vuelta.
- Cada entrega y cada devolución queda registrada con fecha y hora, así que hay un historial confiable de quién usó cada equipo.

Hay 50 notebooks numeradas del 1 al 50. La reserva **no es** el préstamo: la reserva es el ticket que aparta el horario; el préstamo físico empieza cuando el encargado registra la entrega y termina cuando registra la devolución.

---

## Cómo funciona el sistema (Reglas clave en lenguaje simple)

Antes de usar la aplicación, conviene tener claras estas reglas. Todas las fechas y horas se manejan según el horario del colegio en Buenos Aires.

### Días y horarios habilitados

- Solo se puede reservar de **lunes a viernes**.
- El día se divide en tres **turnos**:
  - **Mañana:** de 7:45 a 12:45
  - **Tarde:** de 13:00 a 18:00
  - **Noche:** de 18:00 a 23:00
- Las reservas se hacen en **intervalos de 15 minutos**: podés pedir, por ejemplo, de 8:00 a 10:30.
- La duración mínima es de 15 minutos y la máxima es de **4 horas**.
- Podés reservar con hasta **7 días de anticipación** (168 horas exactas desde el momento en que hacés la solicitud).
- Si querés algo para "ya", el inicio puede ser el momento actual o hasta **5 minutos después**, siempre que caiga en un horario de la cuadrícula de 15 minutos.
- Una reserva **no puede cruzar el fin de un turno**: si reservás de 12:30 a 13:15, eso no está permitido porque pasa del turno mañana al turno tarde.

### Cómo se asignan las notebooks

- Al confirmar una reserva, el sistema elige automáticamente **la notebook disponible de número más bajo** y te informa cuál es.
- Dos reservas no pueden usar la misma notebook en el mismo horario, ni siquiera si se piden al mismo tiempo.
- Un estudiante **no puede tener dos reservas que se superpongan** ni reservar dos notebooks para usar al mismo tiempo.
- Cada estudiante puede tener **como máximo dos reservas activas** (pendientes o en curso). Cuando una se completa o se cancela, el cupo se libera al instante.
- Si dos turnos son consecutivos (por ejemplo, mañana y tarde del mismo día), podés conservar **la misma notebook y el mismo préstamo físico** sin tener que entregarla ni devolverla de nuevo. Esto solo funciona si la primera reserva termina exactamente al cierre de un turno y la siguiente empieza exactamente al inicio del turno siguiente. **No aplica de noche a mañana** (de un día al otro).

### La regla de los 10 minutos para cancelar

- Podés cancelar una reserva **exactamente 10 minutos antes del inicio o con más anticipación** sin ningún tipo de penalidad.
- Si cancelás **con menos de 10 minutos de anticipación**, o **después de que ya empezó el horario pero antes de que el encargado te entregue la notebook**, la cancelación **cuenta como falta**.
- Una vez que el encargado registró la entrega, **ya no podés cancelar**: la notebook solo se libera cuando el encargado registra la devolución.
- Si devolvés la notebook **antes de tiempo**, eso no es un problema: la reserva se completa y el equipo queda libre en ese momento.

### Qué pasa si no retirás la notebook a tiempo (vencimiento automático)

Si hacés una reserva y no vas a buscar la notebook, el sistema la cancela sola y **libera el equipo para otro compañero**:

- Si tu reserva es de **15 minutos**: vence si a la hora de fin de tu reserva el encargado todavía no registró la entrega.
- Si tu reserva es de **30 minutos o más**: vence a los **20 minutos** desde la hora de inicio, si no consta la entrega.
- En ambos casos, **cuenta como una falta**.

### Cómo se computan las faltas y las suspensiones

Todo lo siguiente suma a **un único conteo de faltas**:

- No retirar la notebook a tiempo (vencimiento automático).
- Cancelar con menos de 10 minutos de anticipación, o después del inicio antes de la entrega.
- Devolver la notebook **con más de 5 minutos de demora** respecto del fin de tu reserva.

Las faltas se cuentan **en grupos de tres**, sin importar cuánto tiempo pase entre una y otra:

- **1ª y 2ª falta del grupo:** no podés hacer reservas nuevas durante **7 días** (168 horas) desde el momento de la falta.
- **3ª falta del grupo:** no podés reservar durante **21 días** (504 horas), y el conteo vuelve a empezar desde cero.
- Si las suspensiones se superponen, **no se suman**: rige la fecha final más lejana.
- Mientras tengas una suspensión activa **no podés crear reservas nuevas**, pero las reservas que ya tenías confirmadas **siguen vigentes**, y si faltás en ellas, la falta cuenta normalmente.

### Devoluciones y la tolerancia de 5 minutos

- Devolver con **hasta 5 minutos de demora (inclusive)** no genera ninguna falta ni penalidad. Si el siguiente alumno tiene que esperar por eso, espera hasta esos 5 minutos.
- Si te demorás **más de 5 minutos**, es una falta, y además recibís un **plus de 10 minutos** como compensación.
- El **plus de 10 minutos** te da hasta 10 minutos extra de tenencia física en tu próxima reserva. El encargado lo activa al registrar la entrega (no se aplica solo). Se usa si devolvés pasada la hora; si devolvés a tiempo, queda pendiente para la próxima. **No se acumula**: nunca tenés más de 10 minutos de plus. Con el plus activado, solo contás falta si te demorás **más de 15 minutos** en total (10 del plus + 5 de tolerancia).

### Notebooks fuera de servicio

- El encargado puede marcar una notebook como **fuera de servicio** cuando el alumno la devuelve rota o que dejó de funcionar.
- Las notebooks fuera de servicio se muestran **en gris** y no se asignan a reservas nuevas.
- Si una notebook queda fuera de servicio, el sistema **reasigna automáticamente** las reservas futuras de ese equipo a otras notebooks disponibles. Si no queda ninguna libre en ese horario, la reserva se **cancela sin falta ni penalidad** y el estudiante recibe un aviso.

---

## Guía paso a paso: Rol Estudiante

### 1. Crear tu cuenta (solo la primera vez)

1. Abrí la aplicación. En la pantalla de acceso vas a ver las opciones **Iniciar sesión** y **Crear cuenta**.
2. Elegí **Crear cuenta de estudiante**.
3. Completá tu **correo electrónico** y una **contraseña de al menos 12 caracteres**. No hace falta que combine mayúsculas, números o símbolos.
4. Presioná **Crear cuenta**. Ya podés iniciar sesión con esos datos.

> Importante: el registro público solo crea cuentas de estudiante. Las cuentas de administrador las crea el colegio desde el sistema.

### 2. Iniciar sesión

1. En la pantalla principal, elegí **Iniciar sesión**.
2. Ingresá tu correo y contraseña y presioná **Iniciar sesión**.
3. Vas a entrar a tu espacio **"Mi espacio"**, donde ves tus reservas, tus faltas y tu suspensión.

### 3. Completar tu perfil (obligatorio antes de reservar)

La primera vez que entres (y hasta completarlo), la aplicación te pide tu perfil:

1. En la sección de tu perfil, completá **nombre**, **apellido** y elegí tu **curso** de la lista (por ejemplo, 2°3 o 5°1; no existe 6°6).
2. Presioná **Guardar perfil**.

Sin el perfil completo **no podés crear reservas**: el sistema te va a mostrar el aviso de completar el perfil primero.

### 4. Consultar disponibilidad y crear una reserva

1. En **"Reservar notebook"** elegí la **fecha** (solo días hábiles, lunes a viernes).
2. Elegí la **hora de inicio**: el sistema te muestra solo los horarios disponibles según el turno y la anticipación máxima.
3. Elegí la **duración** (de 15 minutos hasta 4 horas).
4. Abajo vas a ver un resumen que confirma: *"Vas a reservar el [fecha], de [hora] a [hora] ([duración])"*.
5. Presioná **Solicitar reserva**. El sistema asigna automáticamente una notebook libre y te muestra el número en tu lista de reservas.

Si no hay horarios para esa fecha y duración, el resumen te lo avisa y podés probar con otra fecha u otro turno.

### 5. Ver tus reservas

En la sección **"Mis reservas"** tenés una tabla con todas tus reservas: fecha de **inicio** y **fin**, número de **notebook**, **estado** y si tenés **plus pendiente**.

Los estados posibles son: confirmada, en uso (la notebook ya fue entregada), completada, cancelada o vencida. También podés presionar **Actualizar** para refrescar la lista.

### 6. Cancelar una reserva

1. En **"Mis reservas"**, buscá la reserva y presioná el botón **Cancelar**.
2. Se abre una ventana que te recuerda la regla de los 10 minutos: si estás a tiempo, cancelás sin falta; si estás dentro de los 10 minutos o ya empezó el horario, **cancelar registra una falta**. La ventana te avisa cuál de los dos casos es el tuyo.
3. Si estás seguro, presioná **Confirmar cancelación** (o **Volver** para salir sin hacer nada).

Después de que el encargado registró la entrega ya no aparece la opción de cancelar: en ese caso, solo la devolución libera el equipo.

### 7. Revisar tu estado: faltas y suspensiones

En la sección **"Mis faltas y suspensiones"** ves, de un vistazo:

- **Suspensión:** si está activa, hasta qué fecha no podés hacer reservas nuevas.
- **Plus de 10 minutos:** si tenés una compensación pendiente por una demora.
- **Faltas activas:** cuántas faltas llevás en el grupo actual de tres.
- El detalle de cada falta registrada.

Si no podés reservar porque tenés suspensión, acá vas a ver la fecha hasta la cual rige.

---

## Guía paso a paso: Rol Administrador / Encargado

El encargado del establecimiento entra con la cuenta de administrador que el colegio creó. Ve tres grandes secciones.

### 1. Reservas por turno (operación del día)

1. Arriba elegí la **fecha** con el selector de calendario o los botones de día anterior/siguiente, y elegí el **turno** (mañana, tarde o noche).
2. La **agenda** muestra las reservas de ese turno, con estudiante, horario y número de notebook asignada.
3. Para cada reserva vas a ver la acción correspondiente:
   - **Registrar entrega:** cuando el alumno viene a buscar su notebook. Presioná el botón y el sistema guarda la hora exacta de la entrega. Si el alumno tiene un **plus de 10 minutos** pendiente, aparece una casilla para activarlo en ese momento.
   - **Registrar devolución:** cuando el alumno trae la notebook de vuelta. Presioná el botón y el sistema libera el equipo. Si el alumno reporta que la notebook se rompió o dejó de funcionar, marcá la casilla de **"Marcar fuera de servicio al recibirla"** antes de confirmar: el sistema la da de baja del inventario y reasigna o cancela sus reservas futuras automáticamente.
4. Recordá los plazos: si nadie retira una reserva de 15 minutos antes de su fin, o una de 30 minutos o más a los 20 minutos del inicio, el sistema la **vence automáticamente**, libera la notebook y suma una falta al estudiante.

### 2. Inventario de notebooks

La sección **"Inventario de notebooks"** muestra las 50 notebooks y su estado. Las que están **fuera de servicio** se ven en gris y no reciben reservas nuevas. Desde la devolución podés marcar o desmarcar el estado de servicio de un equipo (por ejemplo, al repararla).

### 3. Buscar estudiantes y administrar faltas y suspensiones

1. En **"Buscar estudiantes y administrar faltas y suspensiones"** podés buscar por **apellido** y/o **curso** (coincidencias parciales, sin distinguir mayúsculas), aunque el alumno todavía no tenga reservas.
2. Al elegir un estudiante ves su resumen: reservas, **faltas activas**, **suspensión** vigente y si tiene **plus de 10 minutos** pendiente.
3. Para corregir o ajustar una suspensión, usá el campo de fecha: escribí una nueva fecha y presioná **Guardar suspensión**; el motivo es opcional. Si el estudiante tiene una suspensión vigente, también aparece el botón **"Quitar suspensión"**, que pide confirmación, admite un motivo opcional y levanta la suspensión de inmediato (el estudiante vuelve a poder reservar). Dejar la fecha vacía y guardar también retira la suspensión.
4. En la lista de **Faltas** podés corregir o retirar faltas individuales con **Guardar corrección**.
5. Toda modificación queda registrada en el **Historial de cambios** (fecha, acción, sobre qué y motivo), así hay trazabilidad de cada ajuste.

---

## Resumen rápido de lo más importante

| Situación | Regla |
| --- | --- |
| Días para reservar | Lunes a viernes |
| Turnos | Mañana 7:45–12:45 · Tarde 13:00–18:00 · Noche 18:00–23:00 |
| Duración | De 15 minutos a 4 horas, en pasos de 15 minutos |
| Anticipación | Hasta 7 días; para "ahora", hasta 5 minutos después |
| Máximo de reservas activas | 2 por estudiante |
| Cancelación sin falta | 10 minutos antes del inicio o más |
| No retirar a tiempo | Reserva de 15 min: vence al final; de 30 min o más: a los 20 min → falta |
| Tolerancia de devolución | Hasta 5 minutos de demora, sin falta |
| Más de 5 min de demora | Falta + plus de 10 minutos |
| Faltas | En grupos de tres: 1ª y 2ª → 7 días sin reservar; 3ª → 21 días y reinicia |
| Notebook rota | El encargado la marca fuera de servicio al recibirla; sus reservas se reasignan o cancelan sin falta |

---

*Para detalles técnicos o de implementación, consultá `idea.md`, `plan.md` y el `README.md` de cada aplicación.*

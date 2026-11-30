# Idea

## Descripción general

Plataforma web para gestionar la reserva y el préstamo de notebooks del establecimiento educativo ET28, en CABA, Argentina. La cantidad inicial definida es de 50 notebooks, cada una identificada por un número único. Existen dos tipos de usuario: estudiante y administrador.

## Problema que resuelve

Hoy el encargado registra en una planilla Excel quién usa cada equipo, cuándo lo retira y cuándo debe devolverlo. Esa gestión manual puede generar errores, duplicaciones y dificultades para controlar la disponibilidad.

## Público objetivo

Estudiantes del ET28 que se registran y reservan una notebook, y administradores del establecimiento que consultan la operación y registran la entrega y la devolución. El encargado del establecimiento es quien cumple el rol de administrador en la aplicación. No se han definido otros públicos.

## Propuesta de solución

El estudiante se registra de forma pública con email y contraseña de al menos 12 caracteres, sin combinaciones obligatorias de mayúsculas, números o símbolos. Para reservar, completa antes su perfil con nombre, apellido y curso. Elige fecha, hora de inicio y hora de finalización. El sistema busca una notebook disponible para ese intervalo, se la asigna y le informa el número.

El administrador visualiza reservas, busca estudiantes y consulta qué notebooks están asignadas. Registra la entrega con un botón y la devolución con otro. Ambas operaciones guardan la fecha y hora exactas del servidor.

El estudiante solo puede consultar sus propias reservas y su propio estado de faltas y suspensiones. No puede consultar reservas ni penalizaciones de otros estudiantes.

Los administradores se crean y autorizan desde el backend. El registro público no permite asignarse privilegios administrativos.

### Reglas funcionales definidas

- Los turnos son: mañana, de 7:45 a 12:45; tarde, de 13:00 a 18:00; y noche, de 18:00 a 23:00.
- Las reservas usan horarios compatibles con una cuadrícula de 15 minutos. Las duraciones permitidas son múltiplos de 15 minutos, desde 15 minutos hasta el máximo ya establecido de cuatro horas. La anticipación máxima es de 168 horas exactas desde la solicitud.
- El inicio inmediato puede ser desde el momento de la solicitud hasta cinco minutos después, inclusive, siempre que respete la cuadrícula. Se permiten intervalos contiguos sin considerarlos superpuestos.
- El perfil previo a reservar requiere nombre, apellido y un curso del catálogo fijo: 1°1 a 1°8; 2°1 a 2°8; 3°1 a 3°8; 4°1 a 4°7; 5°1 a 5°7; 6°1 a 6°5 y 6°7. No existe 6°6.
- El inventario inicial contiene exactamente 50 notebooks numeradas del 1 al 50, todas disponibles. El alta o la baja de equipos adicionales queda fuera del alcance inicial.
- Una reserva corresponde a una notebook. Un estudiante no puede reservar dos notebooks para el mismo horario y puede tener un máximo de dos reservas pendientes o en curso. Una reserva completada o cancelada libera el cupo inmediatamente.
- Ninguna reserva individual puede atravesar el límite de un turno. Hay continuidad del mismo préstamo físico entre tickets distintos solo si se cumplen todas estas condiciones: mismo estudiante, mismo día, la primera reserva termina exactamente al cierre de un turno y la siguiente empieza exactamente al inicio del turno consecutivo. En ese caso conserva la misma notebook y no se registra una nueva entrega ni devolución entre reservas. No aplica de noche a mañana. Si no se cumplen todas las condiciones, no hay continuidad; las asignaciones nuevas siguen eligiendo la notebook disponible de menor número.
- El sistema asigna automáticamente una notebook disponible y no permite reservas superpuestas para el mismo equipo, incluidas las solicitudes simultáneas.
- El administrador —el encargado del establecimiento en el uso operativo— registra la entrega y la devolución. Una reserva no equivale por sí misma a un préstamo físico.
- Si no consta la entrega al final del intervalo propio de una reserva de 15 minutos, se cancela automáticamente, se libera la notebook y cuenta como una falta. Para reservas de 30 minutos o más, si no consta la entrega a los 20 minutos desde la hora de inicio programada, se cancela automáticamente, se libera la notebook y cuenta como una falta. En el instante exacto de cualquiera de esos vencimientos, si aún no consta la entrega, vence la reserva.
- Un estudiante puede cancelar una reserva exactamente diez minutos antes del inicio o con más anticipación sin falta. Si cancela con menos de diez minutos de anticipación, o después del inicio pero antes de la entrega física, cuenta como una falta. Después de la entrega, solo el registro administrativo de devolución libera la notebook. Una devolución anticipada completa la reserva y libera el equipo en ese momento.
- Las faltas forman un único conteo: no retirar, cancelar a menos de diez minutos del inicio y devolver con más de cinco minutos de demora suman al mismo conteo. Se cuentan en ciclos de tres, sin importar el tiempo transcurrido: la primera y la segunda falta de cada ciclo implican siete días sin poder reservar; la tercera implica 21 días y reinicia el ciclo. Cada nueva falta inicia el período que le corresponde según su posición en el ciclo. Los períodos duran exactamente 168 o 504 horas desde la fecha y hora de la falta. Si se solapan, no se suman secuencialmente: la restricción permanece hasta la fecha final más lejana.
- Un ajuste directo del administrador puede modificar o retirar la suspensión vigente aunque sigan las faltas que la originaron. El siguiente alta, corrección o retiro de una falta recalcula la suspensión desde las faltas vigentes y reemplaza el ajuste directo anterior. Los cambios administrativos se conservan en un historial; el motivo es opcional.
- Mientras una suspensión está activa, el estudiante no puede registrar reservas nuevas, pero las reservas futuras que ya estaban confirmadas siguen vigentes. Las faltas que se produzcan en ellas se contabilizan normalmente.
- Una devolución con hasta cinco minutos de demora, inclusive, no es falta ni genera penalización. Si el siguiente estudiante debe esperar por esa demora, espera hasta cinco minutos.
- Si falla el registro de una entrega o una devolución, se conserva sin cambios el estado previo de la reserva o el préstamo; no se aplica ninguna sanción por el intento fallido y se informa el error al usuario que realizó la operación.
- Una demora superior a cinco minutos es una falta. El estudiante afectado recibe un plus fijo de diez minutos. La cadena de demoras puede afectar a reservas posteriores hasta el cierre del horario escolar. Si por el cierre de turno el estudiante afectado no puede usar todo el tiempo reservado, conserva un plus de diez minutos para una próxima reserva. El plus no se acumula: si ya tenía diez minutos y vuelve a verse afectado, su saldo sigue siendo de diez minutos.
- El plus es un beneficio informativo de diez minutos para usar en la siguiente reserva. Aparece en la reserva del estudiante y el administrador lo ve al registrar la entrega, donde puede indicar que lo activa. Al usarlo, permite hasta diez minutos adicionales de tenencia física, sin alterar los horarios registrados. Después de esos diez minutos se aplica la tolerancia de devolución habitual de cinco minutos inclusive; solo una demora superior a quince minutos desde el fin reservado cuenta como falta. Una vez usado se consume y no se acumula con otros pluses. Si la extensión afecta al estudiante siguiente, se aplican las reglas habituales de demora y compensación. Permanece pendiente hasta ser usado.
- El administrador puede marcar y desmarcar notebooks como fuera de servicio. Si un estudiante reporta fuera de la web que el equipo se rompió o dejó de funcionar, el administrador lo marca al recibirlo de vuelta. Al deshabilitarlo, el sistema reasigna automáticamente sus reservas futuras a otras notebooks disponibles. Si no queda otra notebook disponible, la reserva afectada se cancela sin falta ni penalización y se informa al estudiante que el equipo se averió y no quedan notebooks disponibles en ese horario. Las notebooks fuera de servicio se muestran en gris y no se consideran disponibles para nuevas asignaciones.
- La asignación automática elige siempre la notebook disponible con el número menor, omitiendo las que están fuera de servicio.
- El inicio de una reserva inmediata puede estar hasta cinco minutos después del momento actual, inclusive, siempre que respete la cuadrícula de 15 minutos.
- La cancelación completada libera de inmediato la disponibilidad que corresponda. Las reglas sobre reservas que no se retiran y cancelaciones manuales se detallan arriba.

### Decisiones confirmadas

- Cada estudiante solo puede consultar sus propias reservas y su propio estado de faltas y suspensiones.
- Hay continuidad entre reservas distintas solo para el mismo estudiante y día cuando la primera termina exactamente al cierre de un turno y la siguiente comienza exactamente al inicio del turno consecutivo: se conserva la misma notebook y el mismo préstamo físico, sin nueva entrega ni devolución. No aplica de noche a mañana; fuera de esas condiciones no hay continuidad. Las asignaciones nuevas eligen la notebook disponible de menor número.
- Para una reserva de 15 minutos sin entrega registrada, el vencimiento de cancelación automática es el final de su intervalo; para una reserva de 30 minutos o más, es a los 20 minutos desde el inicio. Si no consta una entrega en el instante exacto del vencimiento, la reserva vence, se cancela, se libera el equipo y se suma una falta.
- Las faltas se cuentan en ciclos de tres: primera y segunda implican 168 horas desde la falta, tercera implica 504 horas y reinicia el ciclo. Las faltas en reservas futuras ya confirmadas cuentan aunque el estudiante no pueda crear nuevas reservas. Los períodos que se solapan no se suman secuencialmente; la restricción dura hasta la fecha final más lejana.
- Si el administrador activa el plus, se autorizan diez minutos adicionales de tenencia física y luego se aplica la tolerancia habitual de cinco minutos inclusive. Solo una devolución con más de quince minutos de demora respecto del fin reservado cuenta como falta.
- El administrador puede ajustar o retirar directamente la suspensión vigente aunque sigan existiendo faltas. El siguiente alta, corrección o retiro de una falta recalcula la suspensión a partir de las faltas vigentes y reemplaza el ajuste directo anterior. Los cambios administrativos se conservan en un historial; el motivo es opcional.
- Si falla el registro de una entrega o una devolución, se conserva sin cambios el estado previo, no se aplica sanción y se informa el error.

### Decisiones funcionales pendientes

- El alta o la baja de notebooks después del inventario inicial de 50 equipos no está definida y queda fuera del alcance inicial.

## Actores

- **Estudiante.** Se registra con email y contraseña, completa nombre, apellido y curso del catálogo aprobado, solicita una reserva y recibe el número de equipo asignado. Puede cancelar exactamente diez minutos antes del inicio o antes sin falta; a menos de diez minutos, y también después del inicio pero antes de la entrega física, la cancelación cuenta como falta. Tras la entrega, solo la devolución administrativa libera el equipo. Si no consta entrega al final del intervalo de una reserva de 15 minutos, o a los 20 minutos desde el inicio de una reserva de 30 minutos o más, esta se cancela automáticamente, se libera el equipo y cuenta como falta. Una devolución anticipada completa la reserva y libera el equipo. Mientras tenga una suspensión activa no puede registrar reservas nuevas, pero sus reservas futuras ya confirmadas siguen vigentes y las faltas ocurridas en ellas cuentan normalmente. En turnos consecutivos puede conservar el mismo préstamo físico solo si cumple las condiciones definidas para continuidad. Puede consultar sus propias reservas y su propio estado de faltas y suspensiones, pero no información de otros estudiantes.
- **Administrador.** Es el rol técnico de la persona que cumple la función de encargado en el establecimiento. Se crea y autoriza desde el backend. Visualiza reservas, busca estudiantes, consulta notebooks asignadas, registra entrega y devolución, marca o desmarca notebooks fuera de servicio y puede corregir o retirar faltas y suspensiones. Puede ajustar directamente una suspensión vigente aunque sigan faltas; la siguiente alta, corrección o retiro de una falta recalcula la suspensión y reemplaza ese ajuste. Entre reservas que cumplen las condiciones de continuidad no registra una nueva entrega ni devolución.
- **Encargado del establecimiento.** Es la función operativa de la persona que entrega y recibe las notebooks; corresponde al rol de administrador dentro de la aplicación, no a un tercer tipo de usuario.

## Objetivos del producto

- Sustituir el registro manual de uso, retiro y devolución por un registro en la aplicación.
- Asignar automáticamente una notebook disponible para el intervalo pedido e informar su número al estudiante, evitando conflictos incluso ante solicitudes simultáneas. Las notebooks marcadas fuera de servicio no se ofrecen.
- Impedir dos reservas confirmadas superpuestas de la misma notebook, también ante operaciones simultáneas.
- Distinguir la reserva del préstamo físico y dejar constancia de la entrega y de la devolución con la fecha y hora del servidor.
- Aplicar la tolerancia de devolución de cinco minutos inclusive. Una demora mayor cuenta como falta y genera la suspensión que corresponda según el ciclo de faltas: siete días para la primera y segunda falta del ciclo, y 21 días para la tercera. Da al estudiante afectado un plus fijo de diez minutos. Propagar los efectos de la demora hasta el cierre del horario escolar; el plus no se acumula.
- Cancelar automáticamente por falta de entrega registrada al final del intervalo propio en reservas de 15 minutos, o a los 20 minutos desde el inicio en reservas de 30 minutos o más; liberar el equipo y contar cada caso como falta.
- Permitir cancelaciones manuales exactamente diez minutos antes del inicio o con más anticipación sin falta; a menos de diez minutos y después del inicio antes de la entrega sigue siendo posible, pero cuenta como falta. Tras la entrega, el equipo solo se libera con la devolución administrativa. Una devolución anticipada completa la reserva y libera el equipo inmediatamente.
- Contar las faltas en ciclos de tres, sin importar el tiempo transcurrido: la primera y segunda falta de cada ciclo implican siete días sin poder reservar; la tercera implica 21 días y reinicia el ciclo. Cada nueva falta inicia el período que le corresponde según su posición en el ciclo. Si los períodos se solapan, no se suman secuencialmente y la restricción dura hasta la fecha final más lejana.
- Mantener vigentes las reservas futuras ya confirmadas durante una suspensión; impedir únicamente la creación de nuevas reservas mientras dure la suspensión. Las faltas que ocurran en reservas existentes se cuentan normalmente.
- Permitir que el administrador ajuste o retire directamente la suspensión vigente aunque sigan faltas; ante el siguiente alta, corrección o retiro de una falta, recalcular la suspensión desde las faltas vigentes y reemplazar el ajuste anterior, conservando el historial y un motivo opcional.
- Limitar las reservas a los horarios de los turnos y a la cuadrícula de 15 minutos. No se puede reservar una notebook para más de un estudiante en el mismo horario ni reservar dos notebooks para uso simultáneo por un mismo estudiante.
- Permitir conservar el mismo préstamo físico y equipo entre tickets de turnos consecutivos solo para el mismo estudiante y día, cuando la primera reserva termina exactamente al cierre de un turno y la siguiente empieza exactamente al inicio del turno consecutivo; sin nueva entrega ni devolución y sin continuidad de noche a mañana.
- Permitir que el administrador marque notebooks fuera de servicio al recibirlas de vuelta, por reportes de desperfectos recibidos fuera de la web; mostrarlas en gris y excluirlas de nuevas asignaciones. Al deshabilitar un equipo, reasignar automáticamente sus reservas futuras a otros equipos disponibles; si no hay reemplazo, cancelar las afectadas sin falta ni penalización e informar al estudiante.
- Permitir al estudiante consultar únicamente sus propias reservas y su propio estado de faltas y suspensiones, y prohibirle acceder a reservas o penalizaciones de otros estudiantes.
- Mantener el estado previo y no aplicar sanciones si falla el registro de una entrega o devolución; informar el error.
- Asignar siempre la notebook disponible con el número menor.
- Cuando no quede ninguna notebook disponible, no confirmar una nueva asignación.
- Mostrar el plus pendiente en la próxima reserva y al administrador al registrar la entrega; permitirle indicar que activa los diez minutos adicionales de tenencia. El plus se consume al usarlo, no se acumula y no modifica los horarios registrados.
- Aplicar la disponibilidad sobre el inventario real de 50 notebooks, excluyendo las que estén fuera de servicio, y no confirmar una asignación si no queda ninguna disponible.
- Hacer que el backend verifique las restricciones de anticipación, duración y penalización que ya están enunciadas.

## Alcance inicial

Incluye lo que el pedido ya describe: registro público de estudiantes; perfil obligatorio antes de reservar; reservas en los tres turnos y en intervalos compatibles con la cuadrícula de 15 minutos, con duraciones de 15 minutos hasta cuatro horas y hasta 168 horas de anticipación; asignación automática; máximo de dos reservas pendientes o en curso por estudiante, con una notebook por reserva y sin dos notebooks para el mismo estudiante en el mismo horario; consulta exclusiva de las reservas propias y del estado de faltas y suspensiones propias por parte de cada estudiante; panel del administrador; registro de entrega y devolución con conservación del estado previo ante errores; cancelación automática por falta de entrega registrada al final del intervalo propio en reservas de 15 minutos o a los 20 minutos desde el inicio en reservas de 30 minutos o más; continuidad del mismo préstamo físico entre tickets solo en los casos definidos; cancelaciones manuales y sus faltas; corrección o retiro administrativo de faltas y suspensiones; tolerancia y compensación por demora; y gestión administrativa del estado fuera de servicio de las notebooks.

La cantidad inicial definida es de 50 notebooks. El alta o la baja posterior de equipos no está definida. La estimación de que normalmente se usarían 30–40 equipos es una expectativa de uso, no una regla que limite las reservas ni garantice disponibilidad. La asignación considera el inventario real completo y excluye las notebooks fuera de servicio; no confirma una reserva si no hay una notebook disponible.

No se permite extender una reserva individual entre turnos. La continuidad del mismo préstamo físico entre reservas distintas solo aplica al mismo estudiante en el mismo día, cuando la primera termina exactamente al cierre de un turno y la siguiente comienza exactamente al inicio del turno consecutivo; no aplica de noche a mañana.

## Funcionalidades principales

- Registro público de estudiantes con email y contraseña de al menos 12 caracteres, sin reglas obligatorias de composición y sin privilegios de administrador.
- Alta y autorización de administradores desde el backend.
- Completar perfil con nombre, apellido y curso del catálogo aprobado antes de reservar.
- Reservar con fecha, inicio y duración compatibles con la cuadrícula de 15 minutos; las duraciones van de 15 minutos a cuatro horas. La reserva puede solicitarse con hasta 168 horas exactas de anticipación y, si el horario encaja en la cuadrícula, para un inicio dentro de los siguientes cinco minutos inclusive.
- Limitar a dos el número de reservas pendientes o en curso por estudiante; una reserva asigna una notebook y no se permite reservar dos notebooks para el mismo horario. Una reserva completada o cancelada libera el cupo inmediatamente.
- Asignar automáticamente una notebook disponible y mostrar su número, sin conflictos de disponibilidad, incluidas solicitudes simultáneas. No asignar notebooks fuera de servicio.
- Impedir reservas confirmadas superpuestas de la misma notebook.
- Consultar reservas, buscar estudiantes y consultar notebooks asignadas.
- Registrar la entrega física y la devolución —separadas de la reserva— guardando la fecha y hora del servidor.
- Cancelar automáticamente por falta de entrega registrada al final del intervalo propio en reservas de 15 minutos, o a los 20 minutos desde el inicio en reservas de 30 minutos o más; liberar la notebook asignada y contar el caso como falta.
- Permitir cancelar exactamente diez minutos antes del inicio o antes sin falta; a menos de diez minutos y después del inicio antes de la entrega, la cancelación cuenta como falta y libera la reserva/equipo. Después de la entrega solo la devolución administrativa libera el equipo. Una devolución anticipada completa la reserva y libera el equipo inmediatamente.
- Aplicar cinco minutos de tolerancia inclusiva a la devolución: hasta cinco minutos no es falta; más de cinco minutos suma una falta y genera la suspensión que corresponda según el ciclo de tres faltas.
- Dar al estudiante afectado por una demora superior a cinco minutos un plus fijo de diez minutos para usar en su próxima reserva. Si el cierre de turno reduce su tiempo de uso, conservarlo para una próxima reserva. El administrador lo ve al registrar la entrega y puede indicar que lo activa; el estudiante también lo ve en la reserva. Usarlo permite hasta diez minutos adicionales de tenencia física, no cambia los horarios registrados, se consume al usarlo y no se acumula. Si afecta al estudiante siguiente, se aplican las reglas habituales de demora y compensación. La cadena se limita al horario escolar.
- Contar faltas en ciclos de tres: primera y segunda implican siete días sin poder reservar; tercera implica 21 días y reinicia el ciclo. Cada nueva falta inicia el período de su posición en el ciclo; si se solapa con una suspensión activa, la restricción continúa hasta la fecha final más lejana y no se suman los períodos secuencialmente.
- Impedir nuevas reservas durante una suspensión sin cancelar reservas futuras ya confirmadas; las faltas de esas reservas siguen contabilizándose.
- Permitir al estudiante consultar su propio estado de faltas y suspensiones, sin acceder a penalizaciones de otros estudiantes.
- Permitir que el administrador corrija o retire faltas y ajuste o retire directamente la suspensión vigente aunque sigan faltas. El siguiente alta, corrección o retiro de una falta recalcula la suspensión desde las faltas vigentes y reemplaza el ajuste directo anterior. Conservar un historial de cambios administrativos; el motivo es opcional.
- Mantener el mismo equipo y el mismo préstamo físico entre tickets distintos únicamente si son del mismo estudiante y día, la primera reserva termina exactamente al cierre de un turno y la siguiente empieza exactamente al inicio del turno consecutivo. No registrar nueva entrega ni devolución entre ellas; no aplicar a noche y mañana. Si no se cumplen todas las condiciones, asignar las nuevas reservas con la regla de menor número disponible.
- Permitir que el administrador marque y desmarque equipos fuera de servicio al recibirlos de vuelta por un reporte de desperfecto. Mostrarlos en gris y excluirlos de nuevas asignaciones. Al deshabilitar un equipo, reasignar automáticamente sus reservas futuras a otros equipos disponibles; si no hay reemplazo, cancelar la reserva afectada sin falta ni penalización y avisar al estudiante que el equipo se averió y no quedan notebooks disponibles en ese horario.
- Asignar siempre la notebook disponible con el número menor.
- Mostrar el plus pendiente en la próxima reserva y al administrador al registrar la entrega; permitirle indicar que activa los diez minutos.
- Verificar en el backend las restricciones y penalizaciones enunciadas.

## Fuera de alcance

Hasta una decisión explícita, no entran al alcance: otros roles; que el estudiante elija una notebook concreta; verificación de email, recuperación de contraseña y notificaciones; reportes no pedidos; y estados que el pedido no haya definido. La administración de notebooks fuera de servicio y las reglas expresamente indicadas sobre faltas, cancelaciones, tardanzas y turnos sí forman parte de las reglas conocidas.

## Historias de usuario comprobables

- **Estudiante — reservar una notebook:** como estudiante con el perfil completo, quiero solicitar un intervalo permitido dentro de los límites conocidos, para obtener automáticamente una notebook disponible y conocer su número. Resultado comprobable: la reserva confirmada tiene una notebook asignada que no presenta un conflicto de disponibilidad.
- **Estudiante — conocer el equipo asignado:** como estudiante que reservó, quiero saber qué notebook me corresponde, para identificarla al retirarla. Resultado comprobable: se informa el número de la notebook asignada.
- **Estudiante — consultar sus reservas y penalizaciones:** como estudiante, quiero consultar mis reservas y mi propio estado de faltas y suspensiones, para conocer mi actividad sin acceder a datos de otras personas. Resultado comprobable: solo ve sus reservas y penalizaciones, y no puede obtener las de otros estudiantes.
- **Estudiante — reservar dentro de los turnos:** como estudiante, quiero reservar una notebook en uno de los turnos y en horarios compatibles con la cuadrícula, para usarla durante un intervalo permitido sin cruzar turnos con una sola reserva. Resultado comprobable: ninguna reserva individual cruza un cierre de turno.
- **Estudiante — continuar entre turnos consecutivos:** como estudiante con dos reservas en turnos consecutivos, quiero conservar el mismo equipo y préstamo físico cuando ambas reservas cumplen las condiciones de continuidad, para no repetir la entrega y devolución entre tickets. Resultado comprobable: solo si es el mismo estudiante y día, y los límites de las reservas coinciden exactamente con el cierre del turno y el inicio del consecutivo, se conserva el equipo sin registrar otra entrega o devolución; no ocurre entre noche y mañana.
- **Estudiante — conocer el vencimiento de retiro:** como estudiante con una reserva sin entrega registrada, quiero que el vencimiento aplicable se base en la duración reservada, para conocer cuándo se cancelará y contará una falta. Resultado comprobable: una reserva de 15 minutos vence al final de su intervalo; una de 30 minutos o más, a los 20 minutos desde el inicio; al vencer se cancela y libera el equipo.
- **Administrador — registrar el préstamo físico:** como administrador, quiero registrar la entrega y la devolución con la hora exacta, para dejar constancia de cuándo salió y volvió el equipo. Resultado comprobable: ambos eventos quedan registrados con fecha y hora del servidor y no se confunden con la reserva.
- **Administrador — marcar una notebook fuera de servicio:** como administrador, quiero marcar o rehabilitar un equipo reportado como defectuoso al recibirlo de vuelta, para excluirlo de nuevas asignaciones mientras no esté disponible. Resultado comprobable: el equipo queda fuera de servicio, se muestra en gris y sus reservas futuras se asignan a otros equipos disponibles; si no hay equipo de reemplazo, la reserva se cancela sin falta ni penalización y se informa al estudiante.
- **Administrador — aplicar un plus:** como administrador, quiero ver si una reserva incluye un plus pendiente y marcarlo al entregar la notebook, para que el estudiante reciba la compensación correspondiente. Resultado comprobable: el plus se muestra en la reserva y el administrador puede indicar que se activa al registrar la entrega.
- **Administrador — ajustar y recalcular suspensiones:** como administrador, quiero ajustar directamente una suspensión vigente y que los cambios posteriores de faltas vuelvan a calcularla, para mantener el estado administrativo conforme a las faltas vigentes. Resultado comprobable: el ajuste directo puede hacerse aunque sigan faltas; el siguiente alta, corrección o retiro de una falta recalcula desde las faltas vigentes y reemplaza el ajuste anterior; se conserva el historial con motivo opcional.
- **Administrador — conservar el estado ante un error:** como administrador, quiero recibir un aviso si falla el registro de una entrega o devolución, para saber que la operación no produjo cambios ni sanciones. Resultado comprobable: ante el fallo el estado previo permanece sin cambios, no se suma una sanción y se informa el error.
- **Administrador — consultar la operación:** como administrador, quiero visualizar reservas, buscar estudiantes y consultar notebooks asignadas, para supervisar el uso de los equipos. Resultado comprobable: puede acceder a esas consultas.

## Beneficios esperados

Reducir los errores y las duplicaciones del registro manual, y hacer explícita la disponibilidad al asignar un único equipo por intervalo confirmado. El estudiante conoce el número asignado. La entrega y la devolución quedan registradas con la hora del servidor, sin cargar esa hora a mano.

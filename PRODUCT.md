# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Estudiantes de ET28 que reservan notebooks y el encargado del establecimiento, representado en la aplicación por el rol ADMIN, que gestiona la operación física y administrativa.

## Product Purpose

Reemplazar la planilla manual por una plataforma que organice reservas de notebooks y deje registro confiable de su asignación, entrega y devolución.

## Positioning

La plataforma combina asignación automática de equipos con tickets de reserva separados del préstamo físico registrado por el encargado.

## Operating Context

El producto se utiliza en ET28, CABA. Los estudiantes consultan sus reservas y estado disciplinario; el encargado consulta la operación, entrega y recibe equipos, y administra inventario y registros disciplinarios.

## Capabilities and Constraints

- Los roles son estudiante y administrador; cada estudiante accede únicamente a sus propios datos.
- El inventario inicial contiene las notebooks 1–50. El alta o baja de equipos adicionales queda fuera del alcance inicial.
- Disponibilidad, reservas, préstamos, sanciones y compensaciones son autoritativos en el backend. La interfaz no debe alterar estas reglas.
- Las reglas funcionales completas y contratos vigentes permanecen en `idea.md`, `plan.md` y los README de cada aplicación.

## Brand Commitments

Para este rediseño, el usuario pidió una identidad institucional moderna, sobria y funcional; un fondo neutro claro, texto y acciones principales en pizarra profundo, un acento técnico discreto sin azul genérico por defecto, tipografía de interfaz con carácter y números de notebook monoespaciados. La interfaz debe evitar clichés visuales de productos generados por IA y usar microinteracciones sutiles.

## Refinamiento detectado en aceptación

En las pruebas finales de aceptación se detectó que, si bien el backend ya permitía levantar una suspensión enviando `suspendedUntil: null`, la interfaz no ofrecía una acción explícita para quitar una suspensión vigente. Se agregó el botón **"Quitar suspensión"** en la gestión disciplinaria del administrador, con confirmación y motivo opcional, que usa el mismo endpoint de ajuste (`PUT /api/admin/students/:studentId/suspension` con `null`), limpia `suspended_until` en `suspension_adjustments` y deja constancia en la auditoría append-only con actor y fecha.

## Product Principles

- Mostrar con claridad qué notebook corresponde y cuándo se usa.
- Mantener trazabilidad de cada entrega y devolución física.
- Presentar estados, sanciones y acciones con lenguaje claro para estudiantes y encargados.
- Respetar los permisos y la privacidad de cada rol.

## Accessibility & Inclusion

Los controles personalizados de selección requeridos para el rediseño deben poder operarse con teclado.

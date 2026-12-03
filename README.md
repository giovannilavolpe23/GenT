# ET28 · Gestión de notebooks

Aplicación web para que estudiantes del ET28 reserven notebooks y para que el personal encargado administre su entrega, devolución y disponibilidad.

## Problema que resuelve

Reemplaza el registro manual de reservas y préstamos. Asigna una notebook disponible a cada reserva y ayuda a evitar conflictos de horario, incluso cuando hay solicitudes simultáneas. También deja constancia de las entregas y devoluciones y permite consultar faltas, suspensiones y compensaciones.

## Usuarios y roles

- **Estudiante:** se registra, completa su perfil y solicita reservas. Consulta sus propias reservas y su estado de faltas y suspensiones.
- **Administrador:** representa al encargado del establecimiento. Consulta la operación, registra entregas y devoluciones, gestiona notebooks fuera de servicio y administra faltas y suspensiones.

El inventario inicial comprende 50 notebooks. El estudiante elige fecha, hora y duración dentro de las reglas aprobadas; la aplicación asigna automáticamente una notebook disponible. La reserva no es el préstamo físico: el préstamo comienza cuando el administrador registra la entrega y termina cuando registra la devolución.

Las reglas de turnos, cancelaciones, vencimientos, sanciones y compensaciones están detalladas en [idea.md](./idea.md). El estado y las etapas del trabajo se describen en [plan.md](./plan.md).

## Tecnologías

- Frontend: React, Vite y TypeScript.
- Backend: Node.js, Express y TypeScript.
- Persistencia: PostgreSQL mediante API REST.

Para instrucciones de ejecución e integración, consultá el [README del frontend](./frontend/README.md) y el [README del backend](./backend/README.md).

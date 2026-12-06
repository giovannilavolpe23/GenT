# Frontend de gestión de notebooks

## Requisitos y ejecución local

- Node.js 20.6 o posterior.
- Backend iniciado en `http://localhost:3000` y PostgreSQL configurado.

Desde este directorio:

```sh
npm install
npm run dev
```

Abrí `http://localhost:5173`. Vite usa ese origen fijo, permitido por el CORS local del backend. Para verificar tipos y compilación:

```sh
npm run typecheck
npm run build
```

El frontend consume directamente la API en `http://localhost:3000`; no requiere archivo `.env` ni contiene credenciales o secretos. La sesión usa JWT en `sessionStorage` y se limpia al cerrar sesión o al recibir una respuesta 401.

## Flujos disponibles

- **Autenticación:** registro público de estudiantes e inicio/cierre de sesión.
- **Estudiante:** consulta y actualización del perfil con el catálogo de cursos; creación, consulta y cancelación de reservas. La fecha se elige en un calendario con sábados y domingos deshabilitados, y el selector de hora ofrece intervalos válidos de 15 minutos dentro de los turnos y el límite de anticipación; también consulta faltas, suspensión y plus pendiente.
- **Administrador:** consulta de reservas y equipos; búsqueda de estudiantes por apellido o curso; consulta y corrección de faltas, ajuste de suspensión y lectura de auditoría; registro de entrega y devolución; activación opcional del plus durante la entrega; marca de notebook fuera de servicio al devolverla y rehabilitación posterior.

Se consumen los contratos REST documentados en `backend/README.md`. Los horarios se muestran e ingresan en `America/Argentina/Buenos_Aires`; las fechas se envían como ISO 8601 con zona horaria. La disponibilidad, la validez de reservas, las sanciones y las transiciones las decide el backend. La interfaz traduce los errores conocidos a mensajes en español y, ante códigos o mensajes desconocidos, muestra una respuesta genérica sin exponer texto técnico.

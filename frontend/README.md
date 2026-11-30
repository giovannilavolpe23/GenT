# Frontend de autenticación

## Requisitos

- Node.js 20.6 o posterior.
- Backend iniciado en `http://localhost:3000`.

## Ejecución local

Desde este directorio:

```sh
npm install
npm run dev
```

Abrí `http://localhost:5173`. Vite está fijado a `localhost:5173` y no cambia de puerto si ya está ocupado; el origen coincide con el CORS previsto por el backend.

Para verificar la compilación y los tipos:

```sh
npm run typecheck
npm run build
```

El frontend consume el backend directamente en `http://localhost:3000`. No requiere archivo `.env` ni contiene credenciales o secretos.

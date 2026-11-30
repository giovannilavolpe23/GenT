# Instrucciones generales

El alcance funcional inicial aprobado se documenta en `idea.md`; no se incorporan requisitos fuera de ese alcance. Los pendientes de `idea.md` deben resolverse antes de implementar las reglas afectadas. No se inicializa el frontend ni el backend ni se instalan dependencias antes de aprobar la etapa correspondiente. Una tecnología que no figure en este archivo solo puede proponerse, con consecuencias y preguntas; no queda adoptada hasta su aprobación.

## Stack y arquitectura aprobados

- TypeScript en frontend y backend.
- Frontend con React y Vite.
- Backend organizado en controllers, services y repositories.
- Comunicación entre frontend y backend mediante API REST.
- Persistencia en PostgreSQL.
- Autenticación con JWT y expiración de una hora.
- Backend ejecutado sobre Node.js LTS y servidor HTTP con Express.
- Acceso a PostgreSQL mediante `pg` y migraciones SQL con `node-pg-migrate`; no se adopta un ORM.
- Emisión y verificación de JWT con `jose`, firmado con HS256 y una clave secreta inyectada por el entorno.
- Hash de contraseñas con Argon2id.
- El primer administrador se provisiona mediante un comando CLI interno de un solo uso; no existe registro público con rol administrativo ni se versionan credenciales o secretos.
- Las fechas se almacenan en UTC y se muestran en la zona horaria del usuario. Para Argentina, la zona es `America/Argentina/Buenos_Aires`.
- La lógica de negocio reside en el backend. El frontend puede validar para mejorar el uso, pero no es la fuente de verdad.
- Se contempla concurrencia y consistencia de datos. El mecanismo concreto se decide al diseñar, con sus consecuencias explícitas.

## Criterios de implementación

- Se prioriza la funcionalidad por encima de los estilos visuales.
- El código debe ser simple, legible y mantenible.
- Se evitan abstracciones y dependencias innecesarias.
- No se toman decisiones importantes sin analizar sus consecuencias.
- Ante una ambigüedad, se pregunta antes de asumir.
- No se inventan requisitos.
- Si el pedido es analizar o planificar, no se implementa.
- Una tarea no se marca terminada sin verificar su resultado.
- Los identificadores de código (variables, funciones, clases y archivos) van en inglés.
- La comunicación y la documentación del proyecto van en español.

## Documentación

Antes de actuar, cada agente consulta este archivo y la documentación pertinente del proyecto. Si esa documentación no existe, lo informa y pregunta. No completa el vacío con suposiciones.

## Agentes y límites

| Agente | Responsabilidad | No hace sin autorización |
| --- | --- | --- |
| `analista` | Problema, usuarios, necesidades, requisitos, reglas de negocio, restricciones, historias y ambigüedades | Código, arquitectura técnica o elección de tecnologías |
| `arquitecto` | Arquitectura, carpetas, datos, relaciones, contratos de alto nivel, decisiones y riesgos | Implementar funcionalidades o dar por aprobada una tecnología nueva |
| `backend` | API REST, controllers, services, repositories, autenticación, autorización, validación, persistencia y contrato operativo de cada endpoint | Modificar el frontend o cambiar el contrato aprobado |
| `frontend` | React, Vite y TypeScript: componentes, páginas, formularios, navegación, validaciones de interfaz e integración con la API | Modificar el backend o trasladar la lógica de negocio al cliente |
| `tester` | Diseño y ejecución de pruebas; distinguir fallas potenciales de fallas reproducidas | Corregir código de producto |
| `revisor` | Auditoría independiente contra especificación, arquitectura, reglas y criterios de aceptación | Implementar correcciones o dar por válido el informe de otro agente sin inspección |

El arquitecto define el contrato de alto nivel entre frontend y backend. El backend especifica e implementa el contrato operativo de cada endpoint (método, ruta, parámetros, body, respuestas y errores) dentro de ese marco. Si falta definición, pregunta; no inventa el acuerdo.

## Forma de trabajar

- Cada agente se mantiene dentro de su responsabilidad.
- No modifica archivos ajenos a su responsabilidad sin autorización.
- Informa qué archivos consultó y cuáles modificó.
- Explica las decisiones relevantes, sus consecuencias y los riesgos que detecte.
- Informa problemas encontrados y preguntas pendientes.
- Es conciso, técnico y preciso. No produce documentación extensa ni repite información que ya está en la fuente consultada.
- Al cerrar, indica qué verificación hizo. Si no pudo verificar, dice por qué y no declara la tarea terminada.

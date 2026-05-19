# TurnoSmart Frontend

TurnoSmart es una aplicacion web para operar sistemas de turnos presenciales en sucursales, oficinas de atencion, clinicas, municipalidades, servicios tecnicos y otros puntos de servicio. El frontend esta construido en Angular y consume la API de TurnoSmart para administrar configuracion, usuarios, dispositivos, filas, tickets, ventanillas, reportes, auditoria y pantallas publicas.

## Estado del proyecto

El proyecto incluye una experiencia funcional para:

- Autenticacion de usuarios, refresh token, cierre de sesion con revocacion y proteccion por roles.
- Home operativo con resumen inicial y navegacion por modulos.
- Mantenedores base del sistema: sucursales, servicios, categorias, filas, horarios, feriados, modulos, totems, pantallas, motivos de pausa y catalogos de tickets.
- Administracion de usuarios, funcionarios, sedes, filas asignadas y dispositivos.
- Provisionamiento de dispositivos con paquete, QR, importacion de paquete, lectura de imagen QR y autollenado de codigo/secreto.
- Login independiente para totems y pantallas publicas con token de dispositivo.
- Consola de ventanilla para abrir/cerrar sesion, llamar tickets, rellamar, transferir, pausar, reanudar y supervisar filas.
- Bandeja de tickets con filtros, acciones operativas y exportacion.
- Emision de tickets desde totem y recepcion.
- Pantalla publica de llamados, sonido, pantalla completa, historial y conexion en tiempo real.
- Dashboard operativo con graficos Chart.js.
- Reportes operacionales y exportacion.
- Auditoria general y linea de tiempo operacional.
- Observabilidad funcional: dispositivos, sesiones, tickets atascados, colas pausadas, errores SignalR e impresion.
- Salud tecnica de API/BD y estados degradados para dispositivos.
- Cliente SignalR para eventos en tiempo real.
- Pantallas de error 403, 404 y sesion expirada.
- Perfil de usuario, edicion de cuenta y cambio de contrasena.

## Stack

- Angular 21
- TypeScript 5.9
- RxJS
- SignalR `@microsoft/signalr`
- Chart.js 4
- Vitest
- Angular CLI

## Requisitos

- Node.js compatible con Angular 21.
- npm 10 o superior.
- API de TurnoSmart disponible localmente.
- Certificado HTTPS local confiable si se usa la API en `https://localhost:7132`.

Archivos de configuracion:

- `src/environments/environment.ts`
- `src/environments/environment.development.ts`
- `proxy.conf.json`

## Instalacion

```bash
npm install
```

## Ejecucion local

```bash
npm start
```

La aplicacion se levanta normalmente en:

```text
http://localhost:4200
```

La API configurada por defecto es:

```text
https://localhost:7132/api
```

El hub SignalR configurado por defecto es:

```text
https://localhost:7132/hubs/turnos
```

## Build

```bash
npm run build
```

El resultado se genera en:

```text
dist/TurnoSmart
```

## Tests

```bash
npm test
```

## Scripts disponibles

| Script | Descripcion |
| --- | --- |
| `npm start` | Levanta Angular en modo desarrollo. |
| `npm run build` | Genera el build de produccion. |
| `npm run watch` | Compila en modo watch con configuracion de desarrollo. |
| `npm test` | Ejecuta las pruebas unitarias. |

## Estructura principal

```text
src/app
|-- administracion
|-- compartidos
|-- errores
|-- inicio
|-- mantenedores
|-- observabilidad
|-- operacion
|-- realtime
`-- seguridad
```

## Modulos destacados

### Seguridad

Incluye login, refresh token, interceptor de token, guards de sesion, guards por rol, pantalla 403, sesion expirada, perfil de usuario, cambio de contrasena y logout con revocacion.

### Mantenedores

Centraliza los CRUD de configuracion del sistema. Incluye selects con busqueda, filtros, acciones masivas, estados vacios, validaciones, proteccion de catalogos criticos y soporte para relaciones entre sede, fila, servicio, modulo, totem y pantalla.

### Administracion

Incluye administracion de usuarios, funcionarios y dispositivos. Permite vincular funcionarios con cuentas, asignar sedes y filas, provisionar totems/pantallas, regenerar secretos, generar paquetes de instalacion, QR y revisar estado realtime de dispositivos.

### Operacion de ventanilla

Incluye apertura y cierre de sesion de modulo, llamado de siguiente ticket, rellamado, inicio/finalizacion de atencion, no-show, cancelacion, transferencia, pausa/reanudacion de ventanilla, pausa/reanudacion de filas y timeline operativo.

### Tickets

Incluye bandeja operacional para ver tickets en distintos estados, filtros, detalle, acciones de flujo, transferencias y exportacion. Tambien contempla emision desde recepcion ademas del flujo publico de totem.

### Totem

Pantalla publica para dispositivos de emision. Usa autenticacion por dispositivo, modo pantalla completa, entrada touch para datos del cliente, validacion de conexion, bloqueo de emision en modo offline y reintentos controlados.

### Pantalla publica

Pantalla de sala para mostrar llamados recientes. Incluye modo cliente en pantalla completa, sonido, historial, estado de conexion, reintentos, cache local de ultimos llamados y eventos en tiempo real.

### Dashboard y reportes

El dashboard usa Chart.js para visualizar tickets emitidos, tiempos, resultados, productividad, SLA, ranking de servicios, horarios y estados operacionales. Reportes permite filtrar y exportar informacion operacional.

### Auditoria y observabilidad

Auditoria muestra eventos del sistema y linea de tiempo operacional por ticket, sesion o dispositivo. Observabilidad muestra salud funcional de dispositivos, sesiones abiertas, tickets atascados, colas pausadas y errores relevantes.

### Realtime

El modulo `realtime` encapsula SignalR. Escucha eventos como tickets emitidos, llamados, actualizados, transferidos, sesiones de modulo abiertas/cerradas, filas pausadas/reanudadas y dispositivos online/offline.

## Rutas principales

| Ruta | Uso |
| --- | --- |
| `/login` | Inicio de sesion de usuario. |
| `/inicio` | Panel inicial autenticado. |
| `/cuenta` | Perfil, datos personales y contrasena. |
| `/mantenedores/:tipo` | Mantenedores configurables del sistema. |
| `/administracion/usuarios` | Administracion de usuarios. |
| `/administracion/funcionarios` | Administracion operativa de funcionarios. |
| `/administracion/dispositivos` | Inventario y provisionamiento de dispositivos. |
| `/operacion/atencion` | Consola de ventanilla. |
| `/operacion/tickets` | Bandeja de tickets. |
| `/operacion/filas` | Control operacional de filas. |
| `/operacion/dashboard` | Dashboard operacional. |
| `/operacion/reportes` | Reportes y exportacion. |
| `/operacion/auditoria` | Auditoria y timeline operacional. |
| `/operacion/observabilidad` | Observabilidad funcional. |
| `/totem` | Pantalla publica de totem. |
| `/pantalla-publica` | Pantalla publica de llamados. |

## Configuracion de API

Para cambiar la URL de la API o del hub realtime, actualiza:

```ts
export const environment = {
  production: false,
  apiURL: 'https://localhost:7132/api',
  realtimeHubURL: 'https://localhost:7132/hubs/turnos'
};
```

El archivo `proxy.conf.json` existe para escenarios de desarrollo con proxy, pero por defecto los environments apuntan directo a la API HTTPS.

## Relacion con backend

Este repositorio corresponde al frontend Angular. Requiere la API de TurnoSmart para funcionar correctamente. El backend local esperado esta en:

```text
C:\Users\Jorge\source\repos\TurnoSmart
```

Los endpoints principales se consumen bajo:

```text
https://localhost:7132/api
```

La documentacion Swagger local se encuentra normalmente en:

```text
https://localhost:7132/swagger/index.html
```

Antes de probar flujos como ventanilla, emision de tickets, pantallas publicas, SignalR, reportes o provisionamiento de dispositivos, asegurate de que la API, la base de datos y las migraciones esten actualizadas.

## Convenciones del proyecto

- Los modulos estan organizados por dominio funcional.
- Los modelos TypeScript viven junto al modulo que los usa.
- Los servicios HTTP encapsulan el acceso a la API.
- Las vistas usan componentes standalone de Angular.
- Las rutas usan lazy loading.
- Los textos visibles estan escritos en espanol.
- Las acciones peligrosas deben usar modales de confirmacion, no `window.confirm`.
- Las pantallas publicas de dispositivo deben soportar estados offline/degradados.
- Los selects de relaciones deben usar endpoints `/api/selects/...` cuando existan.

## Comandos utiles

```bash
npm install
npm start
npm run build
npm test
```

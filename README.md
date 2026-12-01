# PitLane · seguimiento de reparaciones

Aplicación Android en Kotlin para la recepción y el seguimiento de reparaciones de vehículos, planteada para el taller **Servicio Eléctrico Freddy**. Reemplaza las fichas en papel: el cliente avisa la falla, el Jefe de Taller registra el ingreso con fotos, el técnico documenta los avances y el cliente sigue el estado hasta recibir su vehículo. El backend usa Firebase (Authentication, Firestore, Storage, Cloud Functions y Cloud Messaging).

Proyecto de un curso académico de desarrollo móvil.

<p align="center">
  <img src="capturas/recorrido.gif" width="270" alt="Recorrido por la app: panel del Jefe de Taller, avances del técnico y seguimiento del cliente">
</p>

## Capturas

| Jefe de Taller | Cliente | Técnico |
|:---:|:---:|:---:|
| <img src="capturas/jefe-panel.png" width="260" alt="Panel de órdenes del Jefe de Taller"> | <img src="capturas/cliente-estado-orden.png" width="260" alt="Estado de la orden visto por el cliente"> | <img src="capturas/tecnico-mis-ordenes.png" width="260" alt="Órdenes asignadas al técnico"> |
| Panel de órdenes | Estado de la orden | Órdenes asignadas |
| <img src="capturas/jefe-detalle-orden.png" width="260" alt="Detalle de una orden lista para recoger"> | <img src="capturas/cliente-linea-tiempo.png" width="260" alt="Línea de tiempo de la orden"> | <img src="capturas/tecnico-detalle-orden.png" width="260" alt="Detalle de la orden para el técnico"> |
| Detalle y entrega | Línea de tiempo | Detalle de la orden |
| <img src="capturas/jefe-solicitudes.png" width="260" alt="Solicitudes de atención pendientes"> | <img src="capturas/cliente-avisos.png" width="260" alt="Bandeja de avisos del cliente"> | <img src="capturas/tecnico-avances.png" width="260" alt="Hallazgos y trabajos registrados"> |
| Solicitudes pendientes | Avisos | Avances |

Las capturas se tomaron contra los emuladores locales de Firebase y todos sus datos son ficticios.

## Funciones principales

| Rol | Puede |
|---|---|
| **Jefe de Taller** | Ver el panel de órdenes (Ingresado, En reparación, Listo para recoger), atender solicitudes, buscar y registrar clientes, gestionar técnicos, registrar el ingreso con fotos, reenviar el aviso de vehículo listo y **entregar el vehículo** con conformidad del cliente. |
| **Cliente** | Registrarse, administrar su perfil y sus vehículos, enviar solicitudes de atención con fotos, seguir el estado de su orden (línea de tiempo, hallazgos, comprobante de ingreso y constancia de entrega) y recibir avisos. |
| **Técnico** | Ver las órdenes que tiene asignadas, iniciar la reparación, registrar hallazgos y trabajos realizados con fotos y marcar el vehículo como listo. |

**Cuentas y acceso**

- Confirmación del correo con un código de 6 dígitos, con opción de corregir un correo mal escrito antes de confirmarlo y sugerencia cuando el dominio parece equivocado.
- Contraseña con vigencia de 30 días y sin repetir la actual; recuperación con un código enviado por correo.
- Al escribir el DNI, los nombres y apellidos se completan solos (consulta con límite de uso).
- Avisos en la bandeja de la app y como notificación push aunque la app esté cerrada.

**Reglas de negocio**, entre otras:

- **RN-06:** solo el Jefe crea, edita, anula y entrega órdenes.
- **RN-07 / RN-08:** cada rol ve solo lo suyo (el Jefe todas las órdenes, el técnico las asignadas, el cliente las propias).
- **RN-13:** cada cambio de estado de una orden queda con fecha, hora y usuario.
- **RN-14:** una orden solo se entrega si tiene registrada la conformidad del cliente.

## Tecnologías

| Área | Tecnologías |
|---|---|
| App | Kotlin, vistas XML con ViewBinding, Fragments, ViewModel y `StateFlow` |
| Android | `minSdk` 26 (Android 8.0), `compileSdk` y `targetSdk` 37 |
| Bibliotecas | Lifecycle 2.10.0, Coroutines 1.11.0, Material Components 1.14.0, Lottie 6.7.1 |
| Compilación | Android Gradle Plugin 9.3.3, Gradle 9.5.0 |
| Firebase en la app | Firebase BoM 34.19.0: Authentication, Firestore, Storage, Functions y Messaging |
| Servidor | Cloud Functions en Node.js 22 (región `southamerica-west1`), `firebase-admin` 14.5.0, `firebase-functions` 7.4.0, Nodemailer 10.3.1 |
| Servicios externos | ApisPerú (consulta de DNI) y Gmail (envío de códigos), usados solo desde Cloud Functions |
| Pruebas | JUnit 4.13.2, test runner de Node.js, `@firebase/rules-unit-testing` 6.0.0 y emuladores de Firebase |

## Arquitectura

La app sigue **MVVM + Repository**. El patrón vive en una sola carpeta, `arquitectura/`, separado de `modelo/` y `util/`. Cada capa solo conoce a la de abajo.

![Diagrama de componentes](diagramas/diagrama-componentes.png)

| Capa | Carpeta | Contenido |
|---|---|---|
| Vista | `arquitectura/vista/` | Fragments y Activities con layouts XML y ViewBinding, por módulo |
| ViewModel | `arquitectura/viewmodel/` | Estado de pantalla con `StateFlow` |
| Repository | `arquitectura/repositorio/` e `impl/` | Interfaces `I*Repository` y sus implementaciones con las reglas de negocio |
| Fuentes de datos | `arquitectura/datasource/` y `firebase/` | Interfaces de acceso a datos y su implementación sobre Firebase |
| Fuera del patrón | `modelo/`, `util/` | Entidades y utilidades compartidas |

`Dependencias.kt` es la raíz de composición: el único lugar donde se decide qué implementación usa cada repositorio.

La seguridad no depende solo de la app: las reglas de Firestore y Storage limitan lo que cada rol puede leer y escribir, y las operaciones sensibles pasan por Cloud Functions. El detalle está en [`firebase/README.md`](firebase/README.md).

### Dependencias de cada repositorio

![Dependencias de los repositorios con las fuentes de datos](diagramas/diagrama-dependencias-repositorios.png)

### Despliegue

![Diagrama de despliegue](diagramas/diagrama-despliegue.png)

## Análisis y requisitos

**67 historias de usuario** (157 puntos), derivadas de tres procesos modelados en BPMN. Los requisitos salen de sus actividades marcadas en verde.

| Prioridad | Historias | Puntos |
|---|---|---|
| Must | 36 | 95 |
| Should | 26 | 54 |
| Could | 5 | 8 |
| **Total** | **67** | **157** |

Por rol: Jefe de Taller 28 · Cliente 22 · Técnico 9 · Todos 8.

<details>
<summary>Proceso 1 · Recepción del vehículo</summary>

![Proceso 1: recepción del vehículo](diagramas/proceso-1-recepcion-del-vehiculo.png)

</details>

<details>
<summary>Proceso 2 · Reparación del vehículo</summary>

![Proceso 2: reparación del vehículo](diagramas/proceso-2-reparacion-del-vehiculo.png)

</details>

<details>
<summary>Proceso 3 · Entrega del vehículo</summary>

![Proceso 3: entrega del vehículo](diagramas/proceso-3-entrega-del-vehiculo.png)

</details>

## Calidad

| Pruebas | Cantidad | Qué cubren |
|---|---|---|
| Unitarias de la app | 243 | Reglas de negocio de los repositorios (con una base de datos en memoria), mapeadores y alcance por rol, validadores y utilidades de texto |
| Reglas de seguridad | 171 | Reglas de Firestore y Storage en los emuladores |
| Cloud Functions | 102 | Funciones del servidor en los emuladores |

```bash
./gradlew :app:testDebugUnitTest                    # app
(cd firebase && npm install && npm test)            # reglas de seguridad
(cd firebase/functions && npm install && npm test)  # funciones
```

Las pruebas de `firebase/` requieren Node.js, Java y `firebase-tools`, y usan un proyecto de demostración.

## Cómo ejecutarla

**Requisitos:** Android Studio reciente, JDK 17 o superior y un emulador o teléfono con Android 8.0 (API 26) o superior.

1. Crea un proyecto de Firebase con una app Android de paquete `com.leosle.pitlane`.
2. Descarga su `google-services.json` en `app/` (no se versiona).
3. Configura y despliega las reglas, los índices y las funciones, y crea el primer Jefe de Taller, según [`firebase/README.md`](firebase/README.md).
4. Compila e instala:

```bash
./gradlew :app:assembleDebug     # compila
./gradlew :app:installDebug      # instala en el emulador o dispositivo conectado
```

La app no incluye un modo de demostración: necesita un backend de Firebase configurado. Desde la cuenta del Jefe se registran técnicos y clientes, y los clientes también pueden crear su cuenta desde la app.

## Estructura del repositorio

```
app/src/main/java/com/leosle/pitlane/
├─ arquitectura/
│  ├─ vista/            pantallas por módulo
│  ├─ viewmodel/        un ViewModel por módulo
│  ├─ repositorio/      interfaces I*Repository
│  │  └─ impl/          implementaciones con las reglas de negocio
│  └─ datasource/       interfaces de acceso a datos
│     └─ firebase/      implementación sobre Firebase
├─ modelo/              entidades, enumeraciones y proyecciones
├─ util/                resultado, validación, búsqueda, fechas, textos y reglas de acceso
├─ Dependencias.kt      raíz de composición
└─ AplicacionPitLane.kt
firebase/               reglas de seguridad, Cloud Functions y sus pruebas
diagramas/              imágenes de los procesos y de la arquitectura
capturas/               capturas de la app con datos ficticios
scripts/                generadores de diagramas
```

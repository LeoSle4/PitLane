Objetivo: autocompletar nombres a partir del DNI con ApisPerú y evitar que un correo mal escrito deje la cuenta inservible.
Rama: feat/modelo-datos-nosql (los agentes no ejecutan git; la entrega es por script). Pruebas: `./gradlew testDebugUnitTest assembleDebug` (JDK 25) y `cd firebase && npm test`, `cd firebase/functions && npm test` (emulador).

## Specs
- S1: "Escribes el DNI y una función del servidor consulta la API (la clave queda como secreto, nunca en la app)". Secreto `APISPERU_TOKEN`.
- S2: "Se rellenan los nombres; si la API falla, se pueden escribir a mano".
- S3: "Se limitan las consultas, para que nadie gaste tu cuota" (cuota gratuita: 1000 al mes).
- S4: en "Confirmar correo" se agrega "¿Escribiste mal tu correo? Corregirlo", que arregla el DNI atrapado.
- S5: "Se avisa de errores comunes, como `gmial.com`".
- Supuestos (no pedidos, a corregir si no aplican): S1, S2 y S5 aplican a los formularios que piden DNI o correo para crear una cuenta o un cliente; S4 exige la contraseña de la cuenta y solo funciona mientras el correo no esté verificado; el aviso de S5 no bloquea el envío. El formato de respuesta de ApisPerú (`GET https://dniruc.apisperu.com/api/v1/dni/{dni}?token=…` con `nombres`, `apellidoPaterno`, `apellidoMaterno`) NO está confirmado por su documentación: se comprueba con un token real.
- S6: "recuerda que todo debe estar alineado a las historias de usuario, agrega las historia de usuarios, y diagramas tambien". Historias nuevas con criterios y reglas de negocio para la consulta del DNI, sus límites, la corrección del correo y la sugerencia de dominio; contadores y tablas al día; todo comportamiento implementado trazable a una historia; diagramas afectados actualizados desde sus generadores.

## Tasks
- [x] T1 (S1-S3) delegado. Función de consulta, límites, script para probar el token y autocompletado en la app.
- [x] T2 (S4) delegado. Corrección del correo sin verificar (función y pantalla).
- [x] T3 (S5) delegado. Sugerencia de dominio mal escrito.
- [x] T4 (S6) delegado. Historias de usuario, diagramas y guías de exposición.

## Log
- L1 (2026-11-30) Usuario: "la api de sunat cuesta?, para poder conectarla y evitar el dni y tener eso del correo bien verificado ademas, que podemos hacer".
- L2 (2026-11-30) Propuesta de cinco puntos con ApisPerú. Usuario: "si, implementa los cinco con ApisPerú".
- L3 Ruta: un escritor delegado (contexto largo de la sesión). Riesgo: ítems 2 (cambio de correo sin sesión, función pública con secreto) y 3 (contrato nuevo). Falta que el usuario cree la cuenta y cargue el token.
- L4 (2026-11-30) Usuario: "recuerda que todo debe estar alineado a las historias de usuario, agrega las historia de usuarios, y diagramas tambien". Se agrega S6 y T4.
- L5: T1-T4 (S1-S6) hechas, sin commit. RED funciones 17 de 92 en fallo y app sin compilar; GREEN: `./gradlew testDebugUnitTest assembleDebug` BUILD SUCCESSFUL (237 pruebas, 0 fallos), `firebase npm test` 170/170, `functions npm test` 92/92 (emuladores y servicio simulado). T4: RN-18 a RN-20 y HU-T10 a HU-T13 (67 HU, 157 puntos), diagramas de despliegue, componentes y físico regenerados (SVG físico de Firestore parchado a mano), guías y firebase/README.md al día. Pendiente del usuario: token real, `probarDni.mjs`, secreto, TTL de `limitesDni` y despliegue; la presentación .pptx no se actualizó.
- L6: Corregidos los bloqueos B1-B5 de la verificación independiente, sin commit: la espera por dirección nunca se borra y hay 3 correcciones por cuenta en 24 h (60 s entre ellas); cerrojo por cuenta `cambiosCorreo/{uid}` para confirmar, restablecer y corregir; modal bloqueado al enviar y resultado en estado del ViewModel; consulta de DNI repetible y entregada a la vista recreada; 5 por hora y 10 al día por origen (IPv6 /64); `firebase.json` no empaqueta `.secret.local`. RED: 12 de 102 pruebas de funciones y la app sin compilar; las dos pruebas de carrera en paralelo ya pasaban antes. GREEN: funciones 102/102, reglas 171/171, `testDebugUnitTest assembleDebug` BUILD SUCCESSFUL (243 pruebas). Activar también la TTL de `cambiosCorreo`.
- L7 (2026-11-30) Verificador: B1-B5 resueltos sin bloqueantes nuevos; funciones 102/102, reglas 171/171, Android 243. Limitación: tres orígenes aún pueden agotar las 30 consultas diarias. Revisión nativa no ejecutada: `lens_context_budget_exceeded` (el candidato sin commit excede el presupuesto; se revisaría por commits).
- L8 (2026-11-30) Token real de ApisPerú probado (formato confirmado), `APISPERU_TOKEN` guardado, funciones desplegadas y app instalada en el emulador. Falta el ensayo en pantalla.

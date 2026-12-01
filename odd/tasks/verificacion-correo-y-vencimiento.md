Objetivo: confirmar el correo con un código antes del primer inicio de sesión, exigir cambio de contraseña cada 30 días, documentarlo y empezar con Firebase vacío.
Rama: feat/modelo-datos-nosql (el agente no hace commits; la entrega es por script). Pruebas: `./gradlew testDebugUnitTest` (JDK temurin-25) y `cd firebase && npm test` (emulador).

## Specs
- S1: "al crear una cuenta antes de poder iniciar sesion, confirme el correo y envie un codigo para recien poder inciiar seison luego de registrar".
- S2: "para recuperar contrasena, sea lo mismo ingresar el correo y llegue un codigo para que dentor de la app pueda cambiar la contrasena" (ya implementado en restablecer-contrasena-codigo.md; falta credencial de Gmail válida).
- S3: "la opcion de cambiar contrasena sea obligatoria cada 30 dias y funciona de la misma forma que recuperar contrasena".
- S4: "quiero que elimines todos los datos de firebase, para empezar de cero, hay muchos correo demo".
- S5: "recuerda ver tanto los diagramas, como documentacion como las historias de usuario para poder tener bien documentado todo".
- S6: "corrige que no se pueda repetir la contraseña vencida" (supuesto: solo se compara con la actual, no con anteriores; aplica también a recuperar contraseña).
- Supuestos (no pedidos, a corregir si no aplican): S1 y S3 aplican a todos los roles; el Jefe sembrado nace con el correo verificado; ambas reglas se exigen también en el servidor (funciones y reglas), no solo en la app; el código de verificación usa los mismos límites que el de restablecimiento.

## Tasks
- [x] T1 (S1, S3) inline. Servidor: código de verificación, función `verificarCorreo`, reclamo `contrasenaEn`, exigencia en funciones y reglas, script del Jefe. RED observado; reglas 169/169, funciones 71/71. Sin commit.
- [x] T2 (S1-S3) inline. App: pantalla de verificación tras registrarse, bloqueo de inicio de sesión sin verificar, cambio obligatorio al vencer. RED por compilación; 225 pruebas en verde y assembleDebug. Pantallas sin probar en emulador. Sin commit.
- [x] T3 (S5) inline. Historias de usuario, diagramas, guías y firebase/README. 63 HU; diagrama de despliegue regenerado. Pendiente: presentacion-pitlane.pptx sigue con 61 HU. Sin commit.
- [ ] T4 (S4) inline. Borrar datos de pitlane-ad951, desplegar y sembrar al Jefe. Requiere confirmación explícita del usuario.
- [x] T5 (S6) inline. `restablecerContrasena` rechaza la contraseña actual sin gastar el código ni renovar el plazo. Sin commit.

## Log
- L1 (2026-11-30) Usuario: "Hola, hoy venimos a desarrollar pitlane, lo que falta implementar es que quiero que al crear una cuenta antes de poder iniciar sesion, confirme el correo y envie un codigo para recien poder inciiar seison luego de registrar, luego para recuperar contrasena, sea lo mismo ingresar el correo y llegue un codigo para que dentor de la app pueda cambiar la contrasena, ademas la opcion de cambiar contrasena sea obligatoria cada 30 dias y funciona de la misma forma que recuperar contrasena, quiero que elimines todos los datos de firebase, para empezar de cero, hay muchos correo demo".
- L2 (2026-11-30) Usuario: "recuerda ver tanto los diagramas, como documentacion como las historias de usuario para poder tener bien documentado todo".
- L3 Riesgo: ítems 1 (borrado de datos) y 2 (autenticación y reglas).
- L4 (2026-11-30) T1-T3 hechas. Verificador independiente en curso. T4 espera confirmación. La credencial de Gmail guardada falla (535 BadCredentials): sin una válida no llega ningún código.
- L5 (2026-11-30) Verificador: B1 y B2 resueltos; app compilada y probada tras la corrección. Revisión nativa review-1e86357fcc70b6b5 aprobada y confirmada (usuario: "granted"). Pendientes no bloqueantes: R3-001 se puede repetir la contraseña actual (restablecer.js); R3-002 .idea con rutas del usuario (no incluir en el commit); R3-003 rotar la pantalla de verificación pierde el estado; R3-004 el vencimiento en la app usa el reloj del teléfono; R3-005 sin pruebas de la fuente Firebase ni de las pantallas; correo mal escrito al registrarse deja el DNI ocupado.
- L6 Siguiente: credencial de Gmail válida (usuario) y confirmación del borrado (T4).
- L7 (2026-11-30) Usuario: "Confirmo" (borrado y despliegue en pitlane-ad951). `scripts/borrarTodo.mjs` probado en emuladores (simulacro, proyecto equivocado y borrado). Falta la ruta de la clave de servicio; en producción no se ejecutó nada.
- L8 (2026-11-30) T4: borrados 15 cuentas, 9 colecciones y 5 archivos de pitlane-ad951; desplegadas 12 funciones, reglas e índices; simulacro posterior en cero. Pendiente del usuario: sembrar al Jefe, secretos de Gmail válidos y redesplegar funciones.
- L9 (2026-11-30) Usuario: "corrige que no se pueda repetir la contraseña vencida". RED observado en funciones.
- L10 (2026-11-30) Verificador S6: sin bloqueantes. Usuario: "granted". Revisión review-d26c2792d997ba51: R3-001 CRITICAL (una cuenta bloqueada por intentos no podía restablecer); corregido (cambia sin renovar el plazo), funciones 75/75, validada, aprobada y confirmada. Sin desplegar. Avisos no bloqueantes: R1-001 borrarTodo no exige las tres variables de emulador juntas; R1-002 correo mal escrito; R1-003 sembrarJefe; R3-002 restablecer.js; R3-003 a R3-005 app; R3-006 .idea.
- L11 (2026-11-30) En pitlane-ad951: código enviado, cliente verificado e ingreso correcto (21:43Z). El 535 previo era una credencial que no era contraseña de aplicación. Pendiente probar recuperar contraseña y técnico.

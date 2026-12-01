// Crea la cuenta del primer Jefe de Taller (nadie puede crearla desde la app). Se ejecuta una sola vez:
//
//   export GOOGLE_APPLICATION_CREDENTIALS=/ruta/fuera/del/repo/clave-de-servicio.json
//   read -s JEFE_CONTRASENA && export JEFE_CONTRASENA
//   JEFE_CORREO=... JEFE_NOMBRES=... JEFE_APELLIDOS=... JEFE_DNI=... JEFE_TELEFONO=... node scripts/sembrarJefe.mjs
//
// Con FIREBASE_AUTH_EMULATOR_HOST y FIRESTORE_EMULATOR_HOST definidos escribe en los emuladores.
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { normalizarCuenta, validarCuenta } from '../src/validacion.js';

const cuenta = normalizarCuenta({
  nombres: process.env.JEFE_NOMBRES, apellidos: process.env.JEFE_APELLIDOS, dni: process.env.JEFE_DNI,
  telefono: process.env.JEFE_TELEFONO, correo: process.env.JEFE_CORREO, contrasena: process.env.JEFE_CONTRASENA,
});
const error = validarCuenta(cuenta);
if (error) {
  console.error(`Datos inválidos: ${error}`);
  process.exit(1);
}

initializeApp({ projectId: process.env.GCLOUD_PROJECT ?? 'pitlane-ad951' });
const autenticacion = getAuth();
const bd = getFirestore();

const existente = await autenticacion.getUserByEmail(cuenta.correo).catch(() => null);
const registro = existente ?? await autenticacion.createUser({
  email: cuenta.correo, password: cuenta.contrasena, displayName: `${cuenta.nombres} ${cuenta.apellidos}`,
  emailVerified: true,
});
const id = existente?.customClaims?.usuarioId ?? `u-jefe-${bd.collection('usuarios').doc().id}`;
// El Jefe nace verificado. Su contraseña cuenta desde ahora solo si no tenía fecha: repetir el script no la renueva.
await autenticacion.updateUser(registro.uid, { emailVerified: true });
const contrasenaEn = existente?.customClaims?.contrasenaEn ?? Date.now();
await autenticacion.setCustomUserClaims(registro.uid, { usuarioId: id, rol: 'JEFE', contrasenaEn });
// El perfil y la reserva de su DNI (dnis/{dni}) van en la misma transacción: si el DNI ya es de otro usuario, no
// se escribe nada.
await bd.runTransaction(async (transaccion) => {
  const reserva = bd.collection('dnis').doc(cuenta.dni);
  const actual = await transaccion.get(reserva);
  if (actual.exists && actual.data().usuarioId !== id) {
    throw new Error(`El DNI ${cuenta.dni} ya pertenece a usuarios/${actual.data().usuarioId}`);
  }
  if (!actual.exists) transaccion.create(reserva, { usuarioId: id });
  transaccion.set(bd.collection('usuarios').doc(id), {
    nombres: cuenta.nombres, apellidos: cuenta.apellidos, dni: cuenta.dni, telefono: cuenta.telefono,
    correo: cuenta.correo, rol: 'JEFE', activo: true, tieneCuenta: true, authUid: registro.uid,
    acceso: FieldValue.arrayUnion(id),
  }, { merge: true });
});
console.log(`Jefe listo: ${cuenta.correo} (usuarioId ${id})`);

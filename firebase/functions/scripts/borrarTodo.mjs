// Borra TODOS los datos del proyecto: cuentas de Authentication, documentos de Firestore y archivos de Storage.
// No se puede deshacer. Por defecto solo cuenta lo que borraría:
//
//   export GOOGLE_APPLICATION_CREDENTIALS=/ruta/fuera/del/repo/clave-de-servicio.json
//   node scripts/borrarTodo.mjs                                  # simulacro: no borra
//   node scripts/borrarTodo.mjs --aplicar=<id-del-proyecto>      # borra; el id debe coincidir con el proyecto
//
// Con FIREBASE_AUTH_EMULATOR_HOST, FIRESTORE_EMULATOR_HOST y FIREBASE_STORAGE_EMULATOR_HOST actúa en los emuladores.
// Después hay que volver a crear al Jefe con sembrarJefe.mjs.
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

const proyecto = process.env.GCLOUD_PROJECT ?? 'pitlane-ad951';
const confirmado = process.argv.find((argumento) => argumento.startsWith('--aplicar='))?.split('=')[1];
if (confirmado !== undefined && confirmado !== proyecto) {
  console.error(`--aplicar=${confirmado} no coincide con el proyecto ${proyecto}. No se borró nada.`);
  process.exit(1);
}

initializeApp({ projectId: proyecto, storageBucket: `${proyecto}.firebasestorage.app` });
const autenticacion = getAuth();
const bd = getFirestore();
const deposito = getStorage().bucket();

async function cuentas() {
  const ids = [];
  let pagina;
  do {
    const lote = await autenticacion.listUsers(1000, pagina);
    ids.push(...lote.users.map((usuario) => usuario.uid));
    pagina = lote.pageToken;
  } while (pagina);
  return ids;
}

async function contar() {
  const colecciones = {};
  for (const coleccion of await bd.listCollections()) {
    colecciones[coleccion.id] = (await coleccion.listDocuments()).length;
  }
  const [archivos] = await deposito.getFiles();
  return { cuentas: (await cuentas()).length, colecciones, archivos: archivos.length };
}

console.log(`Proyecto ${proyecto}:`, await contar());
if (confirmado === undefined) {
  console.log(`Simulacro: no se borró nada. Para borrar: --aplicar=${proyecto}`);
  process.exit(0);
}

const ids = await cuentas();
for (let inicio = 0; inicio < ids.length; inicio += 1000) {
  const { failureCount, errors } = await autenticacion.deleteUsers(ids.slice(inicio, inicio + 1000));
  if (failureCount > 0) throw new Error(`No se borraron ${failureCount} cuentas: ${errors[0].error.message}`);
  // Authentication admite una llamada de borrado por segundo
  if (inicio + 1000 < ids.length) await new Promise((listo) => setTimeout(listo, 1100));
}
for (const coleccion of await bd.listCollections()) await bd.recursiveDelete(coleccion);
await deposito.deleteFiles();

console.log('Después de borrar:', await contar());

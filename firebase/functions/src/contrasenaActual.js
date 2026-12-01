import { HttpsError } from 'firebase-functions/https';
import * as logger from 'firebase-functions/logger';

/** Respuestas de Authentication que significan que la contraseña probada no es la de la cuenta. */
const NO_ES_LA_ACTUAL = ['INVALID_LOGIN_CREDENTIALS', 'INVALID_PASSWORD'];

/**
 * Lee la respuesta del inicio de sesión de prueba: `true` si la contraseña es la actual, `false` si no lo es, `null`
 * si Authentication bloqueó la cuenta por demasiados intentos y no se puede saber, e `undefined` ante cualquier otra
 * falla.
 */
export function interpretarRespuesta(aceptada, motivo = '') {
  if (aceptada) return true;
  if (NO_ES_LA_ACTUAL.includes(motivo)) return false;
  return motivo.startsWith('TOO_MANY_ATTEMPTS_TRY_LATER') ? null : undefined;
}

/**
 * Reclamos tras cambiar la contraseña: el plazo de 30 días se renueva solo si se comprobó que es distinta de la
 * anterior. Si no se pudo comprobar, el cambio vale (es la salida de una cuenta bloqueada) pero conserva el plazo.
 */
export const reclamosTrasCambio = (reclamos, repetida, ahora) =>
  (repetida === false ? { ...reclamos, contrasenaEn: ahora } : reclamos);

/**
 * Indica si [contrasena] es la contraseña actual de la cuenta, probando un inicio de sesión contra Authentication:
 * el Admin SDK no permite compararla y así no se guarda ninguna copia. Usa la clave web del proyecto
 * (`CLAVE_API_WEB`, en `functions/.env.<proyecto>`). Si no se puede comprobar, rechaza el cambio.
 */
export async function esContrasenaActual(correo, contrasena) {
  const emulador = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  const base = emulador ? `http://${emulador}/identitytoolkit.googleapis.com` : 'https://identitytoolkit.googleapis.com';
  const clave = process.env.CLAVE_API_WEB || (emulador ? 'clave-emulador' : '');
  let motivo = 'Falta CLAVE_API_WEB';
  if (clave) {
    try {
      const respuesta = await fetch(`${base}/v1/accounts:signInWithPassword?key=${encodeURIComponent(clave)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: correo, password: contrasena, returnSecureToken: false }),
        signal: AbortSignal.timeout(10_000),
      });
      motivo = respuesta.ok ? '' : (await respuesta.json()).error?.message ?? `HTTP ${respuesta.status}`;
      const resultado = interpretarRespuesta(respuesta.ok, motivo);
      if (resultado !== undefined) return resultado;
    } catch (error) {
      motivo = error.message;
    }
  }
  logger.error('No se pudo comparar con la contraseña actual', { motivo });
  throw new HttpsError('internal', 'No se pudo cambiar la contraseña. Inténtalo más tarde');
}

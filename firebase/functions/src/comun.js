import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/https';
import { setGlobalOptions } from 'firebase-functions/options';

/** Región de las funciones; la misma que Firestore. La app la usa en `REGION_FUNCIONES`. */
export const REGION = 'southamerica-west1';

// Cada módulo importa este archivo antes de declarar sus funciones, así que esto se ejecuta primero.
setGlobalOptions({ region: REGION, maxInstances: 5 });
initializeApp();

export const bd = getFirestore();
export const autenticacion = getAuth();
export { FieldValue, HttpsError, Timestamp };

/** Tiempo que vale una contraseña antes de exigir cambiarla; las reglas de Firestore y Storage usan el mismo. */
export const VIGENCIA_CONTRASENA_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Devuelve el usuarioId y el rol de quien llama. Rechaza si no tiene sesión con los reclamos del servidor, si no
 * verificó su correo o si su contraseña venció.
 */
export function sesion(request) {
  const token = request.auth?.token;
  if (!token || typeof token.usuarioId !== 'string' || typeof token.rol !== 'string') {
    throw new HttpsError('unauthenticated', 'Inicia sesión para continuar');
  }
  if (token.email_verified !== true) throw new HttpsError('unauthenticated', 'Confirma tu correo para continuar');
  if (!(Date.now() - token.contrasenaEn < VIGENCIA_CONTRASENA_MS)) {
    throw new HttpsError('unauthenticated', 'Tu contraseña venció. Cámbiala para continuar');
  }
  return { usuarioId: token.usuarioId, rol: token.rol };
}

/** Igual que [sesion], pero solo admite al Jefe de Taller. */
export function exigirJefe(request) {
  const datos = sesion(request);
  if (datos.rol !== 'JEFE') throw new HttpsError('permission-denied', 'Solo el Jefe de Taller puede hacer esto');
  return datos;
}

import { randomUUID } from 'node:crypto';
import * as logger from 'firebase-functions/logger';
import { ESPERA_ENTRE_PEDIDOS_MS } from './codigos.js';
import { bd, HttpsError, Timestamp } from './comun.js';

/**
 * Por cuenta (`cambiosCorreo/{uid}`, que la app no puede leer): el cerrojo que ordena las operaciones que dependen del
 * correo de la cuenta y las correcciones de correo de las últimas 24 horas.
 */
const cambios = bd.collection('cambiosCorreo');
const DIA_MS = 24 * 60 * 60 * 1000;
/** Mayor que el tiempo máximo de una función (60 s): un cerrojo solo vence si su dueño ya no puede estar escribiendo. */
const VIGENCIA_CERROJO_MS = 70 * 1000;
const MAXIMO_CORRECCIONES_POR_DIA = 3;

const MENSAJE_OCUPADA = 'Hay otro cambio de tu cuenta en curso. Inténtalo en unos segundos';
const MENSAJE_ESPERA = 'Espera un minuto antes de corregir el correo otra vez';
const MENSAJE_LIMITE = 'Alcanzaste el límite de correcciones de correo. Inténtalo mañana';

/** `expiraEn` es lo que usa la política TTL: pasados dos días ya no hay cerrojo ni correcciones que cuenten. */
const vencimiento = () => Timestamp.fromMillis(Date.now() + 2 * DIA_MS);

/** Ejecuta [operacion] sin que otra operación de la misma cuenta pueda correr a la vez; si ya hay una, rechaza. */
export async function conCuentaBloqueada(uid, operacion) {
  const registro = cambios.doc(uid);
  const dueno = randomUUID();
  await bd.runTransaction(async (transaccion) => {
    const actual = (await transaccion.get(registro)).data();
    if (actual?.hasta > Date.now()) throw new HttpsError('failed-precondition', MENSAJE_OCUPADA);
    transaccion.set(registro, { dueno, hasta: Date.now() + VIGENCIA_CERROJO_MS, expiraEn: vencimiento() }, { merge: true });
  });
  try {
    return await operacion();
  } finally {
    await bd.runTransaction(async (transaccion) => {
      if ((await transaccion.get(registro)).data()?.dueno === dueno) transaccion.update(registro, { hasta: 0 });
    }).catch((error) => logger.warn('No se pudo liberar la cuenta; el cerrojo vencerá solo', error));
  }
}

/**
 * Ejecuta la corrección de correo [corregir] si la cuenta no ha llegado a su límite: 3 en 24 horas y un minuto entre
 * una y otra. La corrección se anota antes de hacerla y se borra si falla, así las rechazadas no cuentan.
 */
export async function conCorreccionContada(uid, corregir) {
  const registro = cambios.doc(uid);
  const momento = Date.now();
  await bd.runTransaction(async (transaccion) => {
    const previas = ((await transaccion.get(registro)).data()?.correcciones ?? []).filter((m) => momento - m < DIA_MS);
    if (previas.length >= MAXIMO_CORRECCIONES_POR_DIA) throw new HttpsError('failed-precondition', MENSAJE_LIMITE);
    if (previas.some((m) => momento - m < ESPERA_ENTRE_PEDIDOS_MS)) {
      throw new HttpsError('failed-precondition', MENSAJE_ESPERA);
    }
    transaccion.set(registro, { correcciones: [...previas, momento], expiraEn: vencimiento() }, { merge: true });
  });
  try {
    return await corregir();
  } catch (error) {
    await bd.runTransaction(async (transaccion) => {
      const anotadas = (await transaccion.get(registro)).data()?.correcciones ?? [];
      transaccion.update(registro, { correcciones: anotadas.filter((m) => m !== momento) });
    }).catch((falla) => logger.warn('No se pudo descontar la corrección fallida', falla));
    throw error;
  }
}

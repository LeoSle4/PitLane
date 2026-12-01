import { createHmac } from 'node:crypto';
import { isIPv6 } from 'node:net';
import * as logger from 'firebase-functions/logger';
import { onCall } from 'firebase-functions/https';
import { defineSecret } from 'firebase-functions/params';
import { pedirDni, personaDe, URL_APISPERU } from './apisperu.js';
import { bd, HttpsError, Timestamp } from './comun.js';

/** Token de ApisPerú; se guarda como secreto y nunca llega a la app. */
const APISPERU_TOKEN = defineSecret('APISPERU_TOKEN');

/** La cuota gratuita es de 1000 consultas al mes: 30 al día no la superan. */
const MAXIMO_POR_DIA = 30;
/** Por origen (una IPv4 o una red IPv6 /64), para que nadie agote solo el límite diario de todos. */
const MAXIMO_POR_ORIGEN_Y_HORA = 5;
const MAXIMO_POR_ORIGEN_Y_DIA = 10;
const HORA_MS = 60 * 60 * 1000;
const DIA_MS = 24 * HORA_MS;
/** Perú no tiene horario de verano; el día del límite empieza a la medianoche de Lima. */
const DESFASE_LIMA_MS = -5 * HORA_MS;

const MENSAJE_LIMITE = 'Se alcanzó el límite de consultas de DNI. Inténtalo más tarde';
const MENSAJE_NO_ENCONTRADO = 'No encontramos ese DNI';
const MENSAJE_FALLA = 'No se pudo consultar el DNI en este momento';

/** En el emulador nunca se contacta al servicio real: se usa un servidor local de pruebas. */
const urlBase = () => (process.env.FUNCTIONS_EMULATOR === 'true'
  ? process.env.APISPERU_URL_BASE || 'http://127.0.0.1:5055'
  : URL_APISPERU);

/**
 * Dirección de quien llama. La red de Google agrega la verdadera al final de `x-forwarded-for`; lo anterior lo puede
 * inventar el cliente.
 */
function direccionDe(pedido) {
  const reenviadas = String(pedido.headers['x-forwarded-for'] ?? '').split(',').map((parte) => parte.trim()).filter(Boolean);
  return reenviadas.at(-1) ?? pedido.ip ?? 'desconocida';
}

/**
 * A quién se le cuentan las consultas: la dirección IPv4, o la red /64 de una IPv6, porque quien tiene una dispone de
 * todas sus direcciones. Una IPv4 escrita como IPv6 (`::ffff:a.b.c.d`) cuenta como IPv4.
 */
function origenDe(direccion) {
  if (!isIPv6(direccion)) return direccion;
  const mapeada = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(direccion);
  if (mapeada) return mapeada[1];
  const [izquierda, derecha] = direccion.split('%')[0].split('::');
  const grupos = (parte) => (parte ? parte.split(':') : []);
  const inicio = grupos(izquierda);
  const fin = grupos(derecha);
  // un final en forma IPv4 ocupa dos grupos
  const ocupados = inicio.length + fin.length + (fin.at(-1)?.includes('.') ? 1 : 0);
  const completos = derecha === undefined ? inicio : [...inicio, ...Array(8 - ocupados).fill('0'), ...fin];
  return `${completos.slice(0, 4).map((grupo) => parseInt(grupo, 16).toString(16)).join(':')}::/64`;
}

/**
 * Suma una consulta a los contadores del día y del origen en la hora y en el día, o rechaza sin sumar nada si alguno
 * está lleno. La IP se guarda cifrada con el token como clave, así no se puede recuperar probando direcciones.
 */
async function gastarCuota(direccion, clave) {
  const ahora = Date.now();
  const hora = Math.floor(ahora / HORA_MS);
  const dia = new Date(ahora + DESFASE_LIMA_MS).toISOString().slice(0, 10);
  const huella = createHmac('sha256', clave).update(origenDe(direccion)).digest('hex');
  const limites = bd.collection('limitesDni');
  const contadores = [
    { documento: limites.doc(`dia-${dia}`), maximo: MAXIMO_POR_DIA },
    { documento: limites.doc(`ip-${huella}-${hora}`), maximo: MAXIMO_POR_ORIGEN_Y_HORA },
    { documento: limites.doc(`ip-${huella}-${dia}`), maximo: MAXIMO_POR_ORIGEN_Y_DIA },
  ];
  // `expiraEn` es lo que usa la política TTL de Firestore para borrar los contadores que ya no cuentan
  const expiraEn = Timestamp.fromMillis(ahora + 2 * DIA_MS);
  await bd.runTransaction(async (transaccion) => {
    const actuales = await transaccion.getAll(...contadores.map(({ documento }) => documento));
    const cuentas = actuales.map((actual) => actual.data()?.cuenta ?? 0);
    if (contadores.some(({ maximo }, i) => cuentas[i] >= maximo)) throw new HttpsError('failed-precondition', MENSAJE_LIMITE);
    contadores.forEach(({ documento }, i) => transaccion.set(documento, { cuenta: cuentas[i] + 1, expiraEn }));
  });
}

function fallar(motivo) {
  logger.error('No se pudo consultar el DNI', { motivo });
  throw new HttpsError('failed-precondition', MENSAJE_FALLA);
}

/**
 * Nombres y apellidos de un DNI para rellenar los formularios. No exige sesión (se usa al registrarse), por eso
 * limita las consultas por origen y por día. No guarda nada de la persona consultada.
 */
export const consultarDni = onCall({ secrets: [APISPERU_TOKEN] }, async (request) => {
  const dni = request.data?.dni;
  if (typeof dni !== 'string' || !/^\d{8}$/.test(dni)) {
    throw new HttpsError('invalid-argument', 'El DNI debe tener 8 dígitos');
  }
  const token = APISPERU_TOKEN.value();
  if (!token) fallar('Falta APISPERU_TOKEN');
  await gastarCuota(direccionDe(request.rawRequest), token);

  let respuesta;
  let cuerpo;
  try {
    respuesta = await pedirDni(urlBase(), dni, token);
    cuerpo = respuesta.ok ? await respuesta.json() : null;
  } catch (error) {
    // solo el nombre del error: el mensaje podría incluir la dirección, que lleva el token
    if (error.name === 'TimeoutError') throw new HttpsError('failed-precondition', 'La consulta del DNI tardó demasiado');
    fallar(error.name);
  }
  if (respuesta.status === 404) throw new HttpsError('not-found', MENSAJE_NO_ENCONTRADO);
  if (!respuesta.ok) fallar(`HTTP ${respuesta.status}`);
  const persona = personaDe(cuerpo);
  if (!persona) throw new HttpsError('not-found', MENSAJE_NO_ENCONTRADO);
  return persona;
});

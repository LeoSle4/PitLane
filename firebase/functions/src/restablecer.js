import * as logger from 'firebase-functions/logger';
import { onCall } from 'firebase-functions/https';
import { defineSecret } from 'firebase-functions/params';
import nodemailer from 'nodemailer';
import {
  ESPERA_ENTRE_PEDIDOS_MS, VIGENCIA_MS, cifrarCodigo, evaluarCodigo, idDeCorreo, normalizarCorreo, nuevoCodigo,
} from './codigos.js';
import { conCorreccionContada, conCuentaBloqueada } from './cambiosCorreo.js';
import { esContrasenaActual, reclamosTrasCambio } from './contrasenaActual.js';
import { autenticacion, bd, FieldValue, HttpsError, Timestamp } from './comun.js';
import { correoEnUso } from './cuentas.js';
import { correoValido, validarContrasena } from './validacion.js';

/** Cuenta de Gmail del taller que envía los códigos y su contraseña de aplicación; se guardan como secretos. */
const CORREO_REMITENTE = defineSecret('CORREO_REMITENTE');
const CORREO_CLAVE_APP = defineSecret('CORREO_CLAVE_APP');
const CON_CORREO = { secrets: [CORREO_REMITENTE, CORREO_CLAVE_APP] };

const MENSAJE_VENCIDO = 'El código venció o no es válido. Pide uno nuevo';
/** Una sola respuesta para cuenta inexistente, contraseña errónea o correo ya verificado: no revela cuentas. */
const MENSAJE_SIN_CORRECCION = 'No se pudo corregir el correo. Revisa tu contraseña; si ya confirmaste tu correo, inicia sesión';
const MENSAJE_CORREO_REPETIDO = 'Este correo ya está registrado';

/**
 * Para qué sirve cada código: la colección donde se guarda (ninguna regla de Firestore la deja leer desde la app),
 * a qué cuentas se envía y qué dice el correo. Un código de un propósito no sirve para el otro.
 */
const RESTABLECER = {
  codigos: bd.collection('codigosRestablecimiento'),
  admite: () => true,
  accion: 'para cambiar la contraseña',
  aviso: 'Si no lo pediste, ignora este correo: tu contraseña no cambia.',
};
const VERIFICAR = {
  codigos: bd.collection('codigosVerificacion'),
  admite: (cuenta) => !cuenta.emailVerified,
  accion: 'para confirmar tu correo',
  aviso: 'Si no creaste una cuenta, ignora este correo.',
};

/** En el emulador no se envían correos: el código queda en el registro de la función para poder probar. */
async function enviarCodigo(correo, codigo, { accion, aviso }) {
  if (process.env.FUNCTIONS_EMULATOR === 'true') {
    logger.info(`Código ${accion} (solo en el emulador)`, { correo, codigo });
    return;
  }
  const remitente = CORREO_REMITENTE.value();
  const transporte = nodemailer.createTransport({ service: 'gmail', auth: { user: remitente, pass: CORREO_CLAVE_APP.value() } });
  await transporte.sendMail({
    from: `"Servicio Eléctrico Freddy" <${remitente}>`,
    to: correo,
    subject: `${codigo} es tu código ${accion}`,
    text: `Tu código ${accion} es ${codigo}. Vence en 10 minutos.\n\n${aviso}`,
    html: `<p>Tu código ${accion} es:</p><p style="font-size:28px;font-weight:bold;letter-spacing:6px">${codigo}</p>`
      + `<p>Vence en 10 minutos.</p><p>${aviso}</p>`,
  });
}

function correoRecibido(datos) {
  const correo = normalizarCorreo(datos?.correo);
  if (!correoValido(correo)) throw new HttpsError('invalid-argument', 'Ingresa un correo válido');
  return correo;
}

function codigoRecibido(datos) {
  const codigo = typeof datos?.codigo === 'string' ? datos.codigo.trim() : '';
  if (!/^\d{6}$/.test(codigo)) throw new HttpsError('invalid-argument', 'Escribe el código de 6 dígitos');
  return codigo;
}

/**
 * Envía un código de 6 dígitos al correo. Responde igual exista o no la cuenta, para no revelar qué correos están
 * registrados, y no deja pedir otro código antes de un minuto.
 */
async function pedirCodigo(datos, proposito) {
  const correo = correoRecibido(datos);
  const registro = proposito.codigos.doc(idDeCorreo(correo));
  const ahora = Date.now();
  const codigo = nuevoCodigo();
  await bd.runTransaction(async (transaccion) => {
    const previo = await transaccion.get(registro);
    if (previo.exists && ahora - previo.data().enviadoEn < ESPERA_ENTRE_PEDIDOS_MS) {
      throw new HttpsError('failed-precondition', 'Espera un minuto antes de pedir otro código');
    }
    // `expiraEn` es lo que usa la política TTL de Firestore: un día después de vencer el código, que ya no sirve para nada
    transaccion.set(registro, {
      hash: cifrarCodigo(correo, codigo), expira: ahora + VIGENCIA_MS,
      expiraEn: Timestamp.fromMillis(ahora + VIGENCIA_MS + 86_400_000), intentos: 0, enviadoEn: ahora,
    });
  });
  const cuenta = await autenticacion.getUserByEmail(correo).catch(() => null);
  if (cuenta && !cuenta.disabled && proposito.admite(cuenta)) {
    try {
      await enviarCodigo(correo, codigo, proposito);
    } catch (error) {
      logger.error('No se pudo enviar el código', error);
      await registro.delete();
      throw new HttpsError('internal', 'No se pudo enviar el correo. Inténtalo más tarde');
    }
  }
  return { enviado: true };
}

/** Lo que queda de un código gastado o invalidado: no sirve, pero conserva `enviadoEn`, la espera de la dirección. */
const SIN_CODIGO = { hash: '', expira: 0 };

/**
 * Gasta el código y devuelve la cuenta del correo y el registro gastado. Cada código fallido suma un intento; al
 * acertar, el código deja de servir.
 */
async function canjearCodigo(correo, codigo, proposito) {
  const registro = proposito.codigos.doc(idDeCorreo(correo));
  let gastado;
  const resultado = await bd.runTransaction(async (transaccion) => {
    const documento = await transaccion.get(registro);
    const evaluacion = evaluarCodigo(documento.exists ? documento.data() : null, correo, codigo, Date.now());
    if (evaluacion === 'incorrecto') transaccion.update(registro, { intentos: FieldValue.increment(1) });
    if (evaluacion === 'valido') {
      gastado = documento.data();
      transaccion.update(registro, SIN_CODIGO);
    }
    return evaluacion;
  });
  if (resultado === 'incorrecto') throw new HttpsError('invalid-argument', 'El código no es correcto');
  if (resultado === 'agotado') throw new HttpsError('failed-precondition', 'Superaste los intentos. Pide un código nuevo');
  if (resultado === 'vencido') throw new HttpsError('failed-precondition', MENSAJE_VENCIDO);

  const cuenta = await autenticacion.getUserByEmail(correo).catch(() => null);
  if (!cuenta) throw new HttpsError('failed-precondition', MENSAJE_VENCIDO);
  if (cuenta.disabled) throw new HttpsError('failed-precondition', 'Tu cuenta está desactivada. Comunícate con el taller');
  // se devuelve solo si desde entonces no se pidió otro
  const devolver = () => bd.runTransaction(async (transaccion) => {
    const actual = (await transaccion.get(registro)).data();
    if (actual?.hash === '' && actual.enviadoEn === gastado.enviadoEn) transaccion.set(registro, gastado);
  }).catch((error) => logger.warn('No se pudo devolver el código', error));
  return { cuenta, devolver };
}

/**
 * Canjea el código del [correo] y ejecuta [aplicar] con su cuenta, bloqueada para que su correo no cambie mientras
 * tanto. Solo continúa si el correo actual de la cuenta sigue siendo el del código.
 */
async function conCodigoCanjeado(correo, codigo, proposito, aplicar) {
  const encontrada = await autenticacion.getUserByEmail(correo).catch(() => null);
  if (!encontrada) {
    // se canjea igual para responder lo mismo que antes ante un código errado o vencido
    await canjearCodigo(correo, codigo, proposito);
    throw new HttpsError('failed-precondition', MENSAJE_VENCIDO);
  }
  return conCuentaBloqueada(encontrada.uid, async () => {
    const actual = await autenticacion.getUser(encontrada.uid);
    if (actual.email !== correo) throw new HttpsError('failed-precondition', MENSAJE_VENCIDO);
    return aplicar(await canjearCodigo(correo, codigo, proposito));
  });
}

/** Código para cambiar la contraseña: porque se olvidó o porque venció. */
export const solicitarCodigo = onCall(CON_CORREO, (request) => pedirCodigo(request.data, RESTABLECER));

/** Código para confirmar el correo de una cuenta recién creada. */
export const solicitarCodigoVerificacion = onCall(CON_CORREO, (request) => pedirCodigo(request.data, VERIFICAR));

/** Marca el correo como verificado si el código es correcto y sigue vigente. */
export const verificarCorreo = onCall(async (request) => {
  const correo = correoRecibido(request.data);
  return conCodigoCanjeado(correo, codigoRecibido(request.data), VERIFICAR, async ({ cuenta }) => {
    await autenticacion.updateUser(cuenta.uid, { emailVerified: true });
    return { verificado: true };
  });
});

/**
 * Cambia la contraseña si el código es correcto y sigue vigente: renueva su plazo de 30 días, da el correo por
 * verificado (el código llegó a él) y cierra las demás sesiones de la cuenta. No admite repetir la contraseña actual;
 * en ese caso el código se devuelve para volver a intentarlo. Si la cuenta está bloqueada por intentos y no se puede
 * comparar, cambia la contraseña sin renovar el plazo.
 */
export const restablecerContrasena = onCall(async (request) => {
  const correo = correoRecibido(request.data);
  const codigo = codigoRecibido(request.data);
  const contrasena = typeof request.data?.contrasena === 'string' ? request.data.contrasena : '';
  const errorContrasena = validarContrasena(contrasena);
  if (errorContrasena) throw new HttpsError('invalid-argument', errorContrasena);

  // La contraseña se compara solo después de acertar el código: sin él no se puede usar para adivinarla
  return conCodigoCanjeado(correo, codigo, RESTABLECER, async ({ cuenta, devolver }) => {
    const repetida = await esContrasenaActual(correo, contrasena).catch(async (error) => {
      await devolver();
      throw error;
    });
    if (repetida) {
      await devolver();
      throw new HttpsError('invalid-argument', 'La contraseña nueva debe ser distinta de la actual');
    }
    await autenticacion.updateUser(cuenta.uid, { password: contrasena, emailVerified: true });
    await autenticacion.setCustomUserClaims(cuenta.uid, reclamosTrasCambio(cuenta.customClaims, repetida, Date.now()));
    await autenticacion.revokeRefreshTokens(cuenta.uid);
    return { restablecida: true };
  });
});

/**
 * Cuenta habilitada y sin verificar del [correo] cuya contraseña es [contrasena]; en cualquier otro caso, incluida una
 * comprobación que no se pudo hacer, rechaza con el mismo mensaje.
 */
async function cuentaCorregible(correo, contrasena) {
  const cuenta = await autenticacion.getUserByEmail(correo).catch(() => null);
  if (cuenta && !cuenta.disabled && !cuenta.emailVerified && cuenta.customClaims?.usuarioId && contrasena
    && (await esContrasenaActual(correo, contrasena).catch(() => null)) === true) {
    return cuenta;
  }
  throw new HttpsError('failed-precondition', MENSAJE_SIN_CORRECCION);
}

/**
 * Cambia el correo de la cuenta y de su perfil. Si el perfil no se puede actualizar, la cuenta recupera el correo
 * anterior para que ambos sigan coincidiendo.
 */
async function cambiarCorreo(cuenta, anterior, nuevo) {
  const { usuarioId } = cuenta.customClaims;
  if (await correoEnUso(nuevo, usuarioId)) throw new HttpsError('already-exists', MENSAJE_CORREO_REPETIDO);
  try {
    await autenticacion.updateUser(cuenta.uid, { email: nuevo, emailVerified: false });
  } catch (error) {
    if (error.code === 'auth/email-already-exists') throw new HttpsError('already-exists', MENSAJE_CORREO_REPETIDO);
    throw error;
  }
  try {
    await bd.collection('usuarios').doc(usuarioId).update({ correo: nuevo });
  } catch (error) {
    await autenticacion.updateUser(cuenta.uid, { email: anterior, emailVerified: false })
      .catch((falla) => logger.error('La cuenta quedó con un correo distinto al de su perfil', { usuarioId, falla: falla.code }));
    logger.error('No se pudo guardar el correo en el perfil', error);
    throw new HttpsError('internal', 'No se pudo corregir el correo. Inténtalo más tarde');
  }
}

/** Invalida el código guardado en [registro], si lo hay. */
const invalidarCodigo = (registro) => bd.runTransaction(async (transaccion) => {
  if ((await transaccion.get(registro)).exists) transaccion.update(registro, SIN_CODIGO);
});

/**
 * Corrige un correo mal escrito de una cuenta sin verificar, comprobando su contraseña, con la cuenta bloqueada y un
 * límite de correcciones. Invalida los códigos del correo anterior (se enviaron a una dirección que no es de la
 * persona) sin perder su espera, y envía uno de verificación al nuevo, con los mismos límites que cualquier pedido. `codigoEnviado` es falso si no se pudo enviar: el correo ya quedó corregido y el
 * código se puede volver a pedir.
 */
export const corregirCorreo = onCall(CON_CORREO, async (request) => {
  const correo = correoRecibido(request.data);
  const nuevo = correoRecibido({ correo: request.data?.correoNuevo });
  const contrasena = typeof request.data?.contrasena === 'string' ? request.data.contrasena : '';
  const cuenta = await cuentaCorregible(correo, contrasena);
  if (nuevo === correo) throw new HttpsError('invalid-argument', 'El correo nuevo debe ser distinto del actual');
  await conCuentaBloqueada(cuenta.uid, async () => {
    // pudo cambiar o confirmarse mientras se comprobaba la contraseña
    const actual = await autenticacion.getUser(cuenta.uid);
    if (actual.email !== correo || actual.emailVerified || actual.disabled) {
      throw new HttpsError('failed-precondition', MENSAJE_SIN_CORRECCION);
    }
    await conCorreccionContada(cuenta.uid, () => cambiarCorreo(actual, correo, nuevo));
    await Promise.all([VERIFICAR, RESTABLECER].map(({ codigos }) => invalidarCodigo(codigos.doc(idDeCorreo(correo)))))
      .catch((error) => logger.warn('No se pudieron invalidar los códigos del correo anterior', error));
  });
  const codigoEnviado = await pedirCodigo({ correo: nuevo }, VERIFICAR).then(() => true, () => false);
  return { corregido: true, codigoEnviado };
});

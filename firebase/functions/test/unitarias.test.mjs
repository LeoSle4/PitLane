import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { avisoDeOrden } from '../src/avisos.js';
import { interpretarRespuesta, reclamosTrasCambio } from '../src/contrasenaActual.js';
import { normalizarHistorial } from '../src/historial.js';
import { mensajePush, tokenInvalido, tokensParaBorrar } from '../src/push.js';
import { normalizarCuenta, validarCuenta } from '../src/validacion.js';

const valida = () => ({
  nombres: 'Ana', apellidos: 'Torres', dni: '12345678', telefono: '987654321', correo: 'ana@correo.com', contrasena: 'Clave1234',
});

describe('validarCuenta', () => {
  it('acepta una cuenta válida', () => {
    assert.equal(validarCuenta(valida()), null);
  });

  it('rechaza cada campo inválido con el mensaje de la app', () => {
    assert.equal(validarCuenta({ ...valida(), nombres: '' }), 'Ingresa los nombres');
    assert.equal(validarCuenta({ ...valida(), apellidos: '' }), 'Ingresa los apellidos');
    assert.equal(validarCuenta({ ...valida(), dni: '1234567' }), 'El DNI debe tener 8 dígitos');
    assert.equal(validarCuenta({ ...valida(), dni: '1234567a' }), 'El DNI debe tener 8 dígitos');
    assert.equal(validarCuenta({ ...valida(), telefono: '887654321' }), 'El celular debe tener 9 dígitos y empezar con 9');
    assert.equal(validarCuenta({ ...valida(), telefono: '98765432' }), 'El celular debe tener 9 dígitos y empezar con 9');
    assert.equal(validarCuenta({ ...valida(), correo: 'sin-arroba' }), 'Ingresa un correo válido');
    assert.equal(validarCuenta({ ...valida(), contrasena: 'corta1' }), 'Mínimo 8 caracteres, con una letra y un número');
    assert.equal(validarCuenta({ ...valida(), contrasena: 'sololetras' }), 'Mínimo 8 caracteres, con una letra y un número');
    assert.equal(validarCuenta({ ...valida(), contrasena: '1234567890' }), 'Mínimo 8 caracteres, con una letra y un número');
  });

  it('normaliza espacios y descarta valores que no son texto', () => {
    const cuenta = normalizarCuenta({ ...valida(), nombres: '  Ana ', dni: 12345678, correo: ' ana@correo.com ' });
    assert.equal(cuenta.nombres, 'Ana');
    assert.equal(cuenta.dni, '');
    assert.equal(cuenta.correo, 'ana@correo.com');
    assert.deepEqual(normalizarCuenta(undefined), { nombres: '', apellidos: '', dni: '', telefono: '', correo: '', contrasena: '' });
  });
});

describe('avisoDeOrden', () => {
  const orden = (estado, extra = {}) => ({ numero: 'ORD-0001', estado, avisosEnviados: 0, ...extra });

  it('avisa el ingreso de una orden nueva', () => {
    assert.deepEqual(avisoDeOrden(null, orden('INGRESADO'), 'ABC-123'),
      { titulo: 'Vehículo ingresado', mensaje: 'Tu vehículo ABC-123 fue ingresado. Orden ORD-0001' });
  });

  it('avisa los cambios a En reparación, Listo y Anulada', () => {
    assert.equal(avisoDeOrden(orden('INGRESADO'), orden('EN_REPARACION'), 'ABC-123').titulo, 'Vehículo en reparación');
    assert.equal(avisoDeOrden(orden('EN_REPARACION'), orden('LISTO'), 'ABC-123').mensaje, 'Tu vehículo ABC-123 está listo para recoger');
    assert.equal(avisoDeOrden(orden('INGRESADO'), orden('ANULADA'), 'ABC-123').mensaje, 'Tu orden ORD-0001 fue anulada');
  });

  it('no avisa al entregar ni cuando nada relevante cambia', () => {
    assert.equal(avisoDeOrden(orden('LISTO'), orden('ENTREGADO'), 'ABC-123'), null);
    assert.equal(avisoDeOrden(orden('INGRESADO'), orden('INGRESADO', { falla: 'otra' }), 'ABC-123'), null);
  });

  it('avisa de nuevo cuando se reenvía el aviso de listo', () => {
    const reenviada = avisoDeOrden(orden('LISTO', { avisosEnviados: 1 }), orden('LISTO', { avisosEnviados: 2 }), 'ABC-123');
    assert.equal(reenviada.titulo, 'Vehículo listo');
    assert.equal(avisoDeOrden(orden('EN_REPARACION', { avisosEnviados: 0 }), orden('EN_REPARACION', { avisosEnviados: 1 }), 'ABC-123'), null);
  });
});

describe('normalizarHistorial', () => {
  it('completa con null las claves opcionales que le faltan a una entrada antigua y avisa del cambio', () => {
    const { historial, cambio } = normalizarHistorial([
      { estado: 'INGRESADO', fechaHora: 1, usuarioId: 'j1' },
      { estado: 'ANULADA', fechaHora: 2, usuarioId: 'j1', motivo: 'Duplicada' },
    ]);
    assert.equal(cambio, true);
    assert.deepEqual(historial, [
      { estado: 'INGRESADO', fechaHora: 1, usuarioId: 'j1', motivo: null, usuarioNombre: null },
      { estado: 'ANULADA', fechaHora: 2, usuarioId: 'j1', motivo: 'Duplicada', usuarioNombre: null },
    ]);
  });

  it('deja igual un historial completo, y no toca valores ni el orden', () => {
    const completo = [{ estado: 'INGRESADO', fechaHora: 1, usuarioId: 'j1', motivo: null, usuarioNombre: 'Ana' }];
    const { historial, cambio } = normalizarHistorial(completo);
    assert.equal(cambio, false);
    assert.deepEqual(historial, completo);
  });

  it('no cambia lo que no es un historial', () => {
    assert.deepEqual(normalizarHistorial(undefined), { historial: undefined, cambio: false });
    assert.deepEqual(normalizarHistorial([]), { historial: [], cambio: false });
    assert.deepEqual(normalizarHistorial([null, 'x']), { historial: [null, 'x'], cambio: false });
  });
});

describe('push FCM', () => {
  it('arma un mensaje solo de datos, con textos y prioridad alta', () => {
    const mensaje = mensajePush(['t1', 't2'], 'n-e1', { titulo: 'Vehículo listo', mensaje: 'ABC-123 está listo' }, 'o1', true);
    assert.deepEqual(mensaje, {
      tokens: ['t1', 't2'],
      data: { orden_id: 'o1', notificacion_id: 'n-e1', es_ingreso: 'true', titulo: 'Vehículo listo', mensaje: 'ABC-123 está listo' },
      android: { priority: 'high' },
    });
    assert.equal(mensaje.notification, undefined);
    assert.equal(mensajePush(['t'], 'n-e2', { titulo: 'a', mensaje: 'b' }, 'o1', false).data.es_ingreso, 'false');
  });

  it('solo trata como inválidos los tokens no registrados o mal formados', () => {
    assert.equal(tokenInvalido('messaging/registration-token-not-registered'), true);
    assert.equal(tokenInvalido('messaging/invalid-registration-token'), true);
    assert.equal(tokenInvalido('messaging/internal-error'), false);
    assert.equal(tokenInvalido(undefined), false);
  });

  it('elige para borrar solo los tokens rechazados por inválidos', () => {
    const respuestas = [
      { success: true },
      { success: false, error: { code: 'messaging/registration-token-not-registered' } },
      { success: false, error: { code: 'messaging/server-unavailable' } },
      { success: false, error: { code: 'messaging/invalid-registration-token' } },
    ];
    assert.deepEqual(tokensParaBorrar(['a', 'b', 'c', 'd'], respuestas), ['b', 'd']);
  });
});

describe('comparar con la contraseña actual', () => {
  it('distingue la actual, otra distinta y una cuenta bloqueada por intentos', () => {
    assert.equal(interpretarRespuesta(true), true);
    assert.equal(interpretarRespuesta(false, 'INVALID_LOGIN_CREDENTIALS'), false);
    assert.equal(interpretarRespuesta(false, 'INVALID_PASSWORD'), false);
    assert.equal(interpretarRespuesta(false, 'TOO_MANY_ATTEMPTS_TRY_LATER : Access disabled'), null);
    assert.equal(interpretarRespuesta(false, 'API_KEY_INVALID'), undefined);
  });

  it('el plazo de 30 días solo se renueva si se comprobó que la contraseña es distinta', () => {
    const reclamos = { usuarioId: 'c1', rol: 'CLIENTE', contrasenaEn: 1 };
    assert.deepEqual(reclamosTrasCambio(reclamos, false, 500), { ...reclamos, contrasenaEn: 500 });
    assert.deepEqual(reclamosTrasCambio(reclamos, null, 500), reclamos);
  });
});

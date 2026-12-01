/** Servicio de ApisPerú que devuelve los nombres de una persona a partir de su DNI. */
export const URL_APISPERU = 'https://dniruc.apisperu.com';

/** Tiempo máximo que se espera la respuesta de ApisPerú. */
export const ESPERA_APISPERU_MS = 8_000;

/**
 * Pide a ApisPerú los datos del [dni]. La dirección lleva el token: no se registra ni se devuelve nunca.
 * Entrega la respuesta HTTP tal cual y falla si no llega a tiempo.
 */
export const pedirDni = (base, dni, token) =>
  fetch(`${base}/api/v1/dni/${dni}?token=${encodeURIComponent(token)}`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(ESPERA_APISPERU_MS),
  });

const texto = (valor) => (typeof valor === 'string' ? valor.trim() : '');

/** Nombres y apellidos de la respuesta de ApisPerú, o nulo si no trae a nadie. */
export function personaDe(cuerpo) {
  if (!cuerpo || cuerpo.success === false) return null;
  const nombres = texto(cuerpo.nombres);
  const apellidos = [texto(cuerpo.apellidoPaterno), texto(cuerpo.apellidoMaterno)].filter(Boolean).join(' ');
  return nombres && apellidos ? { nombres, apellidos } : null;
}

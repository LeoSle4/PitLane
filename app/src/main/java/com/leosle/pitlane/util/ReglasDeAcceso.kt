package com.leosle.pitlane.util

/** Condiciones que una cuenta debe cumplir para ingresar. El servidor las exige también en sus reglas y funciones. */
object ReglasDeAcceso {

    const val MENSAJE_CORREO_SIN_VERIFICAR = "Confirma tu correo para ingresar"
    const val MENSAJE_CONTRASENA_VENCIDA = "Tu contraseña venció. Cámbiala para ingresar"

    /** Tiempo que vale una contraseña desde su último cambio: 30 días. */
    const val VIGENCIA_CONTRASENA_MS = 30L * 24 * 60 * 60 * 1000

    /**
     * Mensaje que impide el ingreso, o nulo si se puede ingresar. [contrasenaEn] es el momento del último cambio de
     * contraseña; sin él se considera vencida.
     */
    fun bloqueo(correoVerificado: Boolean, contrasenaEn: Long?, ahora: Long): String? = when {
        !correoVerificado -> MENSAJE_CORREO_SIN_VERIFICAR
        contrasenaEn == null || ahora - contrasenaEn >= VIGENCIA_CONTRASENA_MS -> MENSAJE_CONTRASENA_VENCIDA
        else -> null
    }
}

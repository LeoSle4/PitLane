package com.leosle.pitlane.arquitectura.viewmodel

import com.leosle.pitlane.util.Resultado
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** En qué va la corrección del correo [anterior] por [nuevo]. */
sealed class EstadoDeCorreccion {
    object Inactiva : EstadoDeCorreccion()

    data class Enviando(val anterior: String, val nuevo: String) : EstadoDeCorreccion()

    /** El [resultado] indica, si salió bien, si se envió el código al correo nuevo. */
    data class Terminada(val anterior: String, val nuevo: String, val resultado: Resultado<Boolean>) :
        EstadoDeCorreccion()
}

/**
 * Envía una corrección de correo y conserva su resultado hasta que la pantalla lo atienda, aunque se haya recreado
 * mientras tanto: el cambio ya ocurrió en el servidor y la pantalla debe seguir con el correo nuevo.
 */
class CorreccionDeCorreo(
    private val alcance: CoroutineScope,
    private val corregir: suspend (String, String, String) -> Resultado<Boolean>
) {
    private val interno = MutableStateFlow<EstadoDeCorreccion>(EstadoDeCorreccion.Inactiva)
    val estado: StateFlow<EstadoDeCorreccion> = interno.asStateFlow()

    /** Pide cambiar [correo] por [nuevo]; no hace nada si ya hay una corrección en curso. */
    fun enviar(correo: String, contrasena: String, nuevo: String) {
        if (interno.value is EstadoDeCorreccion.Enviando) return
        interno.value = EstadoDeCorreccion.Enviando(correo, nuevo)
        alcance.launch {
            val resultado = protegido { corregir(correo, contrasena, nuevo) }
            interno.value = EstadoDeCorreccion.Terminada(correo, nuevo, resultado)
        }
    }

    /** La pantalla ya aplicó o mostró el resultado. */
    fun atendida() {
        if (interno.value is EstadoDeCorreccion.Terminada) interno.value = EstadoDeCorreccion.Inactiva
    }
}

package com.leosle.pitlane.arquitectura.viewmodel

import androidx.lifecycle.viewModelScope
import com.leosle.pitlane.Dependencias
import com.leosle.pitlane.arquitectura.repositorio.IAuthRepository
import com.leosle.pitlane.modelo.NombresDeDni
import com.leosle.pitlane.util.Resultado
import com.leosle.pitlane.util.Validador
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.async

/** Respuesta pendiente de aplicar y lo que tenían los campos cuando se inició la consulta. */
class ConsultaDeDni(
    val respuesta: Deferred<Resultado<NombresDeDni>>,
    val nombresAlIniciar: String,
    val apellidosAlIniciar: String
)

/**
 * Decide cuándo consultar un DNI mientras se escribe: solo con 8 dígitos. Las respuestas con datos se conservan en
 * memoria mientras dure el formulario y las fallidas se pueden reintentar. Una consulta cuya respuesta no llegó a
 * aplicarse (la pantalla se recreó) se entrega a quien la vuelva a pedir.
 */
class ConsultasDeDni(
    private val alcance: CoroutineScope,
    private val consultar: suspend (String) -> Resultado<NombresDeDni>
) {
    private val consultas = HashMap<String, Deferred<Resultado<NombresDeDni>>>()
    private val pendientes = HashMap<String, ConsultaDeDni>()
    private val fallidas = HashSet<String>()
    private var aplicado: String? = null

    /**
     * Consulta que hay que atender ahora que el campo contiene [dni], o nulo si no hay que hacer nada: no son 8
     * dígitos o su respuesta ya se aplicó y el DNI no cambió. [nombres] y [apellidos] son el contenido actual de los
     * campos.
     */
    fun pedir(dni: String, nombres: String, apellidos: String): ConsultaDeDni? {
        if (Validador.dni(dni) != null) {
            // el campo vacío de una pantalla que todavía no recupera su texto no cuenta como un cambio
            if (dni.isNotEmpty()) olvidarEntrega()
            return null
        }
        if (dni == aplicado) return null
        if (fallidas.remove(dni)) {
            consultas.remove(dni)
            pendientes.remove(dni)
        }
        return pendientes.getOrPut(dni) {
            val respuesta = consultas.getOrPut(dni) {
                alcance.async {
                    protegido { consultar(dni) }.also { if (it is Resultado.Error) fallidas.add(dni) }
                }
            }
            ConsultaDeDni(respuesta, nombres, apellidos)
        }
    }

    /** La pantalla ya aplicó o mostró el [resultado] del [dni]. */
    fun entregada(dni: String, resultado: Resultado<NombresDeDni>) {
        pendientes.remove(dni)
        if (resultado is Resultado.Exito) aplicado = dni
    }

    /** El campo cambió: el mismo DNI escrito de nuevo vuelve a rellenar los nombres. */
    fun olvidarEntrega() {
        aplicado = null
    }
}

/**
 * Texto que debe quedar en un campo al llegar la respuesta: [recibido], salvo que se haya escrito en el campo después
 * de iniciar la consulta ([actual] ya no es [alIniciar]) o que la respuesta venga vacía.
 */
fun valorTrasConsulta(alIniciar: String, actual: String, recibido: String): String =
    if (actual == alIniciar && recibido.isNotBlank()) recibido else actual

/** Consulta de nombres por DNI para los formularios que crean una cuenta o un cliente. */
class ConsultaDniViewModel(
    repositorio: IAuthRepository = Dependencias.repositorioAuth
) : ViewModelBase() {

    val consultas = ConsultasDeDni(viewModelScope, repositorio::consultarDni)
}

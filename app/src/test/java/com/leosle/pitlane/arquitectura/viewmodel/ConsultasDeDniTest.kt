package com.leosle.pitlane.arquitectura.viewmodel

import com.leosle.pitlane.modelo.NombresDeDni
import com.leosle.pitlane.util.Resultado
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Pruebas de cuándo se consulta un DNI y qué campos se rellenan con la respuesta. */
class ConsultasDeDniTest {

    private val persona = NombresDeDni("Ana", "Torres")
    private val consultados = mutableListOf<String>()
    private var respuesta: Resultado<NombresDeDni> = Resultado.Exito(persona)

    private fun probar(bloque: suspend (ConsultasDeDni) -> Unit) = runBlocking {
        bloque(ConsultasDeDni(this) { consultados.add(it); respuesta })
    }

    private fun ConsultasDeDni.pedir(dni: String) = pedir(dni, "", "")

    private suspend fun ConsultasDeDni.atender(dni: String): Resultado<NombresDeDni>? {
        val consulta = pedir(dni) ?: return null
        return consulta.respuesta.await().also { entregada(dni, it) }
    }

    @Test
    fun consultaSoloCuandoHayOchoDigitos() = probar { consultas ->
        listOf("", "1234567", "123456789", "1234567a").forEach { assertNull(consultas.pedir(it)) }

        assertEquals(Resultado.Exito(persona), consultas.atender("12345678"))
        assertEquals(listOf("12345678"), consultados)
    }

    @Test
    fun noVuelveARellenarUnDniYaEntregado() = probar { consultas ->
        consultas.atender("12345678")
        // al recrearse la pantalla llega el mismo DNI: no se pisa lo que se haya corregido
        assertNull(consultas.pedir("12345678"))
        // el campo de una pantalla nueva está vacío antes de recuperar su texto
        assertNull(consultas.pedir(""))
        assertNull(consultas.pedir("12345678"))
    }

    @Test
    fun borrarUnDigitoYReescribirloRellenaDeNuevoSinConsultarOtraVez() = probar { consultas ->
        consultas.atender("12345678")
        assertNull(consultas.pedir("1234567"))

        assertEquals(Resultado.Exito(persona), consultas.atender("12345678"))
        consultas.atender("87654321")
        assertEquals(Resultado.Exito(persona), consultas.atender("12345678"))
        assertEquals(listOf("12345678", "87654321"), consultados)
    }

    @Test
    fun unaConsultaFallidaSePuedeReintentar() = probar { consultas ->
        respuesta = Resultado.Error("sin conexión")
        assertEquals(respuesta, consultas.atender("12345678"))

        respuesta = Resultado.Exito(persona)
        assertNull(consultas.pedir("1234567"))
        assertEquals(respuesta, consultas.atender("12345678"))
        assertEquals(listOf("12345678", "12345678"), consultados)
    }

    @Test
    fun unaPantallaRecreadaRecibeLaConsultaPendienteConLoQueHabiaAlIniciarla() = probar { consultas ->
        val primera = consultas.pedir("12345678", "Anna", "")
        // la pantalla se destruye sin recibir la respuesta y la nueva ya trae lo escrito mientras tanto
        val segunda = consultas.pedir("12345678", "Anna", "Torr")

        assertEquals("Anna" to "", segunda?.nombresAlIniciar to segunda?.apellidosAlIniciar)
        assertEquals(primera?.respuesta?.await(), segunda?.respuesta?.await())
        assertEquals(listOf("12345678"), consultados)
    }

    @Test
    fun unaFallaTecnicaSeEntregaComoError() = runBlocking {
        val consultas = ConsultasDeDni(this) { throw IllegalStateException("sin red") }

        assertEquals(Resultado.Error(MENSAJE_FALLA_TECNICA), consultas.pedir("12345678")?.respuesta?.await())
    }

    @Test
    fun rellenaElCampoQueNoSeTocoDuranteLaConsulta() {
        assertEquals("Ana", valorTrasConsulta(alIniciar = "", actual = "", recibido = "Ana"))
        assertEquals("Ana", valorTrasConsulta(alIniciar = "Anna", actual = "Anna", recibido = "Ana"))
    }

    @Test
    fun noSobrescribeLoEscritoDespuesDeIniciarLaConsultaNiBorraConUnaRespuestaVacia() {
        assertEquals("Anita", valorTrasConsulta(alIniciar = "", actual = "Anita", recibido = "Ana"))
        assertEquals("", valorTrasConsulta(alIniciar = "Ana", actual = "", recibido = "Ana María"))
        assertEquals("Rosa", valorTrasConsulta(alIniciar = "Rosa", actual = "Rosa", recibido = ""))
    }
}

package com.leosle.pitlane.arquitectura.viewmodel

import com.leosle.pitlane.util.Resultado
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Test

/** Pruebas del envío de una corrección de correo, cuyo resultado no depende de que la pantalla siga abierta. */
class CorreccionDeCorreoTest {

    private val respuesta = CompletableDeferred<Resultado<Boolean>>()
    private val pedidos = mutableListOf<String>()

    private fun CoroutineScope.correccion() = CorreccionDeCorreo(this) { _, _, nuevo -> pedidos.add(nuevo); respuesta.await() }

    private suspend fun CorreccionDeCorreo.terminada() = estado.first { it is EstadoDeCorreccion.Terminada }

    @Test
    fun conservaElResultadoHastaQueLaPantallaLoAtiende() = runBlocking {
        val correccion = correccion()
        correccion.enviar("ana@gmial.com", "Clave1234", "ana@gmail.com")
        assertEquals(EstadoDeCorreccion.Enviando("ana@gmial.com", "ana@gmail.com"), correccion.estado.value)

        respuesta.complete(Resultado.Exito(true))
        val esperada = EstadoDeCorreccion.Terminada("ana@gmial.com", "ana@gmail.com", Resultado.Exito(true))
        assertEquals(esperada, correccion.terminada())
        // una pantalla recreada que empieza a observar ahora también lo recibe
        assertEquals(esperada, correccion.estado.value)

        correccion.atendida()
        assertEquals(EstadoDeCorreccion.Inactiva, correccion.estado.value)
    }

    @Test
    fun noEnviaOtraMientrasHayUnaEnCursoNiLaDaPorAtendida() = runBlocking {
        val correccion = correccion()
        correccion.enviar("ana@gmial.com", "Clave1234", "ana@gmail.com")
        correccion.enviar("ana@gmial.com", "Clave1234", "otra@gmail.com")
        correccion.atendida()
        assertEquals(EstadoDeCorreccion.Enviando("ana@gmial.com", "ana@gmail.com"), correccion.estado.value)

        respuesta.complete(Resultado.Exito(true))
        correccion.terminada()
        assertEquals(listOf("ana@gmail.com"), pedidos)
    }

    @Test
    fun unaFallaTecnicaTerminaComoError() = runBlocking {
        val correccion = CorreccionDeCorreo(this) { _, _, _ -> throw IllegalStateException("sin red") }
        correccion.enviar("ana@gmial.com", "Clave1234", "ana@gmail.com")

        val terminada = correccion.terminada() as EstadoDeCorreccion.Terminada
        assertEquals(Resultado.Error(MENSAJE_FALLA_TECNICA), terminada.resultado)
    }
}

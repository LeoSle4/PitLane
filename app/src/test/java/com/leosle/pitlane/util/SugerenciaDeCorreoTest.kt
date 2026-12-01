package com.leosle.pitlane.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Pruebas de la sugerencia para dominios de correo mal escritos. */
class SugerenciaDeCorreoTest {

    @Test
    fun sugiereElDominioCorrectoParaLosErroresComunes() {
        mapOf(
            "gmial.com" to "gmail.com", "gmai.com" to "gmail.com", "gmail.co" to "gmail.com", "gmail.con" to "gmail.com",
            "hotmial.com" to "hotmail.com", "hotmail.co" to "hotmail.com", "outlok.com" to "outlook.com",
            "yahooo.com" to "yahoo.com"
        ).forEach { (mal, bien) ->
            assertEquals("ana@$bien", SugerenciaDeCorreo.sugerir("ana@$mal"))
        }
    }

    @Test
    fun conservaElUsuarioYNoDistingueMayusculasNiEspaciosEnElDominio() {
        assertEquals("Ana.Torres@gmail.com", SugerenciaDeCorreo.sugerir("  Ana.Torres@GMIAL.com "))
    }

    @Test
    fun noMarcaDominiosValidosNiCorreosIncompletos() {
        listOf(
            "ana@gmail.com", "ana@yahoo.com.pe", "ana@hotmail.es", "ana@outlook.es", "ana@yahoo.es", "ana@empresa.co",
            "ana@gmial.com.pe", "", "ana", "@gmial.com", "ana@", "gmial.com"
        ).forEach { assertNull(it, SugerenciaDeCorreo.sugerir(it)) }
    }
}

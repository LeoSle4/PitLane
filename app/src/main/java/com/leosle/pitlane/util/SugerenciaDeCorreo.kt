package com.leosle.pitlane.util

/**
 * Sugiere una corrección para los dominios de correo que se suelen escribir mal. Solo reconoce errores conocidos,
 * comparando el dominio completo, así que un dominio válido (como `yahoo.com.pe` o `hotmail.es`) nunca se marca.
 */
object SugerenciaDeCorreo {

    private val dominios: Map<String, String> = mapOf(
        "gmail.com" to listOf("gmial.com", "gmai.com", "gmal.com", "gamil.com", "gnail.com", "gmail.co", "gmail.cm", "gmail.con"),
        "hotmail.com" to listOf("hotmial.com", "hotmai.com", "hotmal.com", "hotmail.co", "hotmail.cm", "hotmail.con"),
        "outlook.com" to listOf("outlok.com", "outloo.com", "outllok.com", "outlook.co", "outlook.con"),
        "yahoo.com" to listOf("yahooo.com", "yaho.com", "yahoo.con")
    ).flatMap { (bien, errores) -> errores.map { it to bien } }.toMap()

    /** Correo con el dominio corregido, o nulo si el dominio no es uno de los errores conocidos. */
    fun sugerir(correo: String): String? {
        val limpio = correo.trim()
        val usuario = limpio.substringBeforeLast('@', "")
        if (usuario.isEmpty()) return null
        val dominio = dominios[limpio.substringAfterLast('@').lowercase()] ?: return null
        return "$usuario@$dominio"
    }
}

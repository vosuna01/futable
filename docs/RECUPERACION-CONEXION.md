# Recuperación cuando una respuesta se corta

El límite de 15 segundos del cliente cubre tanto la espera de las cabeceras como la descarga completa del cuerpo. Antes, recibir las cabeceras cancelaba el temporizador: si faltaba parte del JSON, `response.json()` podía seguir esperando indefinidamente y mantener deshabilitados los controles de la operación.

`withDeadline` descarga el cuerpo de las respuestas de Supabase dentro del mismo plazo y conserva su estado y cabeceras. Respeta las cancelaciones del llamante, incluidas las de un `Request`, y retira su listener al terminar. No afecta al websocket de Realtime.

Una respuesta perdida no demuestra que la escritura haya fallado. El marcador conserva el UUID y el contenido de la operación para reintentar exactamente la misma petición. La RPC sigue siendo responsable de su idempotencia. No hay reenvío automático de goles.

La prueba de navegador levanta un servidor HTTP local: guarda un gol en la fixture, devuelve cabeceras y medio JSON, y deja el cuerpo abierto. Comprueba el aviso al vencer el plazo, la recuperación de los botones y el reintento con el mismo UUID y un único gol, en móvil y escritorio. Las pruebas unitarias cubren también respuestas normales, sin cuerpo, estado, cabeceras y cancelación externa.

En la revisión del 9 de diciembre, la base de datos ocupaba 32.831.155 bytes y no había conexiones esperando por locks. Los avisos de salud estaban completos y sin incidencias. Esto descarta un agotamiento actual del almacenamiento como explicación de la espera reproducida; no identifica por sí solo todos los fallos intermitentes en dispositivos reales.

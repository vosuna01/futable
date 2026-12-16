# Selección semanal · Saque de honor

Estreno del miércoles 16 de diciembre de 2026:

| Pieza | Categoría | Precio |
| --- | --- | ---: |
| Camiseta Rayo | Camiseta | 80 coins |
| Grip de pista | Pie de golpeo | 65 coins |
| Base Saque | Base | 95 coins |

La selección mantiene los básicos y el vestuario modular. Visor Córdoba, Órbita de pista y Base Córdoba salen de la venta; toda pieza comprada conserva su propiedad y puede verse y equiparse desde Mi colección. Se conservan todos los IDs, precios, inventario y arte anterior. Los premios VIP siguen siendo opcionales y exclusivos del palmarés.

## Integración visual

Las tres piezas son diseños originales y tienen representación 3D y SVG. La banda diagonal azul noche con ribetes lima sigue la geometría del torso y conserva el dorsal y el color de camiseta elegidos. El grip añade estrías de goma y suela lima al único pie de golpeo. La base es una pequeña mesa con tablero teal, líneas, círculo central y cuatro remaches, independiente del salto del muñeco. El cuerpo sigue siendo un futbolín sin brazos, con piernas juntas y un solo pie.

El probador encuadra completas la camiseta y el pie. La cabeza genérica de pelo largo o recogido recupera su cobertura de pelo mediante un color continuo sobre la geometría existente; la gorra se ajusta sobre ella. Los retratos reales conservan su imagen, peinado y ajustes. Se mantienen los materiales sin reflejos adicionales solicitados por los compañeros.

Revisión visual: doce retratos en reposo, gol, victoria, las tres celebraciones, movimiento reducido y SVG; cinco peinados genéricos con y sin gorra o corona. Compra, confirmación de precio, equipación y recarga en móvil/escritorio, con y sin WebGL. Las capturas y las imágenes personales permanecen fuera del repositorio público. Cabeza y pelo CC0 de Quaternius conservan su atribución en `public/avatars/Quaternius-LICENSE.txt`; no se añaden recursos de pago.

La migración `20261209081510_weekly_shop_saque.sql` preparó las tres filas desactivadas el 9 de diciembre, antes de esta publicación. Se incorpora ahora al repositorio con su versión real de Supabase; no se vuelve a ejecutar. La fecha visible del estreno es el 16 de diciembre y la clave interna conserva `2026-12-09-saque`. No se modifica la RPC de compras.

## Venta y colección

`cosmetic_catalog.enabled` indica qué puede venderse. `shop_snapshot` entrega las piezas activas más las retiradas que pertenezcan a quien consulta, limitado a su liga y cuenta. La pestaña de tienda filtra la venta activa; Mi colección filtra la propiedad. Equipar una pieza comprada no exige que siga a la venta. Comprar sí exige disponibilidad, precio de servidor, saldo e identificador de operación.

El cliente envía `supported_items` al comprar. Para piezas de colecciones nuevas, el servidor exige que la versión del cliente declare que sabe representarlas. Una versión antigua recibe una petición de actualizar y no se le cobran coins por una pieza que todavía no sabe mostrar. El control de compatibilidad no sustituye los de propiedad, precio, saldo, permisos e idempotencia.

## Publicación de siguientes selecciones

1. Comprobar main y las RPC del servidor para incorporar cambios de compañeros.
2. Añadir IDs nuevos a COSMETICS, su geometría a `foosball-model.ts`, su alternativa a `FlatCharacter` y los iconos y encuadres necesarios; actualizar WEEKLY_COLLECTION. Conservar todos los artículos comprados y la organización del catálogo acordada con los compañeros.
3. Generar con CLI una migración que añada las novedades desactivadas, sin alterar compras, saldos ni identificadores. Si se cambian RPC, comprobar sus huellas previamente.
4. Probar integración en los doce personajes y las tres poses, compras idempotentes, saldo, versiones antiguas e inventario retirado. Ejecutar TypeScript, build y las comprobaciones pertinentes.
5. Aplicar la migración probada y publicar el cliente. Esperar el despliegue; solo entonces activar los nuevos IDs y retirar de venta los elegidos en una transacción. Comprobar catálogo, permisos y conservación de inventario y saldos.

No se almacenan caras ni imágenes personales en las migraciones o en assets públicos. Los premios, el MMR y el dinero real no forman parte de esta tienda.

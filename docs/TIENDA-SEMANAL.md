# Selección semanal · La pista Córdoba

Estreno del miércoles 2 de diciembre de 2026:

| Pieza | Categoría | Precio |
| --- | --- | ---: |
| Visor Córdoba | Cara | 65 coins |
| Órbita de pista | Efecto | 90 coins |
| Base Córdoba | Base | 110 coins |

La selección mantiene Gafas Pro, Gorra ABLE y Aura ABLE como fondo de tienda. Corona del Rey, Gol Estelar y Base de Oro salen de la venta; toda pieza comprada conserva su propiedad y puede verse y equiparse desde Mi colección. No se eliminan IDs, inventario o arte anterior.

## Integración visual

El visor tiene puente, patillas y reflejos, con ajustes de posición y escala para los doce personajes en `character-fit.ts`. Los accesorios de cabeza y cara siguen exactamente los mismos desplazamientos y giros que el cuerpo y la cabeza del canvas mediante un callback de pose y transformaciones SVG, sin renders React por fotograma. La órbita tiene capas delante y detrás del cuerpo. La base queda independiente del salto del personaje y apoyada bajo sus pies. Las piernas permanecen juntas.

Revisión visual: los doce personajes en reposo/movimiento reducido, gol y victoria; tienda en móvil y escritorio. Las capturas y las imágenes personales permanecen fuera del repositorio público. Cuando no carga el personaje, se ocultan sus capas de accesorios para conservar un avatar legible.

## Venta y colección

`cosmetic_catalog.enabled` indica qué puede venderse. `shop_snapshot` entrega las piezas activas más las retiradas que pertenezcan a quien consulta, limitado a su liga y cuenta. La pestaña de tienda filtra la venta activa; Mi colección filtra la propiedad. Equipar una pieza comprada no exige que siga a la venta. Comprar sí exige disponibilidad, precio de servidor, saldo e identificador de operación.

El cliente envía `supported_items` al comprar. Para piezas de colecciones nuevas, el servidor exige que la versión del cliente declare que sabe representarlas. Una versión antigua recibe una petición de actualizar y no se le cobran coins por una pieza que todavía no sabe mostrar. El control de compatibilidad no sustituye los de propiedad, precio, saldo, permisos e idempotencia.

## Publicación de siguientes selecciones

1. Comprobar main y las RPC del servidor para incorporar cambios de compañeros.
2. Añadir IDs nuevos a COSMETICS, sus dibujos a AccessoryArt y sus encuadres; actualizar WEEKLY_COLLECTION. Conservar el código y los metadatos de todos los artículos comprados. Las capas se agrupan por la categoría del catálogo.
3. Generar con CLI una migración que añada las novedades desactivadas, sin alterar compras, saldos ni identificadores. Si se cambian RPC, comprobar sus huellas previamente.
4. Probar integración en los doce personajes y las tres poses, compras idempotentes, saldo, versiones antiguas e inventario retirado. Ejecutar TypeScript, build y las comprobaciones pertinentes.
5. Aplicar la migración probada y publicar el cliente. Esperar el despliegue; solo entonces activar los nuevos IDs y retirar de venta los elegidos en una transacción. Comprobar catálogo, permisos y conservación de inventario y saldos.

No se almacenan caras ni imágenes personales en las migraciones o en assets públicos. Los premios, el MMR y el dinero real no forman parte de esta tienda.

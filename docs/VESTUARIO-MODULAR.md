# Vestuario modular

Una base común de futbolín SIN BRAZOS: torso sólido moldeado, piernas juntas y un único pie de golpeo. Camiseta, pantalón y pie son piezas independientes; las celebraciones giran/inclinan el muñeco sobre el eje del futbolín o lo hacen saltar. No se utiliza una anatomía humana para el cuerpo. El motor es Three.js 0.182.0 (MIT). El cuerpo y sus movimientos son originales de FutABLE. La cabeza genérica y los peinados proceden del pack Standard Universal Base Characters de Quaternius (CC0 1.0, licencia en public/avatars/Quaternius-LICENSE.txt). El recurso adaptado FoosballHead incluye solo geometría de cabeza, cejas y ojos, sin brazos ni cuerpo humano. Licencia del motor distribuida en public/three-LICENSE.txt. Origen: https://quaternius.itch.io/universal-base-characters. El script scripts/prepare-foosball-head.mjs genera la adaptación a partir del pack oficial extraído. Las texturas se han reducido a un máximo de 512 px para móvil.

## Uso

Tienda → editor: rostro real o personalizado, seis tonos de piel, cinco peinados y colores de pelo, ojos y barba en el rostro personalizado. Camiseta, pantalón, botas y dorsal 0–99 son gratuitos. La cara real conserva el retrato animado original y su peinado, con una vista frontal y un leve giro. El rostro personalizable tiene cabeza 3D completa y permite editar el pelo. En ambos casos se conserva la foto de perfil. Los retratos siguen siendo privados y se cargan desde Supabase solo para miembros. Las cuentas sin cara preparada disponen del personaje personalizable.

El probador permite girar con botones o arrastrando, probar piezas, ampliar y ver Gol/Victoria. Guardar conjunto confirma el aspecto y el equipamiento juntos. Probar no compra. Comprar requiere confirmar el precio, no equipa automáticamente. La ficha y las celebraciones de la tablet utilizan el aspecto sincronizado del jugador.

## Catálogo añadido

- Camiseta Striker: 75 coins.
- Camiseta Heritage: 85 coins.
- Pantalón Pro: 55 coins.
- Botas Velocity: 70 coins.
- La reverencia: 60 coins.
- Vuelta de rey: 100 coins.
- Doble bote: 80 coins.

Una pieza por categoría: cabeza, cara, efectos, base, camiseta, pantalón, botas, insignias y celebración. Las compras anteriores conservan sus identificadores, propiedad, precio e historial. Las piezas retiradas siguen disponibles para sus propietarios.

## Premios VIP

Se obtienen del palmarés publicado de la liga cerrada inmediatamente anterior a la liga activa, nunca de la Copa ni de afirmaciones del cliente. El campeón, subcampeón y tercer puesto reciben coronas de oro, plata y bronce; Bota de Oro recibe botas doradas y Mejor defensa recibe la insignia dorada Guante de Oro en la camiseta, sin añadir manos ni brazos. Son opcionales y solo equipables en la temporada siguiente. Los trofeos históricos permanecen en la vitrina. No se venden, no consumen coins ni generan compras ficticias. El servidor filtra automáticamente los VIP caducados incluso si un conjunto antiguo los conservaba.

## Persistencia y protección

Migración 20261203165635_modular_wardrobe.sql: añade appearance a character_loadouts, categorías al catálogo y reward_only. Conserva las RLS existentes: solo miembros pueden ver aspectos y solo la RPC puede escribir el propio jugador. Valida las once propiedades y sus valores admitidos. Compra y guardado son idempotentes, el servidor fija precios y exige supported_items para piezas nuevas. El nuevo catálogo empieza desactivado; activar las siete piezas después del despliegue. Los helpers internos no son ejecutables por anon/authenticated. Los guardas de huella impiden sobrescribir funciones modificadas por otro colaborador.

## Rendimiento y accesibilidad

Carga diferida del motor 3D y un único contexto WebGL compartido por personajes y podios. Los personajes fuera de pantalla o con la app oculta se pausan; las tarjetas estáticas no se redibujan; el movimiento reducido conserva una pose visible. Se liberan geometrías, materiales y texturas al desmontar. Si falta WebGL2 se muestra una versión vectorial modular con el mismo conjunto. Las caras se recortan en memoria en el dispositivo y nunca pasan al repositorio, archivos públicos ni servicios de terceros.

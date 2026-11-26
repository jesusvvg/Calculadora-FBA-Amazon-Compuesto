# Puente Scanner → Calculador · contrato JSON v2.3

**Estado actual:** integrado en `feature/jev-v1`. Mejora de fusión manual del 26-11-2026, solo en el Calculador; el Scanner y su exportador no se modifican.
**Fuente de verdad del formato:** `app/export/json_export.py` del Scanner (`338f6e8`).
**Fixture de prueba:** `tests/fixtures/scanner-v23-export-real-3.json`, generado por el exportador real del Scanner con Amazon simulado (ASIN `B0FAKE…`, datos ficticios).

## 1. Qué hace y qué no

| Hace | No hace |
|---|---|
| Lee el JSON v2.3 del Scanner (1 o varios prospectos) y el formato antiguo v1 | No compra, no registra compras, no publica, no toca operaciones, capital ni gastos |
| Valida todo y muestra una **vista previa** sin escribir nada | No reemplaza el producto activo |
| Agrega los seleccionados al catálogo local como **CANDIDATOS** y completa vacíos de los existentes con la opción visible | No carga costos de la tienda como costos reales |
| Guarda la evidencia del Scanner con sus **fechas originales** | No inventa fechas, ventas, Buy Box, vendedores ni histórico |
| Separa **permiso para publicar** y **FBA** | No marca como verificado tu match, marca ni autenticidad |
| Aporta la evidencia FBA del Scanner a la puerta FBA obligatoria | No reemplaza una verificación manual más reciente |

## 2. Archivos

| Archivo | Cambio |
|---|---|
| `scanner-bridge.js` (nuevo) | Núcleo puro (validar → normalizar → planificar → escribir) + vista previa + tarjeta «Dato Scanner» |
| `data-tools.js` | El botón ahora es «Importar prospectos del Scanner» y usa el puente. Se retiró el importador anterior (escribía 3 claves sin vista previa y fijaba fechas = ahora) |
| `fba-verification.js` (nuevo) | Regla FBA obligatoria + panel de registro manual |
| `jev-phase6-engine.js` | Puerta FBA en `gate()` (DESCARTAR primero, luego ESPERAR) + 8 autopruebas FBA |
| `jev-v1.js` | La tarjeta de elegibilidad muestra la fuente real (antes decía siempre «MANUAL») |
| `index.html`, `sw.js`, `jev-phase4-market.js` | Carga y caché del módulo nuevo (`scanner-bridge.js?v=1`, `data-tools.js?v=68`) |
| `server/jev-server.cjs` | `scanner-bridge.js` en la lista de archivos que sirve el servidor local |
| `tests/scanner-bridge.cjs`, `tests/run-all.cjs`, `tests/fixtures/…` | Pruebas nuevas |

## 3. Equivalencia de campos

| Scanner v2.3 | Calculador | Regla |
|---|---|---|
| `asin` | `product.asin` | Obligatorio, `^[A-Z0-9]{10}$` |
| `gtin` | `product.upcEan` | **Texto**; si viene como número se rechaza (perdería ceros) |
| `condition` | `product.condition` | Solo `NEW`; otro valor se rechaza |
| `listing_eligibility` | `eligibility.status` | AUTHORIZED→AUTORIZADO · REQUIRES_APPROVAL→REQUIERE APROBACIÓN · NOT_AUTHORIZED→NO AUTORIZADO · otro→NO VERIFICADO. `checkedAt=null`, `evidenceAt=exported_at`, `validUntil=expires_at`. Si ya lo fijaste a mano, no se pisa |
| `fulfillment_eligibility` | `fulfillment.status` (nuevo, separado) | FBA_ELIGIBLE / FBA_RESTRICTED / HAZMAT_REVIEW / NOT_VERIFIED; desconocido → NOT_VERIFIED |
| `amazon_sale_price_conservative` | `p_precio` | Precio de venta, nunca costo. Respaldo: `amazon_price` |
| `amazon_fees.referral` | `p_ref` (%) | `referral ÷ precio conservador × 100` (las comisiones se calcularon a ese precio) |
| `amazon_fees.fba + other` | `p_fba` | USD por unidad |
| `bsr_current` | `market.bsrCurrent` | Dato puntual; `market.checkedAt = last_checked` |
| — | `market.amazonSeller` | **NO VERIFICADO** (el v2.3 no lo trae) |
| `source_*`, `shipping_cost`, `source_tax*`, `source_acquisition_cost` | `scanner.*` (evidencia) | Se muestran; **no** se cargan en COGS ni flete |
| `net_profit_per_unit_estimate`, `logistics_assumed` | `scanner.*` | Ganancia **preliminar**; costes pendientes |
| `match_*`, `risk_flags`, `historical_*`, `manual_history_check`, `source_trust_level`, `status_reason` | `scanner.*` | Se muestran; no aprueban nada |
| `exported_at`, `last_checked`, `expires_at`, `amazon_fees.fetched_at` | `scanner.*` | Se conservan tal cual |
| `amazon_url` | `product.marketplace` | amazon.com→US, .ca→CA, .com.mx→MX; si falta, la vista previa pide elegirlo |

## 4. Puerta FBA del Motor Scoring (obligatoria para todos, aprobada 2026-10-22)

Vive en `fba-verification.js` y aplica a **todos** los productos: manuales, del Scanner o de Nepeto (que entra por el Scanner).

| Verificación FBA del producto | Decisión |
|---|---|
| Autorizado para tu cuenta, vigente y del **mismo ASIN, marketplace, condición y modalidad FBA** | Continúa al Motor Scoring |
| Sin verificar | ESPERAR |
| Requiere aprobación / revisión hazmat | ESPERAR |
| No autorizado | DESCARTAR |
| De otro ASIN, marketplace o condición, o modalidad distinta de FBA | ESPERAR (volver a verificar) |
| Vencida (72 h) o sin fecha de vigencia | ESPERAR |

- Registro manual: en «Identificación y elegibilidad» → **Verificación FBA (obligatoria)**, con nota obligatoria; se liga al ASIN, marketplace y condición actuales.
- Registro del Scanner: vale hasta `expires_at`. Una verificación manual más reciente no se pisa al reimportar.
- Solo cambia la decisión **actual**: operaciones y análisis guardados conservan su predicción. «Registrar compra» exige COMPRAR PILOTO, así que sin FBA vigente no se puede registrar una compra nueva.

## 5. Escritura y recuperación

- La vista previa no escribe nada.
- Importar nuevos candidatos escribe `motor_scoring_asin_v1`. Si el ASIN ya existe, la opción **Completar también campos vacíos** combina los datos disponibles con la ficha guardada, conservando todos los valores ya cargados.
- Para el producto activo se escribe `jev_v1` y, solo si cambia algún input financiero vacío, `fba_v2`; después se recarga para hidratar todos los módulos. El precio, las comisiones y el BSR viajan con el mismo ASIN, marketplace y condición. Si estos últimos no coinciden, se rechaza la fusión.
- Si una escritura falla (cuota), se restaura lo que alcanzó a escribirse y se avisa «No se guardó nada». Con varias claves de `localStorage` no hay transacción real: el respaldo del navegador sigue siendo la red de seguridad.
- Reimportar el mismo archivo: «SIN CAMBIOS» si no hay vacíos que completar. Un ASIN ya guardado conserva sus valores, costos y verificaciones manuales. Si el precio manual difiere del usado para estimar las comisiones del Scanner, esas comisiones no se trasladan.

## 6. Uso

Scanner → Prospect Queue → **Exportar JSON** → Calculador → **Análisis de producto** → **Importar datos del Scanner** → seleccionar el archivo → vista previa → seleccionar productos → **Importar seleccionados** → **Abrir en el Calculador** si es otro ASIN → completar los pendientes en esa misma ficha.

El acceso anterior en «Resumen de compras» sigue disponible. La tarjeta de evidencia muestra una lista de identificación y mercado por completar, que se actualiza al editar la ficha. Es una lista de trabajo, no una puerta nueva del motor ni una declaración de que los campos cargados estén verificados.

## 7. Vuelta atrás

1. Código: `git switch feature/tema-scanner` (o `feature/jev-v1`) y cerrar/abrir la Calculadora.
2. Datos: «Restaurar respaldo» con el JSON del respaldo previo. Los candidatos importados solo viven en `motor_scoring_asin_v1`; el resto de tus datos no cambia al importar.

## 8. Límites conocidos

- El v2.3 no trae marca, categoría, presencia de Amazon Retail ni fecha propia del chequeo FBA: quedan vacíos o NO VERIFICADO.
- La vigencia de FBA y del permiso usa `expires_at` del prospecto (≤ 72 h).
- La ganancia del Scanner usa logística supuesta (US$1,50) e impuesto supuesto: no reemplaza los costos del prep center.
- Pack/variante: el match EXACT del Scanner no sustituye tu verificación en «Marca y fuente».

## 9. Fusión de datos del Scanner y de investigación manual (26-11-2026)

- **Problema:** copiar dato a dato y perder información al alternar entre las dos herramientas.
- **Datos:** el JSON actual aporta ASIN, UPC/EAN cuando existe, precio de venta, BSR puntual y estimaciones de comisiones; los permisos conservan sus reglas de procedencia. Marca y categoría solo están disponibles en el formato legado. El resto se completa manualmente en el Calculador.
- **Decisión:** no cambia reglas ni umbrales del Motor Scoring o JEV; solo alimenta los campos existentes y muestra pendientes. No estima ventas, tendencia ni Buy Box a partir de un BSR.
- **Riesgo de dato incorrecto:** vista previa antes de guardar, sin sobrescribir valores cargados, sin mezclar marketplaces/condiciones, con fechas originales y restauración de todas las escrituras si falla el guardado. Los costos y logística supuestos se mantienen como referencia, no como costos reales.
- **MVP:** reutiliza el exportador del Scanner y el importador existentes. No se añade API, acceso al PC, servicio, base de datos ni cambio en el Scanner.

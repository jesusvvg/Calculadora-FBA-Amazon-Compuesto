# Almacenamiento persistente de la Calculadora

## Uso normal

Actualiza con `Actualizar-calculadora.cmd` en la rama `feature/jev-v1`, abre la misma URL
`http://127.0.0.1:8787/` y pulsa Ctrl+F5. La primera apertura migra automáticamente
los datos existentes del navegador a SQLite, sin borrarlos. Si el navegador está
vacío y existe una base, se recupera automáticamente el último estado del disco.
No se recrean registros que ya se perdieron en el navegador antes de la migración.

El encabezado muestra **Guardado en disco · SQLite** cuando el servidor confirmó
el guardado. Si aparece un aviso de guardado pendiente o conflicto, no registres
la misma compra otra vez: exporta un respaldo y resuelve el aviso. Una copia
divergente queda archivada sin sustituir la base principal; el botón Recuperar
desde disco requiere confirmación y preserva primero la copia divergente.

La opción Resumen de compras → Datos → Versiones guardadas en disco permite
exportar una versión anterior o un conflicto en el JSON compatible con Restaurar
respaldo. Restaurar es una decisión explícita, y conserva un historial de la
base previa. No hace falta reinstalar ni limpiar datos del navegador.

## Dónde queda

En Windows: `%LOCALAPPDATA%\CalculadorAmazonCompuesto\calculadora.sqlite`.
En Linux: `$XDG_DATA_HOME/CalculadorAmazonCompuesto` (por defecto
`~/.local/share/CalculadorAmazonCompuesto`). En macOS:
`~/Library/Application Support/CalculadorAmazonCompuesto`.

La base está fuera del repositorio y se mantiene al reiniciar el servidor,
recargar la página, cambiar de perfil de navegador o actualizar Git. `CALCULADOR_DATA_DIR`
permite indicar una carpeta absoluta alternativa en la configuración local.
Se utiliza Node.js 22 reciente o posterior con el módulo integrado `node:sqlite`;
si no está disponible, se conserva el funcionamiento del navegador y se muestra
un aviso explícito, no una confirmación de guardado en disco.

La base contiene revisiones transaccionales SQLite con WAL y synchronous=FULL,
todos los puntos de control en que cambia el historial de compras/pagos y hasta
100 revisiones recientes adicionales. La subcarpeta `backups` contiene copias
SQLite diarias y copias adicionales al cambiar el historial financiero; no se
eliminan automáticamente. La recuperación está limitada a las 200 revisiones y
200 conflictos más recientes que se muestran en la aplicación. Todas las copias
conservadas permanecen en la base.

No se sirven los archivos SQLite como recursos web. La API acepta solo el
servidor local, valida origen, encabezado y claves de datos, y no envía los
registros a GitHub ni al proveedor de IA. La copia opcional de OneDrive se escribe
únicamente en la carpeta local sincronizada que se describe a continuación. La base no está
cifrada por la aplicación. Protege la cuenta del sistema y copia periódicamente
un respaldo JSON o SQLite a otro dispositivo; una copia en el mismo disco no
protege frente a pérdida física, corrupción del sistema de archivos o ransomware.

Las versiones alojadas como PWA estática conservan su almacenamiento local de
navegador; no acceden a la base del computador de forma remota. La sincronización
utiliza revisiones optimistas para detectar otra pestaña o perfil que intente
sobrescribir datos. No es un sistema de colaboración multiusuario.

## Doble respaldo automático en OneDrive

La base **activa sigue en el disco local**, fuera de OneDrive. Al detectar una carpeta
personal de OneDrive existente, el servidor escribe copias en:

`OneDrive\Amazon Compuesto\Respaldos\Equipo-<identificador>\`

El archivo `ultima-version.json` contiene el último estado confirmado de todos los
datos y se puede importar con Restaurar respaldo. Además se replican las copias
SQLite cerradas e inmutables de los puntos financieros y del respaldo diario.
Nunca se sincronizan la base abierta, WAL, SHM ni archivos temporales.
El identificador local evita que dos instalaciones independientes usen el mismo
nombre de destino. Una versión remota más reciente o divergente no se sobrescribe.

Se detecta la carpeta personal (`OneDriveConsumer`, `OneDrive` si su carpeta se
llama OneDrive, o la carpeta OneDrive del perfil). No se elige automáticamente
una cuenta de empresa. Si la carpeta se movió, configura
`CALCULADOR_ONEDRIVE_DIR` con la ruta absoluta de la raíz OneDrive y reinicia.
`CALCULADOR_ONEDRIVE_DISABLED=1` desactiva el espejo (las pruebas lo desactivan
salvo en su carpeta de prueba aislada).

Si la carpeta no está disponible, SQLite sigue confirmando todas las operaciones.
Se reintenta al guardar, al abrir o comprobar la copia, y cada 30 segundos si está
pendiente. La aplicación muestra **OneDrive: copia en carpeta** cuando escribió
correctamente los archivos en la carpeta local. Eso no certifica que el cliente
OneDrive haya terminado la subida: verifica su icono de sincronización.
La opción **Comprobar copia OneDrive** de Resumen de compras permite reintentar.
Un respaldo de OneDrive no es inmutable frente a borrados o ransomware; conserva
también copias externas periódicas y protege la cuenta de Microsoft.

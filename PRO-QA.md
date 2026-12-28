# ARSLAN LISTAS PRO — candidato de pruebas

**No fusionar con main ni publicar hasta terminar la verificación de Firebase.** La aplicación conserva el proyecto, workspace, claves de almacenamiento y esquema de los documentos existentes. No se toca ningún pedido real con las pruebas.

## Cambios
- Corrige TXT con unidades especiales, cantidades negativas/ambiguas, vista previa atómica de importación, duplicados por destino, cantidades pendientes del modo rápido, progreso y fechas.
- Recuperación persistente de cola v1/v2 por usuario y equipo; transacciones de reparto mantienen CAS. Envios ya registrados mantienen su comportamiento. Todos los envíos confirmados habilitan reparto de inmediato; el control de recepción física es opcional y conserva los faltantes confirmados.
- Recepción parcial y cierre con faltantes; configuración de proveedores, catálogo y formatos; precios y comparación por proveedor; históricos, filtros, Excel OOXML y reportes imprimibles; respaldos locales y registro de cambios; manifest y service worker de shell.
- Los PDF se obtienen mediante Imprimir / Guardar PDF. Copias automáticas son locales: no sustituyen una copia externa. No se añaden precios históricos inventados.

## Pruebas locales
`node test-pro.cjs` comprueba el motor con datos sintéticos, 40 escenarios, incluidos documentos antiguos y 14 pantallas renderizadas.
`node test-ui.cjs` usa una copia aislada de index.html, con Firebase expresamente desconectado, datos sintéticos y solicitudes externas bloqueadas. Requiere Playwright/Chromium.
Las 29 suites de regresión existentes se ejecutaron contra el compilado PRO; se actualizó únicamente la expectativa de una sola clave de almacenamiento porque ahora existe una copia automática adicional, verificando los 91 pedidos archivados. La prueba local de navegador quedó bloqueada por falta del binario Chromium. El workflow de QA de GitHub ejecuta la prueba en un runner independiente.

## Pruebas obligatorias antes de publicar
1. Ejecutar el workflow y corregir cualquier fallo.
2. En un proyecto/espacio de trabajo **de pruebas aislado**, verificar login, alta, invitación, permisos propietario/trabajador, rechazo de acceso de terceros y reglas RTDB para los campos nuevos. Nunca importar una copia real a otro proyecto sin autorización.
3. Probar dos móviles con pedido y reparto simultáneos, desconexión, recarga y cierre/reinicio. Verificar que todas las acciones quedan confirmadas o explícitamente pendientes y que no se duplica la mercancía.
4. Verificar impresión PDF, instalación Android/iPhone, exportación XLSX/TXT y recuperación de un archivo.
5. Conservar una copia JSON de la jornada real y verificar revisión remota antes del despliegue. Realizar la publicación al final de una jornada y actualizar los móviles juntos, para evitar que una versión antigua interprete envíos nuevos como recibidos.
6. Si falla algo, no desplegar. La rama main permanece intacta. Esta rama no modifica Firebase.

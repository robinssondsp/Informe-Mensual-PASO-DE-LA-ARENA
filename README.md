# TOTAL · Informes semanales
Aplicación privada para Paso de la Arena. Python 3.12 o 3.13, FastAPI, SQLite para uso local y PostgreSQL de Aiven en Render. No contiene ventas de ejemplo. Abrir esta carpeta en VS Code.

## Windows
1. Extraer el ZIP completo. Abrir iniciar.bat. Requiere el lanzador py e internet para instalar dependencias en .venv la primera vez.
2. El paquete privado contiene .env con la clave solicitada en forma de hash. Desde un clon limpio, se pedirá configurar la contraseña de Vendedor dos veces. Ingresar en http://127.0.0.1:8017. Cerrar con Ctrl+C.
3. La base local ventas.db queda junto al código. Respaldarla con la aplicación detenida. El despliegue en Aiven comienza vacío y no copia ventas.db.

## Carga semanal
Elegir el mes y cargar dos informes originales de Zeta en XLSX o XLS, máximo 10 MB cada uno. Usar la primera hoja, los mismos filtros de tienda y el mismo período para ambos informes.
- Ventas por Vendedor en pesos con IVA incluido. Se valida la suma del detalle contra el total.
- Ventas por Artículo para unidades netas. Se controla el total en su propia base fiscal. Los importes de este archivo no se agregan a la facturación.
- La primera vez se requiere también el mes anterior completo del día 1 al último día calendario, con su meta. En los siguientes cortes cargar solo el acumulado actual desde el día 1, nunca sumar semanas sueltas. Al cambiar de mes se reutiliza el último cierre completo. Si falta, se pide completar ese mes una vez.
- La meta inicial corresponde a la primera carga del mes. Para reflejar un cambio, modificar la meta vigente al cargar los acumulados. Se admite el mismo corte con meta revisada. Seleccionar el número de informe para consultar versiones anteriores.
- El porcentaje de avance divide la facturación por la meta vigente. La comparación de metas usa la meta vigente del mes anterior como base. El reajuste toma como base la primera meta registrada del mes. El ranking toma los cuatro SKU con más unidades netas positivas de cada período y desempata por código. Cada barra se compara con el líder de su mes.
- Solo se guardan los totales, las metas, los cuatro artículos y el vínculo al cierre anterior. Conservar los Excel originales para auditoría. Imprimir permite guardar el informe como PDF.

## GitHub, Aiven y Render
En VS Code abrir el clon de Informe-Mensual-PASO-DE-LA-ARENA. El código es público y los informes requieren autenticación. Comprobar que se excluyen .env, ventas.db y Excel. El archivo .gitignore ya los excluye. No subir el ZIP privado.
En Aiven usar una base PostgreSQL exclusiva y un usuario con permisos para crear tablas e índices allí. Copiar la URI de conexión en DATABASE_URL únicamente en Render. Para validar el certificado del servidor, añadir ca.pem como archivo secreto en Render y configurar PGSSLROOTCERT=/etc/secrets/ca.pem. Sin esa variable se exige conexión cifrada con sslmode=require.
En Render seleccionar New > Blueprint y conectar el repositorio de informes. Revisar el plan gratuito antes de crear. Configurar PASSWORD_HASH con el valor después de PASSWORD_HASH= del archivo .env local. SECRET_KEY la genera Render. No pegar contraseñas ni la URI en archivos versionados o chats.
En PostgreSQL el servicio requiere la base total_informes y la tabla informes.total_informes ya preparada. La cuenta de la app requiere CONNECT en esa base, USAGE en el esquema informes, SELECT e INSERT en la tabla y USAGE en la secuencia total_informes_id_seq. No requiere permisos de administración ni de borrado. Solo SQLite crea su propia tabla automáticamente. Verificar /health y el acceso privado. La dirección web de Render expone el formulario de acceso. Los datos requieren autenticación. El fondo se modifica en static/style.css.

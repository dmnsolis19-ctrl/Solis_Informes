# Actualizar a SOLIS Field Pro 3.20.0

Ficha pública del equipo al escanear su QR. **Cambia el Worker y agrega una migración D1** (tabla nueva `equipment_public`; no modifica datos). El script de despliegue la aplica solo. Se conserva tu `wrangler.jsonc`.

1. Descarga el ZIP de `main` en una carpeta nueva y copia tu `wrangler.jsonc` actual dentro.
2. `npm install`, luego `node scripts/ci.mjs` y `node scripts/deploy.mjs` (Node.js 24).
3. Abre la aplicación con conexión, ciérrala y vuelve a abrirla. Comprueba `Field Pro · v3.20.0`.

Antes de imprimir tus etiquetas:

1. En **Empresas y marca**, completa logo, colores, teléfono (para WhatsApp), correo, sitio web y dirección: la ficha pública los toma de ahí.
2. En el catálogo de equipos abre **Etiqueta QR** del equipo y pulsa **Activar ficha pública** (con internet; administrador o supervisor).
3. Pulsa **Ver cómo se ve** para revisarla en tu celular y recién entonces imprime la etiqueta. Las etiquetas impresas antes de activar siguen abriendo el equipo dentro de la plataforma con inicio de sesión.

Quien escanee sin sesión ve solo la ficha pública (sin acceso a la aplicación). Si escaneas tú, o alguien de tu equipo con sesión iniciada en ese navegador, la aplicación te lleva directo al equipo y su historial completo.

La ficha solo muestra informes en estado **Emitido**. Si algún día una etiqueta cae en manos equivocadas, pulsa **Desactivar** o **Regenerar enlace**.

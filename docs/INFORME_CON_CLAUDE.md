# Armar un informe con Claude, sin costo

Esta forma no usa ninguna API ni conexión de pago: la conversación con Claude la haces tú, y la aplicación solo entrega la estructura y recibe el resultado.

## Paso a paso

1. En la aplicación entra a **Plantillas** y pulsa **Armar con Claude**.
2. Elige la plantilla (por ejemplo, «Puesta en marcha sistema híbrido») y pulsa **Copiar instrucciones para Claude**.
3. Abre una conversación con Claude. Pega las instrucciones. Debajo, escribe lo que pasó (qué problema había, qué hiciste, qué probaste, qué quedó pendiente), pega tus mediciones y **adjunta las fotos**.
4. Claude responde con un bloque JSON. Si dice que le falta algo, respóndele y pídele «devuélveme el JSON completo». Revisa que lo que escribió sea cierto.
5. Copia la respuesta completa de Claude, vuelve a la aplicación, pégala en **Respuesta de Claude** y pulsa **Crear borrador**.
6. Abre Evidencias y agrega **las mismas fotos en el mismo orden**: cada una recibe la descripción que escribió Claude.
7. Revisa el informe, completa lo que falte y sigue el flujo normal (revisión, aprobación, firmas y emisión).

## Qué hace y qué no hace la aplicación

- Solo toma textos y campos conocidos de la plantilla. Nunca toma firmas, estados, folios ni identificadores.
- Los ítems de checklist y las mediciones se enlazan por su nombre; los que no reconoce se avisan y se omiten.
- Un informe importado siempre queda como **Borrador** y anota en su historial que debe revisarlo una persona.

## También se puede pedir directamente a Claude Code

En una sesión de Claude Code con este repositorio puedes entregar notas y fotos y pedir que genere el archivo JSON; luego se importa con la opción de importar respaldo de la aplicación.

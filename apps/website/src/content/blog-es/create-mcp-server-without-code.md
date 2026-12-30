---
title: Cómo crear un servidor MCP sin programar y conectarlo a ChatGPT o Claude
description: Crea tu propio servidor MCP con una base de datos, tus documentos y acciones como Gmail o tu propia API, y conéctalo a Claude o ChatGPT con una sola URL. Sin código y sin servidores.
date: 2026-12-30
author: Ganju
---

**Respuesta corta:** crea un proyecto en [Ganju](https://app.ganju.ai) y ya
tienes un servidor MCP con su propia URL. Agrega una base de datos, tus
documentos y las acciones que quieras, y pega esa URL en Claude o ChatGPT como
conector personalizado. La IA puede entonces consultar tus datos, buscar en tus
documentos y hacer tareas por ti. No escribes código ni mantienes un servidor.

## Qué hace un servidor MCP

**MCP** (Model Context Protocol) es la forma estándar de conectar una app de IA
con datos y acciones externas. Un servidor MCP le dice a la IA qué puede usar, y
la IA decide cuándo usarlo.

Imagina que tienes una tienda y le preguntas a Claude: *"¿Tenemos el morral azul,
y un cliente puede devolverlo después de 20 días?"*

1. Claude ve que tu servidor ofrece una base de datos y una búsqueda en
   documentos.
2. Consulta el morral en tu **tabla de inventario**.
3. Busca la regla en tu **política de devoluciones**.
4. Responde con las dos cosas: cuántos quedan y qué dice la política.

Sin el servidor, Claude tendría que adivinar o pedirte que pegues los datos.

## Qué puedes conectar

| Quieres que la IA… | Agrega esto en Ganju | Ejemplo |
| --- | --- | --- |
| Consulte y guarde registros | **Datos**: una base de datos con tablas | Inventario, pedidos, clientes, reservas |
| Responda desde documentos | **Conocimiento**: archivos, Google Drive, OneDrive, sitios web | Políticas, manuales, listas de precios |
| Actúe en otras apps | **Acciones → Catálogo** | Gmail, Outlook, Google Calendar, Slack, Notion, GitHub |
| Use tu propio sistema | **Acciones → Endpoints HTTP** | Tu API de precios o de envíos |
| Haga algo específico | El **Asistente**, que escribe la acción por ti | Calcular el total de un pedido y guardarlo |

Puedes empezar con una y agregar las demás después. La URL sigue siendo la misma.

## 1. Crea el proyecto

Entra a [app.ganju.ai](https://app.ganju.ai) y crea un proyecto. Su **Inicio**
muestra la **URL de MCP** arriba a la derecha:

```
https://mcp.ganju.ai/el-slug-de-tu-proyecto
```

![El Inicio del proyecto con la URL MCP arriba a la derecha y sus botones de copiar y editar](/images/project-home.webp)

Selecciona el lápiz para elegir un nombre fácil de reconocer, como `mi-tienda`.
Hazlo antes de conectar cualquier app, porque cambiarlo después las desconecta.

## 2. Agrega una base de datos

Abre **Datos** y selecciona **Crear base de datos**. Después agrega una tabla de
una de estas tres formas:

- **Desde una hoja de cálculo:** elige **Nueva tabla desde un archivo** y sube un
  CSV o un Excel. Ganju sugiere el tipo de cada columna y tú puedes corregirlo.
- **A mano:** elige **Nueva tabla** y agrega sus columnas.
- **Pidiéndola:** dile al [Asistente](/es/docs/assistant/) "crea una tabla de
  nuestros productos con precio y existencias", revisa lo que propone y
  selecciona **Aplicar**.

![La pestaña Filas de una tabla: la cuadrícula y los botones para actualizar, importar y crear una fila](/images/data-rows.webp)

Escribe una **Descripción** corta para cada tabla, como "productos que vendemos,
con precio y existencias". La IA la lee para decidir qué tabla usar.

**¿Ya tienes una base de datos en otro lugar?** Ganju no se conecta directamente
a una base de datos externa como MySQL o PostgreSQL. Puedes importar una copia
desde un archivo,
[mantener una tabla al día con una hoja de cálculo](/es/docs/data/sheet-sync/), o
llegar a los datos en vivo por la API de tu sistema con un
[endpoint HTTP](/es/docs/tools/http-endpoints/).

## 3. Agrega tu conocimiento

Abre **Conocimiento → Recursos** y agrega los documentos desde los que debe
responder la IA: sube archivos, importa desde Google Drive u OneDrive, rastrea un
sitio web o pega texto. Cuando un documento muestra **Listo**, ya se puede buscar
en él.

Una regla sencilla para saber dónde va cada cosa: **las filas con campos van en
Datos, y las páginas que la gente lee van en Conocimiento.** Una lista de precios
con 500 productos funciona mejor como tabla. Una política de devoluciones
funciona mejor como documento.

## 4. Activa acciones

Abre **Acciones → Catálogo**, conecta una cuenta como Gmail o Google Calendar, y
activa solo las acciones que necesitas. Una lista corta también ayuda a la IA a
elegir la correcta.

![Acciones, pestaña Catálogo: la barra de herramientas expuestas, la búsqueda, los filtros y las tarjetas de integraciones](/images/tools-catalog.webp)

Si lo que necesitas no está en el catálogo, descríbeselo al
[Asistente](/es/docs/assistant/). Construye la acción, la prueba y no cambia nada
hasta que seleccionas **Aplicar**.

## 5. Conéctalo a Claude

Los nombres de los menús aparecen en inglés; en tu cuenta pueden verse en
español.

1. En Claude, abre tu [página de conectores](https://claude.ai/customize/connectors).
2. Selecciona **+ Add** y luego **Add custom connector**.
3. Pega tu URL de MCP y selecciona **Continue**.
4. Revisa el nombre, deja **OAuth** como método de inicio de sesión y selecciona
   **Add**.
5. Entra con tu cuenta de Ganju y aprueba la conexión.

Para usarlo en un chat, selecciona **+**, luego **Connectors**, y actívalo. En los
planes Team y Enterprise, un propietario agrega primero el conector y después
cada persona se conecta.

¿Usas **Claude Code**? Ejecuta esto en su lugar:

```bash
claude mcp add --transport http mi-tienda https://mcp.ganju.ai/mi-tienda
```

## 6. Conéctalo a ChatGPT

1. En la web, abre [Plugins](https://chatgpt.com/plugins) en ChatGPT.
2. Selecciona el botón de más y luego **Add custom MCP server**.
3. Escribe un nombre y pega tu URL de MCP en **Connection**.
4. Elige OAuth para la autenticación, confirma **I understand and want to
   continue** y selecciona **Create as a plugin**.
5. Entra con tu cuenta de Ganju y aprueba la conexión.

Para usarlo, empieza una conversación nueva, escribe **@** y elige tu plugin.

A diciembre de 2026, la guía de OpenAI lo ofrece para espacios de trabajo
Business, Enterprise y Edu, en la web, y es posible que un administrador deba
permitirlo. Los menús y los planes cambian, así que revisa la
[guía de OpenAI](https://help.openai.com/en/articles/12584461-developer-mode-and-mcp-apps-in-chatgpt)
y la
[guía de Claude](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)
si algún paso se ve diferente.

## 7. Pruébalo

Pide algo de cada parte:

- **Base de datos:** "¿Qué productos tienen menos de 5 unidades?"
- **Conocimiento:** "¿Qué dice nuestra política sobre devolver productos
  abiertos?"
- **Las dos:** "Un cliente quiere devolver un morral azul después de 20 días.
  ¿Puede hacerlo, y tenemos otro para cambiárselo?"
- **Acción:** "Suma 10 unidades al inventario del morral azul."

Si responde sin mirar tus datos, díselo: "revisa la tabla de inventario de mi
tienda".

## Quién puede ver tus datos

- **Solo los miembros del proyecto pueden conectarse.** Cada persona entra con su
  propia cuenta de Ganju, así que conocer la URL no basta.
- **Los miembros que se conectan pueden trabajar con todas las tablas.** Invita
  solo a quienes deban verlas todas.
- **Tú decides qué puede hacer.** Una acción apagada no se le ofrece a la IA.
- **Las acciones delicadas esperan tu aprobación.** Cuando la IA ya leyó algo como
  un correo o una página web, una acción como enviar un correo necesita tu sí
  en una página de Ganju. Para que te pregunte siempre, activa
  [Confirmar acciones sensibles](/es/docs/settings/#confirmar-acciones-sensibles).

## El mismo proyecto puede atender a tus clientes

Agrega un [canal](/es/docs/channels/) y la misma base de datos y los mismos
documentos responden en WhatsApp, Telegram, Slack o Discord. Ahí, las tablas
nuevas quedan ocultas para los clientes hasta que eliges qué puede leer o cambiar
el bot. Mira
[cómo montar un asistente de WhatsApp para un restaurante o una tienda](/es/blog/whatsapp-ai-assistant-restaurants-stores/).

## Preguntas frecuentes

**¿Necesito saber programar?** No. Los desarrolladores también pueden escribir
acciones en código y publicarlas con el [CLI `ganju`](/es/docs/tools/cli/).

**¿Cuánto cuesta?** Ganju Pro cuesta $29 dólares al mes y empieza con una prueba
gratis de 7 días (pide una tarjeta, y no se cobra nada si cancelas antes de que
termine). Los chats en Claude o ChatGPT no gastan tus respuestas mensuales del
bot, pero las llamadas a acciones a la medida cuentan para el cupo de tu plan.
Claude o ChatGPT los pagas aparte. Mira los [precios](/es/precios/).

**¿Puedo conectar el mismo servidor a los dos?** Sí, y también a Cursor, VS Code y
Gemini CLI. Todos usan la misma URL. Mira [Clientes MCP](/es/docs/mcp/).

**¿Por qué no aparece una acción nueva?** La app puede estar usando una lista
anterior. Vuelve a conectarla o empieza una conversación nueva.

**¿Puedo instalarlo en mis propios servidores?** Sí. Ganju es código abierto bajo
Apache-2.0. Mira [Instálalo tú mismo](/es/docs/deploy/).

[Empieza tu prueba gratis de 7 días →](https://app.ganju.ai)

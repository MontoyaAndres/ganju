---
title: Cómo darles a Claude y ChatGPT acceso a tus propios archivos y herramientas
description: Conecta Claude, ChatGPT, Cursor o Gemini CLI con tus documentos, Gmail, calendario y base de datos con una sola URL de MCP, sin montar un servidor ni programar.
date: 2026-12-17
updated: 2026-12-30
author: Ganju
---

**Respuesta corta:** pon tus archivos y herramientas en un proyecto de
[Ganju](https://app.ganju.ai), copia la URL de MCP del proyecto y agrégala como
conector personalizado en Claude o ChatGPT. El asistente puede entonces buscar
en tus documentos, usar tu Gmail o tu calendario, y leer o escribir en la base
de datos del proyecto. Ganju aloja el servidor MCP, se encarga del inicio de
sesión y retiene las acciones delicadas hasta que las apruebes cuando el
asistente ya leyó contenido externo, como un correo. No hay servidor que
mantener ni código que escribir.

## Por qué esto es difícil sin una herramienta

Claude, ChatGPT y la mayoría de las herramientas de IA para programar pueden
usar datos externos con el **Model Context Protocol (MCP)**. Hacerlo por tu
cuenta normalmente significa:

- escribir y alojar un servidor MCP,
- agregar OAuth para que solo se conecten las personas correctas,
- construir la búsqueda sobre tus documentos,
- conectar cada API (Gmail, Calendar, Notion…) y guardar sus credenciales de
  forma segura,
- y protegerte de un documento o un correo que intente manipular a la IA.

Ganju hace todo eso por ti. Un proyecto te da una URL de MCP, y todo lo que
agregas al proyecto aparece en cada asistente conectado.

## 1. Crea un proyecto y agrega tus archivos

Entra a [app.ganju.ai](https://app.ganju.ai) y crea un proyecto. En
**Recursos** puedes:

- subir PDF, Word, Excel, PowerPoint, CSV, Markdown y archivos de código,
- importar desde **Google Drive** u **OneDrive**, con sincronización diaria o
  semanal,
- **rastrear un sitio web**, como tu centro de ayuda,
- o pegar texto.

Ganju lo indexa todo, así que el asistente busca en tus archivos en vez de leer
cada uno completo. Mira [Recursos](/es/docs/resources/).

## 2. Activa las herramientas que necesitas

En **Herramientas**, activa integraciones del catálogo como **Gmail**,
**Outlook**, **Google Calendar**, **Cal.com**, **Slack**, **Notion**, **GitHub**
o la **búsqueda web**, y conecta cada cuenta una vez. También puedes:

- agregar un **endpoint HTTP** para llamar a una API tuya, sin programar;
- conectar otro **servidor MCP remoto**;
- darle al proyecto su propia [base de datos](/es/docs/data/), con tablas que el
  asistente puede leer y escribir;
- o pedirle al [Asistente](/es/docs/assistant/) que te construya una acción a
  la medida.

## 3. Copia la URL de MCP

El **Inicio** del proyecto muestra su URL de MCP, con la forma
`https://mcp.ganju.ai/<slug-del-proyecto>`.

## 4. Agrégala a tu asistente

- **Claude:** abre tu [página de conectores](https://claude.ai/customize/connectors),
  selecciona **+ Add** → **Add custom connector** y pega la URL.
- **ChatGPT:** en la web, abre [Plugins](https://chatgpt.com/plugins), selecciona
  el botón de más → **Add custom MCP server** y pega la URL en **Connection**. En
  una conversación nueva, escribe **@** para elegirlo.
- **Claude Code:**
  `claude mcp add --transport http mi-empresa https://mcp.ganju.ai/mi-empresa`
- **Cursor**, **VS Code** y **Gemini CLI** funcionan igual. Mira
  [Clientes MCP](/es/docs/mcp/) para cada uno.

La primera vez se abre un inicio de sesión de Ganju en tu navegador. Solo los
miembros del proyecto pueden conectarse, y si sacas a alguien, su acceso se
corta en su siguiente solicitud.

## 5. Pregúntale algo

Prueba con preguntas que necesitan tus propios datos:

- "¿Qué dice nuestra política de devoluciones sobre productos abiertos?"
- "Busca los correos de Acme de esta semana y redacta una respuesta."
- "Agrega una fila a la tabla de pedidos para Juan: dos pizzas grandes, entrega
  a las 7 pm."

Las herramientas de solo lectura (buscar, listar, leer) se ejecutan de una vez.
Cuando la sesión ya leyó contenido externo, como un correo o una página web,
una acción delicada como enviar un correo necesita primero tu sí en una página
de aprobación de Ganju. Eso evita que una instrucción escondida en un correo
actúe en tu nombre. Para que te pregunte antes de cada acción delicada, activa
[Confirmar acciones sensibles](/es/docs/settings/#confirmar-acciones-sensibles),
que viene desactivado.

## El mismo proyecto puede ser un bot de chat

Todo lo que configuras aquí también funciona en WhatsApp, Telegram, Slack y
Discord. Agrega un canal al proyecto y tus clientes o tu equipo pueden hacer
las mismas preguntas desde el celular. Mira
[Cómo crear un bot de IA para WhatsApp que responde desde tu Google Drive](/es/blog/whatsapp-ai-bot-google-drive/).

## Preguntas frecuentes

**¿Usar Ganju desde Claude o ChatGPT tiene costo aparte?** No se cobra aparte;
está incluido en Pro ($29 al mes, con una prueba gratis de 7 días). Claude o
ChatGPT los pagas como siempre.

**¿Qué planes de Claude y ChatGPT permiten conectores personalizados?** Depende
de cada proveedor y cambia con el tiempo. Revisa la
[guía de conectores de Claude](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)
y la [guía de servidores MCP personalizados de ChatGPT](https://help.openai.com/en/articles/12584461-developer-mode-and-mcp-apps-in-chatgpt).

**¿Puedo instalarlo en mis propios servidores?** Sí. Ganju es código abierto
bajo Apache-2.0. Mira [Instálalo tú mismo](/es/docs/deploy/).

**¿Necesito programar?** No. Los desarrolladores pueden agregar funciones con
el [CLI `ganju`](/es/docs/tools/cli/), pero los archivos, las herramientas del
catálogo, los endpoints HTTP y la base de datos funcionan desde el panel.

[Empieza tu prueba gratis de 7 días →](https://app.ganju.ai)

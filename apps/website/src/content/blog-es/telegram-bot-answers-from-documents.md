---
title: Cómo crear un bot de Telegram que responde desde tus documentos
description: Crea un bot de Telegram con @BotFather, dale tus PDF, archivos de Word, carpeta de Google Drive o sitio web, y deja que responda mostrando sus fuentes. Sin programar y sin servidor.
date: 2026-12-23
author: Ganju
---

**Respuesta corta:** crea un bot con **@BotFather**, la cuenta oficial de
Telegram, y copia su token. En [Ganju](https://app.ganju.ai), crea un proyecto,
agrega tus documentos y pega el token en **Canales → Agregar canal → Telegram**.
El bot busca en tus documentos para responder y muestra de qué archivo o página
salió cada respuesta. No hay servidor que mantener, webhook que configurar ni
código que escribir.

## Qué necesitas

- Una cuenta de Telegram, para crear el bot. Telegram no cobra por eso.
- Los documentos que el bot debe conocer: PDF, Word, PowerPoint, Excel, CSV,
  Documentos, Hojas de cálculo y Presentaciones de Google, o las páginas de un
  sitio web.
- Una cuenta de Ganju. Pro cuesta $29 dólares al mes y empieza con una prueba
  gratis de 7 días (pide una tarjeta, y no se cobra nada si cancelas antes de que
  termine).

## 1. Crea el bot con BotFather

1. En Telegram, busca **@BotFather**, la cuenta verificada con la marca azul.
2. Envíale `/newbot`.
3. Elige un nombre visible, como "Ayuda Acme".
4. Elige un username que termine en `bot`, como `acme_ayuda_bot`.
5. Copia el **token** que te envía BotFather. Se ve como `123456789:AA...`.

Trata el token como una contraseña: quien lo tenga controla tu bot.

## 2. Agrega tus documentos

Entra a [app.ganju.ai](https://app.ganju.ai) y crea un proyecto. Después abre
**Conocimiento → Recursos** y agrega lo que el bot debe saber:

- **Sube archivos** en **Mi carpeta**. Cada archivo puede pesar hasta 500 MB.
- **Importa desde Google Drive u OneDrive**, archivos sueltos o una carpeta
  entera. Activa la sincronización automática, diaria o semanal, y el bot sigue
  los cambios que hagas allá.
- **Rastrea un sitio web**, como tu centro de ayuda.
- **Pega texto**, para notas cortas que no están en ningún archivo.

Cada documento muestra **Indexando** y luego **Listo**. Desde ese momento el bot
puede buscar en él. Mira [Recursos](/es/docs/resources/) para ver todos los
formatos.

**Documentos escaneados:** si no puedes seleccionar el texto de un PDF, es la
foto de una página. Revísalo con una pregunta en el paso 5 y, si el bot no
encuentra la respuesta, sube una versión con texto real.

## 3. Conecta el bot

Abre **Canales → Agregar canal**, elige **Telegram**, pega el token en **Token del
bot** y selecciona **Conectar**.

![El panel para conectar un canal con Telegram seleccionado y un solo campo para el token del bot](/images/new-channel-telegram-1.webp)

Ganju revisa el token con Telegram y registra el webhook por ti. El canal queda
**Activo** de inmediato. Un token funciona en un solo lugar a la vez: si otro
servicio lo estaba usando, ese servicio deja de recibir mensajes.

## 4. Dile cómo responder

En la página **Canales**, abre **Instrucciones del bot** y escribe reglas cortas,
una por línea:

```
Responde en tres frases como máximo.
Responde siempre en el idioma de la pregunta.
Responde solo con nuestros documentos. Si la respuesta no está ahí, dilo.
```

La última regla es la más importante. Le dice al bot que admita lo que no sabe en
vez de adivinar.

## 5. Pruébalo con preguntas reales

Abre tu bot con el enlace `t.me/` que te dio BotFather y prueba tres tipos de
pregunta:

1. **Una cuya respuesta ya conoces**, para ver si encuentra el documento
   correcto.
2. **Una con palabras distintas a las del documento**, como la haría una persona.
3. **Una que tus documentos no responden.** El bot debe decir que no lo sabe.

![Un chat de Telegram donde el bot responde una pregunta a partir de un sitio web rastreado y cita el sitio como fuente](/images/resource-chat.webp)

Cada respuesta llega con botones que abren sus fuentes, con el número de página
en los PDF. En las notas internas que el bot debe usar pero nunca mostrar, apaga
**Citar este recurso en las respuestas** en ese recurso.

Si una respuesta está mal, abre las **Conversaciones** del canal en Ganju. Debajo
de cada respuesta ves qué consultó el bot. La causa más común es una copia vieja
de un documento que dice otra cosa: elimínala y vuelve a preguntar.

## Úsalo en un grupo

Agrega el bot a un grupo de Telegram y hazlo **administrador**, sin permisos
especiales: si no, Telegram no le pasa las menciones a un bot nuevo. Así también
responde ahí, pero solo cuando alguien lo **menciona**, **responde** a uno de sus mensajes o le envía un comando.
Ignora el resto de la conversación. Si no puedes agregarlo, revisa **Allow
Groups** en BotFather (`/mybots` → tu bot → **Bot Settings**).

## Qué más puede hacer

- **Las notas de voz** se transcriben y se responden como si fueran texto.
- **Comandos**: cada [prompt](/es/docs/prompts/) que guardes en el proyecto
  aparece en el menú **/** del bot, como `/resumen`.
- **Archivos**: si le piden "la lista de precios", el bot puede enviar el archivo.
- **Una persona puede entrar**: abre un chat privado en Ganju y selecciona **Tomar
  este chat** para responder tú.
- **Acciones**: con [herramientas](/es/docs/tools/), el bot también puede revisar
  un calendario, enviar un correo o guardar datos.

## Preguntas frecuentes

**¿Cualquiera que encuentre el bot puede usarlo?** Sí. Un bot de Telegram es
público para quien conozca su username, así que agrega solo documentos que esas
personas puedan leer. Apagar las citas oculta la fuente, no el contenido.

**¿Cómo evito que una persona mande cientos de mensajes?** Cada canal tiene un
límite de **Respuestas por cliente**, de 50 en 24 horas por defecto. Lo cambias en
el **Resumen** del canal.

**¿Qué modelo de IA usa?** El modelo por defecto de Ganju, sin configurar nada.
También puedes agregar tu propio proveedor y tu llave de API en
[Ajustes](/es/docs/settings/#modelos-trae-el-tuyo) y elegirlo para el canal.

**¿Cuánto cuesta tenerlo funcionando?** Pro incluye 3.000 respuestas del bot al
mes, hasta 1.000 de ellas con el modelo de IA de Ganju. Mira los
[precios](/es/precios/) para lo que pase de ahí. En la prueba tienes hasta 300
respuestas con el modelo de Ganju.

**¿El mismo bot puede responder en WhatsApp?** Sí. Agrega un canal de WhatsApp al
mismo proyecto y responde desde los mismos documentos. Mira
[cómo crear un bot de IA para WhatsApp que responde desde tu Google Drive](/es/blog/whatsapp-ai-bot-google-drive/).

La [guía de Telegram](/es/docs/channels/telegram/) cubre todas las opciones y qué
hacer cuando algo falla.

[Empieza tu prueba gratis de 7 días →](https://app.ganju.ai)

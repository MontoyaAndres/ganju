---
title: Cómo crear un bot de IA para WhatsApp que responde desde tu Google Drive
description: Conecta un número de WhatsApp a un bot de IA que lee tus archivos de Google Drive, los mantiene sincronizados, cita sus fuentes y deja que una persona tome cualquier chat. Sin programar.
date: 2026-12-17
updated: 2026-12-23
author: Ganju
---

**Respuesta corta:** crea un proyecto en [Ganju](https://app.ganju.ai), importa
la carpeta de Google Drive donde tienes tus menús, listas de precios o preguntas
frecuentes, y conecta tu número de WhatsApp Business como canal. El bot les
responde a tus clientes desde esos archivos, se mantiene al día cuando los
editas en Drive, muestra el archivo que usó y te deja entrar a cualquier
conversación. No hace falta programar. Si usas la app WhatsApp Business, la
conectas escaneando un código QR y la sigues usando.

## Qué necesitas

- Una cuenta de Ganju. Pro cuesta $29 al mes y empieza con una prueba gratis de
  7 días.
- Una cuenta de Google con los archivos que el bot debe conocer: PDF, Word,
  Excel, PowerPoint, o Documentos, Hojas de cálculo y Presentaciones de Google.
- Un número de teléfono para WhatsApp. Puede ser el mismo al que ya te escriben
  tus clientes: si está en la app WhatsApp Business, ahí se queda. Para cualquier
  otro número también necesitas una cuenta de Meta for Developers.

## 1. Crea un proyecto

Entra a [app.ganju.ai](https://app.ganju.ai) y crea un proyecto, por ejemplo
"Atención al cliente". Todo lo que el bot sabe y puede hacer vive en ese
proyecto, y el mismo proyecto puede responder después en Telegram, Slack,
Discord, o dentro de Claude y ChatGPT.

## 2. Importa tus archivos de Google Drive

Abre **Recursos**, elige **Agregar desde Google Drive** y conecta tu cuenta de
Google. Elige archivos sueltos o una carpeta entera y selecciona **Agregar lo
seleccionado**. Ganju los lee y los indexa, para que el bot los busque cuando un
cliente pregunta.

- **Elige una carpeta, no solo archivos.** Los archivos nuevos que pongas
  después en esa carpeta también se importan.
- **Activa la sincronización automática** (cada día o cada semana) para que los
  cambios de precio que hagas en Drive le lleguen al bot sin entrar a Ganju. Lo
  que borres de Drive también se borra del bot.
- **Deja las citas activadas** en los documentos públicos. En WhatsApp el bot
  agrega una lista corta de **Fuentes** con enlaces, para que el cliente pueda
  revisar el original. Apágalas en las notas internas que el bot debe usar pero
  nunca mostrar.

Mira [Recursos](/es/docs/resources/) para los tipos y tamaños de archivo.

## 3. Dile al bot cómo responder

En la página **Canales**, abre **Instrucciones del bot** y escribe unas reglas
cortas:

```
Responde en dos frases como máximo.
Responde siempre en el idioma del cliente.
Si no encuentras la respuesta en nuestros archivos, dilo y ofrece pasar el chat a una persona.
```

Deja los datos como precios y horarios en tus archivos de Drive, no en las
instrucciones. Así hay un solo lugar donde actualizarlos.

## 4. Conecta WhatsApp

En Ganju, ve a **Canales → Agregar canal → WhatsApp**.

**Si usas la app WhatsApp Business**, primero actualízala y desactiva sus mensajes
de bienvenida y de ausencia, para que no pausen el bot. Luego:

1. Selecciona **Conectar con Meta**, inicia sesión y elige tu negocio.
2. Elige el número que usas en la app.
3. Escanea el código QR con ese celular.

![El panel de WhatsApp en Ganju: Sigue usando tu app WhatsApp Business, sus tres pasos, el botón Conectar con Meta y la opción Conectar con un token](/images/whatsapp-connect-meta-es.webp)

Eso es todo. El bot responde en tu número, y tu equipo puede seguir respondiendo
desde el celular y WhatsApp Web.

**Para cualquier otro número**, selecciona **Conectar con un token**. Creas una app
de Meta y un token permanente, los pegas en Ganju y apuntas el webhook de Meta a
Ganju. Toma más tiempo, pero se hace una sola vez. La
[guía de WhatsApp](/es/docs/channels/whatsapp/#conecta-con-un-token) recorre cada
pantalla.

## 5. Pruébalo y mira las conversaciones

Escríbele a tu número desde otro teléfono y pregunta algo que solo esté en tus
archivos. Después abre las **Conversaciones** del canal para ver cada chat, la
respuesta que dio el bot y las fuentes que usó.

Para que el bot le pase chats a tu equipo, como dicen las instrucciones de
ejemplo, abre el **Resumen** del canal y, en **Cuando una persona interviene**,
activa **Dejar que el bot pase chats a una persona**. Viene desactivado. Con eso,
el bot deja de responder ese chat y les envía un correo a los administradores de
tu organización con lo que quiere el cliente.

También puedes entrar tú: selecciona **Tomar este chat**. El bot
deja de responder ese chat y tú contestas desde Ganju, en un computador o en el
navegador del celular. Selecciona **Devolver al bot** cuando termines.

## Qué más puede hacer el bot

- **Las notas de voz** se transcriben y se responden como si fueran texto.
- **Las fotos y los PDF** que mandan los clientes se pueden leer, si activas
  **Leer fotos y documentos** en el canal.
- **Acciones**: con [herramientas](/es/docs/tools/), el bot puede revisar un
  calendario, agendar una cita, enviar un correo o guardar un pedido en la
  [base de datos](/es/docs/data/) del proyecto. Para que le
  pregunte al cliente con botones de Sí / No antes de las acciones delicadas,
  activa
  [Confirmar acciones sensibles](/es/docs/settings/#confirmar-acciones-sensibles),
  que viene desactivado.

## Preguntas frecuentes

**¿Necesito saber programar?** No. Todos los pasos de arriba se hacen en el
panel de Ganju y en la ventana de Meta. Los desarrolladores pueden agregar funciones
propias con el [CLI `ganju`](/es/docs/tools/cli/), pero no es necesario.

**¿Puedo seguir usando mi número de WhatsApp actual?** Sí. Con **Conectar con
Meta**, un número de la app WhatsApp Business se queda en tu celular, con sus chats,
mientras el bot responde en él.
[La guía de WhatsApp](/es/docs/channels/whatsapp/#qué-cambia-meta-en-tu-app) dice las
pocas cosas que Meta cambia en la app.

**¿Qué pasa cuando actualizo un archivo en Google Drive?** Con la
sincronización automática activada, Ganju indexa la versión nueva en la próxima
sincronización diaria o semanal. También puedes seleccionar **Sincronizar
ahora** cuando quieras.

**¿También funciona en Telegram?** Sí. Agrega un canal de Telegram al mismo
proyecto y responde desde los mismos archivos. Telegram solo necesita un token
de bot de @BotFather.

[Empieza tu prueba gratis de 7 días →](https://app.ganju.ai)

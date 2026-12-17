---
title: Messenger
description: 'Responde los chats de Messenger de tu página de Facebook: inicia sesión con Facebook, elige la página y el bot contesta en el chat.'
order: 52.7
updated: 2026-12-17
---

En **Messenger**, el bot responde los mensajes que le escriben a la **página de
Facebook** de tu negocio. No hay tokens que copiar: inicias sesión con
Facebook, eliges la página y Ganju hace el resto.

## Antes de empezar

- **Una página de Facebook** del negocio.
- **Un rol en ella que pueda gestionar mensajes.** Debes ser administrador de
  la página o tener un rol que pueda gestionar sus mensajes.

## 1. Conecta la página

1. En tu proyecto, abre **Canales → Agregar canal** y elige **Messenger**.
2. Elige un **Modelo de lenguaje**, o deja **Modelo por defecto**.
3. Selecciona **Conectar con Facebook**. Se abre Facebook: inicia sesión, elige
   la página del negocio y permite que Ganju lea y responda sus mensajes.
4. Si administras varias páginas, Ganju pregunta **¿Qué página responde en
   Messenger?** Elige la que atiende el bot.
5. Vuelves a Ganju con el canal **Activo** y el nombre de la página en su
   tarjeta.

Desde ese momento el bot le responde a **todos** los que le escriben a la
página, así que configura primero las
[instrucciones del bot](/es/docs/channels/#dile-a-tu-bot-cómo-responder). Para
conectarla sin responder todavía, pon el canal en **En pausa** en su **Resumen**
justo después.

Una página solo puede estar conectada a un proyecto a la vez.

## 2. Pruébalo

Desde **otra** cuenta de Facebook, escríbele a la página. La respuesta tarda
unos segundos, porque el bot espera a que el cliente termine de escribir (mira
**Tiempo de respuesta** en
[Ajustes del canal](/es/docs/channels/#ajustes-del-canal)).

## Qué funciona en Messenger

- **Texto**: se responde con tus recursos, herramientas y datos. Messenger no
  muestra negritas ni títulos, así que las respuestas llegan como texto simple,
  y las largas se dividen en varios mensajes.
- **Notas de voz**: se transcriben y se responden como texto.
- **Fotos y documentos**: se leen cuando **Leer fotos y documentos** está
  activado en el **Resumen** del canal. Varias fotos enviadas juntas reciben
  una sola respuesta.
- **Stickers y enlaces**: el bot sabe que el cliente envió uno, y toma un 👍
  como un me gusta.
- **Archivos del bot**: imágenes, videos, audios y documentos de tus
  [recursos](/es/docs/resources/).
- **Confirmaciones**: activa
  [Confirmar acciones sensibles](/es/docs/settings/#confirmar-acciones-sensibles)
  (viene desactivado) y el bot pregunta antes de una acción sensible,
  y el cliente responde sí o no en un mensaje.
  Aunque esté desactivado, el bot pregunta si en el chat ya se leyó contenido
  externo, como una página web o un archivo.

Messenger no tiene menú de comandos: los [prompts](/es/docs/prompts/) no se
pueden ejecutar con **/**, y `/link` no está disponible.

## Responde tú mismo a un cliente

Responde desde la conversación en Ganju, o desde la bandeja de entrada de la
página en Facebook o Meta Business Suite. De cualquier forma el bot se calla en
ese chat, y lo retoma cuando seleccionas **Devolver al bot**, o solo después de
las horas que configuraste. Una respuesta de texto escrita en la bandeja de la
página aparece en el hilo de Ganju como de tu equipo. Una foto o nota de voz
enviada desde ahí no aparece, y no hace que el bot se calle.

Con **Dejar que el bot pase chats a una persona** activado, los administradores
de tu organización reciben un correo cuando un cliente necesita a alguien. Mira
[Deja que una persona tome un chat](/es/docs/channels/#deja-que-una-persona-tome-un-chat).

## La ventana de 24 horas

Messenger solo le permite a una página escribirle a alguien dentro de las **24
horas siguientes a su último mensaje**. El bot siempre responde dentro de ese
plazo, pero tus respuestas desde Ganju, los mensajes de tus
[funciones](/es/docs/data/functions/) y las
[difusiones](/es/docs/channels/broadcasts/) no pueden salir después. Messenger
no tiene plantillas de mensaje, así que el cliente tiene que volver a escribir
primero.

## Desconecta Ganju

Pausa o elimina el canal en su **Resumen**. Eliminarlo borra su historial de
conversaciones.

También puedes quitar Ganju desde Facebook, en **Configuración →
Integraciones comerciales**. El canal muestra entonces un problema y el bot deja
de responder, pero sus conversaciones se conservan. Para recuperarlo, abre el
canal, selecciona **Conectar con Facebook** y elige la misma página.

## Solución de problemas

- **El bot no responde.** Revisa que el canal esté **Activo**. Si el canal dice
  que los mensajes no le llegan a Ganju, selecciona **Conectar con Facebook** en
  ese aviso.
- **Dejó de responderle a un cliente.** Probablemente alguien de tu equipo
  respondió en ese chat. Selecciona **Devolver al bot** en la conversación.
- **El canal dice que Facebook ya no acepta el acceso de Ganju.** El acceso se
  quitó o venció, o cambió tu rol en la página. Selecciona **Conectar con
  Facebook** en ese aviso y elige la misma página; las conversaciones se
  conservan.
- **«Facebook no compartió la página de este canal».** Al volver a conectar, no
  se seleccionó la página. Inicia sesión de nuevo y selecciónala.
- **«Facebook no compartió ninguna página en la que puedas responder
  mensajes».** Selecciona la página cuando Facebook lo pida y revisa tu rol en
  ella.
- **Los clientes reciben dos saludos.** La **respuesta instantánea** de Meta
  está activada en la página. Ganju ignora las respuestas automáticas de
  Meta, así que el bot sigue respondiendo, pero el cliente lee las dos.
  Desactívala en Meta Business Suite, en **Bandeja de entrada →
  Automatizaciones**.
- **«Esa página ya está conectada a otro proyecto».** Elimina ese canal
  primero.
- **El bot no dice qué hay en una foto o documento.** Activa **Leer fotos y
  documentos** en el **Resumen** del canal.

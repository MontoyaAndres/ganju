---
title: Instagram
description: "Responde los mensajes directos de Instagram de tu negocio: inicia sesión con tu cuenta profesional, permite el acceso a los mensajes y el bot contesta en el chat."
order: 52.5
updated: 2026-12-17
---

En **Instagram**, el bot responde los **mensajes directos** que le escriben a tu
negocio. No hay tokens que copiar ni necesitas una página de Facebook: inicias
sesión con Instagram o Facebook y Ganju hace el resto.

## Antes de empezar

- **Una cuenta profesional** (empresa o creador). Una cuenta personal no se
  puede conectar. Cambiarla es gratis, en la configuración de la app de
  Instagram.
- **Un portafolio comercial de Meta** al que pertenezca la cuenta. Meta lo pide
  al conectarla.
- **El acceso a los mensajes activado.** En la app de Instagram del celular,
  con la cuenta del negocio, ve a **Configuración → Mensajes y respuestas a
  historias → Controles de mensajes → Herramientas conectadas** y activa
  **Permitir acceso a los mensajes**. Herramientas conectadas está al final de
  esa pantalla y no aparece en el sitio web de Instagram. Sin esto, ningún
  mensaje le llega al bot.

## 1. Conecta la cuenta

1. En tu proyecto, abre **Canales → Agregar canal** y elige **Instagram**.
2. Escoge un **Modelo de lenguaje** o deja **Modelo por defecto**.
3. Selecciona **Conectar con Instagram**. Se abre la ventana de Meta: inicia
   sesión con el Instagram **del negocio** o con Facebook, elige tu portafolio
   comercial y la cuenta de Instagram, y permite que Ganju lea y responda sus
   mensajes. Si tu negocio compartió varias cuentas, Ganju te pregunta cuál
   atiende el bot.
4. Vuelves a Ganju con el canal **Activo** y tu `@usuario` en su tarjeta.

Desde ese momento el bot le responde a **todo el que le escriba** a la cuenta,
así que prepara antes las
[instrucciones del bot](/es/docs/channels/#dile-a-tu-bot-cómo-responder). Para
conectarlo sin que responda todavía, pon el canal **En pausa** en su **Resumen**
apenas lo conectes.

Una cuenta de Instagram puede estar conectada a un solo proyecto a la vez.

## 2. Pruébalo

Desde **otra** cuenta de Instagram, escríbele al negocio. La respuesta tarda
unos segundos, porque el bot espera a que el cliente termine de escribir (mira
**Tiempo de respuesta** en [Ajustes del canal](/es/docs/channels/#ajustes-del-canal)).

## Qué funciona en Instagram

- **Texto**: lo responde con tus recursos, herramientas y datos. Instagram no
  muestra negritas ni títulos, así que las respuestas llegan como texto simple,
  y las largas se dividen en varios mensajes.
- **Notas de voz**: se transcriben y se responden como texto.
- **Fotos**: las lee cuando **Leer fotos y documentos** está activado en el
  **Resumen** del canal. En Instagram no lee documentos.
- **Respuestas y menciones en historias, publicaciones y reels compartidos**: el
  bot sabe que el cliente envió uno, pero no ve su contenido.
- **Archivos que envía el bot**: imágenes JPG y PNG, videos, audios y PDF de tus
  [recursos](/es/docs/resources/).
- **Confirmaciones**: activa
  [Confirmar acciones sensibles](/es/docs/settings/#confirmar-acciones-sensibles)
  (viene desactivado) y el bot pregunta antes de una acción sensible,
  y el cliente responde sí o no en un mensaje.
  Aunque esté desactivado, el bot pregunta si en el chat ya se leyó contenido
  externo, como una página web o un archivo.

En Instagram no hay menú de comandos: los [prompts](/es/docs/prompts/) no se
pueden usar con **/**, y `/link` no está disponible.

## Escríbele a quien comenta

Cuando alguien comenta una de tus publicaciones, Ganju le puede enviar un
mensaje privado. Si lo responde, el bot sigue la conversación como cualquier
otra.

1. Abre el **Resumen** del canal y busca **Comentarios en tus publicaciones**.
2. Activa **Enviar un mensaje privado a quien comenta**.
3. En **Qué comentarios**, elige **Solo los que tienen una palabra clave** o
   **Todos los comentarios**. Las palabras clave van separadas por comas, como
   `MENÚ, PRECIO`. Se buscan como palabras completas y no importan las
   mayúsculas ni las tildes: `menu` coincide con «¿Me pasas el MENÚ?» pero no
   con «menudo».
4. Escribe el **Mensaje privado**, en un solo mensaje de Instagram.
   **Termínalo con una pregunta**: Instagram solo deja que el bot vuelva a
   escribir cuando la persona responde.
5. Si quieres, agrega una **Respuesta pública**, que se publica debajo del
   comentario después de enviar el mensaje privado, como «¡Te enviamos un
   mensaje!».
6. Elige un **Límite diario** (se recomiendan 500 mensajes en 24 horas) y
   selecciona **Activar**.

Cada persona recibe un mensaje por publicación, y los comentarios que pasan el
límite diario no reciben ninguno, ni después. Los comentarios de tu propia
cuenta se ignoran. La sección muestra cuántos mensajes salieron en las últimas
24 horas, cuántos dejó por fuera el límite y por qué falló alguno.

La conversación aparece en Ganju con el comentario del que vino. Para cambiar lo
que dice el bot cuando responden, edita las
[instrucciones del bot](/es/docs/channels/#dile-a-tu-bot-cómo-responder) o
pídeselo al [Asistente](/es/docs/assistant/).

## Responde tú mismo a un cliente

Contesta desde la conversación en Ganju o directamente en la app de Instagram.
En ambos casos el bot se queda callado en ese chat, y lo retoma cuando
seleccionas **Devolver al bot**, o solo, después de las horas que definiste. Una
respuesta de texto escrita en la app de Instagram aparece en la conversación de
Ganju como de tu equipo. Una foto o nota de voz enviada desde la app no aparece
ahí, y tampoco hace que el bot se quede callado.

Con **Dejar que el bot pase chats a una persona** activado, los administradores
de tu organización reciben un correo cuando un cliente necesita a alguien. Mira
[Deja que una persona tome un chat](/es/docs/channels/#deja-que-una-persona-tome-un-chat).

## La ventana de 24 horas

Instagram solo le permite a un negocio escribirle a alguien dentro de las **24
horas siguientes a su último mensaje**. El bot siempre responde dentro de ese
plazo, pero tus respuestas desde Ganju, los mensajes de tus
[funciones](/es/docs/data/functions/) y las
[difusiones](/es/docs/channels/broadcasts/) no pueden salir después. Instagram no
tiene plantillas de mensaje, así que el cliente tiene que volver a escribir
primero.

## Desconecta Ganju

Pausa o elimina el canal en su **Resumen**. Eliminarlo borra su historial de
conversaciones.

También puedes quitar a Ganju de tu portafolio comercial, en la configuración de
Meta Business Suite. El canal muestra entonces un problema y el bot deja de
responder, pero las conversaciones se conservan. Para recuperarlo, abre el canal
y selecciona **Conectar con Instagram**.

## Solución de problemas

- **El bot no responde.** Revisa que **Permitir acceso a los mensajes** esté
  activado en la app de Instagram y que el canal esté **Activo**.
- **Dejó de responderle a un cliente.** Seguramente alguien de tu equipo
  contestó en ese chat. Selecciona **Devolver al bot** en la conversación.
- **El canal dice que Instagram ya no acepta el acceso de Ganju.** El acceso se
  quitó o venció. Selecciona **Conectar con Instagram** en ese aviso y
  elige la misma cuenta; las conversaciones se conservan.
- **«Esa cuenta de Instagram ya está conectada a otro proyecto».** Elimina
  primero ese canal.
- **El bot no dice qué hay en una foto.** Activa **Leer fotos y documentos** en
  el **Resumen** del canal.

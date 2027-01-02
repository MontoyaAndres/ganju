---
title: 'Un asistente de IA para Instagram: responde mensajes y escríbele a quien comenta'
description: Conecta tu cuenta de Instagram a Ganju y deja que un bot de IA responda los mensajes directos, le escriba a quien comenta, consulte tu inventario y guarde pedidos. Todas las funciones, paso a paso.
date: 2027-01-02
author: Ganju
---

**Respuesta corta:** en [Ganju](https://app.ganju.ai), abre **Canales → Agregar
canal → Instagram**, selecciona **Conectar con Instagram** y elige la cuenta de tu
negocio. Desde ese momento el bot responde tus mensajes directos. Agrega tus
documentos (**Conocimiento**), tus productos (**Datos**) y acciones como guardar
un pedido (**funciones**), y responderá con tu propia información. También puede
enviarle un mensaje privado a quien comenta tus publicaciones.

## Qué hace en Instagram

| Tu cliente…                                  | El bot…                                                             |
| -------------------------------------------- | ------------------------------------------------------------------- |
| Escribe un mensaje directo                   | Responde con tu conocimiento, tus datos y tus acciones              |
| Manda una nota de voz                        | La convierte en texto y la responde                                 |
| Manda una foto                               | La lee, si activas esa opción                                       |
| Comenta una palabra clave en una publicación | Le envía un mensaje privado y sigue la conversación                 |
| Pide un archivo                              | Envía una imagen, un video, un audio o un PDF que agregaste a Ganju |
| Necesita a una persona                       | Te pasa el chat y se queda callado                                  |

Cuando un cliente responde una historia o comparte una publicación o un reel, el
bot sabe que lo envió, pero no puede ver su contenido. En Instagram tampoco lee
documentos.

## Antes de empezar

- **Una cuenta profesional** (empresa o creador). Cambiarla es gratis, en la
  configuración de la app de Instagram.
- **Un portafolio comercial de Meta** al que pertenezca la cuenta.
- **El acceso a los mensajes activado.** En la app de Instagram del celular, ve a
  **Configuración → Mensajes y respuestas a historias → Controles de mensajes →
  Herramientas conectadas** y activa **Permitir acceso a los mensajes**. Sin esto,
  ningún mensaje le llega al bot.

No necesitas una página de Facebook ni copiar ningún token.

## El ejemplo: una tienda de ropa

Imagina una tienda pequeña que vende por Instagram. Todo el día recibe los mismos
mensajes: "¿cuánto cuesta la chaqueta?", "¿la tienen en M?", "¿hacen envíos a mi
ciudad?". Vamos a crear un bot que los responda y tome el pedido. Los productos y
los precios son inventados; usa los tuyos.

## 1. Agrega lo que el bot debe saber

Crea un proyecto, abre **Conocimiento → Recursos** y agrega lo que le darías a
leer a un empleado nuevo: tus políticas de envío y de cambios, la guía de tallas y
las preguntas frecuentes. Puedes subir archivos, pegar texto, importar desde
Google Drive u OneDrive, o agregar tu sitio web.

Cuando un recurso muestra **Listo**, el bot ya puede buscar en él. Pregúntale
"¿puedo cambiarla si no me queda?" y responderá con tu política.

![Conocimiento, pestaña Recursos: Google Drive, OneDrive, Sitios web y Mi carpeta](/images/knowledge-resources.webp)

## 2. Agrega tus productos como datos

Los precios y el inventario cambian seguido, así que guárdalos en una tabla y no
en un documento. Abre **Datos**, crea la base de datos y elige **Nueva tabla desde
un archivo** para subir tu CSV o tu Excel:

| producto         | talla | color | precio  | existencias |
| ---------------- | ----- | ----- | ------- | ----------- |
| Chaqueta de jean | M     | negro | 180.000 | 3           |
| Chaqueta de jean | L     | arena | 180.000 | 0           |

**Las tablas nuevas están ocultas para los clientes.** En la pestaña **Esquema** de
la tabla, en **Ajustes de la tabla**, pon el **Acceso del asistente** en **Leer**
para que el bot consulte los productos sin poder cambiarlos.

En una tabla con datos de clientes, como los pedidos, activa también **Cada cliente
ve solo sus propias filas**. Así, "¿dónde está mi pedido?" solo encuentra el pedido
de esa persona.

## 3. Agrega una función para tomar pedidos

Una **función** es un programa pequeño que tu bot ejecuta para hacer algo siempre
de la misma manera, como calcular un total. No tienes que escribirla. Abre la
pestaña **Asistente** y descríbela:

```
Cuando un cliente quiera comprar, pídele el producto, la talla, el color, el
nombre, la dirección y la ciudad. Revisa que haya existencias, suma 12.000 de
envío, muestra el total y pídele que confirme. Después guarda el pedido,
descuéntalo del inventario y envíamelo por correo.
```

El Asistente la construye, la prueba y muestra una tarjeta **Listo para aplicar**.
Tus clientes no ven nada nuevo hasta que presionas **Aplicar**.

![Una tarjeta "Listo para aplicar" con un resumen, la lista de cambios y el botón Aplicar](/images/assistant-change-card.webp)

Hay otras dos formas de agregar acciones:

- **Las que ya están hechas:** en **Acciones → Catálogo** encuentras Gmail, Google
  Calendar, Slack y más.
- **Tu propio código:** los desarrolladores pueden escribir funciones y publicarlas
  con el [CLI `ganju`](/es/blog/build-mcp-server-chatbot-ganju-cli/). En Instagram,
  la función recibe quién está escribiendo en
  [`ctx.customer`](/es/docs/data/functions/).

## 4. Dile cómo responder

En **Canales**, abre **Instrucciones del bot** y escribe reglas cortas:

```
Responde en dos frases como máximo, con un tono amable.
Responde en el idioma del último mensaje del cliente.
Nunca ofrezcas descuentos.
Si hay una queja, pasa el chat a una persona.
```

Antes de conectar Instagram, pruébalo con **Probarlo**, en la pestaña Asistente.
Pide una talla agotada y revisa a mano el total de un pedido. Las pruebas pueden
guardar filas y enviar correos de verdad, así que borra después los pedidos de
prueba.

## 5. Conecta Instagram

1. Abre **Canales → Agregar canal** y elige **Instagram**.
2. Deja **Modelo por defecto** como modelo de lenguaje, o elige el tuyo.
3. Selecciona **Conectar con Instagram** e inicia sesión con el Instagram del
   negocio o con Facebook.
4. Elige tu portafolio comercial y la cuenta, y permite que Ganju lea y responda
   sus mensajes.

![El panel Conectar canal con Instagram elegido, sus tres pasos y el botón Conectar con Instagram](/images/instagram-connect-es.webp)

El bot empieza a responderle a **todo el que escriba**. Si aún no estás listo, pon
el canal **En pausa** en su **Resumen**. Para probarlo, escribe desde otra cuenta
de Instagram.

## 6. Escríbele a quien comenta

Publicas una chaqueta y escribes "comenta CHAQUETA y te enviamos los detalles".
Ganju puede responder esos comentarios por ti:

1. Abre el **Resumen** del canal y busca **Comentarios en tus publicaciones**.
2. Activa **Enviar un mensaje privado a quien comenta**.
3. Elige **Solo los que tienen una palabra clave** o **Todos los comentarios**.
4. Escribe el **Mensaje privado** y **termínalo con una pregunta**. Instagram solo
   deja que el bot vuelva a escribir cuando la persona responde.
5. Si quieres, agrega una **Respuesta pública** y elige un **Límite diario**.
   Después selecciona **Activar**.

![Comentarios en tus publicaciones: el interruptor, las palabras clave CHAQUETA y PRECIO, el mensaje privado, la respuesta pública y el límite diario](/images/instagram-comments-es.webp)

Cada persona recibe un mensaje por publicación. No importan las mayúsculas ni las
tildes, así que "chaqueta" y "CHAQUETA" funcionan igual. Si responde, el bot sigue
la conversación con tus productos y tu función de pedidos.

## 7. Ajusta el canal

Estas opciones están en el **Resumen** del canal:

- **Leer fotos y documentos:** deja que el bot lea las fotos que mandan los
  clientes.
- **Tiempo de respuesta:** espera 5 segundos por defecto, para que varios mensajes
  cortos reciban una sola respuesta.
- **Respuestas por cliente:** 50 en 24 horas por defecto, para frenar el spam.
- **Recordar a los clientes:** guarda lo que cada uno le cuenta, como su talla o su
  dirección. Viene desactivado.
- **Dejar que el bot pase chats a una persona:** el bot deja de responder y te llega
  un correo con un resumen.

También puedes intervenir cuando quieras. Responde desde **Conversaciones** en
Ganju o desde la app de Instagram, y el bot se queda callado en ese chat hasta que
seleccionas **Devolver al bot** o pasan 12 horas.

## Lo que Instagram no permite

Un negocio solo puede escribirle a alguien **dentro de las 24 horas siguientes a su
último mensaje**. Eso incluye tus propias respuestas desde Ganju, los mensajes
automáticos y las [difusiones](/es/docs/channels/broadcasts/). Instagram no tiene
plantillas para escribir después, como WhatsApp. Si necesitas enviar un mensaje al
día siguiente, pide en el chat un correo o un número de WhatsApp.

## Preguntas frecuentes

**¿Cuánto cuesta?** Ganju Pro cuesta $29 dólares al mes y empieza con una prueba
gratis de 7 días (pide una tarjeta, y no se cobra nada si cancelas antes de que
termine). Incluye 3.000 respuestas del bot al mes, de las cuales hasta 1.000 pueden
ser con nuestro modelo de IA. Mira los [precios](/es/precios/).

**¿Puedo usar el mismo bot en WhatsApp y Messenger?** Sí. Agrega esos canales al
mismo proyecto y comparten el conocimiento, los datos y las funciones. Mira
[cómo conectar Messenger](/es/blog/messenger-ai-bot-facebook-page/).

**¿Puedo conectar una cuenta personal?** No. Tiene que ser una cuenta profesional.

**El bot no responde. ¿Qué reviso?** Que **Permitir acceso a los mensajes** esté
activado en la app de Instagram y que el canal esté **Activo**. La
[guía de Instagram](/es/docs/channels/instagram/) tiene más respuestas.

[Empieza tu prueba gratis de 7 días →](https://app.ganju.ai)

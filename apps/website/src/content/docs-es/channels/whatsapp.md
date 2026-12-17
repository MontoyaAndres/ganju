---
title: WhatsApp
description: "Conecta la Cloud API de WhatsApp Business (Meta): crea un token permanente de usuario del sistema, toma tu Phone number ID, apunta el webhook a Ganju y administra las plantillas de mensaje."
order: 52
updated: 2026-12-17
---

**WhatsApp** funciona sobre la **Cloud API de WhatsApp Business** de Meta. La
configuración tiene algunos pasos más que los otros canales porque ocurre en el
panel de Meta, pero es una sola vez. Crearás una app de Meta, generarás un token
de acceso **permanente**, copiarás tu **Phone number ID** y luego pegarás la
**Callback URL** de Ganju de vuelta en Meta.

## Usa el número que ya tienes

Tus clientes pueden seguir escribiendo al número que conocen. Si hoy está en
la **app WhatsApp Business** (o en WhatsApp normal), pásalo a tu app de Meta y
responde desde Ganju: el bot contesta, y tú intervienes desde la conversación
cuando quieras (mira
[Deja que una persona tome un chat](/es/docs/channels/#deja-que-una-persona-tome-un-chat)).

Antes de empezar, ten en cuenta qué cambia:

- **Se pierde el historial de chats de ese celular.** Liberar el número
  elimina la cuenta de WhatsApp en la app, con sus chats y su copia de
  seguridad, y no se puede traer a Ganju. Si esos chats importan, exporta los
  que necesites antes (paso 1), o **deja la app con ese número y conecta un
  número nuevo** a Ganju para el bot.
- El número **sale de la app de WhatsApp** en ese celular. Tú y tu equipo
  responden desde Ganju, en un computador o en el navegador del celular.
- Tus clientes conservan sus chats contigo en sus celulares y los mensajes
  nuevos llegan como siempre.
- Meta no cobra por pasar el número. Los mensajes se cobran como en cualquier
  número de la Cloud API (mira los precios de Meta).

Luego:

1. **Exporta los chats que quieras conservar**: abre cada chat y ve a **Más →
   Exportar chat**. Te queda un archivo para leer después; no se puede volver a
   importar.
2. **Libera el número**: en la app, ve a **Ajustes → Cuenta → Eliminar
   cuenta** y confirma con el número. Esto quita la cuenta de WhatsApp solo de
   la app; el número de teléfono sigue siendo tuyo. Ten a mano un celular con
   esa SIM: Meta le envía un código en los siguientes pasos.
3. **Crea la app de Meta** (paso 1 más abajo). En **WhatsApp → Configuración
   de producción → Agregar número de teléfono**, escribe el nombre del negocio
   y **el mismo número**, y verifícalo con el código que Meta envía por SMS o
   llamada. Meta revisa el nombre visible, normalmente en menos de un día.
4. **Crea el token permanente, conecta el canal y apunta el webhook** (pasos
   2 a 4 más abajo). Antes de que los mensajes reales lleguen a Ganju,
   **publica tu app de Meta** (**Publicar** en el panel de la app, con la URL
   de una política de privacidad).

Si Meta dice que el número todavía está en uso, la cuenta de la app aún no se
eliminó: espera unos minutos después de eliminarla e inténtalo de nuevo.

## 1. Crea una app de Meta con WhatsApp

1. En el panel de [Meta for Developers](https://developers.facebook.com/), crea una
   app (tipo **Business**) y agrega el producto **WhatsApp**.
2. Anota tu **Phone number ID** (una cadena numérica, *no* el número de
   teléfono en sí) y el **ID de tu cuenta de WhatsApp Business**. Para tu número
   real, los dos están en **WhatsApp → Configuración de producción → Registra tu
   número de teléfono de WhatsApp**, donde Meta llama a la cuenta "Messaging
   Account ID" o "Identificador de la cuenta de mensajes". La página **API
   Setup** (o **Pruébalo**) muestra el número de prueba gratuito de Meta y su
   propia cuenta de prueba: usa esos IDs solo para probar con ese número.

## 2. Genera un token de acceso permanente

El token temporal de la página API Setup vence en 24 horas, así que crea uno
permanente en su lugar:

1. Abre **Business Settings → System users** y agrega un **System user**.
2. Asígnale tu app y genera un token con los permisos
   **`whatsapp_business_messaging`** y **`whatsapp_business_management`**. El
   primero deja que el bot envíe y reciba mensajes; el segundo deja que Ganju
   administre tus plantillas de mensaje.
3. Ponlo como **que nunca vence** y cópialo. Este es tu **Access token**.

## 3. Conéctalo en Ganju

En **Canales → Agregar canal**, elige **WhatsApp**, escoge un **Modelo de
lenguaje** y completa los campos:

![El panel Conectar canal con WhatsApp: token de acceso, ID del número de teléfono y token de verificación](/images/new-channel-whatsapp.webp)

- **Access token**: el token permanente del System User del paso 2.
- **Phone number ID**: de **WhatsApp → Configuración de producción** (el ID, no
  el número visible). API Setup solo muestra el del número de prueba.
- **Verify token**: el valor que quieras; escribirás la misma cadena en Meta.
- **App secret**: de **App → Settings → Basic**, sirve para verificar los
  webhooks que llegan.

Selecciona **Conectar**. Ganju revisa que el token pueda actuar por ese número, y
luego el **Resumen** del canal muestra **Configuración de WhatsApp** con una
**Callback URL** y un botón para copiarla.

## 4. Apunta el webhook de Meta a Ganju

1. En el panel de Meta, ve a **WhatsApp → Configuration → Webhooks**.
2. Pega la **Callback URL** de Ganju y el **Verify token** que elegiste arriba, y
   verifica.
3. Suscribe el webhook al campo **`messages`**, y a
   **`message_template_status_update`** y **`user_preferences`** si vas a usar
   plantillas de mensaje.

Una vez verificado, los mensajes enviados a tu número de WhatsApp llegan a tu
asistente. Para un número real, la app de Meta debe estar **publicada**: una
app sin publicar solo recibe los webhooks de prueba que envía el panel de Meta.

Meta solo reenvía los mensajes de un número cuando tu app está **suscrita a su
cuenta de WhatsApp Business**. Ganju lo hace por ti al conectar el canal, y
cuando guardas un token o un id de cuenta nuevos en su pestaña **Plantillas de
mensaje**. Si el botón **Test** del webhook de Meta funciona pero los mensajes
reales nunca llegan, falta la suscripción. Eso pasa cuando Meta no pudo decirle a
Ganju a qué cuenta pertenece el token. Escribe el id de la cuenta en la pestaña
**Plantillas de mensaje**, o suscribe la app tú mismo con el mismo token:

```bash
curl -X POST "https://graph.facebook.com/v25.0/<WABA_ID>/subscribed_apps" \
  -H "Authorization: Bearer <ACCESS_TOKEN>"
```

## Cómo se comporta el bot en WhatsApp

- **Chats uno a uno.** Cada conversación es un chat privado con tu número; el bot
  responde todos los mensajes.
- **Comandos.** WhatsApp no tiene menú de comandos: la gente escribe el
  `/comando` de un [prompt](/es/docs/prompts/) al inicio del mensaje, seguido del
  texto para su primera variable.
- **Notas de voz**: se transcriben y se responden como texto.
- **Fuentes**: con las [citas](/es/docs/resources/#cita-tus-fuentes) activadas,
  después de la respuesta llega una lista corta de enlaces **Sources**.
- **Archivos**: el bot puede enviar recursos guardados como adjuntos, dentro de
  los tamaños de Meta: documentos hasta 100 MB, imágenes hasta 5 MB, video y
  audio hasta 16 MB.
- **Confirmaciones**: activa
  [Confirmar acciones sensibles](/es/docs/settings/#confirmar-acciones-sensibles)
  (viene desactivado) y el bot pregunta antes de una acción sensible,
  con botones de respuesta Sí / No que solo ese cliente puede usar.
  Aunque esté desactivado, el bot pregunta si en el chat ya se leyó contenido
  externo, como una página web o un archivo.

Las respuestas largas se dividen en varios mensajes.

## 5. Plantillas de mensaje

WhatsApp solo deja que un negocio le escriba libremente a un cliente dentro de
las **24 horas siguientes a su último mensaje**. Después, solo le llega una
**plantilla de mensaje** aprobada por Meta. Tu asistente nunca la necesita, porque
siempre responde a un mensaje. Los disparadores y las funciones que le escriben a
un cliente más tarde sí, como "tu pedido está listo" a la mañana siguiente.

Abre el canal y la pestaña **Plantillas de mensaje**. Ahí puedes:

- **Ver tus plantillas** con su estado en Meta: **Aprobada**, **En revisión**,
  **Rechazada** (con el motivo de Meta), **Pausada**, **Desactivada** o **En
  apelación**, y cuándo se sincronizaron por última vez. **Actualizar** las
  vuelve a leer desde Meta.
- **Crear una** con **Nueva plantilla**: un **Nombre** (minúsculas, números y
  guiones bajos, como `pedido_listo`), un **Idioma**, una **Categoría**
  (**Utilidad** o **Marketing**), un **Encabezado** y un **Pie** opcionales (hasta
  60 caracteres cada uno, sin variables), el **Mensaje** (hasta 1.024
  caracteres) y hasta diez **Respuestas rápidas** (de 25 caracteres cada una).
  Las variables se insertan con una etiqueta ("nombre del cliente", "número de
  pedido") y se vuelven `{{1}}`, `{{2}}`, … (hasta 20); Meta pide un valor de
  ejemplo para cada una. La **Vista previa** la muestra como un mensaje de
  WhatsApp, y antes de enviarla se revisan las reglas por las que Meta más
  rechaza: una variable al principio o al final, dos variables seguidas,
  demasiadas variables para el texto. Selecciona **Enviar a revisión**.
- **Un encabezado con archivo.** **Tipo de encabezado** elige **Imagen**,
  **Video** o **Documento** en vez de texto, y un archivo de Conocimiento: una
  imagen JPEG o PNG de hasta 5 MB, un video MP4 de hasta 16 MB o un PDF de
  hasta 100 MB. Meta revisa ese archivo como muestra, y Ganju lo envía con la
  plantilla a menos que un disparador o una función den otro archivo del mismo
  tipo.
- **Las plantillas de Marketing traen la respuesta rápida "No recibir más"**
  al elegir la categoría, para que el cliente pueda dejar de recibirlas con un
  toque. Puedes quitarla.
- **Editar o eliminar** una. Meta vuelve a revisar una edición y limita cada
  cuánto se puede editar una plantilla aprobada; cuando la rechaza, su mensaje se
  muestra tal cual. Eliminarla también la borra en Meta, los disparadores y
  funciones que la envían empiezan a fallar, y Meta no deja volver a usar el
  nombre durante 30 días.

![La pestaña de plantillas de mensajes de un canal de WhatsApp con plantillas aprobadas, Actualizar y Nueva plantilla](/images/whatsapp-message-templates.webp)

**Las plantillas necesitan dos cosas de Meta:**

- **La cuenta de WhatsApp Business.** Las plantillas pertenecen a la cuenta, no
  al número. Ganju le pregunta a Meta cuál administra tu token, así que casi
  nunca tienes que hacer nada; cuando Meta no sabe, la pestaña pide el **ID de la
  cuenta de WhatsApp Business** (en la app, **WhatsApp → Configuración de
  producción → Registra tu número de teléfono de WhatsApp**, como "Messaging
  Account ID", o en WhatsApp Manager → Account tools → Business account
  settings). Ganju lo revisa con Meta antes de guardarlo: una cuenta que no tiene
  el número del canal se rechaza, así no guardas por error la cuenta del número
  de prueba para un número real.
- **El permiso `whatsapp_business_management`** en el token, además de
  `whatsapp_business_messaging`. Un token hecho solo para enviar mensajes no lo
  tiene; la pestaña te lo dice y explica cómo generar uno nuevo en **Business
  Settings → System users**. Pégalo en **Nuevo token de acceso**: como el
  primero, se guarda cifrado y no se vuelve a mostrar. La misma caja aparece
  cuando el token venció o fue revocado.

**Revisión y categoría.** Meta revisa cada plantilla en minutos o hasta en un
día. Puede rechazarla, o pasarla de **Utilidad** a **Marketing** si suena
promocional. Usa Utilidad para avisos que el cliente espera: "Tu pedido #{{1}}
está listo para recoger". Sin el campo `message_template_status_update` del
webhook, Ganju igual revisa cada hora las plantillas en revisión, y las demás una
vez al día.

**Clientes que dejan de recibir promociones.** Un cliente que toca la
respuesta "No recibir más" de una plantilla, o que escribe solo **BAJA** o
**STOP** después de recibir una plantilla o una difusión en los últimos 30
días, recibe una confirmación fija, y ya no le llegan plantillas de
Marketing; **ALTA** o **START** lo vuelven a activar. Dejar de recibir
mensajes de marketing desde el menú de WhatsApp hace lo mismo (necesita el
campo `user_preferences` del webhook). También puedes cambiarlo en el panel de
la conversación. Sus conversaciones con el bot siguen igual, y las plantillas
de Utilidad (un aviso de su pedido) le siguen llegando.

**Costo.** Meta cobra los mensajes de plantilla a tu cuenta de WhatsApp Business
con sus propias tarifas, y Marketing cuesta más que Utilidad. Desde octubre de
2026 Meta también cobra los mensajes normales (las respuestas del bot
incluidas) después de los 1.000 gratis al mes de cada número. Ganju no los
cobra. Para enviar un mensaje a muchos clientes, ve
[Difusiones](/es/docs/channels/broadcasts/).

**Qué puede enviar Ganju.** Ganju llena las variables del mensaje en sí y el
archivo del encabezado. Una plantilla hecha en WhatsApp Manager con un
encabezado de imagen, video o documento se envía con el archivo que dé un
disparador o una función (`media`). Una con una variable en el encabezado, o
un botón que lleva un valor (un enlace con variable, un código), aparece como
**Ganju no puede enviarla**, y queda fuera de los disparadores y de
`ctx.channels.templates()`. Los enlaces fijos, los botones de llamada y las
respuestas rápidas no tienen problema.

**Cuando Ganju no puede leer tus plantillas** (un token sin
`whatsapp_business_management`), igual envía la plantilla que nombres: Meta la
revisa, y la ejecución falla con el error de Meta cuando no está aprobada.

**Pausada o desactivada.** Meta pausa una plantilla cuando los clientes bloquean
o reportan sus mensajes, y desactiva la que sigue pausada. Los envíos que la usan
fallan con ese motivo, y los administradores de tu organización reciben un correo
cuando se pausa o se desactiva una plantilla que usa un disparador o una función.

Las plantillas se usan desde la acción de disparador
[escribirle al cliente de la fila](/es/docs/data/triggers/) y desde
[`ctx.channels.send`](/es/docs/data/functions/). Desde la
[CLI](/es/docs/tools/cli/), lístalas con su estado:

```bash
ganju channel templates
```

## Solución de problemas

- **"Conectar" falla de inmediato.** El token no puede actuar por ese Phone
  number ID: revisa que copiaste el ID (no el número) desde Configuración de
  producción, y que el System User tenga asignadas la app y la cuenta de
  WhatsApp.
- **La Callback URL no se verifica.** El **Verify token** en Meta debe ser
  exactamente el mismo que escribiste en Ganju.
- **El Test de Meta funciona, pero no llegan los mensajes reales.** La app no
  está publicada, o no está suscrita a la cuenta de WhatsApp Business.
  Publícala desde el panel de la app y mira el final del paso 4.
- **Los mensajes dejaron de llegar después de un día.** Usaste el token temporal
  de API Setup. Genera un token permanente de System User y pégalo en la pestaña
  **Plantillas de mensaje**.
- **El mensaje de un disparador nunca le llegó al cliente.** Pasadas las 24
  horas, solo pasa una plantilla **Aprobada**. Revisa su estado en **Plantillas de
  mensaje**.

Fuentes: [WhatsApp Cloud API: Get Started (Meta)](https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started),
[Creating a permanent WhatsApp access token](https://noem.ai/help/creating-a-permanent-access-token-for-whatsapp-business-api)

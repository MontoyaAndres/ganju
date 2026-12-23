---
title: WhatsApp
description: "Conecta tu número de WhatsApp Business con Conectar con Meta y sigue usando la app en tu celular, o usa tu propia app de Meta y un token. Después administra las plantillas de mensaje."
order: 52
updated: 2026-12-23
---

Hay dos formas de conectar **WhatsApp**:

| | Conectar con Meta | Conectar con un token |
| --- | --- | --- |
| **Para** | Un número que está en la **app WhatsApp Business** | Cualquier otro número, o si tienes tu propia app de Meta |
| **La app de tu celular** | Sigue funcionando con el mismo número | El número sale de la app |
| **Qué haces** | Inicias sesión en Meta y escaneas un código QR | Creas una app de Meta, un token permanente y un webhook |

Si hoy usas la app WhatsApp Business, elige la primera.

## Usa el número que ya tienes

Con **Conectar con Meta**, el bot responde en el número al que ya te escriben tus
clientes, y tu equipo sigue respondiendo desde el celular y WhatsApp Web.

Antes de empezar:

- Actualiza la app WhatsApp Business (Meta pide la versión 2.24.17 o una más
  nueva). Si usas WhatsApp normal, pasa primero el número a la app Business.
- Desactiva los **mensajes de bienvenida y de ausencia** de la app. El bot los
  toma como si una persona respondiera, y se queda callado en ese chat.
- Ten ese celular a la mano.

Luego:

1. En Ganju, abre **Canales → Agregar canal** y elige **WhatsApp**.
2. Selecciona **Conectar con Meta**. Se abre la ventana de Meta: inicia sesión y
   elige tu negocio.
3. Elige el número que usas en la app WhatsApp Business.
4. Escanea el código QR con ese celular. Meta te pregunta si quieres compartir tus
   chats; es opcional, y el bot funciona igual.

![El panel de WhatsApp en Ganju: Sigue usando tu app WhatsApp Business, sus tres pasos, el botón Conectar con Meta y la opción Conectar con un token](/images/whatsapp-connect-meta-es.webp)

Cuando se cierra la ventana, el canal queda creado y Ganju configura el webhook
por ti: no copias ningún token ni pegas la Callback URL que muestra el **Resumen**
del canal. Escríbele a tu número desde otro celular para probarlo.

### Cuando respondes desde el celular

Tu respuesta aparece en la conversación en Ganju y el bot deja de responder ese
chat, como si hubieras seleccionado **Tomar este chat**. Vuelve cuando pasan las
horas de [Cuando una persona interviene](/es/docs/channels/#ajustes-del-canal) (12
por defecto) sin mensajes de tu equipo, o cuando seleccionas **Devolver al bot**.

### Qué cambia Meta en tu app

- **Los dispositivos vinculados** se desconectan al empezar. Vuelve a vincular
  WhatsApp Web. WhatsApp para Windows no funciona con un número conectado.
- **Los grupos** se quedan en el celular. El bot no los ve.
- **Las listas de difusión** quedan solo para leer. Usa las
  [Difusiones](/es/docs/channels/broadcasts/) de Ganju.
- **Los mensajes temporales, los de ver una vez y la ubicación en tiempo real** se
  desactivan en los chats uno a uno.
- **Abre la app de vez en cuando.** Meta puede desconectar el número si el celular
  lleva unos 14 días inactivo.
- **Costo**: los mensajes que envías desde la app siguen siendo gratis. Los del bot
  los cobra Meta (mira [Costo](#5-plantillas-de-mensaje) en las plantillas de
  mensaje).

Para desconectarlo, elimina el canal en Ganju. El número sigue funcionando en tu
app.

## Conecta con un token

Úsalo con un número que no está en la app WhatsApp Business, o si tienes tu propia
app de Meta. En el panel de WhatsApp, selecciona **Conectar con un token** para ver
sus campos. Los pasos de abajo crean lo que piden: una app de Meta, un token de
acceso **permanente** y tu **Phone number ID**. Después pegas la **Callback URL** de
Ganju en Meta. Se hace una sola vez.

### Saca un número de la app de WhatsApp

Un número conectado con un token no puede seguir en la app de WhatsApp. Si el tuyo
está ahí, ten en cuenta esto primero:

- **Se pierde el historial de chats de ese celular.** Liberar el número elimina la
  cuenta de WhatsApp en la app, con sus chats y su copia de seguridad. Para
  conservarlos, usa [Conectar con Meta](#usa-el-número-que-ya-tienes) o conecta un
  número nuevo.
- Tú y tu equipo responden desde Ganju, en un computador o en el navegador del
  celular.
- Tus clientes conservan sus chats contigo, y los mensajes nuevos llegan como
  siempre.
- Meta no cobra por pasar el número.

Para pasarlo:

1. **Exporta los chats que quieras conservar**: abre cada chat y ve a **Más →
   Exportar chat**. Te queda un archivo para leer después; no se puede volver a
   importar.
2. **Libera el número**: en la app, ve a **Ajustes → Cuenta → Eliminar cuenta** y
   confirma con el número. El número de teléfono sigue siendo tuyo. Ten a la mano un
   celular con esa SIM para el siguiente paso.
3. **Agrégalo a tu app de Meta** (paso 1 más abajo): en **WhatsApp → Configuración
   de producción → Agregar número de teléfono**, escribe el nombre del negocio y
   **el mismo número**, y verifícalo con el código que Meta envía por SMS o llamada.
   Meta revisa el nombre visible, normalmente en menos de un día.

Si Meta dice que el número todavía está en uso, espera unos minutos después de
eliminar la cuenta e inténtalo de nuevo.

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
lenguaje**, selecciona **Conectar con un token** y completa los campos:

![Los campos del token en el panel de WhatsApp: Access token, Phone number ID, Verify token y App secret](/images/whatsapp-connect-token-es.webp)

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

Al conectar con Meta:

- **No se abre la ventana de Meta.** Permite las ventanas emergentes de
  app.ganju.ai y selecciona **Conectar con Meta** otra vez.
- **"El canal se creó, pero Meta no aceptó todos los ajustes."** Escríbele a tu
  número desde otro celular. Si el bot responde, solo falló la importación de tus
  contactos y chats anteriores, y no hay nada más que hacer. Si no responde, Meta no
  aceptó el webhook: elimina el canal y selecciona **Conectar con Meta** otra vez.
- **Un mensaje dice que solo se puede conectar así un número de la app WhatsApp
  Business.** Pasa el número a esa app, o conéctalo con un token.
- **El bot está callado en un chat.** Alguien respondió desde el celular, o el
  mensaje de bienvenida o de ausencia de la app sigue activo. Desactívalos y
  selecciona **Devolver al bot** en la conversación.

Al conectar con un token:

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

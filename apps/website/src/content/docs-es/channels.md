---
title: Canales
description: Lleva tu asistente a personas reales en las apps que ya usan (WhatsApp, Instagram, Messenger, Telegram, Slack y Discord), ajusta cómo responde y mira cada conversación.
order: 5
updated: 2027-01-02
---

Los **canales** son la forma de poner tu asistente frente a otras personas. Todo
lo que construiste ([prompts](/es/docs/prompts/), [recursos](/es/docs/resources/),
[herramientas](/es/docs/tools/) y [datos](/es/docs/data/)) viaja con él
automáticamente; tú solo eliges dónde lo encuentra la gente. Conecta una **app
de mensajería** para que clientes y compañeros conversen con tu IA donde ya
están, o conecta cualquier [cliente MCP](/es/docs/mcp/) para un flujo de trabajo
más avanzado.

## Por qué usar canales

- **Encuentra a la gente donde está.** No hay una app nueva que instalar: tu
  asistente vive en WhatsApp, Instagram, Messenger, Telegram, Slack o Discord.
- **Un asistente, disponible en todas partes.** Cada canal sirve los mismos
  prompts, recursos, herramientas e instrucciones del bot, así que las
  respuestas son consistentes entre apps.
- **Trae tu propio modelo.** Cada canal puede correr sobre el modelo por defecto
  o sobre uno que configures en [Configuración](/es/docs/settings/).
- **Controla el costo.** Espera a que la gente termine de escribir antes de
  responder, y limita cuántas respuestas recibe un cliente al día.
- **Míralo funcionar.** Cada conversación queda en el panel, con lo que el bot
  buscó e hizo para cada respuesta.

## Qué hay disponible

Ganju soporta seis plataformas de mensajería. Cada una tiene su propia página
con instrucciones paso a paso:

| Plataforma | Qué necesitas | Dónde responde |
| --- | --- | --- |
| **[Telegram](/es/docs/channels/telegram/)** | Un token de bot de @BotFather | Chats privados; en grupos cuando lo mencionan o le responden |
| **[WhatsApp](/es/docs/channels/whatsapp/)** | Tu número en la app WhatsApp Business, o una app de Meta con la Cloud API | Chats uno a uno con tu número |
| **[Instagram](/es/docs/channels/instagram/)** | Una cuenta profesional en un portafolio comercial de Meta; inicias sesión, sin tokens | Mensajes directos; también le puede escribir a quien comenta tus publicaciones |
| **[Messenger](/es/docs/channels/messenger/)** | Una página de Facebook cuyos mensajes puedas gestionar; inicias sesión, sin tokens | Chats privados con tu página |
| **[Slack](/es/docs/channels/slack/)** | Una app de Slack: bot token y signing secret | Mensajes directos; en canales cuando lo mencionan con @ |
| **[Discord](/es/docs/channels/discord/)** | Una aplicación de Discord: bot token, application ID y public key | Mensajes directos; en servidores cuando lo mencionan con @ |

## Conecta un canal

Abre **Canales** en la barra lateral del proyecto y selecciona **Agregar canal**.
El panel **Conectar canal** te pide:

1. **Plataforma**: Telegram, Slack, WhatsApp, Discord, Instagram o
   Messenger.
2. **Modelo de lenguaje**: deja **Modelo por defecto**, o elige uno de los
   modelos de tu organización (mira [más abajo](#elige-el-modelo-de-lenguaje)).
3. Las credenciales de la plataforma o, en Instagram y Messenger, un botón para
   iniciar sesión. El panel explica cada campo y, para Slack,
   Discord y WhatsApp, muestra los scopes, intents o campos del webhook que
   necesita la app.

![El panel Conectar canal: Telegram, Slack, WhatsApp, Discord, Instagram y Messenger, el Modelo de lenguaje y el campo del token del bot](/images/channels-connect-panel.webp)

Selecciona **Conectar**. Ganju revisa las credenciales con la plataforma antes de
guardarlas (un token equivocado se rechaza de inmediato) y las guarda cifradas.
Luego:

- **Telegram** queda listo al instante: Ganju registra el webhook y el menú de
  comandos por ti.
- **WhatsApp** también queda listo al instante si usas **Conectar con Meta**.
- **Instagram** y **Messenger** quedan listos cuando inicias sesión y eliges la
  cuenta o la página.
- **Slack**, **Discord** y **WhatsApp con un token** necesitan un paso más: el **Resumen** del
  canal muestra una URL para pegar de vuelta en esa plataforma (la **Request
  URL**, la **Interactions Endpoint URL** o la **Callback URL**) con un botón
  para copiarla. La página de cada plataforma cubre los pasos exactos.

Un bot, una app de Slack, una aplicación de Discord, un número de WhatsApp, una
cuenta de Instagram o una página de Facebook solo puede estar conectado a un canal a la vez.

## La página Canales

Cada canal conectado es una tarjeta con el nombre del bot, el ícono de la
plataforma, su estado (**Activo** o **Desactivado**) y la cuenta de
conversaciones y mensajes. Selecciona una tarjeta para abrirla. El panel tiene
las pestañas **Resumen** y **Conversaciones**, y en WhatsApp también **Plantillas
de mensaje**.

![La página Canales con canales de Telegram, Slack, Discord y WhatsApp, Instrucciones del bot y Agregar canal](/images/channels-page.webp)

## Ajustes del canal

La pestaña **Resumen** reúne todo sobre un canal:

- **Estado**: **Recibiendo mensajes** activado, o **En pausa**. En pausa, la
  plataforma sigue enviándole los mensajes a Ganju, pero se descartan hasta que
  lo vuelvas a activar.
- **Modelo de lenguaje**: cambia el modelo que usa este canal.
- **Tiempo de respuesta**: la gente suele mandar una misma idea en varios
  mensajes. Esperar una pausa deja que el bot responda a todos de una vez. Elige
  **Responder cada mensaje**, o esperar **2**, **5** (recomendado, el valor por
  defecto), **10** o **30 segundos**. El bot nunca espera más de un minuto desde
  el primer mensaje, y un comando siempre se responde de inmediato.
- **Respuestas por cliente**: cuántas respuestas recibe un cliente en 24 horas:
  **20**, **50** (recomendado, el valor por defecto), **100**, **200** o **Sin
  límite**. Al pasarse, se le avisa una vez y el bot no responde hasta que se
  libere el día, así el spam y los chats de todo el día dejan de costarte
  mensajes y tiempo de modelo.
- **Memoria de clientes**: activa **Recordar a los clientes** y el bot guarda
  lo que cada cliente le cuenta de sí mismo (nombre, dirección, alergias, fechas
  importantes) y lo usa la próxima vez («¿a la misma dirección de siempre?»).
  Está desactivada por defecto, funciona solo en chats privados y el cliente
  puede pedirle al bot que olvide. Tú puedes borrarla desde una conversación.
- **Cuando una persona interviene**: activa **Dejar que el bot pase chats a
  una persona** para que el bot pueda darle un chat privado a tu equipo (mira
  más abajo), y elige cuánto tiempo se queda callado el bot en un chat que
  tomó alguien de tu equipo: **2**, **6**, **12** (recomendado, el
  valor por defecto), **24** o **48 horas** sin mensajes del equipo. En
  WhatsApp, **Avisar por WhatsApp** también te avisa en tu propio celular.
  Mira [Deja que una persona tome un chat](#deja-que-una-persona-tome-un-chat).
- **Tu equipo** (WhatsApp): los números personales de quienes trabajan
  contigo. Cuando le escriben al número del negocio, el bot los trata como
  equipo, no como clientes: les ayuda a buscar o actualizar clientes y casos,
  el límite diario por cliente no aplica, y tus
  [funciones](/es/docs/data/functions/) los reciben como `ctx.teamMember` y
  ven las filas de todos los clientes. Los números de **Avisar por WhatsApp**
  también cuentan como equipo, mientras el bot pueda pasar chats.
- **Actividad**: la cuenta de conversaciones y mensajes del canal.
- **Zona de riesgo**: **Eliminar canal** lo desconecta y borra su historial de
  conversaciones. No se puede deshacer.

![El Resumen de un canal de Telegram: el bot, Recibiendo mensajes, Modelo de lenguaje, Tiempo de respuesta y Respuestas por cliente](/images/channel-overview.webp)

## Elige el modelo de lenguaje

Cada canal corre sobre un modelo de lenguaje. Por defecto es el **Modelo por
defecto**, que opera Ganju. En **Pro** y **Enterprise** puedes traer el tuyo:
tu propio proveedor y tu llave de API, que agregas una vez en
[Configuración](/es/docs/settings/) y eliges por canal, al conectarlo o después
desde su Resumen. Mientras no agregues uno, el desplegable solo ofrece el modelo
por defecto.

## Dile a tu bot cómo responder

Las **Instrucciones del bot**, un botón arriba en la página Canales, dicen cómo
responde tu bot en todos los canales del proyecto y en el panel
[Pruébalo como cliente](/es/docs/assistant/#pruébalo-como-cliente) del
asistente: su idioma, largo y tono, o lo que siempre o nunca debe decir.
Escríbelas como reglas cortas, una por línea, y selecciona **Guardar**:

```
Responde en dos frases como máximo.
Responde siempre en español.
Llama a los clientes por su nombre.
```

![El diálogo Instrucciones del bot con instrucciones de ejemplo y el contador de 2.000 caracteres](/images/channels-bot-instructions.webp)

- Admiten hasta **2.000 caracteres** (el contador debajo de la caja muestra
  cuántos llevas) y funcionan con cualquier modelo, incluido el modelo por
  defecto.
- En un modelo con su propio system prompt, se agregan después de él.
- Las reglas propias de Ganju van primero, así que las instrucciones no pueden
  desactivar, por ejemplo, la pregunta que hace el bot antes de una acción
  sensible.
- Los datos como precios y horarios van en [Recursos](/es/docs/resources/).

El [asistente](/es/docs/assistant/) del proyecto también puede escribirlas por ti
("responde más corto", "ofrece siempre domicilio"): te propone el texto nuevo y
tú lo apruebas. El diálogo las vuelve a leer cada vez que lo abres, así que
siempre ves la versión más reciente.

## Qué puede hacer la gente en un chat

- **Escribir y ya.** El bot responde desde tus recursos, usa tus herramientas y
  tus datos, y puede enviar archivos guardados como adjuntos. En grupos y
  canales solo responde cuando lo mencionan (o, en Telegram, cuando le
  responden); en chats privados responde todo.
- **Ejecutar un prompt.** Cada [prompt](/es/docs/prompts/) es un comando; el
  texto que va después llena la primera variable del prompt.
- **Mandar una nota de voz.** El bot la transcribe y responde como si la
  hubieran escrito. Las notas de más de cinco minutos reciben una respuesta que
  lo explica.
- **Mandar una foto o un documento**, en un canal donde activaste **Leer
  fotos y documentos** (en el **Resumen** del canal, canal por canal). El bot lee fotos, PDF (de hasta 30
  páginas) y archivos de texto de hasta 10 MB, y responde según lo que muestran
  o dicen, junto con lo que el cliente escriba con ellos. Los demás archivos se
  guardan para ti, pero el bot no los lee y le pide al cliente una foto, un PDF
  o un mensaje. Viene apagado en cada canal hasta que lo activas.
- **Confirmar acciones sensibles.** Con
  [Confirmar acciones sensibles](/es/docs/settings/#confirmar-acciones-sensibles)
  activado (viene desactivado), el bot pregunta antes de una acción sensible, con
  botones **Sí / No** donde la app los tiene, y solo la persona a la que le
  preguntó puede contestar. Aunque esté desactivado, el bot pregunta si en el
  chat ya se leyó contenido externo, como una página web o un archivo.
- **Vincular su cuenta.** `/link` está reservado: le da a la persona un código
  para conectar su cuenta del chat con su cuenta de Ganju. Por seguridad solo
  funciona en un chat privado (como slash command de Slack o Discord, la
  respuesta solo la ve quien lo usó).

Con las [citas](/es/docs/resources/#cita-tus-fuentes) activadas, las respuestas
muestran los recursos que usaron.

## Mira las conversaciones

Abre la pestaña **Conversaciones** de un canal para ver cada chat, con su título
(el nombre de la persona en un chat privado, el del grupo o canal en los
demás), una etiqueta **Privado**, **Grupo** o **Canal**, cuántos mensajes tiene
y cuándo llegó el último. Selecciona uno para leer el hilo:

- cada mensaje, con quién lo envió y cuándo;
- debajo de cada respuesta, los tokens y el tiempo que tomó, y cada
  **Herramienta**, **Recurso** o **Prompt** que usó el bot (selecciona uno para
  ver su entrada, su salida o su error, con un enlace para abrirlo en
  Herramientas, Recursos o Prompts);
- los archivos que el bot envió como adjuntos y las **Fuentes** que citó (con el
  número de página en los PDF);
- etiquetas como **Nota de voz** o **Límite diario alcanzado**;
- cada foto o documento que envió un cliente, con un resumen corto de qué se
  trata, o por qué el bot no lo leyó; selecciónalo para abrir el archivo;
- con la memoria de clientes activada, **Lo que recuerda de este cliente**, con
  un botón **Olvidar**;
- **Pausar el bot aquí**, o **Devolver al bot** mientras una persona tiene el
  chat. Los chats que tiene una persona llevan la etiqueta **Persona** en la
  lista.

![Un hilo de conversación en el panel: el comando /start del usuario y la respuesta del asistente con los recursos, herramientas y prompts del proyecto](/images/channel-messages.webp)

Para ver números de todos los canales (conversaciones, mensajes, herramientas),
mira [Analítica](/es/docs/analytics/).

### Sabe de dónde llegó cada cliente

Un chat privado recuerda cómo llegó el cliente la primera vez, y la
conversación lo muestra como etiqueta:

- **Un anuncio o publicación que abre WhatsApp**: Meta lo indica en el primer
  mensaje del cliente, con el id y el título del anuncio.
- **Un código en un mensaje prellenado**, en cualquier canal: pon un código
  entre corchetes en el texto de un enlace, y dale a cada botón o anuncio el
  suyo. Para WhatsApp: `https://wa.me/573001234567?text=Hola%2C%20quiero%20una%20cotizaci%C3%B3n%20%5BWEB-1%5D`
  abre un chat con «Hola, quiero una cotización [WEB-1]» listo para enviar.
  Usa letras, números, `-` y `_`, hasta 32 caracteres.

Solo se guarda el primer origen. El bot lo sabe sin preguntar, y tus
[funciones](/es/docs/data/functions/) lo leen en `ctx.customer.origin`, así
que una función que guarda el registro del cliente puede guardar de dónde
llegó.

### Responde tú mismo a un cliente

Al final de una conversación privada, escribe tu mensaje y selecciona
**Enviar** (o presiona Ctrl/⌘ + Enter). Sale desde la cuenta o el número del
bot como tu negocio, aparece en el hilo como **Equipo** con tu nombre, y el
bot deja de responder ese chat mientras tú atiendes (mira abajo). En
WhatsApp, cuando el cliente escribió por última vez hace más de 24 horas,
Meta solo permite una [plantilla de mensaje](/es/docs/channels/whatsapp/)
aprobada: elígela y completa sus variables. Los chats de grupo todavía no se
pueden responder desde Ganju.

### Deja que una persona tome un chat

Selecciona **Tomar este chat** en una conversación y el bot deja de responder
ese chat; tú lo atiendes. Guarda cada mensaje que envía el cliente, así el hilo
queda completo, pero no responde ninguno. Una nota de voz igual se pasa a
texto, así la lees en la conversación (hasta 20 al día por cliente, mientras
tu plan tenga mensajes; una más larga aparece como nota de voz sin texto). Con
**Leer fotos y documentos** activado, las fotos y los documentos se leen igual,
así ves de qué se trata cada uno (también hasta 20 al día por cliente). Los mensajes que tenía pendientes
por responder también se descartan. El bot retoma el chat cuando seleccionas
**Devolver al bot**, o solo, cuando pasan las horas de **Cuando una persona
interviene** sin mensajes del equipo.

Cuando responden varias personas, la conversación dice quién tiene cada chat.
**Pasar a…** se lo entrega a otra persona del proyecto. Mientras alguien tiene
un chat, los demás ven "Laura está atendiendo este chat" y no pueden
responder hasta que seleccionan **Tomarlo**, así el cliente nunca recibe dos
respuestas. La lista muestra el estado de cada chat (**Necesita una
persona**, **Contigo**, **Con Laura**), filtra los sin leer, los que necesitan
una persona o son tuyos, y se actualiza sola cada pocos segundos mientras está
abierta. Un punto marca un chat donde el cliente escribió desde la última vez
que lo abriste; cada persona del equipo tiene los suyos. **Buscar chats**
encuentra cualquier chat del canal, no solo los recientes que se ven, por el
nombre del cliente, su número o algo que se dijo.

Con **Dejar que el bot pase chats a una persona** activado, el bot lo hace
por su cuenta en chats privados: cuando un cliente pide hablar con una
persona, o cuando tus [instrucciones del bot](#dile-a-tu-bot-cómo-responder)
dicen que alguien se encarga de algo (un precio, una cotización, una queja).
Le avisa al cliente que alguien continuará, deja de responder ese chat y
envía a los administradores de tu organización lo que el cliente quiere, con
el enlace a la conversación. La conversación muestra el resumen del bot
encima del hilo. Di en las instrucciones del bot cuándo pasar el chat, por
ejemplo: «Para precios, pide la dirección y el vehículo, y pasa el chat a una
persona».

En WhatsApp también te pueden avisar en tu propio celular: en **Avisar por
WhatsApp**, agrega hasta cinco números personales con su código de país.
Cada uno recibe un mensaje desde el número del negocio con el cliente, el
resumen y el enlace. WhatsApp solo lo entrega libremente si esa persona le
escribió al número del negocio en las últimas 24 horas; para cualquier otro
momento, selecciona una vez **Enviar la plantilla de aviso a revisión** y
Meta revisa la plantilla de aviso de Ganju (normalmente entre minutos y un
día). Mientras no esté aprobada, esos avisos llegan solo por correo. Meta
cobra cada aviso con plantilla como un mensaje de utilidad.

## Conecta cualquier cliente MCP

Las apps de mensajería no son la única puerta de entrada. Por debajo, tu
proyecto es un **servidor de Model Context Protocol (MCP)**, así que cualquier
cliente compatible con MCP, como **Claude**, **ChatGPT** o **Cursor**, puede
conectarse al mismo asistente, con todos tus prompts, recursos y herramientas.
Los canales son para las personas a las que atiendes; los clientes MCP son para
conectar tu IA con tus propias herramientas y flujos de trabajo. Ambos apuntan
a un mismo proyecto. Mira [Clientes MCP](/es/docs/mcp/).

## Desde la CLI

La [CLI `ganju`](/es/docs/tools/cli/) lista tus plantillas de mensaje de WhatsApp
y su estado en Meta:

```bash
ganju channel templates
ganju channel templates --json
```

Los canales en sí se conectan y se configuran en el panel.

## Límites del plan

- **Pro** y **Enterprise**: canales ilimitados, mensajes medidos más allá de lo
  que incluye el plan, y tus propios modelos.
- **Prueba de 7 días**: todo lo de Pro, con hasta 300 respuestas del bot con el
  modelo de IA de Ganju. Las respuestas con tu propio modelo no cuentan para
  este tope.
- **Sin plan**: un canal por proyecto, y el bot no responde. El propietario y
  los administradores reciben un correo al respecto, como mucho una vez al día.

Mira planes y consumo en [Configuración](/es/docs/settings/).

## Solución de problemas

- **El bot nunca responde.** Revisa que el canal esté **Activo** con **Recibiendo
  mensajes** activado, y luego el paso propio de la plataforma: la Request URL y
  los eventos del bot en Slack, el intent Message Content en Discord, la
  Callback URL y el campo `messages` en WhatsApp. En Slack, **Socket Mode** debe
  estar **apagado**: si está activo, Slack envía los eventos por su socket en
  vez de a la Request URL de Ganju.
- **Responde en mensajes directos pero no en un grupo.** Menciona al bot
  (`@tubot`). Ignora la conversación del grupo que no va dirigida a él. En
  Telegram, primero
  [permítele leer el grupo](/es/docs/channels/telegram/#permite-que-el-bot-lea-un-grupo).
- **Responde tarde.** Es el **Tiempo de respuesta** esperando una pausa. Elige
  una espera más corta, o **Responder cada mensaje**.
- **Un cliente dejó de recibir respuestas.** Seguramente llegó a sus
  **Respuestas por cliente**; la conversación muestra **Límite diario
  alcanzado**. Sube el límite o espera a que se libere el día.
- **El canal dice "No funciona".** La plataforma rechazó los últimos mensajes
  del bot por algo que solo tú puedes arreglar: un token revocado o vencido, un
  permiso que falta, o una cuenta de WhatsApp Business que Meta bloqueó o un
  número sin registrar. Abre el canal: el recuadro bajo **Estado**
  dice qué pasó, y si es el token, ahí pegas el nuevo (del mismo bot o número,
  así las conversaciones se quedan). Los administradores de tu organización
  también reciben un correo cuando empieza. El canal vuelve a verse bien apenas
  sale un mensaje.
- **"…is already connected to project…".** Ese bot, app o número está conectado
  al canal de otro proyecto. Elimina ese canal primero, o usa otro bot.
- **El bot dejó de responder y un aviso dice que no hay plan.** La prueba o el
  plan de la organización terminó. Empieza la prueba, o Pro, en
  [Configuración → Facturación y plan](/es/docs/settings/#facturación-y-plan).

Sigue con: administra modelos, miembros y facturación en
[Configuración](/es/docs/settings/).

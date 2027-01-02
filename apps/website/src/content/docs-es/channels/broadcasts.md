---
title: Difusiones
description: 'Envía un mensaje a tus clientes en WhatsApp, Instagram, Messenger, Telegram, Slack y Discord: ahora, una vez a una hora o todos los días o semanas, con una foto o un documento, a todos los que escribieron o a una lista en una tabla, con el costo de Meta a la vista antes de enviar.'
order: 55
updated: 2027-01-02
---

Una **difusión** es un mensaje para muchos clientes: el menú de la semana,
una promoción, "mañana no abrimos" o una frase cada mañana. Sale por los
canales que elijas, **ahora**, **una vez** en una fecha y hora, o **todos los
días o semanas**. Abre **Canales → Difusiones**. Los dueños y
administradores pueden enviarlas; los miembros de soporte no las ven.

![El diálogo de Difusiones con una difusión diaria desactivada y otra enviada una vez, con Editar, Enviar ahora, Reporte y Eliminar](/images/broadcasts-list.webp)

## ¿Difusión o acción?

- **Una difusión** es el mismo mensaje para un grupo de clientes, a la hora
  que elijas o repetido. El grupo son todos los que escribieron, o una lista
  en una tabla. El mensaje es fijo, o la siguiente fila de una tabla. Lo único
  personal es el nombre del cliente en una plantilla de WhatsApp.
- **Una acción** es un mensaje que depende de los datos de un cliente o de algo
  que acaba de pasar: "tu pedido está listo" cuando cambia una fila, un
  recordatorio el día antes de la cita de cada cliente, sus puntos o su saldo.
  Usa un [disparador](/es/docs/data/triggers/) que le escriba al cliente de la
  fila, o una [función](/es/docs/data/functions/) con `ctx.channels.send`.

Si tienes dudas, empieza con una difusión.

## Crear una

Selecciona **Nueva difusión** y completa:

- **Canales.** Marca los canales por los que sale. Los clientes de cada canal
  la reciben por ese canal; quien escribió por dos canales la recibe por
  ambos.
- **Quién la recibe.**
  - **Todos los que escribieron** en privado al bot, opcionalmente solo
    quienes escribieron en los últimos N días.
  - **Las personas de una tabla**: una tabla de tu
    [base de datos](/es/docs/data/), la columna con el cliente
    (`participant_id` en una tabla donde cada cliente ve solo sus filas, o una
    columna que una función llenó con `ctx.customer.participantId`) y
    condiciones como `activo` es `true`. Lo usual es una lista de quienes
    aceptaron ("personas que dijeron sí a las promociones").
- **Qué se envía.**
  - **Un mensaje fijo**, con una foto, un video o un PDF opcional de
    [Conocimiento](/es/docs/resources/).
  - **La siguiente fila de una tabla**: cada envío manda la fila que sigue a
    la última enviada, en el orden de `id` o de una columna sin valores
    repetidos, con el texto de una columna y, opcionalmente, un archivo de
    una columna de archivo. Cuando se acaban las filas vuelve a empezar o se
    desactiva. Las filas que agregues entre tanto entran en orden; un envío
    que no logra empezar manda la misma fila la próxima vez.
- **Plantilla de WhatsApp**, para los clientes fuera de la ventana de 24 horas
  (ver abajo). Cada una de sus variables es el nombre del cliente, el texto
  del mensaje o un texto fijo.
- **Cuándo.** **Ahora**, **Una vez** (fecha y hora) o **Repetir** (todos los
  días, o cada semana en los días que marques, a una hora). Las horas son de
  la zona horaria del proyecto: la de la base de datos, o la de donde inicia
  sesión quien creó el proyecto.

![El formulario de Nueva difusión: nombre, canales con cuántos chats tiene cada uno, quién la recibe y el mensaje](/images/broadcasts-form.webp)

![El resto del formulario: una foto o documento de Conocimiento, la plantilla de WhatsApp y cuándo, aquí cada lunes a las 08:00](/images/broadcasts-form-when.webp)

Selecciona **Revisar**. Todavía no se guarda nada.

## Revisar antes de enviar

La revisión muestra:

- cuántos clientes reciben un **mensaje normal**, cuántos una **plantilla de
  WhatsApp** y cuántos se **omiten**, y por qué: pidieron no recibir
  promociones, están fuera de las 24 horas y no hay plantilla (en Instagram
  y Messenger nunca hay), un número de
  EE. UU. (Meta no entrega allí plantillas de Marketing), Discord fuera de una
  lista, nunca escribieron en privado, o un id de la tabla que no es cliente
  de estos canales;
- el texto que se envía (en una difusión que rota, la siguiente fila);
- **lo que cobrará Meta**, por país, con las tarifas de lista de Meta (ver
  Costos);
- avisos cuando se pasaría el límite diario de WhatsApp del número, o la
  plantilla no está aprobada en un canal, o su encabezado no corresponde al
  archivo;
- cuándo sale por primera vez.

![La revisión: 3 mensajes normales, 2 omitidos por estar fuera de las 24 horas sin plantilla, el texto que se envía, el costo estimado de Meta y el primer envío](/images/broadcasts-review.webp)

Selecciona **Enviar a N clientes** o **Programar para N clientes**.

## WhatsApp: la ventana de 24 horas

WhatsApp solo acepta un mensaje libre dentro de las 24 horas siguientes al
último mensaje del cliente. Quienes escribieron en las últimas 24 horas
reciben la difusión como un mensaje normal (con la foto o el documento, y el
texto como su descripción). Los demás reciben la **plantilla** que elegiste,
creada y aprobada en
[Plantillas de mensaje](/es/docs/channels/whatsapp/#5-plantillas-de-mensaje)
del canal:

- Para enviar una foto, un video o un documento fuera de la ventana, la
  plantilla necesita un encabezado de **Imagen**, **Video** o **Documento**;
  el archivo de la difusión va en él.
- En una difusión que rota, usa una variable para el texto de la fila: "Hola
  {{1}}, tu frase de hoy: {{2}}. Que tengas un lindo día."
- Sin plantilla, esos clientes se omiten.

Telegram, Slack y Discord no tienen ventana: todos reciben el mensaje.

## Instagram y Messenger: solo dentro de las 24 horas

Instagram y Messenger tienen la misma ventana de 24 horas, pero no tienen
plantillas. Una difusión solo les llega a los clientes que escribieron en las
últimas 24 horas, y los demás se omiten.

## Dejar de recibir promociones

Un cliente que toca la respuesta "No recibir más" de una plantilla, o que
escribe solo **BAJA** o **STOP** después de recibir una difusión o una
plantilla en los últimos 30 días, recibe una confirmación y desde entonces
todas las difusiones y plantillas de Marketing lo omiten; **ALTA** o
**START** lo vuelven a activar. (Un "stop" de alguien a quien nunca se le
envió nada es un mensaje normal para el bot.) Dejar de recibir marketing desde el menú de
WhatsApp hace lo mismo. Puedes cambiarlo por cliente en el panel de la
conversación. Sus conversaciones con el bot siguen igual. Una plantilla de
Marketing nueva trae la respuesta rápida "No recibir más" al elegir la
categoría.

## Discord

Discord prohíbe los mensajes directos que nadie pidió, y limita a los bots
que envían muchos. Una difusión llega a Discord solo con **Las personas de una
tabla**: lleva una lista de los clientes que la pidieron.

## Reportes

**Reporte** lista cada envío: qué mandó, y cada destinatario con su canal y
su estado (enviado, entregado, leído o falló, según los avisos de WhatsApp;
omitido con el motivo). Mientras un envío está en curso, **Cancelar este
envío** detiene lo que no ha salido. Las respuestas le llegan al bot como
conversaciones normales, y el bot sabe que el cliente recibió la difusión.

## Costos y límites

- **Meta cobra los mensajes de WhatsApp** a tu cuenta de WhatsApp Business, no
  Ganju. Desde octubre de 2026 también cobra los mensajes normales, después
  de los 1.000 gratis al mes de cada número; las plantillas siempre se
  cobran, Marketing más que Utilidad. El estimado de la revisión usa las
  tarifas de lista de Meta y no sabe cuántos mensajes gratis te quedan.
- **Ganju no cobra** las difusiones, y no cuentan para el límite diario de
  respuestas por cliente.
- **El límite diario de WhatsApp**: Meta deja que cada negocio llegue a 250,
  2.000, 10.000 o 100.000 clientes al día fuera de la ventana, y lo sube a
  medida que envías buenos mensajes. La revisión lo verifica.
- **Los límites de Ganju**: las difusiones son parte de los planes pagos; un
  proyecto envía como máximo 5 en 24 horas y tiene como máximo 5 repetidas
  activas.
- Un envío que se perdió hasta por 6 horas (una caída) sale una vez, tarde;
  uno más viejo se omite. Una difusión repetida cuyos envíos fallan tres
  veces seguidas se desactiva, y los administradores de la organización
  reciben un correo cada vez que uno falla.

Enviar promociones que nadie pidió hace que reporten el número, y Meta le baja
la calidad y el límite. Envía a quienes te escribieron, deja el botón "No
recibir más" y prefiere una lista de quienes aceptaron para las promociones.

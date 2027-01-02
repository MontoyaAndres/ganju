---
title: 'Cómo poner un bot de IA en Messenger que responda por tu página de Facebook'
description: Conecta tu página de Facebook a Ganju y deja que un bot de IA responda Messenger con tus documentos, consulte tus datos y agende visitas. Todas las funciones, paso a paso y sin programar.
date: 2027-01-02
author: Ganju
---

**Respuesta corta:** en [Ganju](https://app.ganju.ai), abre **Canales → Agregar
canal → Messenger**, selecciona **Conectar con Facebook** y elige tu página. El bot
empieza a responder los mensajes que recibe. Agrega tus documentos
(**Conocimiento**), tus tablas (**Datos**) y acciones como agendar una visita
(**funciones**) para que responda con tu información y resuelva lo que le piden.

## Qué hace en Messenger

| Tu cliente…                | El bot…                                                                   |
| -------------------------- | ------------------------------------------------------------------------- |
| Le escribe a tu página     | Responde con tu conocimiento, tus datos y tus acciones                    |
| Manda una nota de voz      | La convierte en texto y la responde                                       |
| Manda fotos o un documento | Los lee, si activas esa opción                                            |
| Manda un 👍                | Lo toma como un me gusta                                                  |
| Pide un archivo            | Envía una imagen, un video, un audio o un documento que agregaste a Ganju |
| Necesita a una persona     | Te pasa el chat y se queda callado                                        |

## Antes de empezar

- **Una página de Facebook** de tu negocio.
- **Un rol que pueda gestionar sus mensajes.** Ser administrador de la página es
  suficiente.

No hay tokens que copiar ni tienes que crear una app de Meta.

## El ejemplo: un taller de electrodomésticos

Imagina un taller que repara lavadoras y neveras. La gente le escribe a su página
para preguntar "¿reparan esta marca?", "¿cuánto cuesta la visita?", "¿pueden venir
el jueves?" y "¿ya está lista mi lavadora?". El bot puede responder todo eso, y cada
respuesta sale de un lugar distinto:

| Pregunta                         | De dónde sale la respuesta                           |
| -------------------------------- | ---------------------------------------------------- |
| "¿La reparación tiene garantía?" | **Conocimiento:** tu política de garantía            |
| "¿Cuánto cuesta la visita?"      | **Datos:** tu tabla de servicios y precios           |
| "¿Pueden venir el jueves?"       | **Una función:** revisa los horarios libres y agenda |
| "¿Ya está lista mi lavadora?"    | **Datos:** la reparación de ese cliente              |

## 1. Conocimiento: lo que el bot puede leer

Crea un proyecto y abre **Conocimiento → Recursos**. Agrega tu política de
garantía, las marcas que reparas, las zonas que cubres y las preguntas frecuentes.
Puedes subir archivos, pegar texto, importar desde Google Drive u OneDrive, o
agregar tu sitio web.

Cuando un recurso muestra **Listo**, el bot ya puede buscar en él. Si importas desde
una nube o un sitio web, puedes hacer que se revisen los cambios cada día o cada
semana.

![Conocimiento, pestaña Recursos: Google Drive, OneDrive, Sitios web y Mi carpeta](/images/knowledge-resources.webp)

## 2. Datos: lo que el bot puede consultar y guardar

Abre **Datos** y crea la base de datos. Este taller necesita tres tablas:

- **servicios:** nombre, precio y duración.
- **visitas:** cliente, dirección, electrodoméstico, fecha y hora.
- **reparaciones:** electrodoméstico, estado y notas.

Súbelas desde archivos CSV o Excel, créalas a mano o pídeselas al **Asistente**.

![La pestaña Filas de una tabla: la cuadrícula y los botones para actualizar, importar y crear una fila](/images/data-rows.webp)

Después elige qué puede hacer el bot con cada una. En la pestaña **Esquema** de la
tabla, en **Ajustes de la tabla**:

| Tabla        | Acceso del asistente | Cada cliente ve solo sus propias filas    |
| ------------ | -------------------- | ----------------------------------------- |
| servicios    | **Leer**             | Desactivado: todos ven los mismos precios |
| visitas      | **Leer**             | Activado                                  |
| reparaciones | **Leer**             | Activado                                  |

Las tablas nuevas empiezan en **Ninguno**, así que los clientes no ven nada hasta
que tú decides. Con el segundo ajuste activado, una fila le pertenece al cliente
cuyo chat la creó, y el bot nunca lee las filas de otro cliente. Por eso la función
del siguiente paso también debe abrir la reparación: las filas que agregas a mano
no quedan ligadas a un chat.

## 3. Funciones: lo que el bot puede hacer

Una **función** es un programa pequeño que se ejecuta siempre de la misma manera. Es
la mejor opción cuando un error te saldría caro, como agendar dos visitas a la misma
hora. No tienes que escribirla: abre la pestaña **Asistente** y descríbela.

```
Deja que los clientes agenden una visita de reparación. Pídeles nombre,
dirección, electrodoméstico y el día que prefieren. Trabajamos de lunes a sábado
de 8 am a 5 pm, y cada visita dura 2 horas. Ofrece solo horarios libres y nunca
agendes dos visitas al tiempo. Cuando confirmen, guarda la visita, abre su
reparación como "recibida" y envíame los datos por correo.
```

El Asistente pregunta lo que falte, construye la función, la prueba y muestra una
tarjeta **Listo para aplicar**. Nada cambia para tus clientes hasta que presionas
**Aplicar**.

![Una tarjeta "Listo para aplicar" con un resumen, la lista de cambios y el botón Aplicar](/images/assistant-change-card.webp)

Si tienes un desarrollador, puede escribir funciones en TypeScript y publicarlas con
el [CLI `ganju`](/es/blog/build-mcp-server-chatbot-ganju-cli/). Para Gmail, Google
Calendar o Slack, mira primero en **Acciones → Catálogo**, porque esas acciones ya
están hechas.

También puedes hacer que pase algo cuando cambia una fila. Pídele al Asistente:
"cuando marque una reparación como lista, escríbele al cliente". En Messenger, ese
mensaje solo sale dentro de las 24 horas siguientes al último mensaje del cliente.

## 4. Dile cómo responder y pruébalo

En **Canales**, abre **Instrucciones del bot**:

```
Responde en dos frases como máximo.
Responde en el idioma del último mensaje del cliente.
No prometas el precio de una reparación antes de la visita.
Si un cliente está molesto, pasa el chat a una persona.
```

Después selecciona **Probarlo** en la pestaña Asistente y escribe como lo haría un
cliente. Pide una visita un domingo, un horario ocupado y una marca que no reparas.
Las pruebas pueden guardar filas y enviar correos de verdad, así que borra después
las visitas de prueba.

## 5. Conecta tu página

1. Abre **Canales → Agregar canal** y elige **Messenger**.
2. Deja **Modelo por defecto** como modelo de lenguaje, o elige el tuyo.
3. Selecciona **Conectar con Facebook** e inicia sesión.
4. Elige la página del negocio y permite que Ganju lea y responda sus mensajes. Si
   compartiste varias páginas, Ganju te pregunta cuál atiende el bot.

![El panel Conectar canal con Messenger elegido, sus tres pasos y el botón Conectar con Facebook](/images/messenger-connect-es.webp)

El bot empieza a responderle a **todo el que le escriba** a la página. Para
conectarla sin que responda todavía, pon el canal **En pausa** en su **Resumen**.

**Desactiva la respuesta instantánea de Meta** en Meta Business Suite, en **Bandeja
de entrada → Automatizaciones**. Si la dejas activada, los clientes reciben dos
saludos.

## 6. Ajusta el canal

Abre el **Resumen** del canal:

- **Leer fotos y documentos:** un cliente puede mandar la foto del error que sale en
  la pantalla, o el PDF de la factura. Varias fotos enviadas juntas reciben una sola
  respuesta.
- **Tiempo de respuesta:** espera 5 segundos por defecto, para que varios mensajes
  cortos reciban una sola respuesta.
- **Respuestas por cliente:** 50 en 24 horas por defecto, para frenar el spam.
- **Recordar a los clientes:** guarda lo que cada uno le cuenta, como su dirección.
  Viene desactivado.
- **Dejar que el bot pase chats a una persona:** el bot deja de responder y te llega
  un correo con un resumen.

Para que el bot siempre pregunte antes de una acción delicada, activa
[Confirmar acciones sensibles](/es/docs/settings/#confirmar-acciones-sensibles). En
Messenger, el cliente responde sí o no por escrito.

## 7. Responde tú cuando quieras

Abre **Conversaciones** en el canal para leer cada chat, incluido lo que el bot
consultó para cada respuesta. Escribe ahí, o contesta desde la bandeja de tu página
como lo haces hoy. El bot se queda callado en ese chat hasta que seleccionas
**Devolver al bot** o pasan 12 horas.

## Lo que Messenger no permite

Una página solo puede escribirle a alguien **dentro de las 24 horas siguientes a su
último mensaje**. Eso incluye tus respuestas desde Ganju, los mensajes automáticos y
las [difusiones](/es/docs/channels/broadcasts/). Messenger no tiene plantillas para
escribir después, como WhatsApp. Para recordar una visita el día anterior, pide un
correo al agendar y envía el recordatorio ahí.

## Preguntas frecuentes

**¿Necesito saber programar?** No. El Asistente escribe las funciones.

**¿Cuánto cuesta?** Ganju Pro cuesta $29 dólares al mes y empieza con una prueba
gratis de 7 días (pide una tarjeta, y no se cobra nada si cancelas antes de que
termine). Incluye 3.000 respuestas del bot al mes, de las cuales hasta 1.000 pueden
ser con nuestro modelo de IA. Mira los [precios](/es/precios/).

**¿El mismo bot puede responder también en Instagram?** Sí. Agrega el canal de
Instagram al mismo proyecto. Ahí también puede
[escribirle a quien comenta tus publicaciones](/es/blog/instagram-ai-assistant-dms-comments/).

**¿Puedo conectar varias páginas?** Sí, cada una como su propio canal. Una página
solo puede estar en un proyecto a la vez.

**El bot dejó de responderle a un cliente. ¿Por qué?** Seguramente alguien de tu
equipo contestó en ese chat. Selecciona **Devolver al bot**. La
[guía de Messenger](/es/docs/channels/messenger/) tiene más respuestas.

[Empieza tu prueba gratis de 7 días →](https://app.ganju.ai)

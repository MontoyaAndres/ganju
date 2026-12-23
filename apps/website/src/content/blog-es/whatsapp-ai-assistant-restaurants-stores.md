---
title: "Un asistente de IA en WhatsApp para restaurantes y tiendas: menú, pedidos y domicilios"
description: Configura un asistente de WhatsApp que responde con tu menú, toma pedidos con el total correcto, te envía cada uno por correo y le pasa el chat a una persona. Con un ejemplo completo.
date: 2026-12-23
author: Ganju
---

**Respuesta corta:** en [Ganju](https://app.ganju.ai), descríbele tu negocio al
**Asistente**: qué vendes, tu horario, a dónde llevas domicilios. Él arma el menú,
la tabla de pedidos y la acción que los toma, y tú lo apruebas con un botón.
Después conectas tu número de WhatsApp. El bot responde precios y horarios, toma
pedidos con el total calculado y te pasa el chat cuando un cliente necesita a una
persona. Si usas la app WhatsApp Business, puedes seguir usándola con el mismo
número.

## El ejemplo: hamburguesas y perros en Girardot

Para verlo en concreto, imagina un negocio pequeño de hamburguesas y perros
calientes en Girardot, Colombia. Abre en la noche, lleva domicilios a unos pocos
barrios y recibe todos los pedidos por WhatsApp. A las 8 de la noche, la misma
persona cocina y contesta:

- "¿Están abiertos?"
- "¿Cuánto vale la hamburguesa especial?"
- "¿Llevan domicilio a mi barrio?"
- "Dos perros y una gaseosa, por favor."

La mayoría de esos mensajes tiene una respuesta que no cambia en toda la noche.
Esa es la parte que le puedes dejar al bot. El menú y los precios de abajo son
inventados; usa los tuyos.

## 1. Descríbele tu negocio al Asistente

Crea un proyecto en [app.ganju.ai](https://app.ganju.ai), abre la pestaña
**Asistente** y escribe lo que quieres, como se lo explicarías a un empleado
nuevo:

```
Vendemos hamburguesas y perros en Girardot. Abrimos de 6 pm a 11 pm,
de martes a domingo.

Menú: Hamburguesa clásica 18.000. Hamburguesa especial 24.000. Perro 12.000.
Gaseosa 4.000.
Domicilio: Centro 4.000. La Magdalena 6.000. No llevamos a otros barrios.

Quiero que el bot responda preguntas del menú y tome pedidos: qué quieren,
nombre, dirección, barrio y cómo van a pagar. Debe calcular el total con el
domicilio y no tomar pedidos cuando estemos cerrados. Envíame un correo con
cada pedido nuevo.
```

El Asistente pregunta lo que falte, estima los créditos que va a usar, lo
construye y lo prueba. Luego muestra una tarjeta **Listo para aplicar** con cada
cambio en palabras sencillas.

![Una tarjeta "Listo para aplicar": un resumen, la lista de cambios, el recuadro de lo que podrá hacer tu bot y el botón Aplicar](/images/assistant-change-card.webp)

Tus clientes no ven nada hasta que presionas **Aplicar**. Un trabajo así suele
tomar hasta unos 50 créditos; Pro incluye 1.000 al mes y la prueba, 300.

¿Ya tienes el menú en Excel? Impórtalo en la página **Datos** con **Nueva tabla
desde un archivo** y pídele al Asistente que use esa tabla.

## 2. Pruébalo como cliente

Abre **Probarlo** en el Asistente y escribe lo que escriben tus clientes,
incluidas las partes difíciles:

- Un pedido con dos o tres productos. **Revisa el total a mano.**
- Un producto que no vendes.
- Un barrio al que no llevas domicilios.
- Un pedido cuando estás cerrado.
- "Hazme un descuento."

Si algo no sale bien, dile al Asistente qué esperabas: "cuando estemos cerrados,
di a qué hora abrimos". Te propone el cambio y tú lo aplicas.

Las pruebas pueden guardar filas y enviar correos de verdad. Borra los pedidos de
prueba en la página **Datos** antes de abrir.

## 3. Conecta tu número de WhatsApp

Abre **Canales → Agregar canal → WhatsApp**. Si usas la **app WhatsApp
Business**, selecciona **Conectar con Meta**:

1. Actualiza la app y desactiva sus mensajes de bienvenida y de ausencia, para que
   no pausen el bot.
2. Inicia sesión en Meta y elige tu negocio.
3. Elige el número que usas en la app WhatsApp Business.
4. Escanea el código QR con ese celular.

![El panel de WhatsApp en Ganju: Sigue usando tu app WhatsApp Business, sus tres pasos, el botón Conectar con Meta y la opción Conectar con un token](/images/whatsapp-connect-meta-es.webp)

Conservas la app. Tu equipo puede seguir respondiendo desde el celular y WhatsApp
Web, y el bot responde en el mismo número. Los grupos se quedan en el celular: el bot
no los ve.
[Mira qué más cambia Meta en la app](/es/docs/channels/whatsapp/#qué-cambia-meta-en-tu-app).

Si tu número no está en la app WhatsApp Business, o ya tienes tu propia app de Meta,
elige **Conectar con un token** y sigue la
[guía de WhatsApp](/es/docs/channels/whatsapp/#conecta-con-un-token).

## 4. Decide cuándo entra una persona

Un bot no debería encargarse de todo. En el **Resumen** del canal, en **Cuando una
persona interviene**, activa **Dejar que el bot pase chats a una persona**. Después
abre **Instrucciones del bot** en la página Canales y di cuándo:

```
Responde en dos frases como máximo, con un tono amable.
Si hay una queja, una devolución o un pedido para más de 10 personas, pasa el chat a una persona.
Nunca ofrezcas descuentos.
```

Cuando el bot pasa un chat, le avisa al cliente que alguien continuará, deja de
responder ahí y te envía un resumen por correo. Agrega tu número en **Avisar por
WhatsApp** para enterarte también en tu celular.

También puedes contestar y ya. Cuando le respondes a un cliente desde la app
WhatsApp Business, el bot se queda callado en ese chat, durante 12 horas si no lo
cambias.

## 5. Atiende la noche

- **¿Se agotó algo?** Cámbialo en la tabla del menú, en la página **Datos**, desde
  un computador o el navegador del celular. El bot lee la tabla en la siguiente
  pregunta.
- **¿Pedido listo?** Pídele al Asistente: "cuando marque un pedido como listo,
  escríbele al cliente". Desde ahí, cambiar el estado del pedido envía el mensaje.
- **¿Hora de cerrar?** Pídele "cada noche a las 11, envíame por correo los pedidos
  de hoy".

En WhatsApp, un mensaje libre solo le llega a un cliente dentro de las 24 horas
después de su último mensaje. Para el pedido de esta noche alcanza. Para
escribirle al día siguiente necesitas una
[plantilla aprobada por Meta](/es/docs/channels/whatsapp/#5-plantillas-de-mensaje).

## Si tienes una tienda

Los pasos son los mismos. Lo que cambia es lo que le cuentas al Asistente:

- **Ropa o zapatos**: una tabla de productos con talla, color e inventario, para
  que el bot responda "¿la tienes en talla M?" con lo que de verdad hay.
- **Ferretería, droguería o repuestos**: importa tu lista de precios. Si la llevas
  en Hojas de cálculo de Google o en Excel,
  [sincroniza la tabla con ella](/es/docs/data/sheet-sync/), para que nadie escriba
  los precios dos veces.
- **Trabajos por encargo**: que el bot pida los detalles (medidas, fecha, una foto)
  y le pase el chat a una persona para la cotización.

## Qué dejar en manos de una persona

- **Los pagos.** El bot puede decir cómo pagar y anotar el medio de pago. Revisa en
  tu banco que la transferencia llegó antes de enviar el pedido; un pantallazo no
  es prueba.
- **Las alergias.** Escribe los ingredientes de cada producto en el menú, y haz que
  el bot le pase el chat a una persona cuando un cliente mencione una alergia.
- **Los clientes molestos.** Quieren hablar con alguien. Pasa esos chats.

## Cuánto cuesta

- **Ganju**: Pro cuesta $29 dólares al mes, con una prueba gratis de 7 días.
  Incluye 3.000 respuestas del bot al mes, hasta 1.000 de ellas con el modelo de IA
  de Ganju. Mira los [precios](/es/precios/) para lo que pase de ahí.
- **Meta**: cobra los mensajes de WhatsApp a tu propia cuenta. Desde octubre de
  2026 eso incluye las respuestas normales del bot, después de los 1.000 mensajes
  gratis al mes de cada número. Lo que envías desde la app WhatsApp Business sigue
  siendo gratis.

Un pedido toma varias respuestas. Para tener una idea, multiplica tus pedidos del
mes por los mensajes que sueles enviar en cada uno.

## Preguntas frecuentes

**¿Necesito saber programar?** No. Describes lo que quieres y apruebas los cambios.

**¿Entiende notas de voz?** Sí. Se transcriben y se responden como si fueran texto,
hasta cinco minutos cada una.

**¿Un cliente puede ver los pedidos de otros?** No, cuando la tabla de pedidos
tiene activado **Cada cliente ve solo sus propias filas**. Revísalo en la pestaña
**Esquema** de la tabla antes de abrir.

**¿Puede enviar el menú en foto o PDF?** Sí. Súbelo en **Conocimiento** y el bot
puede enviarlo cuando alguien lo pida. Mantenlo igual a la tabla del menú, para que
el cliente no vea dos precios.

**¿Funciona en Telegram?** Sí. Agrega un canal de Telegram al mismo proyecto. Mira
[cómo crear un bot de Telegram que responde desde tus documentos](/es/blog/telegram-bot-answers-from-documents/).

[Empieza tu prueba gratis de 7 días →](https://app.ganju.ai)

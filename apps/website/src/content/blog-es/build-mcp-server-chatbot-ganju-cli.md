---
title: Cómo crear un servidor MCP o un chatbot desde la terminal con la CLI de Ganju
description: Crea un servidor MCP con su propia base de datos y una acción a la medida, despliégalo con la CLI de Ganju y usa el mismo proyecto en Claude, ChatGPT, WhatsApp o Telegram. Incluye todo el código.
date: 2026-12-31
author: Ganju
---

**Respuesta corta:** instala la CLI con `npm install -g @ganju/cli`, describe tus
tablas y acciones en dos archivos JSON, escribe cada acción como una pequeña
función de JavaScript y ejecuta `ganju deploy`. Tu proyecto ya tiene un servidor
MCP con su propia URL, así que Claude y ChatGPT pueden usar la acción enseguida.
Conecta un canal y el mismo proyecto es un chatbot en WhatsApp o Telegram.

Esta guía es para desarrolladores. Si prefieres no escribir código, lee
[cómo crear un servidor MCP sin programar](/es/blog/create-mcp-server-without-code/).

## Qué vamos a construir

Una tienda pequeña con:

- una tabla **products** con los productos, sus precios y existencias;
- una tabla **reservations** con lo que apartan los clientes;
- una acción, **reserve-product**, que aparta un producto para un cliente y lo
  descuenta de las existencias.

La despliegas una vez y funciona en dos lugares:

| | Servidor MCP | Chatbot |
| --- | --- | --- |
| **Quién lo usa** | Tú y tu equipo | Tus clientes |
| **Dónde** | Claude, ChatGPT, Claude Code, Cursor | WhatsApp, Telegram, Slack, Discord |
| **Cómo entran** | Con su cuenta de Ganju | Le escriben a tu bot |
| **Qué IA responde** | La de esa app | El modelo que eliges en Ganju |

## Antes de empezar

- **Node 20** o superior.
- Un proyecto nuevo en [app.ganju.ai](https://app.ganju.ai). Las bases de datos y
  las acciones a la medida necesitan Pro, que empieza con una prueba gratis de 7
  días.

Usa un proyecto nuevo para seguir la guía: un despliegue reemplaza todas las
acciones a la medida del proyecto con las de tu carpeta.

## 1. Crea la carpeta y vincúlala

```bash
npm install -g @ganju/cli

ganju login                   # abre tu navegador
ganju init my-store --empty   # crea ganju.json y src/
cd my-store
ganju link                    # elige tu organización y tu proyecto
```

`ganju link` escribe los ids del proyecto en `ganju.json`. No son secretos, así
que puedes subir el archivo a tu repositorio. Sin `--empty`, `init` agrega una
acción de ejemplo que se puede desplegar tal cual.

## 2. Crea la base de datos

Guarda tus tablas en `ganju.data.json`, junto a `ganju.json`:

```json
{
  "tables": [
    {
      "name": "products",
      "description": "Productos que vendemos, con precio y existencias.",
      "access": "read",
      "columns": [
        { "name": "name", "type": "text", "required": true, "unique": true, "searchable": true },
        { "name": "price", "type": "decimal", "required": true, "min": 0 },
        { "name": "stock", "type": "integer", "required": true, "min": 0 }
      ]
    },
    {
      "name": "reservations",
      "description": "Productos que los clientes apartan para recoger.",
      "access": "none",
      "columns": [
        { "name": "product", "type": "relation", "table": "products", "required": true },
        { "name": "quantity", "type": "integer", "required": true, "min": 1 },
        { "name": "customer_name", "type": "text", "required": true, "personal": true }
      ]
    }
  ]
}
```

`access` dice qué puede hacer un **chatbot** con cada tabla. Los clientes pueden
preguntar por los productos, pero el bot no puede abrir las reservas, que tienen
nombres de otras personas. Tus funciones y tus clientes MCP ven todas las tablas.

Ahora crea la base de datos y aplica el archivo:

```bash
ganju data create
ganju data schema diff   # muestra qué va a cambiar
ganju data schema push   # lo aplica
```

Después carga algunos productos desde un `products.csv`:

```csv
name,price,stock
Morral azul,35,8
Morral rojo,35,3
Botella de acero,18,20
```

```bash
ganju data import products products.csv
```

## 3. Escribe la acción

Crea `src/reserveProduct.js`:

```js
import { defineTool } from '@ganju/sdk';

export default defineTool(async (input, ctx) => {
  const quantity = Math.round(input.quantity);
  const { rows } = await ctx.data.query({
    table: 'products',
    where: { name: { contains: input.product } },
    limit: 5
  });

  if (rows.length === 0) {
    return { reserved: false, message: `Ningún producto coincide con "${input.product}".` };
  }
  if (rows.length > 1) {
    const names = rows.map(row => row.name).join(', ');
    return { reserved: false, message: `Pregunta cuál: ${names}.` };
  }

  const [product] = rows;
  if (product.stock < quantity) {
    return { reserved: false, message: `Solo quedan ${product.stock}.` };
  }

  // Se guardan los dos cambios o ninguno.
  await ctx.data.write([
    {
      op: 'update',
      table: 'products',
      id: product.id,
      set: { stock: { decrement: quantity } },
      where: { stock: { gte: quantity } }
    },
    {
      op: 'insert',
      table: 'reservations',
      values: {
        product: product.id,
        quantity,
        customer_name: input.customerName
      }
    }
  ]);

  ctx.log(`apartado: ${quantity} de ${product.name}`);
  return { reserved: true, product: product.name, quantity };
});
```

Tres ideas que puedes copiar en tus propias acciones:

- **Responde algo que la IA pueda usar.** Con "Pregunta cuál: Morral azul, Morral
  rojo", el cliente recibe una buena pregunta. Con un error a secas, no.
- **Guarda juntos los cambios relacionados.** `ctx.data.write` guarda los dos
  cambios o ninguno, así que nunca queda una reserva sin descontar las
  existencias.
- **Protege las existencias.** El `where` de la actualización evita que dos
  clientes se lleven la última unidad.

## 4. Declárala en ganju.json

Reemplaza la lista vacía `tools` en `ganju.json`:

```json
"tools": [
  {
    "name": "reserve-product",
    "title": "Apartar un producto",
    "description": "Aparta un producto para un cliente y lo descuenta de las existencias. Úsala cuando el cliente confirme el producto, la cantidad y su nombre.",
    "entry": "src/reserveProduct.js",
    "input": {
      "type": "object",
      "properties": {
        "product": { "type": "string", "description": "El nombre del producto, como lo dijo el cliente." },
        "quantity": { "type": "number", "minimum": 1, "description": "Cuántas unidades apartar." },
        "customerName": { "type": "string", "description": "Quién lo va a recoger." }
      },
      "required": ["product", "quantity", "customerName"]
    },
    "annotations": { "destructiveHint": true },
    "data": { "access": "write", "tables": ["products", "reservations"] }
  }
]
```

- **`description`** es lo que la IA lee para decidir si llama la acción, así que
  di *cuándo* usarla.
- **`annotations`** dice cuánto cuidado tener. Esta acción cambia datos, por eso
  lleva `destructiveHint`. Si una acción solo consulta, usa
  `"readOnlyHint": true`.
- **`data`** limita qué tablas puede tocar la acción.

Para los números usa `number`. Aquí no existe el tipo `integer`, y por eso el
código redondea la cantidad.

## 5. Prueba y despliega

```bash
ganju build    # revisa las descripciones y el tamaño, no sube nada
ganju test reserve-product --input '{"product":"morral azul","quantity":1,"customerName":"Prueba"}'
ganju deploy   # la publica
```

`ganju test` ejecuta tu código sin publicarlo, pero **con tu base de datos real**.
Esta prueba deja una reserva de verdad y un morral menos. Mira el resultado y
luego deshazlo:

```bash
ganju data rows reservations
ganju data delete reservations 1
ganju data update products 1 --input '{"stock":{"increment":1}}'
```

Usa los ids que veas en tus tablas. `ganju build` también avisa que
`allowedHosts` está vacío, lo que significa que tu código puede llamar a cualquier
sitio público. Esta acción no llama a ninguno. Cuando la tuya lo haga, pon esos
hosts en `ganju.json`.

## 6. Úsalo como servidor MCP

Tu URL de MCP está en el **Inicio** del proyecto, arriba a la derecha. Termina con
el nombre que `ganju link` escribió en `artifact`:

```
https://mcp.ganju.ai/el-slug-de-tu-proyecto
```

En **Claude Code**, agrégala con un comando y luego ejecuta `/mcp` para iniciar
sesión:

```bash
claude mcp add --transport http my-store https://mcp.ganju.ai/el-slug-de-tu-proyecto
```

En **Claude** y **ChatGPT**, agrega la misma URL como conector personalizado. Los
[pasos para cada app](/es/docs/mcp/) están en la documentación, junto con los
planes que lo permiten.

Después pide: *"¿De qué productos quedan menos de 5? Aparta un morral rojo para
Ana."* La primera parte lee tu tabla y la segunda ejecuta tu acción.

## 7. Úsalo como chatbot

Los canales se conectan en la app, no desde la CLI. **Telegram** es el más rápido:

1. En Telegram, escríbele `/newbot` a **@BotFather** y copia el token que te da.
2. En Ganju, abre **Canales → Agregar canal**, elige **Telegram**, pega el token y
   selecciona **Conectar**.
3. Selecciona **Instrucciones del bot** y escribe unas reglas cortas:

```
Responde en dos frases como máximo.
Antes de apartar algo, pregunta el producto, la cantidad y el nombre del cliente.
Si no tenemos algo, ofrece el producto más parecido que sí tengamos.
```

Escríbele a tu bot: *"¿Tienen el morral azul?"* Consulta la tabla y responde, y
puede apartar uno con la acción que acabas de desplegar.

Para **WhatsApp**, sigue [esta guía](/es/docs/channels/whatsapp/). Si quieres que
el bot pida un sí antes de ejecutar una acción como esta, activa
[Confirmar acciones sensibles](/es/docs/settings/#confirmar-acciones-sensibles).

## 8. Mantenlo funcionando

```bash
ganju logs --follow    # las llamadas a medida que ocurren, con tus ctx.log
ganju versions         # cada versión y cuál está en vivo
ganju rollback 2       # vuelve a la versión 2, si ya estuvo en vivo
```

¿Tu código necesita una llave de API? Guárdala con `ganju secret set` y léela con
`ctx.secret('NOMBRE')`. Nunca la pongas en `ganju.json`.

Para desplegar desde **GitHub Actions**, crea un token con
`ganju token create "GitHub Actions" --expires 90`, guárdalo como secreto del
repositorio y agrega este paso:

```yaml
- run: npx @ganju/cli deploy
  env:
    GANJU_API_TOKEN: ${{ secrets.GANJU_API_TOKEN }}
```

## Empieza desde un ejemplo listo

Nuestro repositorio de GitHub tiene [siete proyectos pequeños](https://github.com/MontoyaAndres/ganju/tree/main/examples)
que puedes desplegar tal cual y luego cambiar:

| Ejemplo | Qué hace | Qué necesitas |
| --- | --- | --- |
| [Clima](https://github.com/MontoyaAndres/ganju/tree/main/examples/weather) | Dice el clima de ahora o el pronóstico de hasta 7 días | Nada |
| [Issues de GitHub](https://github.com/MontoyaAndres/ganju/tree/main/examples/github-issues) | Muestra los issues de un repositorio y abre nuevos | Un token de GitHub |
| [Notas del equipo](https://github.com/MontoyaAndres/ganju/tree/main/examples/team-notes) | Guarda notas y las encuentra después por su significado | Nada |
| [Tiempo libre en el calendario](https://github.com/MontoyaAndres/ganju/tree/main/examples/calendar-free-time) | Encuentra espacios libres para una reunión | Google Calendar conectado |
| [Resumen de noticias](https://github.com/MontoyaAndres/ganju/tree/main/examples/news-digest) | Envía por correo las noticias principales de Hacker News en un archivo adjunto | Gmail conectado |
| [Escritorio de pedidos](https://github.com/MontoyaAndres/ganju/tree/main/examples/order-desk) | Consulta pedidos de muestra, agrega notas y hace reembolsos | **Confirmar acciones sensibles** activado, para que pregunte antes de un reembolso |
| [Pedidos de un restaurante](https://github.com/MontoyaAndres/ganju/tree/main/examples/data-orders) | Guarda pedidos, actualiza las existencias y les escribe a la cocina y al cliente | Una base de datos y un canal de Telegram para la cocina |

**Clima** es el más fácil para empezar, porque no necesita cuenta ni llave:

```bash
git clone https://github.com/MontoyaAndres/ganju.git
cd ganju/examples/weather
ganju link
ganju test current-weather --input '{"city":"Bogotá"}'
ganju deploy
```

Después pregúntale a Claude o a tu bot: *"¿Cómo estará el clima en Lisboa este
fin de semana?"*

Despliega cada ejemplo en un proyecto de pruebas, porque reemplaza las acciones
que ya estén ahí. La [página de ejemplos](/es/docs/tools/examples/) explica la
configuración y el código de cada uno.

## Deja que un agente de IA lo escriba por ti

Ganju tiene un [skill para agentes de programación](/es/docs/tools/agent-skill/).
Instálalo, abre Claude Code en tu carpeta y pide: *"Agrega una acción que cancele
una reserva y devuelva las existencias."* El agente escribe el código, lo declara
y lo compila. Tú lo revisas, inicias sesión y decides cuándo desplegar.

## Preguntas frecuentes

**¿Necesito un servidor?** No. Tu código corre en la red de Cloudflare y Ganju lo
despliega por ti.

**¿Puedo usar TypeScript y paquetes de npm?** Sí. `ganju init --ts` prepara
TypeScript, y la CLI empaqueta tus dependencias. El código no corre en Node, así
que no funcionan los paquetes que necesitan funciones propias de Node, como leer
archivos locales.

**¿Puedo hacer todo desde la CLI?** Casi todo. La CLI maneja las acciones, la
base de datos, los secretos, las versiones, las instrucciones del bot y sus
documentos. Los canales se conectan en la app.

**¿Qué pasa si alguien cambia las acciones en la app?** `ganju deploy` se detiene
y te dice qué se reemplazaría antes de publicar.

**¿Cuánto cuesta?** Ganju Pro cuesta $29 dólares al mes, después de una prueba
gratis de 7 días que pide una tarjeta. Incluye 3.000 respuestas del bot y 1 millón
de llamadas a tu propio código cada mes. Mira los [precios](/es/precios/).

**¿Es código abierto?** Sí, bajo Apache-2.0. El
[código y más ejemplos](https://github.com/MontoyaAndres/ganju/tree/main/examples)
están en GitHub, y todos los comandos están en la
[documentación de la CLI](/es/docs/tools/cli/).

[Empieza tu prueba gratis de 7 días →](https://app.ganju.ai)

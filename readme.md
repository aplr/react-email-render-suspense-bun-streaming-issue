# Repro: `@react-email/render` produces broken streaming HTML in Bun

Tested with **Bun v1.3.11**.

`@react-email/render` v2 produces invalid email HTML when used with `@react-email/tailwind` v2 in Bun. The rendered output contains JavaScript-based hydration code (`$RC` script) instead of resolved HTML, causing emails to appear blank in email clients.

## The test

See [`tailwind-suspense.test.tsx`](./tailwind-suspense.test.tsx).

Run it with:

```sh
bun test
```

The **first** test fails, the **second** passes. Both render the same component — only the order differs.

## Expected behavior

`render()` should always return fully-resolved HTML with the email content directly in the document.

## Actual behavior

On the **first** render, `render()` returns streaming HTML:

```html
<!--$?--><template id="B:0"></template><!--/$-->
<div hidden id="S:0">
  <!-- actual email content here, hidden -->
</div>
<script>$RC("B:0","S:0")</script>
```

The actual content is in a hidden `<div>` and only moved into place by the `$RC` JavaScript. Email clients don't run JavaScript, so the email renders as blank.

On subsequent renders the output is correct, because the Tailwind compiler result is cached.

## Root cause

Three components interact:

**1. `@react-email/tailwind` suspends on first render**

The `<Tailwind>` component uses an internal `useSuspensedPromise` hook to asynchronously compile Tailwind CSS. On the first render with a given config, it always throws a Promise (triggering React Suspense). Subsequent renders return the cached result synchronously.

**2. Bun resolves `react-dom/server` to `server.bun.js`**

`react-dom`'s `package.json` has a `"bun"` export condition:

```json
"./server": {
  "bun": "./server.bun.js",
  "node": "./server.node.js",
  ...
}
```

`server.bun.js` exports `renderToReadableStream` (the Edge/streaming API) but not `renderToPipeableStream`.

**3. `@react-email/render` v2 uses the streaming path in Bun**

`render()` detects `renderToReadableStream` + `WritableStream` (both available in Bun) and takes the streaming code path. That path reads the stream immediately after `renderToReadableStream` resolves — which is after the *shell* is ready, not after all Suspense boundaries have resolved.

The Node.js path uses `renderToPipeableStream` with `onAllReady`, which waits for everything to resolve before emitting any HTML.

## Suggested fix

In the `renderToReadableStream` path, await `stream.allReady` before reading the stream. This is the equivalent of `onAllReady` for the readable stream API:

```ts
.then(async (stream) => {
  await stream.allReady; // wait for all Suspense to resolve
  return readStream(stream);
})
```

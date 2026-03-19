/**
 * Repro: @react-email/tailwind causes streaming HTML on first render in Bun
 *
 * The <Tailwind> component uses an internal `useSuspensedPromise` hook that
 * always suspends on the first render to asynchronously compile Tailwind CSS.
 *
 * When running in Bun, `react-dom/server` resolves to `server.bun.js` (via
 * the "bun" export condition in react-dom's package.json). This module exposes
 * `renderToReadableStream` instead of `renderToPipeableStream`.
 *
 * `@react-email/render` v2 detects `renderToReadableStream` + `WritableStream`
 * (both available in Bun) and uses the streaming path, which emits the shell
 * immediately with `<!--$?-->` placeholders for pending Suspense boundaries,
 * then fills them in via a `<script>$RC(...)` tag.
 *
 * This produces broken email HTML: email clients don't run JavaScript, so the
 * email renders as blank content (the real content is in a hidden div).
 *
 * The `renderToPipeableStream` path (used on Node.js) uses `onAllReady`, which
 * waits for all Suspense to resolve before emitting any HTML, producing correct
 * fully-resolved output with `<!--$-->` markers.
 *
 * Affected: Bun + @react-email/render v2 + @react-email/tailwind v2
 * Not affected: Node.js (uses renderToPipeableStream + onAllReady)
 */

import { describe, expect, it } from "bun:test"
import { Tailwind, Text } from "@react-email/components"
import { render } from "@react-email/render"

const EMAIL_BODY = "Hello from Tailwind!"

const TailwindEmail = () => (
  <Tailwind
    config={{
      theme: { extend: { colors: { brand: "#ff0000" } } },
    }}
  >
    <Text className="text-brand">{EMAIL_BODY}</Text>
  </Tailwind>
)

describe("@react-email/tailwind in Bun", () => {
  it("first render should not produce streaming HTML with $RC hydration script", async () => {
    const html = await render(<TailwindEmail />)

    // These indicate streaming SSR output — broken for email clients
    // (email clients don't run JavaScript, so the email would appear blank)
    expect(html).not.toContain("<!--$?-->")
    expect(html).not.toContain("$RC")

    // The email body should be directly in the HTML, not in a hidden div
    expect(html).toContain(EMAIL_BODY)
  })

  it("second render should not produce streaming HTML (Tailwind cache is warm)", async () => {
    const html = await render(<TailwindEmail />)

    expect(html).not.toContain("<!--$?-->")
    expect(html).not.toContain("$RC")
    expect(html).toContain(EMAIL_BODY)
  })
})

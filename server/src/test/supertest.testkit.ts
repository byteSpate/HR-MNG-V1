import http from "node:http"
import type { AddressInfo } from "node:net"
import request from "supertest/index.js"
import Test from "supertest/lib/test.js"

/**
 * `import request from "supertest"` gives this file (see `alias` in the vitest configs).
 *
 * Supertest opens its server on every address, but calls it on 127.0.0.1. macOS
 * lets another program that already listens on 127.0.0.1 keep the same port, and
 * that program then answers the test: a random 404 or ECONNRESET. A server opened
 * on 127.0.0.1 is never given a port that is in use there.
 *
 * Listening on a named address is not immediate, so the port is added to the URL
 * in `end`, just before the request is sent.
 */
const LOOPBACK = "127.0.0.1"
const waiting = new WeakMap<object, http.Server>()
const { serverAddress, end } = Test.prototype

Test.prototype.serverAddress = function (app, path) {
  const server = app as unknown as http.Server
  if (server.address()) return serverAddress.call(this, app, path)
  waiting.set(this, server)
  return `http://${LOOPBACK}${path}`
}

Test.prototype.end = function (callback) {
  const server = waiting.get(this)
  if (!server) return end.call(this, callback)
  waiting.delete(this)

  server.once("error", (error) => callback?.(error, undefined as never))
  server.listen(0, LOOPBACK, () => {
    const { port } = server.address() as AddressInfo
    this.url = this.url.replace(`http://${LOOPBACK}`, `http://${LOOPBACK}:${port}`)
    // Supertest closes `_server` when the answer arrives.
    Object.assign(this, { _server: server })
    end.call(this, callback)
  })
  return this
}

export default request

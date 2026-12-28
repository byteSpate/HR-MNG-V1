import express from "express"
import request from "supertest"
import { describe, expect, it } from "vitest"

describe("supertest in this repo", () => {
  it("listens on 127.0.0.1 only, the address it calls", async () => {
    const app = express()
    app.get("/where", (req, res) => {
      res.json({ address: req.socket.localAddress, q: req.query.q })
    })

    const res = await request(app).get("/where").query({ q: "1" })

    // "::ffff:127.0.0.1" here means it took the port on every address.
    expect(res.body).toEqual({ address: "127.0.0.1", q: "1" })
  })
})

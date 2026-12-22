// Ejecutar después de pnpm build con node --test tests/mongo.test.cjs.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { randomBytes } = require("node:crypto");

process.env.DB_URI = "mongodb://127.0.0.1:27017/test";
process.env.JWT_SECRET = randomBytes(32).toString("hex");
process.env.VERCEL = "1";
const { dbConnect, isConnected } = require("../dist/config/mongo");

test("valida de nuevo la conexión al volver de una pausa de Vercel", async (t) => {
  const connection = mongoose.connection;
  const originalDb = connection.db;
  const originalState = connection.readyState;
  t.after(() => {
    connection.db = originalDb;
    connection.readyState = originalState;
  });

  const connect = t.mock.method(mongoose, "connect", async () => {
    connection.readyState = 1;
    return mongoose;
  });
  assert.ok(await dbConnect());
  const command = t.mock.fn(async (request) => {
    assert.deepEqual(request, { ping: 1 });
    return { ok: 1 };
  });
  connection.db = { command };
  connection.readyState = 0;
  assert.equal(isConnected(), false);
  const results = await Promise.all(Array.from({ length: 8 }, () => dbConnect()));
  assert.ok(results.every(Boolean));
  assert.equal(command.mock.callCount(), 1);
  assert.equal(connect.mock.callCount(), 1);
  assert.ok(isConnected());

  connection.emit("disconnected");
  assert.equal(isConnected(), false);
  command.mock.mockImplementationOnce(async () => {
    throw new Error("Fallo simulado");
  });
  t.mock.method(console, "error", () => {});
  assert.equal(await dbConnect(), false);
  assert.equal(isConnected(), false);
  assert.ok(await dbConnect());
  assert.equal(command.mock.callCount(), 3);
});

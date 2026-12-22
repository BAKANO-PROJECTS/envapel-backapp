import mongoose from "mongoose";
import { env } from "./env";

let pending: Promise<boolean> | null = null;
let verifiedUntil = 0;
let closed = false;

mongoose.connection.on("disconnected", () => {
  verifiedUntil = 0;
});
mongoose.connection.on("close", () => {
  closed = true;
  verifiedUntil = 0;
});

export function isConnected(): boolean {
  return mongoose.connection.readyState === 1 || Date.now() < verifiedUntil;
}

async function connectOrVerify(): Promise<boolean> {
  try {
    const db = mongoose.connection.db;
    if (db && !closed) {
      // Al reactivarse una función, los latidos de Mongoose pueden estar vencidos.
      // Verificar el cliente existente evita crear otro pool por cada reactivación.
      await db.command({ ping: 1 });
      verifiedUntil = Date.now() + 5000;
    } else {
      await mongoose.connect(env.DB_URI, {
        serverSelectionTimeoutMS: 8000,
        bufferCommands: false,
      });
      closed = false;
    }
    return isConnected();
  } catch (error) {
    verifiedUntil = 0;
    console.error("No se pudo verificar la conexión a MongoDB", (error as Error).name);
    if (!env.IS_VERCEL) process.exit(1);
    return false;
  }
}

export async function dbConnect(): Promise<boolean> {
  if (isConnected()) return true;
  // Las solicitudes simultáneas comparten únicamente la operación en curso.
  pending ??= connectOrVerify().finally(() => {
    pending = null;
  });
  return pending;
}

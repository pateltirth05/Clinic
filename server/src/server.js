import dotenv from "dotenv";
import { createServer } from "node:http";
import app from "./app.js";
import { pool } from "./config/db.js";
import { initSocket } from "./sockets/index.js";

dotenv.config();

const PORT = process.env.PORT || 5000;
const server = createServer(app);
initSocket(server);

async function startServer() {
  try {
    await pool.query("SELECT NOW()");
    console.log("PostgreSQL (Neon) connected successfully!");
    server.listen(PORT, () => {
      console.log(`Clinic Bundal API + Socket.IO running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Database connection failed:", error.message);
    process.exit(1);
  }
}

startServer();

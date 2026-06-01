import "dotenv/config";
import express from "express";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import { initDatabase } from "./db.js";
import routes from "./routes.js";
import { fail } from "./middleware.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");
const PORT = Number(process.env.PORT || 3000);
const PUBLIC = path.join(ROOT, "public");

initDatabase();

const app = express();
app.use(cors());
app.use(express.json());
app.use(routes);
app.use(express.static(PUBLIC));

app.get("/", (_req, res) => res.redirect("/inicio.html"));

app.use((err, _req, res, _next) => {
  console.error(err);
  fail(res, 500, "Erro interno do servidor", err.message);
});

app.listen(PORT, () => {
  console.log(`Conecta&Saúde em http://127.0.0.1:${PORT}`);
  console.log(`Página inicial: http://127.0.0.1:${PORT}/inicio.html`);
});

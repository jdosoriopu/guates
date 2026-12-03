import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
const api = `http://127.0.0.1:${process.env.STORE_SERVER_PORT || 8710}`;

// In dev, /equipo and /cata and their deep links (/equipo/pedidos/WEB-1001, /cata/ABC234/pantalla) get their page, like the server does in production.
const appPages = {
  name: "app-pages",
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      if (req.method === "GET") {
        if (/^\/equipo(\/[^.]*)?\/?(\?.*)?$/.test(req.url)) req.url = "/equipo.html";
        else if (/^\/cata(\/[^.]*)?\/?(\?.*)?$/.test(req.url)) req.url = "/cata.html";
      }
      next();
    });
  },
};

export default defineConfig({
  plugins: [appPages],
  server: {
    fs: { allow: [fileURLToPath(new URL("../..", import.meta.url))] },
    proxy: { "/api": api },
  },
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("index.html", import.meta.url)),
        equipo: fileURLToPath(new URL("equipo.html", import.meta.url)),
        cata: fileURLToPath(new URL("cata.html", import.meta.url)),
      },
    },
  },
});

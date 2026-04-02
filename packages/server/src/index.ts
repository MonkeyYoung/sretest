import { createApp } from "./app.js";

const app = createApp({ enableScheduler: true });
const port = Number(process.env.PORT ?? 4000);

app.listen(port, () => {
  console.log(`API monitor server listening on http://localhost:${port}`);
});

import { app } from "./app";
import { connectDB } from "./config/db";
import { env } from "./config/env";

async function bootstrap() {
  await connectDB();
  const port = Number(process.env.PORT) || env.PORT || 5000;
  app.listen(port, "0.0.0.0", () => console.log(`Bechedaw server listening on port ${port}`));
}

bootstrap().catch((err) => {
  console.error("Failed to start server", err);
  process.exit(1);
});
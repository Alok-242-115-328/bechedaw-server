import { app } from "./app";
import { connectDB } from "./config/db";
import { env } from "./config/env";
import { mongoClient } from "./config/auth";

async function bootstrap() {
  await mongoClient.connect();
  await connectDB();
  app.listen(env.PORT, () => console.log(`Bechedaw server listening on port ${env.PORT}`));
}

bootstrap().catch((err) => {
  console.error("Failed to start server", err);
  process.exit(1);
});

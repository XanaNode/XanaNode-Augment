import { startAugmentService } from "./server";

startAugmentService().catch((err) => {
  console.error(err);
  process.exit(1);
});

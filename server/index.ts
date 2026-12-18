import 'dotenv/config';
import { createApp } from './app';
const port = Number(process.env.PORT) || 3001;
const server = createApp().listen(port, '0.0.0.0', () =>
  console.info(`Góc Đẹp AI sẵn sàng tại cổng ${port}.`),
);
for (const signal of ['SIGTERM', 'SIGINT'] as const)
  process.on(signal, () => server.close(() => process.exit(0)));

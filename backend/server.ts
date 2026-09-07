import { env } from './src/config/env';
import './src/config/database'; // inicializa o pool e valida a conexão
import app from './src/app';

app.listen(env.PORT, () => {
  console.log(`🚀 AduanExp API na porta ${env.PORT}`);
  console.log(`   Health: http://localhost:${env.PORT}/health`);
  console.log(`   Env: ${env.NODE_ENV}`);
});

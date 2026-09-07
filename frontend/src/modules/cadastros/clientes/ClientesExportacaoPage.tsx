import { CrudPage } from '@/shared/crud/CrudPage';
import { ClienteExportacaoModule } from './ClienteExportacaoModule';

const mod = new ClienteExportacaoModule();

export function ClientesExportacaoPage() {
  return <CrudPage module={mod} />;
}

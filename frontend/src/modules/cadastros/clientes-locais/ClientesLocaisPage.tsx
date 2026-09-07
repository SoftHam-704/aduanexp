import { CrudPage } from '@/shared/crud/CrudPage';
import { ClienteLocalModule } from './ClienteLocalModule';

const mod = new ClienteLocalModule();

export function ClientesLocaisPage() {
  return <CrudPage module={mod} />;
}

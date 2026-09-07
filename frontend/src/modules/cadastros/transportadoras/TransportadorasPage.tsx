import { CrudPage } from '@/shared/crud/CrudPage';
import { TransportadoraModule } from './TransportadoraModule';

const mod = new TransportadoraModule();

export function TransportadorasPage() {
  return <CrudPage module={mod} />;
}

import { CrudPage } from '@/shared/crud/CrudPage';
import { ProprietarioModule } from './ProprietarioModule';

const mod = new ProprietarioModule();

export function ProprietariosPage() {
  return <CrudPage module={mod} />;
}
